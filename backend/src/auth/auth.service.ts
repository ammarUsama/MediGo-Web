import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { DatabaseService } from '../shared/database.service.js';
import { readBody, readText } from '../shared/validation.js';
import type { SafeUser } from './auth.types.js';

interface UserRow extends SafeUser {
  passwordHash: string | null;
  tokenVersion: number;
}

interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwtService: JwtService,
  ) {}

  async register(body: unknown, meta: SessionMeta = {}) {
    const data = readBody(body, ['name', 'email', 'password', 'phone', 'birthDate', 'gender']);

    const name = readText(data.name, 120);
    if (name.length < 2) throw new BadRequestException('Name must be at least 2 characters');

    const email = this.readEmail(data.email);
    const password = this.readPassword(data.password);
    const phone = this.readOptionalPhone(data.phone);
    const birthDate = this.readBirthDate(data.birthDate);
    const gender = this.readGender(data.gender);

    const existing = await this.db.query('SELECT id FROM "User" WHERE lower(email) = $1', [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw new ConflictException('Email is already registered');
    }

    if (phone) {
      const phoneExists = await this.db.query('SELECT id FROM "User" WHERE phone = $1', [phone]);
      if (phoneExists.rowCount && phoneExists.rowCount > 0) {
        throw new ConflictException('Phone number is already registered');
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const inserted = await this.db.query<UserRow>(
      `INSERT INTO "User" (name, email, "passwordHash", role, phone, "birthDate", gender)
       VALUES ($1, $2, $3, 'PATIENT', $4, $5, $6)
       RETURNING id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "tokenVersion", "createdAt"`,
      [name, email, passwordHash, phone, birthDate, gender],
    );

    return this.createSessionResponse(inserted.rows[0], meta);
  }

  async login(body: unknown, meta: SessionMeta = {}) {
    const data = readBody(body, ['email', 'password']);
    const email = this.readEmail(data.email);
    const password = typeof data.password === 'string' ? data.password : '';
    if (!password) throw new BadRequestException('Password is required');

    const found = await this.db.query<UserRow>(
      `SELECT id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "tokenVersion", "createdAt", "passwordHash"
       FROM "User"
       WHERE lower(email) = $1`,
      [email],
    );

    const row = found.rows[0];
    if (!row || !row.passwordHash || !row.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const matched = await bcrypt.compare(password, row.passwordHash);
    if (!matched) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.createSessionResponse(row, meta);
  }

  async refresh(body: unknown, meta: SessionMeta = {}) {
    const data = readBody(body, ['refreshToken']);
    const refreshToken = readText(data.refreshToken, 500);
    const hash = this.hashToken(refreshToken);

    const sessRes = await this.db.query<{ id: number; userId: number }>(
      `SELECT id, "userId"
       FROM "UserSession"
       WHERE "refreshTokenHash" = $1 AND "revokedAt" IS NULL AND "expiresAt" > now()`,
      [hash],
    );
    const session = sessRes.rows[0];
    if (!session) throw new UnauthorizedException('Invalid or expired refresh token');

    const userRes = await this.db.query<UserRow>(
      `SELECT id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "tokenVersion", "createdAt"
       FROM "User"
       WHERE id = $1`,
      [session.userId],
    );
    const user = userRes.rows[0];
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or deleted');
    }

    // Rotate refresh token on the same session
    const nextRefresh = randomBytes(32).toString('hex');
    const nextHash = this.hashToken(nextRefresh);
    const days = Number(process.env.REFRESH_TOKEN_DAYS ?? 30);
    const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

    await this.db.query(
      `UPDATE "UserSession"
       SET "refreshTokenHash" = $1, "expiresAt" = $2, "userAgent" = COALESCE($3, "userAgent"), "ipAddress" = COALESCE($4, "ipAddress")
       WHERE id = $5`,
      [nextHash, expiresAt, meta.userAgent ?? null, meta.ipAddress ?? null, session.id],
    );

    const token = await this.jwtService.signAsync({
      sub: user.id,
      role: user.role,
      sid: session.id,
      tv: user.tokenVersion,
    });

    const { passwordHash: _p, tokenVersion: _tv, ...safeUser } = user;
    return {
      token,
      accessToken: token,
      refreshToken: nextRefresh,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
      user: safeUser,
    };
  }

  async logout(userId: number, sessionId?: number) {
    if (sessionId) {
      await this.db.query(
        `UPDATE "UserSession" SET "revokedAt" = now() WHERE id = $1 AND "userId" = $2 AND "revokedAt" IS NULL`,
        [sessionId, userId],
      );
    }
    return { loggedOut: true };
  }

  async logoutAll(userId: number) {
    await this.db.query(
      `UPDATE "User" SET "tokenVersion" = "tokenVersion" + 1, "updatedAt" = now() WHERE id = $1`,
      [userId],
    );
    await this.db.query(
      `UPDATE "UserSession" SET "revokedAt" = now() WHERE "userId" = $1 AND "revokedAt" IS NULL`,
      [userId],
    );
    return { loggedOutAll: true };
  }

  async listSessions(userId: number) {
    const res = await this.db.query(
      `SELECT id, "userAgent", "ipAddress", "expiresAt", "createdAt"
       FROM "UserSession"
       WHERE "userId" = $1 AND "revokedAt" IS NULL AND "expiresAt" > now()
       ORDER BY "createdAt" DESC`,
      [userId],
    );
    return res.rows;
  }

  private async createSessionResponse(row: UserRow, meta: SessionMeta) {
    const refreshToken = randomBytes(32).toString('hex');
    const refreshHash = this.hashToken(refreshToken);
    const days = Number(process.env.REFRESH_TOKEN_DAYS ?? 30);
    const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

    const sessRes = await this.db.query<{ id: number }>(
      `INSERT INTO "UserSession" ("userId", "refreshTokenHash", "userAgent", "ipAddress", "expiresAt")
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [row.id, refreshHash, meta.userAgent ?? null, meta.ipAddress ?? null, expiresAt],
    );

    const sessionId = sessRes.rows[0].id;
    const token = await this.jwtService.signAsync({
      sub: row.id,
      role: row.role,
      sid: sessionId,
      tv: row.tokenVersion,
    });

    const { passwordHash: _p, tokenVersion: _tv, ...safeUser } = row;
    return {
      token,
      accessToken: token,
      refreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
      user: safeUser,
    };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private readEmail(value: unknown): string {
    const text = readText(value, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      throw new BadRequestException('Invalid email format');
    }
    return text;
  }

  private readPassword(value: unknown): string {
    if (typeof value !== 'string' || value.length < 8 || value.length > 72) {
      throw new BadRequestException('Password must be between 8 and 72 characters');
    }
    return value;
  }

  private readOptionalPhone(value: unknown): string | null {
    if (value === undefined || value === null || value === '') return null;
    const text = readText(value, 30);
    if (!/^[+0-9\s()-]{7,20}$/.test(text)) {
      throw new BadRequestException('Invalid phone number format');
    }
    return text;
  }

  private readBirthDate(value: unknown): string | null {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException('birthDate must use YYYY-MM-DD format');
    }
    return value;
  }

  private readGender(value: unknown): 'MALE' | 'FEMALE' | null {
    if (value === undefined || value === null || value === '') return null;
    if (value !== 'MALE' && value !== 'FEMALE') {
      throw new BadRequestException('gender must be MALE or FEMALE');
    }
    return value;
  }
}
