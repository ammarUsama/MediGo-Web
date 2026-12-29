BEGIN;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS price double precision CHECK (price BETWEEN 0 AND 100000);
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "waitingMinutes" integer CHECK ("waitingMinutes" BETWEEN 0 AND 1440);
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS bio text CHECK (length(bio) <= 2000);
COMMIT;
