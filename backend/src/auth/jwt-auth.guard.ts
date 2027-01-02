import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../shared/database.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import type { AuthRequest, JwtPayload, SafeUser } from './auth.types.js';

interface GuardUserRow extends SafeUser {
  tokenVersion: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly db: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest<AuthRequest>();
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      if (isPublic) return true;
      throw new UnauthorizedException('Missing Authorization Bearer token');
    }

    const token = header.slice(7).trim();
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Empty token');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      if (isPublic) return true;
      throw new UnauthorizedException('Invalid or expired token');
    }

    const userRes = await this.db.query<GuardUserRow>(
      `SELECT id, name, email, role, phone, "birthDate", gender, "isActive", preferences, "tokenVersion", "createdAt"
       FROM "User"
       WHERE id = $1`,
      [payload.sub],
    );
    const row = userRes.rows[0];
    if (!row || !row.isActive || row.tokenVersion !== payload.tv) {
      if (isPublic) return true;
      throw new UnauthorizedException('Session is no longer valid');
    }

    if (payload.sid) {
      const sessRes = await this.db.query<{ id: number }>(
        `SELECT id FROM "UserSession"
         WHERE id = $1 AND "userId" = $2 AND "revokedAt" IS NULL AND "expiresAt" > now()`,
        [payload.sid, payload.sub],
      );
      if (!sessRes.rowCount) {
        if (isPublic) return true;
        throw new UnauthorizedException('Session has been logged out or expired');
      }
      req.sessionId = payload.sid;
    }

    const { tokenVersion: _tv, ...safeUser } = row;
    req.user = safeUser;
    return true;
  }
}
