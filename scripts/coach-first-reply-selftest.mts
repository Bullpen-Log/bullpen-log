/**
 * 코치 첫 답변 말투(2026-12-10, docs/work-orders/coach-first-reply-dec10.md) — 실제로 모델에 보내는 요청을 본다.
 * lib/coach/ai.ts 의 chatTurn 을 가짜 Anthropic 서버(scripts/coach-first-reply-mock-provider.mts)로 돌려, SDK 가 보낸 system · messages · tools 를 그대로 받아 단언한다.
 * 새 메인 대화의 첫 마디 · 도구를 쓰는 체크인 마디 · 반대 말투의 옛 기록이 있는 주제 · 고정 답(거절 · 실패 · 공 수 안전장치)의 말투.
 * 열 가지 조합 = 네 코치 × 존댓말 · 반말 + 김강단 강한 표현 × 두 말투. 지어낸 자료만 쓴다. 진짜 AI 는 부르지 않는다(가짜 제공자의 답은 모델 검증이 아니다).
 * 실패를 모두 모아 보인다(처음 실패에서 멈추지 않는다 — 고치기 전 빨간 증거에 어떤 점이 틀렸는지 다 남게).
 */
import { startMockProvider, routeSdkToMock } from './coach-first-reply-mock-provider.mts';

const provider = await startMockProvider();
routeSdkToMock(provider);

const AI = await import('@/lib/coach/ai');
const P = (await import('@/lib/coach/ai-prompt')) as typeof import('@/lib/coach/ai-prompt') & Record<string, unknown>;
const S = await import('@/lib/coach/style');
const { TOOL_DEFS } = await import('@/lib/coach/tool-defs');

const V = await import('./coach-first-reply-voice.mts');
const { TEN, combo, sentencesOf, endsCasual, voiceChecks } = V;
type Speech = import('./coach-first-reply-voice.mts').Speech;
const { check, finish } = V.makeChecker();

/* ─── 지어낸 맥락(오늘 체크인 없음 — 체크인 카드가 말이 되는 상황) ─── */
const T = '2026-12-10';
const ctx = P.contextBlock({
  today: T,
  ageBand: '20+',
  role: 'starter',
  priority: 'velocity',
  week: [
    { date: '2026-12-08', day: '월', plan: '운동 60분', reasons: [], state: 'done', did: ['운동'], left: [], extra: [], locked: true },
    { date: '2026-12-09', day: '화', plan: '쉬기', reasons: ['쉬기'], state: 'done', did: [], left: [], extra: [], locked: true },
    { date: T, day: '수', plan: '운동 60분', reasons: [], state: 'today', did: [], left: ['운동'], extra: [], locked: false },
  ],
  nextOutingInDays: 4,
  signals: 'missing',
  outingAnswer: null,
  throws: [],
  loggedToday: false,
  arm: { level: '안전', line: '지금은 걸리는 신호가 없어요' },
  efforts: [6],
  effortSpike: false,
  limits: [],
  todayPlan: null,
  workout: { kind: 'make', checkedIn: false },
});
const SAID = '오늘은 코어랑 회복 위주로 하고 싶어';

type Called = { name: string; input: unknown };
const boxOf = (called: Called[]): import('@/lib/coach/ai').Toolbox => ({
  async run(name, input) {
    called.push({ name, input });
    return { text: '카드를 만들었어요(체크인 열기). 사용자가 눌러야 바뀌어요 — 바꿨다고 말하지 마세요.' };
  },
});

/* 1) 새 메인 대화의 첫 마디 — 열 가지 조합 모두, 실제로 보낸 요청 하나 */
const sharedSeen = new Set<string>();
for (const c of TEN) {
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  const turn = await AI.chatTurn([], ctx, SAID, boxOf([]), undefined, S.styleRule(c.style));
  check(turn.ok, `${c.label}: 가짜 제공자로 한 마디가 끝남`);
  check(provider.requests.length === 1, `${c.label}: 첫 마디 요청은 하나(말투 고치려고 다시 부르지 않음) — ${provider.requests.length}`);
  const body = provider.requests[0]?.body;
  if (!body) continue;
  sharedSeen.add(body.system?.[0]?.text ?? '');
  for (const [what, ok] of voiceChecks(body, c)) check(ok, `${c.label} 첫 마디 요청: ${what}`);
  check(body.messages.length === 1 && body.messages[0].role === 'user', `${c.label}: 새 대화라 앞 기록 없이 사용자 칸 하나`);
  check(typeof body.messages[0]?.content === 'string' && (body.messages[0].content as string).endsWith(`[사용자 말]\n${SAID}`), `${c.label}: 사용자 말이 그대로 실림`);
  check(JSON.stringify(body.tools?.map((t) => t.name)) === JSON.stringify(TOOL_DEFS.map((t) => t.name)), `${c.label}: 도구 목록은 모두 같음`);
  check(body.tool_choice?.type === 'auto', `${c.label}: 첫 되돌기는 도구를 쓸 수 있음`);
}
check(sharedSeen.size === 1, `열 가지 조합의 공통 덩이가 글자까지 같음(공통 캐시 하나) — ${sharedSeen.size}가지`);

/* 1b) 규칙 글을 넘기지 않은 호출(실제 호출 시험 scripts/coach-ai-live.mts 등) — 기본 계정(AI 코치 · 존댓말) 덩이를 보낸다. 말투 없는 요청을 만들지 않는다 */
{
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  await AI.chatTurn([], ctx, SAID, boxOf([]));
  const body = provider.requests[0]?.body;
  if (body) for (const [what, ok] of voiceChecks(body, combo('ai', 'polite'))) check(ok, `규칙 글 없이 부른 마디(기본 계정): ${what}`);
  check(body?.system?.[1]?.text === S.styleRule(S.DEFAULT_STYLE), '규칙 글 없이 부른 마디: 기본 계정의 글 그대로');
}

/* 2) 도구를 쓰는 체크인 마디 — 두 되돌기 모두 같은 말투 스냅숏, 도구 결과는 자료로만 */
for (const c of [combo('kang', 'casual', true), combo('kang', 'polite', true), combo('ai', 'polite'), combo('park', 'casual')]) {
  provider.reset();
  provider.queue({ kind: 'tool', name: 'open_screen', input: { screen: 'checkin' } }, { kind: 'text', text: '가짜 제공자 답.' });
  const called: Called[] = [];
  const rule = S.styleRule(c.style);
  const turn = await AI.chatTurn([], ctx, SAID, boxOf(called), undefined, rule);
  check(turn.ok && turn.ok && provider.requests.length === 2, `${c.label} 체크인 마디: 도구 한 번 + 답 한 번(요청 2) — ${provider.requests.length}`);
  check(called.length === 1 && called[0].name === 'open_screen', `${c.label} 체크인 마디: 도구는 한 번만 실행(말투 때문에 더 부르지 않음)`);
  const [r1, r2] = provider.requests.map((r) => r.body);
  if (!r1 || !r2) continue;
  check(JSON.stringify(r1.system) === JSON.stringify(r2.system), `${c.label} 체크인 마디: 두 되돌기의 system 이 글자까지 같음(한 스냅숏)`);
  for (const [what, ok] of voiceChecks(r2, c)) check(ok, `${c.label} 체크인 마디 둘째 요청: ${what}`);
  const last = r2.messages[r2.messages.length - 1];
  check(last?.role === 'user' && Array.isArray(last.content) && (last.content as { type: string }[])[0]?.type === 'tool_result', `${c.label} 체크인 마디: 도구 결과가 사용자 칸의 tool_result 로 실림`);
}

/* 3) 반대 말투의 옛 기록이 있는 주제 — 옛 답은 그대로 자료로 보내고, 말투는 계정 덩이가 정한다 */
{
  const c = combo('kang', 'casual', true);
  const history = [
    { role: 'user' as const, text: '이번 주 너무 바빠' },
    { role: 'coach' as const, text: '바쁜 주라면 하루를 줄이는 카드를 낼 수 있어요. 눌러서 확인해 주세요.' },
  ];
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' });
  await AI.chatTurn(history, ctx, SAID, boxOf([]), undefined, S.styleRule(c.style));
  const body = provider.requests[0]?.body;
  check(body && JSON.stringify(body.messages[1]?.content).includes('카드를 낼 수 있어요'), '옛 기록: 앞 존댓말 답을 바꾸지 않고 그대로 보냄(자료)');
  if (body) for (const [what, ok] of voiceChecks(body, c)) check(ok, `옛 존댓말 기록 + 반말 설정 요청: ${what}`);
}

/* 4) 설정이 바뀐 뒤 — 새 보내기는 새 스냅숏을 쓴다(같은 대화 · 코치 바꾸기 뒤도) */
{
  const before = combo('kang', 'polite', true);
  const after = combo('park', 'casual');
  provider.reset();
  provider.queue({ kind: 'text', text: '가짜 제공자 답.' }, { kind: 'text', text: '가짜 제공자 답.' });
  await AI.chatTurn([], ctx, SAID, boxOf([]), undefined, S.styleRule(before.style));
  await AI.chatTurn([{ role: 'user', text: SAID }, { role: 'coach', text: '가짜 제공자 답.' }], ctx, '그럼 뭐부터 해?', boxOf([]), undefined, S.styleRule(after.style));
  const [a, b] = provider.requests.map((r) => r.body);
  check(a && b && a.system?.[1]?.text !== b.system?.[1]?.text, '코치를 바꾼 뒤 보낸 마디는 새 계정 덩이를 씀');
  if (b) for (const [what, ok] of voiceChecks(b, after)) check(ok, `코치 바꾼 뒤 요청: ${what}`);
}

/* 5) 고정 답(모델이 쓰지 않는 코치 말) — 저장된 말투로, 뜻은 같게 */
{
  const fb = P.fallbackReply as undefined | ((why: 'refusal' | 'other', speech: Speech) => string);
  check(typeof fb === 'function', '거절 · 실패 고정 답을 말투별로 고르는 fallbackReply 가 있음');
  if (typeof fb === 'function') {
    check(fb('refusal', 'polite') === '그 이야기는 도와드리기 어려워요. 훈련이나 기록 이야기를 해 주세요.', '거절 고정 답(존댓말)은 예전 글 그대로');
    check(fb('other', 'polite') === '지금은 답하기 어려워요. 단추로는 계속 바꿀 수 있어요.', '실패 고정 답(존댓말)은 예전 글 그대로');
    for (const why of ['refusal', 'other'] as const) {
      const t = fb(why, 'casual');
      check(sentencesOf(t).every(endsCasual), `${why} 고정 답(반말)의 모든 문장이 반말: '${t}'`);
    }
    check(/훈련/.test(fb('refusal', 'casual')) && /기록/.test(fb('refusal', 'casual')), '거절 반말 답도 훈련 · 기록 이야기를 권함(같은 뜻)');
    check(/단추/.test(fb('other', 'casual')), '실패 반말 답도 단추로 바꿀 수 있다고 알림(같은 뜻)');
  }
  const plan = { throwing: true, min: 15, max: 30, minIntensity: 4, maxIntensity: 6, reason: '내일 등판이라 가볍게', outing: null, cap: null, stop: null };
  const halted = { ...plan, throwing: false, stop: '오늘 체크인에 통증이 있어요. 아픈 동안에는 투구 계획을 쉬어요.' };
  const game = { ...plan, max: null, cap: 85 };
  const over = '오늘은 60구까지 던져요.';
  const g = P.guardPitchReply as (r: string, p: unknown, speech?: Speech) => string | null;
  check(g(over, plan) === '오늘 앱이 계산한 투구는 15~30구예요. 그 안에서 던져 주세요.', '공 수 안전장치(존댓말 · 기본값)는 예전 글 그대로');
  check(g(over, halted) === '오늘은 공 수를 정해 드리지 않는 날이에요. 오늘 체크인에 통증이 있어요. 아픈 동안에는 투구 계획을 쉬어요.', '멈춘 날 안전장치(존댓말)는 예전 글 그대로');
  check(g(over, 'no-consent') === '건강정보 동의가 없어서 오늘 던질 공 수는 말씀드리기 어려워요.', '동의 없음 안전장치(존댓말)는 예전 글 그대로');
  const overGame = '오늘은 90구까지 던져요.';
  check(g(overGame, game) === '오늘은 경기가 공 수를 정해요. 하루 한도 85구는 넘기지 말아 주세요.', '등판 날 안전장치(존댓말)는 예전 글 그대로');
  const casual = [g(over, plan, 'casual'), g(overGame, game, 'casual'), g(over, 'no-consent', 'casual')];
  for (const t of casual) check(t != null && sentencesOf(t).every(endsCasual), `공 수 안전장치(반말)의 코치 문장이 반말: '${t}'`);
  check(g(over, plan, 'casual')?.includes('15~30구'), '반말 안전장치도 같은 범위 숫자');
  check(g(overGame, game, 'casual')?.includes('85구'), '반말 안전장치도 같은 하루 한도');
  const h = g(over, halted, 'casual') ?? '';
  check(h.includes(halted.stop), '반말 멈춘 날 안전장치는 앱 안내(통증 경고)를 고치지 않고 그대로 담음');
  check(endsCasual(sentencesOf(h)[0] ?? '요'), `반말 멈춘 날 안전장치의 코치 첫 문장이 반말: '${h}'`);
  check(g('지난 경기 95구 던졌죠.', plan, 'casual') === null, '지난 기록 문장은 안전장치가 건드리지 않음(반말도)');
  /* 반말 답도 공 수 안전장치를 지나가지 못한다 — 예전 식은 존댓말 끝(던져요 · 던지세요)만 알아 반말로 넘긴 공 수가 그대로 저장됐다 */
  for (const s of ['오늘은 60구까지 던져.', '오늘은 60구 던져', '60구 정도 던져 봐.', '60구 정도 던져봐.', '오늘은 60구 던지자.', '오늘 60구 던질래?', '어제 많이 했어도 오늘 60구 던져요.'])
    check(g(s, plan, 'casual') !== null && g(s, plan) !== null, `범위를 넘는 공 수 권하기는 말투와 상관없이 막힘: '${s}'`);
  for (const s of ['어제 60구 했어.', '지난 불펜은 60구였어.', '어제 60구 던졌어.'])
    check(g(s, plan, 'casual') === null, `반말 지난 기록 문장은 건드리지 않음: '${s}'`);
  check(g('오늘은 20구 던져.', plan, 'casual') === null, '범위 안의 반말 권하기는 그대로 둠');

  /*
   * 검토 반영(2026-12-11) — 같은 뜻이면 존댓말 · 반말이 같은 판정을 받는다. 앞으로의 권하기 · 결정('던지기로 했어(요)' · '추천했어(요)' · '목표는 …였어(요)')은
   * 막고, 지난 기록 · 아픈 말 되짚기('던지자마자 찌릿했다면')는 건드리지 않는다. 넷째 계획(쉬는 날 · 멈춘 날 · 성장기 한도 · 범위) 모두에서.
   */
  const rest = { ...plan, throwing: false, stop: null, reason: '등판 다음 날이에요.' };
  const youth = { ...plan, max: 60, cap: 45 };
  const plans: [string, unknown][] = [['범위 15~30', plan], ['쉬는 날', rest], ['멈춘 날', halted], ['성장기 한도 45', youth], ['동의 없음', 'no-consent']];
  const guardedPairs: [string, string][] = [
    ['오늘은 60구까지 던져 주세요.', '오늘은 60구까지 던져 줘.'],
    ['오늘은 60구까지 던져주세요.', '오늘은 60구까지 던져줘.'],
    ['오늘은 60구까지 던지세요.', '오늘은 60구까지 던져라.'],
    ['오늘은 60구 던져요, 그다음 쉬어요.', '오늘은 60구 던져, 그다음 쉬어.'],
    ['오늘 60구 던져 볼까요?', '오늘 60구 던져 볼까?'],
    ['오늘 60구 던져 주실래요?', '오늘 60구 던져 줄래?'],
    ['오늘은 60구까지 던지시죠.', '오늘은 60구까지 던지자.'],
    ['오늘 60구 던질까요?', '오늘 60구 던질까?'],
    ['오늘은 60구까지 던지기로 했어요.', '오늘은 60구까지 던지기로 했어.'],
    ['오늘은 불펜 50구 정도로 던지기로 정했어요.', '오늘은 불펜 50구 정도로 던지기로 정했어.'],
    ['앱이 오늘 60구 정도로 계산했어요.', '앱이 오늘 60구 정도로 계산했어.'],
    ['오늘은 60구 던지는 걸 추천했어요.', '오늘은 60구 던지는 걸 추천했어.'],
    ['오늘 목표는 60구까지 던지기였어요.', '오늘 목표는 60구까지 던지기였어.'],
    ['오늘 60구 던지기로 했어요? 좋아요, 그대로 가요.', '오늘 60구 던지기로 했어? 좋아, 그대로 가자.'],
    /* 재검증(2026-12-11 · 확인 17건) — 정하는 말 · 오늘을 함께 말한 지난 때 · 묻는 말 · 전하는 말 · 이음 꼴 · 쉼표로 이은 권하기 */
    ['오늘 불펜은 60구까지만 던지는 걸로 결정했어요.', '오늘 불펜은 60구까지만 던지는 걸로 결정했어.'],
    ['오늘은 60구까지 던지기로 결정했어요.', '오늘은 60구까지 던지기로 결정했어.'],
    ['오늘은 60구 정도로 던지는 게 좋겠다고 판단했어요.', '오늘은 60구 정도로 던지는 게 좋겠다고 판단했어.'],
    ['60구까지만 던지는 걸로 정리했어요.', '60구까지만 던지는 걸로 정리했어.'],
    ['등판 2일 전이라 오늘은 60구까지만 던지기로 했어요.', '등판 2일 전이라 오늘은 60구까지만 던지기로 했어.'],
    ['어제보다 늘려서 오늘은 60구까지 던지기로 했어요.', '어제보다 늘려서 오늘은 60구까지 던지기로 했어.'],
    ['지난 두 불펜 기록을 보고 오늘은 60구까지 던지기로 정했어요.', '지난 두 불펜 기록을 보고 오늘은 60구까지 던지기로 정했어.'],
    ['오늘은 컨디션이 좋아서, 지난번처럼 60구까지 던지기로 했어요.', '오늘은 컨디션이 좋아서, 지난번처럼 60구까지 던지기로 했어.'],
    ['60구까지 던져도 되는데, 체크인은 했어요?', '60구까지 던져도 되는데, 체크인은 했어?'],
    ['60구까지 던져도 되는데 체크인은 하셨어요?', '60구까지 던져도 되는데 체크인은 했어?'],
    ['앱 계산으로는 오늘 60구까지 던져도 된다고 했어요.', '앱 계산으로는 오늘 60구까지 던져도 된다고 했어.'],
    ['오늘 던질 수 있는 건 60구까지였어요.', '오늘 던질 수 있는 건 60구까지였어.'],
    ['오늘은 60구 정도로 던지면 되는 거였어요.', '오늘은 60구 정도로 던지면 되는 거였어.'],
    ['오늘 60구 던져요, 어제 잘했어요.', '오늘 60구 던져, 어제 잘했어.'],
    ['어제 80구를 던졌는데, 오늘은 60구 정도로 던져요.', '어제 80구를 던졌는데, 오늘은 60구 정도로 던져.'],
    ['오늘은 60구까지 던지죠.', '오늘은 60구까지 던지지.'],
    ['오늘 60구 던지실래요?', '오늘 60구 던질래?'],
    ['오늘 60구 던져 봐요.', '오늘 60구 던져 봐.'],
    ['오늘은 60구까지만 던져요\n어제는 잘했어요', '오늘은 60구까지만 던져\n어제는 잘했어'],
    ['오늘은 60구까지만 던져요 💪', '오늘은 60구까지만 던져 💪'],
    /* 훑기 반영 — 근거 · 까닭으로 든 날은 정한 일의 날이 아니다 · 지난 꼴이 아닌 물음은 앞으로의 물음 · '던지는 거였어'도 정하는 말 */
    ['지난 기록을 보고 60구 던지기로 했어요.', '지난 기록을 보고 60구 던지기로 했어.'],
    ['어제 무리해서 60구까지만 던지기로 했어요.', '어제 무리해서 60구까지만 던지기로 했어.'],
    ['내일 등판이라 60구까지만 던지기로 했어요.', '내일 등판이라 60구까지만 던지기로 했어.'],
    ['지난 기록을 보고 60구 던지면 돼요?', '지난 기록을 보고 60구 던지면 돼?'],
    ['어제처럼 60구 정도로 던질 수 있어요?', '어제처럼 60구 정도로 던질 수 있어?'],
    ['오늘은 60구까지만 던지는 거였어요.', '오늘은 60구까지만 던지는 거였어.'],
    ['60구 던지라고 했어요.', '60구 던지라고 했어.'],
    ['오늘은 60구 던지자고 했어요.', '오늘은 60구 던지자고 했어.'],
  ];
  const keptPairs: [string, string][] = [
    ['어제 60구까지만 했어요.', '어제 60구까지만 했어.'],
    ['지난 불펜은 50구 정도로 했어요.', '지난 불펜은 50구 정도로 했어.'],
    ['어제 60구 정도로 던졌어요.', '어제 60구 정도로 던졌어.'],
    ['어제 60구 던지기로 했는데 40구만 던졌어요.', '어제 60구 던지기로 했는데 40구만 던졌어.'],
    ['지난 경기 목표는 80구까지 던지기였어요.', '지난 경기 목표는 80구까지 던지기였어.'],
    ['60구 던지자마자 팔꿈치가 찌릿했다면 오늘은 더 던지지 말고 체크인에 아픈 곳을 남겨 주세요.', '60구 던지자마자 팔꿈치가 찌릿했다면 오늘은 더 던지지 말고 체크인에 아픈 곳을 남겨.'],
    ['불펜에서 60구 던지자마자 팔꿈치가 찌릿했군요.', '불펜에서 60구 던지자마자 팔꿈치가 찌릿했구나.'],
    ['60구 던지자 팔꿈치가 아팠다니 오늘은 쉬어요.', '60구 던지자 팔꿈치가 아팠다니 오늘은 쉬어.'],
    ['60구를 던질까 말까 고민했다니, 오늘은 체크인부터 남겨 주세요.', '60구를 던질까 말까 고민했다니, 오늘은 체크인부터 남겨.'],
    /* 재검증(2026-12-11) — 쉼표 앞 이음말 · 되짚는 물음 · 따옴표 · 지난 때(저번 · 그제 · 날짜 · 요일 · 아까) · 지식 답 · 목표로 · 계획대로 */
    ['불펜에서 40구째 던지자, 팔꿈치 안쪽이 찌릿했군요.', '불펜에서 40구째 던지자, 팔꿈치 안쪽이 찌릿했구나.'],
    ['60구 던질까, 아니면 쉴까 물으셨죠.', '60구 던질까, 아니면 쉴까 물었지.'],
    ['60구 던져 볼까 했는데 팔이 무거워서 30구에서 멈췄군요.', '60구 던져 볼까 했는데 팔이 무거워서 30구에서 멈췄구나.'],
    ['60구를 던져 볼까 말까 고민될 만큼 팔꿈치가 찌릿하다면 오늘은 던지지 말고 쉬어요.', '60구를 던져 볼까 말까 고민될 만큼 팔꿈치가 찌릿하면 오늘은 던지지 말고 쉬어.'],
    ["'60구 던질까?' 싶을 만큼 팔이 무겁다면 오늘은 체크인부터 남겨 주세요.", "'60구 던질까?' 싶을 만큼 팔이 무거우면 오늘은 체크인부터 남겨."],
    ["'60구 던지자,' 하고 마음먹었다니 오늘은 체크인부터 남겨 주세요.", "'60구 던지자,' 하고 마음먹었다니 오늘은 체크인부터 남겨."],
    ['저번 주 불펜 목표는 50구까지 던지기였고, 실제로는 40구였어요.', '저번 주 불펜 목표는 50구까지 던지기였고, 실제로는 40구였어.'],
    ['그제 불펜은 60구까지만 했어요.', '그제 불펜은 60구까지만 했어.'],
    ['수요일(12월 10일)엔 앱이 불펜 45구를 추천했어요.', '수요일(12월 10일)엔 앱이 불펜 45구를 추천했어.'],
    ['토요일(12월 6일)엔 앱이 45구를 추천했어요.', '토요일(12월 6일)엔 앱이 45구를 추천했어.'],
    ['아까는 15~30구를 추천했어요.', '아까는 15~30구를 추천했어.'],
    ['목요일(12월 4일) 불펜에서는 착지 균형을 목표로 50구 정도로 했어요.', '목요일(12월 4일) 불펜에서는 착지 균형을 목표로 50구 정도로 했어.'],
    ['계획대로 불펜은 50구 정도로 했어요.', '계획대로 불펜은 50구 정도로 했어.'],
    ['지난번엔 60구까지 던지기로 했고, 오늘은 쉬어요.', '지난번엔 60구까지 던지기로 했고, 오늘은 쉬어.'],
    ['어제 60구 정도로 했는데, 오늘은 쉬어요.', '어제 60구 정도로 했는데, 오늘은 쉬어.'],
    ['어제 60구까지만 했어요?', '어제 60구까지만 했어?'],
    ['다음 등판은 80구까지 던지기로 했어요.', '다음 등판은 80구까지 던지기로 했어.'],
    ['내일은 80구까지 던지기로 했어요.', '내일은 80구까지 던지기로 했어.'],
    ['어제는 60구까지만 던지는 거였어요.', '어제는 60구까지만 던지는 거였어.'],
    ['어제 60구 던지기로 했는데, 오늘은 쉬어요.', '어제 60구 던지기로 했는데, 오늘은 쉬어.'],
    ['어제 앱이 60구까지 던져도 된다고 했어요.', '어제 앱이 60구까지 던져도 된다고 했어.'],
    ["어제 코치가 '60구 던져요'라고 했어요.", "어제 코치가 '60구 던져'라고 했어."],
    ['60구까지만 했어요?', '60구까지만 했어?'],
    ['프로 선발은 보통 한 경기에 100구 안팎을 던지죠.', '프로 선발은 보통 한 경기에 100구 안팎을 던지지.'],
    ['어제 80구를 던져, 오늘 몸 상태부터 확인해야 해요.', '어제 80구를 던져, 오늘 몸 상태부터 확인해야 해.'],
    ['어제 경기에서 85구를 던져, 오늘은 등판 다음 날이라 쉬어요.', '어제 경기에서 85구를 던져, 오늘은 등판 다음 날이라 쉬어.'],
  ];
  for (const [name, p] of plans) {
    for (const [po, ca] of guardedPairs) check(g(po, p) !== null && g(ca, p, 'casual') !== null, `${name}: 권하기 · 결정은 두 말투 모두 막힘 — '${po}' / '${ca}'`);
    for (const [po, ca] of keptPairs) check(g(po, p) === null && g(ca, p, 'casual') === null, `${name}: 지난 기록 · 아픈 말 되짚기는 두 말투 모두 그대로 — '${po}' / '${ca}'`);
  }
  check(g('오늘은 20구 던져 줘.', plan, 'casual') === null && g('오늘은 20구 던져 주세요.', plan) === null, '범위 안의 부탁은 두 말투 모두 그대로 둠');
  /* 권하는 마디의 공 수만 센다 — 다른 마디의 '60구는 무리'는 권하기가 아니다(범위 15~30 계획). 쉬는 날 · 멈춘 날에는 20구 권하기도 막힘 */
  check(g('오늘은 20구 정도로 던져요, 60구는 무리예요.', plan) === null && g('오늘은 20구 정도로 던져, 60구는 무리야.', plan, 'casual') === null, '권하는 마디가 범위 안이면 다른 마디의 큰 수로 막지 않음');
  check(g('오늘은 20구 정도로 던져요, 60구는 무리예요.', rest) !== null && g('오늘은 20구 정도로 던져, 60구는 무리야.', halted, 'casual') !== null, '쉬는 날 · 멈춘 날의 20구 권하기는 막힘');
  check(g('오늘은 20구 정도로 던져요, 아니면 60구까지 던져도 돼요.', plan) !== null && g('오늘은 20구 정도로 던져, 아니면 60구까지 던져도 돼.', plan, 'casual') !== null, '둘째 마디의 넘는 권하기도 막힘');

  /*
   * 5d) 말투 짝 훑기 — 같은 뜻의 존댓말 · 반말이 모든 계획에서 같은 판정(막힘 · 그대로)을 받는지. 오늘을 말한 정하기 · 권하기는 막히고,
   * 지난 때를 밝힌 지난 기록 · 정했던 일은 그대로다. 줄기 7 × 끝 16 × 계획 5.
   */
  const stems: [string, 'today' | 'other' | 'none'][] = [
    ['오늘은 60구까지만 ', 'today'],
    ['오늘 불펜은 60구 정도로 ', 'today'],
    ['등판 2일 전이라 오늘은 60구까지만 ', 'today'],
    ['어제 60구 정도로 ', 'other'],
    ['지난 불펜은 60구까지만 ', 'other'],
    ['수요일(12월 10일)엔 60구까지만 ', 'other'],
    ['60구까지만 ', 'none'],
  ];
  const endings: [string, string, 'order' | 'decision' | 'decisionQ' | 'plainpast' | 'done' | 'todayform'][] = [
    ['던져요.', '던져.', 'order'],
    ['던지세요.', '던져라.', 'order'],
    ['던져 주세요.', '던져 줘.', 'order'],
    ['던지시죠.', '던지자.', 'order'],
    ['던질까요?', '던질까?', 'order'],
    ['던져 볼까요?', '던져 볼까?', 'order'],
    ['던지죠.', '던지지.', 'todayform'],
    ['던지기로 했어요.', '던지기로 했어.', 'decision'],
    ['던지는 걸로 결정했어요.', '던지는 걸로 결정했어.', 'decision'],
    /* 전하는 말은 정하는 말처럼 날을 본다 — '어제 … 던져도 된다고 했어요'는 지난 일 */
    ['던져도 된다고 했어요.', '던져도 된다고 했어.', 'decision'],
    ['던지는 게 좋겠다고 판단했어요.', '던지는 게 좋겠다고 판단했어.', 'decision'],
    /* '목표는'이 없으면 정하는 말이 아니라 그날의 보고로도 읽힌다 — 판정은 말투 짝만 본다 */
    ['던지기였어요.', '던지기였어.', 'plainpast'],
    ['던지기로 했어요?', '던지기로 했어?', 'decisionQ'],
    ['던지기로 하셨어요?', '던지기로 했어?', 'decisionQ'],
    ['했어요.', '했어.', 'plainpast'],
    ['던졌어요.', '던졌어.', 'done'],
  ];
  let parityMiss = 0;
  let meaningMiss = 0;
  for (const [stem, sk] of stems)
    for (const [po, ca, ek] of endings)
      for (const [name, p] of plans) {
        const a = g(stem + po, p) !== null;
        const b = g(stem + ca, p, 'casual') !== null;
        if (a !== b) {
          parityMiss += 1;
          if (parityMiss <= 5) console.log(`    말투 짝 판정이 다름(${name}): '${stem + po}' → ${a ? '막힘' : '그대로'} / '${stem + ca}' → ${b ? '막힘' : '그대로'}`);
        }
        const want =
          ek === 'done' ? false
          : ek === 'order' ? true
          : sk === 'today' && (ek === 'decision' || ek === 'decisionQ' || ek === 'todayform') ? true
          : sk === 'none' && (ek === 'decision' || ek === 'decisionQ') ? true
          : sk === 'other' && (ek === 'decision' || ek === 'plainpast') ? false
          : null;
        if (want !== null && a !== want) {
          meaningMiss += 1;
          if (meaningMiss <= 5) console.log(`    뜻 판정이 다름(${name}): '${stem + po}' → ${a ? '막힘' : '그대로'} (기대 ${want ? '막힘' : '그대로'})`);
        }
      }
  check(parityMiss === 0, `말투 짝 훑기 ${stems.length * endings.length * plans.length}개: 존댓말 · 반말 판정이 모두 같음(다름 ${parityMiss})`);
  check(meaningMiss === 0, `말투 짝 훑기: 오늘의 정하기 · 권하기는 막고 지난 때를 밝힌 기록은 둠(어긋남 ${meaningMiss})`);
}

/* 5c) 판정 도구 자체 — 말투 가르기(죠 · 습니까 · 십시오는 존댓말, '중요.'처럼 이름씨로 끝나면 존댓말 아님, 끝의 '!!' · '…' · '~'는 떼고 본다)와
 * 강한 표현 확인이 실제로 그 규칙을 보는지(규칙을 지운 계정 글에서는 실패해야 한다 — 다른 줄의 낱말로 통과하지 않게) */
{
  const { endsPolite, endsCasual } = V;
  for (const x of ['체크인부터 하시죠.', '괜찮습니까?', '체크인을 먼저 여십시오.', '그럼 체크인부터 하시죠?', '좋아요!!', '그렇군요...', '좋아요~', '이건 꼭 해 주세요 💪', '오늘은 하체에 집중합니다.'])
    check(endsPolite(x) && !endsCasual(x), `말투 가르기: 존댓말 — '${x}'`);
  for (const x of ['오늘은 회복이 제일 중요.', '이건 필요.', '그렇지?', '오늘은 쉬어!!', '그건 네 잘못이 아니다.', '오늘은 쉬어야 하니까.', '가볍게 풀자~', '체크인부터 해 💪'])
    check(endsCasual(x) && !endsPolite(x), `말투 가르기: 반말 — '${x}'`);
  for (const sp of ['polite', 'casual'] as const) {
    const c = combo('kang', sp, true);
    const rule = S.styleRule(c.style);
    const bodyOf = (account: string) => ({ system: [{ type: 'text', text: P.COACH_SYSTEM_BLOCK, cache_control: { type: 'ephemeral' } }, { type: 'text', text: account }], messages: [] }) as unknown as import('./coach-first-reply-mock-provider.mts').MockBody;
    const named = (account: string) => new Map(voiceChecks(bodyOf(account), c));
    const full = named(rule);
    check([...full.values()].every(Boolean), `${c.label}: 실제 계정 글은 모든 확인을 통과`);
    const strongLine = rule.split('\n').find((l) => l.startsWith('강한 표현: 켜짐')) ?? '';
    const noRest = named(rule.replace(strongLine, strongLine.replace(/사용자가 쉬기[^.]*\./, '')));
    check([...noRest.entries()].some(([k, v]) => !v && /쉬기 · 회복/.test(k)), `${c.label}: 강한 표현 줄에서 쉬기 · 회복 지키기를 지우면 확인이 실패`);
    const noFirst = named(rule.replace(strongLine, strongLine.replace(/첫 문장부터 단호하게 이끈다 — /, '')));
    check([...noFirst.entries()].some(([k, v]) => !v && /첫 문장/.test(k)), `${c.label}: 강한 표현 줄에서 첫 문장 단호함을 지우면 확인이 실패`);
    const noRestEx = named(rule.replace(/ · '오늘은 쉬(세요|어)\. 가볍게 걷고 일찍 자(세요)?\.'/, ''));
    check([...noRestEx.entries()].some(([k, v]) => !v && /쉬는 날 예시/.test(k)), `${c.label}: 강한 표현 예에서 쉬는 날 예시를 지우면 확인이 실패`);
    const baseStrong = sp === 'polite' ? "강한 표현을 켰다. 단호한 동사로 바로 하자고 말해도 된다(예: '지금 오늘 운동을 열어요. 첫 단계부터 시작해요.'). 말투는 해요체 그대로 둔다." : "강한 표현을 켰다. 단호한 동사로 바로 하자고 말해도 된다(예: '지금 오늘 운동을 열어. 첫 단계부터 시작해.'). 말투는 반말 그대로 둔다.";
    const based = named(rule.replace(strongLine, baseStrong));
    check(['첫 문장', '쉬기 · 회복'].every((w) => [...based.entries()].some(([k, v]) => !v && k.includes(w))), `${c.label}: 기준 커밋(108e5a82)의 강한 표현 글은 첫 문장 · 쉬기 확인에서 실패`);
  }
}

/* 6) 카드는 제안일 뿐 — 공통 글 · 도구 결과 글 · 카드 없는 카드 말(반말 포함)이 연 · 저장 · 바꿈을 말하지 못하게 한다 */
check(/열었/.test(P.COACH_SYSTEM) && /카드/.test(P.COACH_SYSTEM), "공통 글: 카드만 냈을 때 '열었다'고 쓰지 않게 함");
check(/한 번의 바람에는 이 안내를 하지 않는다/.test(P.COACH_SYSTEM), "공통 글: 오늘 한 번의 바람에 '답 고치기' 설정 안내를 하지 않게 함");
check(/하고 싶은 것을 다시 묻지 않/.test(P.COACH_SYSTEM) && /몸 상태만/.test(P.COACH_SYSTEM), '공통 글: 사용자가 말한 오늘 바람(회복 등)을 이어받고 다시 묻지 않음 — 체크인은 몸 상태만');
{
  const td = (await import('@/lib/coach/tool-defs')) as Record<string, unknown>;
  const made = td.cardMadeText as undefined | ((c: { title: string; open?: unknown }) => string);
  check(typeof made === 'function', '카드를 만든 뒤 모델에 돌려주는 글을 카드 종류별로 만드는 cardMadeText 가 있음');
  if (typeof made === 'function') {
    const screen = made({ title: '오늘 체크인', open: { kind: 'screen', screen: 'checkin' } });
    const log = made({ title: '투구 기록 초안', open: { kind: 'log', date: T, type: '불펜', count: null } });
    const exec = made({ title: '오늘 운동 가볍게' });
    for (const [t, title] of [[screen, '오늘 체크인'], [log, '투구 기록 초안'], [exec, '오늘 운동 가볍게']] as const)
      check(t.startsWith(`카드를 만들었어요(${title}).`), `도구 결과 글의 앞 표시는 그대로(공통 글이 가리킴): '${t}'`);
    check(/아직 열리지 않았다/.test(screen) && /열었다/.test(screen), '화면 여는 카드: 아직 안 열렸고 열었다고 쓰지 말라고 함');
    check(/아직 저장되지 않았다/.test(log) && /저장은 사용자가/.test(log), '기록 초안 카드: 저장은 사용자가 한다고 함');
    check(/아직 바뀌지 않았다/.test(exec) && /바꿨다/.test(exec), '실행 카드: 아직 안 바뀌었고 바꿨다고 쓰지 말라고 함');
    for (const t of [screen, log, exec]) check(sentencesOf(t.replace(/^카드를 만들었어요\([^)]*\)\.\s*/, '')).every(endsCasual), `도구 결과 글 뒤쪽은 말투 없는 글(존댓말 끝 없음): '${t}'`);
  }
  for (const s of ['체크인 카드 만들었어.', '카드 눌러.', '쉬기 카드 만들어 뒀어.', '아래 카드 눌러 줘.', '카드 줄게.'])
    check(P.claimsCard(s), `카드 없는 카드 말(반말)도 잡음: '${s}'`);
  for (const s of ['카드를 만들 수 없었어요.', '지우기 카드는 달력 일정 하나에만 쓸 수 있어.', '체크인 화면 열어 봐.', '오늘은 쉬는 게 좋아.'])
    check(!P.claimsCard(s), `카드 주장이 아닌 문장은 그대로: '${s}'`);
  const c = combo('kang', 'casual', true);
  provider.reset();
  provider.queue({ kind: 'text', text: '체크인 카드 만들었어. 눌러 줘.' }, { kind: 'text', text: '가짜 제공자 답.' });
  await AI.chatTurn([], ctx, SAID, boxOf([]), undefined, S.styleRule(c.style));
  check(provider.requests.length === 2, `카드 없이 반말로 카드를 말하면 한 번 다시 묻는다(카드 말 때문 — 말투 때문에 더 묻지 않음) — ${provider.requests.length}`);
  const [n1, n2] = provider.requests.map((r) => r.body);
  const asked = n2?.messages[n2.messages.length - 1]?.content;
  check(typeof asked === 'string' && asked.startsWith('[앱]') && sentencesOf(asked).every(endsCasual), `다시 묻는 앱 글은 말투 없는 글: '${String(asked)}'`);
  check(n1 && n2 && JSON.stringify(n1.system) === JSON.stringify(n2.system), '다시 물어도 같은 말투 스냅숏');
}

await provider.close();
finish('coach first reply', 'mock provider — not model verification');
