import { ConflictException, ForbiddenException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { DoctorRequestsService } from './doctor-requests.service.js';

describe('DoctorRequestsService', () => {
  const mockDb = { query: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  let service: DoctorRequestsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DoctorRequestsService(mockDb as never);
  });

  it('blocks non-patient accounts from submitting doctor applications', async () => {
    await expect(
      service.submit({ id: 1, role: 'ADMIN' } as never, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects duplicate pending doctor application', async () => {
    mockDb.query
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // no doctor profile
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] }) // specialty exists
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 9 }] }); // pending request exists

    await expect(
      service.submit(
        { id: 10, role: 'PATIENT' } as never,
        {
          name: 'Dr. Rami',
          specialty: 'Demo Cardiology',
          nationalId: '400112233',
          university: 'IUG',
          licenseNo: 'LIC-99',
        },
      ),
    ).rejects.toThrow(ConflictException);
  });
});
