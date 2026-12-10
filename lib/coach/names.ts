import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import type { CoachId } from '@/lib/coach/style';

/**
 * 코치 이름 — 언어마다(2026-12-11, docs/work-orders/coach-final-dec11.md 3절이 정한 출시 기본값). 표시용이다: 코치를 가르는 값 · 중복 막기는
 * id(ai · kang · park · choi)만 쓴다. full 은 고르기 화면 · 대화 머리, short 는 작은 자리(성격이 담긴 이름 부분), a11y 는 화면 읽기,
 * reading 은 일본어 이름의 읽기(毅처럼 읽기가 여럿인 이름 — 고르기 카드의 보조 표기). blurb 는 고르기 화면의 한 줄(앱 문구 — 한국어는 격식체).
 * 지난 시안의 Joy · Sage · 理人은 쓰지 않는다(발주서 3절이 대신함).
 */
export type CoachNameSet = { full: string; short: string; a11y: string; blurb: string; reading?: string };

export const COACH_NAME: Record<CoachLocale, Record<CoachId, CoachNameSet>> = {
  ko: {
    ai: { full: 'AI 코치', short: 'AI 코치', a11y: 'AI 코치', blurb: '상황에 맞춰 다음 선택을 함께 정합니다.' },
    kang: { full: '김강단 코치', short: '강단', a11y: '김강단 코치', blurb: '망설일 때 지금 할 한 가지를 짚어 줍니다.' },
    park: { full: '박응원 코치', short: '응원', a11y: '박응원 코치', blurb: '기록에서 선수가 해낸 일을 짚어 줍니다.' },
    choi: { full: '최분석 코치', short: '분석', a11y: '최분석 코치', blurb: '기록에서 확인한 점과 더 살펴볼 점을 짚어 줍니다.' },
  },
  en: {
    ai: { full: 'Sinker AI Coach', short: 'AI Coach', a11y: 'Sinker AI Coach', blurb: 'Weigh your options and find your next step.' },
    kang: { full: 'Frank Davis', short: 'Frank', a11y: 'Coach Frank Davis', blurb: 'Get one clear next move when you’re stuck.' },
    park: { full: 'Hope Miller', short: 'Hope', a11y: 'Coach Hope Miller', blurb: 'Notice the work you might be overlooking.' },
    choi: { full: 'Scout Wilson', short: 'Scout', a11y: 'Coach Scout Wilson', blurb: 'See what your training log can tell you.' },
  },
  ja: {
    ai: { full: 'シンカーAIコーチ', short: 'AIコーチ', a11y: 'シンカーAIコーチ', blurb: '今の状況に合う一手を、一緒に考えます。' },
    kang: { full: '佐藤 毅', short: '毅', reading: 'さとう つよし', a11y: '佐藤 毅（さとう つよし）コーチ', blurb: '迷ったとき、今やることを一つに絞ります。' },
    park: { full: '田中 励', short: '励', reading: 'たなか れい', a11y: '田中 励（たなか れい）コーチ', blurb: '自分では見落としがちな頑張りを拾います。' },
    choi: { full: '山本 考太', short: '考太', reading: 'やまもと こうた', a11y: '山本 考太（やまもと こうた）コーチ', blurb: '記録から分かることと、次に確かめたいことを整理します。' },
  },
};

/** 그 언어의 코치 이름 — 모르는 언어는 한국어 */
export const coachName = (id: CoachId, locale: unknown): CoachNameSet => COACH_NAME[isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE][id];
