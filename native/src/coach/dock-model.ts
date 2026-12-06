/**
 * AI 코치 하단 버튼(S) — 어디에 · 어떤 모양으로 둘지 정하는 순수 계산(2026-12-06 01 · AI 코치 계약, 08 · 공통 UI 셸).
 * RN 없이 node 시험(scripts/native-coach-dock-selftest.mts)이 그대로 읽는다.
 *
 * 기본은 '보인다'(2026-12-06 두 번째 지시) — 로그인한 싱커의 모든 화면에 코치 입구 하나. 새 화면은 아무것도 안 해도 따라온다.
 * - bar: 하단바가 보이는 싱커 탭 화면 — 하단바 왼쪽 끝에 맞춰 10pt 위에 52pt 동그라미.
 * - circle: 하단바가 없는 화면(쌓인 화면 · 셸 안에서 하단바를 숨긴 웹 화면) — 하단바 유리가 왼쪽 아래로 모여 그 동그라미가 된다.
 * - hidden: DOCK_HIDDEN_ROUTES 의 예외(설정 · 알림 · 코치 자신 · 로그인 · 촬영 같은 몰입 화면 · 다른 하단바를 가진 공간)와 자판,
 *   잠깐 덮는 투명 창(메뉴 · 입력 카드). 창(시트)이 덮으면 밑 화면의 모양을 그대로 둔다 — 닫히면 그 자리 그대로.
 *
 * 움직임은 하나의 진행 값 p(0 = 하단바, 1 = 동그라미)로 그린다 — 접힘과 펼침이 같은 식을 거꾸로 지나 언제 끊겨도 제자리로 돌아간다.
 */

export type DockPresentation = 'bar' | 'circle' | 'hidden';

/** 뿌리 화면 묶음의 한 칸(expo-router 뿌리 Stack) — name 은 app/ 아래 파일 이름('index' · 'pitch/compare' · 'lab/[id]') */
export type DockRoute = { name: string; key: string; params?: Record<string, unknown> };

/**
 * 버튼을 두지 않는 화면 — 이유가 있는 것만. 새로 넣을 때는 까닭을 한 줄로 적는다.
 * - 'settings' · 'notice': 설정 · 알림(2026-12-06 지시).
 * - 'coach-chat' · 'coach-settings' · 'coach-start': 코치가 열려 있으면 코치 화면의 조작이 맡는다.
 * - 'login' · 'signup' · 'intake': 로그인 전 · 공개 초대.
 * - 'velocity' · 'pitch-reading' · 'lab/new': 카메라 촬영 · 가로 훈련 — 화면 전체가 조작부.
 * - 'org/…' · 'community/…' · 'meetup/…': 제 하단바를 가진 공간(왼쪽 끝 둥근 ← 와 겹친다) — 싱커 하단바 기능 밖.
 */
export const DOCK_HIDDEN_ROUTES: readonly RegExp[] = [
  /^(settings|notice|more)$/,
  /^coach-(chat|settings|start)$/,
  /^(login|signup|intake)$/,
  /^(velocity|pitch-reading|lab\/new)$/,
  /^(org|community|meetup)(\/|$)/,
];

/**
 * 잠깐 덮는 창 — 시트(modal · formSheet)는 밑 화면 모양을 그대로 두고(덮여 있다가 닫히면 그대로), 투명 창(transparentModal)은 비쳐 보이는
 * 버튼이 눌리지 않으니 숨긴다. app/_layout.tsx 의 presentation 과 같은 표.
 */
export const DOCK_SHEETS: readonly RegExp[] = [/^(my-videos\/(new|add)|pitch\/import|nutrition\/add|profile|org\/pick|settings|notice|coach-chat|coach-settings)$/];
export const DOCK_COVERS: readonly RegExp[] = [/^(more|checkin|pitch\/edit)$/];

/** 그날 화면(pitch/[date])은 바로 입력이면 가운데 카드(투명 창), 아니면 시트 — _layout.tsx isDirectPitchEntry 와 같다 */
const directPitchEntry = (r: DockRoute) => r.name === 'pitch/[date]' && (r.params?.fromHome === '1' || r.params?.fromRecords === '1');
const isCover = (r: DockRoute) => DOCK_COVERS.some((x) => x.test(r.name)) || directPitchEntry(r);
const isSheet = (r: DockRoute) => DOCK_SHEETS.some((x) => x.test(r.name)) || (r.name === 'pitch/[date]' && !directPitchEntry(r));
export const isDockHiddenRoute = (name: string): boolean => DOCK_HIDDEN_ROUTES.some((r) => r.test(name));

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
  const { base, top } = dockBase(i.stack);
  if (!base || !top) return 'hidden';
  if (isDockHiddenRoute(top.name) || isDockHiddenRoute(base.name) || isCover(top)) return 'hidden';
  if (i.slotOf?.(base.key) === 'hidden') return 'hidden';
  if (base.name === 'index') {
    if (i.onCoachTab || i.shellHidden) return 'hidden';
    return i.barShown ? 'bar' : 'circle';
  }
  return 'circle';
}

/** 하단바 · 버튼 치수 — shell/tab-bar.tsx 와 같은 값(ITEM_H 52 + PAD 4 위아래, 줄 최대 448, 양옆 20) */
export const DOCK = {
  button: 52,
  barHeight: 60,
  lift: 10,
  lineMax: 448,
  side: 20,
  /** 자판이 잠깐 깜빡이거나 웹이 막대를 잠깐 껐다 켜는 동안은 버튼을 그대로 둔다(접힘을 일으키지 않게) */
  hideDelayMs: 300,
} as const;

export type DockGeometry = {
  /** 하단바 · 버튼의 왼쪽 끝(화면 왼쪽에서) */
  left: number;
  barWidth: number;
  /** 하단바 밑변(화면 바닥에서) */
  barBottom: number;
  /** 하단바 위 버튼의 밑변 */
  aboveBottom: number;
  /** 하단바 없는 화면의 동그라미 밑변 — 홈 막대 자리 위(화면이 자리를 정하면 그 칸) */
  circleBottom: number;
  /** 동그라미의 왼쪽 끝 — 기본은 하단바와 같은 왼쪽 끝 */
  circleLeft: number;
};

export function dockGeometry(win: number, inset: { left: number; right: number; bottom: number }): DockGeometry {
  const padL = Math.max(DOCK.side, inset.left);
  const padR = Math.max(DOCK.side, inset.right);
  const room = Math.max(0, win - padL - padR);
  const barWidth = Math.min(room, DOCK.lineMax);
  const left = padL + (room - barWidth) / 2;
  const barBottom = Math.max(inset.bottom - 13, 12);
  return {
    left,
    barWidth,
    barBottom,
    aboveBottom: barBottom + DOCK.barHeight + DOCK.lift,
    circleBottom: inset.bottom > 0 ? inset.bottom : 16,
    circleLeft: left,
  };
}

/** 하단바 화면에서 본문 끝이 버튼 밑에 깔리지 않게 더 비울 높이 */
export const DOCK_CLEARANCE = DOCK.lift + DOCK.button;

/**
 * 움직임 시간(ms) — 2026-12-06 참고 영상(토스 '증권' 하단바 갈아타기): 접힘 약 370ms(1.583 → 1.95s), 펼침 약 430ms(3.233 → 3.66s).
 * 영상처럼 접힘 첫 66ms 안에 나머지 칸이 사라지고 고른 칸 하나가 잠깐 남는다. 펼침은 막대가 먼저 열린 뒤 칸이 돌아온다.
 */
export const DOCK_MOTION = {
  collapseMs: 340,
  expandMs: 420,
  glyphInMs: 140,
  /** 하단바 없는 화면끼리 동그라미 자리가 다를 때(영상 비교 도구 줄 칸) 미끄러지는 시간 */
  slideMs: 220,
  /* react-native-reanimated Easing.bezier 인자 — 하단바 갈아타기(tab-bar.tsx MORPH_EASE)와 같은 곡선 */
  ease: [0.32, 0.72, 0, 1] as const,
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

/**
 * 진행 p 에서의 모양. 유리는 늘 불투명하게 두고 테두리(자리 · 크기)만 바꾼다 — 모서리는 늘 높이의 절반(알약 → 동그라미).
 * - 유리 알약: 왼쪽 끝을 지킨 채 폭이 줄고(0.1~1), 높이 · 밑변은 동그라미로(0.3~1).
 * - S 버튼: 하단바 10pt 위에서 동그라미 자리로 내려와(0.2~1) 알약 끝과 겹쳐 하나가 된다.
 * - 칸 그림: 나머지 칸 0~0.2 에 줄며 사라짐, 선택판 0~0.15, 고른 칸은 0.08 부터 알약 가운데로 모이다 0.3~0.55 에 사라짐.
 *   펼침은 같은 식을 거꾸로 — 고른 칸이 먼저 돌아오고, 막대가 거의 다 열린 뒤(0.2 → 0) 나머지 칸이 돌아온다.
 */
export function dockFrame(p: number, g: DockGeometry) {
  'worklet';
  const w = mix(g.barWidth, DOCK.button, seg(p, 0.1, 1));
  const shape = seg(p, 0.3, 1);
  const height = mix(DOCK.barHeight, DOCK.button, shape);
  const bottom = mix(g.barBottom, g.circleBottom, shape);
  const drop = seg(p, 0.2, 1);
  const discBottom = mix(g.aboveBottom, g.circleBottom, drop);
  return {
    /* 왼쪽 끝은 하단바의 왼쪽 끝에서 동그라미 자리(화면이 정한 칸)로 — 기본 자리는 같은 왼쪽 끝이라 그대로 */
    capsule: { left: mix(g.left, g.circleLeft, shape), width: w, height, bottom },
    disc: { left: mix(g.left, g.circleLeft, drop), size: DOCK.button, bottom: discBottom },
    /* 0..1 — 칸 그림 · 선택판의 보이는 정도 */
    others: 1 - seg(p, 0, 0.2),
    lens: 1 - seg(p, 0, 0.15),
    chosen: 1 - seg(p, 0.3, 0.55),
    /* 고른 칸이 알약 가운데로 모이는 정도 */
    gather: seg(p, 0.08, 0.38),
  };
}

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
 * S 를 누르는 자리 — 늘 도착할 모양(goal)의 자리. 접고 펴는 동안 움직이는 S 를 따라가면, 돌아올 때 동그라미 자리(하단바 왼쪽 끝 · 영상 비교 칸)에서
 * 하단바 위로 올라가는 S 가 홈 탭 칸 위를 지나며 탭 누름을 가로챘다(코치가 열림). 도착할 자리는 하단바 10pt 위라 칸과 겹치지 않는다.
 */
export function dockHitFrame(goal: 0 | 1, g: DockGeometry) {
  'worklet';
  return dockFrame(goal, g).disc;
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
 * - 지금 S 가 서는 자리(하단바면 막대 10pt 위, 동그라미면 그 자리) 안이면 코치,
 * - 하단바가 보이는데 막대 칸 안이면 그 칸(index — 셸이 탭 누름처럼 처리),
 * - 그 밖(옛 자리 · 숨김)은 아무 일도 하지 않는다.
 */
export function dockPressTarget(pt: { x: number; y: number }, shown: DockPresentation, g: DockGeometry, winH: number, tabCount: number, slop = 8): DockPress {
  if (shown === 'hidden') return { kind: 'none' };
  const d = dockHitFrame(shown === 'circle' ? 1 : 0, g);
  const top = winH - d.bottom - d.size;
  if (pt.x >= d.left - slop && pt.x <= d.left + d.size + slop && pt.y >= top - slop && pt.y <= top + d.size + slop) return { kind: 'coach' };
  if (shown !== 'bar' || tabCount <= 0) return { kind: 'none' };
  const barTop = winH - g.barBottom - DOCK.barHeight;
  if (pt.y < barTop || pt.y > barTop + DOCK.barHeight || pt.x < g.left || pt.x > g.left + g.barWidth) return { kind: 'none' };
  /* tab-bar.tsx 와 같은 칸 나눔 — 안쪽 여백 4pt 를 뺀 폭을 칸 수로 */
  const cell = (g.barWidth - 8) / tabCount;
  const index = Math.min(tabCount - 1, Math.max(0, Math.floor((pt.x - g.left - 4) / cell)));
  return { kind: 'tab', index };
}

/** 소리 내어 읽는 이름 — 보이는 글자 없이 S 만 있는 단추 */
export const dockLabel = (unread: number): string => (unread > 0 ? `AI 코치, 안 읽은 메시지 ${unread}개` : 'AI 코치');
