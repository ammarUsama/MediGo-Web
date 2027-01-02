# Azzouz Backend — Modified Shared Files & Completion Checklist

## Modified Shared Files (Minimal, Non-Breaking Integration)
1. `backend/package.json` & `backend/package-lock.json` — added `@nestjs/jwt`, `bcryptjs`, and `seed:admin` script.
2. `backend/src/main.ts` — removed `ENABLE_DEMO_API` startup/CORS restriction; enabled configurable `CORS_ORIGIN`.
3. `backend/src/app.module.ts` — registered Azzouz's modules alongside Ammar's existing modules.
4. `backend/src/app.controller.ts` — added `@Public()` to `GET /`.
5. `backend/src/doctors/doctors.controller.ts` — replaced `DemoGuard` with `@Public()` (read) and `@Roles('ADMIN')` (writes/bulk/stats); `doctors.service.ts` untouched.
6. `backend/src/specialties/specialties.controller.ts` — replaced `DemoGuard` with `@Public()` (read) and `@Roles('ADMIN')` (writes); `specialties.service.ts` untouched.
7. `backend/src/questions/questions.controller.ts` & `questions.service.ts` — replaced `DemoGuard` and client-supplied IDs with JWT identity and ownership checks; preserved specialty validation and double-answer protection.
8. `backend/src/reviews/reviews.controller.ts` & `reviews.service.ts` — replaced `DemoGuard` with JWT ownership and completed (`DONE`) appointment eligibility checks; preserved rating calculations.
9. `backend/src/prisma/contract.prisma` — synchronized schema models with SQL migrations `008`–`010`.

## Requirement Completion Checklist
- [x] **Authentication & Global Authorization:** Global `JwtAuthGuard` + `RolesGuard`, `DemoGuard` removed, ownership checks, approved-doctor verification, no `passwordHash` in responses.
- [x] **Persistent Login & Sessions:** `UserSession` table, `/auth/refresh` token rotation, `/auth/logout`, `/auth/logout-all`, `/auth/sessions`, `tokenVersion` invalidation on disable/logout-all.
- [x] **Users Management & Customizations:** `seed:admin` script, `/users/me`, `/users/me/preferences`, safe account deletion/deactivation, `/admin/users` listing, status toggle, deletion.
- [x] **Doctor Registration & Approval Safeguards:** Eligibility check, document validation, DB partial unique index for pending requests, transactional approval linking existing unlinked `Doctor` records, `409` on repeated approve/reject.
- [x] **Weekly Availability & Slot Engine:** Multi-period weekly schedule validation, `slotDurationMinutes`, automatic recurring slot generation, past/booked exclusion, non-destructive schedule updates.
- [x] **Appointments & Strict Status Rules:** Clinic, Home, Voice, and Video bookings, service/field validation, overlap + `FOR UPDATE` concurrency locking, strict transitions (`PENDING -> CONFIRMED -> DONE`, `PENDING|CONFIRMED -> CANCELLED`).
- [x] **Payments & Transactions:** Bank of Palestine & Jawwal Pay receipt submission, doctor payment confirmation, server-side fee + 10% platform fee, transaction history with filters & pagination, cancelled/refunded handling.
- [x] **Ask Doctor & Reviews Integration:** JWT identity, patient/doctor ownership, completed appointment eligibility for reviews, one review per appointment.
- [x] **Doctor & Admin Dashboards:** Accurate SQL aggregations including visitor counts, confirmed revenue vs pending verification, platform fees, recent appointments & transactions.
- [x] **External APIs:** Resend email notifications & Nominatim clinic geocoding with stale-coordinate clearing and safe error handling.
- [x] **SQL Migrations & Prisma Contract:** `008`, `009`, `010` + synchronized `contract.prisma`.
- [x] **Postman Collection, Docs & Automated Tests:** Complete Postman collection (40 requests), API contract, setup guide, and Jest unit tests.
