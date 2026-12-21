import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { dbDate } from '@/lib/nutrition/days';
import { decideAccess } from '@/lib/release-access';
import { releaseStage } from '@/lib/release-gate';
import { checkPitchPatch, loadPitchRows, measuredOf, type PitchBefore, type PitchPatch } from '@/lib/pitch-log-op';
import { CHOICES_MAX, PROPOSAL_MS, readCards, type CardReceipt, type CoachCard, type Evidence, type ShownChoice, type TurnRef } from '@/lib/coach/card';
import { cardCopyOf } from '@/lib/coach/card-copy';
import { undoEventPreview } from '@/lib/coach/calendar-ops';
import { STATE_CAP, isStateDomain, undoStatePreview } from '@/lib/coach/state-ops';
import { proposeMemory, readMemory } from '@/lib/coach/memory-tools';
import { memoryReady } from '@/lib/coach/memory-db';
import { workoutNow, workoutNowText } from '@/lib/coach/workout-now';
import { teamEventsOf } from '@/lib/coach/team-events';
import { compare3dText, sameSetupSaid } from '@/lib/coach/report-compare';
import { compareLatestReports } from '@/lib/coach/report-compare-load';
import { EVENT_KINDS } from '@/lib/org/rules';
import { isRestSession } from '@/lib/session-type';
import { compareTotals, periodRange, priorOf, totalsFacts, totalsOf, type Period } from '@/lib/coach/facts';
import type { TotalsClaim } from '@/lib/coach/fact-guard';
import { backIntentOf, openIntentOf, undoMatches } from '@/lib/coach/intent';
import type { Speech } from '@/lib/coach/style';
import type { CoachLocale } from '@/lib/coach/locale';
import { lookbackFloor, recentReports } from '@/lib/coach/lookback';
import { compareFacts, comparePitch, describePitch, pitches, resolvePitch, revisionOf, savedAtText, shortDay, typeName, type PitchCompare, type PitchPick, type PitchRow, type Resolved } from '@/lib/coach/pitch-ref';
import { abilitiesText } from '@/lib/coach/capabilities';
import { originText } from '@/lib/coach/rule-origins';
import { editRequestOf, saidEdit, targetFits } from '@/lib/coach/said-values';
import { VIEW_IDS, VIEWS, viewCapability, viewHref, viewLabel, type ViewId, type ViewParams } from '@/lib/coach/views';
import { visibleExercises, visibleGuides } from '@/lib/library-cache';
import { loadReportSummaries } from '@/lib/pitch-lab';

/**
 * 기록 가리키기 · 견주기 · 화면 열기 · 고치기 · 되돌리기 도구(COACH-V2-1216 1 · 3 · 4단계) — lib/coach/tools.ts 가 부른다.
 * 모델은 날 · 종류 · 차례만 말하고, 기록 번호는 서버가 그 사람 것에서 찾아 카드에만 넣는다(모델에 돌려주는 글에는 없다).
 * 한 답이 다룬 기록(focus)과 근거(evidence)는 turn 에 모여 그 마디와 같이 저장된다 — 다른 대화로 넘어가지 않는다.
 */
export type TurnRefs = {
  focus: TurnRef | null;
  evidence: Evidence[];
  compare: PitchCompare | null;
  totals?: TotalsClaim | null;
  /** 이 답이 연 기록 하나 · 고치기 카드에 있는 공 수 — 답의 숫자를 이것과 맞춘다 */
  opened?: PitchRow | null;
  edits?: number[] | null;
  undoBlocked?: 'pending' | 'target';
  /** 앞 답이 보여 준 목록(읽기만) — 이번 말의 차례는 여기서만 센다. 모델이 방금 받은 목록에서 대신 고르지 못한다 */
  shown?: readonly ShownChoice[];
  /** 이번 답이 보여 줄 목록 — 마디와 같이 저장된다 */
  choices?: ShownChoice[];
};
export type LastChange = { pending?: boolean; messageId: string; card: CoachCard & { receipt: CardReceipt } };
export type RecordSession = {
  liveEdit?: boolean;
  user: { id: string; role: string | null | undefined; pilot?: boolean; /** 3D 비교만 — 성장기 · 키(리포트 화면과 같은 값) */ birthDate?: Date | null; heightCm?: number | null };
  today: string;
  said: string;
  /** 바로 앞 코치 말 — '32구로 고칠까요?'에 '응'이라고 했을 때만 본다 */
  asked?: string | null;
  locale: CoachLocale;
  /** 앱이 알린 기능 — 없으면 그 카드를 만들지 않는다(옛 앱에 '열었다'가 되지 않게) */
  caps: ReadonlySet<string>;
  turn: TurnRefs;
  /** 이 대화에서 마지막으로 적용한 바꾸기(되돌릴 수 있는 것) */
  lastChange: () => Promise<LastChange | null>;
};
type Out = { text: string; error?: boolean };
type Made = { card: Omit<CoachCard, 'id'> } | { cards: Omit<CoachCard, 'id'>[]; text: string } | { refuse: string };

const expires = () => new Date(Date.now() + PROPOSAL_MS).toISOString();
const OLD_APP = '지금 사용자의 앱 판에서는 이 일을 할 수 없다. 열었다 · 고쳤다고 하지 말고, 앱을 업데이트하면 된다고 짧게 말한다.';
const teamKind = (k: string) => EVENT_KINDS.find((e) => e.key === k)?.label ?? '기타';
const can = (s: RecordSession, view: ViewId) => decideAccess(s.user, viewCapability(view), { stage: releaseStage() }).allowed;
const canRecords = (s: RecordSession) => decideAccess(s.user, 'records', { stage: releaseStage() }).allowed;

/** 코치가 볼 수 있는 투구 기록 — 최근 1년(동의 글과 같은 선) */
const rowsOf = (s: RecordSession) => loadPitchRows(prisma, s.user.id, { date: { gte: dbDate(lookbackFloor(s.today)), lte: dbDate(s.today) } });

const WHY_NONE: Record<Extract<Resolved, { kind: 'none' }>['why'], string> = {
  empty: '그 날 · 그 종류의 투구 기록이 없다(최근 1년 안). 옆 날 기록으로 바꿔 말하지 않는다. 기록이 없다는 것은 안 던졌다는 뜻이 아니다.',
  gone: '이 대화에서 다룬 그 기록은 지금 없다(지워졌다). 다른 기록으로 바꿔 말하지 않고, 어느 기록인지 묻는다.',
  'no-focus': '이 대화에서 아직 다룬 기록이 없다. 어느 날 기록인지 한 번만 묻는다.',
  changed: '보여 준 목록의 그 차례 기록이 그사이 지워졌거나 바뀌었거나 목록에 없는 차례다. 남은 것 가운데 하나로 바꿔 고르지 않는다. 목록을 다시 보이게 날짜 · 종류로 다시 찾고 어느 것인지 묻는다.',
  conflict: '이번 말의 날 · 종류가 앞에서 다룬 기록과 다르다. 앞 기록으로 밀고 가지 않는다. 어느 날 어떤 기록인지 한 번만 묻는다.',
  'no-list': '바로 앞 답에서 보여 준 목록이 없어 몇 번째인지 알 수 없다. 어느 기록인지 한 번만 묻는다.',
  'no-date': '날짜를 알 수 없다. 어느 날 기록인지 한 번만 묻는다.',
};
/** 여럿일 때 모델에 주는 고르기 목록 */
const manyText = (s: RecordSession, all: PitchRow[]) => {
  const rows = all.slice(0, CHOICES_MAX);
  s.turn.choices = rows.map((r) => ({ id: r.id, revision: revisionOf(r) }));
  return [`기록이 ${rows.length}개다. 어느 것인지 한 번만 묻는다(아래 차례대로, 사용자가 고르면 pick 에 그 차례를 넣는다):`, ...rows.map((r, i) => `${i + 1}) ${describePitch(r)} · 남긴 시각 ${savedAtText(r)}`)].join('\n');
};
/**
 * 이번 말이 가리킨 기록 — 차례는 앞 답이 보여 준 목록에서만. 모델이 고른 기록이 말한 날 · 종류와 다르면 그 기록으로 가지 않는다
 * ('그 전 거'는 말한 날과 다른 것이 맞아 날은 보지 않는다)
 */
const found = (s: RecordSession, rows: PitchRow[], input: Record<string, unknown>): Resolved => {
  const r = resolvePitch(rows, pickOf(input), s.turn.focus, s.turn.shown ?? null);
  return r.kind === 'one' && !targetFits(s.said, r.row, s.today, { strict: false, day: input.which !== 'previous' }) ? { kind: 'none', why: 'conflict' } : r;
};
const pickOf = (input: Record<string, unknown>): PitchPick => ({ which: input.which as PitchPick['which'], date: input.date as string | null, type: input.type as string | null, pick: input.pick as number | null });
const refOf = (r: PitchRow): TurnRef => ({ kind: 'pitch', id: r.id });
/** 근거 하나 더하기 — 같은 기록은 한 번, 네 개까지 */
function cite(s: RecordSession, r: PitchRow) {
  if (s.turn.evidence.length >= 4 || s.turn.evidence.some((e) => e.ref.id === r.id)) return;
  s.turn.evidence.push({ id: `e${s.turn.evidence.length}`, ref: refOf(r), label: describePitch(r, s.locale) });
}

export const RECORD_READERS: Record<string, (s: RecordSession, input: Record<string, unknown>) => Promise<Out>> = {
  async compare_pitches(s, input) {
    if (!canRecords(s)) return { text: '이 사람은 지금 투구 기록을 쓸 수 없어요.', error: true };
    const rows = await rowsOf(s);
    const now = found(s, rows, input);
    if (now.kind === 'none') return { text: WHY_NONE[now.why], error: true };
    if (now.kind === 'many') return { text: manyText(s, now.rows) };
    const against = typeof input.againstDate === 'string' ? input.againstDate : null;
    const before = against ? resolvePitch(rows, { which: 'date', date: against, type: now.row.type }, null) : resolvePitch(rows, { which: 'previous' }, now.row);
    s.turn.focus = refOf(now.row);
    cite(s, now.row);
    if (before.kind === 'none') return { text: `${describePitch(now.row)}. 견줄 ${against ? '그날' : '앞의'} ${now.row.type} 기록이 최근 1년 안에 없다. 늘었다 · 줄었다고 말하지 않는다.` };
    if (before.kind === 'many') return { text: `견줄 기록이 여럿이다. ${manyText(s, before.rows)}` };
    cite(s, before.row);
    const c = comparePitch(now.row, before.row);
    s.turn.compare = c;
    return { text: ['투구 기록 둘을 앱이 견주었다:', ...compareFacts(c)].join('\n') };
  },
  async pitch_totals(s, input) {
    if (!canRecords(s)) return { text: '이 사람은 지금 투구 기록을 쓸 수 없어요.', error: true };
    const asked = periodRange(input.period as Period, s.today, input.from as string | null, input.to as string | null);
    if (!asked) return { text: '기간이 올바르지 않다. 시작 날이 먼저고 오늘까지만 된다.', error: true };
    const floor = lookbackFloor(s.today);
    const type = (input.type as string | null) ?? null;
    const prior = priorOf(input.period as Period, asked);
    if (asked.to < floor) return { text: ['투구 합계(앱이 센 값):', ...totalsFacts(totalsOf([], asked, floor, type))].join('\n') };
    const from = input.compare ? (prior.from < floor ? floor : prior.from) : asked.from < floor ? floor : asked.from;
    const rows = await loadPitchRows(prisma, s.user.id, { date: { gte: dbDate(from), lte: dbDate(asked.to) } });
    const now = totalsOf(rows, asked, floor, type);
    const lines = ['투구 합계(앱이 센 값):', ...totalsFacts(now)];
    const used = rows.filter((r) => !isRestSession(r.type) && (!type || r.type === type)).sort((a, b) => a.date.localeCompare(b.date));
    /* 날별 내역 — 많지 않을 때만. 답에 나온 날별 수는 이 줄과 맞춰 본다(fact-guard.ts) */
    const each = used.filter((r) => r.date >= now.read.from);
    if (each.length > 1 && each.length <= 14) lines.push(`- 기록마다: ${each.map((r) => `${r.date} ${r.type} ${r.count}구`).join(', ')}`);
    s.turn.totals = { now, before: null, compare: null, rows: used };
    if (input.compare) {
      const before = totalsOf(rows, prior, floor, type);
      const c = compareTotals(now, before);
      s.turn.totals = { now, before, compare: c, rows: used };
      lines.push(
        `- 앞 기간 ${prior.from} ~ ${prior.to}: ${before.sessions ? `${before.pitches}구` : '기록 없음'}`,
        c.comparable
          ? `- 차이(앱이 센 값): ${c.diff > 0 ? '+' : ''}${c.diff}구${c.pct == null ? '' : ` · ${c.pct > 0 ? '+' : ''}${c.pct}%`}`
          : `- ${c.why === 'cut' ? '앞 기간을 다 읽지 못했다' : c.why === 'no-now' ? '이번 기간에 기록이 없다(0구가 아니라 기록이 없는 것이다)' : '앞 기간에 기록이 없다'}. 늘었다 · 줄었다고 말하지 않는다.`
      );
    }
    return { text: lines.join('\n') };
  },
  async read_today_workout(s) {
    if (!decideAccess(s.user, 'training', { stage: releaseStage() }).allowed) return { text: '이 사람은 지금 트레이닝을 쓸 수 없어요.', error: true };
    return { text: workoutNowText(await workoutNow(prisma, s.user.id, s.today), s.liveEdit) };
  },
  async compare_3d(s, input) {
    if (!decideAccess(s.user, 'pitch3d', { stage: releaseStage() }).allowed) return { text: '이 사람은 지금 3D 동작 분석을 쓸 수 없어요.', error: true };
    const r = await compareLatestReports(s.user);
    /* 동의 범위(최근 1년) — 둘 다 그 안에서 찍은 것을 아는 때만 */
    const recent = (d: string | null) => !!d && d >= lookbackFloor(s.today) && d <= s.today;
    if (!r.latest || !recent(r.latest.capturedOn)) return { text: '최근 1년 안에 찍은 3D 동작 분석이 없다. 변화를 말하지 않는다.' };
    if (r.comparison && !recent(r.previous)) return { text: '앞 분석이 최근 1년 안에 찍은 것이 아니거나 찍은 날을 모른다. 견주지 않는다.' };
    return { text: compare3dText({ latest: r.latest.capturedOn, previous: r.previous, comparison: r.comparison, confirmed: input.sameSetup === true && sameSetupSaid(s.said) }) };
  },
  async read_memory(s) {
    return readMemory(s.user.id);
  },
  async explain_app_rule(_s, input) {
    return { text: originText(String(input.topic ?? '')) };
  },
  async list_abilities(s) {
    return { text: abilitiesText({ user: s.user, caps: s.caps, stage: releaseStage() }) };
  },
};

/** 기록을 여는 카드 — 사용자가 이번 말로 열어 달라고 했고 하나로 정해졌을 때만 바로 연다(auto) */
const viewCard = (s: RecordSession, view: ViewId, params: ViewParams, name: string | null, auto: boolean, lines: string[] = []): Omit<CoachCard, 'id'> => {
  const L = cardCopyOf(s.locale);
  return { tool: 'open_view', title: L.record.openTitle(viewLabel(view, s.locale), name), lines, cta: L.cta.open, open: { kind: 'view', view, params }, ...(auto ? { auto: true as const } : {}) };
};

/* 모델이 도구를 생략하더라도 한 화면만 지목한 독립적인 부탁은 동일한 권한 검사를 거쳐 연다.
 * 날짜·기록·ID가 필요하거나, 화면 두 개·질문·추가 요청이 섞인 경우는 추정하지 않는다. */
export function directViewOf(said: string): ViewId | 'training_settings' | null {
  if (openIntentOf(said) !== 'go') return null;
  const text = said.normalize('NFKC').trim().replace(/[.!?~。]+$/, '').toLowerCase();
  const ko = text.match(/^(.+?)(?:\s*(?:화면|탭|페이지))?(?:을|를|도|으로|로|은|는)?\s*(?:좀\s*)?(?:(?:열어|보여|띄워|켜|이동해|데려가)\s*(?:줘요?|주세요|줄래요?|주실래요?|주면\s*좋겠(?:어(?:요)?|습니다|다)|주시면\s*좋겠(?:어요|습니다)|(?:줄|주실)\s*수\s*(?:있(?:어(?:요)?|나(?:요)?|을까(?:요)?|습니까)|없을까(?:요)?))?|(?:보고|열고|가고|이동하고|들어가고)\s*싶(?:어(?:요)?|습니다|다|은데요?)|가자|가\s*줘|열기)$/);
  const en = text.match(/^(?:(?:please|can you|could you|i want to|i'd like to|let me)\s+)?(?:open|show(?: me)?|go to|view|see|take me to)\s+(?:the\s+)?(.+?)(?:\s+(?:screen|tab|page))?$/);
  const ja = text.match(/^(.+?)(?:の?画面)?(?:を|に|が)?(?:開いて|見せて|表示して|移動して|見たい|開きたい)(?:ください|です)?$/);
  const label = (ko ?? en ?? ja)?.[1];
  if (!label) return null;
  const key = (v: string) => v.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const locale = ko ? 'ko' : en ? 'en' : 'ja';
  /* '코치 설정'처럼 이름의 일부일 수 있으므로 전체 이름을 먼저 찾고, 없을 때만 호칭을 뺀다. */
  const labels = ko ? new Set([label, label.replace(/^코치(?:님)?[, ]+/, '')]) : [label];
  for (const candidate of labels) {
    const name = key(candidate);
    if (!name) continue;
    /* 트레이닝 설정은 앱 설정과 경로가 다르고 이전 앱의 열기 단추로만 지원된다. */
    if (['일반트레이닝설정', '트레이닝설정', 'trainingsettings', 'トレーニング設定'].includes(name)) return 'training_settings';
    if (['코치기억설정', 'coachmemorysettings', 'コーチの記憶設定'].includes(name)) return 'coach_memory';
    const matches = VIEW_IDS.filter((id) => {
      const def = VIEWS[id];
      return def.need === 'none' && [def.label[locale], ...def.alias[locale]].some((v) => key(v) === name);
    });
    if (matches.length) return matches.length === 1 ? matches[0] : null;
  }
  return null;
}

export function viewNotice(view: ViewId, locale: CoachLocale, speech: Speech) {
  const name = viewLabel(view, locale);
  if (locale === 'en') return 'Opening ' + name + '.';
  if (locale === 'ja') return name + (speech === 'casual' ? 'を開くね。' : 'を開きます。');
  return name + (speech === 'casual' ? ' 화면으로 안내할게.' : ' 화면으로 안내합니다.');
}

async function openView(s: RecordSession, input: Record<string, unknown>): Promise<Made> {
  const intent = openIntentOf(s.said);
  if (intent === 'ask') return { refuse: '사용자는 여는 방법을 물었다. 화면을 열지 말고 어디서 여는지 말로 설명한다.' };
  if (!s.caps.has('view')) return { refuse: OLD_APP };
  const view = input.view as ViewId;
  if (!can(s, view)) return { refuse: '이 사람은 지금 그 화면을 쓸 수 없다.' };
  /* 같은 요청을 모델이 다른 화면으로 분류해도 자동으로 엉뚱한 곳을 열지 않는다. */
  const compare = /영상\s*비교|비교\s*영상|\bvideo comparison\b|動画比較|映像の比較/i.test(s.said);
  const calendar = /달력|캘린더|\bcalendar\b|カレンダー/i.test(s.said);
  if (intent === 'go' && ((compare && view !== 'compare') || (calendar && view !== 'calendar')))
    return { refuse: '요청한 화면과 다르거나 여러 화면이 언급됐다. 화면을 임의로 대신 열지 않는다.' };
  const auto = intent === 'go';
  const need = VIEWS[view].need;
  if (view === 'coach_memory' && !(await memoryReady(prisma))) return { refuse: '이 앱에는 아직 기억 화면이 없다. 있다고 말하지 않는다.' };
  if (need === 'none') return { card: viewCard(s, view, {}, null, auto) };
  if (need === 'running') return (await workoutNow(prisma, s.user.id, s.today)).state === 'running' ? { card: viewCard(s, view, {}, null, auto) } : { refuse: '지금 진행 중인 운동이 없다. 오늘 운동 화면을 여는 것이면 open_screen training 을 쓴다.' };
  if (need === 'team') {
    const d = input.which === 'latest' ? s.today : ((input.date as string | null) ?? s.today);
    const list = (await teamEventsOf(prisma, s.user.id, d, d)).filter((e) => e.player);
    if (!list.length) return { refuse: '그날 이 사람이 볼 수 있는 팀 · 레슨 일정이 없다. 있는지 짐작하지 않는다.' };
    if (list.length > 1) return { refuse: `그날 일정이 여럿이다. 어느 것인지 한 번만 묻는다: ${list.map((e) => `${e.time ?? '시각 없음'} ${teamKind(e.kind)}`).join(' · ')}` };
    return { card: viewCard(s, view, { date: d, id: list[0].id, org: list[0].orgId, member: list[0].memberId }, shortDay(d, s.locale), auto) };
  }
  if (need === 'record') {
    const r = found(s, await rowsOf(s), input);
    if (r.kind === 'none') return { refuse: WHY_NONE[r.why] };
    const L = cardCopyOf(s.locale);
    if (r.kind === 'many') {
      const list = r.rows.slice(0, 4);
      return { cards: list.map((x) => viewCard(s, view, { date: x.date, id: x.id }, L.record.savedRow(describePitch(x, s.locale), savedAtText(x)), false)), text: `${manyText(s, list)}\n고르기 카드 ${list.length}개를 만들었다. 아직 열리지 않았다. 어느 것인지 한 번만 묻는다.` };
    }
    s.turn.focus = refOf(r.row);
    if (view === 'pitch') s.turn.opened = r.row;
    /* 여는 카드가 곧 그 기록이라 근거를 따로 붙이지 않는다(같은 것이 두 번 보였다) */
    return { card: viewCard(s, view, { date: r.row.date, id: r.row.id }, describePitch(r.row, s.locale), auto) };
  }
  if (need === 'day') {
    const d = input.which === 'latest' ? null : (input.date as string | null);
    if (!d || d > s.today || d < lookbackFloor(s.today)) return { refuse: '어느 날 기록인지 알 수 없다(최근 1년 안의 지난 날). 날짜를 한 번만 묻는다.' };
    if (!viewHref(view, { date: d })) return { refuse: '날짜가 올바르지 않다.' };
    return { card: viewCard(s, view, { date: d }, shortDay(d, s.locale), auto) };
  }
  if (need === 'report') {
    const list = recentReports(await loadReportSummaries(s.user.id), s.today);
    const day = input.which === 'date' ? (input.date as string | null) : null;
    const hit = day ? list.filter((x) => x.capturedOn === day) : list.slice(0, 1);
    if (!hit.length) return { refuse: day ? '그날의 3D 리포트가 없다. 다른 날 리포트로 바꿔 열지 않는다.' : '최근 1년 안의 3D 리포트가 없다.' };
    if (hit.length > 1) return { refuse: '그날 3D 리포트가 여럿이다. 3D 동작 분석 화면에서 고르라고 한다(open_screen lab).' };
    return { card: viewCard(s, view, { id: hit[0].reportId }, hit[0].capturedOn ? shortDay(hit[0].capturedOn, s.locale) : null, auto) };
  }
  const name = String(input.name ?? '').trim();
  if (!name) return { refuse: '이름을 알 수 없다. 어느 것인지 한 번만 묻는다.' };
  const norm = (t: string) => t.replace(/\s+/g, '').toLowerCase();
  const list: readonly { id: string; title: string }[] = view === 'drill' ? await visibleGuides() : await visibleExercises();
  const exact = list.filter((x) => norm(x.title) === norm(name));
  const some = exact.length ? exact : list.filter((x) => norm(x.title).includes(norm(name)));
  if (!some.length) return { refuse: '그 이름을 앱에서 찾지 못했다.' };
  if (some.length > 1) return { refuse: `이름이 맞는 것이 여럿이다. 어느 것인지 묻는다: ${some.slice(0, 6).map((x) => x.title).join(' · ')}` };
  return { card: viewCard(s, view, { id: some[0].id }, some[0].title, auto) };
}

/** 고치기 카드의 실행 입력 — 서버에만 있다 */
export type EditArgs = { id: string; revision: string; patch: PitchPatch };
export type UndoArgs = { messageId: string; cardId: string; domain: CardReceipt['domain']; ref: string; revision: string; before: Record<string, unknown> };

async function editLog(s: RecordSession, input: Record<string, unknown>): Promise<Made> {
  if (!s.caps.has('receipt')) return { refuse: OLD_APP };
  if (!canRecords(s)) return { refuse: '이 사람은 지금 투구 기록을 쓸 수 없다.' };
  /* 고쳐 달라는 말이어야 한다 — 묻기만('32구였어?') · 있었던 일을 말하기만이면 모델이 시켜도 카드를 만들지 않는다 */
  const request = editRequestOf(s.said, s.asked ?? null);
  if (!request) return { refuse: '사용자는 이번 말에서 기록을 고쳐 달라고 하지 않았다(묻거나 이야기했을 뿐이다). 카드를 만들지 말고 묻는 말에 답한다. 고치려는 것 같으면 고칠지 한 번만 묻는다.' };
  const newType = input.newType as string | null;
  const r = resolvePitch(await rowsOf(s), pickOf(input), s.turn.focus, s.turn.shown ?? null);
  if (r.kind === 'none') return { refuse: WHY_NONE[r.why] };
  if (r.kind === 'many') return { refuse: manyText(s, r.rows) };
  const row = r.row;
  if (![request, s.said].every((x) => targetFits(x, row, s.today, { strict: true, newType }))) return { refuse: WHY_NONE.conflict };
  if (row.enteredByCoach || row.fromTeam) return { refuse: '코치 · 팀이 남긴 기록이라 여기서 고칠 수 없다. 팀 · 레슨 화면에서 코치에게 말하라고 한다.' };
  /* 값은 이번 말에서 그 칸의 값으로 말한 것만(said-values.ts) — 날짜 · 옛 값 · 아니라고 한 값 · 강도 숫자가 투구 수가 되지 않는다 */
  const said = saidEdit(request);
  const count = input.count as number | null;
  const effort = input.effort as number | null;
  if (count != null && said.count !== count) return { refuse: '사용자가 이번 말에서 고칠 투구 수로 그 숫자를 하나로 말하지 않았다(날짜 · 옛 값 · 아니라고 한 값일 수 있다). 몇 구로 고칠지 한 번만 묻는다(지어내지 않는다).' };
  if (effort != null && said.effort !== effort) return { refuse: '사용자가 이번 말에서 고칠 강도(1~10)로 그 숫자를 말하지 않았다. 몇인지 한 번만 묻는다.' };
  if (newType && newType !== row.type && said.type !== newType) return { refuse: '사용자가 이번 말에서 종류를 그것으로 바꿔 달라고 하지 않았다. 종류는 그대로 두고, 바꾸려는 것인지 묻는다.' };
  const patch: PitchPatch = {
    ...(count != null && count !== row.count ? { count } : {}),
    ...(newType && newType !== row.type ? { type: newType } : {}),
    ...(effort != null && effort * 10 !== row.effortPct ? { effortPct: effort * 10 } : {}),
  };
  if (!Object.keys(patch).length) return { refuse: `이미 그 값이다(${describePitch(row)}). 바꿀 것이 없다고 말한다.` };
  const ok = await checkPitchPatch(prisma, s.user.id, row.id, patch);
  if ('error' in ok) return { refuse: `저장할 수 없는 값이다: ${ok.error}` };
  const L = cardCopyOf(s.locale);
  const e = (v: number | null) => (v == null ? '-' : String(Math.round(v) / 10));
  const changes = [
    ...(patch.count != null ? [{ label: L.record.countLabel, from: pitches(row.count, s.locale), to: pitches(patch.count, s.locale) }] : []),
    ...(patch.type ? [{ label: L.record.typeLabel, from: typeName(row.type, s.locale), to: typeName(patch.type, s.locale) }] : []),
    ...(patch.effortPct != null ? [{ label: L.record.effortLabel, from: e(row.effortPct), to: e(patch.effortPct) }] : []),
  ];
  const measured = patch.count != null ? await measuredOf(prisma, s.user.id, row.id) : 0;
  const fewer = patch.count != null && measured > patch.count;
  s.turn.focus = refOf(row);
  s.turn.edits = [row.count, ...(patch.count != null ? [patch.count] : []), measured];
  return {
    card: {
      tool: 'edit_pitch_log',
      title: L.record.editTitle(`${shortDay(row.date, s.locale)} ${typeName(row.type, s.locale)}`),
      lines: [...(fewer ? [L.record.measuredLine(measured)] : []), ok.drops ? L.record.ratingLostLine : L.record.keepLine],
      cta: L.cta.edit,
      changes,
      ...(fewer ? { confirm: L.confirm.fewerThanMeasured(measured) } : {}),
      expiresAt: expires(),
      args: { id: row.id, revision: revisionOf(row), patch } satisfies EditArgs,
    },
  };
}

/** 확인 전의 답은 실제 변경 카드만 근거로 쓴다. 하루 전체 공 수를 불펜 한 건의 값으로 대신하지 않는다. */
export function actionReply(cards: readonly CoachCard[], turn: TurnRefs, locale: CoachLocale, speech: Speech, reply: string): string | null {
  const casual = speech === 'casual';
  const card = cards.length === 1 ? cards[0] : null;
  if (card?.tool === 'undo_change' && turn.edits && card.changes?.length) {
    const values = card.changes.map((c) => c.label + ' ' + c.from + ' → ' + c.to).join('\n');
    const line = locale === 'en' ? 'Confirm below to restore the previous values.'
      : locale === 'ja' ? (casual ? '下のボタンで元に戻せるよ。' : '下のボタンで元に戻せます。')
      : casual ? '아래에서 되돌리기를 누르면 이전 값으로 돌아가.' : '아래에서 되돌리기를 누르면 이전 값으로 돌아갑니다.';
    return values + '\n' + line;
  }
  if (!cards.length && turn.undoBlocked === 'pending') {
    if (locale === 'en') return 'The proposed edit hasn’t been saved. Nothing was changed.';
    if (locale === 'ja') return casual ? 'さっきの修正はまだ保存されていないよ。記録はそのままだよ。' : '先ほどの修正はまだ保存されていません。記録はそのままです。';
    return casual ? '방금 제안한 수정은 아직 저장되지 않았어. 기록은 그대로야.' : '방금 제안한 수정은 아직 저장되지 않았습니다. 기록은 그대로입니다.';
  }
  if (!cards.length && turn.undoBlocked === 'target') {
    if (locale === 'en') return 'I couldn’t match that request to the last saved change in this chat. Nothing was changed.';
    if (locale === 'ja') return casual ? 'この会話の最後の変更と一致しないので、記録はそのままにしたよ。' : 'この会話の最後の変更と一致しないため、記録はそのままです。';
    return casual ? '이 대화에서 마지막으로 저장한 변경과 요청이 맞지 않아. 기록은 그대로야.' : '이 대화에서 마지막으로 저장한 변경과 요청이 맞지 않아 기록은 그대로입니다.';
  }
  /* 한 곳으로 자동 이동하는 요청에만 적용한다. 여러 후보를 고르거나 변경을 확인할 때는 단추 안내가 필요하다. */
  if (!card?.auto || turn.compare || turn.totals) return null;
  /* 이미 정확히 설명한 기록은 그 말투와 수치를 보존한다. 자동 이동과 충돌하는 조작 안내만 대체한다. */
  if (!/(?:눌러|누르|누른|누르면|터치|클릭|탭해|\b(?:tap|press|click|hit|select)\b|タップ|クリック|押し|押す)/i.test(reply)) return null;
  if (card.open?.kind === 'back') {
    if (locale === 'en') return 'Going back to the previous screen.';
    if (locale === 'ja') return casual ? '元の画面に戻るね。' : '元の画面に戻ります。';
    return casual ? '보던 화면으로 돌아갈게.' : '보던 화면으로 돌아갑니다.';
  }
  if (card.open?.kind === 'view' && card.open.view === 'pitch' && turn.opened) {
    const record = describePitch(turn.opened, locale);
    if (locale === 'en') return 'Opening the log for ' + record + '.';
    if (locale === 'ja') return record + (casual ? 'の記録を開くね。' : 'の記録を開きます。');
    return record + (casual ? ' 기록으로 안내할게.' : ' 기록으로 안내합니다.');
  }
  if (card.open?.kind === 'view' && VIEWS[card.open.view].need === 'none') return viewNotice(card.open.view, locale, speech);
  return null;
}

async function undoChange(s: RecordSession): Promise<Made> {
  if (!s.caps.has('receipt')) return { refuse: OLD_APP };
  const last = await s.lastChange();
  if (!last) return { refuse: '이 대화에서 되돌릴 수 있는 바꾸기가 없다. 화면에서 직접 바꾼 것은 여기서 되돌리지 못한다고 말한다.' };
  const { receipt } = last.card;
  if (last.pending) {
    s.turn.undoBlocked = 'pending';
    return { refuse: '최근 변경 제안은 아직 적용되지 않았다. 저장하지 않은 제안은 되돌릴 필요가 없다. 다른 기록은 그대로 둔다.' };
  }
  if (!undoMatches(s.said, receipt.domain)) {
    s.turn.undoBlocked = 'target';
    return { refuse: '요청한 대상과 이 대화에서 마지막으로 적용한 변경이 일치하는지 확인할 수 없다. 다른 기록으로 대체하지 않는다. 아무것도 바뀌지 않았다.' };
  }
  const made = await undoCard(s, last, receipt);
  if (!made) return { refuse: '그 뒤에 다른 곳에서 바뀌었거나 지워졌다. 되돌리지 않는다고 말하고, 지금 값 그대로 둔다.' };
  return { card: made };
}

/** 되돌리기 카드 — 고친 뒤의 판 그대로일 때만. 아니면 null(뒤의 편집을 덮지 않는다) */
async function undoCard(s: RecordSession, last: LastChange, receipt: CardReceipt): Promise<Omit<CoachCard, 'id'> | null> {
  const L = cardCopyOf(s.locale);
  const base = { tool: 'undo_change', cta: L.cta.undo, expiresAt: expires(), args: { messageId: last.messageId, cardId: last.card.id, domain: receipt.domain, ref: receipt.ref, revision: receipt.revision, before: receipt.before ?? {} } satisfies UndoArgs };
  if (receipt.domain === 'calendar') {
    const p = can(s, 'calendar') ? await undoEventPreview(prisma, s.user.id, receipt, s.locale) : null;
    return p && { ...base, title: L.record.undoTitle(`${shortDay(p.day, s.locale)} ${L.calendar.label}`), lines: [], changes: [{ label: L.calendar.label, from: p.from, to: p.to }] };
  }
  if (isStateDomain(receipt.domain)) {
    const p = decideAccess(s.user, STATE_CAP[receipt.domain], { stage: releaseStage() }).allowed ? await undoStatePreview(prisma, s.user.id, receipt, s.locale) : null;
    return p && { ...base, title: p.title, lines: [], changes: p.changes };
  }
  if (receipt.domain !== 'pitch') return null;
  const [row] = await loadPitchRows(prisma, s.user.id, { id: receipt.ref });
  if (!row || revisionOf(row) !== receipt.revision) return null;
  const b = (receipt.before ?? {}) as PitchBefore;
  if (!targetFits(s.said, row, s.today, { strict: true })) {
    s.turn.undoBlocked = 'target';
    return null;
  }
  if (/(?:투구|공)\s*(?:수|개수)|pitch count|球数/i.test(s.said) && b.pitchCount == null) return null;
  if (/강도|effort|強度/i.test(s.said) && !('effortPct' in b || 'intensity' in b)) return null;
  if (/종류|session type|種類/i.test(s.said) && !b.sessionType) return null;
  const e = (v: number | null | undefined) => (v == null ? '-' : String(Math.round(v) / 10));
  const changes = [
    ...(b.pitchCount != null ? [{ label: L.record.countLabel, from: pitches(row.count, s.locale), to: pitches(b.pitchCount, s.locale) }] : []),
    ...(b.sessionType != null ? [{ label: L.record.typeLabel, from: typeName(row.type, s.locale), to: typeName(b.sessionType, s.locale) }] : []),
    ...(b.intensity != null || 'effortPct' in b ? [{ label: L.record.effortLabel, from: e(row.effortPct), to: e(b.effortPct ?? (b.intensity != null ? b.intensity * 10 : null)) }] : []),
  ];
  s.turn.focus = refOf(row);
  s.turn.edits = [row.count, ...(b.pitchCount != null ? [b.pitchCount] : [])];
  return { ...base, title: L.record.undoTitle(`${shortDay(row.date, s.locale)} ${typeName(b.sessionType ?? row.type, s.locale)}`), lines: [L.record.keepLine], changes };
}

export async function proposeRecord(s: RecordSession, name: string, input: Record<string, unknown>): Promise<Made> {
  if (name === 'open_view') return openView(s, input);
  if (name === 'memory') return s.caps.has('receipt') ? proposeMemory(s.user.id, s.said, input as Parameters<typeof proposeMemory>[2], s.locale) : { refuse: OLD_APP };
  if (name === 'edit_pitch_log') return editLog(s, input);
  if (name === 'undo_change') return undoChange(s);
  if (name === 'go_back') {
    if (!s.caps.has('view')) return { refuse: OLD_APP };
    const L = cardCopyOf(s.locale);
    return { card: { tool: 'go_back', title: L.record.backTitle, lines: [], cta: L.cta.back, open: { kind: 'back' }, ...(backIntentOf(s.said) ? { auto: true as const } : {}) } };
  }
  return { refuse: '모르는 도구예요.' };
}
export const RECORD_WRITES: ReadonlySet<string> = new Set(['open_view', 'edit_pitch_log', 'undo_change', 'go_back', 'memory']);

/** 방법을 물으면 변경 카드를 만들지 않는다. 과거에 복원했다는 사실은 현재 값이 같다는 뜻이 아니다. */
export function pitchUndoHelp(user: RecordSession['user'], restored: boolean, locale: CoachLocale, speech: Speech): string | null {
  if (!decideAccess(user, 'records', { stage: releaseStage() }).allowed) return null;
  const casual = speech === 'casual';
  if (locale === 'en') return (restored ? 'The last pitch edit in this chat was already undone.\n' : '') +
    'After saving an edit here, say “Undo my last pitch log change”. Check the values, then tap Restore.';
  if (locale === 'ja') return (restored ? (casual ? 'この会話での最後の投球記録の変更はすでに元に戻したよ。\n' : 'この会話での最後の投球記録の変更はすでに元に戻しました。\n') : '') +
    (casual ? '変更を保存したら、同じ会話で「投球記録を元に戻して」と言ってね。内容を確認して「元に戻す」を押して。' : '変更を保存したら、同じ会話で「投球記録を元に戻して」と伝え、内容を確認して「元に戻す」を押してください。');
  return (restored ? (casual ? '이 대화에서 마지막으로 수정한 투구 기록은 이미 되돌렸어.\n' : '이 대화에서 마지막으로 수정한 투구 기록은 이미 되돌렸습니다.\n') : '') +
    (casual ? '수정을 저장한 뒤 같은 대화에서 “방금 수정한 투구 기록 되돌려줘”라고 말해. 바뀔 값을 확인하고 ‘되돌리기’를 누르면 돼.' : '수정을 저장한 뒤 같은 대화에서 “방금 수정한 투구 기록 되돌려줘”라고 말씀해 주십시오. 바뀔 값을 확인하고 ‘되돌리기’를 누르면 됩니다.');
}

/** 복원 이력과 지금 실행 가능한 변경은 별개다. 이력 설명은 동의·보관 기간 안에서만 허용한다. */
export async function changesIn(db: Prisma.TransactionClient, userId: string, threadId: string | null, floor: Date | null): Promise<{ lastDone: LastChange | null; pitchRestored: boolean }> {
  if (!threadId) return { lastDone: null, pitchRestored: false };
  const rows = await db.coachMessage.findMany({ where: { userId, threadId, role: 'coach' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 60, select: { id: true, act: true, createdAt: true } });
  const messages = rows.map((m) => ({ ...m, cards: readCards(m.act) ?? [] }));
  const all = messages.flatMap((m) => m.cards.flatMap((c) => (c.receipt ? [{ messageId: m.id, createdAt: m.createdAt, card: { ...c, receipt: c.receipt } }] : [])));
  all.sort((a, b) => b.card.receipt.at.localeCompare(a.card.receipt.at));
  const pitch = floor && all.find((x) => x.createdAt >= floor && x.card.receipt.domain === 'pitch');
  const pitchRestored = !!pitch && (pitch.card.tool === 'undo_change' || pitch.card.receipt.undone === true);
  /* 되돌리기 자신과 이미 되돌린 것은 건너뛰고 그 앞의 바꾸기 — 지금도 그 판인지는 카드를 만들 때 · 누를 때 다시 본다 */
  const last = all.find((x) => !x.card.receipt.undone && x.card.receipt.before && x.card.tool !== 'undo_change');
  if (!last) return { lastDone: null, pitchRestored };
  /* 아직 확인하지 않은 제안을 건너뛰어 그 이전의 저장을 '방금 거'로 선택하지 않는다. */
  const pending = messages.some((m) => m.createdAt.getTime() > Date.parse(last.card.receipt.at) &&
    m.cards.some((c) => !c.done && !c.end && !c.receipt && !c.open && c.tool !== 'undo_change' && c.changes?.length));
  return { lastDone: { messageId: last.messageId, card: last.card, pending }, pitchRestored };
}
