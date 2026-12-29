V11 — overlay backend and frontend onto medigo-v8 after stopping both servers.
No SQL migration required. Existing Review and Specialty tables from V10 are required.
Changes: database-side rating/review-count sorting, pagination in original doctor cards, aggregate ratings in list (no per-doctor requests), bulk specialty reassignment with transaction and confirmation, missing price no longer shown as zero.
Bulk reassignment is demo-only; authorization must be integrated before production. Prices, waiting time and service availability remain pending shared schema; no synthetic prices added.
Run npm run build and npm test -- --runInBand; flutter analyze and flutter test; then start both servers as before.
Manual tests: search, each sort, 11+ doctors in one specialty for next/previous, bulk move two demo doctors, invalid ID rollback, verify old reviews/questions remain.
