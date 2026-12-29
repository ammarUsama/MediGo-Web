import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { readBody, readText, readId } from '../shared/validation.js';
import { db } from '../prisma/db.js';

@Injectable()
export class DoctorsService implements OnModuleDestroy {
  private pool = new Pool({ connectionString: process.env.DATABASE_URL });

  async getAllDoctors(search?: string, specialty?: string, sort?: string, page?: string, limit?: string) {
    for (let value of [search, specialty, sort, page, limit]) {
      if (value !== undefined && typeof value !== 'string') throw new BadRequestException('Invalid query parameter');
    }
    let order = 'd.id ASC';
    if (sort === 'name') order = 'd.name ASC, d.id ASC';
    else if (sort === 'name-desc') order = 'd.name DESC, d.id ASC';
    else if (sort === 'rating') order = 'COALESCE(r.average, 0) DESC, d.id ASC';
    else if (sort === 'reviews') order = 'COALESCE(r.count, 0) DESC, d.id ASC';
    else if (sort && sort !== 'id') throw new BadRequestException('Invalid sort');
    let values: unknown[] = [search || null, specialty || null];
    let sql = 'SELECT d.*, COALESCE(r.average, 0)::float AS "ratingAvg", COALESCE(r.count, 0)::int AS "ratingCount" FROM "Doctor" d LEFT JOIN (SELECT "doctorId", AVG(rating) AS average, COUNT(*) AS count FROM "Review" GROUP BY "doctorId") r ON r."doctorId" = d.id WHERE ($1::text IS NULL OR strpos(lower(d.name), lower($1)) > 0) AND ($2::text IS NULL OR lower(d.specialty) = lower($2)) ORDER BY ' + order;
    if (page !== undefined || limit !== undefined) {
      let pageNumber = this.positiveNumber(page ?? '1');
      let pageSize = this.positiveNumber(limit ?? '10');
      if (pageSize > 100) throw new BadRequestException('Maximum limit is 100');
      let start = (pageNumber - 1) * pageSize;
      if (!Number.isSafeInteger(start)) throw new BadRequestException('Invalid page');
      sql += ' LIMIT $3 OFFSET $4';
      values.push(pageSize, start);
    }
    let result = await this.pool.query(sql, values);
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
    let doctor = await db.orm.public.Doctor.where({ id: readId(id) }).first();
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor;
  }

  async addDoctor(body: unknown) {
    let data = this.validateBody(body, false);
    let result = await this.pool.query(
      'INSERT INTO "Doctor" (name, specialty) VALUES ($1, $2) RETURNING *',
      [data.name, data.specialty],
    );
    return result.rows[0];
  }

  async updateDoctor(id: number, body: unknown) {
    let data = this.validateBody(body, true);
    let result = await this.pool.query(
      'UPDATE "Doctor" SET name = COALESCE($1, name), specialty = COALESCE($2, specialty) WHERE id = $3 RETURNING *',
      [data.name ?? null, data.specialty ?? null, readId(id)],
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
    let input = readBody(body, ['name', 'specialty']);
    let data: { name?: string; specialty?: string } = {};
    if (input.name !== undefined) {
      data.name = readText(input.name, 150);
    }
    if (input.specialty !== undefined) {
      data.specialty = readText(input.specialty, 150);
    }
    if (!partial && (!data.name || !data.specialty)) throw new BadRequestException('Name and specialty are required');
    if (partial && !data.name && !data.specialty) throw new BadRequestException('No fields to update');
    return data;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
