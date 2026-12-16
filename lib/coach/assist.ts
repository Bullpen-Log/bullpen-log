import 'server-only';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { shiftDateKey, toDateKey } from '@/lib/pitch-stats';
import { dbDate } from '@/lib/nutrition/days';
import { activeProgram } from '@/lib/program/load';
import { parseProgram } from '@/lib/program/program';
import { decideAccess } from '@/lib/release-access';
import { isFeatureLocked, releaseStage } from '@/lib/release-gate';
import { ASSIST_TOOLS, REPEAT_MAX, assistCapOf, assistCard, nextEquipment, parseToolInput, type AssistData, type Proposed } from '@/lib/coach/tool-defs';
import { cardCopyOf } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import type { CardReceipt } from '@/lib/coach/card';
import { eventRevision, eventsFrom, eventsOn, prepareCalendarCard, prepareSeriesCard, type EventRow } from '@/lib/coach/calendar-ops';
import { prepareThrowPlan } from '@/lib/day-card-ops';
import { afterTrainingSettings, ownedEquipmentOp, prepareTrainingLevel } from '@/lib/training/settings-ops';
import { PROGRAM_CHANGED, prepareSkipProgramDay, prepareStopProgram } from '@/lib/program/day-ops';
import { copyOf } from '@/lib/coach/server-copy';
import { runTxOp, type TxOp } from '@/lib/tx-op';
import type { TodayPlanUser } from '@/lib/training/today-plan';

/**
 * 비서 쓰기(개인 비서 4단계, 2026-11-20 김민: "모든 부분에서 액세스와 컨트롤") — 달력 · 등판 답 · 트레이닝 설정 · 암케어 · 근력 프로그램.
 * 즐겨찾기 · 덕아웃 글 초안은 2026-11-21 뺐다(김민: AI 코치 검토 — 기량 발전과 상관없고, 화면에서 한 번 누르는 게 더 빠르다).
 * 코치는 카드만 만든다: 확인(DB 를 보고) → 카드 → 사용자가 누르면 실행(그때 다시 확인).
 * 실행은 앱 화면이 부르는 서버 동작과 같은 규칙 · 같은 거름 · 같은 쓰기(2026-12-11 COACH-AUDIT-FIX 11 — 동작마다 준비(읽기 · 검사)와 write(tx) ·
 * after 로 나눈 것: lib/calendar-event-op.ts · day-card-ops.ts · training/settings-ops.ts · armcare/routine-op.ts · program/day-ops.ts).
 * 코치 카드는 prepareAssist 의 write 를 사용자 잠금 · 동의 울타리 트랜잭션 안에서 부른다(lib/coach/card-ops.ts). 지우기 · 그만두기는 앱이 한 번 더 묻는다.
 * 결제 · 계정 · 관리 · 남의 기록 · 숨은 기능 · 진단은 도구가 없다.
 * 카드 글 · 이 파일이 돌려주는 오류는 그 마디(또는 앱)의 언어로(lib/coach/card-copy.ts, 2026-12-11 docs/work-orders/coach-final-dec11.md 2 · 4절).
 * 실행이 부르는 서버 동작(달력 · 체크인 · 설정 · 암케어 · 프로그램)이 돌려주는 오류 글은 그 동작의 글 그대로다(그 파일 담당).
 */

type Who = { id: string; role: string | null | undefined; pilot?: boolean };
/** 카드 실행 — 로그인한 사람의 줄 그대로(암케어가 몸 상태 · 나이를 읽는다) */
type AssistUser = TodayPlanUser;
/** code stale — 카드를 만든 뒤 묶은 것이 바뀌었다(앱은 다시 누르게 하지 않고 '지금 적용할 수 없음'으로) */
/** receipt — 되돌릴 수 있는 카드(달력)의 앞 값 · 판(card-ops.ts CardResult 와 같은 칸) */
type Result = { ok: true; receipt?: Omit<CardReceipt, 'op' | 'at'> } | { error: string; code?: 'stale' };

export { ASSIST_TOOLS };

const allowed = (who: Who, tool: string, args: Record<string, unknown>) => decideAccess(who, assistCapOf(tool, args), { stage: releaseStage() }).allowed;

const checkedInOn = async (userId: string, day: string) => !!(await prisma.dailyCheckin.findFirst({ where: { userId, date: dbDate(day) }, select: { id: true } }));

/** 도구마다 카드 확인에 필요한 것만 DB 에서 읽는다(카드 글 · 확인은 lib/coach/tool-defs.ts assistCard) */
async function assistData(userId: string, today: string, tool: string, input: Record<string, unknown>): Promise<AssistData> {
  switch (tool) {
    case 'calendar': {
      const seen = (r: EventRow) => ({ id: r.id, date: r.date, title: r.title, time: r.time, revision: eventRevision(r) });
      const on = async (d: string) => (await eventsOn(prisma, userId, d)).map(seen);
      const date = String(input.date);
      const rows = input.kind === 'add' ? [] : await on(date);
      /* 들어갈 날의 다른 일정 — 카드에만 보인다(이름은 모델에 보내지 않는다) */
      const to = typeof input.newDate === 'string' ? input.newDate : date;
      const repeat = typeof input.repeat === 'number' && input.kind === 'add' ? Math.min(Math.max(input.repeat, 1), REPEAT_MAX) : 1;
      if (repeat > 1) return { rows, others: (await eventsFrom(prisma, userId, date)).filter((r) => Array.from({ length: repeat }, (_, i) => shiftDateKey(date, i * 7)).includes(r.date)).map(seen) };
      const series = input.kind === 'add' ? [] : (await eventsFrom(prisma, userId, today)).map(seen);
      const others = input.kind === 'delete' ? [] : input.kind === 'change' && to === date ? rows : await on(to);
      return { rows, others, series };
    }
    case 'throw_plan':
    case 'armcare_today':
      return { checkedIn: await checkedInOn(userId, today) };
    case 'training_settings': {
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { trainingLevel: true, ownedEquipment: true } });
      return { level: u?.trainingLevel ?? null, owned: u?.ownedEquipment ?? [] };
    }
    case 'program_day': {
      const row = await activeProgram(userId);
      /* 프로그램 이름은 프로그램 자료 그대로 — 모르면 카드가 그 언어의 '근력 프로그램'으로 */
      return { program: row ? { id: row.id, name: parseProgram(row.programKey)?.def.name ?? null, nextDay: row.nextDay } : null };
    }
  }
  return {};
}

/** 카드 확인 — 쓸 수 없는 기능이면 까닭을 돌려준다(코치가 그 까닭으로 답한다). locale 은 카드 글의 언어(없으면 한국어) */
export async function proposeAssist(who: Who, today: string, tool: string, raw: unknown, locale?: CoachLocale): Promise<Proposed> {
  if (!ASSIST_TOOLS.has(tool)) return { refuse: '모르는 도구예요.' };
  const input = parseToolInput(tool, raw);
  if (!input) return { refuse: '입력 모양이 틀렸어요.' };
  if (!allowed(who, tool, input)) return { refuse: '이 사람은 지금 그 기능을 쓸 수 없어요.' };
  return assistCard(tool, input, today, await assistData(who.id, today, tool, input), locale);
}

/**
 * 카드 실행 준비 — 사용자가 누를 때(그날에만 맞는 카드는 applyCoachCard 가 먼저 가린다). 읽기 · 검사만 하고 쓰기는 돌려준 write(tx) 가,
 * 화면 다시 그리기는 after 가 한다. locale 은 이 파일이 돌려주는 오류 글의 언어(없으면 한국어) — 서버 동작 쪽 검사 글은 그 동작의 글 그대로.
 */
export async function prepareAssist(who: AssistUser, tool: string, args: Record<string, unknown>, locale?: CoachLocale): Promise<TxOp<Result> | { error: string }> {
  const E = cardCopyOf(locale).errors;
  if (!ASSIST_TOOLS.has(tool)) return { error: E.cannotRun };
  if (!allowed(who, tool, args)) return { error: E.unavailable };
  const today = toDateKey(appNow());
  try {
    const op = await prepareRun(who, tool, args, today, locale);
    if (!('write' in op)) return staleOf(norm(op), locale) as { error: string; code?: 'stale' };
    return { write: async (tx) => staleOf(norm(await op.write(tx)), locale), after: op.after };
  } catch (e) {
    if (isFeatureLocked(e)) return { error: E.unavailable };
    throw e;
  }
}

/** 옛 길(코치 대화 applyCoachCard 의 예전 실행) — 같은 준비를 트랜잭션 하나로. 카드 실행은 prepareAssist 를 제 울타리에서 부른다 */
export async function applyAssist(who: AssistUser, tool: string, args: Record<string, unknown>, locale?: CoachLocale): Promise<Result> {
  const op = await prepareAssist(who, tool, args, locale);
  if ('error' in op) return op;
  return runTxOp(op);
}

/** 묶은 프로그램이 바뀌었다는 글 → 그 사람 언어의 '그새 바뀜' + stale(R2 C14) */
function staleOf(r: Result, locale?: CoachLocale): Result {
  return 'error' in r && r.error === PROGRAM_CHANGED ? { error: copyOf('programChanged', locale), code: 'stale' } : r;
}

/** 서버 동작들의 결과 모양(ok · error · favorite …)을 하나로 */
function norm(r: unknown): Result {
  const o = (r && typeof r === 'object' ? r : {}) as { error?: unknown; code?: unknown; receipt?: Omit<CardReceipt, 'op' | 'at'> };
  if (typeof o.error === 'string' && o.error) return { error: o.error, ...(o.code === 'stale' ? { code: 'stale' as const } : {}) };
  return { ok: true, ...(o.receipt ? { receipt: o.receipt } : {}) };
}

type Prepared = TxOp<unknown> | { ok?: false; error: string };

async function prepareRun(who: AssistUser, tool: string, a: Record<string, unknown>, today: string, locale?: CoachLocale): Promise<Prepared> {
  const userId = who.id;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const E = cardCopyOf(locale).errors;
  switch (tool) {
    case 'calendar':
      return String(a.kind).endsWith('_series') ? prepareSeriesCard(userId, a, today, locale ?? 'ko') : prepareCalendarCard(userId, a, today, locale ?? 'ko');
    case 'throw_plan':
      return prepareThrowPlan(userId, { date: today, plan: str(a.answer) });
    case 'training_settings': {
      if (a.kind === 'level') return prepareTrainingLevel(userId, a.value);
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { ownedEquipment: true } });
      if (!u?.ownedEquipment.length) return { error: E.pickEquipment };
      /* 가진 장비는 커밋 때 tx 로 다시 읽어 더하고 뺀다 — 그새 설정 화면에서 고친 것을 덮지 않게 */
      return {
        write: async (tx) => {
          const now = await tx.user.findUnique({ where: { id: userId }, select: { ownedEquipment: true } });
          if (!now?.ownedEquipment.length) return { error: E.pickEquipment };
          return ownedEquipmentOp(userId, nextEquipment(now.ownedEquipment, a.kind as 'add_equipment', str(a.value))).write(tx);
        },
        after: afterTrainingSettings,
      };
    }
    case 'armcare_today':
      // 옛 쓰기 카드는 단계·장비를 확인할 수 없다.
      return { error: E.cannotRun };
    case 'program_day': {
      /* 그 인스턴스 · 일차에 묶인 카드만(R2 C14) — 묶음이 없는 옛 카드는 끝내거나 넘기지 않는다(같은 키 · 같은 일차의 새 프로그램을 건드릴 수 있어서) */
      if (typeof a.programId !== 'string' || typeof a.day !== 'number') return { error: PROGRAM_CHANGED };
      const bind = { id: a.programId, day: a.day };
      return a.kind === 'stop' ? prepareStopProgram(userId, bind) : prepareSkipProgramDay(userId, a.day, bind);
    }
  }
  return { error: E.cannotRun };
}
