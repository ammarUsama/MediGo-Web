import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { AppointmentsService } from './appointments.service.js';
import { zonedWallTimeToUtc } from './availability.js';

const REAL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('AppointmentsService', () => {
  const mockClient = {
    query: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    release: jest.fn(),
  };
  const mockDb = {
    query: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    connect: jest.fn<() => Promise<typeof mockClient>>(),
  };
  const mockEmail = { send: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  let service: AppointmentsService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDb.connect.mockResolvedValue(mockClient);
    service = new AppointmentsService(mockDb as never, mockEmail as never);
  });

  it('rejects a new booking submitted without a valid payment receipt image', async () => {
    const slotIso = zonedWallTimeToUtc(2027, 2, 10, 10, 0, 0, 'Asia/Gaza').toISOString();
    await expect(
      service.book(10, {
        doctorId: 5,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slotIso,
        paymentMethod: 'BANK_OF_PALESTINE',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects overlapping appointment for the same doctor', async () => {
    const slotIso = zonedWallTimeToUtc(2027, 2, 10, 10, 0, 0, 'Asia/Gaza').toISOString();

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 5,
          name: 'Dr. Ali',
          price: 50,
          priceHomeVisit: null,
          pricePhoneConsult: null,
          slotDurationMinutes: 30,
          offersClinicVisit: true,
          offersHomeVisit: false,
          offersPhoneConsult: false,
          availableTimes: [{ day: 'Wednesday', from: '09:00', to: '13:00' }],
        }],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 99 }] }) // overlap
      .mockResolvedValueOnce({}); // ROLLBACK

    await expect(
      service.book(10, {
        doctorId: 5,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slotIso,
        paymentMethod: 'JAWWAL_PAY',
        paymentAttachment: REAL_PNG,
      }),
    ).rejects.toThrow(ConflictException);
    expect(mockClient.release).toHaveBeenCalled();
  });

  it('rejects booking outside doctor weekly hours in Asia/Gaza', async () => {
    const outsideIso = zonedWallTimeToUtc(2027, 2, 10, 15, 0, 0, 'Asia/Gaza').toISOString();

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{
          id: 5,
          name: 'Dr. Ali',
          price: 50,
          priceHomeVisit: null,
          pricePhoneConsult: null,
          slotDurationMinutes: 30,
          offersClinicVisit: true,
          offersHomeVisit: false,
          offersPhoneConsult: false,
          availableTimes: [{ day: 'Wednesday', from: '09:00', to: '12:00' }],
        }],
      })
      .mockResolvedValueOnce({}); // ROLLBACK

    await expect(
      service.book(10, {
        doctorId: 5,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: outsideIso,
        paymentMethod: 'BANK_OF_PALESTINE',
        paymentAttachment: REAL_PNG,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks PENDING -> DONE transition (only CONFIRMED -> DONE allowed)', async () => {
    mockDb.query
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 7, doctorUserId: 2, status: 'PENDING', patientEmail: 'p@test.com' }] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] });

    await expect(service.markDone(2, 7)).rejects.toThrow(ConflictException);
  });

  it('cancels appointment independently without altering paymentStatus to REFUNDED', async () => {
    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 7, patientId: 10, doctorUserId: 2, status: 'CONFIRMED', patientEmail: 'p@test.com' }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 7, status: 'CANCELLED', paymentStatus: 'CONFIRMED' }],
      })
      .mockResolvedValueOnce({}); // COMMIT

    const res = await service.cancel(2, 'DOCTOR', 7);
    expect(res.status).toBe('CANCELLED');
    expect(res.paymentStatus).toBe('CONFIRMED');
  });

  it('blocks unauthorized user from viewing appointment details and receipt', async () => {
    mockDb.query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 7, patientId: 10, doctorUserId: 2, paymentAttachment: REAL_PNG }],
    });

    await expect(service.getById(99, 'PATIENT', 7)).rejects.toThrow(ForbiddenException);
  });

  it('rejects invalid date range on transaction history filter', async () => {
    await expect(
      service.listTransactions(10, 'PATIENT', undefined, undefined, '2027-03-10', '2027-03-01'),
    ).rejects.toThrow(BadRequestException);
  });
});
