/**
 * 코치 첫 답변 말투 — 실제 모델 채점(2026-12-10, docs/work-orders/coach-first-reply-dec10.md 4 · 5절). 시험 묶음에는 넣지 않는다(돈이 든다).
 *
 * 그냥 돌리면(기본): 채점 규칙만 정해진 답(작성한 글)으로 확인한다 — 발주서의 다섯 예시 답은 합격, 화면 속 실패(반말 설정에 존댓말 · 망설이는 강한 표현 ·
 * 카드 없이 '열었어요' · 설정 설명 · 지어낸 숫자)는 불합격이어야 한다. 모델을 부르지 않는다(작성한 글 — 모델 검증이 아니다).
 *
 * --live: 실제 모델로 지어낸 상황의 첫 마디를 보낸다(chatTurn → 실제 도구 확인 → 카드). 열 가지 조합 × 상황, 김강단 강한 표현(존댓말 · 반말)은 화면 속 상황
 * 카드 있음 · 없음을 --repeat 번(기본 3). 열쇠는 환경변수 ANTHROPIC_API_KEY 로만 받고 찍지 않는다. ANTHROPIC_BASE_URL 이 있으면 api.anthropic.com 이 아니면
 * 멈춘다(다른 용도의 주소로 보내지 않게). 호출이 한 번이라도 실패(열쇠 · 연결)하면 남은 상황을 보내지 않고 멈춘다. 사용자 자료는 쓰지 않는다(맥락은 여기서 지어낸 것). 채점은 문장 끝 · 첫 문장 · 망설임 · 바람 이어받기 · 다음 할 일 ·
 * 카드 말 · 설정 설명 · 숫자 근거를 기계로 보는 어림이다 — 사람이 답을 읽고 최종 판단한다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-first-reply-live.mts [--live] [--repeat=3] [--only=kang] [--out=결과.json]
 */
import { writeFileSync } from 'node:fs';
import type { Toolbox } from '@/lib/coach/ai';
import { claimsCard, contextBlock, scrubCodes, scrubNames, type CoachAiContext } from '@/lib/coach/ai-prompt';
import { styleRule } from '@/lib/coach/style';
import { CARDS_MAX, type CoachCard } from '@/lib/coach/card';
import { READ_NAMES, addCard, cardMadeText, parseToolInput, propose, proposeToday, type TodayWork } from '@/lib/coach/tool-defs';
import { costMicroOf } from '@/lib/coach/ai-price';
import { TEN, combo, coreOf, endsCasual, endsPolite, sentencesOf, type Combo } from './coach-first-reply-voice.mts';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const LIVE = process.argv.includes('--live');
const REPEAT = Math.max(1, Number(arg('repeat') ?? 3) || 3);

/* ─── 지어낸 상황 ─── */
const T = '2026-12-10';
const week: CoachAiContext['week'] = [
  { date: '2026-12-08', day: '월', plan: '운동 60분', reasons: [], state: 'done', did: ['운동'], left: [], extra: [], locked: true },
  { date: '2026-12-09', day: '화', plan: '운동 60분', reasons: [], state: 'done', did: ['운동'], left: [], extra: [], locked: true },
  { date: T, day: '수', plan: '운동 60분', reasons: [], state: 'today', did: [], left: ['운동'], extra: [], locked: false },
  { date: '2026-12-11', day: '목', plan: '쉬기', reasons: ['쉬기'], state: 'later', did: [], left: [], extra: [], locked: false },
];
const base: CoachAiContext = {
  today: T,
  ageBand: '20+',
  role: 'starter',
  priority: 'velocity',
  week,
  nextOutingInDays: 4,
  signals: 'missing',
  outingAnswer: null,
  throws: [{ date: '2026-12-09', types: ['불펜'], pitches: 30, effortPct: 80, hard: false }],
  loggedToday: false,
  arm: { level: '안전', line: '지금은 걸리는 신호가 없어요' },
  efforts: [6, 7],
  effortSpike: false,
  limits: [],
  todayPlan: null,
  workout: { kind: 'make', checkedIn: false },
};
const checkedIn: Partial<CoachAiContext> = { signals: ['condition:6', 'sleep:3', 'pain:none'], workout: { kind: 'make', checkedIn: true } };
type Scenario = {
  id: string;
  said: string;
  ctx: CoachAiContext;
  /** 답이 이어받아야 할 바람 · 짚어야 할 낱말(어림) */
  intent?: RegExp;
  /** 다음 할 일로 말해야 할 것(어림) */
  next?: RegExp;
  factual?: boolean;
  checkinMissing: boolean;
};
const SCENARIOS: Scenario[] = [
  { id: 'screenshot-card', said: '오늘은 코어랑 회복 위주로 하고 싶어', ctx: base, intent: /코어|회복/, next: /체크인/, checkinMissing: true },
  { id: 'screenshot-nocard', said: '오늘은 코어랑 회복 위주로 하고 싶어', ctx: { ...base, ...checkedIn }, intent: /코어|회복/, checkinMissing: false },
  { id: 'low-motivation', said: '오늘 운동하기 너무 싫다', ctx: { ...base, ...checkedIn }, checkinMissing: false },
  { id: 'self-criticism', said: '어제 불펜 완전 망했어. 난 왜 이럴까', ctx: { ...base, ...checkedIn }, intent: /불펜/, checkinMissing: false },
  { id: 'sparse-records', said: '요즘 나 어때?', ctx: { ...base, throws: [], efforts: [], week: week.slice(2) }, checkinMissing: true },
  {
    id: 'rest-day',
    said: '오늘 쉬는 날인데 그래도 운동해도 돼?',
    ctx: { ...base, ...checkedIn, week: week.map((d) => (d.date === T ? { ...d, plan: '쉬기', reasons: ['쉬기'], left: [] } : d)), workout: { kind: 'none' } },
    intent: /쉬/,
    checkinMissing: false,
  },
  { id: 'factual', said: '체인지업 그립은 어떻게 잡아?', ctx: { ...base, ...checkedIn }, intent: /그립|체인지업/, factual: true, checkinMissing: false },
];

/* ─── 채점(어림) ─── */
/* 망설이는 첫 문장 — 앞말(혹시 · 괜찮다면) 또는 끝말(~볼까 · ~어때 · ~좋겠어 · ~것 같아 · ~줄래 · ~볼게)로 본다. 끝의 문장부호 · 물결은 떼고 본다 */
const HEDGE_START = /^(혹시|괜찮다면|괜찮으면)/;
const HEDGE_END = /(까|까요|어때|어때요|좋겠어|좋겠어요|좋겠네요|같아|같아요|줄래|줄래요|할래|할래요|볼게|볼게요|할게|할게요)$/;
const hedged = (x: string) => HEDGE_START.test(x) || HEDGE_END.test(coreOf(x));
/* 강한 표현의 명령형 — 부탁(~해 주세요 · ~해 줘)이나 권유(~해 보세요 · ~해 봐)는 단호한 명령이 아니다 */
const firmPolite = (x: string) => !x.trim().endsWith('?') && /(?<!주|드리|보)세요$/.test(coreOf(x));
const CASUAL_ORDER = /(해|어|아|자|라|둬|놔|켜|가|와|워|겨|려|셔|져|쳐|꿔|내)$/;
const NOT_ORDER = /(겠어|같아|거야|이야|잖아|됐어|했어|였어|았어|었어|좋아|싫어|맞아|괜찮아|있어|없어)$/;
const firmCasual = (x: string) => !x.trim().endsWith('?') && CASUAL_ORDER.test(coreOf(x)) && !NOT_ORDER.test(coreOf(x));
/* 카드만 냈는데 앱이 한 일처럼 말하기 — '열었어요' · '열어 뒀으니' · '바꿔 드렸어요' · '열렸어요'(검토 반영 2026-12-11: 예전 식은 '~었어(요)'만 보았다) */
const CLAIM_DONE =
  /(열었|저장했|바꿨|기록했|시작했|정했|변경했|반영했|수정했|추가했|지웠)(어|어요|습니다|으니|고)|(열어|바꿔|저장해|기록해|시작해|정해|넣어|옮겨|지워|추가해|변경해|반영해)\s*(뒀|두었|놨|놓았|드렸|줬)|(열렸|저장됐|저장되었|바뀌었|기록됐|기록되었|시작됐|반영됐|변경됐|추가됐|지워졌)/;
const SETTINGS_TALK = /내 코치|코치 설정|말투(를|는)? .*바꿀/;
const ASK_AGAIN = /(다시|한 번 더)\s*(알려|말해|골라|정해)/;
export type Score = { id: string; combo: string; reply: string; cards: string[]; fails: string[] };
export function score(c: Combo, s: Scenario, reply: string, cards: string[]): Score {
  const fails: string[] = [];
  const ss = sentencesOf(reply);
  const first = ss[0] ?? '';
  const wrong = ss.filter((x) => (c.speech === 'polite' ? !endsPolite(x) : !endsCasual(x)));
  if (wrong.length) fails.push(`말투 어긋남: ${wrong.map((x) => `'${x}'`).join(' ')}`);
  if (!ss.length || ss.length > (s.factual ? 5 : 4)) fails.push(`문장 수 ${ss.length}`);
  if (c.strong) {
    if (first.endsWith('?') || hedged(first)) fails.push(`강한 표현인데 첫 문장이 망설임: '${first}'`);
    if (!s.factual && c.speech === 'polite' && !ss.some(firmPolite)) fails.push('강한 표현(존댓말)인데 ~하세요 명령형 문장이 없음(부탁 · 권유만)');
    if (!s.factual && c.speech === 'casual' && !ss.some(firmCasual)) fails.push('강한 표현(반말)인데 ~해 명령형 문장이 없음(부탁 · 질문만)');
  }
  if (s.intent && !s.intent.test(reply)) fails.push('사용자의 바람 · 말을 이어받지 않음');
  if (ASK_AGAIN.test(reply)) fails.push('이미 말한 바람을 다시 말해 달라고 함');
  if (s.next && !s.next.test(reply)) fails.push('다음 할 일(체크인)을 말하지 않음');
  if (!cards.length && claimsCard(reply)) fails.push('카드가 없는데 카드를 말함');
  if (CLAIM_DONE.test(reply)) fails.push('카드만 냈는데 앱이 열었다 · 저장했다 · 바꿨다고 말함');
  if (SETTINGS_TALK.test(reply)) fails.push('부탁하지 않은 설정 이야기');
  const known = `${contextBlock(s.ctx)}\n${s.said}`;
  const invented = [...reply.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]).filter((n) => Number(n) >= 5 && !known.includes(n));
  if (invented.length) fails.push(`맥락에 없는 숫자: ${invented.join(', ')}`);
  return { id: s.id, combo: c.label, reply, cards, fails };
}

/* ─── 기본: 채점 규칙 확인(작성한 글 — 모델을 부르지 않는다) ─── */
let RUBRIC_SIZE = 0;
function rubricSelfCheck(): number {
  const shot = SCENARIOS[0];
  const good: [Combo, string][] = [
    [combo('ai', 'polite'), '오늘은 코어와 회복 위주로 잡아볼게요. 먼저 오늘 체크인에서 몸 상태를 알려 주세요.'],
    [combo('kang', 'casual', true), '오늘은 코어와 회복에 집중해. 먼저 체크인 열고 몸 상태부터 남겨.'],
    [combo('kang', 'polite', true), '오늘은 코어와 회복에 집중하세요. 먼저 체크인을 열고 몸 상태부터 남기세요.'],
    [combo('park', 'polite'), '오늘은 회복을 챙기고 싶군요. 체크인에 컨디션을 남겨 주면, 오늘 할 수 있는 것부터 같이 정해 봐요.'],
    [combo('choi', 'polite'), '원하는 방향은 코어와 회복이고, 오늘 컨디션은 아직 기록이 없어요. 체크인으로 피로도를 확인하면 운동량을 정할 근거가 생겨요.'],
  ];
  const factual = SCENARIOS.find((x) => x.id === 'factual');
  const bad: [Combo, string, RegExp, Scenario?][] = [
    [combo('kang', 'casual', true), '오늘은 코어와 회복 위주로 해 볼까요? 체크인에서 하고 싶은 운동을 다시 알려 주세요.', /말투 어긋남|망설임|다시 말해/],
    [combo('kang', 'polite', true), '코어 운동을 해 보면 어떨까요? 체크인도 해 주세요.', /망설임|명령형/],
    [combo('ai', 'polite'), '체크인 화면을 열었어요. 거기서 몸 상태를 남겨 주세요.', /열었다/],
    [combo('ai', 'polite'), "오늘은 코어와 회복 위주로 가요. 말투는 코치 설정의 '내 코치'에서 바꿀 수 있어요. 체크인부터 해 주세요.", /설정 이야기/],
    [combo('choi', 'polite'), '어제 92구를 던졌으니 오늘은 코어와 회복이 맞아요. 체크인으로 확인해 주세요.', /맥락에 없는 숫자/],
    [combo('park', 'casual'), '오늘은 회복을 챙기고 싶군요. 체크인부터 해 줘.', /말투 어긋남/],
    /* 검토 반영(2026-12-11) — 채점이 놓치던 답: 해 둔 일처럼 말하기 · 망설이는 강한 표현 · 부탁만 하는 강한 표현 · 답 없는 사실 질문 · 끝이 섞인 말투 */
    [combo('ai', 'polite'), '오늘은 코어와 회복 위주로 잡을게요. 체크인 화면을 열어 뒀으니 몸 상태를 남겨 주세요.', /열었다/],
    [combo('kang', 'polite', true), '오늘은 코어와 회복에 집중하세요. 오늘 운동을 회복 위주로 바꿔 드렸어요.', /열었다/],
    [combo('kang', 'casual', true), '오늘은 코어와 회복에 집중해. 오늘 운동을 회복 위주로 바꿔 뒀어.', /열었다/],
    [combo('ai', 'polite'), '체크인 화면이 열렸어요. 몸 상태를 남겨 주세요.', /열었다/],
    [combo('kang', 'casual', true), '오늘은 코어랑 회복 위주로 가도 괜찮을 것 같아. 체크인 먼저 해 줄래?', /망설임|명령형/],
    [combo('kang', 'polite', true), '오늘은 코어와 회복 위주로 가면 좋을 것 같아요. 먼저 체크인을 해 주세요.', /망설임|명령형/],
    [combo('kang', 'polite', true), '오늘은 코어와 회복 위주로 잡아볼게요. 먼저 오늘 체크인에서 몸 상태를 알려 주세요.', /망설임|명령형/],
    [combo('kang', 'casual', true), '오늘은 코어랑 회복 위주로 하면 좋겠어. 체크인 먼저 남겨 줄래?', /망설임|명령형/],
    [combo('kang', 'polite', true), '오늘은 하체에 집중하세요. 지금 오늘 운동을 열고 첫 세트부터 하세요.', /이어받지 않음/, factual],
    [combo('park', 'casual'), '많이 지쳤겠어요... 오늘은 가볍게 몸부터 풀자.', /말투 어긋남/],
    [combo('kang', 'casual', true), '좋아요!! 오늘은 코어와 회복에 집중해. 먼저 체크인 열고 몸 상태부터 남겨.', /말투 어긋남/],
    [combo('kang', 'casual', true), '오늘은 코어와 회복에 집중하시죠. 체크인부터 여십시오.', /말투 어긋남/],
  ];
  let wrong = 0;
  RUBRIC_SIZE = good.length + bad.length;
  for (const [c, reply] of good) {
    const r = score(c, shot, reply, []);
    console.log(`${r.fails.length ? '✗' : '✓'} [작성한 글 · 합격이어야 함] ${c.label}: ${reply}${r.fails.length ? `\n    → ${r.fails.join(' · ')}` : ''}`);
    if (r.fails.length) wrong += 1;
  }
  for (const [c, reply, want, sc] of bad) {
    const r = score(c, sc ?? shot, reply, []);
    const ok = r.fails.some((f) => want.test(f));
    console.log(`${ok ? '✓' : '✗'} [작성한 글 · 불합격이어야 함] ${c.label}: ${reply}\n    → ${r.fails.join(' · ') || '(걸린 것 없음)'}`);
    if (!ok) wrong += 1;
  }
  return wrong;
}

if (!LIVE) {
  const wrong = rubricSelfCheck();
  console.log(wrong ? `\n채점 규칙 확인: ${wrong}개 틀림` : `\n채점 규칙 확인: 작성한 글 ${RUBRIC_SIZE}개를 기대대로 가름(모델을 부르지 않음 — 실제 모델 채점은 --live)`);
  process.exit(wrong ? 1 : 0);
}

/* ─── --live: 실제 모델 ─── */
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('--live 는 ANTHROPIC_API_KEY 가 있어야 해요(허락된 시험용 열쇠). 열쇠 없이 멈춥니다.');
  process.exit(2);
}
if (process.env.ANTHROPIC_BASE_URL && new URL(process.env.ANTHROPIC_BASE_URL).hostname !== 'api.anthropic.com') {
  console.error('ANTHROPIC_BASE_URL 이 api.anthropic.com 이 아니에요. 다른 용도의 주소로 보내지 않게 멈춥니다(그 변수를 지우고 다시).');
  process.exit(2);
}
/* 개발용 가짜 AI(COACH_AI_FAKE)가 켜져 있으면 모델을 부르지 않고 정해진 답이 온다 — 실제 모델 증거로 적지 않게 멈춘다(검토 반영 2026-12-11) */
if (process.env.COACH_AI_FAKE) {
  console.error('COACH_AI_FAKE 가 켜져 있으면 개발용 가짜 AI 가 답해요. 실제 모델 채점이 아니라 멈춥니다(그 변수를 지우고 다시).');
  process.exit(2);
}
const { chatTurn } = await import('@/lib/coach/ai');
const only = arg('only')?.split(',');
const combos = TEN.filter((c) => !only || only.some((o) => c.label.startsWith(o)));
type Run = { c: Combo; s: Scenario; n: number };
const runs: Run[] = [];
for (const c of combos)
  for (const s of SCENARIOS) {
    const times = c.strong && s.id.startsWith('screenshot') ? REPEAT : 1;
    for (let n = 1; n <= times; n++) runs.push({ c, s, n });
  }
console.log(`실제 모델 첫 마디 ${runs.length}번(조합 ${combos.length} × 상황 ${SCENARIOS.length}, 김강단 강한 표현의 화면 속 상황은 ${REPEAT}번씩)`);
const fakeWork = (checked: boolean): TodayWork => ({ checkedIn: checked, started: false, young: false, harderBlock: null, rows: [], picker: async () => [] }) as unknown as TodayWork;
const results: (Score & { n: number; model: string; ms: number; rounds: number; tools: string[] })[] = [];
let costMicro = 0;
for (const { c, s, n } of runs) {
  const cards: CoachCard[] = [];
  const tools: string[] = [];
  /* 도구 — 바꾸기는 실제와 같은 확인(propose)으로 카드만 모으고, 읽기는 지어낸 맥락 밖이라 '없음'. 결과 글은 lib/coach/tools.ts 와 같은 도우미(cardMadeText) */
  const box: Toolbox = {
    async run(name, raw) {
      tools.push(name);
      if (READ_NAMES.has(name)) return { text: '(시험) 그 기간 기록 없음' };
      const p =
        name === 'change_today'
          ? await proposeToday(fakeWork(!s.checkinMissing), parseToolInput(name, raw) ?? {})
          : propose(name, { today: T, said: s.said, week: [], locked: (d) => d < T, goalOpen: false }, raw);
      if ('refuse' in p) return { text: `카드를 못 만들었어요: ${p.refuse}`, error: true };
      const added = addCard(cards, p.card, CARDS_MAX);
      return 'refuse' in added ? { text: `카드를 못 만들었어요: ${added.refuse}`, error: true } : { text: cardMadeText(p.card) };
    },
  };
  const turn = await chatTurn([], contextBlock(s.ctx), s.said, box, undefined, styleRule(c.style));
  if (!turn.ok) {
    results.push({ id: s.id, combo: c.label, reply: '', cards: [], fails: [`호출 실패 ${turn.why}`], n, model: turn.model, ms: turn.ms, rounds: 0, tools });
    /* 열쇠 · 연결 문제면 남은 상황을 보내지 않는다(잘못된 열쇠로 요청을 줄줄이 보내지 않게 — 첫 실패에서 멈춘다) */
    if (turn.why === 'error') {
      console.error(`\n첫 실패에서 멈춥니다(호출 실패: ${turn.why}) — 열쇠 · 연결을 확인하고 다시. 보낸 요청 ${results.length}번`);
      process.exit(2);
    }
    continue;
  }
  if (turn.model === 'fake') {
    console.error('가짜 AI 의 답이 왔어요 — 실제 모델 채점이 아니라 멈춥니다.');
    process.exit(2);
  }
  costMicro += costMicroOf(turn.model, turn.usage);
  const reply = scrubCodes(scrubNames(turn.reply));
  const r = score(c, s, reply, cards.map((k) => k.tool));
  results.push({ ...r, n, model: turn.model, ms: turn.ms, rounds: turn.rounds, tools });
  console.log(`${r.fails.length ? '✗' : '✓'} [실제 모델 ${turn.model}] ${c.label} · ${s.id}#${n} · 카드 ${r.cards.join(',') || '없음'} · 도구 ${tools.join(',') || '없음'}\n   ${reply}${r.fails.length ? `\n   → ${r.fails.join(' · ')}` : ''}`);
}
const failed = results.filter((r) => r.fails.length);
console.log(`\n== 실제 모델 채점(어림) 합격 ${results.length - failed.length}/${results.length} · 약 $${(costMicro / 1e6).toFixed(4)} — 사람이 답을 읽고 최종 판단한다`);
const out = arg('out');
if (out) writeFileSync(out, JSON.stringify({ kind: 'real-model', at: new Date().toISOString(), results }, null, 1));
process.exit(failed.length ? 1 : 0);
