# V6 code review

- Reused shared body/text validation in DoctorsService.
- Removed duplicate database error handlers; the global HTTP filter handles PostgreSQL errors.
- Explicitly load environment variables at startup.
- Close the doctor test pool after each test and use a type-only supertest import.
- No API routes, schema or dependencies changed. Previous setup notes remain available.

## Local verification
Follow V5-SETUP.md. Run npm ci, npm run build, npm test -- --runInBand, npm run test:e2e, and test the Postman requests against a disposable database.

## Remaining work
Prisma/pg consolidation, shared schema, authentication, booking eligibility and frontend integration remain open. Demo mode is local only. AI-assisted changes require student review and testing.
