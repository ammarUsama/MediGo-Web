import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';

@Injectable()
export class DashboardService {
  constructor(private readonly db: DatabaseService) {}

  async forDoctor(doctorUserId: number) {
    const docRes = await this.db.query<{ id: number; name: string; specialty: string }>(
      'SELECT id, name, specialty FROM "Doctor" WHERE "userId" = $1',
      [doctorUserId],
    );
    const doctor = docRes.rows[0];
    if (!doctor) throw new NotFoundException('Doctor profile not found for this account');

    const [
      apptStats,
      serviceStats,
      visitorsRes,
      revStats,
      ratingStats,
      pendingQuestions,
      recentAppointments,
      recentTransactions,
    ] = await Promise.all([
      this.db.query<{ status: string; count: number }>(
        `SELECT status, COUNT(*)::int AS count FROM "Appointment" WHERE "doctorId" = $1 GROUP BY status`,
        [doctor.id],
      ),
      this.db.query<{ serviceType: string; count: number }>(
        `SELECT "serviceType", COUNT(*)::int AS count FROM "Appointment" WHERE "doctorId" = $1 GROUP BY "serviceType"`,
        [doctor.id],
      ),
      this.db.query<{ visitorCount: number }>(
        `SELECT COUNT(DISTINCT "patientId")::int AS "visitorCount"
         FROM "Appointment"
         WHERE "doctorId" = $1 AND status = 'DONE'`,
        [doctor.id],
      ),
      this.db.query<{ confirmedRevenue: number; pendingVerificationAmount: number }>(
        `SELECT
           COALESCE(SUM(CASE WHEN t."paymentStatus" = 'CONFIRMED' THEN t."consultationFee" ELSE 0 END), 0)::float AS "confirmedRevenue",
           COALESCE(SUM(CASE WHEN t."paymentStatus" = 'SUBMITTED' THEN t."consultationFee" ELSE 0 END), 0)::float AS "pendingVerificationAmount"
         FROM "Transaction" t
         JOIN "Appointment" a ON a.id = t."appointmentId"
         WHERE a."doctorId" = $1`,
        [doctor.id],
      ),
      this.db.query<{ ratingAvg: number; ratingCount: number }>(
        `SELECT COALESCE(AVG(rating), 0)::float AS "ratingAvg", COUNT(*)::int AS "ratingCount"
         FROM "Review" WHERE "doctorId" = $1`,
        [doctor.id],
      ),
      this.db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM "Question" q
         JOIN "Specialty" s ON s.id = q."specialtyId"
         WHERE s.name = $1 AND q."doctorId" IS NULL`,
        [doctor.specialty],
      ),
      this.db.query(
        `SELECT a.id, a."serviceType", a."scheduledAt", a.status, a."paymentStatus", u.name AS "patientName"
         FROM "Appointment" a
         JOIN "User" u ON u.id = a."patientId"
         WHERE a."doctorId" = $1
         ORDER BY a."createdAt" DESC LIMIT 5`,
        [doctor.id],
      ),
      this.db.query(
        `SELECT t.id, t."appointmentId", t."consultationFee", t."platformFee", t.total, t."paymentMethod", t."paymentStatus", t."confirmedAt", t."createdAt"
         FROM "Transaction" t
         JOIN "Appointment" a ON a.id = t."appointmentId"
         WHERE a."doctorId" = $1
         ORDER BY t."createdAt" DESC LIMIT 5`,
        [doctor.id],
      ),
    ]);

    const byStatus: Record<string, number> = { PENDING: 0, CONFIRMED: 0, DONE: 0, CANCELLED: 0 };
    for (const row of apptStats.rows) byStatus[row.status] = row.count;

    return {
      doctorId: doctor.id,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      appointmentsByStatus: byStatus,
      appointmentsByService: Object.fromEntries(serviceStats.rows.map((r) => [r.serviceType, r.count])),
      totalAppointments: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
      completedAppointments: byStatus.DONE,
      cancelledAppointments: byStatus.CANCELLED,
      visitorCount: visitorsRes.rows[0]?.visitorCount ?? 0,
      confirmedRevenue: revStats.rows[0]?.confirmedRevenue ?? 0,
      pendingVerificationAmount: revStats.rows[0]?.pendingVerificationAmount ?? 0,
      ratingAvg: ratingStats.rows[0]?.ratingAvg ?? 0,
      ratingCount: ratingStats.rows[0]?.ratingCount ?? 0,
      unansweredQuestionsInSpecialty: pendingQuestions.rows[0]?.count ?? 0,
      recentAppointments: recentAppointments.rows,
      recentTransactions: recentTransactions.rows,
    };
  }

  async forAdmin() {
    const [
      usersByRole,
      doctorsCount,
      reqByStatus,
      apptByStatus,
      apptByService,
      revenue,
      recentAppointments,
      recentTransactions,
    ] = await Promise.all([
      this.db.query<{ role: string; count: number }>('SELECT role, COUNT(*)::int AS count FROM "User" GROUP BY role'),
      this.db.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM "Doctor"'),
      this.db.query<{ status: string; count: number }>('SELECT status, COUNT(*)::int AS count FROM "DoctorRequest" GROUP BY status'),
      this.db.query<{ status: string; count: number }>('SELECT status, COUNT(*)::int AS count FROM "Appointment" GROUP BY status'),
      this.db.query<{ serviceType: string; count: number }>('SELECT "serviceType", COUNT(*)::int AS count FROM "Appointment" GROUP BY "serviceType"'),
      this.db.query<{ confirmedRevenue: number; platformFees: number; pendingVerificationAmount: number }>(
        `SELECT
           COALESCE(SUM(CASE WHEN "paymentStatus" = 'CONFIRMED' THEN total ELSE 0 END), 0)::float AS "confirmedRevenue",
           COALESCE(SUM(CASE WHEN "paymentStatus" = 'CONFIRMED' THEN "platformFee" ELSE 0 END), 0)::float AS "platformFees",
           COALESCE(SUM(CASE WHEN "paymentStatus" = 'SUBMITTED' THEN total ELSE 0 END), 0)::float AS "pendingVerificationAmount"
         FROM "Transaction"`,
      ),
      this.db.query(
        `SELECT a.id, a."serviceType", a."scheduledAt", a.status, a."paymentStatus",
                d.name AS "doctorName", u.name AS "patientName"
         FROM "Appointment" a
         JOIN "Doctor" d ON d.id = a."doctorId"
         JOIN "User" u ON u.id = a."patientId"
         ORDER BY a."createdAt" DESC LIMIT 10`,
      ),
      this.db.query(
        `SELECT t.id, t."appointmentId", t."consultationFee", t."platformFee", t.total, t."paymentMethod", t."paymentStatus", t."confirmedAt", t."createdAt"
         FROM "Transaction" t
         ORDER BY t."createdAt" DESC LIMIT 10`,
      ),
    ]);

    const roleMap = Object.fromEntries(usersByRole.rows.map((r) => [r.role, r.count]));
    const statusMap = Object.fromEntries(apptByStatus.rows.map((r) => [r.status, r.count]));
    const reqMap = Object.fromEntries(reqByStatus.rows.map((r) => [r.status, r.count]));

    return {
      totalPatients: roleMap.PATIENT ?? 0,
      totalDoctors: doctorsCount.rows[0]?.count ?? 0,
      totalAdmins: roleMap.ADMIN ?? 0,
      usersByRole: roleMap,
      pendingDoctorApplications: reqMap.PENDING ?? 0,
      doctorRequestsByStatus: reqMap,
      appointmentsByStatus: statusMap,
      completedAppointments: statusMap.DONE ?? 0,
      cancelledAppointments: statusMap.CANCELLED ?? 0,
      appointmentsByService: Object.fromEntries(apptByService.rows.map((r) => [r.serviceType, r.count])),
      confirmedRevenue: revenue.rows[0]?.confirmedRevenue ?? 0,
      platformFees: revenue.rows[0]?.platformFees ?? 0,
      pendingVerificationAmount: revenue.rows[0]?.pendingVerificationAmount ?? 0,
      recentAppointments: recentAppointments.rows,
      recentTransactions: recentTransactions.rows,
    };
  }
}
