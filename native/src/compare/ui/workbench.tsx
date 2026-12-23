import { useCoachAttach } from '~/coach/attach-store';
import { compareAttachOf } from '~/coach/attach-model';
import * as Haptics from 'expo-haptics';
import { Stack, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, BackHandler, Keyboard, LayoutAnimation, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MyVideoItem } from '@/lib/my-videos';
import { applyEdit, COLORS, historyOf, SCENE_TOL, visibleList, type Annotation, type Geometry, type History } from '~/compare/annotations';
import {
  activePair,
  addNote,
  editNote,
  editPairTrim,
  fitLoop,
  makeId,
  memoOf,
  ownedPathsOf,
  pairOf,
  presentOf,
  rename,
  setActive,
  setPresent,
  sourceOf,
  startPairAtBeginning,
  swapActive,
  updatePair,
  updateSource,
  type AnchorSemantic,
  type ComparisonDocument,
  type NewSource,
  type NoteRef,
  type PairState,
} from '~/compare/doc';
import { IDENTITY_VIEW, type ViewTransform } from '~/compare/geometry';
import { overlayLayerMaps, planImmersive, type DisplayMode, type SplitShape, type StageView } from '~/compare/immersive/geometry';
import { COMPARE_BLACK } from '~/compare/immersive/palette';
import { layerOpacity, setOpacity as setPresentOpacity, setView as setPresentView, type Presentation } from '~/compare/immersive/presentation';
import { CHROME_SHOWN, chromeA11y, chromeReduce, chromeTransitionMs, type ChromeEvent, type ChromeState } from '~/compare/immersive/visibility';
import { createAutosaver, SAVE_LABEL, type SaveState } from '~/compare/storage';
import { applyPick, beginPick, type PickChoice, type PickSlot } from '~/compare/source-pick';
import { compareDrafts, compareOwner, compareStorage, deleteComparison, discardImported, holdPaths, refreshRecent, releaseHold, saveReference, useCompareStore } from '~/compare/store';
import { draftKey } from '~/compare/note-drafts';
import { FS_MAX, fsOf, iconW, inspChrome, inspectorBudget, keyboardOverlap, planEditor, textBtnW, textW } from '~/compare/fit';
import { anchorAtFrame, clock, normalizeFacts, offsetRange, rateLabel, stepFrom, stepInfo, trimmedRange, type RelRange } from '~/compare/timing';
import { phaseLabel, isBusy } from '~/compare/transport';
import type { DrawTool } from '~/compare/ui/annotation-layer';
import { JogWheel } from '~/compare/ui/jog-wheel';
import { NoteEditor } from '~/compare/ui/note-editor';
import { Pane, type PaneBadge, type PaneDraw, type SideInfo, type SideKey } from '~/compare/ui/pane';
import { DRAW_TOOLS, TextSheet } from '~/compare/ui/panels';
import { SourcePicker } from '~/compare/ui/source-picker';
import { SpeedRail } from '~/compare/ui/speed-rail';
import { useVideoGlass, VideoGlass } from '~/compare/ui/video-glass';
import { ToolBar, type ToolItem } from '~/compare/ui/tool-bar';
import { TrimControl } from '~/compare/ui/trim-control';
import { Timeline, type TimelineMarker } from '~/compare/ui/timeline';
import { useCompareTransport } from '~/compare/ui/transport-hook';
import { IconBtn, Inspector, rowOf, Seg, segRowOf, TextBtn, type IRow } from '~/compare/ui/workspace-parts';
import { backStep, closeInspector, INITIAL_UI, openContext, toggleInspector, type Inspector as InspectorName, type ToolContext, type WorkspaceUi } from '~/compare/workspace-context';
import { sideDock } from '~/compare/workspace-layout';
import { CONTROL, RADIUS, SPACE, TYPE, withAlpha } from '~/lib/ui';
import { DOCK } from '~/coach/dock-model';
import { useCoachDockSlot } from '~/coach/dock-store';
import { useChoiceMenu, type Choice } from '~/compare/ui/choice-menu';
import { useComparePalette } from '~/compare/ui/compare-palette';
import { showAppAlert } from '~/shell/app-dialog';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { navBack, navCompare, navOpenPick, navPickNext, navRestore, navStart, navSwipeOk, relText, type CompareNav } from '~/videos/compare-math';
import { startPickUi } from '~/videos/filters';
import { pickStart } from '~/videos/pick-scope';
import { OverlayAdjust } from '~/compare/ui/overlay-adjust';
import { Scrubber, playerCall } from '~/videos/player-parts';
import { useMyVideos } from '~/videos/store';
import { videoDateText } from '~/videos/text';

/**
 * 투구 영상 분석(2026-11-02 — 설계 docs/designs/sinker-pitch-video-workbench-plan.md). 한 문서(compare/doc.ts)를 고치며 자동으로 저장한다.
 * 단계: 고르기(pick) → 비교(compare). B 가 없으면 한 영상 보기(single).
 * 싱크(2026-12-21 단순화 — 김민 승인): 고리가 풀리면 영상마다 조그로 옮기고, 고리를 누르면 지금 두 장면끼리 묶는다. 묶이면 공통 조그 · 함께 재생.
 * 뒤로 길은 compare-math 의 nav*(셀프테스트가 고리 없음을 본다). 짝 상태(기준 · 보기 · 반복)는 문서에 남아 B 를 바꿨다 돌아오면 그대로다.
 *
 * 한 화면(2026-11-02 — docs/designs/sinker-pitch-video-single-screen-plan.md, UI01~UI12): 화면은 굴리지 않는다.
 * 머리(44) · 영상 무대(남는 자리 전부) · 타임라인 · 재생 줄 · 도구 줄이 늘 같은 자리. 도구는 도구 줄을 바꾸거나 무대 위 작은 창 하나(쪽 넘기기)로.
 */

/**
 * 저장할 만한 문서인가(한 영상 정책 — F02 · F08):
 *  - 두 영상 이상 · 그림 · 메모 · 장면 표시가 있으면 저장한다.
 *  - 사진 앱 · 촬영에서 가져온 영상(앱 안 복사본)이 있으면 한 영상이어도 저장한다 — 안 남기면 가져온 것이 사라지고 복사본만 남는다.
 *  - 내 영상 · 기록의 한 영상을 잠깐 본 것만은 남기지 않는다(최근 목록이 지저분해지지 않게 — 그 영상은 원래 자리에 그대로 있다).
 */
export const worthSaving = (d: ComparisonDocument) =>
  d.sources.length >= 2 || d.annotations.length > 0 || d.notes.length > 0 || d.sources.some((s) => s.owned || Object.keys(s.events).length > 0);

/** 이 문서가 다시 열 때 돌아갈 자리 — 짝이면 상대 자리, 한 영상이면 그 영상의 마지막 자리 */
export const restoreTargetOf = (d: ComparisonDocument): number => {
  const p = activePair(d);
  if (p) return p.rel;
  return sourceOf(d, d.active.a)?.lastTime ?? 0;
};
export const pairKeyOf = (d: ComparisonDocument) => `${d.active.a}|${d.active.b ?? ''}`;
/**
 * 복원 단계(F02) — 짝(또는 한 영상)마다: waiting(재생기 준비 · 옮긴 뒤 두 재생기 확인 기다림) → done | failed.
 * done 이 되기 전에는 지금 자리를 문서에 쓰지 않는다(아직 0 에 있는 재생기 자리로 저장된 자리를 덮지 않게).
 * 사용자가 직접 옮기거나 재생하면 그 순간부터 done(사용자가 정한 자리가 이긴다).
 */
export type RestorePhase = 'waiting' | 'done' | 'failed';
export type RestoreState = { key: string; target: number; phase: RestorePhase; nonce: number };

export function sourceFromItem(v: MyVideoItem | null, path: string, label?: string | null): NewSource {
  return {
    path,
    origin: v?.logs.length ? 'log' : 'myVideos',
    owned: false,
    label: label ?? (v ? videoDateText(v.date) : null),
    date: v?.date ?? null,
    facts: v?.durationSec ? normalizeFacts({ durationSec: v.durationSec }) : null,
    sessionType: v?.logs[0]?.type ?? null,
  };
}

const nowIso = () => new Date().toISOString();
const PLAYER_INSET = 8;
const PLAYER_HEIGHT = CONTROL.height;
/* 그리기 — 색 셋을 눌러 돌린다 · 굵기는 하나 */
const DRAW_COLORS: readonly string[] = COLORS.slice(0, 3);
const STROKE = 3;
export function Workbench({
  initial,
  start,
  onExit,
  exitIsBack,
  pitchOnly = false,
  fromList = false,
}: {
  initial: ComparisonDocument;
  start: 'pick' | 'compare';
  onExit: () => void;
  exitIsBack: boolean;
  /** 투구 탭에서 연 비교 — 영상을 바꿔 고를 때도 투구 촬영본만 */
  pitchOnly?: boolean;
  /** 투구 탭의 내 영상에서 이어졌다 — 처음 바꿔 고를 때 그 목록의 찾는 조건으로(아니면 빈 조건) */
  fromList?: boolean;
}) {
  const c = useComparePalette();
  const openMenu = useChoiceMenu();
  const screenFocused = useIsFocused();
  const inset = useSafeAreaInsets();
  const { width: winW, height: winH, fontScale } = useWindowDimensions();
  const { items } = useMyVideos();
  const { owner, references } = useCompareStore();
  const itemOf = useCallback((p: string | null) => (p ? (items?.find((v) => v.path === p) ?? null) : null), [items]);

  /* ---- 문서 · 자동 저장 ---- */
  const [doc, setDocState] = useState(initial);
  const docRef = useRef(doc);
  const [save, setSave] = useState<SaveState>(initial.revision > 0 ? 'saved' : 'idle');
  /* 그림 편집 기록 — 문서의 annotations 와 늘 같은 값(고칠 때 둘 다) */
  const [history, setHistory] = useState<History>(() => historyOf(initial.annotations));
  const [restore, setRestore] = useState<RestoreState>(() => ({ key: pairKeyOf(initial), target: restoreTargetOf(initial), phase: 'waiting', nonce: 0 }));
  const [saver] = useState(() =>
    createAutosaver(
      (d) => {
        const st = compareStorage();
        return st && compareOwner() === d.ownerId ? st.save(d) : Promise.resolve({ ok: false as const, reason: 'owner' as const });
      },
      {
        onState: (s) => setSave(s),
        onSaved: () => {
          everSaved.current = true;
          void refreshRecent();
        },
        onConflict: (cur) => {
          /* 다른 곳에서 바뀌었다 — 이 판은 사본으로 남기고 새 판을 받아들인다(둘 다 잃지 않게) */
          const mine = docRef.current;
          const st = compareStorage();
          if (st) void st.save({ ...mine, id: makeId('c'), revision: 0, title: `${mine.title} (충돌 사본)`.slice(0, 40), sources: mine.sources.map((s) => ({ ...s, owned: false })) }).then(() => refreshRecent());
          docRef.current = cur;
          setDocState(cur);
          setHistory(historyOf(cur.annotations));
          setRestore((r) => ({ key: pairKeyOf(cur), target: restoreTargetOf(cur), phase: 'waiting', nonce: r.nonce + 1 }));
          saverRef.current?.base(cur.revision);
          toast('다른 곳에서 바뀐 비교라 새 판을 열고, 고친 것은 사본으로 남겼어요.', 'info');
        },
      }
    )
  );
  const saverRef = useRef(saver);
  const everSaved = useRef(initial.revision > 0);
  const holdKey = `wb:${initial.id}`;
  useEffect(() => {
    saver.base(initial.revision);
    if (initial.revision === 0 && initial.active.b && initial.ownerId && compareOwner() === initial.ownerId) saver.schedule(initial);
    /*
     * 떠날 때 남은 것을 바로 쓴다(멈추지는 않는다 — 개발 모드의 두 번 붙이기에서도 저장이 이어지게).
     * 다 쓴 뒤 이 화면이 붙들던 경로를 놓는다. 한 번도 저장되지 않은 문서(로그인 확인 전에 닫음 · 저장 실패)의 가져온 복사본은 정리한다.
     */
    return () =>
      void saver.flush().finally(() => {
        releaseHold(holdKey);
        if (!everSaved.current) void discardImported(ownedPathsOf(docRef.current));
      });
  }, [saver, initial, holdKey]);
  /* 이 화면의 문서가 쓰는 영상 경로를 붙든다 — 아직 파일에 안 적힌 고침이어도 다른 비교를 지울 때 지워지지 않게(F01) */
  const pathKey = doc.sources.map((x) => x.path).join('|');
  const holdNow = useEffectEvent(() => {
    holdPaths(holdKey, docRef.current.sources.map((x) => x.path));
  });
  useEffect(() => holdNow(), [pathKey]);
  /* 로그인한 사람을 늦게 알았으면 주인으로 — 다른 사람으로 바뀌면 저장을 멈춘다 */
  const adoptOwner = useEffectEvent((o: string | null) => {
    const d = docRef.current;
    if (!d.ownerId && o) edit({ ...d, ownerId: o });
    else if (d.ownerId && o !== d.ownerId) saver.stop();
  });
  useEffect(() => adoptOwner(owner), [owner]);
  /* 앱이 뒤로 가면 바로 저장 */
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && void saver.flush());
    return () => sub.remove();
  }, [saver]);

  function edit(next: ComparisonDocument) {
    const d = { ...next, updatedAt: nowIso() };
    docRef.current = d;
    setDocState(d);
    if (d.ownerId && worthSaving(d)) saver.schedule(d);
  }

  const aSrc = sourceOf(doc, doc.active.a);
  const bSrc = sourceOf(doc, doc.active.b);
  const pair = activePair(doc);
  const aPath = aSrc?.path ?? '';
  const bPath = bSrc?.path ?? null;
  const marks = pair?.anchors ?? { a: null, b: null };
  const semantic: AnchorSemantic = pair?.semantic ?? 'start';
  const pairKey = pairKeyOf(doc);
  /* 싱크를 푼 짝(그 짝 열쇠) — 화면에서만. 다시 묶을 때 문서에 쓴다(풀기만 하고 나가면 문서는 그대로) */
  const [unlockedPair, setUnlockedPair] = useState<string | null>(null);
  const rate = doc.transport.rate;
  const glass = useVideoGlass();
  const transportRef = useRef<ComponentRef<typeof View>>(null);
  const speedTrigger = useRef<ComponentRef<typeof Pressable>>(null);
  const [dockH, setDockH] = useState(PLAYER_HEIGHT + 52);
  const [speedBox, setSpeedBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  /* ---- 단계 ---- */
  const [nav, setNav] = useState<CompareNav>(() => (start === 'compare' ? navCompare(navStart(true)) : navStart(false)));
  const stage = nav.stage;
  const single = stage !== 'pick' && !bSrc;
  /* 다시 맞추기 · B 고르기 전의 짝 — 취소하면 기준 · 자리 · 반복 · 보기를 그대로 되돌린다 */
  const [snap, setSnap] = useState<{ a: string; b: string; marks: { a: number | null; b: number | null }; semantic: AnchorSemantic; rel: number; loop: PairState['loop']; views: PairState['views'] } | null>(null);
  /* 영상 고르기 — 어느 칸을(B 더하기 · A/B 바꾸기 · 다시 잇기) */
  const [pickTarget, setPickTarget] = useState<{ slot: PickSlot; relink: string | null }>({ slot: 'b', relink: null });
  const [pickOpened, setPickOpened] = useState(start !== 'pick');
  const [missing, setMissing] = useState<ReadonlySet<string>>(() => new Set());
  const [focus, setFocus] = useState<SideKey>('a');
  /* 보이는 시각 — 처음엔 저장된 자리(복원이 끝나면 재생기 값으로 바뀐다) */
  const [times, setTimes] = useState(() => {
    const p = activePair(initial);
    if (!p) return { a: sourceOf(initial, initial.active.a)?.lastTime ?? 0, b: 0 };
    return { a: (p.anchors.a ?? 0) + (p.anchors.a != null ? p.rel : 0), b: (p.anchors.b ?? 0) + (p.anchors.b != null ? p.rel : 0) };
  });
  /* 도구 하나 · 작은 창 하나(UI05~UI08 — compare/workspace-context.ts) */
  const [ui, setUi] = useState<WorkspaceUi>(INITIAL_UI);
  const [sheet, setSheet] = useState<null | { kind: 'title' }>(null);

  /* ---- 두 칸 정보 ---- */
  const [sides, setSides] = useState<{ a: SideInfo | null; b: SideInfo | null }>({ a: null, b: null });
  const infoA = useCallback((s: SideInfo | null) => setSides((x) => ({ ...x, a: s })), []);
  const infoB = useCallback((s: SideInfo | null) => setSides((x) => ({ ...x, b: s })), []);
  const pa = sides.a?.player ?? null;
  const pb = bSrc ? (sides.b?.player ?? null) : null;
  const readyA = !!sides.a?.ready;
  const readyB = !!bSrc && !!sides.b?.ready;
  const errA = sides.a?.error ?? null;
  const errB = bSrc ? (sides.b?.error ?? null) : null;
  /* 다시 받아도 안 생기는 영상은 고르기에서 막는다 */
  const goneKey = `${errA && (errA.kind === 'missing' || errA.kind === 'gone') ? aPath : ''}|${errB && (errB.kind === 'missing' || errB.kind === 'gone') ? bPath : ''}`;
  const [seenGone, setSeenGone] = useState('');
  if (goneKey !== seenGone) {
    setSeenGone(goneKey);
    const add = goneKey.split('|').filter((x) => !!x && !missing.has(x));
    if (add.length) setMissing(new Set([...missing, ...add]));
  }
  /* 재생기가 알린 사실(장면 수 · 길이 · 크기)을 문서에 — 다음에 열 때도 구간 시간을 셈한다. 슬로모션 여부는 재생기가 몰라 모름 그대로 */
  const factKey = `${doc.active.a}:${sides.a?.duration ?? ''}:${sides.a?.fps ?? ''}:${sides.a?.aspect ?? ''}|${doc.active.b}:${sides.b?.duration ?? ''}:${sides.b?.fps ?? ''}:${sides.b?.aspect ?? ''}`;
  const syncFacts = useEffectEvent(() => {
    let d = docRef.current;
    let changed = false;
    for (const [src, info] of [
      [aSrc, sides.a],
      [bSrc, sides.b],
    ] as const) {
      if (!src || !info?.ready) continue;
      const f = src.facts ?? normalizeFacts(null);
      const next = normalizeFacts({ ...f, durationSec: info.duration ?? f.durationSec, nominalFps: info.fps ?? f.nominalFps, displayAspect: info.aspect ?? f.displayAspect, codec: info.codec ?? f.codec, width: info.width ?? f.width, height: info.height ?? f.height });
      if (JSON.stringify(next) !== JSON.stringify(src.facts)) {
        d = updateSource(d, src.id, { facts: next });
        changed = true;
      }
    }
    if (changed) edit(d);
  });
  useEffect(() => syncFacts(), [factKey]);

  /* ---- 시간 축 ---- */
  const ra = trimmedRange(sides.a?.duration ?? aSrc?.facts?.durationSec ?? null, pair?.trims.a ?? null);
  const rb = trimmedRange(sides.b?.duration ?? bSrc?.facts?.durationSec ?? null, pair?.trims.b ?? null);
  /*
   * 묶임: 두 기준 장면이 있고 풀지 않은 짝 — 함께 재생 · 공통 조그 · 타임라인.
   * 풀림: 새 비교 · 예전 '시작점 기준' 문서 · 고리를 푼 동안 — 영상마다 조그로 옮기고 고리로 묶는다.
   */
  const locked = !single && !!pair && semantic !== 'start' && marks.a != null && marks.b != null && unlockedPair !== pairKey;
  const jogging = !single && !locked;
  const ma = single ? 0 : locked ? marks.a : null;
  const mb = single ? null : locked ? marks.b : null;
  const range: RelRange | null = single ? (ra ? { min: ra.start, max: ra.end } : null) : locked ? offsetRange(marks.a, marks.b, ra, rb) : null;
  /* 반복 구간은 상대 시각 — 지금 공통 구간과 겹치는 만큼만(뜻이 바뀐 반복은 없음으로) */
  const loopSpan = fitLoop(pair?.loop ?? null, range);
  const loop = loopSpan ? { min: loopSpan.start, max: loopSpan.end } : null;
  const trimming = ui.inspector === 'trim';
  const canSync = !trimming && stage === 'compare' && (single || locked) && readyA && (single || readyB) && !!range && ma != null;
  const transport = useCompareTransport({
    pa,
    pb,
    clock: canSync && range && ma != null ? { ma, mb, range, loop, normalized: null } : null,
    rate,
    enabled: canSync,
    onTimes: setTimes,
  });
  const phase = transport.state.phase;
  const rel = ma != null && range ? Math.min(range.max, Math.max(range.min, times.a - ma)) : 0;

  /* ---- 복원(F02) — 짝이 바뀌면(B 바꿈 · A·B 바꿈 · 차례로 보기) 그 짝의 자리로 다시 ---- */
  if (restore.key !== pairKey) setRestore({ key: pairKey, target: restoreTargetOf(doc), phase: 'waiting', nonce: restore.nonce + 1 });
  /* 재생기가 다시 준비되면(실패한 영상을 다시 불러옴) 실패한 복원을 한 번 더 */
  const [syncSeen, setSyncSeen] = useState(canSync);
  if (syncSeen !== canSync) {
    setSyncSeen(canSync);
    if (canSync && restore.phase === 'failed') setRestore({ ...restore, phase: 'waiting', nonce: restore.nonce + 1 });
  }
  /* 옮기기를 건 복원 번호(같은 복원을 두 번 걸지 않게) — 끝나면 단계를 done · failed 로(비동기로) */
  const restoreInflight = useRef(-1);
  const runRestore = useEffectEvent(() => {
    if (restore.phase !== 'waiting' || restore.key !== pairKey || !canSync || restoreInflight.current === restore.nonce) return;
    const my = restore.nonce;
    restoreInflight.current = my;
    void transport.seekConfirmed(restore.target).then((ok) => setRestore((r) => (r.nonce === my && r.phase === 'waiting' ? { ...r, phase: ok ? 'done' : 'failed' } : r)));
  });
  useEffect(() => runRestore(), [restore.phase, restore.nonce, canSync, pairKey]);
  /** 사용자가 자리를 정했다 — 기다리던 복원은 버리고 지금부터 자리를 저장한다 */
  const takeControl = () => {
    if (restore.phase !== 'done') setRestore((r) => ({ ...r, phase: 'done', nonce: r.nonce + 1 }));
  };
  const userSeek = (r: number) => {
    takeControl();
    transport.seekRel(r);
  };
  /* 마지막 자리를 문서에(다시 열면 여기서 멈춘 채) — 함께 보기(또는 한 영상)에서 · 복원이 끝난 뒤 · 멈췄을 때만 */
  const restoredHere = restore.phase === 'done' && restore.key === pairKey;
  const relKey = ui.inspector !== 'trim' && restoredHere && canSync && (phase === 'idle' || phase === 'ended') ? Math.round(rel * 100) : null;
  const previousPanel = useRef(ui.inspector);
  const keepRel = useEffectEvent(() => {
    if (relKey == null || previousPanel.current === 'trim') return;
    const d = docRef.current;
    if (single) {
      const src = sourceOf(d, d.active.a);
      if (src && Math.abs((src.lastTime ?? 0) - rel) >= 0.01) edit(updateSource(d, src.id, { lastTime: rel }));
      return;
    }
    const p = activePair(d);
    if (p && Math.abs(p.rel - rel) >= 0.01) edit(updatePair(d, { rel }));
  });
  useEffect(() => keepRel(), [relKey]);

  // A trim preview can move one player independently. Rejoin both clocks on close.
  useEffect(() => {
    const wasTrim = previousPanel.current === 'trim';
    previousPanel.current = ui.inspector;
    if (wasTrim && ui.inspector !== 'trim' && stage === 'compare') {
      const target = activePair(docRef.current)?.rel ?? 0;
      setRestore(r => ({ ...r, target, phase: 'waiting', nonce: r.nonce + 1 }));
    }
  }, [ui.inspector, stage]);

  /* ---- 단계 오가기 ---- */
  const stopAll = () => {
    transport.pause();
    playerCall.pause(pa);
    playerCall.pause(pb);
  };
  const restoreSnap = (s: NonNullable<typeof snap>) => {
    let d = setActive(docRef.current, s.a, s.b);
    d = updatePair(d, { anchors: s.marks, semantic: s.semantic, rel: s.rel, loop: s.loop, views: s.views });
    edit(d);
    setRestore((r) => ({ key: pairKeyOf(d), target: s.rel, phase: 'waiting', nonce: r.nonce + 1 }));
    setSnap(null);
    setNav(navRestore);
  };
  const snapNow = () => (aSrc && bSrc && pair ? { a: aSrc.id, b: bSrc.id, marks: { ...marks }, semantic, rel: trimming ? pair.rel : rel, loop: pair.loop, views: pair.views } : null);
  const openPick = (slot: PickSlot = 'b', relink: string | null = null) => {
    if (stage === 'compare') {
      stopAll();
      setSnap(snapNow());
    }
    if (!pickOpened) {
      setPickOpened(true);
      startPickUi(pickStart(pitchOnly, fromList));
    }
    setPickTarget({ slot, relink });
    setNav(navOpenPick(nav));
  };
  const pickHold = `pick:${initial.id}`;
  /* 고른 것을 문서에 — 같은 규칙(compare/source-pick.ts)으로. 고르는 사이 계정이 바뀌었으면 버린다 */
  const onPicked = (choice: PickChoice) => {
    const r = applyPick(beginPick(docRef.current, pickTarget.slot, { relink: pickTarget.relink ?? undefined }), choice, nowIso(), compareOwner());
    if (!r.ok) {
      releaseHold(pickHold);
      if (choice.kind === 'new' && choice.source.owned) void discardImported([choice.source.path]);
      if (r.reason === 'unchanged') return snap ? restoreSnap(snap) : back();
      return toast(r.reason === 'full' ? '한 비교에 영상은 12개까지 넣을 수 있어요.' : r.reason === 'owner' ? '로그인이 바뀌어 고른 영상을 넣지 않았어요.' : '그 영상을 찾지 못했어요.', 'info');
    }
    const relinkedPath = pickTarget.relink ? (sourceOf(docRef.current, pickTarget.relink)?.path ?? null) : null;
    const newPair = !pickTarget.relink && r.doc.active.b && !pairOf(docRef.current, r.doc.active.a, r.doc.active.b);
    const next = newPair ? startPairAtBeginning(r.doc) : r.doc;
    edit(next);
    /* 넘긴 복사본은 이제 이 화면의 문서가 붙든다 */
    holdPaths(holdKey, r.doc.sources.map((x) => x.path));
    releaseHold(pickHold);
    setSnap(null);
    if (pickTarget.relink) {
      if (relinkedPath) setMissing((m) => new Set([...m].filter((p) => p !== relinkedPath)));
      return setNav(navRestore);
    }
    const p = activePair(next);
    setTimes((t) => ({ a: p?.anchors.a ?? t.a, b: p?.anchors.b ?? 0 }));
    setFocus(p?.anchors.a == null ? 'a' : p.anchors.b == null ? 'b' : focus);
    setNav(navCompare(navPickNext(nav)));
  };
  const onPickCancel = () => {
    releaseHold(pickHold);
    back();
  };
  const syncVisibleFrames = () => {
    if (!pa || !pb || !readyA || !readyB || !ra || !rb) return;
    stopAll();
    const a = anchorAtFrame(playerCall.time(pa), ra, stepOf('a').step);
    const b = anchorAtFrame(playerCall.time(pb), rb, stepOf('b').step);
    if (a == null || b == null || !offsetRange(a, b, ra, rb)) {
      return toast('각 영상의 자른 구간 안에서 함께 볼 장면을 골라 주세요.', 'info');
    }
    const anchors = { a, b };
    edit(updatePair(docRef.current, { anchors, semantic: 'manual', mode: 'offset', rel: 0, loop: null }));
    setTimes(anchors);
    setUnlockedPair(null);
    setHandle(null);
    setLoopEdit(false);
    setRestore(r => ({ ...r, target: 0, phase: 'waiting', nonce: r.nonce + 1 }));
    void Haptics.selectionAsync().catch(() => undefined);
    toast('지금 보이는 두 장면을 맞췄어요.');
    AccessibilityInfo.announceForAccessibility('두 영상의 현재 장면을 기준으로 저장했어요.');
  };
  /* 기준이 바뀌면 상대 시각의 뜻이 바뀐다 — 반복 구간은 풀고(조용히 다른 장면을 되풀이하지 않게) 자리는 기준 장면으로 */
  const changeTrim = (s: SideKey, edge: 'start' | 'end' | 'reset', time: number) => {
    const changed = editPairTrim(docRef.current, s, edge, time, {
      a: sides.a?.duration ?? aSrc?.facts?.durationSec ?? null,
      b: sides.b?.duration ?? bSrc?.facts?.durationSec ?? null,
    });
    if (!changed) return;
    edit(changed.doc);
    if (changed.syncReset) toast('공통 구간이 없어 자른 영상의 시작끼리 맞췄어요.', 'info');
  };
  /* 고리 풀기 — 두 영상을 따로 옮긴다. 문서(기준 · 자리)는 다시 묶을 때만 바뀐다 */
  const unlock = () => {
    if (single || !pair) return;
    stopAll();
    setHandle(null);
    setLoopEdit(false);
    setUnlockedPair(pairKey);
    void Haptics.selectionAsync().catch(() => undefined);
    AccessibilityInfo.announceForAccessibility('싱크를 풀었어요. 두 영상을 따로 옮겨요.');
  };
  /* 뒤로 — 메모 쓰기(쓴 글은 남김) → 작은 창 → 도구 → 단계 → 나가기 */
  const closeSpeed = () => {
    setSpeedBox(null);
    requestAnimationFrame(() => {
      if (speedTrigger.current) AccessibilityInfo.sendAccessibilityEvent?.(speedTrigger.current, 'focus');
    });
  };
  const back = () => {
    if (speedBox) return closeSpeed();
    /* 도구를 숨겼으면 뒤로는 먼저 도구만 되살린다(IM06) — 다음 뒤로부터 예전 차례 */
    if (chrome.hidden && !noteEdit) return void chromeDo({ type: 'back' });
    if (noteEdit) return closeNoteEditor(true);
    if (adjustPair === pairKey) return setAdjustPair(null);
    const b = backStep(ui);
    if (b) return setUi(b);
    const r = navBack(nav, !!snap);
    if (r.to === 'restore' && snap) return restoreSnap(snap);
    if (r.to === 'stage') return setNav(r.nav);
    stopAll();
    void saver.flush();
    onExit();
  };
  const onHardwareBack = useEffectEvent(() => {
    back();
    return true;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onHardwareBack());
    return () => sub.remove();
  }, []);
  const swipeOk = exitIsBack && navSwipeOk(nav);

  /* ---- 장면 맞추기 ---- */
  const playerOf = (s: SideKey) => (s === 'a' ? pa : pb);
  const infoOf = (s: SideKey) => (s === 'a' ? sides.a : sides.b);
  const srcOf = (s: SideKey) => (s === 'a' ? aSrc : bSrc);
  const stepOf = (s: SideKey) => stepInfo({ nominalFps: infoOf(s)?.fps ?? srcOf(s)?.facts?.nominalFps ?? null, constantRate: srcOf(s)?.facts?.constantRate ?? null });
  const previewSourceTime = (s: SideKey, t: number) => {
    const d = infoOf(s)?.duration ?? null;
    const v = Math.max(0, d != null ? Math.min(d, t) : t);
    playerCall.seek(playerOf(s), v);
    setTimes((x) => ({ ...x, [s]: v }));
  };
  const seekSide = (s: SideKey, t: number) => {
    const bounds = s === 'a' ? ra : rb;
    previewSourceTime(s, bounds ? Math.min(bounds.end, Math.max(bounds.start, t)) : t);
  };
  const nudgeSide = (s: SideKey, dir: 1 | -1) => {
    const p = playerOf(s);
    playerCall.pause(p);
    const d = infoOf(s)?.duration ?? null;
    seekSide(s, stepFrom(p ? playerCall.time(p) : times[s], dir, stepOf(s), d ? { start: 0, end: d } : null));
  };
  /* 조그 — 끈 장면 수만큼. 시작한 자리를 쥐고 더해 간다(재생기 시각이 따라오기 전에 다음 알림이 와도 밀리지 않게) */
  const jogPos = useRef({ a: 0, b: 0, rel: 0 });
  const jogSideStart = (s: SideKey) => {
    stopAll();
    const p = playerOf(s);
    jogPos.current[s] = p ? playerCall.time(p) : times[s];
  };
  const jogSide = (s: SideKey, frames: number) => {
    const b = s === 'a' ? ra : rb;
    const d = infoOf(s)?.duration ?? null;
    const t = jogPos.current[s] + frames * stepOf(s).step;
    jogPos.current[s] = Math.max(b?.start ?? 0, Math.min(b?.end ?? d ?? t, t));
    previewSourceTime(s, jogPos.current[s]);
  };
  const jogRelStart = () => {
    takeControl();
    transport.pause();
    jogPos.current.rel = rel;
  };
  const jogRel = (frames: number) => {
    if (!range) return;
    jogPos.current.rel = Math.min(range.max, Math.max(range.min, jogPos.current.rel + frames * stepOf('a').step));
    userSeek(jogPos.current.rel);
  };

  /* ---- 함께 보기 조작 ---- */
  const togglePlay = () => {
    if (!canSync) return;
    takeControl();
    return phase === 'playing' || isBusy(phase) ? transport.pause() : transport.play();
  };

  /* ---- 보기(확대 · 반전 · 겹쳐 보기) ---- */
  const views = pair?.views ?? { a: IDENTITY_VIEW, b: IDENTITY_VIEW, linked: false };
  const [singleView, setSingleView] = useState<ViewTransform>(IDENTITY_VIEW);
  const viewOf = (s: SideKey): ViewTransform => (single ? singleView : s === 'a' ? views.a : views.b);
  /* 코치에 물을 때 붙일 것(COACH-UX-135 4) — 두 칸의 이름 · 지금 시점 · 화면 변환만. 영상 · 장면은 보내지 않는다 */
  useCoachAttach(
    compareAttachOf(
      aSrc ? { date: aSrc.date, t: times.a, view: single ? singleView : views.a } : null,
      bSrc && !single ? { date: bSrc.date, t: times.b, view: views.b } : null
    )
  );
  const setView = (s: SideKey, v: ViewTransform) => {
    if (single) return setSingleView(v);
    const current = docRef.current;
    if (pairKeyOf(current) !== pairKey) return;
    const base = activePair(current)?.views ?? views;
    const prev = base[s];
    if (v.zoom === prev.zoom && v.panX === prev.panX && v.panY === prev.panY && v.mirror === prev.mirror && v.crop === prev.crop) return;
    edit(updatePair(current, { views: { ...base, [s]: v, linked: false } }));
  };
  const overlay = pair?.overlay ?? { on: false, opacity: 0.5, wipe: null, reg: { dx: 0, dy: 0, scale: 1 } };
  /*
   * 보기(2026-12-21 단순화) — 분할 · 겹쳐 보기만. 겹침은 늘 B 가 위(진하기 · 자리 맞춤), 영상은 늘 전체(확대는 두 손가락).
   * 예전 문서의 위 영상 · 반반 · 채움 값은 지우지 않고 그리지만 않는다.
   */
  const present: Presentation | null = pair ? { ...presentOf(pair), top: 'b', wipe: null } : null;
  const overlayOn = present?.view === 'overlay';
  const display: DisplayMode = 'full';
  const editPresent = (f: (p: Presentation) => Presentation) => {
    const p = activePair(docRef.current);
    if (p) edit(setPresent(docRef.current, f({ ...presentOf(p), top: 'b', wipe: null })));
  };

  /* ---- 그림 ---- */
  const applyHistory = (h: History) => {
    setHistory(h);
    edit({ ...docRef.current, annotations: h.items });
  };
  const [drawTool, setDrawTool] = useState<DrawTool>('line');
  const [color, setColor] = useState<string>(DRAW_COLORS[0]);
  const [drawSide, setDrawSide] = useState<SideKey>('a');
  const [selId, setSelId] = useState<string | null>(null);
  const drawing = ui.context === 'draw' && stage === 'compare';
  /* 손가락으로 그리는 동안 — 뒤로 쓸기 손짓을 막는다(화면은 원래 굴리지 않는다) */
  const [stroking, setStroking] = useState(false);
  useEffect(() => {
    if (drawing && phase !== 'idle') transport.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing]);
  /* 그린 그림은 그 장면에만 보인다. 새 그림은 고르지 않는다(이어 그리는 선이 앞 선 끝을 잡지 않게 — 고르려면 눌러서) */
  const createAnn = (s: SideKey, g: Geometry) => {
    const src = srcOf(s);
    if (!src) return;
    const a: Annotation = { id: makeId('a'), sourceId: src.id, span: { kind: 'scene', t: times[s], tol: SCENE_TOL }, geom: g, color, width: STROKE, metric: null, createdAt: nowIso() };
    applyHistory(applyEdit(history, { op: 'add', a }));
    setSelId(null);
  };
  const paneDraw = (s: SideKey): PaneDraw | null => {
    const src = srcOf(s);
    if (!src) return null;
    return {
      drawing: drawing && (single || drawSide === s),
      tool: drawTool,
      color,
      width: STROKE,
      selectedId: selId,
      items: visibleList(history.items, src.id, times[s]),
      calibration: null,
      onCreate: (g) => createAnn(s, g),
      onMove: (id, g) => applyHistory(applyEdit(history, { op: 'update', id, patch: { geom: g } })),
      onSelect: setSelId,
      onNeedText: () => undefined,
      onStroke: setStroking,
    };
  };
  const selectedAnn = history.items.find((x) => x.id === selId) ?? null;

  /* ---- 메모 — 비교마다 하나(영상 · 장면에 묶지 않음). 예전 장면별 메모는 지우지 않고 보이지만 않는다 ---- */
  const memo = memoOf(doc);

  /* ---- 더보기 — 자주 쓰는 것부터 한 줄 목록(하위 메뉴 없음) ---- */
  const openTrim = () => {
    stopAll();
    toggle('trim');
  };
  const swapAB = () => {
    stopAll();
    const d = swapActive(docRef.current);
    edit(d);
    const p = activePair(d);
    setTimes({ a: p?.anchors.a ?? 0, b: p?.anchors.b ?? 0 });
  };
  const more = () => {
    const pinned = !!aSrc && references.some((source) => source.path === aSrc.path);
    const mirror = (s: SideKey): Choice => ({ label: `${s.toUpperCase()} 좌우 반전`, run: () => setView(s, { ...viewOf(s), mirror: !viewOf(s).mirror }) });
    const items: Choice[] = [
      ...(bSrc ? [{ label: '영상 자르기', run: openTrim }, { label: 'A · B 자리 바꾸기', run: swapAB }] : []),
      mirror('a'),
      ...(bSrc ? [mirror('b')] : []),
      { label: chromeText.hideLabel, run: () => chromeDo({ type: 'hide' }) },
      { label: '이름 바꾸기', run: () => setSheet({ kind: 'title' }) },
    ];
    if (aSrc && doc.ownerId)
      items.push({
        label: pinned ? 'A 기준 영상 저장 해제' : 'A를 기준 영상으로 저장',
        run: async () => {
          const ok = await saveReference(doc.ownerId, { ...aSrc, label: aSrc.label || labelOf('a') }, !pinned);
          if (compareOwner() === doc.ownerId) toast(ok ? (pinned ? '기준 영상에서 해제했어요.' : '새 비교의 기준 영상 탭에서 고를 수 있어요.') : '기준 영상을 저장하지 못했어요.', ok ? 'success' : 'error');
        },
      });
    if (doc.revision > 0 || save === 'saved')
      items.push({
        label: '이 비교 지우기',
        destructive: true,
        run: () =>
          showAppAlert('이 비교를 지울까요?', '싱크 · 그림 · 메모가 지워져요. 원본 영상(사진 앱 · 기록)은 그대로예요.', [
            { text: '취소', style: 'cancel' },
            {
              text: '지우기',
              style: 'destructive',
              onPress: () => {
                saver.stop();
                everSaved.current = true; /* 지우기가 복사본을 정리한다 — 닫을 때 한 번 더 정리하지 않게 */
                releaseHold(holdKey);
                void deleteComparison(docRef.current.id).then(() => onExit());
              },
            },
          ]),
      });
    openMenu('비교', items, 'top');
  };

  /* ---- 한 화면 배치(UI01~UI04 — 화면은 굴리지 않는다. 남는 자리를 재서 영상에) ---- */
  /* 글자 크기 — 이 기능의 핵심 글자는 기기 설정을 2배까지 그대로 따른다(SS07). 높이 · 폭 어림도 같은 배율 */
  const fsC = fsOf(fontScale);
  const [rootSize, setRootSize] = useState<{ w: number; h: number }>({ w: winW, h: winH });
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);
  /* 안전 영역을 뺀 폭 — 도구 줄 · 오른쪽 칸은 이 폭으로 셈한다 */
  const contentW = Math.max(0, rootSize.w - inset.left - inset.right);
  const landscape = sideDock(contentW, rootSize.h);
  const sideW = !landscape ? 0 : ui.inspector
    ? Math.round(Math.min(contentW / 2, Math.max(280, contentW * 0.36)))
    : Math.round(Math.min(240, Math.max(176, contentW * 0.3)));
  const aspA = sides.a?.aspect ?? aSrc?.facts?.displayAspect ?? null;
  const aspB = sides.b?.aspect ?? bSrc?.facts?.displayAspect ?? null;
  const drawingNow = ui.context === 'draw';
  /* 그리는 동안은 겹침을 잠깐 나눠 보인다(그림은 한 영상 위에) — 끝나면 겹침으로 돌아간다 */
  const stageView: StageView = single ? 'single' : overlayOn && !drawingNow ? 'overlay' : 'pair';
  const [adjustPair, setAdjustPair] = useState<string | null>(null);
  const [autoShape, setAutoShape] = useState<SplitShape | null>(null);
  /* 칸(IM03) — 무대를 빈틈없이 나누고(구분선 1pt), 칸 안 영상은 채움/전체(위 붙임). 예전처럼 칸 = 영상 맞춤 사각형 · 아래 붙임이 아니다 */
  const plan = stageSize ? planImmersive({ stage: stageSize, view: stageView, hasB: !!bSrc, aspectA: aspA, aspectB: bSrc ? aspB : null, mode: display, pref: landscape ? 'side' : 'auto', prev: autoShape }) : null;
  if (plan && stageView === 'pair' && plan.shape !== autoShape) setAutoShape(plan.shape);
  /* 같은 칸 안에서 A와 B는 각자의 확대·이동을 사용한다. 저장된 공간 맞춤은 B에만 적용한다. */
  const slotA = plan?.slots.a ?? null;
  const overlayMaps =
    stageView === 'overlay' && slotA && present
      ? overlayLayerMaps(slotA, { aspect: aspA, view: viewOf('a') }, { aspect: aspB, view: viewOf('b') }, overlay, display)
      : null;
  const opac = present ? layerOpacity(present) : { a: 1, b: 1 };
  const layerOf = (s: SideKey) =>
    overlayMaps && present
      ? { map: overlayMaps[s], interactive: s === 'a', scale: viewOf(s).zoom * (s === 'b' ? overlay.reg.scale : 1), opacity: opac[s], clipLeft: present.top === s ? present.wipe : null, role: present.top === s ? ('top' as const) : ('base' as const) }
      : null;

  const labelOf = (s: SideKey) => {
    const src = srcOf(s);
    const item = itemOf(src?.path ?? null);
    return item ? videoDateText(item.date) : (src?.label ?? (src?.date ? videoDateText(src.date) : src?.origin === 'photos' ? '사진 앱에서 가져온 영상' : src?.origin === 'camera' ? '앱에서 찍은 영상' : '영상'));
  };
  const badgeOf = (s: SideKey): PaneBadge => ({ anchor: locked ? '싱크' : null, marked: locked, title: labelOf(s) });

  /* ---- 재생 — 묶였을 때(또는 한 영상)만 함께. 풀렸을 때는 영상마다 조그로 ---- */
  const bothReady = readyA && readyB;
  const playOk = canSync;
  const playing = phase === 'playing';
  const playText = single ? (playing ? '멈춤' : '재생') : phaseLabel(phase);

  const paneProps = (s: SideKey) => ({
    side: s,
    path: s === 'a' ? aPath : (bPath ?? ''),
    rate,
    time: times[s],
    badge: badgeOf(s),
    aligning: false,
    focused: drawing && !single && drawSide === s,
    muted: doc.transport.audio !== s,
    view: viewOf(s),
    onView: (v: ViewTransform) => setView(s, v),
    draw: paneDraw(s),
    display,
    layer: layerOf(s),
    overlayTop: headerH,
    overlayBottom: playerClearance(s),
    onFocus: () => {
      /* 도구를 숨긴 동안 영상을 일부러 누르면 도구를 되살린다(재생 · 고른 칸은 그대로) */
      if (chrome.hidden) return void chromeDo({ type: 'tapVideo', gesture: { pointers: 1, dx: 0, dy: 0, ms: 0, drawing: false, scrubbing: false } });
      setFocus(s);
      setDrawSide(s);
    },
    onInfo: s === 'a' ? infoA : infoB,
    onPreviewStart: editing || drawing || adjusting || !!ui.inspector ? undefined : stopAll,
    onExit: back,
  });

  /* ---- 타임라인 — 묶인 짝은 싱크 장면(상대 0)에 표시 ---- */
  const markers: TimelineMarker[] = locked ? [{ key: 'sync', t: 0, label: '싱크 장면', kind: 'anchor' }] : [];
  const [loopEdit, setLoopEdit] = useState(!!activePair(initial)?.loop);
  const [handle, setHandle] = useState<'start' | 'end' | null>(null);
  const playLoop = useRef<string | null>(null);
  const beginLoop = useEffectEvent(() => {
    if (playLoop.current === null) return;
    const requested = playLoop.current;
    playLoop.current = null;
    if (requested === pairKey && loop && canSync && screenFocused && AppState.currentState === 'active') transport.play();
  });
  useEffect(() => beginLoop(), [loop?.min, loop?.max, pairKey]);
  const toggleQuickLoop = () => {
    if (!canSync || !range) return;
    if (loop) {
      playLoop.current = null;
      edit(updatePair(docRef.current, { loop: null }));
      setLoopEdit(false);
      setHandle(null);
      return;
    }
    const length = Math.min(2, range.max - range.min);
    const start = Math.max(range.min, Math.min(rel - length / 2, range.max - length));
    const span = fitLoop({ start, end: start + length }, range);
    if (!span) return toast('두 영상이 겹치는 시간이 너무 짧아 반복할 수 없어요.', 'info');
    takeControl();
    if (phase !== 'playing') playLoop.current = pairKey;
    edit(updatePair(docRef.current, { loop: span }));
    setLoopEdit(true);
    setHandle('start');
  };
  const setLoopEdge = (edge: 'start' | 'end', t: number) => {
    if (!range) return;
    const cur = loopSpan ?? { start: range.min, end: range.max };
    const raw = edge === 'start' ? { start: Math.min(t, cur.end - 0.1), end: cur.end } : { start: cur.start, end: Math.max(t, cur.start + 0.1) };
    const next = fitLoop(raw, range);
    if (next) edit(updatePair(docRef.current, { loop: next }));
  };
  const tl = {
    value: rel,
    min: range?.min ?? 0,
    max: range?.max ?? 1,
    disabled: !canSync,
    step: stepOf('a').step,
    label: single ? '영상 위치' : '싱크 장면부터 함께 재생할 위치',
    valueText: single ? clock(rel) : relText(rel),
  };

  /* ---- 도구(한 번에 하나 · 작은 창 하나) ---- */
  const toggle = (name: InspectorName) => { setAdjustPair(null); setUi(u => toggleInspector(u, name)); };
  const enterContext = (ctx: ToolContext) => {
    setAdjustPair(null);
    if (ctx !== 'view') transport.pause();
    setUi((u) => openContext(u, ctx));
  };

  /* ---- 메모 쓰기(UI08 · SS03) — 재생 · 도구 줄 자리를 잠시 편집 줄로. 쓰던 글은 닫아도 이 기기에 남는다(compare/note-drafts.ts) ---- */
  const draftStore = () => {
    const st = compareDrafts();
    return st && st.ownerId === docRef.current.ownerId && compareOwner() === st.ownerId ? st : null;
  };
  const memDrafts = useRef(new Map<string, { text: string; caret: number }>());
  useEffect(() => {
    void compareDrafts()?.load();
  }, [owner]);
  type NoteEdit = { key: string; edit: NoteRef | null };
  const [noteEdit, setNoteEdit] = useState<NoteEdit | null>(null);
  const draftOf = (key: string) => memDrafts.current.get(key) ?? (() => {
    const d = draftStore()?.get(key);
    return d ? { text: d.text, caret: d.caret } : null;
  })();
  const openMemo = () => {
    stopAll();
    setUi((u) => closeInspector(u));
    setNoteEdit({ key: draftKey(doc.id, { noteId: memo?.id ?? null, sourceId: null, t: null }), edit: memo });
  };
  const closeNoteEditor = (keep: boolean) => {
    if (noteEdit && !keep) {
      memDrafts.current.delete(noteEdit.key);
      draftStore()?.remove(noteEdit.key);
    } else if (noteEdit && draftOf(noteEdit.key)?.text.trim()) toast('쓰던 메모를 이 기기에 남겨 뒀어요.', 'info');
    setNoteEdit(null);
    Keyboard.dismiss();
  };
  const onDraft = (text: string, caret: number) => {
    if (!noteEdit) return;
    memDrafts.current.set(noteEdit.key, { text, caret });
    draftStore()?.set({ key: noteEdit.key, docId: doc.id, sourceId: null, t: null, noteId: noteEdit.edit?.id ?? null, text, caret, at: nowIso() });
  };
  /* 자판 — 위 · 아래 · 크기 바뀜(예측 줄 · 회전)을 모두 받아 '자판 윗변'만 쥔다. 겹치는 높이는 화면 아래 끝과 견줘 한 번만 뺀다 */
  const [kbTop, setKbTop] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: { endCoordinates: { screenY: number; height: number } }) => setKbTop(e.endCoordinates.height > 0 ? e.endCoordinates.screenY : null);
    const subs = [
      Keyboard.addListener('keyboardWillShow', on),
      Keyboard.addListener('keyboardWillChangeFrame', on),
      Keyboard.addListener('keyboardDidChangeFrame', on),
      Keyboard.addListener('keyboardWillHide', () => setKbTop(null)),
      Keyboard.addListener('keyboardDidHide', () => setKbTop(null)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  const [rootY, setRootY] = useState(0);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  /* 가로 폰 오른쪽 칸의 실제 높이(작은 창을 거기 띄울 때) */
  const [sideH, setSideH] = useState<number | null>(null);

  /* ---- 도구 숨김(IM06 · IM07) — 같은 화면 · 같은 재생기. 재생 · 자리 · 고른 칸은 그대로, 숨김은 저장하지 않는다 ---- */
  const [chrome, setChrome] = useState<ChromeState>(CHROME_SHOWN);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled?.().then(setReduceMotion, () => undefined);
  }, []);
  /* 메모 · 창이 열리면 도구를 먼저 되살린다(보이지 않는 조작면을 두지 않는다) */
  if (chrome.hidden && (noteEdit || ui.inspector)) setChrome(CHROME_SHOWN);
  const chromeDo = (e: ChromeEvent): boolean => {
    const r = chromeReduce(chrome, e, { editing: !!noteEdit, inspector: !!ui.inspector, manipulating: stroking });
    if (r.state.hidden !== chrome.hidden) {
      const ms = chromeTransitionMs(reduceMotion);
      if (ms > 0) LayoutAnimation?.configureNext?.(LayoutAnimation.create(ms, 'easeInEaseOut', 'opacity'));
      setChrome(r.state);
    }
    for (const fx of r.effects) if (fx.kind === 'announce') AccessibilityInfo.announceForAccessibility(fx.text);
    if (r.blocked) toast(r.blocked === 'inspector' ? '열린 창을 닫은 뒤 숨길 수 있어요.' : r.blocked === 'editing' ? '메모를 다 쓴 뒤 숨길 수 있어요.' : '그리기를 마친 뒤 숨길 수 있어요.', 'info');
    return r.handled;
  };
  const chromeText = chromeA11y(chrome);
  const toolsHidden = chrome.hidden && !noteEdit && !ui.inspector;
  const dockBottom = PLAYER_INSET + (landscape ? inset.bottom : 0);
  /*
   * AI 코치 하단 버튼 칸(2026-12-06 → 12-07 R3 오른쪽) — 세로는 맨 아래 도구 줄 오른쪽, 가로는 무대 아래 재생 카드 오른쪽(도구 칸 바로 왼쪽)에 52pt
   * 칸을 비우고 그 칸을 버튼에 알린다. 가로에서 안전 영역이 왼쪽 · 오른쪽 어느 쪽이든 무대 끝에서 잰다.
   * 재생 · 타임라인 · 자르기 손잡이 · 도구 줄과 겹치지 않는다. 메모를 쓰는 동안 · 도구를 숨긴 동안(영상만)은 버튼도 숨는다
   */
  const dockReserve = useCoachDockSlot(
    noteEdit || toolsHidden
      ? 'hidden'
      : landscape
        ? { left: inset.left + contentW - sideW - SPACE.side - DOCK.button, bottom: dockBottom }
        : { left: inset.left + contentW - SPACE.side - DOCK.button, bottom: inset.bottom + PLAYER_INSET },
  );
  const dockSlotW = dockReserve ? DOCK.button + CONTROL.gap : 0;
  // On short portrait screens an inspector needs the transport's former footer space at large text sizes.
  const footerTransport = !!ui.inspector && !landscape && rootSize.h <= 600 && fsC > 1.35 && !jogging;
  const playerInset = !noteEdit && !toolsHidden ? dockH + dockBottom : 0;
  function playerClearance(side: SideKey) {
    const rect = plan?.slots[side];
    return rect && stageSize ? Math.max(0, playerInset - (stageSize.h - rect.y - rect.h)) : 0;
  }
  /* 영상 위에 뜨는 머리(IM02) — 영상 바탕은 화면 맨 위부터, 조작은 안전 영역 안. 칸 위 표시는 이 높이 밑으로 */
  const headerH = toolsHidden ? inset.top : 0;
  /* 앱이 앞으로 돌아오면 — 뒤로 가느라 끊긴 복원은 다시(멈춘 채 같은 자리로). 저절로 재생하지 않는다 */
  const onActive = useEffectEvent(() => {
    if (restore.phase === 'failed' && canSync) setRestore((r) => ({ ...r, phase: 'waiting', nonce: r.nonce + 1 }));
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') onActive();
      else void compareDrafts()?.flush();
    });
    return () => sub.remove();
  }, []);

  if (stage === 'pick') {
    return (
      <>
        <Stack.Screen options={{ gestureEnabled: swipeOk }} />
        <SourcePicker
          pitchOnly={pitchOnly}
          doc={doc}
          slot={pickTarget.slot}
          relink={pickTarget.relink}
          missing={missing}
          itemOf={itemOf}
          labelOf={(id) => {
            const x = sourceOf(doc, id);
            const it = itemOf(x?.path ?? null);
            return it ? videoDateText(it.date) : (x?.label ?? (x?.date ? videoDateText(x.date) : x?.origin === 'photos' ? '사진 앱에서 가져온 영상' : x?.origin === 'camera' ? '앱에서 찍은 영상' : '영상'));
          }}
          holdKey={pickHold}
          onPick={onPicked}
          onCancel={onPickCancel}
        />
      </>
    );
  }

  const saveFailed = save === 'failed' || save === 'conflict';
  const saveText = !doc.ownerId ? '로그인 확인 중 · 아직 저장 안 됨' : save === 'idle' ? (worthSaving(doc) ? '저장 기다림' : '저장할 것 없음') : SAVE_LABEL[save];

  /* ---- 작은 창 줄들(SS02 — 단추 하나 · 글 조각 하나 단위로 쪽에 담는다. 가로 폰은 오른쪽 도구 칸 자리에 띄워 영상을 가리지 않는다) ---- */
  const fs = fsC;
  const inspSide = landscape;
  const inspOuterW = Math.max(160, inspSide ? sideW - 12 : (stageSize?.w ?? rootSize.w) - 12);
  const inspW = Math.max(120, inspOuterW - 20);
  const stageH = Math.max(0, (stageSize?.h ?? 300) - playerInset);
  const sideAvail = Math.max(120, (sideH ?? rootSize.h - inset.top - 44) - inset.bottom - 8);
  const bodyCap = inspSide ? sideAvail - inspChrome(fs).head - inspChrome(fs).pad : inspectorBudget({ stageH, fs, needBody: 1e6 }).bodyH;
  /* 작은 창은 영상 자르기 하나 */
  const rowsFor = (name: InspectorName): { title: string; rows: IRow[] } => {
    if (name !== 'trim') return { title: '', rows: [] };
    const duration = infoOf(focus)?.duration ?? srcOf(focus)?.facts?.durationSec ?? null;
    const chooseTrimSide = (s: SideKey) => { stopAll(); setFocus(s); };
    return {
      title: '영상 자르기',
      rows: [
        segRowOf('source', ['A 영상', 'B 영상'], inspW, fs, <Seg label="자를 영상" value={focus} onChange={chooseTrimSide} options={[{ value: 'a', label: 'A 영상' }, { value: 'b', label: 'B 영상' }]} />, bodyCap),
        rowOf('range', 92, <TrimControl key={`${pairKey}:${focus}`} side={focus} duration={duration} range={pair?.trims[focus] ?? null} playhead={times[focus]} anchor={null}
          onPreview={t => previewSourceTime(focus, t)} onCommit={(edge, t) => changeTrim(focus, edge, t)} onReset={() => changeTrim(focus, 'reset', 0)} />),
      ],
    };
  };
  const drawSideK: SideKey = single ? 'a' : drawSide;
  function clearScene() {
    const src = srcOf(drawSideK);
    if (!src) return;
    const scope = { kind: 'scene' as const, sourceId: src.id, t: times[drawSideK] };
    const n = visibleList(history.items, src.id, times[drawSideK]).filter((x) => x.span.kind !== 'always').length;
    if (!n) return toast('이 장면에 지울 그림이 없어요.', 'info');
    showAppAlert(`이 장면 그림 ${n}개를 지울까요?`, '되돌리기로 다시 살릴 수 있어요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => applyHistory(applyEdit(history, { op: 'clear', scope })) },
    ]);
  }
  const deleteSelected = () => {
    if (!selId) return;
    applyHistory(applyEdit(history, { op: 'remove', id: selId }));
    setSelId(null);
  };

  /* ---- 그리기 줄(도구 줄 자리를 바꾼다 — 잰 폭에 맞춰 ToolBar 가 놓는다, SS01) ---- */
  /* 세로는 홈과 같은 양옆 여백, 가로는 좁은 오른쪽 도구 칸의 실제 폭으로 줄을 나눈다. */
  const barWidth = landscape ? sideW - 12 : contentW - SPACE.side * 2 - dockSlotW;
  const barItems = (xs: (ToolItem | null | false)[]) => xs.filter((x): x is ToolItem => !!x);
  const colorNo = DRAW_COLORS.indexOf(color) + 1;
  const drawBar = ui.context === 'draw' ? (
    <ToolBar
      key="draw"
      label="그리기 도구 줄"
      width={barWidth}
      maxRows={landscape ? 6 : 2}
      items={barItems([
        !single && {
          key: 'side',
          essential: true,
          w: textBtnW(drawSide.toUpperCase(), fs),
          node: (
            <TextBtn
              label={drawSide.toUpperCase()}
              on
              a11y={`그릴 영상 ${drawSide.toUpperCase()}, 누르면 ${drawSide === 'a' ? 'B' : 'A'}`}
              onPress={() => {
                const n: SideKey = drawSide === 'a' ? 'b' : 'a';
                setDrawSide(n);
                setFocus(n);
                setSelId(null);
              }}
            />
          ),
        },
        ...DRAW_TOOLS.map((t): ToolItem => ({
          key: t.kind,
          essential: true,
          w: iconW,
          node: <IconBtn icon={t.icon} label={t.label} on={drawTool === t.kind} onPress={() => (setDrawTool(t.kind), setSelId(null))} />,
        })),
        {
          key: 'color',
          essential: true,
          w: iconW,
          node: (
            <Press accessibilityRole="button" accessibilityLabel={`선 색 ${colorNo}번, 누르면 다음 색`} onPress={() => setColor(DRAW_COLORS[colorNo % DRAW_COLORS.length])} style={st.colorBtn}>
              <View style={[st.colorDot, { backgroundColor: color, borderColor: c.line }]} />
            </Press>
          ),
        },
        { key: 'undo', essential: true, w: iconW, node: <IconBtn icon="rotate-ccw" label="되돌리기" disabled={history.past.length === 0} onPress={() => applyHistory(applyEdit(history, { op: 'undo' }))} /> },
        { key: 'delete', essential: true, w: iconW, node: <IconBtn icon="trash2" label={selectedAnn ? '고른 그림 지우기' : '이 장면 그림 지우기'} color={c.danger} onPress={selectedAnn ? deleteSelected : clearScene} /> },
        { key: 'done', essential: true, push: true, w: textBtnW('완료', fs), node: <TextBtn label="완료" primary onPress={() => enterContext('draw')} a11y="그리기 끝내기" /> },
      ])}
    />
  ) : null;
  const dock: { key: string; icon: IconName; label: string; a11y?: string; on: boolean; disabled?: boolean; run: () => void }[] = single
    ? [
        { key: 'draw', icon: 'pencil', label: '그리기', on: false, run: () => enterContext('draw') },
        { key: 'memo', icon: 'sticky-note', label: '메모', on: false, run: openMemo },
        { key: 'add', icon: 'plus', label: '비교 영상', a11y: '비교 영상 추가', on: false, run: () => openPick('b') },
      ]
    : [
        { key: 'loop', icon: 'refresh-cw', label: loop ? '반복 켜짐' : '구간 반복', a11y: loop ? '구간 반복 끄기' : '구간 반복 켜기', on: !!loop, disabled: !canSync, run: toggleQuickLoop },
        { key: 'draw', icon: 'pencil', label: '그리기', on: false, run: () => enterContext('draw') },
        { key: 'memo', icon: 'sticky-note', label: '메모', on: false, run: openMemo },
      ];
  /* 도구 칸 이름 — 칸 폭에 들어가면 보이고, 큰 글씨로 안 들어가면 그림만(이름은 VoiceOver 가 읽는다 — 글자를 줄이지 않는다) */
  const dockGap = barWidth >= 340 ? 12 : CONTROL.gap;
  const dockItemW = landscape ? Math.floor((barWidth - dockGap) / 2) : (barWidth - dockGap * (dock.length - 1)) / dock.length;
  const dockNode = (
    <View style={[landscape ? st.dockCol : st.dock, { gap: dockGap }]} accessibilityRole="toolbar" accessibilityLabel="도구">
      {dock.map((d) => {
        const named = textW(d.label, 11, fs) + 6 <= dockItemW;
        return (
          <Press
            key={d.key}
            accessibilityRole="button"
            accessibilityLabel={d.a11y ?? d.label}
            accessibilityState={{ selected: d.on, disabled: !!d.disabled }}
            disabled={d.disabled}
            onPress={d.run}
            style={[st.dockItem, landscape && { flex: 0, width: dockItemW }, { backgroundColor: d.on ? c.skyTint : c.chip, opacity: d.disabled ? 0.45 : 1 }]}
          >
            <Icon name={d.icon} size={20} color={d.on ? c.link : c.ink} />
            {named ? (
              <Text numberOfLines={1} maxFontSizeMultiplier={FS_MAX} style={[st.dockText, { color: d.on ? c.link : c.ink }]}>
                {d.label}
              </Text>
            ) : null}
          </Press>
        );
      })}
    </View>
  );
  const ctxNode = drawBar ?? dockNode;

  /* ---- 작은 창 자리 — 세로는 무대 아래쪽(영상 가림 한도 안), 가로 폰은 오른쪽 칸 자리(영상을 가리지 않는다) ---- */
  const editing = !!noteEdit;
  const insp = ui.inspector && !editing ? rowsFor(ui.inspector) : null;
  const inspAvail = inspSide ? sideAvail : inspectorBudget({ stageH, fs, needBody: bodyCap }).avail;
  const inspNode = insp ? (
    <Inspector key={ui.inspector ?? ''} title={insp.title} rows={insp.rows} avail={inspAvail} width={inspOuterW} onClose={() => setUi((u) => closeInspector(u))} />
  ) : null;

  /* ---- 메모 쓰기 자리(SS03) — 자판과 겹치는 높이를 한 번만 빼고, 머리 줄을 걷어 편집 줄 · 작은 정지 미리보기에 ---- */
  const overlap = keyboardOverlap(rootY + rootSize.h, kbTop);
  const editPad = (overlap > 0 ? overlap : inset.bottom) + 4;
  const editPlan = planEditor({ avail: Math.max(0, rootSize.h - inset.top - editPad), fs });

  /* 묶였을 때(또는 한 영상): 타임라인 줄 [재생 · 타임라인 · 소리], 아래 줄 [고리 · 조그 · 배속]. 풀렸을 때: 영상마다 조그 · 한 장면 */
  const audioSide = doc.transport.audio;
  const playNode = (
    <Press
      accessibilityRole="button"
      accessibilityLabel={playText}
      accessibilityState={{ disabled: !playOk, busy: isBusy(phase) }}
      disabled={!playOk}
      onPress={togglePlay}
      style={[st.play, !playOk && { opacity: 0.35 }]}
    >
      {isBusy(phase) ? <ActivityIndicator color="#F5FAFF" /> : <Icon name={playing ? 'pause' : 'play'} size={20} color="#F5FAFF" />}
    </Press>
  );
  const chainNode = single ? null : (
    <Press
      accessibilityRole="button"
      accessibilityLabel={locked ? '싱크 풀기' : '지금 두 장면으로 싱크 맞추기'}
      accessibilityState={{ selected: locked, disabled: !bothReady }}
      disabled={!bothReady}
      onPress={locked ? unlock : syncVisibleFrames}
      style={[st.chain, { backgroundColor: locked ? c.skyTint : 'rgba(255,255,255,0.08)' }, !bothReady && { opacity: 0.4 }]}
    >
      <Icon name={locked ? 'link' : 'unlink'} size={20} color={locked ? c.link : '#EEF6FC'} />
    </Press>
  );
  const openSpeed = () => {
    const root = rootRef.current;
    if (!root) return;
    transportRef.current?.measureLayout(root, (x, y, w, h) => {
      if (w > 0 && h > 0) setSpeedBox({ x, y, w, h });
    });
  };
  const transportCard = (
    <View ref={transportRef} collapsable={false} testID="compare-transport" style={[st.transportCard, !!speedBox && st.covered]}>
      <VideoGlass mode={glass} />
      <View style={st.transportRow}>
        {chainNode}
        <JogWheel tag={single ? undefined : 'A·B'} label={single ? '한 장면씩 옮기기' : '두 영상 함께 한 장면씩 옮기기'} valueText={tl.valueText} disabled={!canSync} onStart={jogRelStart} onStep={jogRel} />
        <Pressable ref={speedTrigger} testID="compare-speed-trigger" accessibilityRole="button" accessibilityLabel={`재생 속도 ${rateLabel(rate)}`}
          accessibilityHint="눌러 배속을 고릅니다" accessibilityState={{ expanded: !!speedBox }} onPress={openSpeed} style={({ pressed }) => [st.rate, pressed && st.pressedRate]}>
          <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.buttonCompact, st.rateText]}>{rateLabel(rate)}</Text>
        </Pressable>
      </View>
    </View>
  );
  const sideJog = (s: SideKey) => {
    const ready = !!infoOf(s)?.ready;
    const S = s.toUpperCase();
    return {
      wheel: <JogWheel tag={S} label={`${S} 영상 한 장면씩 옮기기`} valueText={clock(times[s])} disabled={!ready} onStart={() => jogSideStart(s)} onStep={(n) => jogSide(s, n)} />,
      steps: (
        <View style={st.jogSteps}>
          <IconBtn icon="chevron-left" color="#EEF6FC" label={`${S} 이전 장면`} disabled={!ready} onPress={() => nudgeSide(s, -1)} />
          <Text maxFontSizeMultiplier={FS_MAX} adjustsFontSizeToFit numberOfLines={1} style={st.jogTime}>{clock(times[s])}</Text>
          <IconBtn icon="chevron-right" color="#EEF6FC" label={`${S} 다음 장면`} disabled={!ready} onPress={() => nudgeSide(s, 1)} />
        </View>
      ),
    };
  };
  const ja = sideJog('a');
  const jb = sideJog('b');
  const jogCard = (
    <View testID="compare-jog" style={[st.transportCard, st.jogCard]}>
      <VideoGlass mode={glass} />
      <View style={st.jogRow}>{ja.wheel}{chainNode}{jb.wheel}</View>
      <View style={st.jogRow}>{ja.steps}<View style={st.chainGap} />{jb.steps}</View>
    </View>
  );
  const timelineNode = (
    <Timeline
      leading={playNode}
      trailing={<Press accessibilityRole="button" accessibilityLabel={audioSide === 'none' ? '영상 소리 켜기' : '영상 소리 끄기'}
        onPress={() => edit({ ...docRef.current, transport: { ...docRef.current.transport, audio: audioSide === 'none' ? focus : 'none' } })} style={st.play}>
        <Icon name={audioSide === 'none' ? 'volume-x' : 'volume-2'} size={18} color="#F5FAFF" />
      </Press>}
      value={tl.value}
      min={tl.min}
      max={tl.max}
      step={tl.step}
      disabled={tl.disabled}
      label={tl.label}
      valueText={tl.valueText}
      markers={markers}
      loop={loop}
      loopEdit={loopEdit}
      selectedHandle={handle}
      onStart={() => {
        takeControl();
        transport.pause();
      }}
      onSeek={userSeek}
      onJump={(m) => userSeek(m.t)}
      onCluster={() => undefined}
      onHandle={setLoopEdge}
      onHandleSelect={setHandle}
    />
  );
  const statusText = phase === 'error' ? '두 영상을 같은 자리로 맞추지 못했어요. 다시 재생해 주세요.' : null;
  const chooseView = (view: 'split' | 'overlay') => {
    setUi(INITIAL_UI);
    setAdjustPair(null);
    editPresent(p => setPresentView(p, view));
  };
  const adjusting = stageView === 'overlay' && adjustPair === pairKey && !ui.inspector && ui.context === 'view' && !editing && !toolsHidden;
  const overlayControls = stageView === 'overlay' && present && ui.context === 'view' && !ui.inspector && (
    <View style={[st.overlayStrip, { backgroundColor: c.card }, landscape && st.overlaySide]}>
      <View style={st.opacityRow}>
        <Text maxFontSizeMultiplier={FS_MAX} style={[TYPE.sub, { color: c.ink }]}>B {Math.round(present.opacity * 100)}%</Text>
        <View style={{ flex: 1, marginHorizontal: 8 }}>
          <Scrubber value={present.opacity} max={1} step={0.05} label="B 진하기" valueText={`${Math.round(present.opacity * 100)}퍼센트`}
            onSeek={n => editPresent(p => setPresentOpacity(p, n))} />
        </View>
      </View>
      <View style={st.overlayButtons}>
        <TextBtn label={adjusting ? '완료' : 'B 위치'} on={adjusting} onPress={() => {
          if (!adjusting) stopAll();
          setAdjustPair(adjusting ? null : pairKey);
        }} />
      </View>
    </View>
  );

  return (
    <View
      ref={rootRef}
      style={{ flex: 1, backgroundColor: c.page, paddingTop: editing ? inset.top : 0, paddingLeft: inset.left, paddingRight: inset.right }}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        const h = Math.round(e.nativeEvent.layout.height);
        if (w !== rootSize.w || h !== rootSize.h) { setSpeedBox(null); setRootSize({ w, h }); }
        /* 자판 윗변과 견줄 화면 아래 끝(창 좌표) */
        rootRef.current?.measureInWindow?.((_x: number, y: number) => Number.isFinite(y) && Math.round(y) !== rootY && setRootY(Math.round(y)));
      }}
    >
      <Stack.Screen options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />
      {/* 영상만 보는 동안 상태 막대를 밝게 한다. */}
      {screenFocused && toolsHidden ? <StatusBar style="light" /> : null}
      {/*
       * 머리 — 뒤로 · 보기 방식 또는 이름 · 저장 상태 · 더보기. 안전 영역 안에 독립된 줄로 놓아 영상을 가리지 않는다.
       * 메모를 쓰는 동안은 걷고(편집 줄에 닫기 · 저장이 있다 — SS03), 도구를 숨기면 걷고 '도구 보이기' 하나만 남긴다(IM06)
       */}
      {!editing && !toolsHidden ? (
        <View style={{ paddingTop: inset.top, backgroundColor: c.page, borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }}>
        <View style={st.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel={ui.inspector ? '작은 창 닫기' : ui.context !== 'view' ? '도구 끝내기' : '뒤로'} onPress={back} hitSlop={4} style={st.barButton}>
            <Icon name="back" size={22} color={c.link} />
          </Pressable>
          {bSrc ? (
            <View style={st.modeSwitch}>
              <Seg label="비교 보기 방식" value={stageView === 'overlay' ? 'overlay' : 'split'} onChange={chooseView} compact
                options={[{ value: 'split', label: '분할' }, { value: 'overlay', label: fs > 1.35 ? '겹침' : '겹쳐 보기', a11y: '겹쳐 보기' }]} />
            </View>
          ) : (
            <View style={st.barMid}>
              <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={FS_MAX} style={[TYPE.card, st.barTitle, { color: c.ink }]}>{doc.title}</Text>
            </View>
          )}
          {!saveFailed && (
            <View accessible accessibilityLabel={saveText} accessibilityLiveRegion="polite" style={st.saveStatus}>
              {save === 'saving' ? <ActivityIndicator color={c.muted} /> : save === 'saved' ? <Icon name="circle-check" size={16} color={c.muted} /> : null}
            </View>
          )}
          <Press accessibilityRole="button" accessibilityLabel="더 보기" onPress={more} style={[st.barButton, { backgroundColor: c.chip }]}>
            <Icon name="ellipsis" size={22} color={c.link} />
          </Press>
        </View>
        {saveFailed ? (
          <Press accessibilityRole="button" accessibilityLabel={`${saveText}, 다시 저장하기`} accessibilityLiveRegion="polite" onPress={() => (saver.schedule(docRef.current), void saver.flush())} style={[st.saveFail, { backgroundColor: withAlpha(c.danger, 0.2) }]}>
            <Text numberOfLines={2} maxFontSizeMultiplier={FS_MAX} style={[TYPE.sub, { color: c.danger }]}>
              {save === 'conflict' ? '다른 곳에서 바뀌었어요 · 사본으로 남겼어요' : '저장하지 못했어요 · 눌러서 다시 저장'}
            </Text>
          </Press>
        ) : null}
        </View>
      ) : null}

      <View style={{ flex: 1, flexDirection: landscape && !editing ? 'row' : 'column' }}>
        <View style={{ flex: 1 }}>
          {/* 무대 — 남는 자리 전부. 영상은 실제 비율로, 타임라인 쪽에 붙여서. 메모를 쓰는 동안은 작은 정지 미리보기 */}
          <View
            testID="compare-stage"
            style={st.stage}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              const h = Math.round(e.nativeEvent.layout.height);
              if (!stageSize || stageSize.w !== w || stageSize.h !== h) setStageSize({ w, h });
            }}
          >
            <Pane
              key={aSrc?.id ?? 'a'}
              {...paneProps('a')}
              rect={plan?.slots.a ?? null}
              onReplace={() => openPick('a', errA && (errA.kind === 'missing' || errA.kind === 'gone') ? (aSrc?.id ?? null) : null)}
            />
            {bSrc ? <Pane key={bSrc.id} {...paneProps('b')} rect={plan?.slots.b ?? null} onReplace={() => openPick('b', errB && (errB.kind === 'missing' || errB.kind === 'gone') ? bSrc.id : null)} /> : null}
            {adjusting && overlayMaps && !errA && !errB && (
              <OverlayAdjust key={pairKey} base={overlayMaps.registrationBase} value={overlay.reg} onChange={reg => {
                const d = docRef.current;
                const p = activePair(d);
                if (p && pairKeyOf(d) === pairKey) edit(updatePair(d, { overlay: { ...p.overlay, reg } }));
              }} />
            )}
            {statusText ? (
              <Text style={[st.status, { top: headerH + 6, color: c.danger, backgroundColor: c.card }]} maxFontSizeMultiplier={FS_MAX} accessibilityLiveRegion="polite">
                {statusText}
              </Text>
            ) : null}
            {!editing && !toolsHidden && (
              <View
                pointerEvents="box-none"
                onLayout={(e) => {
                  const h = Math.ceil(e.nativeEvent.layout.height);
                  if (h !== dockH) setDockH(h);
                }}
                style={[st.videoDock, { bottom: dockBottom }, landscape && dockSlotW > 0 && { right: SPACE.side + dockSlotW }]}
              >
                {jogging ? (
                  jogCard
                ) : (
                  <>
                    <View testID="compare-floating-playback" style={st.playerCard}>
                      <VideoGlass mode={glass} />
                      {timelineNode}
                    </View>
                    {!footerTransport && transportCard}
                  </>
                )}
              </View>
            )}
            {inspNode && !inspSide ? (
              <View testID="compare-inspector-stage" style={[st.inspWrap, { bottom: playerInset + 6 }]}>
                {inspNode}
              </View>
            ) : null}
          </View>
          {editing && noteEdit ? (
            <View style={[st.controls, { backgroundColor: c.card, paddingBottom: editPad }]}>
              <NoteEditor
                key={noteEdit.key}
                title="메모"
                initial={draftOf(noteEdit.key)?.text ?? noteEdit.edit?.text ?? ''}
                initialCaret={draftOf(noteEdit.key)?.caret}
                plan={editPlan}
                width={contentW - 16}
                onDraft={onDraft}
                onClose={() => closeNoteEditor(true)}
                onDiscard={() => closeNoteEditor(false)}
                onSave={(raw) => {
                  const t = raw.trim();
                  if (!t) return closeNoteEditor(false);
                  if (noteEdit.edit) edit(editNote(docRef.current, noteEdit.edit.id, t));
                  else edit(addNote(docRef.current, { sourceId: null, t: null, text: t }, nowIso()));
                  closeNoteEditor(false);
                }}
              />
            </View>
          ) : !toolsHidden && !landscape && (overlayControls || footerTransport) ? (
            <View style={[st.controls, { backgroundColor: c.card }]}>
              {overlayControls}
              {footerTransport && transportCard}
            </View>
          ) : null}
          {!landscape && !editing && !toolsHidden ? (
            <View style={[st.controls, { backgroundColor: c.page, paddingBottom: inset.bottom + PLAYER_INSET, paddingTop: PLAYER_INSET }, dockSlotW > 0 && st.controlsWithDock]}>
              <View style={dockSlotW > 0 ? st.ctxBeside : undefined}>{ctxNode}</View>
              {/* AI 코치 버튼 칸(오른쪽 끝) — 버튼은 뿌리 층(coach/dock.tsx)이 이 자리에 그린다 */}
              {dockSlotW > 0 ? <View pointerEvents="none" style={st.dockSlot} /> : null}
            </View>
          ) : null}
        </View>
        {landscape && !editing && !toolsHidden ? (
          <View
            testID="compare-side"
            style={[st.sideCol, { width: sideW, backgroundColor: c.card, paddingTop: 4, paddingBottom: inset.bottom + 4 }]}
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h !== sideH) setSideH(h);
            }}
          >
            {overlayControls}
            {inspNode ? <View testID="compare-inspector-side">{inspNode}</View> : ctxNode}
          </View>
        ) : null}
      </View>

      {speedBox && (
        <View style={st.speedLayer} accessibilityViewIsModal onAccessibilityEscape={closeSpeed}>
          <Pressable testID="compare-speed-dismiss" accessibilityRole="button" accessibilityLabel="배속 선택 닫기"
            style={StyleSheet.absoluteFill} onPress={closeSpeed} />
          <View pointerEvents="box-none" style={{ position: 'absolute', right: rootSize.w - speedBox.x - speedBox.w,
            bottom: rootSize.h - speedBox.y - speedBox.h, width: Math.min(430, speedBox.w) }}>
            <SpeedRail value={rate} width={Math.min(430, speedBox.w)} glass={glass} onDismiss={closeSpeed}
              onChange={next => {
                const current = docRef.current;
                if (current.transport.rate !== next) edit({ ...current, transport: { ...current.transport, rate: next } });
              }} />
          </View>
        </View>
      )}

      {/* 도구를 숨긴 동안 늘 닿는 '도구 보이기'(44pt, 안전 영역 안 오른쪽 위) — 뒤로 · 영상 누르기로도 돌아온다 */}
      {toolsHidden ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={chromeText.restoreLabel}
          accessibilityHint={chromeText.hint ?? undefined}
          onPress={() => chromeDo({ type: 'show' })}
          style={[st.restore, { top: inset.top + 8, right: inset.right + 8, backgroundColor: COMPARE_BLACK.scrim }]}
        >
          <Icon name="menu" size={22} color="#fff" />
        </Press>
      ) : null}
      {sheet?.kind === 'title' ? (
        <TextSheet title="비교 이름" initial={doc.title} placeholder="예: 11월 불펜 vs 10월" max={40} onClose={() => setSheet(null)} onDone={(t) => (edit(rename(docRef.current, t)), setSheet(null))} />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: CONTROL.icon, paddingHorizontal: SPACE.side },
  restore: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  barButton: { width: CONTROL.icon, height: CONTROL.icon, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  barMid: { flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  barTitle: { textAlign: 'center' },
  modeSwitch: { flex: 1, alignItems: 'center' },
  saveStatus: { width: 20, alignItems: 'center' },
  overlayStrip: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap },
  overlaySide: { flexDirection: 'column', alignItems: 'stretch' },
  opacityRow: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, minHeight: 44 },
  overlayButtons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: CONTROL.gap },
  saveFail: { minHeight: CONTROL.compact, marginHorizontal: SPACE.side, borderRadius: RADIUS.control, paddingHorizontal: 10, justifyContent: 'center' },
  stage: { flex: 1, minHeight: 0, backgroundColor: COMPARE_BLACK.stage },
  videoDock: { position: 'absolute', zIndex: 4, left: SPACE.side, right: SPACE.side, gap: 4 },
  playerCard: { minHeight: PLAYER_HEIGHT, justifyContent: 'center', paddingHorizontal: 6 },
  transportCard: { paddingHorizontal: 6 },
  covered: { opacity: 0 },
  rate: { alignItems: 'center', justifyContent: 'center', minWidth: 48, minHeight: 44, paddingHorizontal: 10 },
  pressedRate: { opacity: 0.6 },
  rateText: { color: '#B1EBFF', fontVariant: ['tabular-nums'] },
  speedLayer: { ...StyleSheet.absoluteFill, zIndex: 20 },
  inspWrap: { position: 'absolute', zIndex: 4, left: 6, right: 6, bottom: 6, alignItems: 'center' },
  status: { position: 'absolute', zIndex: 3, left: 8, right: 8, top: 6, fontSize: 13, lineHeight: 18, padding: 6, borderRadius: 8, overflow: 'hidden', textAlign: 'center' },
  controls: { paddingHorizontal: SPACE.side, gap: CONTROL.gap, paddingTop: 4 },
  controlsWithDock: { flexDirection: 'row', alignItems: 'flex-end' },
  dockSlot: { width: DOCK.button, height: DOCK.button },
  ctxBeside: { flex: 1, minWidth: 0 },
  transportRow: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap, minHeight: 48 },
  chain: { width: 44, height: 44, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  chainGap: { width: 44 },
  jogCard: { paddingVertical: 4, gap: 2 },
  jogRow: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap, minHeight: 44 },
  jogSteps: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  jogTime: { flex: 1, textAlign: 'center', color: '#EEF6FC', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  play: { width: CONTROL.icon, height: CONTROL.compact, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  dock: { flexDirection: 'row', alignItems: 'stretch', gap: CONTROL.gap, minHeight: CONTROL.height },
  dockCol: { flexDirection: 'row', flexWrap: 'wrap', gap: CONTROL.gap, alignContent: 'flex-end' },
  dockItem: { flex: 1, minHeight: CONTROL.height, minWidth: CONTROL.icon, borderRadius: RADIUS.inset, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 },
  dockText: { fontSize: 11, fontWeight: '600' },
  ctxRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  sideCol: { paddingHorizontal: 6, paddingTop: 4, justifyContent: 'center', gap: CONTROL.gap },
  ctxWrap: { flexWrap: 'wrap' },
  colorBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  colorDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  tag: { position: 'absolute', top: 6, color: '#fff', fontSize: 12, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', backgroundColor: 'rgba(16,40,59,0.72)' },
});
