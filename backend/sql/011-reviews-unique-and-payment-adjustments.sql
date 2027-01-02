BEGIN;

-- Drop old UNIQUE ("doctorId", "patientId") constraint on "Review" without deleting any existing reviews.
-- This allows a patient to review the same doctor again after completing a different appointment,
-- while review_appointment_uidx enforces at most one review per completed appointment.
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname
  INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  WHERE rel.relname = 'Review'
    AND con.contype = 'u'
    AND pg_get_constraintdef(con.oid) ILIKE '%doctorId%'
    AND pg_get_constraintdef(con.oid) ILIKE '%patientId%'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE "Review" DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

-- Guarantee one review per completed appointment (non-destructive for legacy rows where appointmentId IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS review_appointment_uidx
  ON "Review" ("appointmentId")
  WHERE "appointmentId" IS NOT NULL;

COMMIT;
