import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readId, readText } from '../shared/validation.js';

@Injectable()
export class QuestionsService {
  constructor(private readonly pool: DatabaseService) {}

  async add(body: unknown) {
    let data = readBody(body, ['patientId', 'specialtyId', 'question']);
    let patientId = readId(data.patientId);
    let specialtyId = readId(data.specialtyId);
    let question = readText(data.question, 2000);
    const specialty = await this.pool.query('SELECT id FROM "Specialty" WHERE id = $1', [specialtyId]);
    if (!specialty.rowCount) throw new NotFoundException('Specialty not found');
    let result = await this.pool.query('INSERT INTO "Question" ("patientId", "specialtyId", question) VALUES ($1, $2, $3) RETURNING *', [patientId, specialtyId, question]);
    return result.rows[0];
  }

  async getPatientQuestions(id: number) {
    let result = await this.pool.query('SELECT * FROM "Question" WHERE "patientId" = $1 ORDER BY id DESC', [readId(id)]);
    return result.rows;
  }

  async getDoctorQuestions(id: number) {
    let doctor = await this.pool.query('SELECT id FROM "Doctor" WHERE id = $1', [readId(id)]);
    if (!doctor.rows.length) throw new NotFoundException('Doctor not found');
    let result = await this.pool.query(`SELECT q.* FROM "Question" q JOIN "Specialty" s ON s.id = q."specialtyId" JOIN "Doctor" d ON d.id = $1 WHERE q."doctorId" = d.id OR (q."doctorId" IS NULL AND s.name = d.specialty) ORDER BY q.id DESC`, [id]);
    return result.rows;
  }

  async answer(id: number, body: unknown) {
    let data = readBody(body, ['doctorId', 'answer']);
    let doctorId = readId(data.doctorId);
    let answer = readText(data.answer, 4000);
    let result = await this.pool.query(`UPDATE "Question" q SET "doctorId" = $1, answer = $2, "answeredAt" = now() FROM "Doctor" d, "Specialty" s WHERE q.id = $3 AND q."doctorId" IS NULL AND d.id = $1 AND s.id = q."specialtyId" AND s.name = d.specialty RETURNING q.*`, [doctorId, answer, readId(id)]);
    if (!result.rows.length) throw new ConflictException('Question unavailable, already answered or wrong specialty');
    return result.rows[0];
  }


}
