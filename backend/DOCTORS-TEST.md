# Doctors module – development draft

Keep your existing `.env` and database. No schema migration is required. Run `npm ci` if using a fresh folder, then `npm run build` and `npm run start:dev`.

| Method | URL | Body / expected result |
|---|---|---|
| GET | /doctors | Array of doctors |
| GET | /doctors/1 | Doctor 1, or 404 |
| POST | /doctors | {"name":"Sara","specialty":"Dentistry"}; 201 |
| PATCH | /doctors/ID | {"name":"Sara Ali"}; 200 |
| DELETE | /doctors/ID | 200; use only the new test ID |
| GET | /doctors?search=sara&specialty=Dentistry&sort=name&page=1&limit=10 | Filtered array |
| GET | /doctors/abc | 400 |
| POST | /doctors | {"name":""}; 400 |

Use Postman with base URL http://localhost:3000 and JSON body for POST/PATCH. Replace ID with the returned test ID.

Decisions: Prisma reads are retained; writes use parameterized SQL through the already installed pg driver because Prisma 8 mutation signatures could not be verified in this environment. Filtering and pagination run in memory for the small prototype; move to database queries before production. Existing list response remains an array. No authentication is implemented here; write endpoints are local development only until the team's authorization is integrated. The shared schema is unchanged. Dependencies and PostgreSQL were not available for an end-to-end test in the editing environment. Jest configuration and test execution still require verification.
