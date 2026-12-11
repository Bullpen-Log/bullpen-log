-- 20261211120000_coach_proactive_nudges 되돌리기(2026-12-11) — **데이터를 잃는다**: 코치 시간 알림 설정(CoachProfile.notify — 켬 · 계정 시간대 · 언어 ·
-- 조용한 시간 · 시각)과 결정 장부(CoachNudge — 보낸 · 막힌 기록, '이미 했음' 답). 알림함(Notification) · 대화는 그대로다.
-- 먼저 /api/cron/coach 크론을 빼고(vercel.json) 그 칸 · 표를 읽고 쓰지 않는 코드를 배포한 뒤에만. 백업(npm run backup)이 먼저다.
-- 한 트랜잭션 — 중간에 실패하면 아무것도 바뀌지 않는다. 마이그레이션 기록(_prisma_migrations)의 그 줄은 손으로 지운다(되돌린 뒤 다시 적용하려면).
BEGIN;

DROP TABLE IF EXISTS "CoachNudge";
ALTER TABLE "CoachProfile" DROP COLUMN IF EXISTS "notify";

COMMIT;
