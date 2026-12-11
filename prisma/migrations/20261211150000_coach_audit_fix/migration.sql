-- COACH-AUDIT-FIX-DEC11: four nullable columns, applied as one unit.
-- Prisma migrate deploy does not wrap a PostgreSQL migration in a transaction, so a failure in the second
-- ALTER would leave the first one committed. BEGIN/COMMIT keeps it all-or-nothing.
BEGIN;

-- AlterTable
ALTER TABLE "CoachLog" ADD COLUMN     "grantId" TEXT;

-- AlterTable
ALTER TABLE "CoachMessage" ADD COLUMN     "author" TEXT,
ADD COLUMN     "locale" TEXT,
ADD COLUMN     "register" TEXT;

COMMIT;
