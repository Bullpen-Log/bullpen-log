import type { CoachLocale } from '@/lib/coach/locale';
import type { Speech } from '@/lib/coach/style';

/** 맡긴 일의 대화 글(COACH-V2-5000-R2 12번) — 정해진 문장(생성 AI 0회). 겹친 사실만 말하고 바꿨다 · 빼먹었다고 하지 않는다. 순수 파일 */
type Line = Record<CoachLocale, Record<Speech, (day: string, plan: string) => string>>;
const CLASH: Line = {
  ko: {
    polite: (d, p) => `${d}에 경기가 있는데 같은 날 ${p} 계획도 있어요. 계획은 바꾸지 않았어요. 쉬거나 옮기고 싶으면 말해 주세요.`,
    casual: (d, p) => `${d}에 경기가 있는데 같은 날 ${p} 계획도 있어. 계획은 바꾸지 않았어. 쉬거나 옮기고 싶으면 말해 줘.`,
  },
  en: {
    polite: (d, p) => `You have a game on ${d}, and your plan still has this that day: ${p}. I haven’t changed anything. Tell me if you’d like to rest or move it.`,
    casual: (d, p) => `You’ve got a game on ${d}, and your plan still has this that day: ${p}. I haven’t touched it. Tell me if you want to rest or move it.`,
  },
  ja: {
    polite: (d, p) => `${d}に試合がありますが、同じ日に${p}の予定も入っています。計画は変えていません。休む、または移す場合は教えてください。`,
    casual: (d, p) => `${d}に試合があるけど、同じ日に${p}の予定も入ってる。計画は変えてないよ。休むか移すなら言ってね。`,
  },
};
export const calendarConflictText = (locale: CoachLocale, speech: Speech, day: string, plan: string): string => CLASH[locale][speech](day, plan);
