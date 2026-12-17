import type { SelectorQuery } from '@/lib/mechanics/drill-selector';

/**
 * 목적 · 장비로 찾기에서 고른 값 — 이 앱을 켜 둔 동안만(서버 · 폰 저장소에 쓰지 않는다). 상세에 다녀와도 그대로,
 * 로그아웃(parts.resetLibraryItems)이면 지운다 — 앞사람의 장비가 남지 않게.
 */
let saved: SelectorQuery | null = null;
let mode: 'browse' | 'pick' = 'browse';
export const pickerQuery = () => saved;
export const savePickerQuery = (q: SelectorQuery) => {
  saved = q;
};
export const libraryMode = () => mode;
export const saveLibraryMode = (m: 'browse' | 'pick') => {
  mode = m;
};
export const resetPickerState = () => {
  saved = null;
  mode = 'browse';
};
