-- 코치 대화 지우기 세대(2026-12-09 R2) — 칸 더하기만(기본값 0 · 비워 둘 수 있음). 옛 코드는 이 칸을 모른 채 그대로 돈다.
-- 지운 뒤 늦게 끝난 답 · 같은 번호로 다시 보낸 것을 저장하지 않게, 보내기 자리에 시작할 때의 세대를 남긴다(lib/coach/threads.ts ClearMark).
-- AlterTable
ALTER TABLE "CoachProfile" ADD COLUMN     "chatGen" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CoachLog" ADD COLUMN     "chatGen" INTEGER,
ADD COLUMN     "threadGen" INTEGER,
ADD COLUMN     "threadId" TEXT;

-- AlterTable
ALTER TABLE "CoachThread" ADD COLUMN     "clearGen" INTEGER NOT NULL DEFAULT 0;

