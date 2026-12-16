import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { COACH_AI_PURPOSE, coachAiGrantId } from '@/lib/coach/ai-consent';
import { BOUND_TOOLS, CONFIRM_V, PROPOSAL_MS, type CardBind, type CoachCard } from '@/lib/coach/card';

/**
 * 바꾸기 카드의 확인 표(COACH-V2-5000-R2 P0) — 예전에는 마디 번호 · 카드 번호만 있으면 실행돼, 앞뒤 값을 그리지 못하는 옛 앱에서도 저장됐다.
 * 카드를 저장할 때 그 카드만의 열쇠(nonce) · 그때의 AI 동의 · 로그인 세대를 서버에만 묶고(bind), 앱에는 거기서 셈한 표(token)만 보낸다. 표는 계정 · 마디 ·
 * 카드 · 실행 입력(기록 번호 · 판 · 바꿀 값) · 보인 글 · 앞뒤 값 · 시간을 모두 덮어서, 어느 하나라도 다르면 맞지 않는다. 앱은 표와 함께 실제로 그린 앞뒤 값을
 * 돌려보낸다. 한 번 쓰면 카드가 '함'이 되어 같은 표는 같은 영수증만 받는다.
 */
export type Generation = { grant: string | null; auth: string | null };
/** 앞뒤 값을 그려야만 확인할 수 있는 카드 — 옛 앱에는 실행을 주지 않는다 */
export const needsConfirm = (c: Pick<CoachCard, 'tool' | 'changes'>): boolean => BOUND_TOOLS.has(c.tool) || !!c.changes?.length;
/** 그 밖의 바꾸기 카드가 사는 시간 — 오늘에만 맞는 카드는 그날이 지나면 먼저 막힌다(cardDayOk) */
const OTHER_MS = 24 * 3_600_000;

type Db = Pick<Prisma.TransactionClient, 'user' | 'analysisConsent'>;
/** 로그인 세대 — 비밀번호 해시의 지문(lib/session.ts passwordFingerprint 와 같은 뜻, 쿠키 모듈을 끌어오지 않게 여기서 셈한다) */
const authOf = (hash: string) => createHash('sha256').update(`coach-confirm:${hash}`).digest('base64url').slice(0, 22);
/** 지금의 동의 · 로그인 세대 — 동의를 거두고 다시 하거나 비밀번호를 바꾸면 달라진다 */
export async function generationOf(db: Db, userId: string): Promise<Generation> {
  const [grant, u] = await Promise.all([
    /* lib/analysis-consent-store.ts consentRecordsOf 와 같은 읽기 — 그 파일은 공유 prisma 를 가져와 대화 저장(threads.ts)의 순수한 쓰임을 막는다 */
    db.analysisConsent.findMany({ where: { userId, purpose: COACH_AI_PURPOSE }, orderBy: { agreedAt: 'desc' }, take: 20, select: { id: true, version: true, source: true, agreedAt: true, revokedAt: true } }).then(coachAiGrantId),
    db.user.findUnique({ where: { id: userId }, select: { password: true } }),
  ]);
  return { grant, auth: u ? authOf(u.password) : null };
}
/** 저장하기 바로 전에 카드마다 묶는다 — 화면을 여는 카드는 쓰는 것이 없어 그대로 */
export function bindCards(cards: readonly CoachCard[], g: Generation, now = Date.now()): CoachCard[] {
  if (!g.grant || !g.auth) return [...cards];
  const { grant, auth } = g;
  return cards.map((c) =>
    c.open ? c : { ...c, expiresAt: c.expiresAt ?? new Date(now + (BOUND_TOOLS.has(c.tool) ? PROPOSAL_MS : OTHER_MS)).toISOString(), bind: { nonce: randomBytes(24).toString('base64url'), grant, auth } satisfies CardBind }
  );
}
/** 칸 차례와 상관없는 글 — jsonb 는 칸 차례를 바꿔 돌려준다 */
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().flatMap((k) => ((v as Record<string, unknown>)[k] === undefined ? [] : [`${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`])).join(',')}}` : JSON.stringify(v ?? null);
const shownOf = (c: Pick<CoachCard, 'changes'>) => (c.changes ?? []).map((x) => [x.label, x.from, x.to]);
export function confirmTokenOf(userId: string, messageId: string, c: CoachCard): string | null {
  if (!c.bind) return null;
  const body = canon([CONFIRM_V, userId, messageId, c.id, c.tool, c.args ?? null, c.title, c.lines, shownOf(c), c.expiresAt ?? null, c.bind.grant, c.bind.auth]);
  return createHmac('sha256', c.bind.nonce).update(body).digest('base64url');
}
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
/**
 * ok — 실행해도 된다 · update — 앞뒤 값을 그릴 줄 모르는 앱 · mismatch — 표 또는 보인 값이 다르다. 옛 앱이 늘 글로 다 보이던 카드(달력 · 오늘 운동 …)는
 * 예전처럼 표 없이도 되지만, 표를 보냈으면 맞아야 한다
 */
export function checkConfirm(userId: string, messageId: string, card: CoachCard, given: unknown): 'ok' | 'update' | 'mismatch' {
  if (given == null) return needsConfirm(card) ? 'update' : 'ok';
  const token = confirmTokenOf(userId, messageId, card);
  if (!token) return needsConfirm(card) ? 'mismatch' : 'ok';
  const g = given as { v?: unknown; token?: unknown; changes?: unknown };
  if (typeof g !== 'object' || g.v !== CONFIRM_V || typeof g.token !== 'string' || !same(g.token, token)) return 'mismatch';
  const drawn = Array.isArray(g.changes) ? g.changes.map((x: { label?: unknown; from?: unknown; to?: unknown } | null) => [x?.label, x?.from, x?.to]) : null;
  return JSON.stringify(drawn) === JSON.stringify(shownOf(card)) ? 'ok' : 'mismatch';
}
/** 카드를 묶은 뒤 동의 · 로그인이 바뀌었나 — 묶음이 없는 옛 카드는 예전 검사(지금 동의)만 탄다 */
export const sameGeneration = (c: CoachCard, g: Generation): boolean => !c.bind || (c.bind.grant === g.grant && c.bind.auth === g.auth);
