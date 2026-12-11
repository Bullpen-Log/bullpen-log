-- 되돌리기(2026-12-11 COACH-AUDIT-FIX) — 더한 칸 넷만 지운다. 손으로만, 백업 뒤에.
ALTER TABLE "CoachMessage" DROP COLUMN IF EXISTS "register", DROP COLUMN IF EXISTS "locale", DROP COLUMN IF EXISTS "author";
ALTER TABLE "CoachLog" DROP COLUMN IF EXISTS "grantId";
