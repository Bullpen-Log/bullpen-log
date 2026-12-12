BEGIN;
SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "actionKey" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedBy" TEXT,
ADD COLUMN     "eventKey" TEXT,
ADD COLUMN     "openedAt" TIMESTAMP(3),
ADD COLUMN     "pushTickets" JSONB,
ADD COLUMN     "revision" TEXT,
ADD COLUMN     "stateAt" TIMESTAMP(3),
ADD COLUMN     "supersededAt" TIMESTAMP(3),
ADD COLUMN     "topic" TEXT;

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "editedAt" TIMESTAMP(3),
    "focusFrom" TIMESTAMP(3),
    "focusUntil" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "NotificationOperation" (
    "userId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "changed" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationOperation_pkey" PRIMARY KEY ("userId","requestId")
);

-- CreateTable
CREATE TABLE "NotificationAnalysisWait" (
    "userId" TEXT NOT NULL,
    "sampleId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationAnalysisWait_pkey" PRIMARY KEY ("userId","sampleId")
);

-- CreateIndex
CREATE INDEX "NotificationPreference_checkedAt_idx" ON "NotificationPreference"("checkedAt");

-- CreateIndex
CREATE INDEX "NotificationOperation_createdAt_idx" ON "NotificationOperation"("createdAt");

-- CreateIndex
CREATE INDEX "NotificationAnalysisWait_seenAt_idx" ON "NotificationAnalysisWait"("seenAt");

-- CreateIndex
CREATE INDEX "Notification_userId_deletedAt_createdAt_idx" ON "Notification"("userId", "deletedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_eventKey_revision_key" ON "Notification"("userId", "eventKey", "revision");

-- Only the server resolves user ownership. Apply grants in the creation transaction.
ALTER TABLE "NotificationPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationOperation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationAnalysisWait" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "NotificationPreference", "NotificationOperation", "NotificationAnalysisWait", "Notification" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "NotificationPreference", "NotificationOperation", "NotificationAnalysisWait", "Notification" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "NotificationPreference", "NotificationOperation", "NotificationAnalysisWait", "Notification" FROM authenticated;
  END IF;
END $$;
COMMIT;
