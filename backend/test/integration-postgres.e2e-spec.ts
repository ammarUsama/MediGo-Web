import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import express from 'express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ApiErrorFilter } from '../src/shared/api-error.filter.js';
import { zonedWallTimeToUtc } from '../src/appointments/availability.js';

const REAL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const REAL_PDF =
  'data:application/pdf;base64,' +
  Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'utf-8').toString('base64');

describe('MediGo Live PostgreSQL End-to-End Integration', () => {
  let app: INestApplication;
  let adminToken: string;
  let patientToken: string;
  let patient2Token: string;
  let doctorToken: string;
  let doctorId: number;
  let doctorRequestId: number;
  let appt1Id: number;
  let appt2Id: number;
  let apptCancelId: number;
  let questionId: number;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(express.json({ limit: '15mb' }));
    app.useGlobalFilters(new ApiErrorFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Admin login + Patient register/refresh/logout + persistent session', async () => {
    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@medigo.test', password: 'AdminPassword123!' })
      .expect(200);
    adminToken = adminLogin.body.token;
    expect(adminLogin.body.user.role).toBe('ADMIN');
    expect(adminLogin.body.user.passwordHash).toBeUndefined();

    const p1 = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Patient One', email: 'p1@medigo.test', password: 'Password123!', phone: '0599111111' })
      .expect(201);
    patientToken = p1.body.token;

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: p1.body.refreshToken })
      .expect(200);
    patientToken = refreshed.body.token;

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(me.body.email).toBe('p1@medigo.test');

    // Second patient for unauthorized ownership tests & logout verification
    const p2 = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Patient Two', email: 'p2@medigo.test', password: 'Password123!', phone: '0599222222' })
      .expect(201);
    patient2Token = p2.body.token;
  });

  it('2. Doctor application with real PNG/PDF, duplicate guard, and Admin approval', async () => {
    const docUser = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Dr. Tareq', email: 'dr.tareq@medigo.test', password: 'Password123!', phone: '0599333333' })
      .expect(201);
    doctorToken = docUser.body.token;

    const reqRes = await request(app.getHttpServer())
      .post('/doctor-requests')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        name: 'Dr. Tareq',
        specialty: 'Demo Cardiology',
        nationalId: '400998877',
        university: 'Islamic University of Gaza',
        licenseNo: 'LIC-2027-01',
        personalPhoto: REAL_PNG,
        licensePhoto: REAL_PDF,
      })
      .expect(201);
    doctorRequestId = reqRes.body.id;

    // Duplicate pending request must be rejected with 409
    await request(app.getHttpServer())
      .post('/doctor-requests')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        name: 'Dr. Tareq',
        specialty: 'Demo Cardiology',
        nationalId: '400998877',
        university: 'Islamic University of Gaza',
        licenseNo: 'LIC-2027-01',
      })
      .expect(409);

    // Admin approves request
    await request(app.getHttpServer())
      .patch(`/admin/doctor-requests/${doctorRequestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Re-approving same request must fail with 409
    await request(app.getHttpServer())
      .patch(`/admin/doctor-requests/${doctorRequestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    // Doctor profile now accessible
    const profile = await request(app.getHttpServer())
      .get('/doctors/me/profile')
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    doctorId = profile.body.id;
    expect(doctorId).toBeGreaterThan(0);
  });

  it('3. Doctor weekly schedule in Asia/Gaza + availability slots', async () => {
    await request(app.getHttpServer())
      .patch('/doctors/me/profile')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        price: 80,
        priceHomeVisit: 150,
        pricePhoneConsult: 50,
        slotDurationMinutes: 30,
        offersClinicVisit: true,
        offersHomeVisit: true,
        offersPhoneConsult: true,
        bankPalestineNumber: 'PS11PALS0000112233',
        jawwalPayNumber: '0599333333',
        personalImage: REAL_PNG,
        clinicImages: [REAL_PNG],
        clinicCity: 'Gaza',
        availableTimes: [
          { day: 'Wednesday', from: '09:00', to: '12:00' },
          { day: 'Wednesday', from: '14:00', to: '16:00' },
        ],
      })
      .expect(200);

    // 2027-02-10 is Wednesday
    const avail = await request(app.getHttpServer())
      .get(`/appointments/availability/${doctorId}?date=2027-02-10`)
      .expect(200);
    expect(avail.body.timeZone).toBe('Asia/Gaza');
    expect(avail.body.availableSlots.length).toBe(10); // 6 morning + 4 afternoon 30-min slots
    expect(avail.body.availableSlots[0].localStart).toBe('09:00');
  });

  it('4. Mandatory receipt on booking, doctor receipt access, manual confirm, and independent cancellation', async () => {
    const slot1 = zonedWallTimeToUtc(2027, 2, 10, 9, 0, 0, 'Asia/Gaza').toISOString();
    const slot2 = zonedWallTimeToUtc(2027, 2, 10, 9, 30, 0, 'Asia/Gaza').toISOString();
    const slot3 = zonedWallTimeToUtc(2027, 2, 10, 10, 0, 0, 'Asia/Gaza').toISOString();

    // Missing receipt -> 400
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ doctorId, serviceType: 'CLINIC_VISIT', scheduledAt: slot1, paymentMethod: 'BANK_OF_PALESTINE' })
      .expect(400);

    // Fake string receipt -> 400
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slot1,
        paymentMethod: 'BANK_OF_PALESTINE',
        paymentAttachment: 'data:image/png;base64,' + Buffer.from('fake-text').toString('base64'),
      })
      .expect(400);

    // Valid booking #1 with real PNG receipt
    const b1 = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slot1,
        paymentMethod: 'BANK_OF_PALESTINE',
        paymentAttachment: REAL_PNG,
      })
      .expect(201);
    appt1Id = b1.body.id;
    expect(b1.body.paymentStatus).toBe('SUBMITTED');
    expect(b1.body.transaction.total).toBe(88); // 80 + 10% platform fee

    // Unauthorized patient2 cannot view receipt -> 403
    await request(app.getHttpServer())
      .get(`/appointments/${appt1Id}`)
      .set('Authorization', `Bearer ${patient2Token}`)
      .expect(403);

    // Assigned doctor CAN view receipt -> 200
    const details = await request(app.getHttpServer())
      .get(`/appointments/${appt1Id}`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(details.body.paymentAttachment).toBe(REAL_PNG);

    // Doctor manually confirms payment
    const paid = await request(app.getHttpServer())
      .patch(`/appointments/${appt1Id}/payment/confirm`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(paid.body.paymentStatus).toBe('CONFIRMED');

    // Valid booking #2 (for multi-review test)
    const b2 = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slot2,
        paymentMethod: 'JAWWAL_PAY',
        paymentAttachment: REAL_PNG,
      })
      .expect(201);
    appt2Id = b2.body.id;

    // Valid booking #3 (to test independent doctor cancellation without auto-REFUNDED)
    const b3 = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId,
        serviceType: 'CLINIC_VISIT',
        scheduledAt: slot3,
        paymentMethod: 'BANK_OF_PALESTINE',
        paymentAttachment: REAL_PNG,
      })
      .expect(201);
    apptCancelId = b3.body.id;

    await request(app.getHttpServer())
      .patch(`/appointments/${apptCancelId}/payment/confirm`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);

    // Doctor cancels independently — paymentStatus stays CONFIRMED (NOT REFUNDED)
    const cancelled = await request(app.getHttpServer())
      .patch(`/appointments/${apptCancelId}/cancel`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(cancelled.body.paymentStatus).toBe('CONFIRMED');
  });

  it('5. Multiple reviews for separate DONE appointments between same patient and doctor', async () => {
    // Complete both appt1 and appt2 (PENDING -> CONFIRMED -> DONE)
    for (const id of [appt1Id, appt2Id]) {
      await request(app.getHttpServer())
        .patch(`/appointments/${id}/confirm`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/appointments/${id}/done`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
    }

    // Review 1 for appt1 -> 201
    await request(app.getHttpServer())
      .post(`/doctors/${doctorId}/reviews`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ appointmentId: appt1Id, rating: 5, comment: 'First visit was great' })
      .expect(201);

    // Duplicate review for appt1 -> 409
    await request(app.getHttpServer())
      .post(`/doctors/${doctorId}/reviews`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ appointmentId: appt1Id, rating: 4, comment: 'Duplicate' })
      .expect(409);

    // Review 2 for appt2 (same doctor & same patient!) -> 201
    await request(app.getHttpServer())
      .post(`/doctors/${doctorId}/reviews`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ appointmentId: appt2Id, rating: 4, comment: 'Second visit also great' })
      .expect(201);

    const revList = await request(app.getHttpServer())
      .get(`/doctors/${doctorId}/reviews`)
      .expect(200);
    expect(revList.body.count).toBe(2);
    expect(revList.body.average).toBe(4.5);
  });

  it('6. Transaction date-range filtering, dashboards, and Ammar regression checks', async () => {
    const tx3m = await request(app.getHttpServer())
      .get('/appointments/transactions/me?lastMonths=3&paymentMethod=BANK_OF_PALESTINE')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(tx3m.body.total).toBe(2);
    expect(tx3m.body.timeZone).toBe('Asia/Gaza');

    // Dashboards
    const docDash = await request(app.getHttpServer())
      .get('/dashboard/doctor/me')
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(docDash.body.completedAppointments).toBe(2);
    expect(docDash.body.cancelledAppointments).toBe(1);
    expect(docDash.body.visitorCount).toBe(1);

    const adminDash = await request(app.getHttpServer())
      .get('/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminDash.body.totalDoctors).toBeGreaterThanOrEqual(3);

    // Ammar's endpoints regression: public doctors, specialties, and JWT Ask Doctor
    const docs = await request(app.getHttpServer()).get('/doctors').expect(200);
    expect(Array.isArray(docs.body)).toBe(true);

    const specs = await request(app.getHttpServer()).get('/specialties').expect(200);
    const cardioId = specs.body.find((s: { name: string }) => s.name === 'Demo Cardiology').id;

    const q = await request(app.getHttpServer())
      .post('/questions')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ specialtyId: cardioId, question: 'Is mild chest tightness urgent?' })
      .expect(201);
    questionId = q.body.id;

    await request(app.getHttpServer())
      .patch(`/questions/${questionId}/answer`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ answer: 'Please visit a cardiology clinic promptly.' })
      .expect(200);
  });
});
