-- 계정 코치 · 메인 대화(2026-12-09, docs/work-orders/coach-account-style-2026-12-09.md) — 칸 더하기만. 메인은 코드가 사용자 잠금 안에서 고른다(lib/coach/threads.ts ensureMain).
BEGIN;

-- AlterTable
ALTER TABLE "CoachProfile" ADD COLUMN     "style" JSONB;

-- AlterTable
ALTER TABLE "CoachThread" ADD COLUMN     "mainOf" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CoachThread_mainOf_key" ON "CoachThread"("mainOf");

-- 서버만 — 코치 표 넷에는 개인 기록이 담긴다. 정책을 만들지 않으므로 RLS 는 기본 거부다(서버의 DB 소유자 연결만 쓴다).
-- PUBLIC 과, 있으면 외부 API 역할(anon · authenticated)의 권한을 거둔다. 그 역할이 없는 DB 에서도 돈다. 소유자 · 다른 표는 그대로.
ALTER TABLE "CoachProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoachThread" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoachLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoachMessage" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CoachProfile" FROM PUBLIC;
REVOKE ALL ON TABLE "CoachThread" FROM PUBLIC;
REVOKE ALL ON TABLE "CoachLog" FROM PUBLIC;
REVOKE ALL ON TABLE "CoachMessage" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CoachProfile" FROM anon;
    REVOKE ALL ON TABLE "CoachThread" FROM anon;
    REVOKE ALL ON TABLE "CoachLog" FROM anon;
    REVOKE ALL ON TABLE "CoachMessage" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CoachProfile" FROM authenticated;
    REVOKE ALL ON TABLE "CoachThread" FROM authenticated;
    REVOKE ALL ON TABLE "CoachLog" FROM authenticated;
    REVOKE ALL ON TABLE "CoachMessage" FROM authenticated;
  END IF;
END $$;

COMMIT;
