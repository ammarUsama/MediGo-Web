import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { ReviewsService } from './reviews.service.js';

describe('ReviewsService', () => {
  const mockDb = { query: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  let service: ReviewsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ReviewsService(mockDb as never);
  });

  it('blocks review when appointment is not DONE', async () => {
    mockDb.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 12, patientId: 10, doctorId: 5, status: 'CONFIRMED' }],
    });

    await expect(
      service.add(5, 10, { appointmentId: 12, rating: 5, comment: 'Great' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks duplicate review for the same appointment', async () => {
    mockDb.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 12, patientId: 10, doctorId: 5, status: 'DONE' }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 55 }] });

    await expect(
      service.add(5, 10, { appointmentId: 12, rating: 5 }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks patient from deleting another patient review', async () => {
    mockDb.query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 55, patientId: 99 }] });
    await expect(service.remove(55, 10)).rejects.toThrow(ForbiddenException);
  });
});
