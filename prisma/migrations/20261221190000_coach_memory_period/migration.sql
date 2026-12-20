-- Inclusive date in the user's local training calendar. Existing memories stay undated.
ALTER TABLE "CoachMemory" ADD COLUMN IF NOT EXISTS "untilDate" DATE;
