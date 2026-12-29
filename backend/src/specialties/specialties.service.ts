import { ConflictException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { readBody, readText, readId } from '../shared/validation.js';

@Injectable()
export class SpecialtiesService implements OnModuleDestroy {
  private pool = new Pool({ connectionString: process.env.DATABASE_URL });

  async getAll() {
    let result = await this.pool.query('SELECT * FROM "Specialty" ORDER BY name');
    return result.rows;
  }

  async getById(id: number) {
    let result = await this.pool.query('SELECT * FROM "Specialty" WHERE id = $1', [readId(id)]);
    if (!result.rows.length) throw new NotFoundException('Specialty not found');
    return result.rows[0];
  }

  async add(body: unknown) {
    let name = readText(readBody(body, ['name']).name, 150);
    let result = await this.pool.query('INSERT INTO "Specialty" (name) VALUES ($1) RETURNING *', [name]);
    return result.rows[0];
  }

  async update(id: number, body: unknown) {
    let name = readText(readBody(body, ['name']).name, 150);
    let result = await this.pool.query('UPDATE "Specialty" SET name = $1 WHERE id = $2 RETURNING *', [name, readId(id)]);
    if (!result.rows.length) throw new NotFoundException('Specialty not found');
    return result.rows[0];
  }

  async remove(id: number) {
    let result;
    try {
      result = await this.pool.query('DELETE FROM "Specialty" WHERE id = $1 RETURNING id', [readId(id)]);
    } catch (error) {
      if ((error as { code?: string }).code === '23503') {
        throw new ConflictException('لا يمكن حذف التخصص لوجود أطباء أو أسئلة مرتبطة به');
      }
      throw error;
    }
    if (!result.rows.length) throw new NotFoundException('Specialty not found');
    return { message: 'Specialty deleted', id };
  }

  async onModuleDestroy() { await this.pool.end(); }
}
