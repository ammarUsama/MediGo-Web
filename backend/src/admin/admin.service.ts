import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { EmailService } from '../notifications/email.service.js';
import { readBody, readId, readNumber, readText } from '../shared/validation.js';

interface RequestWithEmail {
  id: number;
  userId: number;
  name: string;
  specialty: string;
  status: string;
  email: string;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly email: EmailService,
  ) {}

  async listDoctorRequests(status?: string, search?: string, page = '1', limit = '20') {
    if (status && !['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
      throw new BadRequestException('Invalid status filter');
    }
    const pageNum = readNumber(page, 1, 10000, true, true);
    const pageSize = readNumber(limit, 1, 100, true, true);
    const offset = (pageNum - 1) * pageSize;

    const statusVal = status || null;
    const searchVal = search?.trim() || null;

    const [itemsRes, countRes] = await Promise.all([
      this.db.query(
        `SELECT dr.*, u.email AS "userEmail", u.phone AS "userPhone"
         FROM "DoctorRequest" dr
         JOIN "User" u ON u.id = dr."userId"
         WHERE ($1::text IS NULL OR dr.status = $1)
           AND ($2::text IS NULL OR lower(dr.name) LIKE '%' || lower($2) || '%' OR lower(dr.specialty) LIKE '%' || lower($2) || '%')
         ORDER BY dr."createdAt" DESC, dr.id DESC
         LIMIT $3 OFFSET $4`,
        [statusVal, searchVal, pageSize, offset],
      ),
      this.db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM "DoctorRequest" dr
         WHERE ($1::text IS NULL OR dr.status = $1)
           AND ($2::text IS NULL OR lower(dr.name) LIKE '%' || lower($2) || '%' OR lower(dr.specialty) LIKE '%' || lower($2) || '%')`,
        [statusVal, searchVal],
      ),
    ]);

    return {
      items: itemsRes.rows,
      total: countRes.rows[0]?.total ?? 0,
      page: pageNum,
      limit: pageSize,
    };
  }

  async approveOne(requestId: number) {
    const existing = await this.db.query<{ id: number; status: string }>(
      'SELECT id, status FROM "DoctorRequest" WHERE id = $1',
      [requestId],
    );
    if (!existing.rows[0]) throw new NotFoundException('Doctor request not found');
    if (existing.rows[0].status !== 'PENDING') {
      throw new ConflictException(`Doctor request is already ${existing.rows[0].status}`);
    }

    const result = await this.bulkApprove({ requestIds: [requestId] });
    if (result.approved === 0) throw new ConflictException('Doctor request could not be approved');
    return { approved: true, id: requestId };
  }

  async rejectOne(requestId: number, body: unknown) {
    const existing = await this.db.query<{ id: number; status: string }>(
      'SELECT id, status FROM "DoctorRequest" WHERE id = $1',
      [requestId],
    );
    if (!existing.rows[0]) throw new NotFoundException('Doctor request not found');
    if (existing.rows[0].status !== 'PENDING') {
      throw new ConflictException(`Doctor request is already ${existing.rows[0].status}`);
    }

    const data = readBody(body ?? {}, ['reason']);
    const reason = data.reason ? readText(data.reason, 500) : 'Application rejected by admin';
    const result = await this.bulkReject({ requestIds: [requestId], reason });
    if (result.rejected === 0) throw new ConflictException('Doctor request could not be rejected');
    return { rejected: true, id: requestId, reason };
  }

  async bulkApprove(body: unknown) {
    const data = readBody(body, ['requestIds']);
    if (!Array.isArray(data.requestIds) || data.requestIds.length < 1 || data.requestIds.length > 100) {
      throw new BadRequestException('Provide 1 to 100 requestIds');
    }
    const ids = [...new Set(data.requestIds.map(readId))];

    const client = await this.db.connect();
    const approvedItems: RequestWithEmail[] = [];

    try {
      await client.query('BEGIN');

      const found = await client.query<RequestWithEmail>(
        `SELECT dr.id, dr."userId", dr.name, dr.specialty, dr.status, u.email
         FROM "DoctorRequest" dr
         JOIN "User" u ON u.id = dr."userId"
         WHERE dr.id = ANY($1::int[]) AND dr.status = 'PENDING'
         FOR UPDATE`,
        [ids],
      );

      for (const req of found.rows) {
        await client.query(
          `UPDATE "DoctorRequest"
           SET status = 'APPROVED', "rejectionReason" = NULL, "reviewedAt" = now()
           WHERE id = $1`,
          [req.id],
        );

        await client.query(
          `UPDATE "User" SET role = 'DOCTOR', "updatedAt" = now() WHERE id = $1`,
          [req.userId],
        );

        // 1. Check if this user already has a linked Doctor profile
        const byUser = await client.query('SELECT id FROM "Doctor" WHERE "userId" = $1', [req.userId]);
        if (!byUser.rowCount) {
          // 2. Link an existing unlinked Doctor record with same name & specialty if present (preserves reviews/questions)
          const unlinked = await client.query<{ id: number }>(
            `SELECT id FROM "Doctor"
             WHERE "userId" IS NULL AND lower(name) = lower($1) AND specialty = $2
             LIMIT 1 FOR UPDATE`,
            [req.name, req.specialty],
          );

          if (unlinked.rows[0]) {
            await client.query(
              `UPDATE "Doctor" SET "userId" = $1, "displayName" = COALESCE("displayName", $2) WHERE id = $3`,
              [req.userId, req.name, unlinked.rows[0].id],
            );
          } else {
            await client.query(
              `INSERT INTO "Doctor" (name, specialty, "userId", "displayName")
               VALUES ($1, $2, $3, $1)`,
              [req.name, req.specialty, req.userId],
            );
          }
        }

        approvedItems.push(req);
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    for (const item of approvedItems) {
      await this.email.send({
        to: item.email,
        subject: 'MediGo — Doctor Application Approved',
        html: `<p>Hello ${item.name}, your doctor application for ${item.specialty} has been approved.</p>`,
      });
    }

    return { approved: approvedItems.length };
  }

  async bulkReject(body: unknown) {
    const data = readBody(body, ['requestIds', 'reason']);
    if (!Array.isArray(data.requestIds) || data.requestIds.length < 1 || data.requestIds.length > 100) {
      throw new BadRequestException('Provide 1 to 100 requestIds');
    }
    const ids = [...new Set(data.requestIds.map(readId))];
    const reason = data.reason ? readText(data.reason, 500) : 'Application rejected by admin';

    const updated = await this.db.query<RequestWithEmail>(
      `UPDATE "DoctorRequest" dr
       SET status = 'REJECTED', "rejectionReason" = $2, "reviewedAt" = now()
       FROM "User" u
       WHERE dr."userId" = u.id AND dr.id = ANY($1::int[]) AND dr.status = 'PENDING'
       RETURNING dr.id, dr."userId", dr.name, dr.specialty, dr.status, u.email`,
      [ids, reason],
    );

    for (const item of updated.rows) {
      await this.email.send({
        to: item.email,
        subject: 'MediGo — Doctor Application Update',
        html: `<p>Hello ${item.name}, your doctor application was rejected. Reason: ${reason}</p>`,
      });
    }

    return { rejected: updated.rowCount ?? 0 };
  }

  async deleteDoctorRequest(id: number) {
    const res = await this.db.query('DELETE FROM "DoctorRequest" WHERE id = $1 RETURNING id', [id]);
    if (!res.rowCount) throw new NotFoundException('Doctor request not found');
    return { deleted: true, id };
  }
}
