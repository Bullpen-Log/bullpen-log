-- AlterTable
ALTER TABLE "CoachLog" ADD COLUMN     "grantId" TEXT;

-- AlterTable
ALTER TABLE "CoachMessage" ADD COLUMN     "author" TEXT,
ADD COLUMN     "locale" TEXT,
ADD COLUMN     "register" TEXT;

