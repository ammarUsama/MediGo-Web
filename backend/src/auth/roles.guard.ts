import { ForbiddenException, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../shared/database.service.js';
import { ROLES_KEY } from './roles.decorator.js';
import type { AuthRequest, UserRole } from './auth.types.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowedRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowedRoles || allowedRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<AuthRequest>();
    const user = req.user;
    if (!user || !allowedRoles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to access this resource');
    }

    // Ensure a DOCTOR-only action belongs to an actually approved doctor profile
    if (user.role === 'DOCTOR' && allowedRoles.includes('DOCTOR')) {
      const doc = await this.db.query('SELECT id FROM "Doctor" WHERE "userId" = $1', [user.id]);
      if (!doc.rowCount) {
        throw new ForbiddenException('Doctor account is not approved yet');
      }
    }

    return true;
  }
}
