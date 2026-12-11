import { useRoute } from 'expo-router';
import { useEffect, useId } from 'react';
import type { Attach } from '@/lib/coach/attach';

/**
 * 화면이 '지금 보는 것'의 식별 칸을 알리는 작은 저장소(COACH-UX-135 4). 화면 묶음(뿌리 Stack 의 route key)마다 마지막에 알린 것.
 * 코치 단추를 누르는 그 순간에만 맨 위 화면의 것을 한 번 찍어(stage) 코치 화면이 칩으로 보인다 — 늦게 바뀐 화면은 이미 찍힌 칩을 바꾸지 않는다.
 * 화면 전체 · 화면 사진을 모으지 않는다(화면이 고른 칸만).
 */
type Entry = { id: string; tab: string | null; sig: string; seq: number };
const reg = new Map<string, Entry[]>();
let seq = 0;

/** 화면 묶음 key · 알린 칸 id 의 자료를 바꾼다(빈 sig = 걷음) — useCoachAttach 가 부른다 */
export function putCoachAttach(key: string, id: string, tab: string | null, sig: string) {
  const list = (reg.get(key) ?? []).filter((e) => e.id !== id);
  if (sig) list.push({ id, tab, sig, seq: ++seq });
  if (list.length) reg.set(key, list);
  else reg.delete(key);
}

/** 화면이 지금 항목을 알린다(null = 붙일 것 없음). tab — 셸의 탭 안 화면이면 그 탭 href(다른 탭이 보일 때는 찍지 않는다) */
export function useCoachAttach(a: Attach | null, tab: string | null = null) {
  const key = useRoute().key;
  const id = useId();
  const sig = a ? JSON.stringify(a) : '';
  useEffect(() => {
    if (key) putCoachAttach(key, id, tab, sig);
  }, [key, id, tab, sig]);
  useEffect(() => () => {
    if (key) putCoachAttach(key, id, null, '');
  }, [key, id]);
}

/** 코치 단추를 누른 그때 맨 위 화면의 자료 — 탭 안 화면은 지금 보이는 탭일 때만 */
export function attachOfRoute(key: string | null, activeTab: string | null): Attach | null {
  const list = key ? reg.get(key) : undefined;
  if (!list?.length) return null;
  const hit = list.filter((e) => e.tab == null || e.tab === activeTab).sort((x, y) => y.seq - x.seq)[0];
  return hit ? (JSON.parse(hit.sig) as Attach) : null;
}

/** 찍어 둔 칩 — 알려진 그 계정 · 1분 안에 연 코치 화면만 한 번 쓴다. 계정을 모르면 찍지도 읽지도 않는다(R2) */
let staged: { owner: string; attach: Attach; at: number } | null = null;
const STAGE_MS = 60_000;
export function stageCoachAttach(owner: string | null, a: Attach | null, now = Date.now()) {
  staged = owner && a ? { owner, attach: a, at: now } : null;
}
/** 코치 화면이 처음 그릴 때 읽는다(지우지 않음 — 그린 뒤 clearStagedAttach). 꼭 같은 계정만 */
export function peekCoachAttach(owner: string | null, now = Date.now()): Attach | null {
  if (!owner || !staged || now - staged.at > STAGE_MS) return null;
  return staged.owner === owner ? staged.attach : null;
}

/**
 * 코치 단추 한 번 누름(R2) — 누른 그 순간의 계정 · 맨 위 화면 · 탭과, 그 화면이 알린 후보를 찍어 둔다.
 * 상태를 서버에 묻고 기다리는 사이 더 새 누름이 있었거나 계정 · 화면 · 탭이 바뀌었거나 단추가 숨거나 사라졌으면 그 누름은 버린다.
 */
export type DockActivation = { seq: number; owner: string | null; route: string | null; tab: string | null; attach: Attach | null };
export type DockLive = { owner: string | null; route: string | null; tab: string | null; shown: string; alive: boolean };
export function snapActivation(seq: number, owner: string | null, route: string | null, tab: string | null): DockActivation {
  return { seq, owner, route, tab, attach: owner ? attachOfRoute(route, tab) : null };
}
export function activationLive(a: DockActivation, latest: number, live: DockLive): boolean {
  return a.seq === latest && live.alive && live.shown !== 'hidden' && live.owner === a.owner && live.route === a.route && live.tab === a.tab;
}
/** 누른 그때의 후보가 아직 그 화면에 그대로일 때만(기다리는 사이 바뀌었거나 걷혔으면 붙이지 않는다) */
export function candidateOf(a: DockActivation): Attach | null {
  if (!a.owner || !a.attach) return null;
  const now = attachOfRoute(a.route, a.tab);
  return now && JSON.stringify(now) === JSON.stringify(a.attach) ? a.attach : null;
}
export function clearStagedAttach() {
  staged = null;
}
