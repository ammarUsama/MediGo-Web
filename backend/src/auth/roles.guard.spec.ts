import { ForbiddenException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { RolesGuard } from './roles.guard.js';

describe('RolesGuard', () => {
  const mockReflector = { getAllAndOverride: jest.fn() };
  const mockDb = { query: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  let guard: RolesGuard;

  const makeContext = (user?: { id: number; role: string }) => ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new RolesGuard(mockReflector as never, mockDb as never);
  });

  it('blocks non-admin user from ADMIN route', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    await expect(guard.canActivate(makeContext({ id: 2, role: 'PATIENT' }) as never)).rejects.toThrow(ForbiddenException);
  });

  it('allows ADMIN on ADMIN route', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    await expect(guard.canActivate(makeContext({ id: 1, role: 'ADMIN' }) as never)).resolves.toBe(true);
  });

  it('blocks unapproved DOCTOR (no Doctor profile) from DOCTOR route', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(['DOCTOR']);
    mockDb.query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(guard.canActivate(makeContext({ id: 3, role: 'DOCTOR' }) as never)).rejects.toThrow(ForbiddenException);
  });
});
