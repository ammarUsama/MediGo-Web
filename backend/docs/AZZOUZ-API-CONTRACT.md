# MediGo Web — Backend API Contract (Azzouz)

Base URL: `http://localhost:3000`  
Format: JSON (`Content-Type: application/json`)  
Auth Header (all non-public endpoints): `Authorization: Bearer <accessToken>`  
Error Format: `{ "statusCode": number, "message": string }`

## 1. Persistent Login & Session Flow (For Abi — Flutter Web)
1. Call `POST /auth/login` or `POST /auth/register`.
2. Store `token` (or `accessToken`) and `refreshToken` in browser storage (`localStorage` / `SharedPreferences`).
3. On browser reload, call `GET /auth/me` with `Authorization: Bearer <token>`:
   - If `200`, restore the user session and route by `user.role` (`PATIENT`, `DOCTOR`, `ADMIN`).
   - If `401`, call `POST /auth/refresh` with `{ "refreshToken": "..." }` to obtain a rotated `token` + `refreshToken`.
   - If refresh returns `401`, clear local storage and redirect to Login.
4. On logout, call `POST /auth/logout` (or `POST /auth/logout-all`) and clear local storage.

## 2. Endpoints Summary

| Group | Method | Path | Access | Notes |
|---|---|---|---|---|
| Auth | POST | `/auth/register` | Public | Returns `{ token, accessToken, refreshToken, expiresIn, user }` |
| Auth | POST | `/auth/login` | Public | Returns `{ token, accessToken, refreshToken, expiresIn, user }` |
| Auth | POST | `/auth/refresh` | Public | Rotates refresh token and issues a new access token |
| Auth | POST | `/auth/logout` | Authenticated | Revokes current session |
| Auth | POST | `/auth/logout-all` | Authenticated | Increments `tokenVersion` and revokes all user sessions |
| Auth | GET | `/auth/me` | Authenticated | Restores current user profile |
| Auth | GET | `/auth/sessions` | Authenticated | Lists active sessions |
| Users | GET/PATCH/DELETE | `/users/me` | Authenticated | Self profile & safe account deletion/deactivation |
| Users | PATCH | `/users/me/preferences` | Authenticated | User customizations (`language`, `theme`, `emailNotifications`) |
| Admin Users | GET/DELETE | `/admin/users`, `/admin/users/:id` | `ADMIN` | Paginated user listing & safe deletion |
| Admin Users | PATCH | `/admin/users/:id/status` | `ADMIN` | Enable/disable user (`isActive`), revokes sessions on disable |
| Doctor Profile | GET/PATCH | `/doctors/me/profile` | Approved `DOCTOR` | Services, prices, clinic address (auto-geocoded), `slotDurationMinutes`, `availableTimes`, payment numbers |
| Doctor Requests | POST/GET | `/doctor-requests`, `/doctor-requests/me` | `PATIENT` / Auth | Submit application (documents validated) & check status |
| Admin Approval | GET | `/admin/doctor-requests` | `ADMIN` | Filter by `status`, `search`, `page`, `limit` |
| Admin Approval | PATCH | `/admin/doctor-requests/:id/approve` | `ADMIN` | Approves & links/creates `Doctor` in a transaction |
| Admin Approval | PATCH | `/admin/doctor-requests/:id/reject` | `ADMIN` | Rejects & preserves `rejectionReason` |
| Admin Approval | POST | `/admin/doctor-requests/bulk-approve` | `ADMIN` | Bulk approve (`{ requestIds: number[] }`) |
| Admin Approval | POST | `/admin/doctor-requests/bulk-reject` | `ADMIN` | Bulk reject (`{ requestIds: number[], reason }`) |
| Admin Approval | DELETE | `/admin/doctor-requests/:id` | `ADMIN` | Hard-delete request |
| Appointments | GET | `/appointments/availability/:doctorId?date=YYYY-MM-DD` | Public | Generated available slots minus past/booked overlapping slots |
| Appointments | POST | `/appointments` | `PATIENT` | Clinic, Home, Voice, or Video booking with schedule & overlap enforcement |
| Appointments | GET | `/appointments/me`, `/appointments/doctor/me` | `PATIENT` / `DOCTOR` | Paginated appointments with transaction details |
| Appointments | PATCH | `/appointments/:id/confirm` | `DOCTOR` | `PENDING -> CONFIRMED` only |
| Appointments | PATCH | `/appointments/:id/done` | `DOCTOR` | `CONFIRMED -> DONE` only |
| Appointments | PATCH | `/appointments/:id/cancel` | Owner / `ADMIN` | `PENDING|CONFIRMED -> CANCELLED` |
| Appointments | DELETE | `/appointments/:id` | `ADMIN` | Hard-delete appointment |
| Payments | PATCH | `/appointments/:id/payment` | `PATIENT` | Submit `BANK_OF_PALESTINE` or `JAWWAL_PAY` receipt |
| Payments | PATCH | `/appointments/:id/payment/confirm` | `DOCTOR` | Confirm received payment |
| Transactions | GET | `/appointments/transactions/me` | `PATIENT` / `DOCTOR` | Paginated & filterable transaction history |
| Dashboards | GET | `/dashboard/doctor/me`, `/dashboard/admin` | `DOCTOR` / `ADMIN` | Real SQL stats, visitors, confirmed revenue & platform fees, recent lists |
| Ask Doctor | POST/GET/PATCH | `/questions`, `/questions/me`, `/questions/doctor/me`, `/questions/:id/answer` | `PATIENT` / `DOCTOR` | Integrated with JWT ownership & specialty checks |
| Reviews | GET/POST/PATCH/DELETE | `/doctors/:id/reviews`, `/reviews/:id` | Public GET / `PATIENT` writes | Requires completed (`DONE`) appointment & owner verification |
