-- 코치가 먼저 보내는 시간 알림(2026-12-11, docs/work-orders/coach-final-dec11.md 5절) — 칸 · 표 더하기만(비워 둘 수 있음 · 기본값). 옛 코드는 이 칸 · 표를 모른 채 그대로 돈다.
-- CoachProfile.notify: 켬 · 계정 시간대 · 언어 · 조용한 시간 · 시각(lib/coach/notify-prefs.ts). CoachNudge: 사건 하나에 한 줄인 결정 장부(lib/coach/nudge-ledger.ts).
BEGIN;

-- AlterTable
ALTER TABLE "CoachProfile" ADD COLUMN     "notify" JSONB;

-- CreateTable
CREATE TABLE "CoachNudge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "coach" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "timeZone" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "fingerprint" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachNudge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachNudge_status_dueAt_idx" ON "CoachNudge"("status", "dueAt");

-- CreateIndex
CREATE INDEX "CoachNudge_userId_sentAt_idx" ON "CoachNudge"("userId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "CoachNudge_userId_eventKey_key" ON "CoachNudge"("userId", "eventKey");

-- 서버만 — 만드는 트랜잭션 안에서 바로 닫는다(열린 채로 남는 때가 없게). 코치 표들과 같은 규칙(20261209120000 · 20261209180000).
ALTER TABLE "CoachNudge" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CoachNudge" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CoachNudge" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CoachNudge" FROM authenticated;
  END IF;
END $$;

COMMIT;
