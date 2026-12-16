-- 코치가 기억하는 것(COACH-V2-5000-R2 12번) — 제안. 아직 적용하지 않았다(prisma/pending-migrations/README.md 의 차례를 따른다).
-- 더하기만 한다(새 표 둘). prisma/schema.prisma 에는 넣지 않았다 — 이 표가 없거나 COACH_MEMORY 가 꺼져 있으면 기능 전체가 보이지 않는다(lib/coach/memory-db.ts).
-- CoachMemory: 사용자가 보고 확인한 글만 한 줄에 하나. 지우면 줄이 사라진다(되살릴 사본을 두지 않는다).
-- CoachMemoryEvent: 켬 · 끔 · 더함 · 고침 · 지움의 때와 종류만. 글은 담지 않는다.
-- 계정을 지우면 둘 다 함께 지워진다(아래 외래키 CASCADE — 앱의 관계 설정과 별개로 DB 가 지킨다).
BEGIN;

CREATE TABLE "CoachMemory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "said" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachMemory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CoachMemory_text_len" CHECK (char_length("text") BETWEEN 1 AND 120),
    CONSTRAINT "CoachMemory_said_kind" CHECK ("said" IN ('chat', 'settings')),
    CONSTRAINT "CoachMemory_user_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE INDEX "CoachMemory_userId_savedAt_idx" ON "CoachMemory"("userId", "savedAt");

CREATE TABLE "CoachMemoryEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "memoryId" TEXT,
    "op" TEXT NOT NULL,
    "grantId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachMemoryEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CoachMemoryEvent_op" CHECK ("op" IN ('on', 'off', 'add', 'edit', 'delete', 'clear')),
    CONSTRAINT "CoachMemoryEvent_user_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE INDEX "CoachMemoryEvent_userId_at_idx" ON "CoachMemoryEvent"("userId", "at");

ALTER TABLE "CoachMemory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoachMemoryEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CoachMemory", "CoachMemoryEvent" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CoachMemory", "CoachMemoryEvent" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CoachMemory", "CoachMemoryEvent" FROM authenticated;
  END IF;
END $$;

COMMIT;
