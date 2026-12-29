# V4 local development
Back up medigo. Keep your existing .env; never commit it. Apply sql/003-specialties-questions.sql first if not already applied, then sql/004-reviews.sql in pgAdmin Query Tool. No existing rows are deleted. Do not run Prisma db init again. Run npm ci, npm run build, npm run start:dev. Set ENABLE_DEMO_API=true only for local synthetic data. All review routes and doctor writes are disabled by default. See V3-SETUP.md for other endpoints.

## Review smoke tests
Use existing doctor ID 1 or substitute an actual ID.
- POST /doctors/1/reviews {"patientId":1,"rating":5,"comment":"Synthetic test"} -> 201
- GET /doctors/1/reviews -> average 5, count 1 (on empty review table)
- Repeat POST with same doctor/patient -> 409
- POST with rating 6, 0, 2.5 or string "5" -> 400
- PATCH /reviews/:id {"patientId":1,"rating":4} -> 200; average changes
- PATCH with another patient ID -> 404
- DELETE /reviews/:id with JSON body {"patientId":1} -> 200
- GET after deletion -> count 0, average 0 (if no other reviews)
- Disable demo flag -> 403 on reviews and doctor writes.

## Decisions and remaining integration
One review per patient per doctor, integer rating 1–5, optional comment up to 1000 characters. Review list excludes patient IDs. Patient IDs are caller-supplied and not authenticated; ownership and completed-appointment eligibility must be enforced using the team's actual auth and booking schema before deployment. New tables use manual SQL and pg, not Prisma contract; reconcile schema with team. Doctor search still runs in memory. Error filter sanitizes unexpected errors. No dependency changes. Runtime/build and database tests have not been performed in this environment. Existing automated tests need verification.
