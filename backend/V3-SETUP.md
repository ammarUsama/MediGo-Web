# V3 local development
Keep your existing .env and database. Back up the database first. In pgAdmin select medigo, open Query Tool and execute the entire sql/003-specialties-questions.sql file once. It preserves doctors and seeds specialties from their existing names. This is a manual SQL migration, not a Prisma migration; do not run Prisma db init again. The Prisma contract remains unchanged; coordinate schema reconciliation with the team before further Prisma migrations.

Run npm ci, npm run build, npm run start:dev. For local synthetic-data testing only, add ENABLE_DEMO_API=true to .env. Do not deploy this setting or use real patient data. IDs are supplied by callers for now, not authenticated. Patient IDs are provisional until the shared User schema is agreed. Existing V2 doctor writes also lack authentication; protect them before deployment.

## API smoke test (Postman)
- GET /specialties: existing Cardiology and Dentistry should appear; use actual IDs.
- POST /specialties {"name":"Neurology"}; PATCH /specialties/:id {"name":"Neurology updated"}; DELETE /specialties/:id (unused only).
- POST /doctors requires an existing specialty name after migration.
- POST /questions {"patientId":1,"specialtyId":1,"question":"Synthetic test question"} (choose actual Cardiology ID).
- GET /questions/patient/1 and GET /questions/doctor/1 (choose actual matching doctor ID).
- PATCH /questions/:id/answer {"doctorId":1,"answer":"Synthetic test answer"}.
- Repeat answer: 409; another specialty cannot answer: 409. Other doctors no longer see answered question. Patient and answering doctor retain it.
- Delete a specialty in use or a doctor with an answered question: 409.
- Disable ENABLE_DEMO_API: question routes and specialty writes return 403.

Not runtime tested here. New modules use parameterized pg SQL, consistent with V2 writes. Specialty names are case-sensitive in the database. Final authentication, patient foreign key, ORM contract reconciliation, and integration tests remain pending.
