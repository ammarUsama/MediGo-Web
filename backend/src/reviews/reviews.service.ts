import { Injectable, NotFoundException, OnModuleDestroy, BadRequestException } from '@nestjs/common';
import { Pool } from 'pg';
import { readBody, readId, readText, readRating } from '../shared/validation.js';

@Injectable()
export class ReviewsService implements OnModuleDestroy {
  private pool = new Pool({ connectionString: process.env.DATABASE_URL });

  async getAll(doctorId: number) {
    let id = readId(doctorId);
    let doctor = await this.pool.query('SELECT id FROM "Doctor" WHERE id = $1', [id]);
    if (!doctor.rows.length) throw new NotFoundException('Doctor not found');
    let result = await this.pool.query('SELECT id, rating, comment, "createdAt", ("patientId" = 900002) AS "isDemoOwner" FROM "Review" WHERE "doctorId" = $1 ORDER BY id DESC', [id]);
    let total = 0;
    for (let review of result.rows) total += review.rating;
    let average = 0;
    if (result.rows.length > 0) average = Math.round(total / result.rows.length * 100) / 100;
    return { doctorId: id, average, count: result.rows.length, reviews: result.rows };
  }

  async add(doctorId: number, body: unknown) {
    let data = readBody(body, ['patientId', 'rating', 'comment']);
    let patientId = readId(data.patientId);
    let rating = readRating(data.rating);
    let comment = data.comment === undefined || data.comment === null ? null : readText(data.comment, 1000);
    let result = await this.pool.query('INSERT INTO "Review" ("doctorId", "patientId", rating, comment) VALUES ($1, $2, $3, $4) RETURNING *', [readId(doctorId), patientId, rating, comment]);
    return result.rows[0];
  }

  async update(id: number, body: unknown) {
    let data = readBody(body, ['patientId', 'rating', 'comment']);
    let patientId = readId(data.patientId);
    if (data.rating === undefined && data.comment === undefined) throw new BadRequestException('No fields to update');
    let rating = data.rating === undefined ? null : readRating(data.rating);
    let comment = data.comment === undefined || data.comment === null ? null : readText(data.comment, 1000);
    let result = await this.pool.query('UPDATE "Review" SET rating = COALESCE($1, rating), comment = CASE WHEN $2 THEN $3 ELSE comment END WHERE id = $4 AND "patientId" = $5 RETURNING *', [rating, data.comment !== undefined, comment, readId(id), patientId]);
    if (!result.rows.length) throw new NotFoundException('Review not found');
    return result.rows[0];
  }

  async remove(id: number, body: unknown) {
    let patientId = readId(readBody(body, ['patientId']).patientId);
    let result = await this.pool.query('DELETE FROM "Review" WHERE id = $1 AND "patientId" = $2 RETURNING id', [readId(id), patientId]);
    if (!result.rows.length) throw new NotFoundException('Review not found');
    return { message: 'Review deleted', id };
  }

  async onModuleDestroy() { await this.pool.end(); }
}
