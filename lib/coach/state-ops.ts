import 'server-only';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { Prisma, type UserExerciseLog } from '@prisma/client';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { appNow } from '@/lib/clock';
import { weekdayOf, type DaySlot } from '@/lib/coach/week';
import { coachWeekBase } from '@/lib/coach/today';
import type { CardReceipt } from '@/lib/coach/card';
import { cardCopyOf, cardSlotLine, type CardCopy } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import { copyOf } from '@/lib/coach/server-copy';
import { consentRecordsOf } from '@/lib/analysis-consent-store';
import { HEALTH_PURPOSE, healthConsentOf } from '@/lib/health-consent';
import { parseProgram } from '@/lib/program/program';
import { approvedSetId, approvedSets } from '@/lib/report/coach-set-change';
import { planPrescription } from '@/lib/report/volume';
import { readDailyPlan } from '@/lib/report/daily-plan';
import { findFocus } from '@/lib/report/personalize';
import type { Capability } from '@/lib/release-access';

/**
 * 투구 기록 · 달력 말고 나머지 바꾸기 카드의 영수증과 되돌리기(COACH-V2-5000-R2 12번) — 경력 · 장비 · 목표 · 등판 답 · 근력 프로그램 · 오늘 운동 · 이번 주.
 * 도구마다 따로 만들지 않고, 바꾸는 줄을 쓰기 앞뒤로 한 번씩 읽어(같은 트랜잭션 · 잠근 뒤) 앞 모습은 영수증에(서버에만), 뒤 모습의 지문은 판으로 남긴다.
 * 되돌리기는 지금 모습이 그 판 그대로일 때만 앞 모습을 통째로 돌려놓는다 — 그새 화면에서 바꿨으면 덮지 않는다. 그날 일(오늘 운동 · 등판 답 · 이번 주)은
 * 그날에만, 운동을 시작했거나 그 뒤에 체크인이 바뀌었으면 되돌리지 않는다(앞 목록이 지금 몸 상태에 맞는지 모른다).
 */
type Tx = Prisma.TransactionClient;
type Json = Record<string, unknown>;
export type StateDomain = 'level' | 'equipment' | 'goal' | 'throw_plan' | 'program' | 'today' | 'week';
export const STATE_DOMAINS: readonly StateDomain[] = ['level', 'equipment', 'goal', 'throw_plan', 'program', 'today', 'week'];
export const isStateDomain = (d: unknown): d is StateDomain => (STATE_DOMAINS as readonly unknown[]).includes(d);
export const STATE_CAP: Readonly<Record<StateDomain, Capability>> = { level: 'training', equipment: 'training', goal: 'analysis', throw_plan: 'training', program: 'training', today: 'training', week: 'analysis' };
export type Change = { label: string; from: string; to: string };
type Target = { domain: StateDomain; ref: string };

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as unknown;
/** 칸 차례와 상관없는 지문 — jsonb 는 칸 차례를 바꿔 돌려준다 */
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Json)[k])])) : v);
const revision = (s: Json | null) => createHash('sha256').update(JSON.stringify(sorted(plain(s)))).digest('hex').slice(0, 24);

/** 카드 하나가 바꾸는 것 — 없으면 이 파일이 되돌릴 수 있는 카드가 아니다 */
export function targetOf(tool: string, args: Json, today: string): Target | null {
  if (tool === 'training_settings') return { domain: args.kind === 'level' ? 'level' : 'equipment', ref: 'me' };
  if (tool === 'goal') return { domain: 'goal', ref: 'me' };
  if (tool === 'throw_plan') return { domain: 'throw_plan', ref: today };
  if (tool === 'program_day' && typeof args.programId === 'string') return { domain: 'program', ref: args.programId };
  if (tool === 'change_today') return { domain: 'today', ref: today };
  if (tool === 'change_week') return { domain: 'week', ref: shiftDateKey(today, -weekdayOf(today)) };
  return null;
}

async function todayState(tx: Tx, userId: string, day: string, watch: boolean) {
  await tx.$queryRaw`SELECT id FROM "DailyTrainingSetup" WHERE "userId" = ${userId} AND date = ${day}::date FOR UPDATE`;
  const where = { userId_date: { userId, date: dbDate(day) } };
  const r = await tx.dailyTrainingSetup.findUnique({ where, select: { availableEquipment: true, plan: true, generatedAt: true, preferredWorkout: true, preferredParts: true } });
  /* 몸 상태 칸은 읽지 않는다 — 언제 고쳤는지만, 그것도 건강 동의가 있을 때만(동의 없는 바꾸기는 체크인 표를 건드리지 않는다) */
  const c = watch ? await tx.dailyCheckin.findUnique({ where, select: { updatedAt: true } }) : null;
  return { row: r && { ...r, generatedAt: iso(r.generatedAt) }, checkin: iso(c?.updatedAt) };
}
type TodayState = Awaited<ReturnType<typeof todayState>>;
type Log = Omit<UserExerciseLog, 'date'> & { date: string };

/** 잠그고 지금 모습을 읽는다 — 없는 줄도 하나의 모습(null)이다 */
async function read(tx: Tx, userId: string, t: Target, watch = false): Promise<Json> {
  switch (t.domain) {
    case 'level':
    case 'equipment': {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { trainingLevel: true, ownedEquipment: true } });
      return t.domain === 'level' ? { value: u.trainingLevel } : { value: [...u.ownedEquipment] };
    }
    case 'goal': {
      await tx.$queryRaw`SELECT id FROM "CoachGoal" WHERE "userId" = ${userId} FOR UPDATE`;
      const g = await tx.coachGoal.findUnique({ where: { userId } });
      return { row: g && { what: g.what, trigger: g.trigger, checkOn: keyOfDbDate(g.checkOn), watchFrom: keyOfDbDate(g.watchFrom), status: g.status, feel: g.feel, result: g.result, setAt: iso(g.setAt), laterOn: g.laterOn && keyOfDbDate(g.laterOn), answeredAt: iso(g.answeredAt) } };
    }
    case 'throw_plan': {
      await tx.$queryRaw`SELECT id FROM "DailyCheckin" WHERE "userId" = ${userId} AND date = ${t.ref}::date FOR UPDATE`;
      const c = await tx.dailyCheckin.findUnique({ where: { userId_date: { userId, date: dbDate(t.ref) } }, select: { throwPlan: true } });
      return { found: !!c, value: c?.throwPlan ?? null };
    }
    case 'program': {
      await tx.$queryRaw`SELECT id FROM "UserTrainingProgram" WHERE "userId" = ${userId} FOR UPDATE`;
      const rows = await tx.userTrainingProgram.findMany({ where: { userId, OR: [{ id: t.ref }, { status: 'active' }] }, select: { id: true, programKey: true, status: true, nextDay: true, skippedDays: true, endedAt: true, endReason: true } });
      const p = rows.find((r) => r.id === t.ref);
      /* 그새 다른 프로그램을 시작했으면 앞의 것을 되살리지 않는다(진행 중은 하나) */
      return { row: p ? { key: p.programKey, status: p.status, nextDay: p.nextDay, skippedDays: p.skippedDays, endedAt: iso(p.endedAt), endReason: p.endReason } : null, others: rows.filter((r) => r.id !== t.ref).map((r) => r.id).sort() };
    }
    case 'today':
      return todayState(tx, userId, t.ref, watch);
    case 'week': {
      await tx.$queryRaw`SELECT id FROM "CoachWeek" WHERE "userId" = ${userId} AND "weekStart" = ${t.ref}::date FOR UPDATE`;
      const w = await tx.coachWeek.findUnique({ where: { userId_weekStart: { userId, weekStart: dbDate(t.ref) } }, select: { slots: true } });
      return { slots: w?.slots ?? null, today: await todayState(tx, userId, toDateKey(appNow()), watch) };
    }
  }
}

async function writeToday(tx: Tx, userId: string, day: string, s: TodayState) {
  const where = { userId_date: { userId, date: dbDate(day) } };
  if (!s.row) {
    await tx.dailyTrainingSetup.deleteMany({ where: { userId, date: dbDate(day) } });
    return;
  }
  const data = { ...s.row, plan: s.row.plan == null ? Prisma.DbNull : (s.row.plan as Prisma.InputJsonValue), generatedAt: s.row.generatedAt ? new Date(s.row.generatedAt) : null };
  await tx.dailyTrainingSetup.upsert({ where, update: data, create: { userId, date: dbDate(day), ...data } });
}

async function restore(tx: Tx, userId: string, t: Target, s: Json): Promise<void> {
  const at = (v: unknown) => (typeof v === 'string' ? new Date(v) : null);
  const row = s.row as Json | null | undefined;
  switch (t.domain) {
    case 'level':
      await tx.user.update({ where: { id: userId }, data: { trainingLevel: s.value as string | null } });
      return;
    case 'equipment':
      await tx.user.update({ where: { id: userId }, data: { ownedEquipment: s.value as string[] } });
      return;
    case 'goal': {
      if (!row) {
        await tx.coachGoal.deleteMany({ where: { userId } });
        return;
      }
      const data = { ...row, checkOn: dbDate(String(row.checkOn)), watchFrom: dbDate(String(row.watchFrom)), setAt: new Date(String(row.setAt)), laterOn: row.laterOn ? dbDate(String(row.laterOn)) : null, answeredAt: at(row.answeredAt) } as unknown as Omit<Prisma.CoachGoalUncheckedCreateInput, 'userId'>;
      await tx.coachGoal.upsert({ where: { userId }, update: data, create: { ...data, userId } });
      return;
    }
    case 'throw_plan':
      await tx.dailyCheckin.updateMany({ where: { userId, date: dbDate(t.ref) }, data: { throwPlan: s.value as string | null } });
      return;
    case 'program':
      if (row) await tx.userTrainingProgram.updateMany({ where: { id: t.ref, userId }, data: { status: String(row.status), nextDay: Number(row.nextDay), skippedDays: Number(row.skippedDays), endedAt: at(row.endedAt), endReason: row.endReason as string | null } });
      return;
    case 'today':
      await writeToday(tx, userId, t.ref, s as unknown as TodayState);
      for (const l of (s.logs ?? []) as Log[]) {
        const { date, ...rest } = l;
        if (!(await tx.userExerciseLog.count({ where: { userId, exerciseId: l.exerciseId, date: dbDate(date) } }))) await tx.userExerciseLog.create({ data: { ...rest, userId, date: dbDate(date) } as Prisma.UserExerciseLogUncheckedCreateInput });
      }
      return;
    case 'week':
      await tx.coachWeek.update({ where: { userId_weekStart: { userId, weekStart: dbDate(t.ref) } }, data: { slots: s.slots as Prisma.InputJsonValue, generatedAt: new Date() } });
      await writeToday(tx, userId, toDateKey(appNow()), s.today as TodayState);
  }
}

/* ── 보이는 앞뒤 ── */
const MAX_CHANGES = 6;
const EQUIP = (L: CardCopy, n: string) => (L.labels.equipment as Record<string, string>)[n] ?? n;

async function todayChanges(tx: Tx, a: TodayState, b: TodayState, L: CardCopy, locale: CoachLocale): Promise<Change[]> {
  const S = L.state;
  const p = (s: TodayState) => readDailyPlan(s.row?.plan);
  const [x, y] = [p(a), p(b)];
  const ids = (q: typeof x) => q?.picks.map((i) => i.exerciseId) ?? [];
  const [from, to] = [ids(x), ids(y)];
  const moved = [...new Set([...from, ...to])].filter((i) => from.includes(i) !== to.includes(i));
  const names = new Map((await tx.exerciseVideo.findMany({ where: { id: { in: moved.slice(0, MAX_CHANGES) } }, select: { id: true, title: true } })).map((e) => [e.id, e.title]));
  const out: Change[] = [];
  for (const p of y?.picks ?? []) {
    const old = x?.picks.find(i => i.exerciseId === p.exerciseId);
    if (!old || (!old.coachTarget && !p.coachTarget)) continue;
    const keys = ['sets', 'reps', 'kg', 'restSeconds'] as const;
    const units = locale === 'ko' ? ['세트','회','kg','초'] : locale === 'ja' ? ['セット','回','kg','秒'] : [' sets',' reps',' kg',' s'];
    const reset = locale === 'ko' ? '기본값' : locale === 'ja' ? '標準' : 'Default';
    const name = await tx.exerciseVideo.findUnique({where:{id:p.exerciseId},select:{title:true}});
    for (const [i,k] of keys.entries()) {
      const a = old.coachTarget?.[k], b = p.coachTarget?.[k];
      if (a !== b) out.push({label:name?.title ?? S.today,from:a==null?reset:a+units[i],to:b==null?reset:b+units[i]});
    }
  }
  if (x && y && x.timeBudget !== y.timeBudget && x.estimatedMinutes && y.estimatedMinutes)
    out.push({ label: locale === 'ko' ? '예상 시간' : locale === 'ja' ? '予想時間' : 'Estimated time',
      from: L.slot.minutes(x.estimatedMinutes), to: L.slot.minutes(y.estimatedMinutes) });
  // Approval and undo use the same before/after comparison, in opposite directions.
  const target = approvedSetId(y) ?? approvedSetId(x);
  if (x && y && target && from.includes(target) && to.includes(target)) {
    const ex = await tx.exerciseVideo.findUnique({
      where: { id: target },
      select: { id: true, title: true, category: true, intensity: true, movementPattern: true, sets: true, reps: true },
    });
    if (ex && (approvedSets(x, ex) || approvedSets(y, ex))) {
      const prev = planPrescription(ex, x).sets;
      const next = planPrescription(ex, y).sets;
      const sets = (n: number) => locale === 'ko' ? n + '세트' : locale === 'ja' ? n + 'セット' : n + (n === 1 ? ' set' : ' sets');
      if (prev != null && next != null && prev !== next)
        out.push({ label: ex.title, from: sets(prev), to: sets(next) });
    }
  }
  if ((x?.coachVolume ?? null) !== (y?.coachVolume ?? null)) out.push({ label: S.volume, from: S.volumes[x?.coachVolume ?? 'normal'], to: S.volumes[y?.coachVolume ?? 'normal'] });
  const kind = (s: TodayState) => {
    const w = s.row?.preferredWorkout as keyof typeof L.labels.workout | null | undefined;
    const f = (s.row?.preferredParts ?? []).map((q) => findFocus(q)).find(Boolean);
    return [w && L.labels.workout[w]?.name, f && (L.labels.focus as Record<string, string>)[(f as { key: string }).key]].filter(Boolean).join(' · ') || S.auto;
  };
  if (kind(a) !== kind(b)) out.push({ label: S.kind, from: kind(a), to: kind(b) });
  for (const i of moved.slice(0, MAX_CHANGES)) out.push({ label: names.get(i) ?? S.hiddenExercise, from: from.includes(i) ? S.included : S.notIncluded, to: to.includes(i) ? S.included : S.notIncluded });
  if (moved.length > MAX_CHANGES) out.push({ label: S.more, from: S.items(from.length), to: S.items(to.length) });
  if (!out.length && JSON.stringify(sorted(a.row)) !== JSON.stringify(sorted(b.row))) out.push({ label: S.today, from: S.items(from.length), to: from.length === to.length ? S.earlierList(to.length) : S.items(to.length) });
  return out;
}

/** 두 모습의 다른 점 — 그 언어로. 날짜는 '오늘' 대신 날(카드는 나중에도 보인다) */
async function changesOf(tx: Tx, t: Target, a: Json, b: Json, locale: CoachLocale): Promise<Change[]> {
  const L = cardCopyOf(locale);
  const S = L.state;
  switch (t.domain) {
    case 'level': {
      const v = (s: Json) => (s.value ? ((L.labels.level as Record<string, string>)[String(s.value)] ?? String(s.value)) : L.labels.unknownLevel);
      return [{ label: S.level, from: v(a), to: v(b) }];
    }
    case 'equipment': {
      const [x, y] = [a.value as string[], b.value as string[]];
      return [...new Set([...x, ...y])].filter((n) => x.includes(n) !== y.includes(n)).map((n) => ({ label: EQUIP(L, n), from: x.includes(n) ? S.owned : S.notOwned, to: y.includes(n) ? S.owned : S.notOwned }));
    }
    case 'goal': {
      const v = (s: Json) => {
        const g = s.row as Json | null;
        return g && g.status === 'open' ? `${g.what} · ${L.day(String(g.checkOn))}` : S.none;
      };
      return [{ label: S.goal, from: v(a), to: v(b) }];
    }
    case 'throw_plan': {
      const v = (s: Json) => (s.value ? ((L.labels.throwPlan as Record<string, string>)[String(s.value)] ?? String(s.value)) : S.notAnswered);
      return [{ label: S.throwPlan(L.day(t.ref)), from: v(a), to: v(b) }];
    }
    case 'program': {
      const v = (s: Json) => {
        const g = s.row as Json | null;
        return !g ? S.none : g.status === 'active' ? S.session(Number(g.nextDay)) : S.ended;
      };
      const name = parseProgram(String((a.row as Json | null)?.key ?? ''))?.def.name;
      return [{ label: name && (locale === 'ko' || !/[가-힣]/.test(name)) ? name : L.program.fallbackName, from: v(a), to: v(b) }];
    }
    case 'today':
      return todayChanges(tx, a as unknown as TodayState, b as unknown as TodayState, L, locale);
    case 'week': {
      const [x, y] = [a.slots as DaySlot[] | null, b.slots as DaySlot[] | null];
      const days = (x ?? []).flatMap((s) => {
        const o = y?.find((d) => d.date === s.date);
        const [p, q] = [cardSlotLine(s, locale), o ? cardSlotLine(o, locale) : S.none];
        return p === q ? [] : [{ label: L.day(s.date), from: p, to: q }];
      });
      return days.length ? days.slice(0, 7) : [{ label: S.week, from: S.current, to: S.earlier }];
    }
  }
}

const VIEWS: Readonly<Record<StateDomain, string[]>> = { level: ['training'], equipment: ['training'], goal: ['coach'], throw_plan: ['training'], program: ['training'], today: ['training'], week: ['training', 'coach'] };
const lineOf = (c: Change[], say: (x: string) => string) => say(c.slice(0, 3).map((x) => `${x.label}: ${x.from} → ${x.to}`).join(' · '));

type Out = { ok: true; receipt?: Omit<CardReceipt, 'op' | 'at'>; undid?: { messageId: string; cardId: string } } | { error: string; code?: 'stale' | 'consent' };

/** 카드의 쓰기를 앞뒤로 감싼다 — 바뀐 것이 없으면 영수증도 없다(되돌릴 것이 없다) */
export async function withReceipt(tx: Tx, userId: string, tool: string, args: Json, locale: CoachLocale, write: () => Promise<Out>): Promise<Out> {
  const t = targetOf(tool, args, toDateKey(appNow()));
  if (!t) return write();
  const watch = (t.domain === 'today' || t.domain === 'week') && healthConsentOf(await consentRecordsOf(userId, HEALTH_PURPOSE, tx)).valid;
  const before = await read(tx, userId, t, t.domain === 'today' && watch);
  const day = dbDate(t.ref === 'me' || t.domain === 'program' || t.domain === 'week' ? toDateKey(appNow()) : t.ref);
  const logs = t.domain === 'today' ? await tx.userExerciseLog.findMany({ where: { userId, date: day } }) : [];
  const out = await write();
  if ('error' in out || out.receipt) return out;
  let after = await read(tx, userId, t, t.domain === 'today' && watch);
  if (revision(before) === revision(after)) return out;
  /* 이번 주 바꾸기는 오늘 운동까지 다시 짰을 때만 몸 상태의 때를 본다 */
  const todayMoved = t.domain === 'week' && revision(before.today as Json) !== revision(after.today as Json);
  if (todayMoved && watch) after = await read(tx, userId, t, true);
  before.watch = watch && (t.domain === 'today' || todayMoved);
  if (logs.length) {
    const left = new Set((await tx.userExerciseLog.findMany({ where: { userId, date: day }, select: { exerciseId: true } })).map((l) => l.exerciseId));
    /* 목록에서 빼며 같이 지운 완료 표시 — 되돌리면 함께 돌아온다 */
    before.logs = logs.filter((l) => !left.has(l.exerciseId)).map(({ date, ...l }) => ({ ...l, date: keyOfDbDate(date) }));
  }
  const L = cardCopyOf(locale);
  return { ...out, receipt: { domain: t.domain, ref: t.ref, revision: revision(after), before: plain(before) as Json, line: lineOf(await changesOf(tx, t, before, after, locale), L.state.changedLine), views: VIEWS[t.domain] } };
}

/** 지금 되돌려도 되나 — 판이 다르면 stale, 운동을 시작했으면 그 까닭 */
async function checkNow(tx: Tx, userId: string, t: Target, rev: string, watch: boolean, locale: CoachLocale): Promise<{ now: Json } | { error: string; code?: 'stale' | 'consent' }> {
  const today = toDateKey(appNow());
  const stale = { error: copyOf('stateChanged', locale), code: 'stale' as const };
  const dated = t.domain === 'today' || t.domain === 'throw_plan' ? t.ref === today : t.domain === 'week' ? t.ref === shiftDateKey(today, -weekdayOf(today)) : true;
  if (!dated) return { error: copyOf('pastCard', locale), code: 'stale' };
  /* 그 뒤에 몸 상태가 바뀌었는지 볼 수 없으면 되돌리지 않는다 */
  if (watch && !healthConsentOf(await consentRecordsOf(userId, HEALTH_PURPOSE, tx)).valid) return { error: copyOf('healthConsentNeeded', locale), code: 'consent' };
  const now = await read(tx, userId, t, watch);
  if (revision(now) !== rev) return stale;
  if (t.domain === 'today' || t.domain === 'week') {
    if ((await coachWeekBase(userId, tx)).locked(today)) return { error: copyOf('workoutStarted', locale) };
  } else if (t.domain === 'program' && (await tx.trainingSession.count({ where: { userId, status: 'ACTIVE' } }))) return { error: copyOf('workoutStarted', locale) };
  return { now };
}

/** 되돌리기 카드에 보일 앞뒤 — 되돌릴 수 없으면 null(모델에 까닭을 말하게) */
export async function undoStatePreview(db: { $transaction: (fn: (tx: Tx) => Promise<unknown>) => Promise<unknown> }, userId: string, r: Pick<CardReceipt, 'domain' | 'ref' | 'revision' | 'before'>, locale: CoachLocale): Promise<{ title: string; changes: Change[] } | null> {
  if (!isStateDomain(r.domain) || !r.before) return null;
  const t: Target = { domain: r.domain, ref: r.ref };
  return (await db.$transaction(async (tx) => {
    const c = await checkNow(tx, userId, t, r.revision, (r.before as Json).watch === true, locale);
    if ('error' in c) return null;
    const changes = await changesOf(tx, t, c.now, r.before as Json, locale);
    return changes.length ? { title: cardCopyOf(locale).record.undoTitle(cardCopyOf(locale).state.names[t.domain]), changes } : null;
  })) as { title: string; changes: Change[] } | null;
}

export function prepareStateUndo(userId: string, a: { domain: StateDomain; ref: string; revision: string; before: Json; messageId?: unknown; cardId?: unknown }, locale: CoachLocale): { write: (tx: Tx) => Promise<Out>; after: () => Promise<void> } {
  const t: Target = { domain: a.domain, ref: a.ref };
  return {
    write: async (tx) => {
      const c = await checkNow(tx, userId, t, a.revision, a.before.watch === true, locale);
      if ('error' in c) return c;
      await restore(tx, userId, t, a.before);
      const left = await read(tx, userId, t, a.before.watch === true);
      return {
        ok: true,
        receipt: { domain: t.domain, ref: t.ref, revision: revision(left), before: null, line: lineOf(await changesOf(tx, t, c.now, left, locale), cardCopyOf(locale).state.undoneLine), views: VIEWS[t.domain] },
        ...(typeof a.messageId === 'string' && typeof a.cardId === 'string' ? { undid: { messageId: a.messageId, cardId: a.cardId } } : {}),
      };
    },
    after: async () => {
      for (const p of ['/today', '/training', '/coach', '/videos']) revalidatePath(p);
    },
  };
}
