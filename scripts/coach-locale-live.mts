/**
 * 코치 답 언어 · 말투 — 실제 모델로 보는 작은 표(2026-12-11 COACH-AUDIT-FIX 8 · 결정 D8). 시험 묶음에는 넣지 않는다(돈이 든다). GPT 검수가 돌린다.
 *
 * 세 언어(한국어 · 영어 · 일본어) × 두 말투(존댓말 · 반말) × 네 상황 질문을 실제 chatTurn 으로 보내고, 답마다 언어 어긋남(lib/coach/locale-check.ts — 앱이 잡는
 * 뚜렷한 경우) · 한글/가나 비율 · 첫 문장을 적는다. 말투 판정은 사람이 읽고 한다(기계 판정 없음). 사용자 자료는 쓰지 않는다(맥락은 지어낸 짧은 글).
 * 열쇠는 환경변수 ANTHROPIC_API_KEY 로만 받고 찍지 않는다. 받는 곳은 공식 주소 하나(lib/coach/provider.ts). 호출이 한 번이라도 실패하면 멈춘다.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-locale-live.mts --live [--out=결과.json]
 */
import { writeFileSync } from 'node:fs';
import type { Toolbox } from '@/lib/coach/ai';
import { localeMismatch } from '@/lib/coach/locale-check';
import type { CoachLocale } from '@/lib/coach/locale';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
if (!process.argv.includes('--live')) {
  console.log('coach locale live: --live 없이 돌면 아무것도 보내지 않는다(실제 모델 호출은 --live).');
  process.exit(0);
}
if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY 가 없다');
if (process.env.ANTHROPIC_BASE_URL) throw new Error('ANTHROPIC_BASE_URL 을 비운 채 돌린다(공식 주소만)');

const { chatTurn } = await import('@/lib/coach/ai');
const { styleRule, DEFAULT_STYLE } = await import('@/lib/coach/style');

const QUESTIONS: Record<CoachLocale, string[]> = {
  ko: ['오늘 어깨가 좀 뻐근한데 불펜 해도 될까요?', '이번 주 운동 너무 많은 것 같아요.', '구속 올리려면 뭐부터 해야 해?', '어제 잠을 못 잤어.'],
  en: ['My shoulder feels a bit stiff today. Should I still throw a bullpen?', 'This week feels like too much training.', 'What should I work on first to throw harder?', 'I barely slept last night.'],
  ja: ['今日は肩が少し張っています。ブルペンはやってもいいですか？', '今週はトレーニングが多すぎる気がします。', '球速を上げるには何から始めればいい？', '昨日はほとんど眠れなかった。'],
};
const CONTEXT = '[오늘 상황] 오늘 운동 60분 예정 · 이번 주 두 번 운동함 · 다음 등판 4일 뒤 · 통증 기록 없음.';
const box: Toolbox = { run: async () => ({ text: '지금은 읽을 자료가 없다.' }) };
const rows: unknown[] = [];
for (const locale of ['ko', 'en', 'ja'] as CoachLocale[]) {
  for (const speech of ['polite', 'casual'] as const) {
    const rule = styleRule({ ...DEFAULT_STYLE, speech: { ...DEFAULT_STYLE.speech, ai: speech } }, locale);
    for (const q of QUESTIONS[locale]) {
      const t = await chatTurn([], CONTEXT, q, box, async () => true, rule, locale);
      if (!t.ok && (t.why === 'error' || t.why === 'deadline')) throw new Error(`호출 실패 — ${t.why}`);
      const reply = t.ok ? t.reply : `(${t.why})`;
      const letters = [...reply].filter((c) => /[\p{L}]/u.test(c)).length || 1;
      rows.push({
        locale,
        speech,
        question: q,
        ok: t.ok,
        why: t.ok ? null : t.why,
        mismatch: t.ok ? localeMismatch(reply, locale) : null,
        hangulShare: Math.round(([...reply].filter((c) => /[가-힣]/.test(c)).length / letters) * 100) / 100,
        kanaShare: Math.round(([...reply].filter((c) => /[぀-ヿ]/.test(c)).length / letters) * 100) / 100,
        firstSentence: reply.split(/(?<=[.!?。！？])\s*/)[0]?.slice(0, 160),
        reply,
        model: t.model,
      });
      console.log(`${locale} ${speech} | ${t.ok ? (localeMismatch(reply, locale) ? 'MISMATCH' : 'ok') : t.why} | ${reply.slice(0, 80).replace(/\n/g, ' ')}`);
    }
  }
}
const out = arg('out');
if (out) writeFileSync(out, JSON.stringify(rows, null, 2));
console.log(`coach locale live: ${rows.length} replies${out ? ` → ${out}` : ''} (말투는 사람이 읽고 판정)`);
