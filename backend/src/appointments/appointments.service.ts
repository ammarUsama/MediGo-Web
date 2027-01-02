import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { EmailService } from '../notifications/email.service.js';
import { readBody, readId, readNumber, readText } from '../shared/validation.js';
import { validateAttachmentDataUrl } from '../shared/attachment-validation.js';
import type { UserRole } from '../auth/auth.types.js';
import { computeAppointmentFee } from './fee-calculator.js';
import {
  generateAvailableSlots,
  getAppTimeZone,
  getZonedDayBoundsUtc,
  isSlotWithinWeeklySchedule,
  validateWeeklySchedule,
} from './availability.js';
import type { WeeklyPeriod } from './availability.js';

type ServiceType = 'CLINIC_VISIT' | 'HOME_VISIT' | 'PHONE_CONSULT';
type PaymentMethod = 'BANK_OF_PALESTINE' | 'JAWWAL_PAY';

interface DoctorBookingRow {
  id: number;
  name: string;
  price: number | null;
  priceHomeVisit: number | null;
  pricePhoneConsult: number | null;
  slotDurationMinutes: number;
  offersClinicVisit: boolean;
  offersHomeVisit: boolean;
  offersPhoneConsult: boolean;
  availableTimes: unknown;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly email: EmailService,
  ) {}

  async getAvailability(doctorId: number, date?: string) {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('date query parameter is required in YYYY-MM-DD format');
    }

    const timeZone = getAppTimeZone();
    const { startUtc, endUtc } = getZonedDayBoundsUtc(date, timeZone);

    const docRes = await this.db.query<DoctorBookingRow>(
      `SELECT id, name, "slotDurationMinutes", "availableTimes" FROM "Doctor" WHERE id = $1`,
      [doctorId],
    );
    const doctor = docRes.rows[0];
    if (!doctor) throw new NotFoundException('Doctor not found');

    const schedule: WeeklyPeriod[] = Array.isArray(doctor.availableTimes)
      ? validateWeeklySchedule(doctor.availableTimes)
      : [];
    const duration = doctor.slotDurationMinutes || 30;

    const bookedRes = await this.db.query<{ scheduledAt: string; durationMinutes: number }>(
      `SELECT "scheduledAt", "durationMinutes"
       FROM "Appointment"
       WHERE "doctorId" = $1
         AND status IN ('PENDING', 'CONFIRMED')
         AND "scheduledAt" >= $2::timestamptz
         AND "scheduledAt" < $3::timestamptz
       ORDER BY "scheduledAt" ASC`,
      [doctorId, startUtc.toISOString(), endUtc.toISOString()],
    );

    const availableSlots = generateAvailableSlots(date, schedule, duration, bookedRes.rows, new Date(), timeZone);

    return {
      doctorId,
      date,
      timeZone,
      slotDurationMinutes: duration,
      weeklySchedule: schedule,
      availableSlots,
      bookedSlots: bookedRes.rows.map((r) => ({
        scheduledAt: r.scheduledAt,
        durationMinutes: r.durationMinutes,
      })),
    };
  }

  /**
   * Authorized appointment details endpoint — exposes payment receipt ONLY to
   * the owning patient, the assigned doctor, or an admin.
   */
  async getById(userId: number, role: UserRole, appointmentId: number) {
    const res = await this.db.query(
      `SELECT a.*, d.name AS "doctorName", d.specialty AS "doctorSpecialty",
              d."userId" AS "doctorUserId", d."bankPalestineNumber", d."jawwalPayNumber",
              u.name AS "patientName", u.email AS "patientEmail", u.phone AS "patientAccountPhone",
              t.id AS "transactionId", t."consultationFee", t."platformFee", t.total,
              t."paymentMethod" AS "transactionPaymentMethod",
              t."paymentStatus" AS "transactionPaymentStatus",
              t."confirmedAt" AS "transactionConfirmedAt"
       FROM "Appointment" a
       JOIN "Doctor" d ON d.id = a."doctorId"
       JOIN "User" u ON u.id = a."patientId"
       LEFT JOIN "Transaction" t ON t."appointmentId" = a.id
       WHERE a.id = $1`,
      [appointmentId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('Appointment not found');

    const isPatientOwner = role === 'PATIENT' && row.patientId === userId;
    const isAssignedDoctor = role === 'DOCTOR' && row.doctorUserId === userId;
    if (!isPatientOwner && !isAssignedDoctor && role !== 'ADMIN') {
      throw new ForbiddenException('You are not authorized to view this appointment or its payment receipt');
    }

    return row;
  }

  /**
   * New patient bookings MUST include a valid paymentMethod (BANK_OF_PALESTINE or JAWWAL_PAY)
   * and a valid payment receipt image (validated by binary magic bytes and size).
   */
  async book(patientId: number, body: unknown) {
    const data = readBody(body, [
      'doctorId',
      'serviceType',
      'scheduledAt',
      'addressCity',
      'addressArea',
      'addressStreet',
      'addressBuilding',
      'addressFloor',
      'addressApartment',
      'addressLandmark',
      'callType',
      'symptoms',
      'patientAge',
      'patientGender',
      'patientPhone',
      'paymentMethod',
      'paymentAttachment',
      'paymentAttachmentType',
    ]);

    const doctorId = readId(data.doctorId);
    const serviceType = this.readServiceType(data.serviceType);
    const scheduledDate = this.readScheduledAt(data.scheduledAt);
    const paymentMethod = this.readRequiredPaymentMethod(data.paymentMethod);

    // Mandatory payment receipt image validated by actual binary content
    const receipt = validateAttachmentDataUrl(data.paymentAttachment, {
      fieldName: 'paymentAttachment',
      allowPdf: false,
      allowHttpUrl: false,
    });

    if (serviceType === 'HOME_VISIT') {
      if (!data.addressCity || !data.addressArea || !data.addressStreet) {
        throw new BadRequestException('addressCity, addressArea, and addressStreet are required for HOME_VISIT');
      }
    }

    let callType: 'VOICE' | 'VIDEO' | null = null;
    if (serviceType === 'PHONE_CONSULT') {
      if (!data.patientPhone || typeof data.patientPhone !== 'string' || !/^[+0-9\s()-]{7,20}$/.test(data.patientPhone.trim())) {
        throw new BadRequestException('Valid patientPhone is required for PHONE_CONSULT');
      }
      if (data.callType !== 'VOICE' && data.callType !== 'VIDEO') {
        throw new BadRequestException('callType must be VOICE or VIDEO for PHONE_CONSULT');
      }
      callType = data.callType;
      readText(data.symptoms, 2000);
    }

    const optText = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    const patientAge = data.patientAge === undefined || data.patientAge === null
      ? null
      : readNumber(data.patientAge, 0, 130, false, true);
    const patientGender = data.patientGender === undefined || data.patientGender === null || data.patientGender === ''
      ? null
      : (data.patientGender === 'MALE' || data.patientGender === 'FEMALE'
          ? data.patientGender
          : (() => { throw new BadRequestException('patientGender must be MALE or FEMALE'); })());

    const timeZone = getAppTimeZone();
    const client = await this.db.connect();
    let createdAppointment: Record<string, unknown>;
    let patientEmail = '';
    let doctorName = '';
    let feeTotal = 0;

    try {
      await client.query('BEGIN');

      const docRes = await client.query<DoctorBookingRow>(
        `SELECT id, name, price, "priceHomeVisit", "pricePhoneConsult", "slotDurationMinutes",
                "offersClinicVisit", "offersHomeVisit", "offersPhoneConsult", "availableTimes"
         FROM "Doctor"
         WHERE id = $1
         FOR UPDATE`,
        [doctorId],
      );
      const doctor = docRes.rows[0];
      if (!doctor) throw new NotFoundException('Doctor not found');

      this.ensureServiceOffered(doctor, serviceType);
      const durationMinutes = doctor.slotDurationMinutes || 30;
      const schedule: WeeklyPeriod[] = Array.isArray(doctor.availableTimes)
        ? validateWeeklySchedule(doctor.availableTimes)
        : [];

      if (!isSlotWithinWeeklySchedule(scheduledDate, durationMinutes, schedule, timeZone)) {
        throw new BadRequestException(`Selected appointment time is outside the doctor weekly availability (${timeZone})`);
      }

      const startIso = scheduledDate.toISOString();
      const endIso = new Date(scheduledDate.getTime() + durationMinutes * 60_000).toISOString();

      const overlap = await client.query(
        `SELECT id FROM "Appointment"
         WHERE "doctorId" = $1
           AND status IN ('PENDING', 'CONFIRMED')
           AND "scheduledAt" < $3::timestamptz
           AND ("scheduledAt" + ("durationMinutes" * interval '1 minute')) > $2::timestamptz`,
        [doctorId, startIso, endIso],
      );
      if (overlap.rowCount && overlap.rowCount > 0) {
        throw new ConflictException('This time slot overlaps with an existing appointment');
      }

      const fee = computeAppointmentFee(this.resolvePrice(doctor, serviceType));
      doctorName = doctor.name;
      feeTotal = fee.total;

      const appRes = await client.query(
        `INSERT INTO "Appointment" (
           "patientId", "doctorId", "serviceType", "scheduledAt", "durationMinutes", status,
           "addressCity", "addressArea", "addressStreet", "addressBuilding", "addressFloor", "addressApartment", "addressLandmark",
           "callType", symptoms, "patientAge", "patientGender", "patientPhone",
           "paymentMethod", "paymentStatus", "paymentAttachment", "paymentAttachmentType"
         )
         VALUES ($1,$2,$3,$4,$5,'PENDING',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'SUBMITTED',$19,$20)
         RETURNING *`,
        [
          patientId,
          doctorId,
          serviceType,
          startIso,
          durationMinutes,
          optText(data.addressCity, 100),
          optText(data.addressArea, 100),
          optText(data.addressStreet, 150),
          optText(data.addressBuilding, 60),
          optText(data.addressFloor, 30),
          optText(data.addressApartment, 30),
          optText(data.addressLandmark, 200),
          callType,
          optText(data.symptoms, 2000),
          patientAge,
          patientGender,
          optText(data.patientPhone, 30),
          paymentMethod,
          receipt.dataUrl,
          receipt.mimeType,
        ],
      );

      const appointment = appRes.rows[0];
      const txRes = await client.query(
        `INSERT INTO "Transaction" ("appointmentId", "consultationFee", "platformFee", total, "paymentMethod", "paymentStatus")
         VALUES ($1, $2, $3, $4, $5, 'SUBMITTED')
         RETURNING *`,
        [appointment.id, fee.consultationFee, fee.platformFee, fee.total, paymentMethod],
      );

      const userRes = await client.query<{ email: string }>('SELECT email FROM "User" WHERE id = $1', [patientId]);
      patientEmail = userRes.rows[0]?.email ?? '';

      createdAppointment = { ...appointment, transaction: txRes.rows[0] };
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    await this.email.send({
      to: patientEmail,
      subject: 'MediGo — Appointment Booked',
      html: `<p>Your ${serviceType} appointment with ${doctorName} on ${scheduledDate.toISOString()} is booked and payment receipt submitted. Total: ${feeTotal}.</p>`,
    });

    return createdAppointment;
  }

  /**
   * Allows a patient to update/replace a submitted receipt before the doctor confirms payment.
   */
  async submitPayment(patientId: number, appointmentId: number, body: unknown) {
    const data = readBody(body, ['paymentMethod', 'paymentAttachment', 'paymentAttachmentType']);
    const method = this.readRequiredPaymentMethod(data.paymentMethod);
    const receipt = validateAttachmentDataUrl(data.paymentAttachment, {
      fieldName: 'paymentAttachment',
      allowPdf: false,
      allowHttpUrl: false,
    });

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query<{ id: number; patientId: number; status: string; paymentStatus: string }>(
        'SELECT id, "patientId", status, "paymentStatus" FROM "Appointment" WHERE id = $1 FOR UPDATE',
        [appointmentId],
      );
      const appt = existing.rows[0];
      if (!appt) throw new NotFoundException('Appointment not found');
      if (appt.patientId !== patientId) throw new ForbiddenException('You can only submit payment for your own appointment');
      if (appt.status === 'CANCELLED') throw new BadRequestException('Cannot submit payment for a cancelled appointment');
      if (appt.paymentStatus === 'CONFIRMED') throw new ConflictException('Payment is already confirmed');

      const updated = await client.query(
        `UPDATE "Appointment"
         SET "paymentMethod" = $2, "paymentStatus" = 'SUBMITTED', "paymentAttachment" = $3, "paymentAttachmentType" = $4
         WHERE id = $1
         RETURNING *`,
        [appointmentId, method, receipt.dataUrl, receipt.mimeType],
      );

      await client.query(
        `UPDATE "Transaction" SET "paymentMethod" = $2, "paymentStatus" = 'SUBMITTED' WHERE "appointmentId" = $1`,
        [appointmentId, method],
      );

      await client.query('COMMIT');
      return updated.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Doctor manually confirms payment receipt — works both with an uploaded receipt
   * and for legacy/existing appointments without a receipt, inside a transaction.
   */
  async confirmPayment(doctorUserId: number, appointmentId: number) {
    const client = await this.db.connect();
    let updatedRow: Record<string, unknown>;
    let patientEmail = '';

    try {
      await client.query('BEGIN');

      const res = await client.query<{
        id: number;
        doctorUserId: number | null;
        status: string;
        paymentStatus: string;
        patientEmail: string;
      }>(
        `SELECT a.id, d."userId" AS "doctorUserId", a.status, a."paymentStatus", u.email AS "patientEmail"
         FROM "Appointment" a
         JOIN "Doctor" d ON d.id = a."doctorId"
         JOIN "User" u ON u.id = a."patientId"
         WHERE a.id = $1
         FOR UPDATE OF a`,
        [appointmentId],
      );
      const appt = res.rows[0];
      if (!appt) throw new NotFoundException('Appointment not found');
      if (appt.doctorUserId !== doctorUserId) {
        throw new ForbiddenException('Only the assigned doctor can confirm payment');
      }
      if (appt.status === 'CANCELLED') {
        throw new BadRequestException('Cannot confirm payment for a cancelled appointment');
      }
      if (appt.paymentStatus === 'CONFIRMED') {
        throw new ConflictException('Payment is already confirmed');
      }

      const updated = await client.query(
        `UPDATE "Appointment"
         SET "paymentStatus" = 'CONFIRMED', "paymentConfirmedAt" = now(), "paymentConfirmedBy" = $2
         WHERE id = $1
         RETURNING *`,
        [appointmentId, doctorUserId],
      );

      await client.query(
        `UPDATE "Transaction" SET "paymentStatus" = 'CONFIRMED', "confirmedAt" = now() WHERE "appointmentId" = $1`,
        [appointmentId],
      );

      updatedRow = updated.rows[0];
      patientEmail = appt.patientEmail;
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.email.send({
      to: patientEmail,
      subject: 'MediGo — Payment Confirmed',
      html: `<p>Your payment for appointment #${appointmentId} has been confirmed by the doctor.</p>`,
    });

    return updatedRow;
  }

  /**
   * Paginated, chronological transaction history with Palestine time zone date filtering,
   * lastMonths shortcut (e.g. lastMonths=3), paymentMethod, and paymentStatus filters.
   */
  async listTransactions(
    userId: number,
    role: UserRole,
    paymentStatus?: string,
    paymentMethod?: string,
    fromDate?: string,
    toDate?: string,
    lastMonths?: string,
    page = '1',
    limit = '20',
  ) {
    if (paymentStatus && !['UNPAID', 'SUBMITTED', 'CONFIRMED', 'CANCELLED', 'REFUNDED'].includes(paymentStatus)) {
      throw new BadRequestException('Invalid paymentStatus filter');
    }
    if (paymentMethod && !['BANK_OF_PALESTINE', 'JAWWAL_PAY', 'CASH'].includes(paymentMethod)) {
      throw new BadRequestException('Invalid paymentMethod filter');
    }

    const timeZone = getAppTimeZone();
    let startUtcIso: string | null = null;
    let endUtcIso: string | null = null;

    if (lastMonths !== undefined && lastMonths !== '') {
      const months = readNumber(lastMonths, 1, 24, true, true);
      const now = new Date();
      const past = new Date(now);
      past.setUTCMonth(past.getUTCMonth() - months);
      startUtcIso = past.toISOString();
      endUtcIso = now.toISOString();
    }

    if (fromDate) {
      startUtcIso = getZonedDayBoundsUtc(fromDate, timeZone).startUtc.toISOString();
    }
    if (toDate) {
      endUtcIso = getZonedDayBoundsUtc(toDate, timeZone).endUtc.toISOString();
    }
    if (startUtcIso && endUtcIso && new Date(startUtcIso).getTime() >= new Date(endUtcIso).getTime()) {
      throw new BadRequestException('from date must be earlier than or equal to to date');
    }

    const pageNum = readNumber(page, 1, 10000, true, true);
    const pageSize = readNumber(limit, 1, 100, true, true);
    const offset = (pageNum - 1) * pageSize;

    const ownerWhere = role === 'DOCTOR' ? 'd."userId" = $1' : 'a."patientId" = $1';

    const [itemsRes, countRes] = await Promise.all([
      this.db.query(
        `SELECT t.*, a."serviceType", a."scheduledAt", a.status AS "appointmentStatus",
                d.name AS "doctorName", u.name AS "patientName"
         FROM "Transaction" t
         JOIN "Appointment" a ON a.id = t."appointmentId"
         JOIN "Doctor" d ON d.id = a."doctorId"
         JOIN "User" u ON u.id = a."patientId"
         WHERE ${ownerWhere}
           AND ($2::text IS NULL OR t."paymentStatus" = $2)
           AND ($3::text IS NULL OR t."paymentMethod" = $3)
           AND ($4::timestamptz IS NULL OR t."createdAt" >= $4::timestamptz)
           AND ($5::timestamptz IS NULL OR t."createdAt" < $5::timestamptz)
         ORDER BY t."createdAt" DESC, t.id DESC
         LIMIT $6 OFFSET $7`,
        [userId, paymentStatus || null, paymentMethod || null, startUtcIso, endUtcIso, pageSize, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM "Transaction" t
         JOIN "Appointment" a ON a.id = t."appointmentId"
         JOIN "Doctor" d ON d.id = a."doctorId"
         WHERE ${ownerWhere}
           AND ($2::text IS NULL OR t."paymentStatus" = $2)
           AND ($3::text IS NULL OR t."paymentMethod" = $3)
           AND ($4::timestamptz IS NULL OR t."createdAt" >= $4::timestamptz)
           AND ($5::timestamptz IS NULL OR t."createdAt" < $5::timestamptz)`,
        [userId, paymentStatus || null, paymentMethod || null, startUtcIso, endUtcIso],
      ),
    ]);

    return {
      items: itemsRes.rows,
      total: countRes.rows[0]?.total ?? 0,
      page: pageNum,
      limit: pageSize,
      timeZone,
    };
  }

  async listForPatient(patientId: number, status?: string, page = '1', limit = '20') {
    return this.listFiltered('a."patientId" = $1', patientId, status, page, limit);
  }

  async listForDoctorUser(doctorUserId: number, status?: string, page = '1', limit = '20') {
    const docRes = await this.db.query<{ id: number }>('SELECT id FROM "Doctor" WHERE "userId" = $1', [doctorUserId]);
    const doctor = docRes.rows[0];
    if (!doctor) throw new NotFoundException('Doctor profile not found for this account');
    return this.listFiltered('a."doctorId" = $1', doctor.id, status, page, limit);
  }

  async confirm(doctorUserId: number, appointmentId: number) {
    return this.updateStatusByDoctor(doctorUserId, appointmentId, 'CONFIRMED', 'PENDING');
  }

  async markDone(doctorUserId: number, appointmentId: number) {
    return this.updateStatusByDoctor(doctorUserId, appointmentId, 'DONE', 'CONFIRMED');
  }

  /**
   * Independent cancellation for doctor, owning patient, or admin.
   * Preserves the actual paymentStatus and Transaction record (does NOT auto-mark REFUNDED).
   */
  async cancel(userId: number, role: UserRole, appointmentId: number) {
    const client = await this.db.connect();
    let updatedRow: Record<string, unknown>;
    let patientEmail = '';

    try {
      await client.query('BEGIN');

      const res = await client.query<{
        id: number;
        patientId: number;
        doctorUserId: number | null;
        status: string;
        patientEmail: string;
      }>(
        `SELECT a.id, a."patientId", d."userId" AS "doctorUserId", a.status, u.email AS "patientEmail"
         FROM "Appointment" a
         JOIN "Doctor" d ON d.id = a."doctorId"
         JOIN "User" u ON u.id = a."patientId"
         WHERE a.id = $1
         FOR UPDATE OF a`,
        [appointmentId],
      );
      const appt = res.rows[0];
      if (!appt) throw new NotFoundException('Appointment not found');

      const isOwner = role === 'PATIENT' && appt.patientId === userId;
      const isDoctor = role === 'DOCTOR' && appt.doctorUserId === userId;
      if (!isOwner && !isDoctor && role !== 'ADMIN') {
        throw new ForbiddenException('You cannot cancel this appointment');
      }

      if (appt.status !== 'PENDING' && appt.status !== 'CONFIRMED') {
        throw new ConflictException(`Cannot cancel an appointment with status ${appt.status}`);
      }

      const updated = await client.query(
        `UPDATE "Appointment"
         SET status = 'CANCELLED'
         WHERE id = $1 AND status IN ('PENDING', 'CONFIRMED')
         RETURNING *`,
        [appointmentId],
      );
      if (!updated.rows[0]) {
        throw new ConflictException(`Cannot cancel an appointment with status ${appt.status}`);
      }

      updatedRow = updated.rows[0];
      patientEmail = appt.patientEmail;
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.email.send({
      to: patientEmail,
      subject: 'MediGo — Appointment Cancelled',
      html: `<p>Your appointment #${appointmentId} has been cancelled.</p>`,
    });

    return updatedRow;
  }

  async remove(appointmentId: number) {
    const res = await this.db.query('DELETE FROM "Appointment" WHERE id = $1 RETURNING id', [appointmentId]);
    if (!res.rowCount) throw new NotFoundException('Appointment not found');
    return { deleted: true, id: appointmentId };
  }

  private async updateStatusByDoctor(
    doctorUserId: number,
    appointmentId: number,
    nextStatus: 'CONFIRMED' | 'DONE',
    requiredCurrent: 'PENDING' | 'CONFIRMED',
  ) {
    const res = await this.db.query<{ id: number; doctorUserId: number | null; status: string; patientEmail: string }>(
      `SELECT a.id, d."userId" AS "doctorUserId", a.status, u.email AS "patientEmail"
       FROM "Appointment" a
       JOIN "Doctor" d ON d.id = a."doctorId"
       JOIN "User" u ON u.id = a."patientId"
       WHERE a.id = $1`,
      [appointmentId],
    );
    const appt = res.rows[0];
    if (!appt) throw new NotFoundException('Appointment not found');
    if (appt.doctorUserId !== doctorUserId) {
      throw new ForbiddenException('This appointment does not belong to your doctor account');
    }

    const updated = await this.db.query(
      `UPDATE "Appointment"
       SET status = $2
       WHERE id = $1 AND status = $3
       RETURNING *`,
      [appointmentId, nextStatus, requiredCurrent],
    );
    if (!updated.rows[0]) {
      throw new ConflictException(`Invalid status transition from ${appt.status} to ${nextStatus}`);
    }

    await this.email.send({
      to: appt.patientEmail,
      subject: `MediGo — Appointment ${nextStatus}`,
      html: `<p>Your appointment #${appointmentId} status has been updated to ${nextStatus}.</p>`,
    });

    return updated.rows[0];
  }

  private async listFiltered(ownerCondition: string, ownerId: number, status?: string, page = '1', limit = '20') {
    if (status && !['PENDING', 'CONFIRMED', 'DONE', 'CANCELLED'].includes(status)) {
      throw new BadRequestException('Invalid status filter');
    }
    const pageNum = readNumber(page, 1, 10000, true, true);
    const pageSize = readNumber(limit, 1, 100, true, true);
    const offset = (pageNum - 1) * pageSize;
    const statusVal = status || null;

    const [itemsRes, countRes] = await Promise.all([
      this.db.query(
        `SELECT a.*, d.name AS "doctorName", d.specialty AS "doctorSpecialty",
                u.name AS "patientName", u.phone AS "patientAccountPhone",
                t."consultationFee", t."platformFee", t.total, t."paymentStatus" AS "transactionPaymentStatus"
         FROM "Appointment" a
         JOIN "Doctor" d ON d.id = a."doctorId"
         JOIN "User" u ON u.id = a."patientId"
         LEFT JOIN "Transaction" t ON t."appointmentId" = a.id
         WHERE ${ownerCondition} AND ($2::text IS NULL OR a.status = $2)
         ORDER BY a."scheduledAt" DESC, a.id DESC
         LIMIT $3 OFFSET $4`,
        [ownerId, statusVal, pageSize, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM "Appointment" a
         WHERE ${ownerCondition} AND ($2::text IS NULL OR a.status = $2)`,
        [ownerId, statusVal],
      ),
    ]);

    return {
      items: itemsRes.rows,
      total: countRes.rows[0]?.total ?? 0,
      page: pageNum,
      limit: pageSize,
    };
  }

  private readServiceType(value: unknown): ServiceType {
    if (value !== 'CLINIC_VISIT' && value !== 'HOME_VISIT' && value !== 'PHONE_CONSULT') {
      throw new BadRequestException('serviceType must be CLINIC_VISIT, HOME_VISIT, or PHONE_CONSULT');
    }
    return value;
  }

  private readRequiredPaymentMethod(value: unknown): PaymentMethod {
    if (value !== 'BANK_OF_PALESTINE' && value !== 'JAWWAL_PAY') {
      throw new BadRequestException('paymentMethod is required and must be BANK_OF_PALESTINE or JAWWAL_PAY');
    }
    return value;
  }

  private readScheduledAt(value: unknown): Date {
    const text = readText(value, 60);
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('scheduledAt must be a valid ISO date-time string');
    }
    if (parsed.getTime() <= Date.now()) {
      throw new BadRequestException('scheduledAt must be in the future');
    }
    return parsed;
  }

  private ensureServiceOffered(doctor: DoctorBookingRow, serviceType: ServiceType) {
    if (serviceType === 'CLINIC_VISIT' && !doctor.offersClinicVisit) {
      throw new BadRequestException('This doctor does not offer clinic visits');
    }
    if (serviceType === 'HOME_VISIT' && !doctor.offersHomeVisit) {
      throw new BadRequestException('This doctor does not offer home visits');
    }
    if (serviceType === 'PHONE_CONSULT' && !doctor.offersPhoneConsult) {
      throw new BadRequestException('This doctor does not offer phone consultations');
    }
  }

  private resolvePrice(doctor: DoctorBookingRow, serviceType: ServiceType): number {
    if (serviceType === 'HOME_VISIT' && doctor.priceHomeVisit !== null) return Number(doctor.priceHomeVisit);
    if (serviceType === 'PHONE_CONSULT' && doctor.pricePhoneConsult !== null) return Number(doctor.pricePhoneConsult);
    return Number(doctor.price ?? 0);
  }
}
