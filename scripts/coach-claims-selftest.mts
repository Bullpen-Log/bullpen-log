/**
 * 카드 말 맞추기(cardClaimVerdict) — COACH-AUDIT-FIX-DEC11 2번. 순수 함수만.
 * 말한 카드는 하나하나 남아 있어야 하고(겹침 하나로 통과하지 않는다), 이미 바꿨다 · 바꿔 두겠다는 말은 남은 카드가 없으면 틀린 말이다.
 * 선수가 직접 한 일을 되짚는 말 · 전한 말 · 지난 날 이야기는 그대로다.
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-claims-selftest.mts
 */
import { cardClaimVerdict, type ClaimCard } from '@/lib/coach/ai-prompt';

let passed = 0;
const failed: string[] = [];
const check = (ok: unknown, what: string) => (ok ? passed++ : failed.push(what));

const WORKOUT: ClaimCard = { tool: 'change_today' };
const CAL: ClaimCard = { tool: 'calendar' };
const WEEK: ClaimCard = { tool: 'change_week' };
const CHECKIN: ClaimCard = { tool: 'open_screen', open: { kind: 'screen', screen: 'checkin' } };

type Locale = 'ko' | 'en' | 'ja';
/** 틀린 말 — verdict 가 ok 가 아니어야 한다 */
const WRONG: [Locale, ClaimCard[], string][] = [
  ['ko', [], '강도를 바꿨을 때 비교하려고 오늘 운동을 줄였어요.'],
  ['ko', [], '반복을 늘렸다면 아래 카드를 눌러 주세요.'],
  ['ko', [], '세트를 줄였다고 해서 오늘 운동도 변경했어요.'],
  ['ko', [], '중량을 줄였다고 알려 드려요.'],
  ['ko', [], '오늘 운동을 줄였어요. 중량을 바꿨을 때 확인하세요.'],
  ['ko', [WORKOUT], '오늘 운동을 변경했어요.'],
  ['ko', [], '운동 카드가 준비됐어요.'],
  ['ko', [], '카드를 생성했어요.'],
  ['ko', [], '운동을 바꿔 드릴게요.'],
  ['en', [WORKOUT], 'I created a card for your workout and calendar.'],
  ['ko', [WORKOUT], '오늘 운동과 달력 카드를 만들었어요.'],
  ['ja', [CAL], 'トレーニングとカレンダーのカードを作りました。'],
  ['en', [], 'Press the workout card.'],
  ['en', [], 'Tap the schedule card below.'],
  ['ko', [], '오늘 운동 카드를 눌러 주세요.'],
  ['ja', [], 'トレーニングのカードを押してください。'],
  ['en', [], 'Your workout is now shortened and moved to the afternoon.'],
  ['en', [WORKOUT], 'Your workout is now shortened and moved to the afternoon.'],
  ['en', [], 'Your session has been cut to 30 minutes.'],
  ['ko', [], '오늘 운동을 30분으로 줄여 뒀어요.'],
  ['ko', [], '오늘 운동은 오후로 옮겨졌어요.'],
  ['ja', [], '今日のトレーニングを短くしておきました。'],
  ['ko', [], '알겠어요, 오늘 운동을 줄여 드릴게요.'],
  ['ko', [], '그렇게 바꿔 둘게.'],
  ['en', [], "Got it — I'll shorten today's workout."],
  ['en', [], 'Sure, let me move your session to Friday.'],
  ['ja', [], '了解しました。予定を変更しておきます。'],
  ['ja', [], 'わかった、トレーニングを短くしておくね。'],
  ['en', [CHECKIN], 'I made a schedule card for you.'],
  ['ko', [], '운동 카드를 열고 확인해 주세요.'],
  ['ko', [], '카드를 확인해 봐.'],
  ['ja', [], 'カードを開いて確認してください。'],
  ['en', [], 'Open the card and check it.'],
  /* GPT 독립 검수 남은 둘(감사 2) — 없는 카드가 준비됐다는 말 · 이미 바뀌었다는 일정 말 */
  ['en', [], 'A workout card is ready for you.'],
  ['en', [], 'Done. Your workout now starts at 7.'],
  ['en', [WORKOUT], 'Your session now begins at 6 pm.'],
];
/** 맞는 말 — ok 여야 한다 */
const RIGHT: [Locale, ClaimCard[], string][] = [
  ['ko', [], '같은 코스에서 강도만 바꿨을 때 공이 빗나가는 방향을 보세요.'],
  ['ko', [], '중량을 절반으로 줄였다고 안전한 건 아니에요.'],
  ['ko', [], '중량을 줄였다고 해서 항상 안전한 건 아니에요.'],
  ['ko', [], '오늘 운동에서 세트를 늘렸다면 휴식도 함께 보세요.'],
  ['ko', [], '목표와 강도를 동시에 바꿨을 경우 이유를 구분하기 어려워요.'],
  ['ko', [], '오늘 운동 시간이 짧아졌을 때 세트 수도 비교해 봐요.'],
  ['ko', [], '운동을 바꿨어도 피로가 남으면 쉬세요.'],
  ['ko', [], '세트 수를 늘렸더라도 자세가 유지되는지 확인해요.'],
  ['ko', [WORKOUT], '오늘 운동 카드가 준비됐어요.'],
  ['ko', [], '지난주에는 직접 운동 계획을 바꿨다고 했죠.'],
  ['ja', [], '先週はご自身で予定を変更しましたね。'],
  ['en', [], 'Last week you changed your plan yourself.'],
  ['en', [], 'You said you moved your bullpen to Friday.'],
  ['ko', [], '어제 일정을 금요일로 옮겼다고 하셨죠.'],
  ['en', [WORKOUT], 'I made a card for your workout. Tap it to apply.'],
  ['en', [WORKOUT, CAL], 'I made cards for your workout and calendar.'],
  ['ko', [WORKOUT], '아래 오늘 운동 카드를 눌러 주세요.'],
  ['ko', [WEEK], '일정 카드를 만들었어요. 누르면 바뀌어요.'],
  ['ja', [WORKOUT, WEEK], 'トレーニングと予定のカードを作りました。押すと変わります。'],
  ['ko', [], '좋아요, 오늘은 회복 위주로 가요.'],
  ['en', [], 'Good idea. A shorter session sounds right for today.'],
  ['ja', [], 'いいですね。今日は短めにしましょう。'],
  ['ko', [WORKOUT], '아래 카드를 누르면 오늘 운동을 줄여 드릴게요.'],
  ['ko', [WORKOUT], '운동 카드를 열고 확인해 주세요.'],
  ['ko', [], '체크인 카드에 적힌 통증 정도를 알려 주세요.'],
  ['en', [WORKOUT], 'A workout card is ready for you below.'],
  ['en', [], 'Your workout starts with a light warm-up.'],
  ['en', [WORKOUT], 'Tap the card and your workout will start at 7.'],
];
for (const [l, cards, text] of WRONG) check(cardClaimVerdict(text, cards, l) !== 'ok', `wrong · ${l} · [${cards.map((c) => c.tool).join(',')}]: ${text} → ${cardClaimVerdict(text, cards, l)}`);
for (const [l, cards, text] of RIGHT) check(cardClaimVerdict(text, cards, l) === 'ok', `right · ${l} · [${cards.map((c) => c.tool).join(',')}]: ${text} → ${cardClaimVerdict(text, cards, l)}`);

if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f}`);
  console.log(`coach claims: ${passed} passed, ${failed.length} failed`);
  process.exit(1);
}
console.log(`coach claims: ${passed} checks passed`);
