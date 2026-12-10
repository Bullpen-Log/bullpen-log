/**
 * FIRST-EXERCISE-GUIDE 배포 후보 — UserItemGuide 마이그레이션을 격리 PGlite 에서만 증명한다(공유 · 운영 DB 에 연결하지 않는다).
 *
 * 1) 보호: Supabase 처럼 새 표에 기본 권한(PUBLIC · anon · authenticated · service_role · 묶음 역할)이 붙는 DB 를 만들고, 그 역할의 권한을
 *    상속받는 역할(묶음의 회원 · 묶음에 든 authenticated)까지 둔다. 실제 마이그레이션을 비슈퍼유저 소유자 역할로 적용한 뒤
 *    - 외부 역할마다 SELECT · INSERT · UPDATE · DELETE · TRUNCATE 를 실제로 해 보고 모두 권한 오류(42501)인지,
 *    - has_table_privilege 로 일곱 권한이 모두 없는지(상속 포함), 표 ACL 에 소유자 밖의 줄이 없는지 본다(RLS 조건을 믿지 않는다).
 *    - 소유자(서버 연결)는 읽고 쓰는지, 다른 표의 권한은 그대로인지 본다.
 *    GUIDE_MIGRATION_SQL 로 다른 SQL(r2 의 보호 없는 SQL)을 주면 같은 검사가 실패해야 한다(빨간 시험).
 * 2) 구조: 오프라인 prisma migrate diff(기준 스키마 → 후보 스키마)가 마이그레이션의 구조 문장 · 시험용 GUIDE_TABLE_DDL 과 같은지,
 *    기준 스키마가 고정한 main(ff2a2212) 의 스키마와 같은지, 기준 DB 에 적용한 뒤 DB ↔ 후보 스키마 차이가 비었는지 본다.
 * 3) 실제 서버 길: 후보 스키마로 따로 만든 Prisma 클라이언트(node_modules/.first-guide-release-client — 기본 클라이언트는 건드리지 않는다)를
 *    PGlite 소켓에 소유자 역할로 붙이고, 로그인한 계정으로 실제 app/actions/app-guide.ts 동작을 부른다(적용 전 · 적용 뒤).
 *    두 계정의 숨김 · 다시 표시 · 상세 판정이 섞이지 않는지, 실제 lib/delete-user.ts deleteUserCompletely 가 한 계정의 가이드 설정만 지우는지 본다.
 *    서버 전용 묶음(server-only · next/cache · @/lib/prisma · @/lib/dal · @/lib/storage)만 가짜로 바꾼다 — @/lib/prisma 는 격리 클라이언트뿐이다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/guide-migration-db-selftest.mts
 * 빨간 시험: GUIDE_MIGRATION_SQL=<보호 없는 migration.sql> node --import ./scripts/alias-register.mjs scripts/guide-migration-db-selftest.mts
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, register } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { GUIDE_TABLE_DDL } from '@/lib/workout/guide/store';

if (process.env.DATABASE_URL || process.env.DIRECT_URL) {
  console.log('guide-migration-db selftest: refusing to run with DATABASE_URL/DIRECT_URL set (isolated PGlite only)');
  process.exit(2);
}

const run = promisify(execFile);
const ROOT = process.cwd();
export const GUIDE_MIGRATION = 'prisma/migrations/20261210130000_user_item_guide/migration.sql';
const SQL_PATH = process.env.GUIDE_MIGRATION_SQL ? resolve(process.env.GUIDE_MIGRATION_SQL) : resolve(ROOT, GUIDE_MIGRATION);
const MIGRATION_SQL = readFileSync(SQL_PATH, 'utf8');
/** 이 마이그레이션의 바로 앞 main — 기준 스키마가 이것과 같아야 한다(후보 스키마 = 이것 + 가이드 모델 · 관계 한 줄) */
const PINNED_MAIN = 'ff2a22124f57607695b0dd845dd78b481f3bd58c';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message.replace(/\n/g, ' ').slice(0, 600) : String(e)}`);
  }
}

/* ─────────────────────────── 오프라인 스키마 · SQL ─────────────────────────── */

const TMP = mkdtempSync(join(tmpdir(), 'guide-migration-'));
/** 자식 prisma CLI 만 보는 쓸 수 없는 주소 — 실제 DB 에 묻지 않는다(이 시험 과정의 서비스 주소 거절은 그대로) */
const OFFLINE = { ...process.env, DATABASE_URL: 'postgresql://fixture:fixture@127.0.0.1:1/unused', DIRECT_URL: 'postgresql://fixture:fixture@127.0.0.1:1/unused' };
const prismaCli = (args: string[], env: NodeJS.ProcessEnv = OFFLINE) =>
  execFileSync('npx', ['prisma', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env });

const CANDIDATE_SCHEMA = readFileSync(join(ROOT, 'prisma/schema.prisma'), 'utf8');
/** 후보 스키마에서 가이드 모델(앞의 설명 주석 포함)과 User 의 관계 한 줄만 뺀 것 = 마이그레이션 앞의 스키마 */
function withoutGuide(schema: string): string {
  const s = schema.replace(/\n\s*itemGuides\s+UserItemGuide\[\][^\n]*/, '');
  const at = s.indexOf('\nmodel UserItemGuide {');
  if (at < 0) return s;
  const end = s.indexOf('\n}\n', at) + 3;
  const doc = s.lastIndexOf('\n/**', at);
  const start = doc >= 0 && s.slice(doc, at).indexOf('*/') === s.slice(doc, at).length - 2 ? doc : at;
  return s.slice(0, start) + s.slice(end);
}
const BASE_SCHEMA = withoutGuide(CANDIDATE_SCHEMA);
const baseSchemaPath = join(TMP, 'base.prisma');
writeFileSync(baseSchemaPath, BASE_SCHEMA);
const BASELINE_SQL = prismaCli(['migrate', 'diff', '--from-empty', '--to-schema', baseSchemaPath, '--script']);
const STRUCTURAL_SQL = prismaCli(['migrate', 'diff', '--from-schema', baseSchemaPath, '--to-schema', 'prisma/schema.prisma', '--script']);

const sqlLines = (sql: string) =>
  sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('--'));

/** 마이그레이션에서 구조 문장만(CREATE TABLE · CREATE INDEX) — 보호 문장(RLS · REVOKE · DO)과 거래 줄은 뺀다 */
function structuralPart(sql: string): string {
  const stmts = sql
    .split(/;\s*\n/)
    .map((s) => sqlLines(s).join('\n'))
    .filter((s) => /^CREATE (TABLE|INDEX)/.test(s));
  return stmts.map((s) => (s.endsWith(';') ? s : `${s};`)).join('\n');
}

/* ─────────────────────────── Supabase 같은 기준 DB ─────────────────────────── */

const EXTERNAL = ['anon', 'authenticated', 'service_role', 'api_member', 'stranger'] as const;
const PRIVS: string[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];

/**
 * 비슈퍼유저 소유자(app_owner = 서버의 DB 연결, 마이그레이션도 이 역할로 돈다)와 외부 역할. 새 표의 기본 권한은 Supabase 처럼 넓게 —
 * PUBLIC · anon · authenticated · service_role · 묶음 역할(api_group). api_member 와 authenticated 는 api_group 의 권한을 상속받는다.
 * stranger 는 PUBLIC 몫만 받는다.
 */
async function supabaseLikeDb(): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec(`
    CREATE ROLE app_owner LOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE ROLE api_group NOLOGIN;
    CREATE ROLE api_member LOGIN INHERIT;
    CREATE ROLE stranger LOGIN;
    GRANT api_group TO api_member;
    GRANT api_group TO authenticated;
    DO $$ BEGIN EXECUTE format('GRANT CREATE ON DATABASE %I TO app_owner', current_database()); END $$;
    ALTER SCHEMA public OWNER TO app_owner;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, api_group, stranger;
    ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT ALL ON TABLES TO PUBLIC, anon, authenticated, service_role, api_group;
    SET ROLE app_owner;
  `);
  await pg.exec(BASELINE_SQL);
  await pg.exec('RESET ROLE');
  return pg;
}

async function applyMigrationAsOwner(pg: PGlite) {
  await pg.exec('SET ROLE app_owner');
  try {
    await pg.exec(MIGRATION_SQL);
  } finally {
    await pg.exec('RESET ROLE');
  }
}

type Attempt = { ok: true } | { ok: false; code: string };
async function asRole(pg: PGlite, role: string, sql: string): Promise<Attempt> {
  await pg.exec(`SET ROLE ${role}`);
  try {
    await pg.exec(sql);
    return { ok: true };
  } catch (e) {
    return { ok: false, code: String((e as { code?: unknown }).code ?? 'error') };
  } finally {
    await pg.exec('RESET ROLE');
  }
}

const ACL_SQL = (table: string) => `
  SELECT coalesce(r.rolname, 'PUBLIC') AS grantee, a.privilege_type AS priv
  FROM pg_class AS c CROSS JOIN LATERAL aclexplode(c.relacl) AS a LEFT JOIN pg_roles AS r ON r.oid = a.grantee
  WHERE c.oid = '"${table}"'::regclass AND a.grantee <> c.relowner
  ORDER BY 1, 2`;

const ROW = `('u-x', 'exercise', 'ex-x')`;
const ATTEMPTS: Record<string, string> = {
  SELECT: `SELECT * FROM "UserItemGuide"`,
  INSERT: `INSERT INTO "UserItemGuide" ("userId", "kind", "itemId") VALUES ${ROW}`,
  UPDATE: `UPDATE "UserItemGuide" SET "kind" = "kind"`,
  DELETE: `DELETE FROM "UserItemGuide"`,
  TRUNCATE: `TRUNCATE "UserItemGuide"`,
};

/* ─────────────────────────── 1) 보호 ─────────────────────────── */

{
  const pg = await supabaseLikeDb();
  try {
    const userAclBefore = (await pg.query(ACL_SQL('User'))).rows;
    await test('적용 전 — 표가 없다(외부 역할이 볼 것도 없다)', async () => {
      const r = await pg.query<{ t: string | null }>(`SELECT to_regclass('"UserItemGuide"')::text AS t`);
      assert.equal(r.rows[0].t, null);
    });
    await test('기준 DB 는 정말 새 표에 외부 기본 권한을 준다(다른 표로 확인 — 시험이 헛돌지 않게)', async () => {
      const grantees = new Set(userAclBefore.map((r) => (r as { grantee: string }).grantee));
      for (const g of ['PUBLIC', 'anon', 'authenticated', 'service_role', 'api_group']) assert.ok(grantees.has(g), `${g} 기본 권한`);
      const r = await pg.query<{ ok: boolean }>(`SELECT has_table_privilege('api_member', '"User"', 'TRUNCATE') AS ok`);
      assert.equal(r.rows[0].ok, true, '상속으로 받은 권한');
    });

    /* PostgreSQL 17 부터 있는 MAINTAIN 권한도 본다(Supabase 가 그 판이면 기본 권한에 들어 있다) */
    if (Number((await pg.query<{ v: string }>(`SHOW server_version_num`)).rows[0].v) >= 170000) PRIVS.push('MAINTAIN');
    await applyMigrationAsOwner(pg);

    await test('적용 뒤 — 소유자는 서버 역할, RLS 켬(강제 아님 — 소유자 연결은 그대로)', async () => {
      const r = await pg.query<{ rls: boolean; force: boolean; owner: string }>(
        `SELECT relrowsecurity AS rls, relforcerowsecurity AS force, relowner::regrole::text AS owner FROM pg_class WHERE oid = '"UserItemGuide"'::regclass`
      );
      assert.deepEqual(r.rows[0], { rls: true, force: false, owner: 'app_owner' });
    });
    await test('적용 뒤 — 표 ACL 에 소유자 밖의 줄이 없다(PUBLIC 포함)', async () => {
      assert.deepEqual((await pg.query(ACL_SQL('UserItemGuide'))).rows, []);
    });
    await test('적용 뒤 — 외부 역할 · 상속 역할에 일곱 권한이 모두 없다(has_table_privilege)', async () => {
      const open: string[] = [];
      for (const role of EXTERNAL)
        for (const p of PRIVS) {
          const r = await pg.query<{ ok: boolean }>(`SELECT has_table_privilege($1, '"UserItemGuide"', $2) AS ok`, [role, p]);
          if (r.rows[0].ok) open.push(`${role}:${p}`);
        }
      assert.deepEqual(open, []);
    });
    await test('적용 뒤 — 외부 역할이 실제로 읽기 · 쓰기 · 지우기 · TRUNCATE 를 하면 모두 권한 오류(42501)', async () => {
      const got: string[] = [];
      for (const role of EXTERNAL)
        for (const [op, sql] of Object.entries(ATTEMPTS)) {
          const a = await asRole(pg, role, sql);
          if (a.ok || a.code !== '42501') got.push(`${role}:${op}=${a.ok ? 'ok' : a.code}`);
        }
      assert.deepEqual(got, []);
    });
    await test('적용 뒤 — 소유자(서버 연결)는 쓰고 읽고 고치고 지운다', async () => {
      for (const op of ['INSERT', 'SELECT', 'UPDATE', 'DELETE'] as const) {
        const a = await asRole(pg, 'app_owner', ATTEMPTS[op]);
        assert.ok(a.ok, `${op}: ${a.ok ? '' : a.code}`);
      }
      await pg.exec('SET ROLE app_owner');
      try {
        await pg.exec(`INSERT INTO "UserItemGuide" ("userId", "kind", "itemId") VALUES ${ROW}`);
        const r = await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM "UserItemGuide"`);
        assert.equal(r.rows[0].n, 1, 'RLS 가 소유자 줄을 가리지 않는다');
        await pg.exec(`DELETE FROM "UserItemGuide"`);
      } finally {
        await pg.exec('RESET ROLE');
      }
    });
    await test('적용 뒤 — 다른 표의 권한은 그대로(이 마이그레이션은 가이드 표만 닫는다)', async () => {
      assert.deepEqual((await pg.query(ACL_SQL('User'))).rows, userAclBefore);
    });
    await test('외부 역할이 없는 DB 에서도 그대로 돈다(anon · authenticated 없음)', async () => {
      const bare = await PGlite.create();
      try {
        await bare.exec(BASELINE_SQL);
        await bare.exec(MIGRATION_SQL);
        const r = await bare.query<{ rls: boolean }>(`SELECT relrowsecurity AS rls FROM pg_class WHERE oid = '"UserItemGuide"'::regclass`);
        assert.equal(r.rows[0].rls, true);
      } finally {
        await bare.close();
      }
    });
  } finally {
    await pg.close();
  }
}

await test('적용 · 기존 데이터 보존 · 되풀이 — 있던 줄은 그대로, 두 번째 적용은 통째로 되돌아가고, 되돌리기(DROP) 뒤 다시 적용된다', async () => {
  const pg = await supabaseLikeDb();
  try {
    await pg.exec('SET ROLE app_owner');
    await pg.exec(`INSERT INTO "User" ("id", "email", "password", "nickname") VALUES ('keep-1', 'keep-1@guide-migration.test', 'x', 'keep-1'), ('keep-2', 'keep-2@guide-migration.test', 'x', 'keep-2')`);
    await pg.exec(`INSERT INTO "ExerciseVideo" ("id", "title", "category", "description") VALUES ('ex-keep', '있던 운동', '파워', '설명')`);
    await pg.exec('RESET ROLE');
    const snapshot = async () =>
      JSON.stringify([
        (await pg.query(`SELECT "id", "email", "nickname" FROM "User" ORDER BY "id"`)).rows,
        (await pg.query(`SELECT "id", "title" FROM "ExerciseVideo" ORDER BY "id"`)).rows,
        (await pg.query(ACL_SQL('User'))).rows,
      ]);
    const before = await snapshot();
    await applyMigrationAsOwner(pg);
    assert.equal(await snapshot(), before, '적용 뒤 있던 줄 · 다른 표 권한 그대로');

    await pg.exec('SET ROLE app_owner');
    await pg.exec(`INSERT INTO "UserItemGuide" ("userId", "kind", "itemId", "hiddenAt") VALUES ('keep-1', 'exercise', 'ex-keep', now())`);
    await pg.exec('RESET ROLE');
    const guideRows = async () => JSON.stringify((await pg.query(`SELECT "userId", "kind", "itemId" FROM "UserItemGuide" ORDER BY 1, 2, 3`)).rows);
    const guideBefore = await guideRows();
    let second: unknown = null;
    try {
      await applyMigrationAsOwner(pg);
    } catch (e) {
      second = e;
    }
    assert.ok(second, '두 번째 적용은 실패한다(표가 이미 있다)');
    /* 거래 안에서 실패하면 그 거래는 버려진다(마무리의 RESET ROLE 도 거기서 실패한다) — 끝내고 세션 역할을 되돌린다 */
    await pg.exec('ROLLBACK').catch(() => undefined);
    await pg.exec('RESET ROLE');
    assert.equal((await pg.query<{ u: string }>(`SELECT current_user::text AS u`)).rows[0].u, 'postgres');
    assert.equal(await guideRows(), guideBefore, '실패한 두 번째 적용이 가이드 줄을 건드리지 않았다');
    assert.deepEqual((await pg.query(ACL_SQL('UserItemGuide'))).rows, [], '실패한 두 번째 적용 뒤에도 닫힌 채');
    assert.equal(await snapshot(), before, '실패한 두 번째 적용 뒤에도 있던 줄 그대로');

    /* 되돌리기(적용한 뒤에만, 운영은 승인 뒤 — 가이드 설정만 사라진다) → 다시 적용 */
    await pg.exec('SET ROLE app_owner');
    await pg.exec('DROP TABLE IF EXISTS "UserItemGuide"');
    await pg.exec('RESET ROLE');
    assert.equal(await snapshot(), before, '되돌린 뒤 회원 · 운동 그대로');
    await applyMigrationAsOwner(pg);
    assert.deepEqual((await pg.query(ACL_SQL('UserItemGuide'))).rows, [], '다시 적용해도 닫힌다');
    const anon = await asRole(pg, 'anon', ATTEMPTS.SELECT);
    assert.ok(!anon.ok && anon.code === '42501', '다시 적용한 표도 외부 역할에 닫힘');
  } finally {
    await pg.close();
  }
});

await test('대조 — 보호 없는 표 정의(r2 · GUIDE_TABLE_DDL)는 같은 DB 에서 외부 역할에 열린다(검사가 헛돌지 않는다)', async () => {
  const pg = await supabaseLikeDb();
  try {
    await pg.exec('SET ROLE app_owner');
    await pg.exec(GUIDE_TABLE_DDL);
    await pg.exec('RESET ROLE');
    const anonRead = await asRole(pg, 'anon', ATTEMPTS.SELECT);
    const inheritedTruncate = await asRole(pg, 'api_member', ATTEMPTS.TRUNCATE);
    assert.ok(anonRead.ok && inheritedTruncate.ok, '보호 없는 정의는 열려 있어야 대조가 된다');
  } finally {
    await pg.close();
  }
});

/* ─────────────────────────── 2) 구조 일치 ─────────────────────────── */

await test('후보 스키마 = 고정한 main 스키마 + 가이드 모델 · User 관계 한 줄', () => {
  const pinned = execFileSync('git', ['show', `${PINNED_MAIN}:prisma/schema.prisma`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(BASE_SCHEMA, pinned, '가이드 부분을 뺀 후보 스키마가 main 과 다르다');
  assert.match(CANDIDATE_SCHEMA, /relationMode = "prisma"/);
  assert.match(CANDIDATE_SCHEMA, /\n\s+itemGuides\s+UserItemGuide\[\]/);
  assert.match(CANDIDATE_SCHEMA, /user\s+User\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
});
await test('오프라인 prisma migrate diff(기준 → 후보) = 마이그레이션의 구조 문장 = 시험용 GUIDE_TABLE_DDL', () => {
  assert.equal(structuralPart(MIGRATION_SQL), structuralPart(STRUCTURAL_SQL), '마이그레이션 ↔ 스키마 차이');
  assert.equal(structuralPart(GUIDE_TABLE_DDL), structuralPart(STRUCTURAL_SQL), 'GUIDE_TABLE_DDL ↔ 스키마 차이');
  assert.doesNotMatch(STRUCTURAL_SQL, /FOREIGN KEY|REFERENCES/, 'relationMode prisma — 물리 외래키 없음');
});
await test('마이그레이션은 표 하나를 더하고 그 표만 닫는다(지우기 · 이름 바꾸기 · 다른 표 · 권한 주기 없음)', () => {
  const body = sqlLines(MIGRATION_SQL).join('\n');
  assert.doesNotMatch(body, /\bDROP\b|\bRENAME\b|\bGRANT\b/i);
  assert.doesNotMatch(body, /ALTER TABLE "(?!UserItemGuide")/);
  assert.match(body, /^BEGIN;/);
  assert.match(body, /COMMIT;$/);
});

/* ─────────────────────────── 3) 실제 서버 길 · 계정 지우기 ─────────────────────────── */

/* 후보 스키마로 따로 만든 클라이언트 — 기본 생성 클라이언트(node_modules/.prisma/client)는 건드리지 않는다 */
const CLIENT_OUT = join(ROOT, 'node_modules/.first-guide-release-client');
{
  const schema = CANDIDATE_SCHEMA.replace('provider = "prisma-client-js"', `provider = "prisma-client-js"\n  output   = ${JSON.stringify(CLIENT_OUT)}`);
  /* 생성기는 스키마 자리에서 @prisma/client 를 찾는다 — 저장소 node_modules 안(깃이 무시하는 곳)에 둔다 */
  const dir = join(ROOT, 'node_modules/.first-guide-release-schema');
  mkdirSync(dir, { recursive: true });
  const p = join(dir, 'candidate.prisma');
  writeFileSync(p, schema);
  prismaCli(['generate', '--schema', p]);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;
const { PrismaClient } = createRequire(import.meta.url)(join(CLIENT_OUT, 'index.js')) as { PrismaClient: new (o: unknown) => AnyClient };

type Ctx = { prisma: AnyClient | null; user: { id: string; birthDate: Date | null } | null };
const g = globalThis as unknown as { __GMIG: Ctx };
g.__GMIG = { prisma: null, user: null };
const STUBS: Record<string, string> = {
  'server-only': 'export {};',
  'next/cache': [
    'export const unstable_cache = (fn) => fn;',
    'export function updateTag() {}',
    'export function revalidateTag() {}',
    'export function revalidatePath() {}',
  ].join('\n'),
  '@/lib/prisma': [
    'export const prisma = new Proxy({}, { get(_t, k) {',
    "  const p = globalThis.__GMIG && globalThis.__GMIG.prisma; if (!p) throw new Error('GMIG: isolated prisma missing');",
    "  const v = p[k]; return typeof v === 'function' ? v.bind(p) : v; } });",
  ].join('\n'),
  /* 출시 관문이 요청 머리를 읽는다(앱 판 등) — 빈 머리 */
  'next/headers': 'export async function headers() { return new Headers(); }\nexport async function cookies() { return { get() { return undefined; } }; }',
  'next/navigation': "export function redirect(u) { throw new Error('GMIG: redirect ' + u); }\nexport function notFound() { throw new Error('GMIG: notFound'); }",
  '@/lib/dal': [
    "export async function getCurrentUser() { return globalThis.__GMIG.user; }",
    "export async function requireUser() { const u = globalThis.__GMIG.user; if (!u) throw new Error('GMIG: signed out'); return u; }",
  ].join('\n'),
  '@/lib/storage': [
    "export const LIBRARY_PREFIX = 'library';",
    "export function isLibraryPath(p) { return p.startsWith('library/') && !p.includes('..'); }",
    'export async function deleteVideos() {}',
    'export async function deleteUserFiles() {}',
    'export function clearPlaybackUrlCache() {}',
  ].join('\n'),
};
register(
  'data:text/javascript,' +
    encodeURIComponent(`
const STUBS = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  if (Object.prototype.hasOwnProperty.call(STUBS, specifier)) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
  return next(specifier, context);
}`)
);
delete process.env.WORKOUT_LOAD_SCHEMA;
delete process.env.WORKOUT_V2;

const action = await import('@/app/actions/app-guide');
const { deleteUserCompletely } = await import('@/lib/delete-user');

/**
 * 소켓의 연결 한도 — 기본 1 이면, 표 없음(42P01) 같은 오류 뒤 Prisma 가 연결을 새로 여는 순간 옛 연결이 아직 정리되지 않아 'Too many connections' 로
 * 끊기는 때가 있다(6번 중 2번 재현). 연결은 여럿이어도 PGlite 백엔드는 하나라 문장은 차례로 돌고, 세션 역할(SET ROLE app_owner)도 같이 쓴다.
 */
const SOCKET_CONNECTIONS = 8;

/** 기준(또는 적용) DB 를 소켓으로 열고, 그 세션을 서버 역할(app_owner)로 둔 채 격리 클라이언트를 붙인다 */
async function serverDb(migrated: boolean) {
  const pg = await supabaseLikeDb();
  if (migrated) await applyMigrationAsOwner(pg);
  await pg.exec('SET ROLE app_owner');
  const socket = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1', maxConnections: SOCKET_CONNECTIONS });
  await socket.start();
  const port = (socket as unknown as { server: { address(): { port: number } } }).server.address().port;
  const url = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 1 }) });
  g.__GMIG.prisma = prisma;
  return {
    pg,
    url,
    prisma,
    async close() {
      g.__GMIG.prisma = null;
      g.__GMIG.user = null;
      await prisma.$disconnect();
      await socket.stop();
      await pg.close();
    },
  };
}

let seq = 0;
const token = (p: string) => `${p}${String(++seq).padStart(6, '0')}x`;
async function seed(prisma: AnyClient) {
  const mk = (tag: string) =>
    prisma.user.create({ data: { email: `${tag}@guide-migration.test`, nickname: tag, password: 'x' }, select: { id: true, birthDate: true } });
  const [a, b] = [await mk('guide-a'), await mk('guide-b')];
  const ex = await prisma.exerciseVideo.create({ data: { title: '시험 운동', category: '파워', description: '설명' }, select: { id: true } });
  return { a, b, key: { kind: 'exercise' as const, id: ex.id as string } };
}
const signIn = (u: { id: string; birthDate: Date | null }) => {
  g.__GMIG.user = u;
};

await test('실제 서버 길 · 적용 전 — 로그인 계정의 동작이 표 없음으로 막히지 않고 unavailable 로 쉰다(표를 만들지 않는다)', async () => {
  const db = await serverDb(false);
  try {
    const { a, key } = await seed(db.prisma);
    signIn(a);
    const ctx = await action.loadAppGuideContext([key]);
    assert.ok(ctx.ok && ctx.store === 'unavailable', JSON.stringify(ctx));
    const claim = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.deepEqual(claim, { ok: false, error: 'unavailable' });
    const hide = await action.hideAppGuide({ key, requestId: token('hide') });
    assert.deepEqual(hide, { ok: false, error: 'unavailable' });
    const t = await db.pg.query<{ t: string | null }>(`SELECT to_regclass('"UserItemGuide"')::text AS t`);
    assert.equal(t.rows[0].t, null);
  } finally {
    await db.close();
  }
});

await test('실제 서버 길 · 적용 뒤 — 두 계정의 상세 · 숨김 · 다시 표시가 섞이지 않고, 서버 연결은 소유자 역할이다', async () => {
  const db = await serverDb(true);
  try {
    const who = await db.prisma.$queryRawUnsafe('SELECT current_user::text AS u');
    assert.deepEqual(who, [{ u: 'app_owner' }], '서버 연결 역할');
    const { a, b, key } = await seed(db.prisma);

    signIn(a);
    const ctx = await action.loadAppGuideContext([key]);
    assert.ok(ctx.ok && ctx.store === 'ok' && ctx.items.length === 1, JSON.stringify(ctx));
    const c1 = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.ok(c1.ok && c1.granted && c1.reason === 'first', JSON.stringify(c1));
    assert.deepEqual(await action.ackAppGuide({ key, claimId: (c1 as { claimId: string }).claimId }), { ok: true, acked: true });
    const c2 = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.ok(c2.ok && !c2.granted && c2.reason === 'seen', JSON.stringify(c2));
    assert.deepEqual(await action.hideAppGuide({ key, requestId: token('hide') }), { ok: true, hidden: true, rearmPending: false });

    signIn(b);
    const cb = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.ok(cb.ok && cb.granted && cb.reason === 'first', `B 는 A 의 숨김 · 본 상세와 따로: ${JSON.stringify(cb)}`);
    assert.deepEqual(await action.ackAppGuide({ key, claimId: (cb as { claimId: string }).claimId }), { ok: true, acked: true });
    const hb = await action.loadAppGuideHidden();
    assert.ok(hb.ok && hb.items.length === 0, 'B 의 숨긴 목록은 비었다');

    signIn(a);
    const ha = await action.loadAppGuideHidden();
    assert.ok(ha.ok && ha.items.length === 1 && ha.items[0].key.id === key.id, JSON.stringify(ha));
    const hiddenClaim = await action.claimAppGuide({ key, route: 'start', claimId: token('claim') });
    assert.ok(hiddenClaim.ok && !hiddenClaim.granted && hiddenClaim.reason === 'hidden', JSON.stringify(hiddenClaim));
    assert.deepEqual(await action.rearmAppGuide({ key, requestId: token('rearm') }), { ok: true, hidden: false, rearmPending: true });
    const r1 = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.ok(r1.ok && r1.granted && r1.reason === 'rearm', `다시 표시는 본 상세여도 한 번 띄운다: ${JSON.stringify(r1)}`);
    assert.deepEqual(await action.ackAppGuide({ key, claimId: (r1 as { claimId: string }).claimId }), { ok: true, acked: true });
    const r2 = await action.claimAppGuide({ key, route: 'detail', claimId: token('claim') });
    assert.ok(r2.ok && !r2.granted, `다시 표시는 한 번만: ${JSON.stringify(r2)}`);

    const rows = await db.pg.query<{ userId: string; hidden: boolean; seen: boolean; rearm: boolean }>(
      `SELECT "userId", "hiddenAt" IS NOT NULL AS hidden, "detailSeenAt" IS NOT NULL AS seen, "rearmPending" AS rearm FROM "UserItemGuide" ORDER BY "userId"`
    );
    const byUser = new Map(rows.rows.map((r) => [r.userId, r]));
    assert.deepEqual({ ...byUser.get(a.id), userId: 'a' }, { userId: 'a', hidden: false, seen: true, rearm: false });
    assert.deepEqual({ ...byUser.get(b.id), userId: 'b' }, { userId: 'b', hidden: false, seen: true, rearm: false });
  } finally {
    await db.close();
  }
});

await test('계정 지우기 — 실제 deleteUserCompletely(후보 스키마의 Prisma 관계)가 그 계정의 가이드 설정만 지우고 다른 계정 것은 남긴다', async () => {
  const db = await serverDb(true);
  try {
    const { a, b, key } = await seed(db.prisma);
    const other = await db.prisma.exerciseVideo.create({ data: { title: '시험 운동 2', category: '파워', description: '설명' }, select: { id: true } });
    for (const u of [a, b]) {
      signIn(u);
      assert.deepEqual(await action.hideAppGuide({ key, requestId: token('hide') }), { ok: true, hidden: true, rearmPending: false });
      const k2 = { kind: 'exercise' as const, id: other.id as string };
      assert.deepEqual(await action.rearmAppGuide({ key: k2, requestId: token('rearm') }), { ok: true, hidden: false, rearmPending: true });
    }
    g.__GMIG.user = null;
    const before = await db.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM "UserItemGuide"`);
    assert.equal(before.rows[0].n, 4);

    await deleteUserCompletely(a.id);

    const left = await db.pg.query<{ userId: string }>(`SELECT "userId" FROM "UserItemGuide"`);
    assert.deepEqual([...new Set(left.rows.map((r) => r.userId))], [b.id], 'A 의 설정만 지워졌다');
    assert.equal(left.rows.length, 2, 'B 의 두 줄은 그대로');
    const users = await db.prisma.user.findMany({ select: { id: true } });
    assert.deepEqual(users.map((u: { id: string }) => u.id), [b.id]);
    signIn(b);
    const hb = await action.loadAppGuideHidden();
    assert.ok(hb.ok && hb.items.length === 1, 'B 의 숨김이 살아 있다');
  } finally {
    await db.close();
  }
});

/* 적용한 DB 와 후보 스키마의 차이가 비었다 — prisma CLI 가 격리 소켓 하나에만 붙는다(이 과정은 그동안 막히지 않게 비동기로 기다린다) */
await test('적용한 기준 DB ↔ 후보 스키마 차이 없음(prisma migrate diff --from-config-datasource, 격리 소켓)', async () => {
  const pg = await supabaseLikeDb();
  await applyMigrationAsOwner(pg);
  await pg.exec('SET ROLE app_owner');
  const socket = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1', maxConnections: SOCKET_CONNECTIONS });
  await socket.start();
  try {
    const port = (socket as unknown as { server: { address(): { port: number } } }).server.address().port;
    const url = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
    const { stdout } = await run('npx', ['prisma', 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script'], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    });
    assert.deepEqual(sqlLines(stdout).filter((l) => !/^-- /.test(l)), [], stdout.slice(0, 600));
  } finally {
    await socket.stop();
    await pg.close();
  }
});

rmSync(TMP, { recursive: true, force: true });
const sha = execFileSync('shasum', ['-a', '256', SQL_PATH], { encoding: 'utf8' }).split(' ')[0];
if (failures.length) {
  console.log(`guide-migration-db: ${passed} passed, ${failures.length} failed (SQL ${SQL_PATH} sha256 ${sha})`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`guide-migration-db: ${passed}개 통과 (격리 PGlite · 오프라인 prisma — 공유 · 운영 DB 아님; SQL sha256 ${sha})`);
