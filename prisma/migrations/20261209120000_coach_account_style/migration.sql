-- 계정 코치 · 메인 대화(2026-12-09, docs/work-orders/coach-account-style-2026-12-09.md) — 칸 더하기만. 메인은 코드가 사용자 잠금 안에서 고른다(lib/coach/threads.ts ensureMain).
-- AlterTable
ALTER TABLE "CoachProfile" ADD COLUMN     "style" JSONB;

-- AlterTable
ALTER TABLE "CoachThread" ADD COLUMN     "mainOf" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CoachThread_mainOf_key" ON "CoachThread"("mainOf");

