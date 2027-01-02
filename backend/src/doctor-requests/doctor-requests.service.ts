import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readText } from '../shared/validation.js';
import { validateAttachmentDataUrl } from '../shared/attachment-validation.js';
import type { SafeUser } from '../auth/auth.types.js';

@Injectable()
export class DoctorRequestsService {
  constructor(private readonly db: DatabaseService) {}

  async submit(user: SafeUser, body: unknown) {
    if (user.role !== 'PATIENT') {
      throw new ForbiddenException('Only patient accounts can submit a new doctor registration request');
    }

    const existingDoc = await this.db.query('SELECT id FROM "Doctor" WHERE "userId" = $1', [user.id]);
    if (existingDoc.rowCount && existingDoc.rowCount > 0) {
      throw new ConflictException('Account already has an approved doctor profile');
    }

    const data = readBody(body, [
      'name',
      'specialty',
      'nationalId',
      'birthDate',
      'gender',
      'university',
      'graduationYear',
      'licenseNo',
      'experienceYears',
      'currentWork',
      'personalPhoto',
      'nationalIdPhoto',
      'graduationCertificate',
      'licensePhoto',
      'experienceCertificate',
    ]);

    const name = readText(data.name, 120);
    const specialty = readText(data.specialty, 150);
    const nationalId = readText(data.nationalId, 50);
    const university = readText(data.university, 200);
    const licenseNo = readText(data.licenseNo, 80);

    const specCheck = await this.db.query('SELECT id FROM "Specialty" WHERE name = $1', [specialty]);
    if (!specCheck.rowCount) {
      throw new BadRequestException('Selected specialty does not exist');
    }

    const pending = await this.db.query(
      `SELECT id FROM "DoctorRequest" WHERE "userId" = $1 AND status = 'PENDING'`,
      [user.id],
    );
    if (pending.rowCount && pending.rowCount > 0) {
      throw new ConflictException('You already have a pending doctor application');
    }

    const gender = data.gender === undefined || data.gender === null || data.gender === ''
      ? null
      : (data.gender === 'MALE' || data.gender === 'FEMALE'
          ? data.gender
          : (() => { throw new BadRequestException('gender must be MALE or FEMALE'); })());

    const optText = (v: unknown, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    const optDoc = (v: unknown, field: string, allowPdf: boolean) =>
      v === undefined || v === null || v === ''
        ? null
        : validateAttachmentDataUrl(v, { fieldName: field, allowPdf, allowHttpUrl: false }).dataUrl;

    const res = await this.db.query(
      `INSERT INTO "DoctorRequest" (
         "userId", name, specialty, "nationalId", "birthDate", gender,
         university, "graduationYear", "licenseNo", "experienceYears", "currentWork",
         "personalPhoto", "nationalIdPhoto", "graduationCertificate", "licensePhoto", "experienceCertificate"
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        user.id,
        name,
        specialty,
        nationalId,
        optText(data.birthDate, 30),
        gender,
        university,
        optText(data.graduationYear, 20),
        licenseNo,
        optText(data.experienceYears, 30),
        optText(data.currentWork, 200),
        optDoc(data.personalPhoto, 'personalPhoto', false),
        optDoc(data.nationalIdPhoto, 'nationalIdPhoto', true),
        optDoc(data.graduationCertificate, 'graduationCertificate', true),
        optDoc(data.licensePhoto, 'licensePhoto', true),
        optDoc(data.experienceCertificate, 'experienceCertificate', true),
      ],
    );

    return res.rows[0];
  }

  async findLatestForUser(userId: number) {
    const res = await this.db.query(
      `SELECT * FROM "DoctorRequest" WHERE "userId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT 1`,
      [userId],
    );
    return res.rows[0] ?? null;
  }
}
