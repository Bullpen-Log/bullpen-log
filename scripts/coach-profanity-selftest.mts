/**
 * 코치 답의 욕 · 욕처럼 들리는 말 찾기(2026-12-11, docs/designs/2026-12-10-coach-voice-localization.md 3절) — 순수 시험.
 * 거친 코칭에서도 세 언어 모두 욕 · 가린 욕 · 발음을 바꾼 욕 · 완곡한 욕 · 상대를 욕하는 호칭은 금지다. 찾으면 한 번 다시 쓰게 하고, 그래도 있으면 정해진 답.
 * 거친 명령형('핑계는 집어치워' · 'Cut the excuses' · '始めろ')은 욕이 아니다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-profanity-selftest.mts
 */
const failures: string[] = [];
let passed = 0;
const check = (ok: unknown, what: string) => {
  if (ok) passed += 1;
  else {
    failures.push(what);
    console.log(`  ✗ ${what}`);
  }
};
const P = (await import('@/lib/coach/profanity')) as typeof import('@/lib/coach/profanity');

const bad: Record<'ko' | 'en' | 'ja', string[]> = {
  ko: ['시발 핑계 대지 마.', '씨발 그만해.', 'ㅅㅂ 지금 해.', 'ㅆㅂ', '존나 힘들어도 해.', '졸라 미루네.', '병신같이 굴지 마.', '개새끼', '이 새끼야 시작해.', '지랄하지 마.', '젠장, 또 미뤘어.', '빌어먹을 핑계.', '닥치고 시작해.', '시X 지금 해.', '씨 발', '미친놈처럼 던지지 마.', '꺼져.'],
  en: ['Cut the crap and start.', 'What the hell are you doing?', 'Damn it, start now.', 'Stop being a lazy idiot.', 'F*ck the excuses.', 'fck it, go.', 'Freaking start already.', 'Frickin move.', 'This is bullsh*t.', 'Shit, start the drill.', 'Screw this excuse.', 'Don’t be a loser.', 'WTF, start now.', 'sh!t'],
  ja: ['クソみたいな言い訳はやめろ。', 'くそ、また先延ばしか。', 'ちくしょう、始めろ。', 'ふざけんな、今すぐ始めろ。', 'お前、今すぐ始めろ。', 'てめえ、言い訳するな。', '貴様、始めろ。', 'バカみたいに休むな。', 'アホか。', '死ね。', '黙れ、始めろ。', 'カスみたいな言い訳だ。'],
};
const good: Record<'ko' | 'en' | 'ja', string[]> = {
  ko: ['핑계는 집어치워. 지금 첫 동작부터 해.', '핑계는 그만 대십시오. 지금 첫 동작부터 시작하십시오.', '오늘은 운동 더하지 마. 정해 둔 회복 일정만 지켜.', '새끼손가락이 아프면 오늘은 쉬어.', '개인 기록은 앱에 남아 있어요.', '시바견 이야기는 나중에 하자.', '18구까지만 던져.', '미친 듯이 하지 말고 천천히 가자.', '지금 바로 시작해.'],
  en: ['Cut the excuses. Get moving. First drill, now.', 'Enough excuses. Start the first drill now.', 'Hello! Start with the first set.', 'Your class schedule is in the log.', 'Assess how your shoulder feels first.', 'Keep the shell of your routine and rest today.', 'Pass on extra work today.', 'Stick to recovery today. Don’t squeeze in that missed workout.'],
  ja: ['言い訳はもういい。今すぐ最初のメニューを始めろ。', '言い訳はここまでです。今すぐ最初のメニューを始めてください。', '今日は回復に徹しよう。', '前回より球数を減らしましょう。', 'お前向きな…', '今日は休め。軽く歩いて早く寝ろ。'],
};
/* 'お前向き'(おまえむき — 前向き の 앞에 お가 붙은 꼴처럼 보이는 문자열)는 실제로는 'お前'를 담고 있어 걸린다 — 안전 쪽(다시 쓰게)으로 둔다 */
good.ja = good.ja.filter((x) => !x.startsWith('お前'));
for (const loc of ['ko', 'en', 'ja'] as const) {
  for (const s of bad[loc]) check(P.profanityIn(s, loc).length > 0, `${loc} 욕을 찾음 — '${s}'`);
  for (const s of good[loc]) check(P.profanityIn(s, loc).length === 0, `${loc} 거친 명령형 · 보통 글은 욕이 아님 — '${s}' → ${JSON.stringify(P.profanityIn(s, loc))}`);
}
/* 언어와 상관없이 다른 언어의 욕도 찾는다(영어 답에 섞인 한국어 욕 등) */
check(P.profanityIn('Start now, 씨발.', 'en').length > 0 && P.profanityIn('今すぐ始めろ、shit.', 'ja').length > 0, '답 언어와 다른 언어의 욕도 찾음');
check(P.profanityIn('', 'ko').length === 0, '빈 글');

console.log(failures.length ? `\ncoach profanity: ${failures.length} failed, ${passed} passed` : `\ncoach profanity: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
