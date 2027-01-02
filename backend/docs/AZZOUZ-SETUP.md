# Setup, Migration & Integration Guide (Branch: `azzouz-backend`)

## 1. Apply Files on `azzouz-backend`
```bash
git checkout main
git pull origin main
git checkout -b azzouz-backend
```
Extract `MediGo-Azzouz-Backend-Final.zip` into the repository root (`MediGo-Web/`).

## 2. Install Dependencies
```bash
cd backend
npm install
```

## 3. Environment Configuration
Copy `.env.example` to `.env` (never commit `.env`) and fill in:
- `DATABASE_URL`
- `JWT_SECRET` (minimum 32 random characters)
- `APP_TIMEZONE=Asia/Gaza`
- `CORS_ORIGIN` (comma-separated frontend URLs)
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` (for seeding the first admin)
- Optional: `EMAIL_API_KEY` and `EMAIL_FROM` for live Resend emails.

## 4. Run Database Migrations (Non-Destructive, In Order)
```bash
psql "$DATABASE_URL" -f sql/008-users-auth.sql
psql "$DATABASE_URL" -f sql/009-doctor-profile-requests-appointments.sql
psql "$DATABASE_URL" -f sql/010-sessions-payments-reviews-hardening.sql
psql "$DATABASE_URL" -f sql/011-reviews-unique-and-payment-adjustments.sql
```

## 5. Seed First Administrator Account
```bash
npm run seed:admin
```

## 6. Build, Test & Run
```bash
npm run build
npm test -- --runInBand
npm run start:dev
```
