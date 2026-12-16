import 'server-only';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { effortPctOf, trustedEffortPct } from '@/lib/pitch-stats';
import { keyOfDbDate } from '@/lib/nutrition/days';
import { effortUpdate } from '@/lib/pitch-effort';
import { checkEntry, checkSatisfaction } from '@/lib/pitch-entry-check';
import { isRestSession } from '@/lib/session-type';
import { revisionOf, type PitchRow } from '@/lib/coach/pitch-ref';

/**
 * 투구 기록 하나를 고치는 쓰기(COACH-V2-1216 4단계) — 코치 카드가 사용자 잠금 · 동의 울타리 트랜잭션 안에서 부른다(lib/coach/card-ops.ts).
 * 값 검사는 손으로 고치는 길(app/api/pitch-log PATCH)과 같은 파일(lib/pitch-entry-check.ts)이다. 그 줄을 잠그고(FOR UPDATE) 카드를 만든 판과
 * 지금 판이 같을 때만 쓴다 — 그새 다른 화면 · 다른 기기에서 고쳤으면 아무것도 쓰지 않는다. 던진 날은 바꾸지 않는다.
 */
type Db = Pick<Prisma.TransactionClient, 'pitchLog' | 'velocityPitch'>;
const SELECT = {
  id: true, date: true, sessionType: true, pitchCount: true, intensity: true, effortPct: true, maxVelocity: true, avgVelocity: true, memo: true, videoPaths: true,
  satisfaction: true, cuesGood: true, cuesBad: true, createdAt: true, enteredById: true, orgId: true, orgEventId: true, clientKey: true,
} as const;
type Row = Prisma.PitchLogGetPayload<{ select: typeof SELECT }>;

const rowOf = (l: Row): PitchRow => ({
  id: l.id,
  date: keyOfDbDate(l.date),
  type: l.sessionType,
  count: l.pitchCount,
  effortPct: isRestSession(l.sessionType) ? null : effortPctOf(l),
  maxVelocity: l.maxVelocity,
  avgVelocity: l.avgVelocity,
  createdAt: l.createdAt.toISOString(),
  enteredByCoach: l.enteredById != null,
  fromTeam: l.orgEventId != null || (l.clientKey ?? '').startsWith('team:'),
  rest: createHash('sha1').update(JSON.stringify([l.intensity, l.effortPct, l.memo, l.videoPaths, l.satisfaction, l.cuesGood, l.cuesBad, l.enteredById, l.orgId, l.orgEventId, l.clientKey])).digest('hex').slice(0, 16),
});

/** 그 사람의 투구 기록 — 날짜 범위(한국 날짜) · 번호. 남의 것은 늘 없는 것과 같다 */
export async function loadPitchRows(db: Db, userId: string, where: Prisma.PitchLogWhereInput): Promise<PitchRow[]> {
  const rows = await db.pitchLog.findMany({ where: { AND: [{ userId }, where] }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }], select: SELECT });
  return rows.map(rowOf);
}

/** 그 기록에 이어진 구속 측정 공 수 — 고친 공 수가 이보다 적으면 한 번 더 묻는다 */
export const measuredOf = (db: Db, userId: string, logId: string): Promise<number> => db.velocityPitch.count({ where: { userId, session: { pitchLogId: logId, userId } } });

export type PitchPatch = { count?: number; type?: string; effortPct?: number };
/** 되돌릴 때 쓰는 앞 값 — 이 고치기가 바꾼 칸만 */
export type PitchBefore = Partial<{ sessionType: string; pitchCount: number; intensity: number; effortPct: number | null; satisfaction: number | null; cuesGood: string[]; cuesBad: string[]; maxVelocity: number | null; avgVelocity: number | null }>;
export type PitchWrite = { ok: true; now: PitchRow; before: PitchBefore; revision: string } | { error: 'gone' | 'stale' | 'invalid'; text?: string };

/** 고치기 값 검사 — 저장된 줄에 바꿀 칸만 얹어 손 고치기와 같은 검사를 탄다 */
function dataFor(l: Row, p: PitchPatch): { error: string } | { data: Prisma.PitchLogUpdateInput } {
  const body = {
    sessionType: p.type ?? l.sessionType,
    pitchCount: p.count ?? l.pitchCount,
    ...(p.effortPct != null ? { effortPct: p.effortPct } : { effortPct: trustedEffortPct(l) ?? undefined, intensity: l.intensity }),
    maxVelocity: l.maxVelocity,
    avgVelocity: l.avgVelocity,
    memo: l.memo,
  };
  const read = checkEntry(body);
  if ('error' in read) return read;
  const rating = checkSatisfaction(body, read.entry.sessionType);
  if ('error' in rating) return rating;
  const e = read.entry;
  return {
    data: {
      sessionType: e.sessionType,
      pitchCount: e.pitchCount,
      ...effortUpdate({ effortPct: e.effortPct, intensity: e.intensity, legacy: read.legacyEffort }, l.intensity),
      ...(rating.data ?? {}),
    },
  };
}

/** 카드를 만들 때의 미리 검사(쓰지 않음) — 안 되면 그 까닭 글 */
export async function checkPitchPatch(db: Db, userId: string, id: string, p: PitchPatch): Promise<{ ok: true; /** 이 종류에는 없는 칸이라 만족도 · 느낌이 지워진다 */ drops: boolean } | { error: string }> {
  const l = await db.pitchLog.findFirst({ where: { id, userId }, select: SELECT });
  if (!l) return { error: '기록을 찾을 수 없어요' };
  const d = dataFor(l, p);
  if ('error' in d) return d;
  const had = l.satisfaction != null || l.cuesGood.length > 0 || l.cuesBad.length > 0;
  return { ok: true, drops: had && d.data.satisfaction === null && l.sessionType !== d.data.sessionType };
}

async function locked(tx: Prisma.TransactionClient, userId: string, id: string, revision: string): Promise<Row | { error: 'gone' | 'stale' }> {
  await tx.$queryRaw`SELECT id FROM "PitchLog" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
  const l = await tx.pitchLog.findFirst({ where: { id, userId }, select: SELECT });
  if (!l) return { error: 'gone' };
  return revisionOf(rowOf(l)) === revision ? l : { error: 'stale' };
}

async function save(tx: Prisma.TransactionClient, l: Row, data: Prisma.PitchLogUpdateInput): Promise<PitchWrite> {
  const after = await tx.pitchLog.update({ where: { id: l.id }, data, select: SELECT });
  const before: Record<string, unknown> = {};
  for (const k of ['sessionType', 'pitchCount', 'intensity', 'effortPct', 'satisfaction', 'cuesGood', 'cuesBad', 'maxVelocity', 'avgVelocity'] as const)
    if (JSON.stringify(l[k]) !== JSON.stringify(after[k])) before[k] = l[k];
  const now = rowOf(after);
  return { ok: true, now, before: before as PitchBefore, revision: revisionOf(now) };
}

/** 고치기 — 그 판일 때만 */
export async function writePitchPatch(tx: Prisma.TransactionClient, userId: string, a: { id: string; revision: string; patch: PitchPatch }): Promise<PitchWrite> {
  const l = await locked(tx, userId, a.id, a.revision);
  if ('error' in l) return l;
  const d = dataFor(l, a.patch);
  return 'error' in d ? { error: 'invalid', text: d.error } : save(tx, l, d.data);
}

/** 되돌리기 — 고친 뒤의 판 그대로일 때만 앞 값을 쓴다(뒤의 편집을 덮지 않는다) */
export async function writePitchRestore(tx: Prisma.TransactionClient, userId: string, a: { id: string; revision: string; before: PitchBefore }): Promise<PitchWrite> {
  const l = await locked(tx, userId, a.id, a.revision);
  return 'error' in l ? l : save(tx, l, a.before);
}

/** 커밋 뒤 — 홈 · 기록 · 트레이닝(부하 · 오늘 상태)이 같은 값을 다시 읽게 */
export async function afterPitchEdit(): Promise<void> {
  revalidatePath('/', 'layout');
}
