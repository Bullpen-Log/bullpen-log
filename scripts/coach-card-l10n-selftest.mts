/**
 * 코치 카드 글의 언어 · 격식 시험(2026-12-11, docs/work-orders/coach-final-dec11.md 2 · 4절 · docs/designs/2026-12-10-coach-voice-localization.md 3절 ·
 * docs/designs/ui-direction-2026-10.md 0절). DB · AI · 네트워크 없음 — 서버 길(lib/coach/tools.ts toolboxOf)은 가짜 prisma 와 시험 로더로 돌린다.
 * - 바꾸기 도구가 만드는 카드(제목 · 줄 · 단추 · 되묻는 글)가 그 마디의 언어(ko · en · ja)로 나온다. 한국어 고정 문장은 격식체(실제 질문만 ~요).
 * - 영어 · 일본어 카드의 고정 글에는 한글이 없다. 자료(운동 · 프로그램 · 장비 · 일정 이름 · 선수가 정한 목표)는 자료 그대로라 시험 자료는 영문 이름으로 둔다
 *   (일부러 한국어로 두는 자료 — 장비 이름 · 경기 일정 이름 — 는 그 글자만 빼고 본다).
 * - 같은 입력이면 언어가 달라도 도구 · 실행 입력(args) · 여는 화면(open)이 같다(서버가 카드를 누를 때 다시 읽는 값).
 *   예외: 이름 없이 더하는 달력 일정은 앱이 그 언어로 붙인 이름(Practice · 練習 …)을 저장한다 — 경기만은 등판으로 읽히게 어느 언어든 '경기'(6절).
 * - 건강 동의가 없으면 거절 글이 몸 상태 · 통증 까닭을 말하지 않고, 성장기 거절은 나이 기준(만 16세)을 말하지 않는다.
 * - 저장된 옛 카드는 저장된 글 그대로 읽힌다(옮기지 않는다).
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-card-l10n-selftest.mts
 */
import { register } from 'node:module';
import { COACH_LOCALES, type CoachLocale } from '@/lib/coach/locale';
import { OPEN_LABEL, OPEN_SCREENS, ACT_LOG_TYPES, openLabelOf, type OpenScreen } from '@/lib/coach/act';
import { readCards, type CoachCard } from '@/lib/coach/card';
import { slotLine } from '@/lib/coach/answers';
import { GOAL_FOCUSES, TRAINING_LEVEL_NAMES } from '@/lib/report/personalize';
import { THROW_PLANS, WORKOUT_KINDS } from '@/lib/checkin';
import { GOAL_TRIGGERS } from '@/lib/coach/goal';
import type { DaySlot, SlotItem } from '@/lib/coach/week';
import * as TD from '@/lib/coach/tool-defs';
import * as CC from '@/lib/coach/card-copy';
import { isOutingTitle } from '@/lib/calendar-event';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, why = '') => (ok ? pass++ : fails.push(`${name}${why ? ` — ${why}` : ''}`));

const HANGUL = /[가-힣ᄀ-ᇿㄱ-ㆎ]/;
const LOCALES = COACH_LOCALES as readonly CoachLocale[];
/** 한국어 문장 끝의 해요체(~요) — '요일'처럼 낱말 속 '요'는 아니다. 끝 · 마침표 · 괄호 · 쉼표 앞 */
const YO_END = /요(?=$|[.!,)\]]|\s*\()/;
/** 한국어 격식 문장: 본문(첫 괄호 앞)이 ~니다 · ~십시오로 끝나고, 괄호 속도 ~요로 끝나지 않는다 */
function formalKo(s: string): boolean {
  const main = s.split('(')[0].trim();
  return /(?:니다|십시오)\.?$/.test(main) && !YO_END.test(s);
}
/** 일본어 문장: 본문(첫 괄호 앞)이 です · ます 계열로 끝난다 */
const formalJa = (s: string) => /(?:です|ます|ません|ください|でした|ました)。?$/.test(s.split('（')[0].trim());
/** 자료 글자는 빼고 본다(일부러 한국어로 두는 장비 · 일정 이름) */
const strip = (s: string, data: readonly string[]) => data.reduce((t, d) => t.split(d).join(''), s);
const cardTexts = (c: Pick<CoachCard, 'title' | 'lines' | 'cta' | 'confirm'>) => [c.title, ...c.lines, c.cta, ...(c.confirm ? [c.confirm] : [])];
const identity = (c: Pick<CoachCard, 'tool' | 'args' | 'open'>) => JSON.stringify({ tool: c.tool, args: c.args ?? null, open: c.open ?? null });

/* ─────────── 1) 카드 글 표 — 세 언어 같은 칸 · 한국어는 격식체 · 영어 · 일본어에는 한글 없음 ─────────── */
type Leaf = { path: string; key: string; value: unknown };
function leaves(node: unknown, path = ''): Leaf[] {
  if (node && typeof node === 'object' && !Array.isArray(node))
    return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => {
      const p = path ? `${path}.${k}` : k;
      return v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, p) : [{ path: p, key: k, value: v }];
    });
  return [];
}
/** 함수 칸은 날짜 모양의 견본 글로 불러 본다(글 모양만 본다 — 숫자 칸도 글자로 끼워도 된다) */
const SAMPLE = '2026-11-06';
const leafText = (v: unknown): string | null => (typeof v === 'string' ? v : typeof v === 'function' ? String((v as (...a: unknown[]) => unknown)(...Array(Math.max(1, (v as (...a: unknown[]) => unknown).length)).fill(SAMPLE))) : null);
{
  const table = CC.CARD_COPY as Record<string, unknown>;
  check('표: 세 언어(ko · en · ja)만', JSON.stringify(Object.keys(table).sort()) === JSON.stringify([...LOCALES].sort()), Object.keys(table).join());
  const shape = (l: CoachLocale) => leaves(table[l]).map((x) => `${x.path}:${typeof x.value}`).sort().join('\n');
  for (const l of LOCALES) check(`표: ${l} 칸이 한국어 표와 같다(이름 · 모양)`, shape(l) === shape('ko'), shape(l) === shape('ko') ? '' : shape(l).split('\n').filter((x) => !shape('ko').split('\n').includes(x)).concat(shape('ko').split('\n').filter((x) => !shape(l).split('\n').includes(x)).map((x) => `빠짐 ${x}`)).join(' | '));
  for (const l of LOCALES)
    for (const x of leaves(table[l])) {
      const t = leafText(x.value);
      if (t == null) continue;
      check(`표 ${l}.${x.path}: 비어 있지 않고 undefined · NaN 없음`, t.trim().length > 0 && !/undefined|NaN|null/.test(t), t);
      const statement = /Line$/.test(x.key) || x.path.startsWith('errors.');
      if (l === 'ko') {
        if (x.path.startsWith('confirm.')) check(`표 ko.${x.path}: 되묻는 글은 실제 질문(?)`, t.endsWith('?'), t);
        else if (statement) check(`표 ko.${x.path}: 격식체 문장(~니다 · ~십시오)`, formalKo(t), t);
        else check(`표 ko.${x.path}: 해요체 끝 없음`, !YO_END.test(t), t);
        if (x.path.startsWith('cta.')) check(`표 ko.${x.path}: 단추는 짧은 동사 · 이름(문장 끝 없음)`, t.length <= 6 && !/[다요.]$/.test(t), t);
      } else {
        check(`표 ${l}.${x.path}: 한글 없음`, !HANGUL.test(t), t);
        if (x.path.startsWith('confirm.')) check(`표 ${l}.${x.path}: 되묻는 글은 질문`, /[?？]$/.test(t), t);
        if (l === 'ja' && statement) check(`표 ja.${x.path}: です · ます 문장`, formalJa(t), t);
        if (x.path.startsWith('cta.')) check(`표 ${l}.${x.path}: 단추는 짧게`, l === 'en' ? /^[A-Z]/.test(t) && t.split(' ').length <= 3 : !/[。、]/.test(t) && t.length <= 8, t);
      }
    }
  /* 한국어 칸 표는 앱 공통 표(다른 화면도 씀)와 같은 글 — 카드 전용 복사본이라 공통 표는 그대로 둔다 */
  const ko = CC.CARD_COPY.ko.labels;
  check('표 ko: 부위 이름 = 앱 공통 표(GOAL_FOCUSES)', GOAL_FOCUSES.every((f) => ko.focus[f.key] === f.label));
  check('표 ko: 운동 종류 = 앱 공통 표(WORKOUT_KINDS)', WORKOUT_KINDS.every((k) => ko.workout[k.name].name === k.name && ko.workout[k.name].desc === k.desc));
  check('표 ko: 등판 답 = 앱 공통 표(THROW_PLANS)', THROW_PLANS.every((a) => ko.throwPlan[a] === a));
  check('표 ko: 웨이트 경력 = 앱 공통 표(TRAINING_LEVEL_NAMES)', TRAINING_LEVEL_NAMES.every((n) => (ko.level as Record<string, string>)[n] === n));
  check('표 ko: 투구 종류 · 목표 때 = 앱 공통 표', ACT_LOG_TYPES.every((t) => ko.logType[t] === t) && GOAL_TRIGGERS.every((t) => ko.trigger[t] === t));
  check('표 ko: 일정 종류 = 도구 표(CALENDAR_KINDS)', TD.CALENDAR_KINDS.every((k) => ko.calendarKind[k] === k));
  for (const l of ['en', 'ja'] as const) {
    const lb = CC.CARD_COPY[l].labels;
    const all = [...Object.values(lb.focus), ...Object.values(lb.workout).flatMap((w) => [w.name, w.desc]), ...Object.values(lb.level), ...Object.values(lb.throwPlan), ...Object.values(lb.logType), ...Object.values(lb.trigger), ...Object.values(lb.calendarKind)];
    check(`표 ${l}: 칸 이름들이 모두 한글 없이 · 서로 다르게`, all.every((t) => t && !HANGUL.test(t)) && new Set(Object.values(lb.throwPlan)).size === THROW_PLANS.length && new Set(Object.values(lb.level)).size === TRAINING_LEVEL_NAMES.length, all.join(' | '));
  }
}

/* ─────────── 2) 날짜 · 화면 이름 · 이번 주 칸 글 ─────────── */
{
  const W = ['월', '화', '수', '목', '금', '토', '일'];
  const oldKo = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${W[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]})`;
  const days = ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08', '2026-12-31', '2027-01-01', '2028-02-29'];
  check('날짜: 언어 없이 부르면 예전 한국어 글 그대로(11월 6일(금))', days.every((d) => TD.dayText(d) === oldKo(d)) && TD.dayText('2026-11-06') === '11월 6일(금)', days.map((d) => TD.dayText(d)).join());
  check('날짜: ko · en · ja', TD.dayText('2026-11-06', 'ko') === '11월 6일(금)' && TD.dayText('2026-11-06', 'en') === 'Fri, Nov 6' && TD.dayText('2026-11-06', 'ja') === '11月6日(金)', ['ko', 'en', 'ja'].map((l) => TD.dayText('2026-11-06', l as CoachLocale)).join(' / '));
  check('날짜: en · ja 일요일 · 해 넘김', TD.dayText('2026-11-08', 'en') === 'Sun, Nov 8' && TD.dayText('2027-01-01', 'ja') === '1月1日(金)');

  const shown = OPEN_SCREENS;
  const OLD_OPEN: Record<OpenScreen, string> = { checkin: '오늘 체크인', training: '오늘 운동', armcare: '암케어', mechanics: '메커니즘 드릴', lab: '3D 동작 분석', calendar: '달력', programs: '근력 프로그램 고르기', settings: '트레이닝 설정' };
  check('화면 이름: 옛 표(OPEN_LABEL — 앱이 그대로 읽는다)는 그대로', JSON.stringify(OPEN_LABEL) === JSON.stringify(OLD_OPEN));
  check('화면 이름: openLabelOf ko = 옛 표', OPEN_SCREENS.every((s) => openLabelOf(s, 'ko') === OPEN_LABEL[s]));
  check('화면 이름: en · ja 는 한글 없이 · 화면마다 다르게', (['en', 'ja'] as const).every((l) => OPEN_SCREENS.every((s) => openLabelOf(s, l) && !HANGUL.test(openLabelOf(s, l))) && new Set(OPEN_SCREENS.map((s) => openLabelOf(s, l))).size === OPEN_SCREENS.length));
  check('화면 이름: 모르는 언어는 한국어', openLabelOf('checkin', 'fr') === '오늘 체크인' && openLabelOf('checkin', undefined) === '오늘 체크인' && shown.length > 0);

  const train = (minutes: number, o: Partial<{ heavyLower: boolean; light: boolean; conditioning: true }> = {}): SlotItem => ({ kind: 'train', fence: { minutes, heavyLower: false, light: false, ...o } });
  const slot = (items: SlotItem[], o: Partial<DaySlot> = {}): DaySlot => ({ date: '2026-11-06', items, reasons: [], owner: 'coach', rule: 'none', rank: 'none', ...o });
  const SLOTS: DaySlot[] = [
    slot([train(60)]),
    slot([train(45, { light: true })]),
    slot([train(75, { heavyLower: true }), { kind: 'armcare', mode: 'strength', suggested: true }]),
    slot([train(60, { conditioning: true })]),
    slot([train(90, { conditioning: true })]),
    slot([train(60)], { cut: true }),
    slot([train(60)], { cut: true, rank: 'recovery' }),
    slot([{ kind: 'program', heavyLower: true }, { kind: 'mechanics' }]),
    slot([{ kind: 'program', heavyLower: false }, { kind: 'armcare', mode: 'recovery', suggested: true }]),
    slot([{ kind: 'fixed', what: 'game' }]),
    slot([{ kind: 'fixed', what: 'team' }, { kind: 'mechanics' }]),
    slot([{ kind: 'fixed', what: 'lesson' }]),
    slot([{ kind: 'rest' }]),
    slot([{ kind: 'rest', light: true }]),
    slot([{ kind: 'armcare', mode: 'recovery', suggested: true }, { kind: 'rest' }]),
  ];
  check('이번 주 칸 글: 카드 전용 글(ko)이 앱 공통 slotLine 과 한 글자도 같다', SLOTS.every((s) => CC.cardSlotLine(s, 'ko') === slotLine(s) && CC.slotLineWith(s, CC.CARD_COPY.ko.slot) === slotLine(s)), SLOTS.map((s) => `${CC.slotLineWith(s, CC.CARD_COPY.ko.slot)} / ${slotLine(s)}`).filter((x) => x.split(' / ')[0] !== x.split(' / ')[1]).join(' | '));
  for (const l of ['en', 'ja'] as const)
    check(`이번 주 칸 글(${l}): 한글 없음 · 칸 수 같음`, SLOTS.every((s) => !HANGUL.test(CC.cardSlotLine(s, l)) && CC.cardSlotLine(s, l).split(' · ').length === slotLine(s).split(' · ').length), SLOTS.map((s) => CC.cardSlotLine(s, l)).join(' | '));
  check('이번 주 칸 글: en 시간 줄임 · 컨디셔닝 상한', CC.cardSlotLine(slot([train(60)], { cut: true }), 'en') === 'Workout 60 min → 45 min' && CC.cardSlotLine(slot([train(90, { conditioning: true })]), 'en') === 'Conditioning 75 min', CC.cardSlotLine(slot([train(60)], { cut: true }), 'en'));
}

/* ─────────── 3) 바꾸기 도구가 만드는 카드 — 언어마다 ─────────── */
const T = '2026-11-04';
const T4 = '2026-11-20';
const daySlot = (date: string, items: SlotItem[]): DaySlot => ({ date, items, reasons: [], owner: 'coach', rule: 'none', rank: 'none' });
const trainItem = (minutes = 60, o: Partial<{ heavyLower: boolean; light: boolean }> = {}): SlotItem => ({ kind: 'train', fence: { minutes, heavyLower: false, light: false, ...o } });
const WEEK: DaySlot[] = [
  daySlot('2026-11-02', [trainItem()]),
  daySlot('2026-11-03', [{ kind: 'rest' }]),
  daySlot(T, [trainItem(60)]),
  daySlot('2026-11-05', [{ kind: 'rest' }]),
  daySlot('2026-11-06', [trainItem(60, { heavyLower: true }), { kind: 'armcare', mode: 'strength', suggested: true }]),
  daySlot('2026-11-07', [{ kind: 'rest' }]),
  daySlot('2026-11-08', [trainItem(45)]),
];
const nul = { date: null, minutes: null, from: null, to: null };
/** 언어마다 같은 입력 — [이름, 그 언어로 만들기]. 일부러 한국어로 두는 자료(장비 · 경기 일정 이름)는 KO_DATA */
type Make = (l: CoachLocale) => Promise<TD.Proposed> | TD.Proposed;
const pick = (title: string, o: Partial<{ inPlan: boolean; unsafe: boolean }> = {}) => ({ id: `p-${title}`, title, category: 'Lower strength', bodyParts: ['legs'], prescription: '3 x 8', inPlan: false, unsafe: false, ...o });
const work = (l: CoachLocale | undefined, o: Partial<TD.TodayWork> = {}): TD.TodayWork => ({
  started: false,
  checkedIn: true,
  rows: [{ id: 'e1', title: 'Goblet squat' }, { id: 'e2', title: 'Romanian deadlift' }],
  harderBlock: null,
  young: false,
  health: true,
  ...(l ? { locale: l } : {}),
  picker: async () => [pick('Bulgarian split squat'), pick('Box jump', { unsafe: true }), pick('Goblet squat', { inPlan: true })],
  ...o,
});
/* 지우기 카드는 진행 중인 목표에 묶인다(R2 C15) — 목표가 있다고 할 때는 그 목표도 준다 */
const ctxOf = (l: CoachLocale, goalOpen = false, said = 'I threw 40 pitches in the bullpen today'): TD.ProposeCtx => ({ today: T, said, week: WEEK, locked: (d) => d < T, goalOpen, goal: goalOpen ? { what: 'Landing balance', checkOn: T, setAt: '2026-11-01T00:00:00.000Z' } : null, locale: l });
/* 초안은 사용자가 말한 종류와 같을 때만 만들어진다 — 종류마다 그 종류를 말한 문장을 쓴다 */
const LOG_SAID: Record<(typeof ACT_LOG_TYPES)[number], Record<CoachLocale, string>> = {
  캐치볼: { ko: '오늘 캐치볼 40구 던졌어', en: 'I played catch today, 40 pitches', ja: '今日キャッチボールで40球投げた' },
  불펜: { ko: '오늘 불펜 40구 던졌어', en: 'I threw 40 pitches in the bullpen today', ja: '今日ブルペンで40球投げた' },
  라이브: { ko: '오늘 라이브 40구 던졌어', en: 'I threw a live BP today, 40 pitches', ja: '今日ライブBPで40球投げた' },
  경기: { ko: '오늘 경기에서 40구 던졌어', en: 'I threw 40 pitches in a game today', ja: '今日試合で40球投げた' },
};
const draft = (l: CoachLocale, type: (typeof ACT_LOG_TYPES)[number], said: string) => TD.propose('draft_pitch_log', ctxOf(l, false, said), { date: null, type, count: type === '불펜' ? 40 : null });
const today = (input: Record<string, unknown>) => (l: CoachLocale) => TD.proposeToday(work(l), { focus: null, workout: null, exercise: null, with: null, ...input });
const assist = (tool: string, input: Record<string, unknown>, data: TD.AssistData) => (l: CoachLocale) => TD.assistCard(tool, input, T4, data, l);
const calIn = (i: Record<string, unknown>) => ({ date: '2026-11-28', eventKind: '기타', title: null, time: null, newDate: null, ...i });
const CAL_ROWS = [{ id: 'ev1', date: '2026-11-28', title: 'Team dinner', time: '18:30' }];
const KO_DATA = ['연습경기 등판', '케틀벨', '덤벨'];
const FIXTURES: [string, Make][] = [
  ['change_week 시간(오늘)', (l) => TD.propose('change_week', ctxOf(l), { ...nul, kind: 'minutes', date: T, minutes: 45 })],
  ['change_week 쉬기(앞날)', (l) => TD.propose('change_week', ctxOf(l), { ...nul, kind: 'skip', date: '2026-11-06' })],
  ['change_week 쉬기(오늘)', (l) => TD.propose('change_week', ctxOf(l), { ...nul, kind: 'skip', date: T })],
  ['change_week 옮기기', (l) => TD.propose('change_week', ctxOf(l), { ...nul, kind: 'move', from: '2026-11-06', to: '2026-11-07' })],
  ['change_week 바쁜 주', (l) => TD.propose('change_week', ctxOf(l), { ...nul, kind: 'busy' })],
  ['goal 정하기(불펜)', (l) => TD.propose('goal', ctxOf(l), { kind: 'set', what: 'landing balance', trigger: '불펜', checkOn: '2026-11-06' })],
  ['goal 정하기(날짜만)', (l) => TD.propose('goal', ctxOf(l), { kind: 'set', what: 'front side', trigger: null, checkOn: '2026-11-06' })],
  ['goal 지우기', (l) => TD.propose('goal', ctxOf(l, true), { kind: 'drop', what: null, trigger: null, checkOn: null })],
  ...ACT_LOG_TYPES.map((type): [string, Make] => [`draft_pitch_log ${type}`, (l) => draft(l, type, LOG_SAID[type][l])]),
  ...OPEN_SCREENS.map((screen): [string, Make] => [`open_screen ${screen}`, (l) => TD.propose('open_screen', ctxOf(l), { screen })]),
  ['change_today 가볍게', today({ kind: 'lighter' })],
  ['change_today 양 늘리기', today({ kind: 'harder' })],
  ...GOAL_FOCUSES.map((f): [string, Make] => [`change_today 부위 ${f.key}`, today({ kind: 'focus', focus: f.key })]),
  ...WORKOUT_KINDS.map((k): [string, Make] => [`change_today 종류 ${k.name}`, today({ kind: 'workout', workout: k.name })]),
  ['change_today 빼기', today({ kind: 'remove', exercise: 'Goblet squat' })],
  ['change_today 더하기', today({ kind: 'add', exercise: 'Bulgarian split squat' })],
  ['change_today 바꾸기', today({ kind: 'swap', exercise: 'Romanian deadlift', with: 'Bulgarian split squat' })],
  ['calendar 더하기(기타)', assist('calendar', calIn({ kind: 'add', title: 'Team dinner', time: '18:30' }), {})],
  ['calendar 더하기(경기)', assist('calendar', calIn({ kind: 'add', eventKind: '경기', title: '연습경기 등판', time: '14:00' }), {})],
  /* 이름 없이 더하기 — 앱이 정하는 이름(훈련 · 레슨 · 기타)은 그 언어로 저장하고 카드에도 같은 글로 보인다(경기는 아래 6절) */
  ...(['훈련', '레슨', '기타'] as const).map((eventKind): [string, Make] => [`calendar 더하기(${eventKind} 이름 없음)`, assist('calendar', calIn({ kind: 'add', eventKind }), {})]),
  ['calendar 지우기', assist('calendar', calIn({ kind: 'delete' }), { rows: CAL_ROWS })],
  ['calendar 바꾸기', assist('calendar', calIn({ kind: 'change', time: '19:00', newDate: '2026-11-29' }), { rows: CAL_ROWS })],
  ...THROW_PLANS.map((answer): [string, Make] => [`throw_plan ${answer}`, assist('throw_plan', { answer }, { checkedIn: true })]),
  ...TRAINING_LEVEL_NAMES.map((value): [string, Make] => [`training_settings 경력 ${value}`, assist('training_settings', { kind: 'level', value }, { level: value === '입문' ? null : '입문', owned: [] })]),
  ['training_settings 장비 더하기', assist('training_settings', { kind: 'add_equipment', value: '케틀벨' }, { level: '입문', owned: ['맨몸', '덤벨'] })],
  ['training_settings 장비 빼기', assist('training_settings', { kind: 'remove_equipment', value: '덤벨' }, { level: '입문', owned: ['맨몸', '덤벨'] })],
  ['armcare_today', assist('armcare_today', {}, { checkedIn: true })],
  ['program_day 건너뛰기', assist('program_day', { kind: 'skip' }, { program: { name: '5x5 Strength', nextDay: 3 } })],
  ['program_day 그만두기', assist('program_day', { kind: 'stop' }, { program: { name: '5x5 Strength', nextDay: 3 } })],
  ['program_day 이름 모름', assist('program_day', { kind: 'skip' }, { program: { name: null, nextDay: 2 } })],
];
/* 반대로, 말한 종류와 다른 종류의 초안은 만들지 않는다. 종류를 말하지 않았으면 막지 않는다 */
for (const l of LOCALES) {
  for (const said of ACT_LOG_TYPES)
    for (const type of ACT_LOG_TYPES.filter((x) => x !== said)) {
      const r = await draft(l, type, LOG_SAID[said][l]);
      check(`draft_pitch_log ${type}(${l}): ${said}이라고 말했으면 만들지 않음`, 'refuse' in r, JSON.stringify(r));
    }
  const plain = await draft(l, '캐치볼', { ko: '오늘 40구 던졌어', en: 'I threw 40 pitches today', ja: '今日40球投げた' }[l]);
  check(`draft_pitch_log(${l}): 종류를 말하지 않았으면 만들어짐`, 'card' in plain, JSON.stringify(plain));
}
const made: Record<string, Partial<Record<CoachLocale, Omit<CoachCard, 'id'>>>> = {};
for (const [name, make] of FIXTURES)
  for (const l of LOCALES) {
    let r: TD.Proposed;
    try {
      r = await make(l);
    } catch (e) {
      check(`${name}(${l}): 카드 만들기가 던지지 않음`, false, String((e as Error)?.message ?? e));
      continue;
    }
    if ('refuse' in r) {
      check(`${name}(${l}): 카드가 만들어짐`, false, r.refuse);
      continue;
    }
    (made[name] ??= {})[l] = r.card;
  }
for (const [name] of FIXTURES) {
  const by = made[name] ?? {};
  for (const l of LOCALES) {
    const c = by[l];
    if (!c) continue;
    check(`${name}(${l}): 제목 · 단추가 있다`, !!c.title.trim() && !!c.cta.trim(), JSON.stringify(c));
    check(`${name}(${l}): undefined · NaN 없음`, !cardTexts(c).some((t) => /undefined|NaN/.test(t)), JSON.stringify(c));
    if (l === 'ko') {
      check(`${name}(ko): 해요체 끝 없음(제목 · 줄 · 단추)`, ![c.title, ...c.lines, c.cta].some((t) => YO_END.test(t)), JSON.stringify(c));
      if (c.confirm) check(`${name}(ko): 되묻는 글은 실제 질문`, c.confirm.endsWith('?'), c.confirm);
    } else {
      check(`${name}(${l}): 고정 글에 한글 없음`, !cardTexts(c).some((t) => HANGUL.test(strip(t, KO_DATA))), JSON.stringify(c));
      if (c.confirm) check(`${name}(${l}): 되묻는 글은 질문`, /[?？]$/.test(c.confirm), c.confirm);
    }
  }
  /* 예외 하나: 이름 없이 더하는 달력 일정은 앱이 그 언어로 붙인 이름을 저장한다(카드에 보이는 이름 = 달력에 남는 이름, 서버는 이름을
     글 그대로 저장만 한다 — lib/coach/assist.ts). 이름 밖의 실행 입력은 같아야 한다 */
  const idOf = name.includes('이름 없음') ? (c: Pick<CoachCard, 'tool' | 'args' | 'open'>) => identity({ ...c, args: { ...(c.args ?? {}), title: '(그 언어의 이름)' } }) : identity;
  if (by.ko && by.en && by.ja) check(`${name}: 언어가 달라도 도구 · 실행 입력 · 여는 화면이 같다`, idOf(by.ko) === idOf(by.en) && idOf(by.ko) === idOf(by.ja), [by.ko, by.en, by.ja].map(identity).join(' / '));
}
/* 한국어 카드는 문장 끝만 바뀌고 제목 · 단추는 예전 그대로(이미 저장된 카드와 같은 모양) */
{
  const ko = (n: string) => made[n]?.ko;
  check('ko 제목 · 단추 그대로: 쉬기', ko('change_week 쉬기(앞날)')?.title === '11월 6일(금) 운동 쉬기' && ko('change_week 쉬기(앞날)')?.cta === '적용');
  check('ko 제목 그대로: 가볍게 · 화면 열기 · 초안', ko('change_today 가볍게')?.title === '오늘 운동 가볍게' && ko('open_screen checkin')?.title === '오늘 체크인' && ko('open_screen checkin')?.cta === '열기' && ko('draft_pitch_log 불펜')?.title === '투구 기록 초안: 11월 4일(수) 불펜 40구' && ko('draft_pitch_log 불펜')?.cta === '초안 열기');
  check('ko 제목 그대로: 목표 · 등판 답 · 경력 · 프로그램', ko('goal 정하기(불펜)')?.title === '목표 정하기: landing balance' && ko('throw_plan 내일 등판')?.title === '오늘 등판 답: 내일 등판' && ko('training_settings 경력 중급')?.title === '웨이트 경력: 입문 → 중급' && ko('training_settings 경력 입문')?.title === '웨이트 경력: 모름 → 입문' && ko('program_day 건너뛰기')?.title === '5x5 Strength 3번째 세션 건너뛰기' && ko('program_day 이름 모름')?.title === '근력 프로그램 2번째 세션 건너뛰기');
  check('ko 되묻는 글 그대로(실제 질문)', ko('calendar 지우기')?.confirm === '이 일정을 지울까요?' && ko('program_day 그만두기')?.confirm === '근력 프로그램을 그만둘까요?');
  check('ko 격식체 줄: 다시 짜기 · 목록 지우기 · 목표 묻기', !!ko('change_week 시간(오늘)')?.lines.includes('오늘 운동을 이대로 다시 짭니다(만든 목록이 있으면 바뀝니다)') && !!ko('change_week 쉬기(오늘)')?.lines.includes('오늘 만든 운동 목록은 지웁니다') && !!ko('goal 정하기(불펜)')?.lines.includes('11월 6일(금) 불펜에 어땠는지 코치가 묻습니다'), JSON.stringify([ko('change_week 시간(오늘)')?.lines, ko('change_week 쉬기(오늘)')?.lines, ko('goal 정하기(불펜)')?.lines]));
  check('ko 바꾸기 줄: 조사가 이름에 맞는다', !!ko('change_today 바꾸기')?.lines.includes('Romanian deadlift를 빼고 Bulgarian split squat를 넣습니다'), JSON.stringify(ko('change_today 바꾸기')?.lines));
  const en = (n: string) => made[n]?.en;
  const ja = (n: string) => made[n]?.ja;
  check('en 카드 글 예: 쉬기 · 화면 · 초안', en('change_week 쉬기(앞날)')?.title === 'Skip workout on Fri, Nov 6' && en('change_week 쉬기(앞날)')?.cta === 'Apply' && en('open_screen checkin')?.cta === 'Open' && en('draft_pitch_log 불펜')?.title === 'Pitch log draft: Wed, Nov 4 · Bullpen · 40 pitches', JSON.stringify([en('change_week 쉬기(앞날)'), en('draft_pitch_log 불펜')]));
  check('ja 카드 글 예: 쉬기 · 화면 · 초안', ja('change_week 쉬기(앞날)')?.title === '11月6日(金)のトレーニングを休む' && ja('change_week 쉬기(앞날)')?.cta === '適用' && ja('open_screen checkin')?.cta === '開く' && ja('draft_pitch_log 불펜')?.title === '投球記録の下書き：11月4日(水) ブルペン 40球', JSON.stringify([ja('change_week 쉬기(앞날)'), ja('draft_pitch_log 불펜')]));
  check('en · ja 이번 주 줄은 그 언어의 칸 글', !!en('change_week 쉬기(앞날)')?.lines.some((x) => x.startsWith('Fri, Nov 6: Workout 60 min · heavy lower body')) && !!ja('change_week 쉬기(앞날)')?.lines.some((x) => x.startsWith('11月6日(金)：トレーニング60分')), JSON.stringify([en('change_week 쉬기(앞날)')?.lines, ja('change_week 쉬기(앞날)')?.lines]));
  check('프로그램 이름을 모르면 그 언어의 이름', en('program_day 이름 모름')?.title.includes('Strength program') === true && ja('program_day 이름 모름')?.title.includes('筋力プログラム') === true, `${en('program_day 이름 모름')?.title} / ${ja('program_day 이름 모름')?.title}`);
  check('자료(운동 이름 · 처방)는 그대로 싣는다', made['change_today 더하기']?.en?.lines.includes('Bulgarian split squat: 3 x 8') === true && made['change_today 더하기']?.ja?.lines.includes('Bulgarian split squat：3 x 8') === true, JSON.stringify(made['change_today 더하기']));
}

/* ─────────── 4) 거절 글 — 건강 동의 없으면 몸 상태 까닭 없음 · 성장기 나이 기준 없음(모델에게 가는 글) ─────────── */
{
  const why = async (input: Record<string, unknown>, o: Partial<TD.TodayWork>, l: CoachLocale = 'ko') => {
    const r = await TD.proposeToday(work(l, o), { focus: null, workout: null, exercise: null, with: null, ...input });
    return 'refuse' in r ? r.refuse : `(카드: ${r.card.title})`;
  };
  const HEALTH = /몸 상태|통증|컨디션|재활|아프|잠이|피로/;
  for (const l of LOCALES) {
    const unsafeOff = await why({ kind: 'add', exercise: 'Box jump' }, { health: false }, l);
    const unsafeOn = await why({ kind: 'add', exercise: 'Box jump' }, { health: true }, l);
    check(`거절(${l}): 건강 동의 없으면 몸에 안 맞는 운동의 까닭을 말하지 않는다`, !HEALTH.test(unsafeOff) && unsafeOff.includes('Box jump') && /권하지 않/.test(unsafeOff), unsafeOff);
    check(`거절(${l}): 건강 동의가 있으면 몸 상태 까닭`, unsafeOn.includes('몸 상태') && /권하지 않/.test(unsafeOn), unsafeOn);
    const blockedOff = await why({ kind: 'harder' }, { health: false, harderBlock: '통증 · 재활로 멈춘 계획이에요.' }, l);
    const blockedOn = await why({ kind: 'harder' }, { health: true, harderBlock: '잠이 부족했다고 적었어요.' }, l);
    check(`거절(${l}): 건강 동의 없으면 양 늘리기 막힘의 건강 까닭을 싣지 않는다`, !HEALTH.test(blockedOff) && /늘리지 않/.test(blockedOff), blockedOff);
    check(`거절(${l}): 건강 동의가 있으면 막힘 까닭 그대로`, blockedOn.includes('잠이 부족'), blockedOn);
    for (const health of [true, false]) {
      const young = await why({ kind: 'harder' }, { young: true, health }, l);
      check(`거절(${l}, 동의 ${health}): 성장기는 나이 기준(16) 없이`, young.includes('성장기') && !/16|만 \d+세/.test(young), young);
    }
  }
  check('거절: 시작한 날 · 체크인 전 글은 그대로', (await why({ kind: 'lighter' }, { started: true })).includes('시작') && (await why({ kind: 'lighter' }, { checkedIn: false })) === '오늘 체크인을 먼저 해야 운동을 짤 수 있어요.');
}

/* ─────────── 6) 달력 이름 — 카드에 보이는 이름 = 저장하는 이름 · 영어 · 일본어 이름도 종류로 읽힌다 · 경기는 앱이 읽는 낱말을 지킨다 ─────────── */
{
  const cal = (i: Record<string, unknown>, l: CoachLocale, rows: { id: string; date: string; title: string; time: string | null }[] = []) => TD.assistCard('calendar', calIn(i), T4, { rows }, l);
  const KINDS = ['경기', '훈련', '레슨', '기타'] as const;
  for (const l of LOCALES)
    for (const eventKind of KINDS) {
      const r = cal({ kind: 'add', eventKind }, l);
      if ('refuse' in r) {
        check(`달력 이름 없음(${l}, ${eventKind}): 카드가 만들어짐`, false, r.refuse);
        continue;
      }
      const stored = String((r.card.args as { title?: unknown }).title);
      check(`달력 이름 없음(${l}, ${eventKind}): 카드 줄에 저장하는 이름이 그대로 보인다`, r.card.lines.some((x) => x.includes(stored)), JSON.stringify(r.card));
      check(`달력 이름 없음(${l}, ${eventKind}): 저장한 이름이 다시 같은 종류로 읽힌다(바꾸기 · 지우기가 찾는다)`, TD.calendarKindOf(stored) === eventKind, stored);
      if (eventKind === '경기') check(`달력 이름 없음(${l}, 경기): 앱이 다음 등판으로 읽는 이름`, isOutingTitle(stored), stored);
      else if (l !== 'ko') check(`달력 이름 없음(${l}, ${eventKind}): 앱이 정한 이름에 한글 없음`, !HANGUL.test(stored), stored);
      else check(`달력 이름 없음(ko, ${eventKind}): 한국어 이름은 예전 그대로`, stored === eventKind, stored);
    }
  /* 선수 언어로 적은 연습 · 레슨 이름도 받는다 */
  const named: [string, (typeof KINDS)[number]][] = [['Practice', '훈련'], ['Team training', '훈련'], ['練習', '훈련'], ['チーム練習', '훈련'], ['Lesson', '레슨'], ['Pitching lesson', '레슨'], ['レッスン', '레슨'], ['Team dinner', '기타']];
  for (const l of LOCALES)
    for (const [title, eventKind] of named) {
      const r = cal({ kind: 'add', eventKind, title }, l);
      check(`달력 이름 '${title}'(${l}): ${eventKind} 카드로 받는다`, !('refuse' in r) && (r.card.args as { title?: unknown }).title === title, 'refuse' in r ? r.refuse : JSON.stringify(r.card.args));
    }
  /* 영어 · 일본어로 적은 연습 · 레슨 일정도 그 종류로 찾아 바꾸고 지운다 */
  for (const [title, eventKind] of named) {
    const rows = [{ id: 'evX', date: '2026-11-28', title, time: '10:00' }];
    const del = cal({ kind: 'delete', eventKind }, 'en', rows);
    check(`달력 '${title}': ${eventKind}로 찾아 지우기`, !('refuse' in del) && JSON.stringify(del.card.args) === JSON.stringify({ kind: 'delete', id: 'evX' }), 'refuse' in del ? del.refuse : JSON.stringify(del.card.args));
  }
  /* 경기 이름은 앱이 등판으로 읽는 낱말(경기 · 등판 · 선발)이 있어야 받는다 — 없는 이름을 받으면 저장은 되는데 다음 등판으로 안 읽힌다 */
  for (const l of LOCALES)
    for (const title of ['Game vs Tigers', '試合', 'Start']) {
      const r = cal({ kind: 'add', eventKind: '경기', title }, l);
      check(`달력 경기 이름 '${title}'(${l}): 앱이 등판으로 못 읽는 이름은 거절`, 'refuse' in r && r.refuse.includes('경기'), 'refuse' in r ? r.refuse : JSON.stringify(r.card.args));
    }
  const desc = TD.WRITE_DEFS.find((d) => d.name === 'calendar')?.description ?? '';
  check('달력 도구 설명: 경기 낱말은 대화 언어와 상관없이 지킨다 · 다른 종류는 선수 언어 이름도 된다', /어느 언어|언어와 상관없이/.test(desc) && /선수의 언어|선수 언어/.test(desc), desc);
}

/* ─────────── 5) 저장된 옛 카드는 저장된 글 그대로 ─────────── */
{
  const old = { cards: [{ id: 'c0', tool: 'change_today', title: '오늘 운동 가볍게', lines: ['본운동을 한 세트씩 줄이고 무게는 올리지 않아요', '오늘 운동을 다시 짜요(목록이 조금 바뀔 수 있어요)'], cta: '적용', args: { kind: 'lighter' } }] };
  const back = readCards(JSON.parse(JSON.stringify(old)));
  check('옛 카드: 해요체 줄 · 제목 · 단추를 바꾸지 않고 그대로 읽는다', JSON.stringify(back) === JSON.stringify(old.cards));
}

/* ─────────── 6) 서버 길(lib/coach/tools.ts toolboxOf) — 마디 언어가 모든 카드 길(propose · change_today · 비서 도구)에 간다 ───────────
 * 가짜 prisma(비서 도구가 읽는 네 표만) + 시험 로더('server-only' · next 흉내). DB · 네트워크 없음 */
{
  for (const k of Object.keys(process.env)) if (/SUPABASE/.test(k)) delete process.env[k];
  process.env.DATABASE_URL = 'postgresql://none@127.0.0.1:1/none';
  process.env.DIRECT_URL = 'postgresql://none@127.0.0.1:1/none';
  const table = (rows: Record<string, (args: unknown) => unknown>) =>
    new Proxy(rows, { get: (t, p) => (typeof p === 'string' && p in t ? async (a: unknown) => t[p](a) : () => { throw new Error(`가짜 prisma: 모르는 호출 ${String(p)}`); }) });
  (globalThis as Record<string, unknown>).prisma = new Proxy(
    {
      calendarEvent: table({ findMany: () => [{ id: 'ev1', date: new Date('2026-11-28T00:00:00Z'), title: 'Team dinner', time: '18:30' }] }),
      dailyCheckin: table({ findFirst: () => ({ id: 'ci1' }) }),
      user: table({ findUnique: () => ({ trainingLevel: '입문', ownedEquipment: ['맨몸', '덤벨'] }) }),
      userTrainingProgram: table({ findFirst: () => ({ id: 'up1', programKey: 'no-such-program', nextDay: 2, status: 'active' }) }),
    } as Record<string, unknown>,
    { get: (t, p) => { if (typeof p === 'string' && p in t) return t[p]; throw new Error(`가짜 prisma: 모르는 표 ${String(p)}`); } }
  );
  register('./coach-first-reply-loader.mjs', import.meta.url);
  const tools = await import('@/lib/coach/tools');
  const run = async (s: Partial<Parameters<typeof tools.toolboxOf>[0]>, name: string, input: unknown) => {
    const cards: CoachCard[] = [];
    const box = tools.toolboxOf({ user: { id: 'u1', role: 'ADMIN' }, today: T, said: 'I threw 40 pitches', health: true, week: WEEK, locked: (d) => d < T, goalOpen: false, cards, todayWork: work(undefined), ...s });
    try {
      const out = await box.run(name, input);
      return { out, card: cards[0] as CoachCard | undefined };
    } catch (e) {
      return { out: { text: `던짐: ${String((e as Error)?.message ?? e)}`, error: true }, card: undefined };
    }
  };
  const CALLS: [string, unknown][] = [
    ['change_week', { ...nul, kind: 'skip', date: '2026-11-06' }],
    ['goal', { kind: 'set', what: 'landing balance', trigger: '불펜', checkOn: '2026-11-06' }],
    ['draft_pitch_log', { date: null, type: '불펜', count: 40 }],
    ['open_screen', { screen: 'checkin' }],
    ['change_today', { kind: 'lighter', focus: null, workout: null, exercise: null, with: null }],
    ['calendar', { kind: 'add', date: '2026-11-28', eventKind: '기타', title: 'Team dinner', time: '18:30', newDate: null }],
    ['calendar', { kind: 'delete', date: '2026-11-28', eventKind: '기타', title: null, time: null, newDate: null }],
    ['throw_plan', { answer: '내일 등판' }],
    ['training_settings', { kind: 'level', value: '중급' }],
    ['armcare_today', {}],
    ['program_day', { kind: 'skip' }],
  ];
  for (const [name, input] of CALLS) {
    const by: Partial<Record<CoachLocale, CoachCard>> = {};
    for (const l of LOCALES) {
      const { out, card } = await run({ locale: l }, name, input);
      check(`서버 길 ${name}(${l}): 카드가 생김`, !!card && !out.error, out.text);
      if (!card) continue;
      by[l] = card;
      if (l === 'ko') check(`서버 길 ${name}(ko): 해요체 끝 없음`, ![card.title, ...card.lines, card.cta].some((t) => YO_END.test(t)), JSON.stringify(card));
      else check(`서버 길 ${name}(${l}): 고정 글에 한글 없음`, !cardTexts(card).some((t) => HANGUL.test(strip(t, KO_DATA))), JSON.stringify(card));
      check(`서버 길 ${name}(${l}): 모델에 돌려주는 글은 카드 제목을 그대로 가리킨다`, out.text.startsWith(`카드를 만들었어요(${card.title}).`), out.text);
    }
    if (by.ko && by.en && by.ja) check(`서버 길 ${name}: 언어가 달라도 도구 · 실행 입력 · 여는 화면이 같다`, identity(by.ko) === identity(by.en) && identity(by.ko) === identity(by.ja), [by.ko, by.en, by.ja].map(identity).join(' / '));
  }
  const noLocale = await run({}, 'open_screen', { screen: 'checkin' });
  check('서버 길: 언어를 안 주면 한국어(옛 호출)', noLocale.card?.title === '오늘 체크인' && noLocale.card?.cta === '열기', JSON.stringify(noLocale.card));
  const workLocale = await run({ todayWork: work('ja') }, 'change_today', { kind: 'lighter', focus: null, workout: null, exercise: null, with: null });
  check('서버 길: 마디 언어가 없으면 오늘 운동 재료의 언어', workLocale.card?.title === '今日のトレーニングを軽めに', JSON.stringify(workLocale.card));
  const sessionWins = await run({ locale: 'en', todayWork: work('ja') }, 'change_today', { kind: 'lighter', focus: null, workout: null, exercise: null, with: null });
  check('서버 길: 마디 언어가 오늘 운동 재료의 언어보다 앞선다', sessionWins.card?.title === 'Lighten today’s workout', JSON.stringify(sessionWins.card));
  const healthOff = await run({ health: false, todayWork: work(undefined, { health: true }) }, 'change_today', { kind: 'add', exercise: 'Box jump', focus: null, workout: null, with: null });
  check('서버 길: 마디에 건강 동의가 없으면(오늘 운동 재료에 있어도) 거절 글에 몸 상태 없음', !!healthOff.out.error && !/몸 상태|통증|컨디션/.test(healthOff.out.text), healthOff.out.text);
}

if (fails.length) {
  console.log(`coach card l10n: ${pass}개 통과, ${fails.length}개 실패`);
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`coach card l10n: ${pass}개 통과`);
