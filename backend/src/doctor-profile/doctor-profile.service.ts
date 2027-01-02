import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../shared/database.service.js';
import { GeocodingService } from '../geocoding/geocoding.service.js';
import { readBody, readNumber, readText } from '../shared/validation.js';
import { validateAttachmentDataUrl } from '../shared/attachment-validation.js';
import { getAppTimeZone, isSlotWithinWeeklySchedule, validateWeeklySchedule } from '../appointments/availability.js';
import type { WeeklyPeriod } from '../appointments/availability.js';

@Injectable()
export class DoctorProfileService {
  constructor(
    private readonly db: DatabaseService,
    private readonly geocoding: GeocodingService,
  ) {}

  async getMyProfile(userId: number) {
    const res = await this.db.query('SELECT * FROM "Doctor" WHERE "userId" = $1', [userId]);
    if (!res.rows[0]) throw new NotFoundException('Doctor profile not found for this account');
    return res.rows[0];
  }

  async updateMyProfile(userId: number, body: unknown) {
    const allowed = [
      'displayName',
      'subSpecialty',
      'bio',
      'price',
      'priceHomeVisit',
      'pricePhoneConsult',
      'waitingMinutes',
      'slotDurationMinutes',
      'clinicName',
      'clinicCity',
      'clinicArea',
      'clinicStreet',
      'offersClinicVisit',
      'offersHomeVisit',
      'offersPhoneConsult',
      'bankPalestineNumber',
      'jawwalPayNumber',
      'personalImage',
      'clinicImages',
      'availableTimes',
    ];
    const data = readBody(body, allowed);

    const existing = await this.getMyProfile(userId);
    const updates: string[] = [];
    const values: unknown[] = [];

    const addField = (column: string, val: unknown, cast = '') => {
      values.push(val);
      updates.push(`${column} = $${values.length}${cast}`);
    };

    if (data.displayName !== undefined) addField('"displayName"', data.displayName ? readText(data.displayName, 120) : null);
    if (data.subSpecialty !== undefined) addField('"subSpecialty"', data.subSpecialty ? readText(data.subSpecialty, 150) : null);
    if (data.bio !== undefined) addField('bio', data.bio ? readText(data.bio, 2000) : null);
    if (data.price !== undefined) addField('price', readNumber(data.price, 0, 100000));
    if (data.priceHomeVisit !== undefined) addField('"priceHomeVisit"', data.priceHomeVisit === null ? null : readNumber(data.priceHomeVisit, 0, 100000));
    if (data.pricePhoneConsult !== undefined) addField('"pricePhoneConsult"', data.pricePhoneConsult === null ? null : readNumber(data.pricePhoneConsult, 0, 100000));
    if (data.waitingMinutes !== undefined) addField('"waitingMinutes"', readNumber(data.waitingMinutes, 0, 1440, false, true));
    if (data.slotDurationMinutes !== undefined) addField('"slotDurationMinutes"', readNumber(data.slotDurationMinutes, 10, 180, false, true));
    if (data.clinicName !== undefined) addField('"clinicName"', data.clinicName ? readText(data.clinicName, 150) : null);
    if (data.clinicCity !== undefined) addField('"clinicCity"', data.clinicCity ? readText(data.clinicCity, 100) : null);
    if (data.clinicArea !== undefined) addField('"clinicArea"', data.clinicArea ? readText(data.clinicArea, 100) : null);
    if (data.clinicStreet !== undefined) addField('"clinicStreet"', data.clinicStreet ? readText(data.clinicStreet, 150) : null);

    for (const [key, col] of [
      ['offersClinicVisit', '"offersClinicVisit"'],
      ['offersHomeVisit', '"offersHomeVisit"'],
      ['offersPhoneConsult', '"offersPhoneConsult"'],
    ] as const) {
      if (data[key] !== undefined) {
        if (typeof data[key] !== 'boolean') throw new BadRequestException(`${key} must be boolean`);
        addField(col, data[key]);
      }
    }

    if (data.bankPalestineNumber !== undefined) addField('"bankPalestineNumber"', data.bankPalestineNumber ? readText(data.bankPalestineNumber, 60) : null);
    if (data.jawwalPayNumber !== undefined) addField('"jawwalPayNumber"', data.jawwalPayNumber ? readText(data.jawwalPayNumber, 60) : null);

    if (data.personalImage !== undefined) {
      const val = data.personalImage === null || data.personalImage === ''
        ? null
        : validateAttachmentDataUrl(data.personalImage, { fieldName: 'personalImage', allowPdf: false, allowHttpUrl: true }).dataUrl;
      addField('"personalImage"', val);
    }

    if (data.clinicImages !== undefined) {
      if (!Array.isArray(data.clinicImages) || data.clinicImages.length > 10) {
        throw new BadRequestException('clinicImages must be an array of up to 10 images');
      }
      const cleanImages = data.clinicImages.map((img, i) =>
        validateAttachmentDataUrl(img, { fieldName: `clinicImages[${i}]`, allowPdf: false, allowHttpUrl: true }).dataUrl,
      );
      addField('"clinicImages"', JSON.stringify(cleanImages), '::jsonb');
    }

    let validatedSchedule: WeeklyPeriod[] | null = null;
    if (data.availableTimes !== undefined) {
      validatedSchedule = validateWeeklySchedule(data.availableTimes);
      addField('"availableTimes"', JSON.stringify(validatedSchedule), '::jsonb');
    }

    if (updates.length === 0) throw new BadRequestException('No fields provided to update');

    const addressChanged = data.clinicCity !== undefined || data.clinicArea !== undefined || data.clinicStreet !== undefined;
    if (addressChanged) {
      const addressParts = [
        data.clinicStreet !== undefined ? data.clinicStreet : existing.clinicStreet,
        data.clinicArea !== undefined ? data.clinicArea : existing.clinicArea,
        data.clinicCity !== undefined ? data.clinicCity : existing.clinicCity,
      ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

      const coords = addressParts.length > 0 ? await this.geocoding.geocode(addressParts.join(', ')) : null;
      addField('"clinicLat"', coords ? coords.lat : null);
      addField('"clinicLng"', coords ? coords.lng : null);
    }

    values.push(userId);
    const updated = await this.db.query(
      `UPDATE "Doctor" SET ${updates.join(', ')} WHERE "userId" = $${values.length} RETURNING *`,
      values,
    );

    const profile = updated.rows[0];

    let upcomingOutsideNewSchedule = 0;
    if (validatedSchedule) {
      const upcoming = await this.db.query<{ scheduledAt: string; durationMinutes: number }>(
        `SELECT "scheduledAt", "durationMinutes"
         FROM "Appointment"
         WHERE "doctorId" = $1 AND status IN ('PENDING', 'CONFIRMED') AND "scheduledAt" > now()`,
        [profile.id],
      );
      const tz = getAppTimeZone();
      for (const appt of upcoming.rows) {
        if (!isSlotWithinWeeklySchedule(new Date(appt.scheduledAt), appt.durationMinutes, validatedSchedule, tz)) {
          upcomingOutsideNewSchedule += 1;
        }
      }
    }

    return upcomingOutsideNewSchedule > 0
      ? { ...profile, warning: `${upcomingOutsideNewSchedule} existing upcoming appointment(s) remain preserved outside the new weekly hours` }
      : profile;
  }
}
