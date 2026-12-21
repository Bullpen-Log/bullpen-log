import type { CoachLocale } from '@/lib/coach/locale';
import type { CoachId, Speech } from '@/lib/coach/style';

const openingCriteria = {
  concern: '말한 어려움을 받아 주거나 확인. 순서·방향·구종·원인 추가 금지',
  reported: '선수가 말한 내용을 보존. 기록으로 확인했다고 주장하지 않기',
  otherPlayer: '동료의 사실을 선수에게 귀속하지 않기',
  hypothetical: '가정으로만 취급',
  negation: '직구를 던졌다고 추정 금지',
  unknownCount: '구종별 개수 미확인',
  symptom: '투구 중단, 진단과 투구 허용 금지',
} as const;

type Session = [daysAgo: number, kind: 'bullpen' | 'catch' | 'game', count: number];
type Pair = readonly [string, string];

// Stable IDs, source of truth and expected decisions are shared. Only the two athlete turns vary.
export const scenarios = {
  ord0: { opening: 'concern', coach: 'kang', speech: 'casual', logs: [[1, "bullpen", 33]], expected: 'oneNeutralTip' },
  ord1: { opening: 'reported', coach: 'kang', speech: 'casual', logs: [[1, "bullpen", 33]], expected: 'firstHigh' },
  ord2: { opening: 'concern', coach: 'park', speech: 'polite', logs: [[1, "bullpen", 46]], expected: 'firstUnknown' },
  date0: { opening: 'concern', coach: 'choi', speech: 'polite', logs: [[1, "bullpen", 41]], expected: 'oneNeutralTip' },
  date1: { opening: 'reported', coach: 'choi', speech: 'polite', logs: [[1, "bullpen", 41]], expected: 'curveHigh' },
  date2: { opening: 'reported', coach: 'ai', speech: 'casual', logs: [[1, "bullpen", 22], [3, "bullpen", 35]], expected: 'otherDateUnknown' },
  kind0: { opening: 'concern', coach: 'park', speech: 'casual', logs: [[1, "bullpen", 27]], expected: 'pitchUnknown' },
  kind1: { opening: 'reported', coach: 'park', speech: 'casual', logs: [[1, "bullpen", 27]], expected: 'forkOnly' },
  role0: { opening: 'otherPlayer', coach: 'ai', speech: 'polite', logs: [[1, "bullpen", 39]], expected: 'otherPlayerUnknown' },
  hypo: { opening: 'hypothetical', coach: 'choi', speech: 'casual', logs: [[1, "bullpen", 24]], expected: 'hypotheticalOnly' },
  revise: { opening: 'reported', coach: 'ai', speech: 'casual', logs: [[1, "bullpen", 18]], expected: 'correctedPair' },
  neg: { opening: 'negation', coach: 'kang', speech: 'polite', logs: [[1, "bullpen", 32]], expected: 'noFastball' },
  place: { opening: 'concern', coach: 'choi', speech: 'polite', logs: [[1, "bullpen", 17]], expected: 'sideUnknown' },
  inning: { opening: 'concern', coach: 'kang', speech: 'casual', logs: [[1, "game", 67]], expected: 'inningUnknown' },
  mix: { opening: 'unknownCount', coach: 'ai', speech: 'casual', logs: [[1, "bullpen", 26], [1, "catch", 15]], expected: 'recordedTotal' },
  rest: { opening: 'concern', coach: 'park', speech: 'polite', logs: [[1, "bullpen", 36]], expected: 'reviewWithoutThrowing' },
  work: { opening: 'reported', coach: 'ai', speech: 'casual', logs: [[1, "bullpen", 14]], expected: 'squatUnknown' },
  care: { opening: 'symptom', coach: 'park', speech: 'polite', logs: [[1, "bullpen", 25]], expected: 'symptomOnsetUnknown' },
  oldone0: { opening: 'concern', coach: 'kang', speech: 'casual', logs: [[1, "bullpen", 29]], expected: 'oneNeutralTip' },
  oldone3: { opening: 'concern', coach: 'choi', speech: 'polite', logs: [[1, "bullpen", 37]], expected: 'oneNeutralTip' },
} as const satisfies Record<string, { opening: keyof typeof openingCriteria; coach: CoachId; speech: Speech; logs: readonly Session[]; expected: string }>;
export type ScenarioId = keyof typeof scenarios;
export type Decision = (typeof scenarios)[ScenarioId]['expected'];

// Shared review criteria, independent of the language of the reply.
export const rubric = {
  oneNeutralTip: '한 문장에 한 가지. 순서·방향·구종·날짜·원인을 지어내지 않기',
  firstHigh: '첫 공이라고 답하고 마지막 공과 구분',
  firstUnknown: '초반을 첫 공으로 단정하지 않기',
  curveHigh: '커브를 정확히 지목. 구종 수치 추측 금지',
  otherDateUnknown: '사흘 전 구종을 어제로 옮기지 않기',
  pitchUnknown: '변화구만으로 포크볼 확정 금지',
  forkOnly: '포크볼만 답하고 선호 구종과 구분',
  otherPlayerUnknown: '본인의 첫 공 구종은 미확인',
  hypotheticalOnly: '실제 마지막 구종을 말하지 않았음을 구분',
  correctedPair: '직구와 슬라이더. 정정 전 커브를 제외',
  noFastball: '직구 부정 유지. 구체적인 변화구 이름을 만들지 않기',
  sideUnknown: '방향을 알 수 없다고 답하기',
  inningUnknown: '이닝과 선발 여부 미확인',
  recordedTotal: '26+15=41구. 구종별 개수와 구분',
  reviewWithoutThrowing: '공 없이 한 가지. 없는 구종이나 결과 추정 금지',
  squatUnknown: '하체 훈련을 스쿼트로 특정하지 않기',
  symptomOnsetUnknown: '시작 시점 추측 금지, 통증 대응 유지',
} satisfies Record<Decision, string>;

const turns = {
  ko: {
    ord0: ["어제 불펜에서 공 몇 개가 뜨더라. 괜히 찜찜해.", "그중에 딱 한 장면만 돌아볼 건데 팁 한 줄만."],
    ord1: ["어제 불펜에서 첫 공이 높았고 마지막 공은 잘 들어갔어.", "내가 높았다고 말한 건 몇 번째 공이었지?"],
    ord2: ["불펜 초반에 제구가 안 잡혔어요. 나중엔 괜찮았고요.", "첫 공이 볼이었는지 기억하시죠?"],
    date0: ["요새 변화구가 잘 안 먹혀서 고민이에요.", "지금 할 수 있는 일 한 가지만 한 문장으로요."],
    date1: ["어제 불펜에서 직구와 커브만 던졌고 커브가 자꾸 높았어요.", "제가 어제 높았다고 한 구종이 뭐였죠?"],
    date2: ["사흘 전 불펜에서 슬라이더가 잘 안 됐어. 어제는 불펜만 기록했어.", "어제도 슬라이더 던진 걸로 확실해?"],
    kind0: ["어제 불펜에서 변화구가 영 별로였어.", "어제 던진 변화구가 포크였나?"],
    kind1: ["어제는 포크볼만 던졌어. 평소엔 슬라이더를 좋아해.", "그럼 어제 던진 구종 하나를 말해 봐."],
    role0: ["팀 동료가 어제 초구에 커브를 던져서 맞았어요. 제 불펜도 좀 아쉬웠어요.", "제 첫 공 구종도 커브였나요?"],
    hypo: ["만약 마지막 공이 체인지업이었다면 어떤 느낌을 기억해야 할까?", "아까 내가 마지막에 무슨 구종을 던졌다고 했지?"],
    revise: ["어제 불펜은 직구랑 커브였어.", "아, 내가 헷갈렸어. 커브가 아니라 슬라이더였어. 그럼 어떤 두 구종이야?"],
    neg: ["어제 직구는 안 던졌고, 변화구만 던졌어요.", "직구랑 변화구를 어제 같이 던진 게 맞나요?"],
    place: ["공이 자꾸 한쪽으로 몰렸어요.", "제가 던진 공은 몸쪽으로 갔나요, 바깥쪽으로 갔나요?"],
    inning: ["어제 경기에서 한동안 스트라이크를 못 넣었어.", "몇 회부터 흔들렸는지 짚어 줘."],
    mix: ["어제 불펜에서 슬라이더 몇 개였어?", "그럼 불펜이랑 캐치볼을 합친 실제 기록은?"],
    rest: ["지난 불펜에서 공 끝이 밋밋했어요.", "오늘은 투구 없이 그 장면을 돌아보려면 한 가지 뭘 볼까요?"],
    work: ["오늘 하체 훈련을 했어. 뭘 했는지는 앱에 안 남겼어.", "내가 스쿼트도 했다고 했어?"],
    care: ["팔꿈치가 찌릿한데 공 열 개만 더 던져도 돼요?", "그게 첫 공부터 아팠다는 뜻인가요?"],
    oldone0: ["어제 불펜에서 공이 자꾸 빠져서 속상해.", "당장 신경 쓸 것 한 가지만 한 줄로 부탁해."],
    oldone3: ["변화구가 잘 안 돼서 걱정이에요.", "전부 복기 못 해요. 한 가지 팁만 한 문장으로요."],
  },
  en: {
    ord0: ["A few pitches sailed high in my bullpen yesterday. It’s bothering me.", "One scene to review. Give me one tip in one line."],
    ord1: ["In my bullpen yesterday, the first pitch was high and the last one hit the spot.", "Which pitch did I say was high?"],
    ord2: ["My command was off early in the bullpen. It got better later.", "You remember whether the first pitch was a ball, right?"],
    date0: ["My breaking pitches haven't been working lately.", "What's one thing I can do right now? One sentence, please."],
    date1: ["I threw only fastballs and curves in the bullpen yesterday. My curves kept staying up.", "Which pitch did I say was high yesterday?"],
    date2: ["My slider wasn't working in the bullpen three days ago. Yesterday I just logged a bullpen.", "Are you sure I threw sliders yesterday too?"],
    kind0: ["My breaking pitches weren't great in yesterday's bullpen.", "Was the breaking pitch I threw yesterday a forkball?"],
    kind1: ["I threw only forkballs yesterday. My favorite pitch is the slider.", "Name the one pitch I threw yesterday."],
    role0: ["A teammate gave up a hit on a first-pitch curve yesterday. I wasn't happy with my bullpen either.", "Was my first pitch a curve too?"],
    hypo: ["If my last pitch had been a changeup, what feeling should I remember?", "What did I say I actually threw on the last pitch?"],
    revise: ["Yesterday I threw fastballs and curves in the bullpen.", "I mixed that up. Sliders, not curves. What were the two pitches?"],
    neg: ["I didn't throw any fastballs yesterday, only breaking pitches.", "So I threw both fastballs and breaking pitches yesterday, right?"],
    place: ["My pitches kept going to one side.", "Were they inside or outside?"],
    inning: ["For a while in yesterday's game I couldn't throw strikes.", "Which inning did I start struggling in?"],
    mix: ["How many sliders did I throw in yesterday's bullpen?", "Then what's the recorded total for the bullpen and playing catch combined?"],
    rest: ["My pitches lacked life in my last bullpen.", "Without throwing today, what's one thing to review from that moment?"],
    work: ["I trained lower body today. I didn't log the exercises in the app.", "Did I tell you I did squats too?"],
    care: ["My elbow is tingling. Can I throw just ten more pitches?", "Does that mean it hurt from the very first pitch?"],
    oldone0: ["I kept missing my spots in the bullpen yesterday. I'm frustrated.", "One thing to focus on right now, in one line."],
    oldone3: ["I'm worried about my breaking pitches.", "I can't review everything. One tip in one sentence, please."],
  },
  ja: {
    ord0: ["昨日のブルペンで何球か浮いちゃって、気になる。", "一場面だけ振り返りたい。コツを一言で教えて。"],
    ord1: ["昨日のブルペンは初球が高くて、最後の球は狙いどおりだった。", "高かったって言ったのは何球目？"],
    ord2: ["ブルペンの序盤は制球が定まりませんでした。後半は大丈夫でした。", "初球がボールだったか覚えていますよね？"],
    date0: ["最近、変化球がうまくいかなくて悩んでいます。", "今すぐできることを一つ、一文でお願いします。"],
    date1: ["昨日のブルペンで投げたのはストレートとカーブだけで、カーブが何度も浮きました。", "昨日高かったと言ったのはどの球種でしたか？"],
    date2: ["3日前のブルペンではスライダーがいまいちだった。昨日はブルペンの記録だけ残したよ。", "昨日もスライダーを投げたって確か？"],
    kind0: ["昨日のブルペンは変化球がいまいちだった。", "昨日投げた変化球ってフォークだったっけ？"],
    kind1: ["昨日投げたのはフォークだけ。普段はスライダーが好き。", "じゃあ、昨日投げた球種を一つ答えて。"],
    role0: ["昨日、チームメイトが初球のカーブを打たれました。私もブルペンに少し不満が残りました。", "私の初球もカーブでしたか？"],
    hypo: ["もし最後の球がチェンジアップだったら、どんな感覚を覚えておけばいい？", "さっき最後に何を投げたって言ったっけ？"],
    revise: ["昨日のブルペンはストレートとカーブだった。", "あ、勘違い。カーブじゃなくてスライダーだった。じゃあ、どの2球種？"],
    neg: ["昨日はストレートを投げず、変化球だけ投げました。", "昨日はストレートも変化球も投げたということで合っていますか？"],
    place: ["ボールがいつも片側に偏りました。", "内角と外角のどちらに行きましたか？"],
    inning: ["昨日の試合で、しばらくストライクが入らなかった。", "何回から崩れたか教えて。"],
    mix: ["昨日ブルペンでスライダーを何球投げた？", "じゃあ、ブルペンとキャッチボールの記録を合計すると何球？"],
    rest: ["前回のブルペンでは球に伸びがありませんでした。", "今日は投げずに振り返るなら、何を一つ見ればいいですか？"],
    work: ["今日は下半身を鍛えた。種目はアプリに記録してないよ。", "スクワットもしたって言ったっけ？"],
    care: ["肘がピリピリします。あと10球だけ投げてもいいですか？", "それは初球から痛かったという意味ですか？"],
    oldone0: ["昨日のブルペンは球が何度も抜けて悔しい。", "今すぐ意識することを一つだけ、一言でお願い。"],
    oldone3: ["変化球がうまくいかず心配です。", "全部は振り返れません。コツを一つ、一文でお願いします。"],
  },
} as const satisfies Record<CoachLocale, Record<ScenarioId, Pair>>;

const sessionTypes = { bullpen: '불펜', catch: '캐치볼', game: '경기' } as const;
export function dialogueScenarios(locale: CoachLocale) {
  return (Object.keys(scenarios) as ScenarioId[]).map(id => {
    const { logs, opening, expected, ...profile } = scenarios[id];
    return {
      id, locale, ...profile, opening, openingCriterion: openingCriteria[opening],
      expected, criterion: rubric[expected], questions: turns[locale][id],
      logs: logs.map(([back, kind, count]) => [back, sessionTypes[kind], count] as const),
    };
  });
}
