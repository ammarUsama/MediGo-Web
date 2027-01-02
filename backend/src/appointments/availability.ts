import { BadRequestException } from '@nestjs/common';

export const DEFAULT_TIMEZONE = 'Asia/Gaza';

export const VALID_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export type WeekDayName = (typeof VALID_DAYS)[number];

export interface WeeklyPeriod {
  day: WeekDayName;
  from: string; // HH:MM in Palestine local time
  to: string;   // HH:MM in Palestine local time
}

export interface BookedInterval {
  scheduledAt: string | Date;
  durationMinutes: number;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getAppTimeZone(): string {
  return process.env.APP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
}

export function timeToMinutes(hhmm: string): number {
  const match = TIME_RE.exec(hhmm);
  if (!match) throw new BadRequestException(`Invalid time format "${hhmm}", expected HH:MM`);
  return Number(match[1]) * 60 + Number(match[2]);
}

export function validateWeeklySchedule(raw: unknown): WeeklyPeriod[] {
  if (!Array.isArray(raw)) {
    throw new BadRequestException('availableTimes must be an array of { day, from, to } objects');
  }
  if (raw.length > 50) {
    throw new BadRequestException('Too many availability periods (max 50)');
  }

  const parsed: WeeklyPeriod[] = [];
  const byDay = new Map<WeekDayName, { start: number; end: number }[]>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new BadRequestException('Each availability period must be an object');
    }
    const obj = item as Record<string, unknown>;
    for (const k of Object.keys(obj)) {
      if (!['day', 'from', 'to'].includes(k)) {
        throw new BadRequestException(`Unknown availability field: ${k}`);
      }
    }

    if (typeof obj.day !== 'string' || !VALID_DAYS.includes(obj.day as WeekDayName)) {
      throw new BadRequestException(`Invalid day "${String(obj.day)}". Use Sunday..Saturday`);
    }
    if (typeof obj.from !== 'string' || typeof obj.to !== 'string') {
      throw new BadRequestException('from and to must be HH:MM strings');
    }

    const start = timeToMinutes(obj.from);
    const end = timeToMinutes(obj.to);
    if (start >= end) {
      throw new BadRequestException(`Availability start (${obj.from}) must be before end (${obj.to})`);
    }

    const day = obj.day as WeekDayName;
    const existing = byDay.get(day) ?? [];
    for (const period of existing) {
      if (start < period.end && end > period.start) {
        throw new BadRequestException(`Overlapping availability periods on ${day}`);
      }
    }
    existing.push({ start, end });
    byDay.set(day, existing);

    parsed.push({ day, from: obj.from, to: obj.to });
  }

  return parsed;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: WeekDayName;
}

export function getZonedParts(date: Date, timeZone = getAppTimeZone()): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'long',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: get('weekday') as WeekDayName,
  };
}

/**
 * Converts a Palestine local wall-clock date+time (YYYY-MM-DD, hour, minute, second)
 * to a UTC Date instant, accurately handling Asia/Gaza Daylight Saving Time transitions.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
  timeZone = getAppTimeZone(),
): Date {
  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  // Two-pass fixed-point offset resolution handles DST transitions accurately
  let guess = targetAsUtcMs;
  for (let i = 0; i < 3; i++) {
    const p = getZonedParts(new Date(guess), timeZone);
    const renderedAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diff = targetAsUtcMs - renderedAsUtcMs;
    guess += diff;
    if (diff === 0) break;
  }
  return new Date(guess);
}

export function parseDateString(dateStr: string): { year: number; month: number; day: number } {
  const m = DATE_RE.exec(dateStr);
  if (!m) throw new BadRequestException('date must be in YYYY-MM-DD format');
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    throw new BadRequestException(`Invalid calendar date "${dateStr}"`);
  }
  return { year, month, day };
}

export function getZonedDayBoundsUtc(dateStr: string, timeZone = getAppTimeZone()): { startUtc: Date; endUtc: Date } {
  const { year, month, day } = parseDateString(dateStr);
  const startUtc = zonedWallTimeToUtc(year, month, day, 0, 0, 0, timeZone);
  // Next calendar day at 00:00:00 in the same time zone (safe across 23h/25h DST days)
  const nextCal = new Date(Date.UTC(year, month - 1, day + 1));
  const endUtc = zonedWallTimeToUtc(
    nextCal.getUTCFullYear(),
    nextCal.getUTCMonth() + 1,
    nextCal.getUTCDate(),
    0,
    0,
    0,
    timeZone,
  );
  return { startUtc, endUtc };
}

export function getWeekdayNameInZone(dateStr: string, timeZone = getAppTimeZone()): WeekDayName {
  const { year, month, day } = parseDateString(dateStr);
  // Noon local time avoids any midnight DST edge case
  const noonUtc = zonedWallTimeToUtc(year, month, day, 12, 0, 0, timeZone);
  return getZonedParts(noonUtc, timeZone).weekday;
}

export function intervalsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB;
}

export function isSlotWithinWeeklySchedule(
  scheduledAt: Date,
  durationMinutes: number,
  schedule: WeeklyPeriod[],
  timeZone = getAppTimeZone(),
): boolean {
  if (!Array.isArray(schedule) || schedule.length === 0) return false;

  const startParts = getZonedParts(scheduledAt, timeZone);
  const endDate = new Date(scheduledAt.getTime() + durationMinutes * 60_000);
  const endParts = getZonedParts(endDate, timeZone);

  // Appointment must start and end on the same local Palestine date
  if (
    startParts.year !== endParts.year ||
    startParts.month !== endParts.month ||
    startParts.day !== endParts.day
  ) {
    return false;
  }

  const startMin = startParts.hour * 60 + startParts.minute;
  const endMin = endParts.hour * 60 + endParts.minute;
  if (startParts.second !== 0 || endMin <= startMin) return false;

  return schedule.some((p) => {
    if (p.day !== startParts.weekday) return false;
    const pStart = timeToMinutes(p.from);
    const pEnd = timeToMinutes(p.to);
    return startMin >= pStart && endMin <= pEnd;
  });
}

export function generateAvailableSlots(
  dateStr: string,
  schedule: WeeklyPeriod[],
  slotDurationMinutes: number,
  booked: BookedInterval[],
  now: Date = new Date(),
  timeZone = getAppTimeZone(),
): { start: string; end: string; localStart: string; localEnd: string }[] {
  const { year, month, day } = parseDateString(dateStr);
  const dayName = getWeekdayNameInZone(dateStr, timeZone);

  const periods = schedule
    .filter((p) => p.day === dayName)
    .map((p) => ({ start: timeToMinutes(p.from), end: timeToMinutes(p.to) }))
    .sort((a, b) => a.start - b.start);

  const bookedRanges = booked.map((b) => {
    const startMs = new Date(b.scheduledAt).getTime();
    const endMs = startMs + (b.durationMinutes || slotDurationMinutes) * 60_000;
    return { startMs, endMs };
  });

  const slots: { start: string; end: string; localStart: string; localEnd: string }[] = [];
  const nowMs = now.getTime();

  for (const period of periods) {
    for (let m = period.start; m + slotDurationMinutes <= period.end; m += slotDurationMinutes) {
      const startH = Math.floor(m / 60);
      const startM = m % 60;
      const slotStartDate = zonedWallTimeToUtc(year, month, day, startH, startM, 0, timeZone);
      const slotStartMs = slotStartDate.getTime();
      const slotEndMs = slotStartMs + slotDurationMinutes * 60_000;

      if (slotStartMs <= nowMs) continue;

      const overlapsBooked = bookedRanges.some((r) =>
        intervalsOverlap(slotStartMs, slotEndMs, r.startMs, r.endMs),
      );
      if (!overlapsBooked) {
        const endParts = getZonedParts(new Date(slotEndMs), timeZone);
        slots.push({
          start: slotStartDate.toISOString(),
          end: new Date(slotEndMs).toISOString(),
          localStart: `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`,
          localEnd: `${String(endParts.hour).padStart(2, '0')}:${String(endParts.minute).padStart(2, '0')}`,
        });
      }
    }
  }

  return slots;
}
