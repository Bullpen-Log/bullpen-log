-- 첫 운동 가이드 설정(FIRST-EXERCISE-GUIDE) — 표 하나를 더하기만 한다(지우기 · 이름 바꾸기 없음). 옛 코드는 이 표를 모른 채 그대로 돌고,
-- 앱은 표가 없으면 자동 표시만 쉰다(lib/workout/guide/store.ts 'unavailable'). 회원을 지우면 Prisma 가 함께 지운다(schema.prisma UserItemGuide 관계).
-- 구조 문장은 오프라인 prisma migrate diff(앞 스키마 → 이 스키마)와 같다. 격리 시험: scripts/guide-migration-db-selftest.mts.
BEGIN;

-- CreateTable
CREATE TABLE "UserItemGuide" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "detailSeenAt" TIMESTAMP(3),
    "detailClaim" TEXT,
    "hiddenAt" TIMESTAMP(3),
    "hideRequest" TEXT,
    "rearmPending" BOOLEAN NOT NULL DEFAULT false,
    "rearmRequest" TEXT,
    "rearmClaim" TEXT,
    "leaseClaim" TEXT,
    "leaseKind" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserItemGuide_pkey" PRIMARY KEY ("userId","kind","itemId")
);

-- CreateIndex
CREATE INDEX "UserItemGuide_userId_idx" ON "UserItemGuide"("userId");

-- 서버만 — 계정 아이디와 그 계정의 가이드 설정이 담긴다. 정책을 만들지 않으므로 RLS 는 기본 거부다(서버의 DB 소유자 연결만 쓴다 — 코치 표 ·
-- WorkoutLoadRecovery 와 같은 규칙). 만드는 거래 안에서 바로 닫는다(열린 채로 남는 때가 없게). 새 표에 기본 권한으로 붙은 PUBLIC 과
-- 소유자 밖의 모든 역할(anon · authenticated · service_role, 그 권한을 회원에게 상속시키는 묶음 역할까지)의 권한을 TRUNCATE 까지 거둔다.
-- 그 역할이 없는 DB 에서도 돈다. 권한을 새로 주지 않는다. 소유자 · 다른 표는 그대로.
ALTER TABLE "UserItemGuide" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "UserItemGuide" FROM PUBLIC;
DO $$
DECLARE grantee_role name;
BEGIN
  FOR grantee_role IN
    SELECT DISTINCT r.rolname
    FROM pg_class AS c
    CROSS JOIN LATERAL aclexplode(c.relacl) AS a
    JOIN pg_roles AS r ON r.oid = a.grantee
    WHERE c.oid = '"UserItemGuide"'::regclass AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE "UserItemGuide" FROM %I', grantee_role);
  END LOOP;
END $$;

COMMIT;
