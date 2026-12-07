-- AlterTable
ALTER TABLE "CoachLog" ADD COLUMN     "requestId" TEXT;

-- AlterTable
ALTER TABLE "CoachMessage" ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "threadId" TEXT;

-- CreateTable
CREATE TABLE "CoachThread" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleByUser" BOOLEAN NOT NULL DEFAULT false,
    "kind" TEXT NOT NULL DEFAULT 'chat',
    "source" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachThread_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachThread_userId_lastActiveAt_idx" ON "CoachThread"("userId", "lastActiveAt");

-- CreateIndex
CREATE INDEX "CoachLog_userId_requestId_idx" ON "CoachLog"("userId", "requestId");

-- CreateIndex
CREATE INDEX "CoachMessage_userId_threadId_createdAt_idx" ON "CoachMessage"("userId", "threadId", "createdAt");

-- CreateIndex
CREATE INDEX "CoachMessage_threadId_idx" ON "CoachMessage"("threadId");

-- CreateIndex
CREATE UNIQUE INDEX "CoachMessage_userId_requestId_role_key" ON "CoachMessage"("userId", "requestId", "role");

-- Backfill: 옛 마디(대화 번호 없음)를 사람마다 '이전 대화' 하나로 모은다(추가만, 지우는 것 없음).
INSERT INTO "CoachThread" ("id","userId","title","titleByUser","kind","createdAt","lastActiveAt")
SELECT gen_random_uuid()::text, "userId", '이전 대화', false, 'chat', MIN("createdAt"), MAX("createdAt")
FROM "CoachMessage" WHERE "threadId" IS NULL GROUP BY "userId";
UPDATE "CoachMessage" m SET "threadId" = t."id" FROM "CoachThread" t
WHERE m."threadId" IS NULL AND t."userId" = m."userId" AND t."title" = '이전 대화' AND t."titleByUser" = false;
