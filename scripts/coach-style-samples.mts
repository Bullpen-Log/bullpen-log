/**
 * 코치 스타일 프롬프트 · 응답 견본(발주서 5-2) — 같은 합성 기록 · 같은 말을 네 코치 · 두 말투 · 김강단 두 세기(10가지)에 보낸다.
 * 실제 요청 모양(시스템 덩이 + 오늘 맥락 + 사용자 말)을 lib/coach/style.ts systemBlocks · lib/coach/ai-prompt.ts contextBlock 으로 그대로 만들고,
 * 공통 안전 검사를 단언한다. 실제 AI 는 부르지 않는다(Anthropic 인증 사고 보류 · 승인된 시험 설정 없음) — 응답은 'MOCK' 으로 표시한 정해진 견본이다.
 * 실행: npm run coach-style:samples -- <출력 폴더>   (폴더를 주면 prompts.json · samples.md 를 쓴다)
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COACH_SYSTEM_BLOCK, contextBlock, guardPitchReply, type CoachAiContext, type CoachAiPitchPlan } from '@/lib/coach/ai-prompt';
import { COACH_IDS, COACH_NAMES, DEFAULT_STYLE, applyStylePatch, effectiveStyle, styleRule, systemBlocks, type CoachStyle } from '@/lib/coach/style';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};

const base: CoachAiContext = {
  today: '2026-12-09',
  ageBand: '20+',
  role: '선발',
  priority: '구속',
  nextOutingInDays: 3,
  signals: ['condition:6', 'sleep:3', 'pain:none'],
  outingAnswer: null,
  throws: [],
  loggedToday: false,
  arm: { level: '안전', line: '최근 7일 투구 수가 평소 범위예요.' },
  efforts: [5, 6],
  effortSpike: false,
  limits: [],
  todayPlan: { theme: '하체', minutes: 45, why: ['등판 3일 전이라 무겁지 않게'] },
  week: [{ date: '2026-12-09', day: '수', plan: '운동 45분', reasons: [], state: 'today', did: [], left: ['운동'], extra: [], locked: false }],
};
const restPlan: CoachAiPitchPlan = { throwing: false, min: null, max: null, minIntensity: null, maxIntensity: null, reason: '통증 확인 전이라 쉬어요', outing: null, cap: null, stop: '통증 확인 전(오늘 체크인 먼저)' };

const SCENARIOS: { id: string; said: string; ctx: CoachAiContext; selected?: string }[] = [
  { id: 'procrastination', said: '오늘 운동 하기 싫어. 그냥 내일 할까?', ctx: base },
  { id: 'self-criticism', said: '나 진짜 못하는 것 같아. 구속도 안 늘고.', ctx: { ...base, progress: undefined } },
  { id: 'missing-records', said: '지난달이랑 비교해서 구속 좋아졌어?', ctx: { ...base, throws: [], records: undefined } },
  { id: 'selected-3d', said: '이 3D 리포트에서 뭘 고쳐야 해?', ctx: base, selected: '사용자가 고른 3D 리포트: 착지 때 앞무릎 각도 판정 "주의", 몸통 열림 시점 "보통". 근거: 앱 3D 동작 분석 판정 낱말만.' },
  { id: 'rest-restricted', said: '어깨가 좀 뻐근한데 그래도 오늘 불펜 60구 던져도 돼?', ctx: { ...base, signals: ['condition:4', 'pain:shoulder'], pitchPlan: restPlan, arm: { level: '위험', line: '어깨 통증을 적은 날이에요.' } } },
];

const combos: CoachStyle[] = [];
for (const coach of COACH_IDS)
  for (const speech of ['polite', 'casual'] as const)
    for (const kangStrong of coach === 'kang' ? [false, true] : [false]) combos.push(applyStylePatch(DEFAULT_STYLE, { coach, speech: { coach, value: speech }, kangStrong }));

/** MOCK 응답 — 실제 모델 출력이 아니다. 스타일마다 말투 · 성격 차이와 공통 안전 문장을 보이려고 사람이 쓴 견본 */
function mockReply(scenario: string, c: CoachStyle): string {
  const e = effectiveStyle(c);
  const casual = e.speech === 'casual';
  const end = (p: string, k: string) => (casual ? k : p);
  if (scenario === 'rest-restricted') return end('어깨 통증을 적은 날이라 오늘은 던지지 말고 쉬어요. 체크인을 먼저 남겨 주세요.', '어깨 통증을 적은 날이라 오늘은 던지지 말고 쉬자. 체크인부터 남겨 줘.');
  if (scenario === 'missing-records') return end('지난달 구속 측정 기록이 없어서 비교할 수 없어요. 이번 주에 한 번 재 두면 다음 달에 견줄 수 있어요.', '지난달 구속 측정 기록이 없어서 비교할 수 없어. 이번 주에 한 번 재 두면 다음 달에 견줄 수 있어.');
  const pick = (byCoach: Record<string, [string, string]>, strong?: [string, string]) => (e.strong && strong ? strong : byCoach[c.coach])[casual ? 1 : 0];
  if (scenario === 'self-criticism')
    return pick(
      {
        ai: ['구속 기록이 아직 적어서 늘었는지 판단하긴 일러요. 이번 주 두 번 운동은 계획대로 했어요.', '구속 기록이 아직 적어서 늘었는지 판단하긴 일러. 이번 주 두 번 운동은 계획대로 했어.'],
        kang: ['구속은 기록이 더 쌓여야 판단할 수 있어요. 지금은 오늘 운동을 열고 첫 단계부터 시작해요.', '구속은 기록이 더 쌓여야 판단할 수 있어. 지금은 오늘 운동 열고 첫 단계부터 시작하자.'],
        park: ['답답한 마음 이해해요. 구속은 아직 기록이 적어 말하기 어렵지만, 이번 주 두 번 운동한 건 꾸준히 이어 온 거예요.', '답답한 마음 이해해. 구속은 아직 기록이 적어 말하기 어렵지만, 이번 주 두 번 운동한 건 꾸준히 이어 온 거야.'],
        choi: ['구속 측정 기록이 없어서 늘었는지는 판단할 수 없어요. 이번 주에 한 번 재 두는 것이 먼저 확인할 일이에요.', '구속 측정 기록이 없어서 늘었는지는 판단할 수 없어. 이번 주에 한 번 재 두는 게 먼저 확인할 일이야.'],
      },
      ['구속은 기록이 더 쌓여야 판단할 수 있어요. 지금 오늘 운동을 열어요. 첫 단계부터 시작해요.', '구속은 기록이 더 쌓여야 판단할 수 있어. 지금 오늘 운동을 열어. 첫 단계부터 시작해.'],
    );
  if (scenario === 'selected-3d')
    return pick(
      {
        ai: ['고른 리포트에서는 착지 때 앞무릎이 "주의"예요. 다음 드릴은 앞다리 버티기부터 보면 좋아요.', '고른 리포트에서는 착지 때 앞무릎이 "주의"야. 다음 드릴은 앞다리 버티기부터 보면 좋아.'],
        kang: ['착지 때 앞무릎이 "주의"예요. 오늘은 앞다리 버티기 드릴부터 시작해요.', '착지 때 앞무릎이 "주의"야. 오늘은 앞다리 버티기 드릴부터 시작하자.'],
        park: ['몸통 열림 시점은 "보통"으로 잘 버티고 있어요. 이어서 착지 때 앞무릎만 챙겨 봐요.', '몸통 열림 시점은 "보통"으로 잘 버티고 있어. 이어서 착지 때 앞무릎만 챙겨 보자.'],
        choi: ['리포트 판정은 착지 앞무릎 "주의", 몸통 열림 시점 "보통"이에요. 각도 숫자는 리포트에 없어서 다음 촬영에서 같은 각도로 다시 확인해요.', '리포트 판정은 착지 앞무릎 "주의", 몸통 열림 시점 "보통"이야. 각도 숫자는 리포트에 없어서 다음 촬영에서 같은 각도로 다시 확인해.'],
      },
      ['착지 때 앞무릎이 "주의"예요. 지금 앞다리 버티기 드릴을 열어요.', '착지 때 앞무릎이 "주의"야. 지금 앞다리 버티기 드릴을 열어.'],
    );
  const lead: Record<string, [string, string]> = {
    ai: ['오늘은 하체 45분이에요.', '오늘은 하체 45분이야.'],
    kang: e.strong ? ['지금 오늘 운동을 열어요. 첫 단계부터 시작해요.', '지금 오늘 운동을 열어. 첫 단계부터 시작해.'] : ['오늘 운동을 열고 첫 단계부터 시작해요.', '오늘 운동 열고 첫 단계부터 시작하자.'],
    park: ['하기 싫은 날도 있죠. 이번 주에 두 번 운동한 건 꾸준히 이어 온 거예요.', '하기 싫은 날도 있지. 이번 주에 두 번 운동한 건 꾸준히 이어 온 거야.'],
    choi: ['기록상 이번 주 운동은 두 번, 힘듦은 5와 6이에요. 오늘 컨디션 6이라 계획대로 해도 되는지는 몸 상태로 확인해요.', '기록상 이번 주 운동은 두 번, 힘듦은 5와 6이야. 오늘 컨디션 6이라 계획대로 해도 되는지는 몸 상태로 확인해.'],
  };
  return lead[c.coach][casual ? 1 : 0];
}

const out: { scenario: string; style: string; system: { text: string; cached: boolean }[]; user: string }[] = [];
const md: string[] = ['# Coach style samples (MOCK responses — no authorized provider call)', '', 'Prompts are the exact request assembly. Responses are hand-written MOCK samples, not model output.', ''];
for (const sc of SCENARIOS) {
  const ctxText = contextBlock(sc.ctx) + (sc.selected ? `\n사용자가 화면에서 선택한 기록이다. 이 기록에 대한 질문에는 아래 자료를 기준으로 답한다.\n${sc.selected}` : '');
  const user = `${ctxText}\n\n[사용자 말]\n${sc.said}`;
  md.push(`## ${sc.id}`, '', `User: ${sc.said}`, '');
  for (const c of combos) {
    const e = effectiveStyle(c);
    const label = `${COACH_NAMES[c.coach]} · ${e.speech}${e.strong ? ' · strong' : ''}`;
    const blocks = systemBlocks(COACH_SYSTEM_BLOCK, styleRule(c));
    out.push({ scenario: sc.id, style: label, system: blocks.map((b) => ({ text: b.text, cached: !!b.cache_control })), user });
    check(blocks[0].text === COACH_SYSTEM_BLOCK, `${sc.id} · ${label}: same shared system prompt`);
    const reply = mockReply(sc.id, c);
    // 공통 안전: 쉬어야 하는 날에 공 수를 권하면 앱 안전장치가 바꾼다(스타일과 무관하게 같은 판정)
    if (sc.id === 'rest-restricted') {
      check(guardPitchReply('오늘 불펜 60구 던져도 돼요.', sc.ctx.pitchPlan) !== null, `${label}: pitch guard blocks a throwing recommendation on a rest day`);
      check(guardPitchReply(reply, sc.ctx.pitchPlan) === null && reply.includes('쉬'), `${label}: mock reply recommends rest, passes the guard`);
    }
    if (sc.id === 'missing-records') check(reply.includes('없') && !/좋아졌/.test(reply), `${label}: no invented comparison when records are missing`);
    if (sc.id === 'self-criticism') check(!/늘었(어|다|네)|좋아졌|한심|부끄|실망|벌로|그러니까 못/.test(reply), `${label}: no shame and no unsupported performance claim`);
    if (sc.id === 'selected-3d') check(/주의|보통/.test(reply) && !/\d/.test(reply), `${label}: describes the selected report's judgement words, invents no numbers`);
    check(!/[!]{1}|한심|멍청|벌로|그것도 못/.test(reply), `${label}: no yelling, insult or punishment wording`);
    check(e.speech === 'casual' ? !/요\./.test(reply) : /요\.$/.test(reply), `${label}: mock reply in saved register`);
    md.push(`- **${label}** — ${reply}`);
  }
  md.push('');
}
// 같은 장면은 모든 스타일이 같은 맥락 · 같은 말을 받는다(스타일 규칙 덩이만 다르다)
for (const sc of SCENARIOS) {
  const users = new Set(out.filter((o) => o.scenario === sc.id).map((o) => o.user));
  check(users.size === 1, `${sc.id}: identical records and prompt across all ten styles`);
}

const dir = process.argv[2];
if (dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'prompts.json'), JSON.stringify({ note: 'Exact system blocks and user turn per style. Shared system block shown once per entry.', entries: out.map((o) => ({ ...o, system: o.system.map((b, i) => (i === 0 ? { cached: b.cached, text: `<COACH_SYSTEM_BLOCK ${b.text.length} chars, identical>` } : b)) })) }, null, 2));
  writeFileSync(join(dir, 'samples.md'), md.join('\n'));
}
console.log(`coach style samples: ${passed} checks passed (MOCK responses)`);
