-- 코치 대화 지우기 세대(2026-12-09 R2) — 칸 · 표 더하기만(기본값 0 · 비워 둘 수 있음). 옛 코드는 이 칸 · 표를 모른 채 그대로 돈다.
-- 지운 뒤 늦게 끝난 답 · 같은 번호로 다시 보낸 것을 저장하지 않게, 보내기 자리에 시작할 때의 세대를 남기고 지운 대화의 보내기 번호를 따로 둔다(lib/coach/threads.ts).
BEGIN;

-- AlterTable
ALTER TABLE "CoachProfile" ADD COLUMN     "chatGen" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CoachLog" ADD COLUMN     "chatGen" INTEGER,
ADD COLUMN     "threadGen" INTEGER,
ADD COLUMN     "threadId" TEXT;

-- AlterTable
ALTER TABLE "CoachThread" ADD COLUMN     "clearGen" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CoachClearedRequest" (
    "userId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachClearedRequest_pkey" PRIMARY KEY ("userId","requestId")
);

-- CreateIndex
CREATE INDEX "CoachClearedRequest_createdAt_idx" ON "CoachClearedRequest"("createdAt");

-- 서버만 — 만드는 트랜잭션 안에서 바로 닫는다(열린 채로 남는 때가 없게). 코치 표 넷과 같은 규칙(20261209120000).
ALTER TABLE "CoachClearedRequest" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CoachClearedRequest" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CoachClearedRequest" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CoachClearedRequest" FROM authenticated;
  END IF;
END $$;

COMMIT;
