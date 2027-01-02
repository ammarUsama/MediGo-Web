import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readNumber, readText } from '../shared/validation.js';
import type { SafeUser } from '../auth/auth.types.js';

@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) {}

  async getById(userId: number): Promise<SafeUser> {
    const result = await this.db.query<SafeUser>(
      `SELECT id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "createdAt"
       FROM "User" WHERE id = $1`,
      [userId],
    );
    if (!result.rows[0]) throw new NotFoundException('User not found');
    return result.rows[0];
  }

  async updateSelf(userId: number, body: unknown): Promise<SafeUser> {
    const data = readBody(body, ['name', 'phone', 'birthDate', 'gender', 'preferences']);
    const updates: string[] = [];
    const values: unknown[] = [];

    if (data.name !== undefined) {
      const name = readText(data.name, 120);
      if (name.length < 2) throw new BadRequestException('Name must be at least 2 characters');
      values.push(name);
      updates.push(`name = $${values.length}`);
    }

    if (data.phone !== undefined) {
      let phone: string | null = null;
      if (data.phone !== null && data.phone !== '') {
        phone = readText(data.phone, 30);
        if (!/^[+0-9\s()-]{7,20}$/.test(phone)) {
          throw new BadRequestException('Invalid phone number format');
        }
        const dup = await this.db.query('SELECT id FROM "User" WHERE phone = $1 AND id <> $2', [phone, userId]);
        if (dup.rowCount && dup.rowCount > 0) {
          throw new ConflictException('Phone number is already used by another account');
        }
      }
      values.push(phone);
      updates.push(`phone = $${values.length}`);
    }

    if (data.birthDate !== undefined) {
      let birthDate: string | null = null;
      if (data.birthDate !== null && data.birthDate !== '') {
        if (typeof data.birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.birthDate)) {
          throw new BadRequestException('birthDate must use YYYY-MM-DD format');
        }
        birthDate = data.birthDate;
      }
      values.push(birthDate);
      updates.push(`"birthDate" = $${values.length}`);
    }

    if (data.gender !== undefined) {
      let gender: string | null = null;
      if (data.gender !== null && data.gender !== '') {
        if (data.gender !== 'MALE' && data.gender !== 'FEMALE') {
          throw new BadRequestException('gender must be MALE or FEMALE');
        }
        gender = data.gender;
      }
      values.push(gender);
      updates.push(`gender = $${values.length}`);
    }

    if (data.preferences !== undefined) {
      const prefs = this.validatePreferences(data.preferences);
      values.push(JSON.stringify(prefs));
      updates.push(`preferences = $${values.length}::jsonb`);
    }

    if (updates.length === 0) {
      throw new BadRequestException('No fields provided to update');
    }

    updates.push('"updatedAt" = now()');
    values.push(userId);

    const result = await this.db.query<SafeUser>(
      `UPDATE "User" SET ${updates.join(', ')}
       WHERE id = $${values.length}
       RETURNING id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "createdAt"`,
      values,
    );

    if (!result.rows[0]) throw new NotFoundException('User not found');
    return result.rows[0];
  }

  async updatePreferences(userId: number, body: unknown): Promise<SafeUser> {
    const prefs = this.validatePreferences(body);
    const result = await this.db.query<SafeUser>(
      `UPDATE "User"
       SET preferences = COALESCE(preferences, '{}'::jsonb) || $1::jsonb, "updatedAt" = now()
       WHERE id = $2
       RETURNING id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "createdAt"`,
      [JSON.stringify(prefs), userId],
    );
    if (!result.rows[0]) throw new NotFoundException('User not found');
    return result.rows[0];
  }

  async deleteAccountSafely(userId: number) {
    const activeAppts = await this.db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM "Appointment" a
       LEFT JOIN "Doctor" d ON d.id = a."doctorId"
       WHERE (a."patientId" = $1 OR d."userId" = $1)
         AND a.status IN ('PENDING', 'CONFIRMED')`,
      [userId],
    );
    if ((activeAppts.rows[0]?.count ?? 0) > 0) {
      throw new ConflictException('Cannot delete account while active (PENDING or CONFIRMED) appointments exist');
    }

    const anyAppts = await this.db.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM "Appointment" WHERE "patientId" = $1`,
      [userId],
    );

    // If historical completed/cancelled appointments exist, deactivate and revoke sessions instead of breaking FK history
    if ((anyAppts.rows[0]?.count ?? 0) > 0) {
      const updated = await this.db.query(
        `UPDATE "User"
         SET "isActive" = false, "tokenVersion" = "tokenVersion" + 1, "updatedAt" = now()
         WHERE id = $1
         RETURNING id`,
        [userId],
      );
      if (!updated.rowCount) throw new NotFoundException('User not found');
      await this.db.query(`UPDATE "UserSession" SET "revokedAt" = now() WHERE "userId" = $1`, [userId]);
      return { deleted: false, deactivated: true, id: userId, message: 'Account deactivated to preserve medical appointment history' };
    }

    const result = await this.db.query('DELETE FROM "User" WHERE id = $1 RETURNING id', [userId]);
    if (!result.rowCount) throw new NotFoundException('User not found');
    return { deleted: true, deactivated: false, id: userId };
  }

  async listUsers(search?: string, role?: string, page = '1', limit = '20') {
    if (role && !['PATIENT', 'DOCTOR', 'ADMIN'].includes(role)) {
      throw new BadRequestException('Invalid role filter');
    }
    const pageNum = readNumber(page, 1, 10000, true, true);
    const pageSize = readNumber(limit, 1, 100, true, true);
    const offset = (pageNum - 1) * pageSize;

    const searchVal = search?.trim() || null;
    const roleVal = role || null;

    const [itemsRes, countRes] = await Promise.all([
      this.db.query<SafeUser>(
        `SELECT id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "createdAt"
         FROM "User"
         WHERE ($1::text IS NULL OR lower(name) LIKE '%' || lower($1) || '%' OR lower(email) LIKE '%' || lower($1) || '%')
           AND ($2::text IS NULL OR role = $2)
         ORDER BY "createdAt" DESC, id DESC
         LIMIT $3 OFFSET $4`,
        [searchVal, roleVal, pageSize, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM "User"
         WHERE ($1::text IS NULL OR lower(name) LIKE '%' || lower($1) || '%' OR lower(email) LIKE '%' || lower($1) || '%')
           AND ($2::text IS NULL OR role = $2)`,
        [searchVal, roleVal],
      ),
    ]);

    return {
      items: itemsRes.rows,
      total: countRes.rows[0]?.total ?? 0,
      page: pageNum,
      limit: pageSize,
    };
  }

  async setAccountStatus(userId: number, body: unknown) {
    const data = readBody(body, ['isActive']);
    if (typeof data.isActive !== 'boolean') {
      throw new BadRequestException('isActive must be boolean');
    }
    const result = await this.db.query<SafeUser>(
      `UPDATE "User"
       SET "isActive" = $1,
           "tokenVersion" = CASE WHEN $1 = false THEN "tokenVersion" + 1 ELSE "tokenVersion" END,
           "updatedAt" = now()
       WHERE id = $2
       RETURNING id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "createdAt"`,
      [data.isActive, userId],
    );
    if (!result.rows[0]) throw new NotFoundException('User not found');
    if (!data.isActive) {
      await this.db.query(`UPDATE "UserSession" SET "revokedAt" = now() WHERE "userId" = $1`, [userId]);
    }
    return result.rows[0];
  }

  private validatePreferences(raw: unknown) {
    const data = readBody(raw, ['language', 'theme', 'emailNotifications']);
    const out: Record<string, unknown> = {};
    if (data.language !== undefined) {
      if (data.language !== 'ar' && data.language !== 'en') {
        throw new BadRequestException('language must be ar or en');
      }
      out.language = data.language;
    }
    if (data.theme !== undefined) {
      if (data.theme !== 'light' && data.theme !== 'dark') {
        throw new BadRequestException('theme must be light or dark');
      }
      out.theme = data.theme;
    }
    if (data.emailNotifications !== undefined) {
      if (typeof data.emailNotifications !== 'boolean') {
        throw new BadRequestException('emailNotifications must be boolean');
      }
      out.emailNotifications = data.emailNotifications;
    }
    if (Object.keys(out).length === 0) {
      throw new BadRequestException('Provide at least one preference field');
    }
    return out;
  }
}
