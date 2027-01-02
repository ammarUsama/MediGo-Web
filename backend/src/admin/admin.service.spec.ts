import { ConflictException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { AdminService } from './admin.service.js';

describe('AdminService', () => {
  const mockDb = {
    query: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    connect: jest.fn(),
  };
  const mockEmail = { send: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  let service: AdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AdminService(mockDb as never, mockEmail as never);
  });

  it('prevents repeated approval of an already approved request', async () => {
    mockDb.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 5, status: 'APPROVED' }] });
    await expect(service.approveOne(5)).rejects.toThrow(ConflictException);
  });

  it('prevents repeated rejection of an already rejected request', async () => {
    mockDb.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 6, status: 'REJECTED' }] });
    await expect(service.rejectOne(6, { reason: 'Incomplete' })).rejects.toThrow(ConflictException);
  });
});
