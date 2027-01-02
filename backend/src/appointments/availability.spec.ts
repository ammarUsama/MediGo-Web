import { BadRequestException } from '@nestjs/common';
import {
  generateAvailableSlots,
  getZonedDayBoundsUtc,
  isSlotWithinWeeklySchedule,
  validateWeeklySchedule,
  zonedWallTimeToUtc,
} from './availability.js';

describe('Doctor weekly availability (Asia/Gaza Palestine Time Zone)', () => {
  it('accepts multiple non-overlapping periods on the same day', () => {
    const schedule = validateWeeklySchedule([
      { day: 'Sunday', from: '09:00', to: '12:00' },
      { day: 'Sunday', from: '14:00', to: '16:00' },
    ]);
    expect(schedule).toHaveLength(2);
  });

  it('rejects overlapping periods on the same day', () => {
    expect(() =>
      validateWeeklySchedule([
        { day: 'Monday', from: '09:00', to: '12:00' },
        { day: 'Monday', from: '11:30', to: '14:00' },
      ]),
    ).toThrow(BadRequestException);
  });

  it('generates slots in Asia/Gaza winter time (UTC+2) and excludes booked overlapping intervals', () => {
    // 2027-02-10 is Wednesday in winter (Asia/Gaza = UTC+2)
    // 10:00 local = 08:00 UTC, 10:30 local = 08:30 UTC
    const schedule = validateWeeklySchedule([{ day: 'Wednesday', from: '10:00', to: '12:00' }]);
    const bookedAt1030Local = zonedWallTimeToUtc(2027, 2, 10, 10, 30, 0, 'Asia/Gaza').toISOString();

    const slots = generateAvailableSlots(
      '2027-02-10',
      schedule,
      30,
      [{ scheduledAt: bookedAt1030Local, durationMinutes: 30 }],
      new Date('2027-02-01T00:00:00.000Z'),
      'Asia/Gaza',
    );

    expect(slots.map((s) => s.localStart)).toEqual(['10:00', '11:00', '11:30']);
    expect(slots[0].start).toBe('2027-02-10T08:00:00.000Z');
  });

  it('handles Asia/Gaza summer DST (UTC+3) consistently', () => {
    // July is summer in Asia/Gaza (UTC+3): 10:00 local = 07:00 UTC
    const summerSlot = zonedWallTimeToUtc(2027, 7, 14, 10, 0, 0, 'Asia/Gaza');
    expect(summerSlot.toISOString()).toBe('2027-07-14T07:00:00.000Z');

    const schedule = validateWeeklySchedule([{ day: 'Wednesday', from: '10:00', to: '12:00' }]);
    expect(isSlotWithinWeeklySchedule(summerSlot, 30, schedule, 'Asia/Gaza')).toBe(true);
    expect(isSlotWithinWeeklySchedule(new Date('2027-07-14T12:00:00.000Z'), 30, schedule, 'Asia/Gaza')).toBe(false);
  });

  it('computes full local day bounds in Asia/Gaza', () => {
    const { startUtc, endUtc } = getZonedDayBoundsUtc('2027-02-10', 'Asia/Gaza');
    expect(startUtc.toISOString()).toBe('2027-02-09T22:00:00.000Z');
    expect(endUtc.toISOString()).toBe('2027-02-10T22:00:00.000Z');
  });
});
