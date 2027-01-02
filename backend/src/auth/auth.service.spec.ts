import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { jest } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const mockDb = { query: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  const mockJwt = { signAsync: jest.fn<(...args: unknown[]) => Promise<string>>() };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(mockDb as never, mockJwt as never);
  });

  it('registers a patient with session and returns token + refreshToken + safe user', async () => {
    mockDb.query
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // email check
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 1,
          name: 'Azzouz',
          email: 'azzouz@example.com',
          role: 'PATIENT',
          phone: null,
          birthDate: null,
          gender: null,
          isActive: true,
          preferences: { language: 'ar' },
          tokenVersion: 0,
          createdAt: '2027-01-01T00:00:00Z',
        }],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 42 }] }); // session insert
    mockJwt.signAsync.mockResolvedValueOnce('jwt-token-123');

    const result = await service.register({
      name: 'Azzouz',
      email: 'Azzouz@Example.com',
      password: 'Password123',
    });

    expect(result.token).toBe('jwt-token-123');
    expect(result.accessToken).toBe('jwt-token-123');
    expect(result.refreshToken).toBeTruthy();
    expect(result.user.role).toBe('PATIENT');
    expect((result.user as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('throws ConflictException when email already exists', async () => {
    mockDb.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] });

    await expect(
      service.register({ name: 'Test', email: 'used@example.com', password: 'Password123' }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws UnauthorizedException when password is wrong', async () => {
    const hash = await bcrypt.hash('CorrectPass123', 10);
    mockDb.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{
        id: 1,
        name: 'Azzouz',
        email: 'azzouz@example.com',
        role: 'PATIENT',
        isActive: true,
        tokenVersion: 0,
        passwordHash: hash,
      }],
    });

    await expect(
      service.login({ email: 'azzouz@example.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('increments tokenVersion and revokes sessions on logoutAll', async () => {
    mockDb.query.mockResolvedValue({ rowCount: 1, rows: [] });
    const res = await service.logoutAll(5);
    expect(res).toEqual({ loggedOutAll: true });
    expect(mockDb.query).toHaveBeenCalledTimes(2);
  });
});
