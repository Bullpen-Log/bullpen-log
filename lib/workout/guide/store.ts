/**
 * 첫 운동 가이드 — 계정별 가이드 설정(숨김 · 상세에서 봄 · 다시 자동 표시)과 수행 기록 읽기. 순수 모듈(Prisma · 'server-only' · react-native 없음).
 *
 * SQL 한 문장씩을 어댑터(GuideSql)로 보낸다 — 서버는 prisma.$queryRawUnsafe(lib/workout/guide/service.ts), 시험은 PGlite.
 * 바꾸는 동작은 모두 한 문장(INSERT … ON CONFLICT … DO UPDATE … RETURNING)이다. 두 기기가 같이 눌러도 행 잠금이 차례를 정해
 * 옛 숨김이 되살아나거나 같은 가이드가 두 번 뜨지 않는다. DO UPDATE 는 WHERE 로 거르지 않고 칸마다 CASE 로 바꿔, 바꿀 것이 없을 때도
 * RETURNING 이 가장 최신 행을 돌려준다(따로 다시 읽으면 문장의 옛 스냅숏을 볼 수 있다).
 *
 * 표는 schema.prisma 의 UserItemGuide(회원을 지우면 Prisma 가 함께 지운다)이고 prisma/migrations/20261210130000_user_item_guide 가 만든다
 * (서버만 — RLS 켬 · 소유자 밖 권한 거둠). 시험용 표 정의(GUIDE_TABLE_DDL)는 그 마이그레이션의 구조 문장과 같다(guide-store · guide-migration-db 시험이 견준다).
 * 마이그레이션이 적용되기 전 DB 에서는 표가 없어(42P01) 서버가 'unavailable' 로 돌린다.
 * 시각은 앱 시계(시험 계정의 시뮬레이션 날짜)를 받아 UTC 로 넣고, ISO 글자로 꺼낸다(드라이버마다 TIMESTAMP 를 읽는 방식이 달라서).
 */
import {
  guideKeyString,
  parseGuideKey,
  type GuideDecisionReason,
  type GuideItemKey,
  type GuideKind,
  type GuideRoute,
} from '@/lib/workout/guide/contract';

export const GUIDE_TABLE_DDL = `CREATE TABLE "UserItemGuide" (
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

CREATE INDEX "UserItemGuide_userId_idx" ON "UserItemGuide"("userId");
`;

/** SQL 한 문장을 보내고 행을 받는다 — 자리표시는 $1..$n */
export type GuideSql = { query<T>(sql: string, params: unknown[]): Promise<T[]> };

export type GuidePrefState = { hidden: boolean; detailSeen: boolean; rearmPending: boolean };
export type GuideCommitted = { hidden: boolean; rearmPending: boolean };
export type GuideClaimResult = { granted: boolean; reason: GuideDecisionReason };
export type GuideHiddenRow = { key: GuideItemKey; hiddenAt: string };

/** 요청 · 표시 번호 — 앱이 만든 짧은 무작위 글자 */
const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isGuideToken = (v: unknown): v is string => typeof v === 'string' && TOKEN_RE.test(v);

/**
 * 띄울 권리(lease) — claim 이 주고, 앱이 카드를 실제로 띄운 뒤 ack 해야 '본 상세' · '다시 표시 씀'이 적힌다. 답을 잃거나 앱이 꺼져
 * ack 가 오지 않으면 이 시간이 지난 뒤 다음 요청이 다시 받는다(한 번뿐인 기회를 잃지 않는다). 그 사이 다른 기기는 busy.
 */
export const GUIDE_LEASE_MS = 30_000;

/** 설정 화면에 한 번에 보이는 숨긴 가이드 수 */
export const GUIDE_HIDDEN_LIMIT = 200;

/** 잘못 들어온 값 — 서버가 먼저 거르므로 여기 닿으면 부르는 쪽의 실수다 */
export class GuideStoreInputError extends Error {
  constructor(what: string) {
    super(`guide store: invalid ${what}`);
    this.name = 'GuideStoreInputError';
  }
}

const EMPTY: GuidePrefState = { hidden: false, detailSeen: false, rearmPending: false };

function userOf(userId: unknown): string {
  if (typeof userId !== 'string' || userId.length === 0 || userId.length > 64) throw new GuideStoreInputError('user');
  return userId;
}
function keyOf(value: unknown): GuideItemKey {
  const key = parseGuideKey(value);
  if (!key) throw new GuideStoreInputError('key');
  return key;
}
function tokenOf(value: unknown, what: string): string {
  if (!isGuideToken(value)) throw new GuideStoreInputError(what);
  return value;
}
/** 같은 열쇠는 한 번만 */
function uniqueKeys(keys: readonly unknown[]): GuideItemKey[] {
  const seen = new Map<string, GuideItemKey>();
  for (const k of keys) {
    const key = keyOf(k);
    seen.set(guideKeyString(key), key);
  }
  return [...seen.values()];
}

const NOW = (n: number) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;
const ISO = (col: string) => `to_char(${col}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** 자리표시 묶음 — ($2::text, $3::text), … 처럼 첫 번호부터 */
function pairPlaceholders(count: number, from: number): string {
  return Array.from({ length: count }, (_, i) => `($${from + i * 2}::text, $${from + i * 2 + 1}::text)`).join(', ');
}
function listPlaceholders(count: number, from: number): string {
  return Array.from({ length: count }, (_, i) => `$${from + i}::text`).join(', ');
}

/* --------------------------------------- SQL --------------------------------------- */

const READ_SQL = (n: number) => `SELECT "kind", "itemId", ("hiddenAt" IS NOT NULL) AS "hidden", ("detailSeenAt" IS NOT NULL) AS "detailSeen", "rearmPending"
FROM "UserItemGuide"
WHERE "userId" = $1::text AND ("kind", "itemId") IN (${pairPlaceholders(n, 2)})`;

/*
 * 요청 번호 기억 — 숨김 · 다시 자동 표시마다 최근 몇 개를 빈칸으로 이어 한 칸에 둔다(번호에는 빈칸이 없다). 기기 둘이 번갈아 눌러도 늦게 온
 * 옛 재전송을 새 요청으로 보지 않게 한 개가 아니라 여럿을 기억한다.
 */
export const GUIDE_REQUEST_MEMORY = 8;
const seenIn = (col: string) => `($4::text = ANY(string_to_array(COALESCE(${col}, ''), ' ')))`;
const remember = (col: string) =>
  `(SELECT array_to_string(a[greatest(cardinality(a) - ${GUIDE_REQUEST_MEMORY - 1}, 1):], ' ') FROM (SELECT string_to_array(btrim(COALESCE(${col}, '') || ' ' || $4::text), ' ') AS a) t)`;

/* 숨김 — 이미 받은 요청 번호면(재전송) 아무것도 안 바꾼다. 그 사이 '다시 자동 표시'가 있었어도 옛 숨김을 되살리지 않는다 */
const NEW_HIDE = `NOT ${seenIn('g."hideRequest"')}`;
const HIDE_SQL = `INSERT INTO "UserItemGuide" AS g ("userId", "kind", "itemId", "hiddenAt", "hideRequest", "rearmPending", "updatedAt")
VALUES ($1::text, $2::text, $3::text, ${NOW(5)}, $4::text, false, ${NOW(5)})
ON CONFLICT ("userId", "kind", "itemId") DO UPDATE SET
  "hiddenAt" = CASE WHEN ${NEW_HIDE} THEN COALESCE(g."hiddenAt", EXCLUDED."hiddenAt") ELSE g."hiddenAt" END,
  "rearmPending" = CASE WHEN ${NEW_HIDE} THEN false ELSE g."rearmPending" END,
  "updatedAt" = CASE WHEN ${NEW_HIDE} THEN EXCLUDED."updatedAt" ELSE g."updatedAt" END,
  "hideRequest" = CASE WHEN ${NEW_HIDE} THEN ${remember('g."hideRequest"')} ELSE g."hideRequest" END,
  "leaseClaim" = CASE WHEN ${NEW_HIDE} THEN NULL ELSE g."leaseClaim" END,
  "leaseKind" = CASE WHEN ${NEW_HIDE} THEN NULL ELSE g."leaseKind" END,
  "leaseUntil" = CASE WHEN ${NEW_HIDE} THEN NULL ELSE g."leaseUntil" END
RETURNING ("hiddenAt" IS NOT NULL) AS "hidden", "rearmPending"`;

/* 다시 자동 표시 — 숨김을 풀고 다음 한 번을 허락한다. 받은 요청 번호는 한 번만(다 쓴 뒤 · 그 뒤 숨긴 뒤 · 다른 요청 뒤에 다시 와도 그대로) */
const NEW_REARM = `NOT ${seenIn('g."rearmRequest"')}`;
const REARM_SQL = `INSERT INTO "UserItemGuide" AS g ("userId", "kind", "itemId", "rearmPending", "rearmRequest", "updatedAt")
VALUES ($1::text, $2::text, $3::text, true, $4::text, ${NOW(5)})
ON CONFLICT ("userId", "kind", "itemId") DO UPDATE SET
  "hiddenAt" = CASE WHEN ${NEW_REARM} THEN NULL ELSE g."hiddenAt" END,
  "rearmPending" = CASE WHEN ${NEW_REARM} THEN true ELSE g."rearmPending" END,
  "rearmClaim" = CASE WHEN ${NEW_REARM} THEN NULL ELSE g."rearmClaim" END,
  "updatedAt" = CASE WHEN ${NEW_REARM} THEN EXCLUDED."updatedAt" ELSE g."updatedAt" END,
  "rearmRequest" = CASE WHEN ${NEW_REARM} THEN ${remember('g."rearmRequest"')} ELSE g."rearmRequest" END,
  "leaseClaim" = CASE WHEN ${NEW_REARM} THEN NULL ELSE g."leaseClaim" END,
  "leaseKind" = CASE WHEN ${NEW_REARM} THEN NULL ELSE g."leaseKind" END,
  "leaseUntil" = CASE WHEN ${NEW_REARM} THEN NULL ELSE g."leaseUntil" END
RETURNING ("hiddenAt" IS NOT NULL) AS "hidden", "rearmPending"`;

/*
 * 자동으로 띄워도 되나 — 지금 행(g)으로 판정한다(decideAuto 와 같은 차례). $4 route · $5 performed · $6 표시 번호 · $7 지금 · $8 권리 끝.
 * '본 상세' · '다시 표시 씀'은 여기서 적지 않는다 — 띄울 권리(lease)만 준다. 다른 기기가 아직 쥔 권리가 있으면 주지 않는다(busy).
 * 같은 번호로 다시 물으면(답을 잃은 재전송) 같은 권리를 늘려 준다. 처음 시작(start · 수행 기록 없음)은 한 번뿐인 기록이 없어 권리 없이 허락한다.
 * 권리 종류: detail(본 상세를 적는다) · rearm(다시 표시를 쓴다) · rearm-detail(상세에서 다시 표시를 쓴 것 — 둘 다 적는다).
 */
const OTHER_ACTIVE = `(g."leaseClaim" IS NOT NULL AND g."leaseClaim" <> $6::text AND g."leaseUntil" > ${NOW(7)})`;
const SAME_LEASE = `COALESCE(g."leaseClaim" = $6::text, false)`;
const CAN_REARM = `(g."hiddenAt" IS NULL AND g."rearmPending")`;
const CAN_DETAIL = `(g."hiddenAt" IS NULL AND $4::text = 'detail' AND NOT $5::boolean AND g."detailSeenAt" IS NULL)`;
const TAKES = `(NOT ${OTHER_ACTIVE} AND NOT ${SAME_LEASE} AND (${CAN_REARM} OR ${CAN_DETAIL}))`;
const CLAIM_SQL = `INSERT INTO "UserItemGuide" AS g ("userId", "kind", "itemId", "leaseClaim", "leaseKind", "leaseUntil", "updatedAt")
VALUES (
  $1::text, $2::text, $3::text,
  CASE WHEN $4::text = 'detail' AND NOT $5::boolean THEN $6::text ELSE NULL END,
  CASE WHEN $4::text = 'detail' AND NOT $5::boolean THEN 'detail' ELSE NULL END,
  CASE WHEN $4::text = 'detail' AND NOT $5::boolean THEN ${NOW(8)} ELSE NULL END,
  ${NOW(7)}
)
ON CONFLICT ("userId", "kind", "itemId") DO UPDATE SET
  "leaseClaim" = CASE WHEN ${TAKES} THEN $6::text ELSE g."leaseClaim" END,
  "leaseKind" = CASE WHEN ${TAKES} THEN (CASE WHEN ${CAN_REARM} THEN (CASE WHEN $4::text = 'detail' THEN 'rearm-detail' ELSE 'rearm' END) ELSE 'detail' END) ELSE g."leaseKind" END,
  "leaseUntil" = CASE WHEN ${TAKES} OR ${SAME_LEASE} THEN ${NOW(8)} ELSE g."leaseUntil" END,
  "updatedAt" = CASE WHEN ${TAKES} THEN ${NOW(7)} ELSE g."updatedAt" END
RETURNING ("hiddenAt" IS NOT NULL) AS "hidden",
  COALESCE("leaseClaim" = $6::text, false) AS "byLease",
  "leaseKind",
  COALESCE("detailClaim" = $6::text, false) AS "doneDetail",
  COALESCE("rearmClaim" = $6::text, false) AS "doneRearm",
  ("leaseClaim" IS NOT NULL AND "leaseClaim" <> $6::text AND "leaseUntil" > ${NOW(7)}) AS "busy"`;

/*
 * 실제로 띄웠다(ack) — 그 권리를 쥐고 있을 때만 기록한다: 상세면 본 때, 다시 표시면 그것을 쓴다. 그 사이 숨김 · 새 다시 표시가 권리를
 * 거뒀으면(LEASED 거짓) 아무것도 바꾸지 않는다 — 늦은 ack 가 새 설정을 덮지 않는다. 이미 기록한 번호의 재전송은 true(그대로).
 */
const LEASED = `(COALESCE(g."leaseClaim" = $4::text, false) AND g."hiddenAt" IS NULL)`;
const ACK_SQL = `UPDATE "UserItemGuide" AS g SET
  "detailSeenAt" = CASE WHEN ${LEASED} AND g."leaseKind" IN ('detail', 'rearm-detail') THEN COALESCE(g."detailSeenAt", ${NOW(5)}) ELSE g."detailSeenAt" END,
  "detailClaim" = CASE WHEN ${LEASED} AND g."leaseKind" IN ('detail', 'rearm-detail') THEN $4::text ELSE g."detailClaim" END,
  "rearmPending" = CASE WHEN ${LEASED} AND g."leaseKind" IN ('rearm', 'rearm-detail') THEN false ELSE g."rearmPending" END,
  "rearmClaim" = CASE WHEN ${LEASED} AND g."leaseKind" IN ('rearm', 'rearm-detail') THEN $4::text ELSE g."rearmClaim" END,
  "leaseClaim" = CASE WHEN ${LEASED} THEN NULL ELSE g."leaseClaim" END,
  "leaseKind" = CASE WHEN ${LEASED} THEN NULL ELSE g."leaseKind" END,
  "leaseUntil" = CASE WHEN ${LEASED} THEN NULL ELSE g."leaseUntil" END,
  "updatedAt" = CASE WHEN ${LEASED} THEN ${NOW(5)} ELSE g."updatedAt" END
WHERE g."userId" = $1::text AND g."kind" = $2::text AND g."itemId" = $3::text
  AND (g."leaseClaim" = $4::text OR g."detailClaim" = $4::text OR g."rearmClaim" = $4::text)
RETURNING (COALESCE("detailClaim" = $4::text, false) OR COALESCE("rearmClaim" = $4::text, false)) AS "acked"`;

/* 띄우지 못했다(release) — 그 권리만 내려놓는다. 띄운 뒤의 기록(본 상세 · 다시 표시 씀)은 무르지 않는다 */
const RELEASE_SQL = `UPDATE "UserItemGuide" AS g SET
  "leaseClaim" = NULL,
  "leaseKind" = NULL,
  "leaseUntil" = NULL,
  "updatedAt" = ${NOW(5)}
WHERE g."userId" = $1::text AND g."kind" = $2::text AND g."itemId" = $3::text AND g."leaseClaim" = $4::text
RETURNING true AS "released"`;

const LIST_HIDDEN_SQL = `SELECT "kind", "itemId", ${ISO('"hiddenAt"')} AS "hiddenAt"
FROM "UserItemGuide"
WHERE "userId" = $1::text AND "hiddenAt" IS NOT NULL
ORDER BY "hiddenAt" DESC, "kind", "itemId"
LIMIT $2::int`;

/* ------------------------------------- 저장소 ------------------------------------- */

export type GuideStore = {
  read(userId: string, keys: readonly unknown[]): Promise<Map<string, GuidePrefState>>;
  hide(userId: string, key: unknown, requestId: string): Promise<GuideCommitted>;
  rearm(userId: string, key: unknown, requestId: string): Promise<GuideCommitted>;
  claim(userId: string, key: unknown, route: GuideRoute, performed: boolean, claimId: string): Promise<GuideClaimResult>;
  /** 실제로 띄웠다 — 그 권리로 기록했으면(또는 이미 기록했으면) true */
  ack(userId: string, key: unknown, claimId: string): Promise<boolean>;
  release(userId: string, key: unknown, claimId: string): Promise<boolean>;
  listHidden(userId: string): Promise<GuideHiddenRow[]>;
};

type CommittedRow = { hidden: boolean; rearmPending: boolean };
type ClaimRow = { hidden: boolean; byLease: boolean; leaseKind: string | null; doneDetail: boolean; doneRearm: boolean; busy: boolean };

function one<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (!row) throw new Error(`guide store: ${what} returned no row`);
  return row;
}
const committed = (row: CommittedRow): GuideCommitted => ({ hidden: !!row.hidden, rearmPending: !!row.rearmPending });

export function createGuideStore(sql: GuideSql, options: { now?: () => Date; leaseMs?: number } = {}): GuideStore {
  const clock = () => (options.now ?? (() => new Date()))();
  const now = () => clock().toISOString();
  return {
    async read(userId, keys) {
      const user = userOf(userId);
      const list = uniqueKeys(keys);
      const out = new Map<string, GuidePrefState>();
      if (list.length === 0) return out;
      for (const k of list) out.set(guideKeyString(k), { ...EMPTY });
      const rows = await sql.query<{ kind: string; itemId: string; hidden: boolean; detailSeen: boolean; rearmPending: boolean }>(
        READ_SQL(list.length),
        [user, ...list.flatMap((k) => [k.kind, k.id])]
      );
      for (const r of rows) {
        const key = parseGuideKey({ kind: r.kind, id: r.itemId });
        if (key) out.set(guideKeyString(key), { hidden: !!r.hidden, detailSeen: !!r.detailSeen, rearmPending: !!r.rearmPending });
      }
      return out;
    },

    async hide(userId, key, requestId) {
      const k = keyOf(key);
      const rows = await sql.query<CommittedRow>(HIDE_SQL, [userOf(userId), k.kind, k.id, tokenOf(requestId, 'request'), now()]);
      return committed(one(rows, 'hide'));
    },

    async rearm(userId, key, requestId) {
      const k = keyOf(key);
      const rows = await sql.query<CommittedRow>(REARM_SQL, [userOf(userId), k.kind, k.id, tokenOf(requestId, 'request'), now()]);
      return committed(one(rows, 'rearm'));
    },

    async claim(userId, key, route, performed, claimId) {
      const k = keyOf(key);
      if (route !== 'detail' && route !== 'start') throw new GuideStoreInputError('route');
      if (typeof performed !== 'boolean') throw new GuideStoreInputError('performed');
      const t = clock();
      const until = new Date(t.getTime() + (options.leaseMs ?? GUIDE_LEASE_MS)).toISOString();
      const rows = await sql.query<ClaimRow>(CLAIM_SQL, [userOf(userId), k.kind, k.id, route, performed, tokenOf(claimId, 'claim'), t.toISOString(), until]);
      const row = one(rows, 'claim');
      /*
       * decideAuto 와 같은 차례: 숨김 > (이 권리 · 이미 기록한 같은 번호) > 처음 시작(권리 없이 — 다른 기기의 권리가 막지 않는다) >
       * 다른 기기가 띄우는 중 > 수행 기록 > (상세) 본 적 있음
       */
      if (row.hidden) return { granted: false, reason: 'hidden' };
      if (row.byLease) return { granted: true, reason: row.leaseKind === 'rearm' || row.leaseKind === 'rearm-detail' ? 'rearm' : 'first' };
      if (row.doneRearm) return { granted: true, reason: 'rearm' };
      if (row.doneDetail) return { granted: true, reason: 'first' };
      if (route === 'start' && !performed) return { granted: true, reason: 'first' };
      if (row.busy) return { granted: false, reason: 'busy' };
      if (performed) return { granted: false, reason: 'performed' };
      return { granted: false, reason: 'seen' };
    },

    async ack(userId, key, claimId) {
      const k = keyOf(key);
      const rows = await sql.query<{ acked: boolean }>(ACK_SQL, [userOf(userId), k.kind, k.id, tokenOf(claimId, 'claim'), now()]);
      return !!rows[0]?.acked;
    },

    async release(userId, key, claimId) {
      const k = keyOf(key);
      const rows = await sql.query<{ released: boolean }>(RELEASE_SQL, [userOf(userId), k.kind, k.id, tokenOf(claimId, 'claim'), now()]);
      return rows.length > 0;
    },

    async listHidden(userId) {
      const rows = await sql.query<{ kind: string; itemId: string; hiddenAt: string }>(LIST_HIDDEN_SQL, [userOf(userId), GUIDE_HIDDEN_LIMIT]);
      const out: GuideHiddenRow[] = [];
      for (const r of rows) {
        const key = parseGuideKey({ kind: r.kind, id: r.itemId });
        if (key && typeof r.hiddenAt === 'string') out.push({ key, hiddenAt: r.hiddenAt });
      }
      return out;
    },
  };
}

/* ---------------------------------- 수행 기록(읽기만) ---------------------------------- */

/**
 * 이 열쇠를 실제로 한 기록이 있나 — 종류마다 한 문장(목록 카드마다 묻지 않는다).
 *  - 운동: 횟수나 버틴 시간이 0보다 큰 세트(UserExerciseSet — 무게 없는 세트 · 시간 세트 · 코치가 대신 남긴 세트도 센다. 빈 세트는 뺀다),
 *          또는 '했다'로 체크한 옛 기록(UserExerciseLog.completed). 계획 · 대기열 · 즐겨찾기 · 연 화면은 기록이 아니다.
 *  - 드릴: '했다'로 체크한 기록(UserDrillLog.done). 골라 담기만 한 줄은 뺀다.
 */
export function performedEvidenceQuery(kind: GuideKind, userId: string, ids: readonly string[]): { sql: string; params: unknown[] } | null {
  const user = userOf(userId);
  const list = [...new Set(ids)];
  if (list.length === 0) return null;
  for (const id of list) keyOf({ kind, id });
  const inList = listPlaceholders(list.length, 2);
  if (kind === 'exercise') {
    return {
      sql: `SELECT s."exerciseId" AS "id" FROM "UserExerciseSet" s
WHERE s."userId" = $1::text AND s."exerciseId" IN (${inList}) AND (COALESCE(s."reps", 0) > 0 OR COALESCE(s."holdSeconds", 0) > 0)
UNION
SELECT l."exerciseId" AS "id" FROM "UserExerciseLog" l
WHERE l."userId" = $1::text AND l."exerciseId" IN (${inList}) AND l."completed" = true`,
      params: [user, ...list],
    };
  }
  return {
    sql: `SELECT DISTINCT d."guideId" AS "id" FROM "UserDrillLog" d
WHERE d."userId" = $1::text AND d."guideId" IN (${inList}) AND d."done" = true`,
    params: [user, ...list],
  };
}

/** 열쇠마다 수행 기록이 있나 — 모든 열쇠가 답에 든다(없으면 false). 실패하면 던진다(부르는 쪽이 '모름'으로 돌린다) */
export async function readPerformedEvidence(sql: GuideSql, userId: string, keys: readonly unknown[]): Promise<Map<string, boolean>> {
  const list = uniqueKeys(keys);
  const out = new Map<string, boolean>(list.map((k) => [guideKeyString(k), false]));
  const kinds: GuideKind[] = ['exercise', 'drill'];
  await Promise.all(
    kinds.map(async (kind) => {
      const q = performedEvidenceQuery(kind, userId, list.filter((k) => k.kind === kind).map((k) => k.id));
      if (!q) return;
      for (const r of await sql.query<{ id: string }>(q.sql, q.params)) out.set(guideKeyString({ kind, id: r.id }), true);
    })
  );
  return out;
}

/* ----------------------------------- 표 없음 알아보기 ----------------------------------- */

/** PostgreSQL undefined_table · Prisma 표 없음(P2021) · 날 SQL 실패(P2010)에 실린 드라이버 까닭 */
export function isMissingGuideTableError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const err = e as { code?: unknown; meta?: unknown; cause?: unknown };
  if (err.code === '42P01' || err.code === 'P2021') return true;
  if (err.code === 'P2010') {
    const meta = (err.meta ?? {}) as { code?: unknown; driverAdapterError?: { cause?: { kind?: unknown; originalCode?: unknown } } };
    const cause = meta.driverAdapterError?.cause;
    if (cause?.kind === 'TableDoesNotExist' || cause?.originalCode === '42P01' || meta.code === '42P01') return true;
  }
  const cause = err.cause as { kind?: unknown; originalCode?: unknown; code?: unknown } | undefined;
  return !!cause && (cause.kind === 'TableDoesNotExist' || cause.originalCode === '42P01' || cause.code === '42P01');
}
