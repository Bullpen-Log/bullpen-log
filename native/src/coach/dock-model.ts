/**
 * AI 코치 하단 버튼(S) — 어디에 · 어떤 모양으로 둘지 정하는 순수 계산(2026-12-06 01 · AI 코치 계약, 08 · 공통 UI 셸).
 * RN 없이 node 시험(scripts/native-coach-dock-selftest.mts)이 그대로 읽는다.
 *
 * 기본은 '보인다'(2026-12-06 두 번째 지시) — 로그인한 싱커의 모든 화면에 코치 입구 하나. 새 화면은 아무것도 안 해도 따라온다.
 * - bar: 하단바가 보이는 싱커 탭 화면 — 하단바 오른쪽 끝 옆(8pt 사이, 세로 가운데)에 52pt 동그라미(2026-12-07 R3). 너무 좁아 둘이 한 줄에
 *   못 들어가면(칸이 44pt 밑) 하단바 오른쪽 끝 위.
 * - circle: 하단바가 없는 화면(쌓인 화면 · 셸 안에서 하단바를 숨긴 웹 화면) — 하단바 유리가 오른쪽으로 모여 그 동그라미가 된다.
 * - hidden: DOCK_HIDDEN_ROUTES 의 예외(설정 · 코치 자신 · 로그인 · 촬영 같은 몰입 화면 · 다른 하단바를 가진 공간)와 자판,
 *   잠깐 덮는 투명 창(메뉴 · 입력 카드). 창(시트)이 덮으면 밑 화면의 모양을 그대로 둔다 — 닫히면 그 자리 그대로.
 *   코치 창(coach-chat · coach-chats 대화 목록 · coach-settings)도 창이라 밑 화면의 모양 그대로 둔다(R3) — 창이 버튼을 덮고 있다가, 닫혀 비켜나는 그 장면에 버튼이 이미 제자리에
 *   있다(예전엔 코치가 위에 있는 동안 숨겼다가 화면 차례가 바뀐 뒤 다시 그려, 창이 비킨 뒤 약 0.45초 늦게 보였다 — 12-07 녹화).
 *
 * 움직임은 하나의 진행 값 p(0 = 하단바, 1 = 동그라미)로 그린다 — 접힘과 펼침이 같은 식을 거꾸로 지나 언제 끊겨도 제자리로 돌아간다.
 */

import { lessonRail } from '~/coach/dock-lesson';
import { ICON_BAR, ICON_BAR_RESERVE, TAB_MOTION, iconBarLayout, iconBarPaintedBottom, pitchLead, systemTabLayout } from '~/shell/tab-bar-motion';

export type DockPresentation = 'bar' | 'circle' | 'hidden';

/** Keep the bar button and its artwork fixed. Only the standalone circle stretches. */
export function dockFeedback(shown: DockPresentation, reduceMotion: boolean) {
  const stretch = shown === 'circle' && !reduceMotion;
  return { stretch, glow: shown !== 'hidden' && !stretch };
}

/** 뿌리 화면 묶음의 한 칸(expo-router 뿌리 Stack) — name 은 app/ 아래 파일 이름('index' · 'pitch/compare' · 'lab/[id]') */
export type DockRoute = { name: string; key: string; params?: Record<string, unknown> };

/**
 * 버튼을 두지 않는 화면 — 이유가 있는 것만. 새로 넣을 때는 까닭을 한 줄로 적는다.
 * - 'settings': 설정 동안 숨긴다. 'notice'는 아래 화면의 버튼을 덮는 시트다.
 * - 'coach-chat' · 'coach-settings' · 'coach-notify' · 'coach-memory' · 'coach-start': 코치가 열려 있으면 코치 화면의 조작이 맡는다(알림 화면에서 떠 있는 버튼이 요일 칸을
 *   가렸다 — 2026-12-16).
 * - 'login' · 'signup' · 'intake': 로그인 전 · 공개 초대.
 * - 'velocity' · 'pitch-reading' · 'lab/new': 카메라 촬영 · 가로 훈련 — 화면 전체가 조작부.
 * - 'org/…' · 'community/…' · 'meetup/…': 제 하단바를 가진 공간(왼쪽 끝 둥근 ← 와 겹친다) — 싱커 하단바 기능 밖.
 */
export const DOCK_HIDDEN_ROUTES: readonly RegExp[] = [
  /^(settings|more)$/,
  /^coach-(chat|settings|notify|memory|start)$/,
  /^(login|signup|intake)$/,
  /^(velocity|pitch-reading|lab\/new)$/,
  /^(org|community|meetup)(\/|$)/,
];

/**
 * 잠깐 덮는 창 — 시트(modal · formSheet)는 밑 화면 모양을 그대로 두고(덮여 있다가 닫히면 그대로), 투명 창(transparentModal)은 비쳐 보이는
 * 버튼이 눌리지 않으니 숨긴다. app/_layout.tsx 의 presentation 과 같은 표.
 */
export const DOCK_SHEETS: readonly RegExp[] = [/^(my-videos\/(new|add)|pitch\/import|nutrition\/add|profile|org\/pick|settings|notice|coach-chat|coach-chats|coach-settings|coach-notify|coach-memory)$/];
export const DOCK_COVERS: readonly RegExp[] = [/^(more|checkin|pitch\/edit)$/];

/** 그날 화면(pitch/[date])은 바로 입력이면 가운데 카드(투명 창), 아니면 시트 — _layout.tsx isDirectPitchEntry 와 같다 */
const directPitchEntry = (r: DockRoute) => r.name === 'pitch/[date]' && (r.params?.fromHome === '1' || r.params?.fromRecords === '1');
const isCover = (r: DockRoute) => DOCK_COVERS.some((x) => x.test(r.name)) || directPitchEntry(r);
const isSheet = (r: DockRoute) => DOCK_SHEETS.some((x) => x.test(r.name)) || (r.name === 'pitch/[date]' && !directPitchEntry(r));
export const isDockHiddenRoute = (name: string): boolean => DOCK_HIDDEN_ROUTES.some((r) => r.test(name));
/** 코치 창 — 위에 떠 있어도 밑 화면의 버튼 모양 · 자리를 그대로 둔다(창이 덮고 있다, 닫히면 곧바로 보인다) */
const COACH_SHEET = /^coach-(chat|chats|settings|notify|memory)$/;
export const isCoachSheet = (name: string): boolean => COACH_SHEET.test(name);

type NavLike = { index?: number; routes?: readonly { key: string; name: string; params?: object; state?: unknown }[] } | null | undefined;

/**
 * expo-router 뿌리 상태에서 앱 화면 묶음(app/_layout.tsx 의 Stack)을 꺼낸다 — 셸('index')이 든 묶음. 감싼 칸이 있으면 보이는 칸을 따라 내려간다.
 * 못 찾으면(첫 그림 전) 빈 묶음 → 숨김.
 */
export function stackOf(state: unknown): DockRoute[] {
  let s = state as NavLike;
  for (let depth = 0; s && depth < 5; depth += 1) {
    const routes = s.routes ?? [];
    if (routes.some((r) => r.name === 'index')) return routes.map((r) => ({ name: r.name, key: r.key, params: r.params as Record<string, unknown> | undefined }));
    const focused = routes[s.index ?? routes.length - 1];
    s = focused?.state as NavLike;
  }
  return [];
}

/** 맨 위가 창이면 그 밑의 '화면'(창이 아닌 것)을 찾는다 — 버튼 모양은 그 화면이 정한다 */
export function dockBase(stack: readonly DockRoute[]): { base: DockRoute | null; top: DockRoute | null; covered: boolean } {
  const top = stack.at(-1) ?? null;
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const r = stack[i];
    if (!isSheet(r) && !isCover(r)) return { base: r, top, covered: i < stack.length - 1 };
  }
  return { base: null, top, covered: false };
}

/** iOS 가 창으로 띄우는 화면(app/_layout.tsx 의 presentation) — 뿌리에 얹은 버튼보다 앞에 온다 */
const isPresented = (r: DockRoute) => isSheet(r) || isCover(r);
/**
 * 보이는 화면 밑에 창이 깔려 있나(COACH-V2-5000-R2) — 코치가 기록 창을 열고, 거기서 링크로 비교 화면을 열면 비교도 그 창 안에 그려져 뿌리의 버튼을 덮었다.
 * 이때는 버튼을 창보다 앞에 그린다(dock.tsx)
 */
export function dockAbove(stack: readonly DockRoute[]): boolean {
  const { base } = dockBase(stack);
  const at = base ? stack.findLastIndex((r) => r.key === base.key) : -1;
  return at > 0 && stack.slice(0, at).some(isPresented);
}

/** 셸(app/index.tsx)이 알려 주는 지금 상태 — dock-store.ts */
export type DockShellState = {
  /** 로그인한 싱커 계정의 셸이 붙었고 오늘을 안다 */
  ready: boolean;
  /** 코치를 열 수 있다(출시 정책) — 유료 · 동의 · 나이는 누를 때 코치 화면이 본다 */
  coach: boolean;
  /** 셸 밑의 싱커 하단바가 보인다 */
  barShown: boolean;
  /** 팀 · 레슨장 공간 — 제 하단바가 있어 이 기능 밖 */
  inOrg: boolean;
  /** 코치 탭 화면 — 코치 자신이라 버튼을 두지 않는다 */
  onCoachTab: boolean;
  /** 셸 안에서 버튼을 두지 않는 웹 자리(웹 설정 · 내 정보 창, 웹 알림, 체크인 흐름) */
  shellHidden: boolean;
};

/** 화면이 버튼 자리를 정해 줄 때(coach/dock-store.ts useCoachDockSlot) — 창 왼쪽 · 바닥에서 잰 52pt 칸, 또는 이 화면 동안 숨김 */
export type DockSlot = { left: number; bottom: number } | 'hidden';

export type DockInput = DockShellState & {
  stack: readonly DockRoute[];
  keyboard: boolean;
  /** 밑 화면이 정한 자리(없으면 기본 자리) */
  slotOf?: (key: string) => DockSlot | null;
};

export function dockPresentation(i: DockInput): DockPresentation {
  if (!i.ready || !i.coach || i.inOrg || i.keyboard) return 'hidden';
  const { base, top, covered } = dockBase(i.stack);
  if (!base || !top) return 'hidden';
  /* 창보다 앞에 그리는 버튼은 그 위에 또 창(코치 · 시트)이 뜨면 그 창까지 덮는다 — 그동안은 숨긴다 */
  if (covered && dockAbove(i.stack)) return 'hidden';
  if ((isDockHiddenRoute(top.name) && !isCoachSheet(top.name)) || isDockHiddenRoute(base.name) || isCover(top)) return 'hidden';
  if (i.slotOf?.(base.key) === 'hidden') return 'hidden';
  if (base.name === 'index') {
    if (i.onCoachTab || i.shellHidden) return 'hidden';
    return i.barShown ? 'bar' : 'circle';
  }
  return 'circle';
}

/** 알림 시트 밑의 버튼은 같은 자리에 그리되 손가락과 화면 읽기는 시트가 받는다. */
export function dockAcceptsInput(shown: DockPresentation, top: DockRoute | null): boolean {
  return shown !== 'hidden' && top !== null && top.name !== 'notice';
}

/**
 * 하단바 · 버튼 치수. Bar presentation (SINKER-TAB-GLASS r1): the rail and the Coach disc are both 62 pt painted
 * (shell/tab-bar-motion ICON_BAR) on one centerline. Circle presentation and custom toolbar slots keep the 52 pt hit cell
 * and the 56 pt painted disc.
 */
export const DOCK = {
  button: 52, // Circle hit frame and custom toolbar slots.
  paintedButton: 56,
  barHeight: ICON_BAR.painted,
  lift: 10,
  lineMax: 448,
  side: 20,
  /** 하단바와 그 옆 동그라미 사이(R3) */
  gap: 8,
  /** 동그라미를 옆에 두고도 하단바 칸이 이만큼은 넓어야(손가락 칸 44pt) — 모자라면 하단바 오른쪽 끝 위로 */
  minCell: 44,
  /** 자판이 잠깐 깜빡이거나 웹이 막대를 잠깐 껐다 켜는 동안은 버튼을 그대로 둔다(접힘을 일으키지 않게) */
  hideDelayMs: 300,
} as const;

export type DockGeometry = {
  /** 하단바 줄 왼쪽 끝(화면 왼쪽에서) — the expanded rail starts here */
  left: number;
  /** 하단바 줄 폭(rail + gap + Coach) */
  line: number;
  /** 하단바 칸 수(코치 칸 제외) */
  tabs: number;
  /** 펼친 하단바(painted) 폭 — 옆에 동그라미를 두면 그만큼(62 + 8) 좁다 */
  barWidth: number;
  /** 하단바 painted 밑변(이 층 좌표 — 층 전체가 TAB_MOTION.bottomRaise 만큼 올라가 있다) */
  barBottom: number;
  /** 하단바 옆에 둘 수 있나(false 면 하단바 오른쪽 끝 위) */
  beside: boolean;
  /** 하단바 화면의 S(painted 62) 자리 — 펼친 상태 */
  barDiscLeft: number;
  barDiscBottom: number;
  /** 하단바 없는 화면의 동그라미 밑변 — 하단바 옆 S 와 같은 높이(화면이 자리를 정하면 그 칸) */
  circleBottom: number;
  /** 동그라미의 왼쪽 끝 — 기본은 하단바 줄의 오른쪽 끝(하단바 옆 S 와 같은 자리) */
  circleLeft: number;
};

/** 하단바 옆에 동그라미를 둘 자리(폭: painted 62 + 사이 8) — 옆에 못 두면 0. 셸 하단바(tab-bar.tsx trail)가 이만큼 줄어든다 */
export const DOCK_RESERVE = ICON_BAR_RESERVE;

/** 하단바 줄(하단바 + 옆 동그라미) 폭 · 왼쪽 끝 — 셸 하단바와 같은 식(양옆 20 · 안전 영역 · 최대 448, 가운데) */
function lineOf(win: number, inset: { left: number; right: number }) {
  const padL = Math.max(DOCK.side, inset.left);
  const padR = Math.max(DOCK.side, inset.right);
  const room = Math.max(0, win - padL - padR);
  const line = Math.min(room, DOCK.lineMax);
  return { line, left: padL + (room - line) / 2 };
}

/** 하단바 옆에 동그라미를 둘 수 있나 — 남는 칸이 tabCount 개 모두 44pt 이상(안쪽 여백 4 + 4 를 빼고) */
export function dockBeside(win: number, inset: { left: number; right: number }, tabCount: number, pitching = false): boolean {
  const { line } = lineOf(win, inset);
  const lead = pitching ? pitchLead(line - DOCK_RESERVE) : 0;
  return (line - lead - DOCK_RESERVE - 2 * ICON_BAR.pad) / Math.max(1, tabCount) >= DOCK.minCell;
}

/** 셸 하단바가 오른쪽에 비울 폭(옆에 못 두면 0) */
export const dockBarReserve = (win: number, inset: { left: number; right: number }, tabCount: number, pitching = false): number =>
  dockBeside(win, inset, tabCount, pitching) ? DOCK_RESERVE : 0;

export function dockGeometry(win: number, inset: { left: number; right: number; bottom: number }, tabCount = 4, pitching = false): DockGeometry {
  const row = lineOf(win, inset);
  const beside = dockBeside(win, inset, tabCount, pitching);
  // The return overlay and its hit testing must start after the exit disc.
  const lead = pitching ? pitchLead(row.line - (beside ? DOCK_RESERVE : 0)) : 0;
  const left = row.left + lead;
  const line = row.line - lead;
  const barWidth = beside ? line - DOCK_RESERVE : line;
  /* One raise: iconBarPaintedBottom is in window coordinates, this layer already sits TAB_MOTION.bottomRaise higher */
  const barBottom = iconBarPaintedBottom(inset.bottom) - TAB_MOTION.bottomRaise;
  const circleLeft = left + line - DOCK.button;
  return {
    left,
    line,
    tabs: Math.max(1, tabCount),
    barWidth,
    barBottom,
    beside,
    barDiscLeft: left + line - DOCK.barHeight,
    barDiscBottom: beside ? barBottom : barBottom + DOCK.barHeight + DOCK.gap,
    circleBottom: circleBottomOf(inset.bottom),
    circleLeft,
  };
}

/**
 * Bar presentation frames at compact progress k (0 expanded, 1 compact) — the same layout as the visible rail, so the
 * Coach disc, the ghost rail of a fold and the live rail agree in every frame. Disc and rail keep one centerline.
 */
export function dockBarFrames(g: DockGeometry, k: number, system = false, fold = 0, lift = 0, free = 0) {
  'worklet';
  const l = system
    ? systemTabLayout(g.line, g.tabs, g.beside, k, fold, lift, free)
    : iconBarLayout(g.line, g.tabs, g.beside, k, free);
  const center = g.barBottom + DOCK.barHeight / 2;
  const railBottom = center - l.railHeight / 2;
  // The disc, S artwork, hit target and sheet anchor share a fixed frame throughout scrolling.
  return {
    layout: l,
    rail: { left: g.left + l.railLeft, width: l.railWidth, height: l.railHeight, bottom: railBottom },
    disc: { left: g.barDiscLeft, bottom: g.barDiscBottom, size: DOCK.barHeight },
  };
}

/** 하단바 화면에서 본문 끝이 버튼 밑에 깔리지 않게 더 비울 높이 — 영상 비교 목록처럼 동그라미가 줄 위에 서는 화면(52 + 10) */
export const DOCK_CLEARANCE = DOCK.lift + DOCK.button;
/** 버튼이 하단바 위에 설 때(좁은 화면)만 — painted 62 disc above an 8 pt gap. 옆에 서면 하단바 높이 안이라 0 */
export const DOCK_BAR_STACK_CLEARANCE = DOCK.gap + DOCK.barHeight;
export const dockBarClearance = (beside: boolean): number => (beside ? 0 : DOCK_BAR_STACK_CLEARANCE);

/**
 * 하단바 없는 화면의 기본 자리 동그라미 밑변 — 예전 60pt 하단바 줄의 가운데(밑변 + 4). 홈 막대 없는 기기는 16.
 * SINKER-TAB-GLASS r1 keeps the circle presentation where it was (detail screens' bottom padding depends on it); only the bar
 * presentation got the 62 pt rail and the raise.
 */
const CIRCLE_ROW = 60;
function circleBottomOf(insetBottom: number): number {
  return Math.max(insetBottom - 13, 12) + (CIRCLE_ROW - DOCK.button) / 2;
}

/*
 * 동그라미가 서는 화면의 바닥 자리 비우기(2026-12-07, R2 검수 4번 — 바닥까지 내려간 목록 · 바닥 단추 줄이 기본 자리 동그라미 밑에 깔렸다).
 * - 굴리는 본문: 끝 여백을 동그라미 윗변 + DOCK_ROOM_GAP 까지(dockScrollBottom). 이미 넉넉하면 그대로.
 * - 바닥에 붙은 단추 줄: 줄 맨 앞에 버튼 칸을 비우고 동그라미를 그 칸에 세운다(coach/dock-room.tsx DockRowSlot — 영상 비교 도구 줄과 같은 방식).
 * 숨는 화면 · 창(시트 · 투명 창) · 셸은 비우지 않는다 — 창은 iOS 가 버튼 위에 그리고, 셸은 하단바(DOCK_CLEARANCE)가 맡는다.
 */
export const DOCK_ROOM_GAP = 16;

/** 이 화면(뿌리 Stack 의 칸 이름)에 기본 자리 동그라미가 설 수 있나 — 그날 화면(pitch/[date])은 시트 · 가운데 카드라 아니다 */
export function dockCircleRoute(name: string): boolean {
  if (name === 'index' || name === 'pitch/[date]') return false;
  return !isDockHiddenRoute(name) && !DOCK_SHEETS.some((r) => r.test(name)) && !DOCK_COVERS.some((r) => r.test(name));
}

/** 기본 자리 동그라미의 윗변(화면 바닥에서) */
export const dockCircleTop = (insetBottom: number): number => circleBottomOf(insetBottom) + DOCK.button;

/** 굴리는 본문의 끝 여백 — 끝이 동그라미 위에서 끝나게. base 가 이미 넉넉하면 그대로 */
export const dockScrollBottom = (base: number, insetBottom: number): number => Math.max(base, dockCircleTop(insetBottom) + DOCK_ROOM_GAP);

/** 줄 칸(창 안 윗변 y · 높이 h)에 세운 동그라미의 밑변(화면 바닥에서) — 칸 가운데 */
export const dockRowSlotBottom = (y: number, h: number, winH: number): number => Math.round(winH - y - (h + DOCK.button) / 2);

/*
 * 바닥 줄 · 막대 옆 자리는 오른쪽 끝(2026-12-07 R3 — 하단바 옆 S 와 같은 쪽). 줄이 좁아 단추가 너무 줄면(minRow) 옆 칸을 비우지 않고 줄 오른쪽 끝
 * 바로 위(8pt)에 세운다 — 단추는 원래 폭 그대로 누를 수 있다.
 */
export const DOCK_ABOVE_GAP = 8;

/** 오른쪽 여백 right 인 줄의 오른쪽 끝 칸에 선 동그라미의 왼쪽 끝(창) */
export const dockSlotLeft = (win: number, right: number): number => win - right - DOCK.button;

/** 줄 안쪽 폭(창 - 양옆 여백)에서 옆 칸(52 + 사이 reserveGap)을 빼고도 단추 줄이 minRow 이상 남나 */
export const dockRowFits = (win: number, left: number, right: number, reserveGap: number, minRow: number): boolean =>
  win - left - right - (DOCK.button + reserveGap) >= minRow;

/** 줄(창 안 윗변 y) 오른쪽 끝 바로 위에 세운 동그라미의 밑변(화면 바닥에서) */
export const dockAboveRowBottom = (y: number, winH: number): number => Math.round(winH - y + DOCK_ABOVE_GAP);

/** READABLE(lib/layout CONTENT_MAX) 로 가운데 모인 줄의 왼쪽 끝(창) — 휴대폰은 옆 여백 그대로 */
export const readableLeft = (win: number, side: number, max = 720): number => Math.max(0, Math.round((win - max) / 2)) + side;

/**
 * 움직임 시간(ms) — 2026-12-07 R3: 예전 접힘 340 · 펼침 420(토스 '증권' 참고, 앞이 빠른 곡선)은 칸 그림이 첫 20% 안에 사라져 무엇이 어디로 가는지
 * 읽히지 않았다. 접힘 560 · 펼침 600, 앞 절반이 느긋한 곡선 — 칸 그림이 작아지며 옅어지는 것이 보이고(접힘의 앞 45%), 유리가 오른쪽 S 로 모인다.
 */
export const DOCK_MOTION = {
  /*
   * R4: 접힘 560 = 유리가 모이는 415 + S 가 받아 주는 145(DOCK_SETTLE.gather). 펼침 600 은 유리가 펴지는 시간 그대로이고,
   * S 왼쪽이 먼저 늘어나는 흔들림(stretch 240)이 그 앞부분에 겹친다.
   */
  collapseMs: 560,
  gatherMs: 415,
  expandMs: 600,
  /** 숨어 있다 나타날 때 S 만 옅게(90ms 를 넘지 않게 — 코치 창이 비킨 장면에 곧바로) */
  glyphInMs: 80,
  /** 하단바 없는 화면끼리 동그라미 자리가 다를 때(영상 비교 도구 줄 칸) 미끄러지는 시간 */
  slideMs: 220,
  /* react-native-reanimated Easing.bezier 인자 — 앞이 느긋하고 끝이 부드러운 곡선(예전 [0.32, 0.72, 0, 1] 은 시작이 확 빨랐다) */
  ease: [0.45, 0, 0.22, 1] as const,
} as const;

/** a..b 구간을 0..1 로(밖은 잘라냄) */
export function seg(p: number, a: number, b: number): number {
  'worklet';
  if (b === a) return p >= b ? 1 : 0;
  const t = (p - a) / (b - a);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export const mix = (from: number, to: number, t: number): number => {
  'worklet';
  return from + (to - from) * t;
};

/* Defined before dockFrame: worklet functions are not hoisted, and dockFrame captures this one when it is created. */
/** Increase the glass diameter around the reserved center, including the Coach sheet origin. */
export function dockPaintedDisc(disc: { left: number; bottom: number; size: number }) {
  'worklet';
  const extra = (DOCK.paintedButton - DOCK.button) / 2;
  return { left: disc.left - extra, bottom: disc.bottom - extra, size: disc.size + 2 * extra };
}

/**
 * 진행 p 에서의 모양(R3 → R4). 유리는 늘 불투명하게 두고 테두리(자리 · 크기)만 바꾼다 — 모서리는 늘 높이의 절반(알약 → 동그라미).
 * - 유리 알약(R4): 앞장선 오른쪽 끝이 먼저 S 에 닿아(0.05~0.65, 끝이 부드러운 곡선) 붙은 채 있고, 뒤따르는 왼쪽 끝은 느긋하게 출발해 끝에서 빨라지며
 *   따라잡는다(0.08~1, 시작이 느린 곡선). 그래서 붙은 쪽은 계속 붙어 있고, 알약 · S 를 합친 유리의 폭은 줄기만 한다. 높이 · 밑변은 동그라미로(0.3~1).
 * - S 버튼: 하단바 옆 자리에서 동그라미 자리로(0.2~1) — 기본 자리는 같은 곳이라 S 는 그대로 있고 유리가 S 로 모인다.
 * - 칸 그림(R4): 칸이 알약 왼쪽 끝 ~ 하단바 오른쪽 끝 사이에 고르게 놓여, 왼쪽 끝이 모이면 칸끼리 좁혀지고(펼칠 때는 칸이 벌어지며 그림이 드러난다)
 *   나머지 칸은 앞 45% 동안 옅어진다. 선택판은 앞 30%, 고른 칸은 0.1 부터 알약 가운데로 모이다 0.4~0.7 에 사라진다.
 *   펼침은 같은 식을 거꾸로 — 유리가 왼쪽으로 펴지고, 고른 칸이 먼저 돌아온 뒤 나머지 칸이 벌어지며 돌아온다.
 * 모인 뒤 · 펴기 시작할 때 S 동그라미가 한 번 받아 주는 흔들림은 DOCK_SETTLE(따로 도는 값 squash) — 이 식은 손대지 않는다.
 */
export function dockFrame(p: number, g: DockGeometry, k = 0, system = false, free = 0) {
  'worklet';
  const shape = seg(p, 0.3, 1);
  const lead = seg(p, 0.05, 0.65);
  const trail = seg(p, 0.08, 1);
  /* 오른쪽(앞장선) 끝은 끝이 부드럽게, 왼쪽(뒤따르는) 끝은 시작이 느리게 — 끝에서 따라잡는다 */
  const leadT = 1 - (1 - lead) * (1 - lead);
  const trailT = trail * trail * (1.35 - 0.35 * trail);
  /* All frames are painted: the bar end is the live rail at compact progress k, the circle end is the 56 pt disc */
  const bar = dockBarFrames(g, k, system, 0, 0, free);
  const circle = dockPaintedDisc({ left: g.circleLeft, bottom: g.circleBottom, size: DOCK.button });
  const barRight = bar.rail.left + bar.rail.width;
  const leftEdge = mix(bar.rail.left, circle.left, trailT);
  const rightEdge = mix(barRight, circle.left + circle.size, leadT);
  const height = mix(bar.rail.height, circle.size, shape);
  const bottom = mix(bar.rail.bottom, circle.bottom, shape);
  const drop = seg(p, 0.2, 1);
  const pad = bar.layout.pad;
  return {
    capsule: { left: leftEdge, width: Math.max(circle.size, rightEdge - leftEdge), height, bottom },
    disc: { left: mix(bar.disc.left, circle.left, drop), size: mix(bar.disc.size, circle.size, drop), bottom: mix(bar.disc.bottom, circle.bottom, drop) },
    /* 칸 그림이 놓이는 구간(왼쪽 끝 ~ 하단바 오른쪽 끝, 안쪽 여백 pad) — 모이면 칸이 좁혀진다. p 0 이면 셸 하단바의 칸과 같다 */
    cells: { left: leftEdge + pad, right: Math.max(leftEdge + pad, barRight - pad) },
    /* resting selection height and uniform glyph scale of the live rail */
    selection: bar.layout.selection,
    glyph: bar.layout.glyph,
    /* 0..1 — 칸 그림 · 선택판의 보이는 정도 */
    others: 1 - seg(p, 0, 0.45),
    lens: 1 - seg(p, 0, 0.3),
    chosen: 1 - seg(p, 0.4, 0.7),
    /* 고른 칸이 알약 가운데로 모이는 정도 */
    gather: seg(p, 0.1, 0.5),
  };
}

/** 칸 k(0부터, n 칸)의 가운데 — 칸 구간을 고르게 나눈다. p 0 이면 셸 하단바의 칸 가운데와 같다 */
export function dockCellCenter(cells: { left: number; right: number }, k: number, n: number): number {
  'worklet';
  return cells.left + ((cells.right - cells.left) * (k + 0.5)) / Math.max(1, n);
}

/**
 * S 동그라미가 받아 주는 흔들림(R4) — squash(pt): + 면 가로로 눌리고 세로로 는다(유리가 닿는 왼쪽에서 눌리고 오른쪽 끝은 그대로),
 * - 면 왼쪽으로 늘고 세로로 준다. 한 번 되튀고 0 에 선다(되풀이하지 않는다).
 * - gather: 유리가 S 에 다 모인 뒤(접힘 마지막 145ms) — 3pt 눌림 · 세로 +1.8pt → 1.1pt 되튐 → 0.
 * - stretch: 펴기 시작할 때 — S 의 왼쪽 끝이 2.2pt 먼저 늘어난 뒤(그 끝에서 알약이 빠져나간다) 제 모양으로.
 * - receive: 코치 창이 S 로 돌아와 닿을 때 — 모일 때와 같은 결, 조금 작게.
 */
export const DOCK_SETTLE = {
  /* 2.6 으로 시작했는데 1배 녹화에서 테두리가 2pt 남짓만 움직여 잘 안 보였다 — 지시 범위(2~3pt) 위 끝으로 */
  gather: [
    { squash: 3, ms: 55 },
    { squash: -1.1, ms: 45 },
    { squash: 0, ms: 45 },
  ],
  stretch: [
    { squash: -2.2, ms: 90 },
    { squash: 0, ms: 150 },
  ],
  receive: [
    { squash: 2.4, ms: 55 },
    { squash: -0.8, ms: 50 },
    { squash: 0, ms: 45 },
  ],
  /** 가로 1pt 눌림에 세로로 느는 비율 */
  bulge: 0.6,
} as const;

export const settleMs = (steps: readonly { ms: number }[]): number => steps.reduce((s, x) => s + x.ms, 0);

/** Rubber-band the vector from the fixed hit center. Distance approaches five points. */
export function dockFingerPull(dx: number, dy: number) {
  'worklet';
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  const gain = 5 / (20 + Math.hypot(dx, dy));
  return { x: dx * gain, y: dy * gain };
}

/**
 * 흔들리는 동그라미의 모양 — 기준 자리(left · bottom · size)에서. 오른쪽 끝(화면 쪽)은 그대로, 세로는 가운데를 두고 는다.
 * 그림자 · 가장자리 빛 · 유리 · 불투명 대체 모두 이 한 모양을 쓴다.
 */
export function dockDiscShape(disc: { left: number; bottom: number; size: number }, squash: number) {
  'worklet';
  const grow = squash * DOCK_SETTLE.bulge;
  return { left: disc.left + squash, bottom: disc.bottom - grow / 2, width: disc.size - squash, height: disc.size + grow };
}

/**
 * S 길게 누르기(R4 사용자 추가) — 장난감 같은 손맛일 뿐 아무것도 열지 않는다. 누르는 자리 · 배치는 그대로, 그림만.
 * - 누르는 순간: 하단바 유리 들림과 같은 140ms 로 살짝(1.03) 들린다.
 * - 250ms 넘게 가만히 누르면: 테두리가 108% 로 부풀었다가 누르는 동안 104% 에 머문다(되풀이 없음).
 * - 놓으면: 한 번 작게 되튀며(0.992) 약 210ms 안에 제자리.
 * - 250ms 전에 놓으면 짧은 누름 — 놓는 즉시 코치를 연다(한 번).
 * S 그림 안쪽(글자)은 테두리 커짐의 1/5 만 따라간다(가운데 · S 는 그대로 읽힌다).
 */
export const DOCK_HOLD = {
  delayMs: 250,
  lift: 1.03,
  liftMs: 140,
  peak: 1.08,
  swellMs: 170,
  rest: 1.04,
  restMs: 230,
  release: [
    { scale: 0.992, ms: 110 },
    { scale: 1, ms: 100 },
  ],
  /** S 그림 안쪽이 따라가는 몫 */
  inner: 0.2,
} as const;

/** 짧은 누름(250ms 전에 뗌)만 코치를 연다 — 길게 누른 것(부풀기까지 간 것)은 열지 않는다 */
export const dockTapOpens = (pressedMs: number, holdStarted: boolean): boolean => !holdStarted && pressedMs < DOCK_HOLD.delayMs;

/** S 그림 안쪽(글자)의 크기 — 테두리 크기 s 에서 */
export const dockInnerScale = (s: number): number => {
  'worklet';
  return 1 + (s - 1) * DOCK_HOLD.inner;
};

/** 동그라미(left · bottom 기준)의 창 좌표 칸 — 코치 창이 이 칸에서 자라고 이 칸으로 돌아간다 */
export const dockDiscRect = (disc: { left: number; bottom: number; size: number }, winH: number) => ({
  x: disc.left,
  y: winH - disc.bottom - disc.size,
  width: disc.size,
  height: disc.size,
});

/**
 * 접고 펼 것은 보이던 하단바 ↔ 동그라미뿐. 같은 상태끼리(동그라미 ↔ 동그라미 · 하단바 ↔ 하단바)는 이어서 그대로 두고,
 * 숨어 있다 나타날 때(바로 들어온 상세 화면 · 창을 닫음)는 끝 모양으로 바로 선다.
 */
export function dockMorphTarget(from: DockPresentation, to: DockPresentation): 0 | 1 | null {
  if (from === to || from === 'hidden') return null;
  if (to === 'circle') return 1;
  if (to === 'bar') return 0;
  return null;
}

/**
 * S 를 누르는 자리 — 늘 도착할 모양(goal)의 자리. 접고 펴는 동안 움직이는 S 를 따라가면, 돌아올 때 동그라미 자리(영상 비교 칸)에서 하단바 옆으로
 * 가는 S 가 탭 칸 위를 지나며 탭 누름을 가로챌 수 있다(R2.1). 도착할 자리는 하단바 옆(또는 위)이라 칸과 겹치지 않는다.
 */
export function dockHitFrame(goal: 0 | 1, g: DockGeometry, k = 0) {
  'worklet';
  /* Bar: the whole painted disc (independent of rail compaction). Circle: the stable 52 pt cell inside the 56 pt disc. */
  if (goal === 1) return { left: g.circleLeft, bottom: g.circleBottom, size: DOCK.button };
  return dockBarFrames(g, k).disc;
}

/**
 * 숨은 진짜 하단바(셸 tab-bar.tsx)가 누름을 받을까 — 펼치는 동안(goal 0)만. 그림은 이 층이 대신 그리지만 칸 자리는 같아, 펼쳐지는 0.4초 동안
 * 누른 탭이 그대로 그 탭으로 간다(예전엔 아무도 안 받아 밑 화면이 눌릴 수 있었다). 접히는 동안 · 다 접힌 동안은 받지 않는다.
 */
export const dockBarTakesTouches = (morphTarget: 0 | 1 | null): boolean => morphTarget === 0;

export type DockPress = { kind: 'coach' } | { kind: 'tab'; index: number } | { kind: 'none' };

/**
 * S 누름을 손을 뗄 때 지금 모양으로 다시 가른다(pt 는 창 좌표). 뒤로 간 바로 그 순간에는 앱이 아직 펼침을 몰라 S 의 누르는 자리가 옛 동그라미 자리
 * (하단바 왼쪽 끝 · 홈 탭 칸과 겹침)에 남아, 그때 누른 홈 탭이 S 에 잡혔다. 손을 떼는 때에는 모양이 이미 하단바라 —
 * - 지금 S 가 서는 자리(하단바면 막대 옆 · 좁으면 막대 위, 동그라미면 그 자리) 안이면 코치,
 * - 하단바가 보이는데 막대 칸 안이면 그 칸(index — 셸이 탭 누름처럼 처리),
 * - 그 밖(옛 자리 · 숨김)은 아무 일도 하지 않는다.
 */
export function dockPressTarget(pt: { x: number; y: number }, shown: DockPresentation, g: DockGeometry, winH: number, tabCount: number, slop = 8, k = 0, system = false, fold = 0, lift = 0, travel = 0): DockPress {
  if (shown === 'hidden') return { kind: 'none' };
  /* 하단바 칸이 먼저 — S 가 하단바 바로 옆(8pt)이라, 그 사이에서 S 의 여유(slop)가 막대 끝 칸을 먹지 않게 */
  if (shown === 'bar' && tabCount > 0 && (!system || fold < 1)) {
    const bar = dockBarFrames({ ...g, tabs: tabCount }, k, system, fold, lift, lessonRail(travel));
    const barTop = winH - bar.rail.bottom - bar.rail.height;
    if (pt.y >= barTop && pt.y <= barTop + bar.rail.height && pt.x >= bar.rail.left && pt.x <= bar.rail.left + bar.rail.width) {
      /* tab-bar.tsx 와 같은 칸 나눔 — 안쪽 여백(pad)을 뺀 폭을 칸 수로 */
      const cell = bar.layout.cell;
      const index = Math.min(tabCount - 1, Math.max(0, Math.floor((pt.x - bar.rail.left - bar.layout.pad) / Math.max(0.001, cell))));
      return { kind: 'tab', index };
    }
  }
  /* 레슨에 가 있거나 오가는 중(travel, 레슨 진행 값)이면 누를 코치가 없다 — 보이는 하단바 칸만 */
  if (travel > 0) return { kind: 'none' };
  const d = dockHitFrame(shown === 'circle' ? 1 : 0, g, k);
  const top = winH - d.bottom - d.size;
  // Match the Coach pressable on the rail side, even at the fully folded endpoint.
  const leftSlop = system && shown === 'bar' && g.beside ? Math.min(slop, ICON_BAR.coachGap / 2) : slop;
  if (pt.x >= d.left - leftSlop && pt.x <= d.left + d.size + slop && pt.y >= top - slop && pt.y <= top + d.size + slop) return { kind: 'coach' };
  return { kind: 'none' };
}

/** 소리 내어 읽는 이름 — 보이는 글자 없이 S 만 있는 단추. 앱 언어로(2026-12-11 감사 26 — 예전에는 늘 한국어) */
export const dockLabel = (unread: number, locale: 'ko' | 'en' | 'ja' | string = 'ko'): string =>
  locale === 'en'
    ? unread > 0
      ? `AI Coach, ${unread} unread message${unread === 1 ? '' : 's'}`
      : 'AI Coach'
    : locale === 'ja'
      ? unread > 0
        ? `AIコーチ、未読メッセージ${unread}件`
        : 'AIコーチ'
      : unread > 0
        ? `AI 코치, 안 읽은 메시지 ${unread}개`
        : 'AI 코치';
/** 코치를 아직 시작하지 않았을 때의 힌트 */
export const dockHint = (locale: 'ko' | 'en' | 'ja' | string = 'ko'): string =>
  locale === 'en' ? 'Opens the screen to start your coach.' : locale === 'ja' ? 'コーチを始める画面を開きます。' : '코치를 시작하는 화면으로 가요.';
