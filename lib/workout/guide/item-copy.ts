/**
 * 첫 운동 가이드 — 항목(영상)별 짧은 설명(FIRST-EXERCISE-GUIDE r2). 순수 모듈.
 *
 * '어떤 운동인가요?' · '왜 하나요?'를 그 항목의 열쇠(운동 · 드릴 id — 공 크기 같은 변형도 따로) 그대로 찾는다. 이름 · 묶음 · 비슷한 항목의
 * 글은 쓰지 않는다. 글은 item-copy.json — 저장소 안의 승인된 원문 설명(근거 파일 · 줄을 줄마다 적었다)을 짧은 평서문으로 줄인 것이다.
 * 원문 설명(DB · 운동 영상 화면의 '수행 방법')은 그대로 둔다.
 *
 * 쓰는 규칙:
 *  - what(하는 동작) · observation(그 영상에서 볼 점)은 열쇠가 맞으면 쓴다 — 그 영상의 동작이라 목적과 상관없다.
 *  - why 는 드릴이면 그 영상의 1순위 목적(focusPoints[0])이 글을 쓴 목적과 같을 때만 쓴다. 다르면 목적 글(copy.ts)로 돌아간다 —
 *    다른 목적의 이유를 보이지 않는다. 글의 why 가 1순위 목적과 맞지 않아 비워 둔 줄(why null)도 목적 글을 쓴다. 운동은 목적을 따지지 않는다.
 *  - 검수 뒤 운영 설명이 바뀌었는데 최종 글이 저장소에 없거나 사용자 확인 대기인 항목은 missing 에 둔다(옛 글로 설명하지 않는다).
 *  - 없는 항목은 null — plan.ts 가 목적 · 분류 글(검증된 짧은 대체 글)을 쓴다. 이 목록은 전체 목록이 아니다(missing · 범위는 json 머리).
 */
import { FOCUS_POINTS } from '@/lib/exercise-meta';
import { guideKeyString, type GuideItemInput } from '@/lib/workout/guide/contract';
import data from '@/lib/workout/guide/item-copy.json' with { type: 'json' };

export type ItemCopy = {
  kind: 'exercise' | 'drill';
  id: string;
  title: string;
  what: string;
  /** 1순위 목적과 맞는 이유가 없으면 null(목적 글을 쓴다) */
  why: string | null;
  observation: string | null;
  /** 드릴: 글을 쓴 목적(그 영상의 1순위 목적). 모르면 null. 운동은 늘 null */
  purpose: string | null;
  /** 근거 — 저장소 안의 파일 · 줄(또는 id) */
  evidence: { file: string; anchor: string };
  /**
   * false: 저장소 분류의 1순위 목적과 이 영상의 원문 이유가 맞지 않는다(분류 · 글의 충돌 — 사람이 정할 일). 그동안 그 영상의 원문 이유는 쓰되
   * 목적 이름표는 붙이지 않는다(맞지 않는 이름표 밑에 다른 이유를 보이지 않게). 없으면 맞는 것으로 본다.
   */
  labelFits?: boolean;
};

export type ItemCopyMissing = { kind: 'exercise' | 'drill'; id: string; title: string; reason: string };

export type ItemCopyFile = {
  version: number;
  status: string;
  scope: string;
  items: ItemCopy[];
  missing: ItemCopyMissing[];
};

export const ITEM_COPY_FILE = data as ItemCopyFile;

/** 문장마다 평서문(…다.)으로 끝나는 짧은 글인가 — 요 · 니다 · 물음은 쓰지 않는다 */
export function plainSentences(t: unknown): boolean {
  if (typeof t !== 'string' || !t.trim() || /[?？]/.test(t)) return false;
  return t
    .trim()
    .split(/(?<=\.)\s+/)
    .every((x) => /다\.$/.test(x) && !/(니다|세요)\.$/.test(x));
}
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** 한 줄이 쓸 수 있는 모양인가 — 아니면 없는 것으로 본다(잘못된 글을 보이지 않는다) */
export function usableItemCopy(c: ItemCopy): boolean {
  if (!c || (c.kind !== 'exercise' && c.kind !== 'drill') || !nonEmpty(c.id) || !nonEmpty(c.title)) return false;
  const plain = plainSentences;
  if (!plain(c.what) || (c.why != null && !plain(c.why))) return false;
  if (c.observation != null && (!plain(c.observation) || !c.observation.trim().endsWith('본다.'))) return false;
  if (c.kind === 'exercise' && c.purpose != null) return false;
  if (c.purpose != null && !(FOCUS_POINTS as readonly string[]).includes(c.purpose)) return false;
  return !!c.evidence && nonEmpty(c.evidence.file) && nonEmpty(c.evidence.anchor);
}

const index = new Map<string, ItemCopy>();
for (const c of ITEM_COPY_FILE.items) if (usableItemCopy(c)) index.set(guideKeyString({ kind: c.kind, id: c.id }), c);

export type ItemCopyUse = {
  copy: ItemCopy;
  /** what · observation 은 늘 · why 는 목적이 맞을 때만 */
  why: string | null;
  observation: string | null;
};

/**
 * 그 항목의 설명. registry 는 시험용(없으면 item-copy.json). 열쇠가 다르면(다른 공 크기 · 다른 변형) 쓰지 않는다.
 */
export function itemCopyFor(item: GuideItemInput, registry?: readonly ItemCopy[]): ItemCopyUse | null {
  let c: ItemCopy | undefined;
  if (registry) c = registry.find((r) => usableItemCopy(r) && r.kind === item.key.kind && r.id === item.key.id);
  else c = index.get(guideKeyString(item.key));
  if (!c) return null;
  if (c.kind === 'drill') {
    const first = Array.isArray(item.focusPoints) ? item.focusPoints[0] : undefined;
    const known = typeof first === 'string' && (FOCUS_POINTS as readonly string[]).includes(first);
    /* 그 영상의 1순위 목적과 글의 목적이 같을 때만 이유를 쓴다. 영상의 목적을 모르면 글이 정한 목적을 따른다 */
    const fits = known ? c.purpose === first : true;
    return { copy: c, why: fits ? c.why : null, observation: c.observation };
  }
  return { copy: c, why: c.why, observation: c.observation };
}
