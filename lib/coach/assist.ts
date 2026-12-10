import 'server-only';
import { prisma } from '@/lib/prisma';
import { appNow } from '@/lib/clock';
import { toDateKey } from '@/lib/pitch-stats';
import { dbDate, keyOfDbDate } from '@/lib/nutrition/days';
import { activeProgram } from '@/lib/program/load';
import { parseProgram } from '@/lib/program/program';
import { decideAccess } from '@/lib/release-access';
import { isFeatureLocked, releaseStage } from '@/lib/release-gate';
import { ASSIST_TOOLS, assistCapOf, assistCard, nextEquipment, parseToolInput, type AssistData, type Proposed } from '@/lib/coach/tool-defs';
import { cardCopyOf } from '@/lib/coach/card-copy';
import type { CoachLocale } from '@/lib/coach/locale';
import { deleteCalendarEvent, saveCalendarEvent } from '@/app/actions/calendar-event';
import { setThrowPlan } from '@/app/actions/day-cards';
import { saveAppOwnedEquipment, saveAppTrainingLevel } from '@/app/actions/training-setup';
import { makeArmcareRoutine } from '@/app/actions/armcare';
import { skipProgramDay, stopProgram } from '@/app/actions/program';

/**
 * 비서 쓰기(개인 비서 4단계, 2026-11-20 김민: "모든 부분에서 액세스와 컨트롤") — 달력 · 등판 답 · 트레이닝 설정 · 암케어 · 근력 프로그램.
 * 즐겨찾기 · 덕아웃 글 초안은 2026-11-21 뺐다(김민: AI 코치 검토 — 기량 발전과 상관없고, 화면에서 한 번 누르는 게 더 빠르다).
 * 코치는 카드만 만든다: 확인(DB 를 보고) → 카드 → 사용자가 누르면 실행(그때 다시 확인).
 * 실행은 앱 화면이 부르는 서버 동작 그대로(같은 규칙 · 같은 거름). 지우기 · 그만두기는 앱이 한 번 더 묻는다.
 * 결제 · 계정 · 관리 · 남의 기록 · 숨은 기능 · 진단은 도구가 없다.
 * 카드 글 · 이 파일이 돌려주는 오류는 그 마디(또는 앱)의 언어로(lib/coach/card-copy.ts, 2026-12-11 docs/work-orders/coach-final-dec11.md 2 · 4절).
 * 실행이 부르는 서버 동작(달력 · 체크인 · 설정 · 암케어 · 프로그램)이 돌려주는 오류 글은 그 동작의 글 그대로다(그 파일 담당).
 */

type Who = { id: string; role: string | null | undefined; pilot?: boolean };
type Result = { ok: true } | { error: string };

export { ASSIST_TOOLS };

const allowed = (who: Who, tool: string, args: Record<string, unknown>) => decideAccess(who, assistCapOf(tool, args), { stage: releaseStage() }).allowed;

const checkedInOn = async (userId: string, day: string) => !!(await prisma.dailyCheckin.findFirst({ where: { userId, date: dbDate(day) }, select: { id: true } }));

/** 도구마다 카드 확인에 필요한 것만 DB 에서 읽는다(카드 글 · 확인은 lib/coach/tool-defs.ts assistCard) */
async function assistData(userId: string, today: string, tool: string, input: Record<string, unknown>): Promise<AssistData> {
  switch (tool) {
    case 'calendar':
      return {
        rows:
          input.kind === 'add'
            ? []
            : (await prisma.calendarEvent.findMany({ where: { userId, date: dbDate(String(input.date)) }, select: { id: true, date: true, title: true, time: true } })).map((r) => ({
                ...r,
                date: keyOfDbDate(r.date),
              })),
      };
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
      return { program: row ? { name: parseProgram(row.programKey)?.def.name ?? null, nextDay: row.nextDay } : null };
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

/** 카드 실행 — 사용자가 누를 때(그날에만 맞는 카드는 applyCoachCard 가 먼저 가린다). locale 은 이 파일이 돌려주는 오류 글의 언어(없으면 한국어) */
export async function applyAssist(who: Who, tool: string, args: Record<string, unknown>, locale?: CoachLocale): Promise<Result> {
  const E = cardCopyOf(locale).errors;
  if (!ASSIST_TOOLS.has(tool)) return { error: E.cannotRun };
  if (!allowed(who, tool, args)) return { error: E.unavailable };
  const today = toDateKey(appNow());
  try {
    return norm(await run(who.id, tool, args, today, locale));
  } catch (e) {
    if (isFeatureLocked(e)) return { error: E.unavailable };
    throw e;
  }
}

/** 서버 동작들의 결과 모양(ok · error · favorite …)을 하나로 */
function norm(r: unknown): Result {
  const e = r && typeof r === 'object' ? (r as { error?: unknown }).error : null;
  return typeof e === 'string' && e ? { error: e } : { ok: true };
}

async function run(userId: string, tool: string, a: Record<string, unknown>, today: string, locale?: CoachLocale): Promise<unknown> {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const E = cardCopyOf(locale).errors;
  switch (tool) {
    case 'calendar': {
      if (a.kind === 'delete') return deleteCalendarEvent(str(a.id));
      if (str(a.date) < today) return { error: E.pastDay };
      const input = { date: str(a.date), title: str(a.title), time: typeof a.time === 'string' ? a.time : null };
      if (a.kind === 'add') return saveCalendarEvent(null, input);
      /* 바꾸기는 메모 · 알림을 그대로 둔다(저장은 칸 전체를 쓴다) */
      const row = await prisma.calendarEvent.findFirst({ where: { id: str(a.id), userId }, select: { memo: true, remindMin: true } });
      if (!row) return { error: E.eventMissing };
      return saveCalendarEvent(str(a.id), { ...input, memo: row.memo, remindMin: row.remindMin });
    }
    case 'throw_plan':
      return setThrowPlan({ date: today, plan: str(a.answer) });
    case 'training_settings': {
      if (a.kind === 'level') return saveAppTrainingLevel(a.value);
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { ownedEquipment: true } });
      if (!u?.ownedEquipment.length) return { error: E.pickEquipment };
      return saveAppOwnedEquipment(nextEquipment(u.ownedEquipment, a.kind as 'add_equipment', str(a.value)));
    }
    case 'armcare_today':
      return makeArmcareRoutine();
    case 'program_day':
      return a.kind === 'stop' ? stopProgram() : skipProgramDay({ day: typeof a.day === 'number' ? a.day : -1 });
  }
  return { error: E.cannotRun };
}
