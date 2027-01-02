import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readId, readText } from '../shared/validation.js';
import type { SafeUser } from '../auth/auth.types.js';

@Injectable()
export class QuestionsService {
  constructor(private readonly pool: DatabaseService) {}

  async add(authenticatedPatientId: number, body: unknown) {
    const data = readBody(body, ['specialtyId', 'question']);
    const specialtyId = readId(data.specialtyId);
    const question = readText(data.question, 2000);
    const specialty = await this.pool.query('SELECT id FROM "Specialty" WHERE id = $1', [specialtyId]);
    if (!specialty.rowCount) throw new NotFoundException('Specialty not found');
    const result = await this.pool.query(
      'INSERT INTO "Question" ("patientId", "specialtyId", question) VALUES ($1, $2, $3) RETURNING *',
      [authenticatedPatientId, specialtyId, question],
    );
    return result.rows[0];
  }

  async getPatientQuestions(id: number, user: SafeUser) {
    const targetId = readId(id);
    if (user.role !== 'ADMIN' && user.id !== targetId) {
      throw new ForbiddenException('You can only access your own questions');
    }
    const result = await this.pool.query('SELECT * FROM "Question" WHERE "patientId" = $1 ORDER BY id DESC', [targetId]);
    return result.rows;
  }

  async getDoctorQuestionsByUser(doctorUserId: number) {
    const doctor = await this.pool.query<{ id: number }>('SELECT id FROM "Doctor" WHERE "userId" = $1', [doctorUserId]);
    if (!doctor.rows[0]) throw new NotFoundException('Approved doctor profile not found');
    return this.fetchDoctorQuestions(doctor.rows[0].id);
  }

  async getDoctorQuestions(id: number, user: SafeUser) {
    const doctorId = readId(id);
    const doctor = await this.pool.query<{ id: number; userId: number | null }>(
      'SELECT id, "userId" FROM "Doctor" WHERE id = $1',
      [doctorId],
    );
    if (!doctor.rows[0]) throw new NotFoundException('Doctor not found');
    if (user.role !== 'ADMIN' && doctor.rows[0].userId !== user.id) {
      throw new ForbiddenException('You can only access questions for your own doctor account');
    }
    return this.fetchDoctorQuestions(doctorId);
  }

  async answer(id: number, doctorUserId: number, body: unknown) {
    const data = readBody(body, ['answer']);
    const answer = readText(data.answer, 4000);
    const doctor = await this.pool.query<{ id: number }>('SELECT id FROM "Doctor" WHERE "userId" = $1', [doctorUserId]);
    if (!doctor.rows[0]) throw new ForbiddenException('Approved doctor profile not found');

    const doctorId = doctor.rows[0].id;
    const result = await this.pool.query(
      `UPDATE "Question" q
       SET "doctorId" = $1, answer = $2, "answeredAt" = now()
       FROM "Doctor" d, "Specialty" s
       WHERE q.id = $3 AND q."doctorId" IS NULL AND d.id = $1 AND s.id = q."specialtyId" AND s.name = d.specialty
       RETURNING q.*`,
      [doctorId, answer, readId(id)],
    );
    if (!result.rows.length) {
      throw new ConflictException('Question unavailable, already answered or wrong specialty');
    }
    return result.rows[0];
  }

  private async fetchDoctorQuestions(doctorId: number) {
    const result = await this.pool.query(
      `SELECT q.* FROM "Question" q
       JOIN "Specialty" s ON s.id = q."specialtyId"
       JOIN "Doctor" d ON d.id = $1
       WHERE q."doctorId" = d.id OR (q."doctorId" IS NULL AND s.name = d.specialty)
       ORDER BY q.id DESC`,
      [doctorId],
    );
    return result.rows;
  }
}
