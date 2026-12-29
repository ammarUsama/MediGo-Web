import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readText, readId } from '../shared/validation.js';
import { readNumber } from '../shared/validation.js';
import { rankDoctors } from './recommendation.js';
import type { Candidate } from './recommendation.js';

@Injectable()
export class DoctorsService {
  constructor(private readonly pool: DatabaseService) {}

  async getAllDoctors(search?: string, specialty?: string, sort?: string, page?: string, limit?: string, minPrice?: string, maxPrice?: string, minRating?: string, maxWait?: string) {
    for (let value of [search, specialty, sort, page, limit, minPrice, maxPrice, minRating, maxWait]) {
      if (value !== undefined && typeof value !== 'string') throw new BadRequestException('Invalid query parameter');
    }
    let order = 'd.id ASC';
    if (sort === 'name') order = 'd.name ASC, d.id ASC';
    else if (sort === 'name-desc') order = 'd.name DESC, d.id ASC';
    else if (sort === 'rating') order = 'COALESCE(r.average, 0) DESC, d.id ASC';
    else if (sort === 'reviews') order = 'COALESCE(r.count, 0) DESC, d.id ASC';
    else if (sort === 'price') order = 'd.price ASC NULLS LAST, d.id ASC';
    else if (sort === 'price-desc') order = 'd.price DESC NULLS LAST, d.id ASC';
    else if (sort === 'wait') order = 'd."waitingMinutes" ASC NULLS LAST, d.id ASC';
    else if (sort && sort !== 'id') throw new BadRequestException('Invalid sort');
    let low = minPrice === undefined ? null : readNumber(minPrice, 0, 100000, true);
    let high = maxPrice === undefined ? null : readNumber(maxPrice, 0, 100000, true);
    let rating = minRating === undefined ? null : readNumber(minRating, 0, 5, true);
    let wait = maxWait === undefined ? null : readNumber(maxWait, 0, 1440, true, true);
    if (low !== null && high !== null && low > high) throw new BadRequestException('Invalid price range');
    let values: unknown[] = [search || null, specialty || null, low, high, rating, wait];
    let sql = 'SELECT d.*, COALESCE(r.average, 0)::float AS "ratingAvg", COALESCE(r.count, 0)::int AS "ratingCount" FROM "Doctor" d LEFT JOIN (SELECT "doctorId", AVG(rating) AS average, COUNT(*) AS count FROM "Review" GROUP BY "doctorId") r ON r."doctorId" = d.id WHERE ($1::text IS NULL OR strpos(lower(d.name), lower($1)) > 0) AND ($2::text IS NULL OR lower(d.specialty) = lower($2)) AND ($3::numeric IS NULL OR d.price >= $3) AND ($4::numeric IS NULL OR d.price <= $4) AND ($5::numeric IS NULL OR COALESCE(r.average, 0) >= $5) AND ($6::int IS NULL OR d."waitingMinutes" <= $6) ORDER BY ' + order;
    if (page !== undefined || limit !== undefined) {
      let pageNumber = this.positiveNumber(page ?? '1');
      let pageSize = this.positiveNumber(limit ?? '10');
      if (pageSize > 100) throw new BadRequestException('Maximum limit is 100');
      let start = (pageNumber - 1) * pageSize;
      if (!Number.isSafeInteger(start)) throw new BadRequestException('Invalid page');
      sql += ' LIMIT $7 OFFSET $8';
      values.push(pageSize, start);
    }
    let result = await this.pool.query(sql, values);
    return result.rows;
  }

  async recommend(body: unknown) {
    const data = readBody(body, ['specialty', 'budget', 'maxWait']);
    const specialty = readText(data.specialty, 150);
    const budget = readNumber(data.budget, 0, 100000);
    const maxWait = readNumber(data.maxWait, 0, 1440, false, true);
    const criteria = { specialty, budget, maxWait };
    const result = await this.pool.query<Candidate>(`SELECT d.id, d.name, d.price, d."waitingMinutes", COALESCE(AVG(r.rating), 0)::float AS "ratingAvg", COUNT(r.id)::int AS "ratingCount" FROM "Doctor" d LEFT JOIN "Review" r ON r."doctorId" = d.id WHERE d.specialty = $1 AND d.price <= $2 AND d."waitingMinutes" <= $3 GROUP BY d.id`, [specialty, budget, maxWait]);
    const results = rankDoctors(result.rows, budget, maxWait);
    const saved = await this.pool.query('INSERT INTO "DoctorRecommendation" (criteria, results) VALUES ($1::jsonb, $2::jsonb) RETURNING id, "createdAt"', [JSON.stringify(criteria), JSON.stringify(results)]);
    return { ...saved.rows[0], criteria, results };
  }

  async specialtyStats() {
    const result = await this.pool.query(`SELECT s.id, s.name, COUNT(DISTINCT d.id)::int AS "doctorCount", COUNT(r.id)::int AS "reviewCount", COALESCE(AVG(r.rating), 0)::float AS "ratingAvg" FROM "Specialty" s LEFT JOIN "Doctor" d ON d.specialty = s.name LEFT JOIN "Review" r ON r."doctorId" = d.id GROUP BY s.id, s.name ORDER BY s.name`);
    return result.rows;
  }

  async bulkSpecialty(body: unknown) {
    let data = readBody(body, ['ids', 'specialty']);
    if (!Array.isArray(data.ids) || data.ids.length < 1 || data.ids.length > 100) throw new BadRequestException('Select 1 to 100 doctors');
    let ids = [...new Set(data.ids.map(readId))];
    let specialty = readText(data.specialty, 150);
    let client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      let exists = await client.query('SELECT id FROM "Specialty" WHERE name = $1 FOR SHARE', [specialty]);
      if (!exists.rowCount) throw new BadRequestException('Specialty not found');
      let result = await client.query('UPDATE "Doctor" SET specialty = $1 WHERE id = ANY($2::int[]) RETURNING id', [specialty, ids]);
      if (result.rowCount !== ids.length) throw new NotFoundException('One or more doctors not found');
      await client.query('COMMIT');
      return { updated: result.rowCount };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async getDoctorById(id: number) {
    const { db } = await import('../prisma/db.js');
    let doctor = await db.orm.public.Doctor.where({ id: readId(id) }).first();
    if (!doctor) throw new NotFoundException('Doctor not found');
    let result = await this.pool.query('SELECT d.*, COALESCE(r.average, 0)::float AS "ratingAvg", COALESCE(r.count, 0)::int AS "ratingCount" FROM "Doctor" d LEFT JOIN (SELECT "doctorId", AVG(rating) AS average, COUNT(*) AS count FROM "Review" GROUP BY "doctorId") r ON r."doctorId" = d.id WHERE d.id = $1', [id]);
    if (!result.rows.length) throw new NotFoundException('Doctor not found');
    return result.rows[0];
  }

  async addDoctor(body: unknown) {
    let data = this.validateBody(body, false);
    let result = await this.pool.query(
      'INSERT INTO "Doctor" (name, specialty, price, "waitingMinutes", bio) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [data.name, data.specialty, data.price ?? null, data.waitingMinutes ?? null, data.bio ?? null],
    );
    return result.rows[0];
  }

  async updateDoctor(id: number, body: unknown) {
    let data = this.validateBody(body, true);
    let result = await this.pool.query(
      'UPDATE "Doctor" SET name = COALESCE($1, name), specialty = COALESCE($2, specialty), price = CASE WHEN $4 THEN $5 ELSE price END, "waitingMinutes" = CASE WHEN $6 THEN $7 ELSE "waitingMinutes" END, bio = CASE WHEN $8 THEN $9 ELSE bio END WHERE id = $3 RETURNING *',
      [data.name ?? null, data.specialty ?? null, readId(id), data.price !== undefined, data.price ?? null, data.waitingMinutes !== undefined, data.waitingMinutes ?? null, data.bio !== undefined, data.bio ?? null],
    );
    if (result.rowCount === 0) throw new NotFoundException('Doctor not found');
    return result.rows[0];
  }

  async deleteDoctor(id: number) {
    let result = await this.pool.query('DELETE FROM "Doctor" WHERE id = $1 RETURNING id', [readId(id)]);
    if (result.rowCount === 0) throw new NotFoundException('Doctor not found');
    return { message: 'Doctor deleted', id: id };
  }

  private positiveNumber(value: string) {
    if (!/^\d+$/.test(value)) throw new BadRequestException('Invalid page or limit');
    let number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1) throw new BadRequestException('Invalid page or limit');
    return number;
  }

  private validateBody(body: unknown, partial: boolean) {
    let input = readBody(body, ['name', 'specialty', 'price', 'waitingMinutes', 'bio']);
    let data: { name?: string; specialty?: string; price?: number | null; waitingMinutes?: number | null; bio?: string | null } = {};
    if (input.name !== undefined) {
      data.name = readText(input.name, 150);
    }
    if (input.specialty !== undefined) {
      data.specialty = readText(input.specialty, 150);
    }
    if (!partial && (!data.name || !data.specialty)) throw new BadRequestException('Name and specialty are required');
    if (input.price !== undefined) data.price = input.price === null ? null : readNumber(input.price, 0, 100000);
    if (input.waitingMinutes !== undefined) data.waitingMinutes = input.waitingMinutes === null ? null : readNumber(input.waitingMinutes, 0, 1440, false, true);
    if (input.bio !== undefined) data.bio = input.bio === null ? null : readText(input.bio, 2000);
    if (partial && Object.keys(data).length === 0) throw new BadRequestException('No fields to update');
    return data;
  }


}
