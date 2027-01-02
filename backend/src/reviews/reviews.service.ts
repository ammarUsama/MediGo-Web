import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readId, readText, readRating } from '../shared/validation.js';

@Injectable()
export class ReviewsService {
  constructor(private readonly pool: DatabaseService) {}

  async getAll(doctorId: number, currentUserId?: number) {
    const id = readId(doctorId);
    const doctor = await this.pool.query('SELECT id FROM "Doctor" WHERE id = $1', [id]);
    if (!doctor.rows.length) throw new NotFoundException('Doctor not found');
    const result = await this.pool.query(
      `SELECT id, rating, comment, "appointmentId", "createdAt",
              ($2::int IS NOT NULL AND "patientId" = $2) AS "isOwner"
       FROM "Review"
       WHERE "doctorId" = $1
       ORDER BY id DESC`,
      [id, currentUserId ?? null],
    );
    let total = 0;
    for (const review of result.rows) total += review.rating;
    const average = result.rows.length > 0 ? Math.round((total / result.rows.length) * 100) / 100 : 0;
    return { doctorId: id, average, count: result.rows.length, reviews: result.rows };
  }

  async add(doctorId: number, patientId: number, body: unknown) {
    const cleanDoctorId = readId(doctorId);
    const data = readBody(body, ['appointmentId', 'rating', 'comment']);
    const rating = readRating(data.rating);
    const comment = data.comment === undefined || data.comment === null ? null : readText(data.comment, 1000);

    let appointmentId: number;
    if (data.appointmentId !== undefined) {
      appointmentId = readId(data.appointmentId);
      const apptRes = await this.pool.query<{ id: number; patientId: number; doctorId: number; status: string }>(
        'SELECT id, "patientId", "doctorId", status FROM "Appointment" WHERE id = $1',
        [appointmentId],
      );
      const appt = apptRes.rows[0];
      if (!appt) throw new NotFoundException('Appointment not found');
      if (appt.patientId !== patientId) throw new ForbiddenException('You can only review your own completed appointment');
      if (appt.doctorId !== cleanDoctorId) throw new BadRequestException('Appointment does not match the reviewed doctor');
      if (appt.status !== 'DONE') throw new BadRequestException('You can review a doctor only after the appointment is DONE');
    } else {
      // Find the latest unreviewed DONE appointment between this patient and doctor
      const eligible = await this.pool.query<{ id: number }>(
        `SELECT a.id
         FROM "Appointment" a
         LEFT JOIN "Review" r ON r."appointmentId" = a.id
         WHERE a."patientId" = $1 AND a."doctorId" = $2 AND a.status = 'DONE' AND r.id IS NULL
         ORDER BY a."scheduledAt" DESC
         LIMIT 1`,
        [patientId, cleanDoctorId],
      );
      if (!eligible.rows[0]) {
        throw new ForbiddenException('A completed (DONE) appointment with this doctor is required before submitting a review');
      }
      appointmentId = eligible.rows[0].id;
    }

    const dupReview = await this.pool.query('SELECT id FROM "Review" WHERE "appointmentId" = $1', [appointmentId]);
    if (dupReview.rowCount && dupReview.rowCount > 0) {
      throw new ConflictException('This appointment has already been reviewed');
    }

    const result = await this.pool.query(
      'INSERT INTO "Review" ("doctorId", "patientId", "appointmentId", rating, comment) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [cleanDoctorId, patientId, appointmentId, rating, comment],
    );
    return result.rows[0];
  }

  async update(id: number, patientId: number, body: unknown) {
    const data = readBody(body, ['rating', 'comment']);
    if (data.rating === undefined && data.comment === undefined) throw new BadRequestException('No fields to update');
    const rating = data.rating === undefined ? null : readRating(data.rating);
    const comment = data.comment === undefined || data.comment === null ? null : readText(data.comment, 1000);

    const existing = await this.pool.query<{ id: number; patientId: number }>(
      'SELECT id, "patientId" FROM "Review" WHERE id = $1',
      [readId(id)],
    );
    if (!existing.rows[0]) throw new NotFoundException('Review not found');
    if (existing.rows[0].patientId !== patientId) throw new ForbiddenException('You can only update your own review');

    const result = await this.pool.query(
      'UPDATE "Review" SET rating = COALESCE($1, rating), comment = CASE WHEN $2 THEN $3 ELSE comment END WHERE id = $4 AND "patientId" = $5 RETURNING *',
      [rating, data.comment !== undefined, comment, readId(id), patientId],
    );
    return result.rows[0];
  }

  async remove(id: number, patientId: number) {
    const existing = await this.pool.query<{ id: number; patientId: number }>(
      'SELECT id, "patientId" FROM "Review" WHERE id = $1',
      [readId(id)],
    );
    if (!existing.rows[0]) throw new NotFoundException('Review not found');
    if (existing.rows[0].patientId !== patientId) throw new ForbiddenException('You can only delete your own review');

    await this.pool.query('DELETE FROM "Review" WHERE id = $1 AND "patientId" = $2', [readId(id), patientId]);
    return { message: 'Review deleted', id };
  }
}
