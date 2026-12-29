-- Run only on a disposable local database after 003 and 004.
BEGIN;
INSERT INTO "Specialty" (name) VALUES ('Demo Cardiology'), ('Demo Dentistry') ON CONFLICT (name) DO NOTHING;
INSERT INTO "Doctor" (name, specialty)
SELECT 'Demo Doctor A', 'Demo Cardiology' WHERE NOT EXISTS (SELECT 1 FROM "Doctor" WHERE name = 'Demo Doctor A');
INSERT INTO "Doctor" (name, specialty)
SELECT 'Demo Doctor B', 'Demo Dentistry' WHERE NOT EXISTS (SELECT 1 FROM "Doctor" WHERE name = 'Demo Doctor B');
INSERT INTO "Question" ("patientId", "specialtyId", question)
SELECT 900001, id, 'Synthetic question for testing' FROM "Specialty" s WHERE name = 'Demo Cardiology' AND NOT EXISTS (SELECT 1 FROM "Question" q WHERE q."patientId" = 900001 AND q."specialtyId" = s.id AND q.question = 'Synthetic question for testing');
INSERT INTO "Review" ("doctorId", "patientId", rating, comment)
SELECT id, 900001, 5, 'Synthetic review' FROM "Doctor" WHERE name = 'Demo Doctor A' ON CONFLICT ("doctorId", "patientId") DO NOTHING;
COMMIT;
