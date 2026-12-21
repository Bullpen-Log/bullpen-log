import { bindLiveWorkout, goalFields, positionAfterEdit } from '~/coach/live-workout';
import { useCoachAttach } from '~/coach/attach-store';
import { workAttachOf } from '~/coach/attach-model';
import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import { LoadingExit } from '~/shell/loading-exit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type Href, router, Stack, useIsFocused, useNavigation, useLocalSearchParams } from 'expo-router';
import { retryFav } from '~/library/sync';
import { setFavorite, useFavs } from '~/training/favorites';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown, LayoutAnimationConfig, cubicBezier } from 'react-native-reanimated';
import {
  AccessibilityInfo,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AMOUNT_LIMITS, WEIGHT_STEP, formatSeconds, storedKg } from '@/lib/exercise-meta';
import {
  asksReserve as asksReserveFor,
  isOptionalProgramExercise,
  programProgress,
  missingProgramText,
  warmupLine,
} from '@/lib/program/program';
import { restoreAddedSets, workoutSetProgress } from '@/lib/workout/set-progress';
import { recentWeightDate } from '@/lib/workout/free-weight';
import { UNIT_KG, UNIT_LB, roundForDisplay, weightKindOf } from '@/lib/program/next-weight';
import { displayKg } from '@/lib/workout/target-override';
import { formatWeight, fromWeight, round1, toWeight } from '@/lib/units';
import { newRecord } from '@/lib/workout/bests';
import { REST_CLOCK_LIMIT_SECONDS, restSeconds } from '@/lib/workout/rest';
import { placeExercise, type SwapMode } from '@/lib/workout/swap';
import { STALE_AFTER_MS } from '@/lib/workout/stale';
import { toDateKey } from '@/lib/pitch-stats';

import type { SavedSet } from '@/app/actions/workout';
import type { RunExercise } from '@/lib/workout/run-exercises';
import type { RunPayload } from '@/lib/workout/run-load';
import { BullpenNative } from '../../modules/bullpen-native';
import { rpc, RpcError } from '~/lib/rpc';
import { SURFACE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { leaveTo } from '~/shell/web-nav';
import { bindLinkSession, consumeOrgReturn } from '~/org/space-store';
import { REST_DAY } from '~/training/rest-day';
import { prefetchWorkoutDone } from '~/workout/done-prefetch';
import { TRAINING_HOME_HREF } from '@/lib/training-part';
import { drainOutbox, onSent, outbox, unansweredReserve, withPending, type ShownSet } from '~/workout/outbox';
import { NoteBox, NumberPad, RirQuestion, clockText } from '~/workout/parts';
import { useLiveActivity } from '~/shell/live-activity';
import { ExerciseMedia } from '~/armcare/parts';
import { HistoryPanel } from '~/training/history';
import { effectiveInput } from '@/lib/workout/today-display';
import { ListSheet, Sheet, SwapSheet } from '~/workout/sheets';
import { LOAD_PROTOCOL } from '@/lib/workout/load/protocol';
import { normalizeSetLoad } from '@/lib/workout/load/recorded';
import { RESOLVER_VERSION } from '@/lib/workout/load/contract';
import {
  EMPTY_LOAD_DRAFT,
  buildSetLoad,
  contractOf,
  kgLabel,
  kgRequired,
  loadDraftOfSet,
  setLoadText,
  showsKg,
  type LoadDraft,
} from '~/workout/load-input';
import { FinishSheet, type FinishPhase, type FinishProgram, type FinishUnanswered } from '~/workout/finish-sheet';
import type { FinishReceipt } from '@/lib/workout/finish';
import { useWeightUnit } from '~/lib/weight-unit';
import { READABLE, useBarSide } from '~/lib/layout';
import { Press } from '~/shell/press';
import { Icon, type IconName } from '~/shell/icon';
import { SKY, SkyButton } from '~/training/today-start';
import { DockRowSlot } from '~/coach/dock-room';
import { useStartGuide } from '~/workout/guide/use-guide';
import { exerciseGuideItem } from '~/workout/guide/items';

/* 마치기 창을 열 때만 부른다 — 누름 처리 안이지만 린트가 렌더 중 호출로 본다 */
const nowMs = () => Date.now();

/**
 * 운동 진행(앱 화면) — 웹 app/(session)/workout/run/session-client.tsx 를 옮겼다. 사이트의 운동 화면이 앱(BullpenNative/2 부터)이면 이 화면을
 * 띄우고(page.tsx → OpenNative), 판 · 목록 · 세트는 웹과 같은 곳에서 읽는다(app/actions/app-workout.ts → lib/workout/run-load.ts).
 *
 * 웹과 같은 규칙: 위는 보는 곳 · 아래는 누르는 곳(엄지), 숫자는 앱이 그린 판, 미리 채우지 않음('지난번 그대로'는 사람이 누른다),
 * 세트는 폰에 먼저 담고 뒤에서 보낸다(~/workout/outbox.ts — 신호가 없어도 그 세트는 남는다). 마치면 웹을 축하 화면으로 보내고 닫는다.
 */
type LoadResult = ({ ok: true } & RunPayload) | { ok: false; error: string; to?: string };
type SetResult = { sets: SavedSet[] } | { error: string };

/** 화면을 닫고 웹을 그 주소로 — 껍데기(index.tsx)가 웹뷰를 옮긴다(~/shell/web-nav leaveTo) */
const leave = leaveTo;

/** 새 세트 번호 — 가장 작은 빈 번호(가운데 세트를 지운 뒤 끝 + 1 로 매기면 '몇 개 더?' · 마치기 셈이 처방 마지막 세트를 못 봤다) */
function nextSetNo(taken: number[]) {
  const set = new Set(taken);
  let n = 1;
  while (set.has(n)) n++;
  return n;
}

export default function WorkoutScreen() {
  const c = usePalette();
  const [data, setData] = useState<RunPayload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  /*
   * ?start=daily|program — 트레이닝 탭의 [시작]이 판을 여는 것까지 이 화면에 맡긴다. 예전엔 탭이 판을 열고(서버 한 번) 그 답을 받은 뒤에야
   * 이 화면을 밀어 0.5~1초 아무 일 없다가 돌개가 떴다(2026-10-24 전체 검토). 이제 누르자마자 이 화면이 뜨고 그 뒤에 연다.
   * 서버가 다른 곳으로 보내면(워밍업 · 쉬는 날 · 웹) 그리로.
   */
  const start = useLocalSearchParams<{ start?: string }>().start;
  const started = useRef(false);

  useEffect(() => {
    let alive = true;
    const opened =
      start && !started.current
        ? rpc(start === 'program' ? 'program.startProgramWorkout' : 'workout.startWorkout').then(
            () => true,
            (e: unknown) => {
              if (e instanceof RpcError && e.code === 'redirect' && e.to?.startsWith('/workout/run')) return true;
              throw e;
            }
          )
        : Promise.resolve(true);
    opened
      .then(() => {
        if (!alive) return null;
        started.current = true;
        return rpc<LoadResult>('app-workout.loadAppWorkout');
      })
      .then(
      (r) => {
        if (!alive || !r) return;
        if (r.ok) {
          setData(r);
          /* 조직 일정에서 연 운동이면 이 판 번호를 귀속에 붙인다(G04 — 그 판의 세트만 잇는다) */
          void bindLinkSession(r.sessionId);
        } else leave(r.to ?? '/training');
      },
      (e: unknown) => {
        if (!alive) return;
        if (e instanceof RpcError && e.code === 'redirect') {
          /* 워밍업 창은 앱 화면으로 바꿔 끼운다 · 통증을 남긴 날은 웹 /workout/rest 와 같은 말을 알림창으로 */
          if (e.to?.startsWith('/workout/warmup')) return router.replace('/warmup' as Href);
          if (e.to?.startsWith('/workout/rest')) {
            router.back();
            return showAppAlert(REST_DAY.title, REST_DAY.body);
          }
          return leave(e.to ?? '/login');
        }
        setFailed(e instanceof RpcError && e.code === 'update' ? '앱을 업데이트해 주세요.' : '신호가 약해 운동을 불러오지 못했어요.');
      }
    );
    return () => {
      alive = false;
    };
  }, [tries, start]);

  if (data) return <Run key={data.sessionId} {...data} c={c} />;
  return (
    <View style={[s.fill, s.centerBox, { backgroundColor: c.page, gap: 16 }]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      {failed ? (
        <>
          <Text style={[s.body, { color: c.ink, textAlign: 'center' }]}>{failed}</Text>
          {/* 웹 운동 화면 오류(app/(session)/error.tsx)와 같은 안심 한 줄 — 남긴 세트는 폰 대기열에 있다(~/workout/outbox) */}
          <Text style={[s.small, { color: c.muted, textAlign: 'center' }]}>
            남긴 세트는 지워지지 않았어요. 신호가 없을 때 남긴 세트도 폰에 있다가 저절로 보내져요.
          </Text>
          <ActionButton
            label="다시 불러오기"
            onPress={() => {
              setFailed(null);
              setTries((n) => n + 1);
            }}
          />
          <Press onPress={() => router.back()} accessibilityRole="button" style={s.pill}>
            <Text style={[s.bodyBold, { color: c.muted }]}>닫기</Text>
          </Press>
        </>
      ) : (
        <LoadingExit />
      )}
    </View>
  );
}

/* ----------------------------- 도우미 ----------------------------- */

/** 무게 · 횟수를 적지 않는 분류 — 세트 완료만 누른다(2026-10-12 사용자) */
const NO_INPUT_CATEGORIES = new Set(['모빌리티', '워밍업']);
/** 이만큼 이하로 쉬는 묶음은 한 세트씩 번갈아 한다(lib/program/load.ts 와 같은 값) */
const BUNDLE_SHORT_REST = 30;

/** 입력 없이 남기는 세트의 양 — 처방 글('2세트 × 30초', '10회 · 한쪽씩')의 마지막 회 · 초 숫자. 못 읽으면 1(웹과 같다) */
function plannedAmount(ex: {
  prescription: string | null;
  isHold: boolean;
  plannedReps?: number | null;
  plannedHoldSeconds?: number | null;
}): number {
  return plannedAmountOrNull(ex) ?? 1;
}

/** 위와 같되 처방에서 못 읽으면 null — 칸을 미리 채울 때는 지어낸 1회를 넣지 않는다 */
function plannedAmountOrNull(ex: Parameters<typeof plannedAmount>[0]): number | null {
  /* 숫자로 실려 오면 그것(EX-RX01 — 내 목표 · 추천, 웹과 같다). 처방 글의 '휴식 1분 30초'를 횟수로 잘못 읽지 않게 */
  const known = ex.isHold ? ex.plannedHoldSeconds : ex.plannedReps;
  if (known != null && known > 0) return known;
  const m = [...(ex.prescription ?? '').matchAll(/(\d+)\s*(회|초|분)/g)].pop();
  if (!m) return null;
  const n = Number(m[1]);
  return ex.isHold && m[2] === '분' ? n * 60 : n;
}

/* 프로그램 칸, 그리고 프로그램이 아닌 날의 근력 본운동(askReserve — 2026-11-23, 다음번 무게 올림을 앞당긴다) */
const asksReserve = (ex: RunExercise) =>
  asksReserveFor(ex.programSlot, ex.plannedSets) || (ex.askReserve === true && ex.plannedSets != null);

/** 지금 보던 운동을 이 판 번호로 적어 두는 곳 — 앱이 메모리 탓에 다시 켜져도 보던 운동으로 돌아온다(웹 sessionStorage 와 같은 몫) */
const addedKey = (sessionId: string) => `bullpen-workout-added:${sessionId}`;
const atKey = (sessionId: string) => `bullpen-workout-at:${sessionId}`;


/**
 * 마지막 세트로부터 흐른 시간(초) — 거꾸로 내려가지 않고 0:00 부터 올라간다. 10분이 넘으면 null(시계를 거둔다, lib/workout/rest.ts).
 * '마지막 세트 시각' 하나만 들고 있어 화면이 꺼졌다 켜져도 정확하다 — 앱으로 돌아오면 곧바로 맞춘다.
 */
function useRestClock(since: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const start = Date.parse(since);
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t - start >= REST_CLOCK_LIMIT_SECONDS * 1000) clearInterval(id);
    }, 1000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [since]);
  return restSeconds(since, now);
}

/*
 * 쉬는 중인가(10분 안) — 운동 화면 전체(Run)는 이것만 본다. 예전엔 Run 이 1초 시계를 직접 들어 1,000줄짜리 화면이 쉬는 동안 1초마다
 * 다시 그려져 굴리기 · 입력 · 시트가 둔했다(2026-10-24 전체 검토). 초는 알약(LiveRestPill)만 센다. 바뀌는 때는 10분이 다 찰 때 한 번.
 */
function useResting(since: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    /* 시각을 새로 잡는다 — 세트를 지워 since 가 옛 세트로 돌아가면 지난 now 로는 '쉬는 중'으로 남아 화면이 영영 안 꺼졌다(2026-10-24 검토) */
    queueMicrotask(() => setNow(Date.now()));
    const left = Date.parse(since) + REST_CLOCK_LIMIT_SECONDS * 1000 - Date.now();
    const timer = left > 0 ? setTimeout(() => setNow(Date.now()), left + 50) : undefined;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setNow(Date.now());
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [since]);
  return restSeconds(since, now) != null;
}

/**
 * 쉬는 시계 한 줄(2026-12-08 김민 — 다른 운동 앱처럼 거꾸로 세고 끝을 알린다) — 권장 시간이 있으면 남은 시간이 줄고, 다 되면 '다음 세트'와 넘긴 시간.
 * ±15초 · 건너뛰기는 이번 쉬기만 바꾼다. 권장 시간이 없으면 올라가기만. 끝 떨림 · 알림은 Run 이 건다(이 줄은 그리기만).
 */
function RestLine({
  since,
  goal,
  onShift,
  onSkip,
  c,
}: {
  since: string;
  goal: number | null;
  onShift: (delta: number) => void;
  onSkip: () => void;
  c: Palette;
}) {
  const seconds = useRestClock(since);
  if (seconds == null) return null;
  const left = goal != null ? goal - seconds : null;
  const over = left != null && left <= 0;
  const p = goal != null && goal > 0 ? Math.min(1, seconds / goal) : null;
  return (
    <View style={s.restLine}>
      <View style={s.restLineRow}>
        <View
          accessible
          accessibilityRole="timer"
          accessibilityLabel={left != null ? (over ? `쉬는 시간 끝, ${Math.floor(-left / 60)}분 ${-left % 60}초 넘김` : `쉬는 시간 ${Math.floor(left / 60)}분 ${left % 60}초 남음`) : `쉬는 시간 ${Math.floor(seconds / 60)}분 ${seconds % 60}초`}
          style={{ flexGrow: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 }}
        >
          <Text style={[s.ringLabel, { color: over ? c.link : c.muted }]}>{over ? '다음 세트' : '쉬는 중'}</Text>
          <Text style={[s.restLineTime, { color: over ? c.link : c.ink }]}>
            {left != null ? (over ? `+${clockText(-left)}` : clockText(left)) : clockText(seconds)}
          </Text>
        </View>
        {goal != null && !over ? (
          <>
            <Press onPress={() => onShift(-15)} accessibilityRole="button" accessibilityLabel="쉬는 시간 15초 줄이기" hitSlop={6} style={s.restBtn}>
              <Text style={[s.restBtnText, { color: c.ink }]}>−15초</Text>
            </Press>
            <Press onPress={() => onShift(15)} accessibilityRole="button" accessibilityLabel="쉬는 시간 15초 늘리기" hitSlop={6} style={s.restBtn}>
              <Text style={[s.restBtnText, { color: c.ink }]}>+15초</Text>
            </Press>
          </>
        ) : null}
        <Press onPress={onSkip} accessibilityRole="button" accessibilityLabel={over ? '쉬는 시계 닫기' : '쉬는 시간 건너뛰기'} hitSlop={6} style={s.restBtn}>
          <Text style={[s.restBtnText, { color: c.link }]}>{over ? '닫기' : '건너뛰기'}</Text>
        </Press>
      </View>
      {p != null ? (
        <View style={[s.restLineTrack, { backgroundColor: c.chip }]}>
          <View style={[s.restLineFill, { width: `${Math.round(p * 100)}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

/** 숫자판을 연 동안의 쉬는 시계 한 줄 — 1초마다 다시 그리는 것은 이 글자뿐(RestLine 과 같은 시계) */
function RestReadout({ since, goal, c }: { since: string; goal: number | null; c: Palette }) {
  const seconds = useRestClock(since);
  if (seconds == null) return null;
  const left = goal != null ? goal - seconds : null;
  const over = left != null && left <= 0;
  return (
    <View accessible accessibilityRole="timer" style={{ alignSelf: 'stretch', alignItems: 'center' }}>
      <Text style={[s.restMini, { color: over ? c.link : c.muted }]}>{over ? '다음 세트' : '쉬는 중'}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.restMini, { color: over ? c.link : c.muted }]}>
        {over ? `+${clockText(-left)}` : clockText(left ?? seconds)}
      </Text>
    </View>
  );
}

/*
 * 세트 표 움직임(2026-12-12 김민: 세트 완료를 누르면 줄이 툭툭 바뀐다) — 줄은 자리마다 같은 뷰로 두고(남긴 · 지금 · 남은 세트가 서로 바뀌어도
 * 다시 붙지 않는다) 색 · 높이 · 표시를 CSS 전환으로 잇는다. 높이가 움직이면 밑의 줄도 매 장면 같이 밀린다.
 */
/* 부드럽게 가속했다 멈춘다 — 처음에 확 튀는 감속 곡선은 줄이 순간 이동한 것처럼 보였다 */
const EASE_OUT = cubicBezier(0.4, 0, 0.2, 1);
/* 체크가 살짝 커졌다 자리 잡는다 */
const POP = cubicBezier(0.34, 1.56, 0.64, 1);
const MOVE_MS = 280;
/** 두 #rrggbb 색을 섞는다(t = b 의 몫) */
const mixHex = (a: string, b: string, t: number) => {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return withAlpha(b, t);
  return `#${[0, 1, 2].map((i) => Math.round(p(a, i) * (1 - t) + p(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
};
type RowKind = 'done' | 'now' | 'next';

/** 세트 번호 동그라미 — 지금(하늘) · 남음(테두리) · 끝냄(초록 ✓)이 바뀔 때 색이 옮겨 가고 체크는 작게 튀어나온다 */
function SetBadge({ kind, n, lit, label, c }: { kind: RowKind; n: number; lit: boolean; label?: string; c: Palette }) {
  const done = kind === 'done';
  return (
    <Animated.View
      accessible={label != null}
      accessibilityLabel={label}
      style={[
        s.setNo,
        {
          backgroundColor: done ? c.ok : kind === 'now' ? (lit ? c.action : c.chip) : c.card,
          borderWidth: 1.5,
          borderColor: kind === 'next' ? c.lineStrong : withAlpha(c.lineStrong, 0),
          transitionProperty: ['backgroundColor', 'borderColor'],
          transitionDuration: 220,
          transitionTimingFunction: EASE_OUT,
        },
      ]}
    >
      <Animated.Text
        style={[
          s.noText,
          {
            color: lit && !done ? c.onAction : c.muted,
            opacity: done ? 0 : 1,
            transform: [{ scale: done ? 0.6 : 1 }],
            transitionProperty: ['color', 'opacity', 'transform'],
            transitionDuration: 160,
          },
        ]}
      >
        {n}
      </Animated.Text>
      <Animated.View
        pointerEvents="none"
        style={[
          s.badgeCheck,
          {
            opacity: done ? 1 : 0,
            transform: [{ scale: done ? 1 : 0.4 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: [160, 340],
            transitionTimingFunction: [EASE_OUT, POP],
          },
        ]}
      >
        <Icon name="check" size={15} color={c.page} strokeWidth={3.2} />
      </Animated.View>
    </Animated.View>
  );
}

/** 세트 표의 값 칸 하나 — 겉(배경 · 테두리 · 높이)과 이름표가 상태를 따라 옮겨 간다. 남은 세트 칸은 누를 수 없다 */
function SetCell({
  look,
  tall,
  label,
  labelColor,
  onPress,
  a11yLabel,
  children,
}: {
  look: object;
  tall: boolean;
  label?: string;
  labelColor?: string;
  onPress?: () => void;
  a11yLabel?: string;
  children: ReactNode;
}) {
  const off = onPress == null;
  /* 큰 글씨에서도 잘리거나 겹치지 않게 — 칸은 최소 높이만 정하고, 이름표 높이는 글씨 배율만큼 늘린다 */
  const { fontScale } = useWindowDimensions();
  return (
    <Press onPress={onPress} disabled={off} accessible={!off} accessibilityRole={off ? undefined : 'button'} accessibilityLabel={a11yLabel} style={s.cell}>
      <Animated.View
        style={[
          s.box,
          look,
          { minHeight: tall ? 58 : 48, transitionProperty: ['minHeight', 'backgroundColor', 'borderColor'], transitionDuration: MOVE_MS, transitionTimingFunction: EASE_OUT },
        ]}
      >
        {label != null ? (
          <Animated.View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              height: tall ? Math.ceil(15 * Math.max(1, fontScale)) : 0,
              opacity: tall ? 1 : 0,
              overflow: 'hidden',
              transitionProperty: ['height', 'opacity'],
              transitionDuration: MOVE_MS,
              transitionTimingFunction: EASE_OUT,
            }}
          >
            <Text numberOfLines={1} style={[s.boxLabel, { color: labelColor }]}>
              {label}
            </Text>
          </Animated.View>
        ) : null}
        {children}
      </Animated.View>
    </Press>
  );
}

/**
 * 줄 밑 덧붙임(지난번 칩 · 새 최고 · 여유 · 확인 필요)을 접었다 펴는 칸 — 높이를 재서 0 ↔ 그 높이로 옮겨 간다. 접히는 동안은 마지막 내용을 그대로 보인다.
 * 처음 그릴 때는 움직이지 않는다(화면을 열 때마다 줄이 펼쳐지지 않게).
 */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [h, setH] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  /* 접히는 동안 보일 마지막 내용 — 펴져 있는 동안의 내용을 들고 있는다(React 의 '그리는 중 상태 맞추기', 같은 children 이면 멈춘다) */
  const [kept, setKept] = useState<ReactNode>(children);
  if (open && kept !== children) setKept(children);
  return (
    <Animated.View
      style={{
        height: open ? (h ?? 0) : 0,
        opacity: open ? 1 : 0,
        overflow: 'hidden',
        transitionProperty: ['height', 'opacity'],
        transitionDuration: ready ? MOVE_MS : 0,
        transitionTimingFunction: EASE_OUT,
      }}
    >
      <View
        onLayout={(e) => {
          setH(e.nativeEvent.layout.height);
          if (!ready) requestAnimationFrame(() => setReady(true));
        }}
        style={s.collapseInner}
      >
        {open ? children : kept}
      </View>
    </Animated.View>
  );
}

const tick = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
/**
 * 버티기 타이머(2026-12-08 김민 — 플랭크 같은 시간 운동을 손으로 적지 않게). 누르면 목표 초부터 거꾸로, 다 되면 떨림과 함께 칸에 그 초를 넣고,
 * '그만'은 버틴 만큼 넣는다. 세트 완료는 사람이 누른다. 앱 밖이면 끝에 알림.
 */
function HoldTimer({
  goal,
  onDone,
  beforeStart,
  onRunning,
  onBegin,
  c,
}: {
  goal: number;
  onDone: (seconds: number) => void;
  /** 시계를 켜기 전 — 첫 운동 가이드가 시작을 맡으면 true(가이드의 '운동 시작'이 begin 을 부른다) */
  beforeStart?: (begin: () => void) => boolean;
  onRunning: (running: boolean) => void;
  onBegin: () => void;
  c: Palette;
}) {
  const [running, setRunning] = useState<{ start: number; seconds: number } | null>(null);
  const startedAt = running?.start ?? null;
  useLayoutEffect(() => {
    onRunning(startedAt != null);
    return () => onRunning(false);
  }, [startedAt, onRunning]);
  const [now, setNow] = useState(() => Date.now());
  const endsAt = running ? running.start + running.seconds * 1000 : null;
  /* 화면이 다시 그려질 때마다 새 함수가 와도 시계 · 알림을 다시 걸지 않게 */
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    if (endsAt == null || !running) return;
    const finish = () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRunning(null);
      doneRef.current(running.seconds);
    };
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) {
        clearInterval(id);
        finish();
      }
    }, 250);
    void BullpenNative.scheduleAlarm(HOLD_ALARM_ID, endsAt, '버티기 끝', '다 버텼어요. 돌아와서 세트를 남겨요').catch(() => undefined);
    return () => {
      clearInterval(id);
      void BullpenNative.cancelAlarm(HOLD_ALARM_ID).catch(() => undefined);
    };
  }, [endsAt, running]);
  if (startedAt == null)
    return (
      <Press
        onPress={() => {
          const begin = () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            const start = Date.now();
            setNow(start);
            onBegin();
            setRunning({ start, seconds: goal });
          };
          if (beforeStart?.(begin)) return;
          begin();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${goal}초 버티기 타이머 시작`}
        style={[s.holdBtn, { backgroundColor: c.chip }]}
      >
        <Icon name="play" size={13} color={c.link} fill={c.link} strokeWidth={0} />
        <Text style={[s.restBtnText, { color: c.link }]}>{clockText(goal)} 타이머</Text>
      </Press>
    );
  const left = Math.max(0, Math.ceil((endsAt! - now) / 1000));
  return (
    <View style={[s.holdRun, { backgroundColor: c.chip }]}>
      <Text accessibilityRole="timer" accessibilityLabel={`버티기 ${left}초 남음`} style={[s.restLineTime, { color: c.ink, flex: 1 }]}>
        {clockText(left)}
      </Text>
      <Press
        onPress={() => {
          setRunning(null);
          onDone(Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
        }}
        accessibilityRole="button"
        accessibilityLabel="버티기 그만, 버틴 만큼 넣기"
        style={s.holdStop}
      >
        <Text style={[s.restBtnText, { color: c.link }]}>그만</Text>
      </Press>
    </View>
  );
}
const HOLD_ALARM_ID = 'workout-hold-end';

/** '보내는 중인 세트 빼고 마치기'가 보내기 · 서버 확인을 기다리는 한도 */
const EXCLUDE_WAIT_MS = 10_000;

/** 쉬는 시간 끝 알림 이름 — 하나만 걸린다(같은 이름으로 다시 걸면 바뀐다) */
const REST_ALARM_ID = 'workout-rest-end';

/**
 * 본운동 경과 — 1초마다 다시 그리는 것은 이 글자뿐(화면 전체 · 입력 · 영상은 그대로). 앱으로 돌아오면 시각으로 다시 맞춘다. 화면 읽기는 초마다 알리지
 * 않는다(포커스할 때만 읽힌다).
 */
function Elapsed({ since, c }: { since: number; c: Palette }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);
  const sec = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <Text accessibilityLabel={`본운동 ${Math.floor(sec / 60)}분`} style={{ color: c.muted, fontSize: 11, fontVariant: ['tabular-nums'] }}>
      {clockText(sec)}
    </Text>
  );
}

/* ----------------------------- 본체 ----------------------------- */

function Run({
  sessionId,
  themeLabel,
  programDay,
  exercises,
  initialSets,
  openedAt,
  dateKey,
  priorSeconds,
  painToday = false,
  loadCapability,
  c,
}: RunPayload & { c: Palette }) {
  const inset = useSafeAreaInsets();
  const { width: winW, height } = useWindowDimensions();
  /* 아이패드 — 바닥 막대 안 단추를 본문 폭으로(~/lib/layout) */
  const barSide = useBarSide(12);
  /* 낮은 화면(아이폰 SE) — 숫자판을 연 동안 판 · 무게 · 횟수 · [세트 완료]가 한 화면에 들어오게(웹 short:) */
  const short = height < 700;
  /* 서버에 저장이 끝난 세트 — 서버가 돌려준 것만 넣는다 */
  const [saved, setSaved] = useState<SavedSet[]>(initialSets);
  /* 폰에만 있고 아직 못 보낸 세트 — 화면에는 둘을 합쳐 보인다(신호가 없어도 방금 남긴 세트가 바로 보이고 휴식 시계도 흐른다) */
  const allPending = useSyncExternalStore(outbox.subscribe, outbox.snapshot);
  const pending = useMemo(() => allPending.filter((p) => p.sessionId === sessionId), [allPending, sessionId]);
  const sets = useMemo(() => withPending(saved, pending), [saved, pending]);
  /* EX-LOAD01 — 붙든 세트(서버가 고쳐 달라고 한 것 · 저장 확인이 없는 것)는 '보내는 중'이 아니다 — 따로 세어 고치기 · 버리기로 안내한다 */
  const unsent = useMemo(() => pending.filter((p) => !p.held), [pending]);
  const heldSets = useMemo(() => pending.filter((p) => p.held), [pending]);
  const [offline, setOffline] = useState(false);
  /*
   * '보내는 중' 띠는 오래 걸릴 때만 — 신호가 좋아도 세트마다 띠가 떴다 사라지며 화면이 튀었다(2026-12-08 점검 15). 가장 오래된 못 보낸 세트가
   * 2.5초 넘게 남으면 보인다. 신호 없음 · 폰 저장 실패는 바로.
   */
  const oldestUnsent = unsent.length > 0 ? `${unsent[0].exerciseId}:${unsent[0].setNo}:${unsent[0].recordedAt}` : null;
  const [slowUnsent, setSlowUnsent] = useState<string | null>(null);
  useEffect(() => {
    if (!oldestUnsent) return;
    const t = setTimeout(() => setSlowUnsent(oldestUnsent), 2500);
    return () => clearTimeout(t);
  }, [oldestUnsent]);
  /* 목록은 상태로 — 순서를 바꾸거나 빼거나 바꿔 넣는다(서버가 다시 그리지 않는다) */
  const [list, setList] = useState<RunExercise[]>(exercises);
  const [at, setAt] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(exercises.flatMap((e) => (e.note ? [[e.id, e.note]] : [])))
  );
  const [favorites, setFavorites] = useState<ReadonlySet<string>>(
    () => new Set(exercises.filter((e) => e.favorite).map((e) => e.id))
  );
  /* 시트 셋 — 열 때마다 key 를 올려 새로 그린다(고르던 강도 · 찾던 글이 다음에 안 남게), 닫은 뒤에도 붙어 있어 내려가는 움직임이 보인다 */
  const [sheet, setSheet] = useState<{ which: 'list' | 'swap' | 'finish' | 'target' | null; n: number }>({ which: null, n: 0 });
  const openSheet = (which: 'list' | 'swap' | 'finish' | 'target') => setSheet((p) => ({ which, n: p.n + 1 }));
  const closeSheet = () => setSheet((p) => ({ ...p, which: null }));
  const [finishError, setFinishError] = useState<string | null>(null);
  /* 마치기의 처리 상태 — busy(보내는 중) · unknown(답을 못 받음) · checking(판 상태를 묻는 중). 이 동안 입력은 잠기고 초안은 남는다 */
  const [phase, setPhase] = useState<FinishPhase>('idle');
  const ending = phase !== 'idle';
  /* 지금 운동 메뉴(즐겨찾기 · 바꾸기/더하기 · 마치기) */
  const [menu, setMenu] = useState(false);
  /* 교체 창을 무엇으로 열었나 — 바꾸기(replace) · 더하기(add) */
  const [swapWant, setSwapWant] = useState<SwapMode>('replace');
  const [finishMinutes, setFinishMinutes] = useState(0);
  /* 표 끝 '세트 추가'로 처방보다 더한 세트 수(운동마다) — 처방 + 더한 수까지 남기면 큰 단추가 다시 [다음 운동] */
  const [added, setAdded] = useState<ReadonlyMap<string, number>>(new Map());
  const [addedReady, setAddedReady] = useState(false);
  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(addedKey(sessionId)).then((raw) => {
      if (!live) return;
      setAdded(restoreAddedSets(raw, exercises, AMOUNT_LIMITS.sets));
      setAddedReady(true);
    }, () => { if (live) setAddedReady(true); });
    return () => { live = false; };
  }, [sessionId, exercises]);
  useEffect(() => {
    if (!addedReady) return;
    const rows = list.flatMap((item) => {
      const count = added.get(item.id);
      return count && item.plannedSets ? [[item.id, item.plannedSets, count]] : [];
    });
    const key = addedKey(sessionId);
    void (rows.length ? AsyncStorage.setItem(key, JSON.stringify(rows)) : AsyncStorage.removeItem(key)).catch(() => undefined);
  }, [sessionId, addedReady, added, list]);
  /* 방금 지운 세트 — 5초 동안 '되돌리기'(묻는 창 대신). 같은 운동에 새 세트를 남기면 번호가 겹칠 수 있어 거둔다 */
  const [undo, setUndo] = useState<{ set: ShownSet; n: number } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);
  /* 폰 저장소에 못 쓴 상태(~/workout/outbox) — 메모리에만 있는 세트를 '폰에 저장해 두었다'고 말하지 않게 */
  const persistFailed = useSyncExternalStore(outbox.subscribe, outbox.persistFailed);
  /* 세트 줄의 '대기' 표시도 위 띠와 같은 때만 — 보내자마자 떴다 사라지며 줄 높이가 출렁였다(2026-12-12) */
  const pendingShown = unsent.length > 0 && (persistFailed || offline || slowUnsent === oldestUnsent);
  /* 이미 저장한 세트의 여유 횟수만 보내는 동안에는 마치기를 눌러 전송을 기다릴 수 있다. */
  const [rirResends, setRirResends] = useState<typeof pending>([]);
  const finishPending = pending.filter((p) => p.held || !rirResends.includes(p));
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* 숫자판은 누를 때만 올린다 — 늘 펴 두면 방금 남긴 세트 · 쉰 시간이 밀려난다 */
  const [pad, setPad] = useState(false);
  const wUnit = useWeightUnit();
  const [weight, setWeight] = useState('');
  const [count, setCount] = useState('');
  /* EX-LOAD01 — 무게를 꼭 적는 운동인지는 얼린 기록 계약이 정한다(옛 서버의 답이면 예전 needsWeight) */
  const [field, setField] = useState<'weight' | 'count'>(kgRequired(exercises[0], null) ? 'weight' : 'count');
  /*
   * EX-LOAD01 — 다음 세트에 쓸 장비 고름(밴드 · 역할 · 기구 이름 · 양손 다른 무게 · 밴드/무게 고르기). 운동마다 따로(초안과 같이 옮긴다).
   * 바꿔도 이미 남긴 세트는 그대로다 — 세트마다 그때 고른 값이 실린다.
   */
  /* EX-LOAD01-R1 — 처음 칸은 첫 운동의 장비 목표가 있으면 그것(아직 아무도 손대지 않았다) */
  const [loadDraft, setLoadDraft] = useState<LoadDraft>(EMPTY_LOAD_DRAFT);
  /* 장비 칸(스크롤 안)의 자리 — 아래 막대의 밴드 요약을 누르면 그리로 올린다 */
  const [error, setError] = useState<string | null>(null);
  /*
   * 고치는 중인 세트 — 줄을 누르면 그 값이 아래 칸에 채워지고 큰 단추가 'N세트 고치기'. 같은 번호로 다시 담아 보내면 서버가 덮어쓴다.
   * 마친 시각은 그 세트의 것을 그대로(고친 시각이면 휴식 시계 · 순서가 틀어진다). 누르기 전 넣고 있던 값(draft)은 끝나면 되돌린다.
   */
  const [editing, setEditing] = useState<{
    setNo: number;
    recordedAt: string;
    draft: { weight: string; count: string; field: 'weight' | 'count'; load: LoadDraft };
  } | null>(null);
  /*
   * 영상 — 그 운동의 첫 세트 전에는 위에 크게, 세트를 남긴 뒤에는 이름 옆 작은 칸(2026-12-07 김민 시안 A). 작은 칸을 누르면 그 운동에서 다시
   * 크게 편다(다음 세트를 남기면 접힌다). 메모는 운동 메뉴에서 연다 — 그 운동 번호로 새로 붙여 쓰는 칸부터 보인다.
   */
  /* 메뉴의 '메모'를 누른 수 — 바뀌면 메모 칸이 열린다(칸을 새로 붙이지 않는다 — 쓰던 메모가 묻지도 않고 사라졌다) */
  const [noteAsk, setNoteAsk] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  /* 칸을 미리 채운 운동(번호 · 남긴 세트 수) — 같은 운동을 다시 그릴 때 또 채우지 않게 */
  const [prefilled, setPrefilled] = useState<string | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /* 숫자판을 연 줄이 판 밑에 가리지 않게 — 표 · 줄 자리와 스크롤 높이 · 위치를 재 둔다(다시 그리지 않게 ref) */
  const listY = useRef(0);
  const rowBox = useRef(new Map<number, { y: number; h: number }>());
  const viewH = useRef(0);
  const scrollY = useRef(0);
  /* 숫자판의 다음 키가 칸을 갈아 쓰는가(칸을 누른 직후 · 칸을 옮긴 직후) */
  const padFresh = useRef(true);
  /* 사람이 칸을 바꾸고 아직 남기지 않은 운동 — 나가기 · 마치기 전에 묻는다(적은 값이 말없이 사라지던 것 — 2026-12-08 점검) */
  const typed = useRef(new Set<string>());

  /* 보던 운동을 되살렸나 — 첫 운동 가이드는 그 뒤에 묻는다(되살리기 전의 첫 운동에 묻거나 들어온 화면 닫기를 쓰지 않게) */
  const [restored, setRestored] = useState(false);
  /* 다시 켜진 화면이면 보던 운동으로 — 처음 한 번만(그 뒤로는 목록이 바뀌어 번호가 어긋날 수 있다) */
  useEffect(() => {
    AsyncStorage.getItem(atKey(sessionId)).then(
      (id) => {
        const i = id ? exercises.findIndex((e) => e.id === id) : -1;
        if (i <= 0) return setRestored(true);
        setAt(i);
        setRestored(true);
        /* 첫 운동으로 미리 채운 칸을 비우고 그 운동으로 다시 채운다(첫 운동의 무게 · 횟수가 남아 저장되던 것 — 2026-12-08 점검) */
        setWeight('');
        setCount('');
        setPrefilled(null);
        setField(kgRequired(exercises[i], null) ? 'weight' : 'count');
        setLoadDraft(EMPTY_LOAD_DRAFT);
      },
      () => setRestored(true)
    );
  }, [sessionId, exercises, wUnit]);

  const ex = list[at];
  /* 코치에 물을 때 붙일 것(COACH-UX-135 4) — 지금 운동 이름 · 진행 중 · 쓸 수 있는 장비 이름만 */
  useCoachAttach(workAttachOf('workout', ex.title, 'in_progress', ex.equipment));
  useEffect(() => {
    void AsyncStorage.setItem(atKey(sessionId), ex.id).catch(() => undefined);
  }, [sessionId, ex.id]);
  /*
   * 첫 운동 가이드(FIRST-EXERCISE-GUIDE r2) — 수행 기록이 없는 운동을 처음 할 때, 그 운동을 하기 전에(세트 · 시계보다 먼저) 가이드를 띄운다.
   *  - 운동 화면을 처음 열 때(일반 · 프로그램 · 이어 하기 · 앱을 막 켬)와 바꿔 넣은 운동: 그 운동이 지금 할 운동이 된 순간 서버에 묻는다(arrive).
   *    '운동 시작'은 그대로 이어 하기(세트를 남기지 않는다). 닫아도 운동 화면 그대로(2026-12-12 김민: 첫 운동에서 ✕ 를 누르면 트레이닝 탭으로 튕겼다).
   *  - 다음 운동 · 목록 · 건너뛰기: 옮기기 전에 묻는다(advance). '운동 시작'이면 옮기고, 닫으면 보던 운동 그대로.
   *  - 세트 완료 · 버티기 시계는 가이드를 띄우지 않는다 — 그 운동의 판정이 아직 오는 중이면 기다렸다(defer) 가이드가 뜨면 하지 않고, 안 뜨면 한 번.
   *  - 이 판에 이미 세트가 있는 운동은 시작한 운동이라 묻지 않는다. 모르면(연결 없음 · 시간 초과) 막지 않는다. 카드마다 묻지 않는다.
   */
  const startGuide = useStartGuide('workout');
  const guideIds = list.map((e) => e.id).join(',');
  useEffect(() => {
    void startGuide.prefetch(list.flatMap((e) => exerciseGuideItem(e)?.key ?? []));
    // 운동 목록(열쇠)이 바뀔 때만 데운다(판정은 시작하는 순간 서버에 묻는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideIds]);
  /* 지금 보고 있는 운동 — 늦게 온 판정이 그새 옮긴 운동 위에 가이드를 띄우거나 지난 동작을 하지 않게(가이드의 isStillValid) */
  const guideAt = useRef(ex.id);
  useEffect(() => {
    guideAt.current = ex.id;
  });
  const hasSetsFor = (id: string) => sets.some((x) => x.exerciseId === id);
  useEffect(() => {
    if (!restored || hasSetsFor(ex.id)) return;
    const here = ex.id;
    startGuide.arrive(exerciseGuideItem(ex), { isStillValid: () => guideAt.current === here });
    // 지금 할 운동이 바뀔 때 · 보던 운동을 되살린 뒤 · 화면이 다시 앞에 올 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex.id, restored, startGuide.focusGen]);
  /** 사람이 다른 운동으로 옮긴다 — 옮길 운동이 처음이면 가이드부터(닫으면 보던 운동 그대로) */
  const advanceTo = (i: number) => {
    const target = list[Math.min(list.length - 1, Math.max(0, i))];
    if (target && target.id !== ex.id && !hasSetsFor(target.id)) {
      const from = ex.id;
      if (startGuide.advance(exerciseGuideItem(target), () => goTo(i), { isStillValid: () => guideAt.current === from })) return;
    }
    goTo(i);
  };
  /** 지금 운동의 수행 동작(세트 완료 · 버티기 시계) — 도착 판정을 기다리는 중이면 미룬다(가이드가 뜨면 하지 않는다) */
  const afterGuide = (act: () => void) => !hasSetsFor(ex.id) && startGuide.defer(exerciseGuideItem(ex), act);
  /* EX-LOAD01 — 이 운동의 얼린 기록 계약(없으면 옛 서버) · 서버가 밴드 · 섞인 무게를 저장할 수 있는가(스키마 적용 뒤에만) */
  const contract = contractOf(ex);
  const structured = !!loadCapability?.structured;

  /* 자판(메모 쓰기)이 떠 있는 동안 아래 막대를 감춘다 — 그 막대에는 자판으로 넣는 칸이 없고, 쓰는 메모가 가려진다(웹과 같다) */
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => setKeyboard(true));
    const b = Keyboard.addListener('keyboardWillHide', () => setKeyboard(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  const timeLabel = ex.inMinutes ? '운동 시간' : '버틴 시간';
  const mine = useMemo(() => sets.filter((x) => x.exerciseId === ex.id).sort((a, b) => a.setNo - b.setNo), [sets, ex.id]);
  const editIndex = editing ? mine.findIndex((x) => x.setNo === editing.setNo) : -1;
  /* EX-LOAD01 — 고치는 세트에 이 운동이 받지 않는 옛 kg 이 있으면(포고 홉의 시험 kg 등) 고치면 빠진다고 미리 말한다 */
  const editingExcludedKg = editIndex >= 0 ? setLoadText(mine[editIndex], contract, wUnit).excludedKg : null;
  /* 프로그램 % 방식 — 이번에 할 세트의 목표(세트마다 다르다). 고치는 중이면 그 세트 */
  const targetIndex = editIndex >= 0 ? editIndex : mine.length;
  const target = ex.setTargets?.[targetIndex] ?? null;
  /* 내가 정한 목표 무게가 있으면 그것이 먼저(EX-RX01) — 추천은 그대로 두고 '목표 담기'로 보인다 */
  const suggestKg = ex.targetKg ?? (ex.setTargets ? (target?.kg ?? null) : ex.suggestedKg);
  const suggestIsMine = ex.targetKg != null;
  const goals = goalFields(ex);

  /* 마지막으로 남긴 세트 — 이 판을 연 뒤의 것만(다시 연 판에서 '47분째 쉬는 중'이 뜨지 않게) */
  const lastSet = useMemo(() => {
    const since = sets.filter((x) => x.recordedAt >= openedAt);
    if (since.length === 0) return null;
    return since.reduce((a, b) => (a.recordedAt > b.recordedAt ? a : b));
  }, [sets, openedAt]);
  const lastAt = lastSet?.recordedAt ?? null;
  const idle = useResting(lastAt ?? openedAt);
  const resting = !!lastAt && idle;
  /*
   * 운동하는 동안 화면을 켜 둔다 — 세트 사이 1~3분인데 폰은 30초면 잠긴다. 10분 넘게 세트가 없으면 놓는다(휴식 시계를 거두는 때와 같다 —
   * 종료를 안 누르고 떠나면 배터리가 끝까지 닳았다). 화면을 나가면 놓는다.
   */
  const awake = idle;
  useEffect(() => {
    void BullpenNative.keepAwake(awake).catch(() => undefined);
  }, [awake]);
  useEffect(() => () => void BullpenNative.keepAwake(false).catch(() => undefined), []);

  /* 세트를 남겨 쉬기 시작하면 쉬는 시계가 보이게 맨 아래로 — 세트가 많으면 시계가 아래 판 밑에 반쯤 가려졌다(2026-12-08 점검) */
  useEffect(() => {
    if (!lastAt) return;
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [lastAt]);

  /*
   * 밤새 켜 둔 화면(2026-12-08 점검) — 앱으로 돌아왔을 때 마지막 세트(없으면 화면을 연 때)에서 3시간 넘게 지났고 날짜도 바뀌었으면 지난 판이다.
   * 여기서 세트를 남기면 서버가 판을 닫고 그 세트는 보류로 갇혔다 — 미리 알리고 트레이닝으로 보낸다(못 보낸 세트는 그 판 시간 안이라 그대로 간다).
   */
  const staleAsked = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' || staleAsked.current) return;
      const since = Date.parse(lastAt ?? openedAt);
      /* 서버(isAbandoned)와 같은 기준 — 판 날짜가 오늘보다 앞이고 3시간 넘게 아무 일 없음(옛 서버는 판 날짜가 없어 마지막 세트 날짜로) */
      if (Date.now() - since < STALE_AFTER_MS || toDateKey(new Date()) === (dateKey ?? toDateKey(new Date(since)))) return;
      staleAsked.current = true;
      showAppAlert('지난 운동은 기록으로 닫아요', '남긴 세트는 저장돼 있어요. 오늘 운동은 트레이닝에서 새로 시작해 주세요.', [
        { text: '확인', onPress: () => leave(TRAINING_HOME_HREF) },
      ]);
    });
    return () => sub.remove();
  }, [openedAt, lastAt, dateKey]);

  /* 권장 쉬는 시간 — 마지막 세트를 한 운동의 처방 휴식. 참고 글로만(2026-10-12 사용자: 링 · 소리 · 알림 없음) */
  const restTarget = lastSet ? (list.find((e) => e.id === lastSet.exerciseId)?.restSeconds ?? null) : null;
  /* 이번 쉬기만 바꾼 것(±15초 · 건너뛰기) — 새 세트를 남기면(lastAt 이 바뀌면) 저절로 풀린다 */
  const [restMod, setRestMod] = useState<{ at: string; delta: number; skip: boolean } | null>(null);
  const mod = restMod && restMod.at === lastAt ? restMod : null;
  const restGoal = restTarget != null ? Math.max(0, restTarget + (mod?.delta ?? 0)) : null;
  const restOn = resting && !!lastAt && !mod?.skip;
  /*
   * 쉬는 시간 끝 — 앞에 떠 있으면 떨림, 앱 밖이면 알림(암케어 따라 하기와 같은 BullpenNative 알람). 같은 이름으로 걸어 ±15초면 새 시각으로 바뀐다.
   * 거두기는 쉬기가 끝났을 때(건너뛰기 · 새 세트 · 10분 지남)와 화면을 나갈 때만.
   */
  const restEndsAt = restOn && restGoal != null && lastAt ? Date.parse(lastAt) + restGoal * 1000 : null;
  /* 끝난 쉬기(그 세트 시각) — 잠금 화면 시계를 거꾸로에서 '넘김'(올라감)으로 바꾼다. 그릴 때 시각을 읽지 않으려고 상태로 둔다 */
  const [restDoneFor, setRestDoneFor] = useState<string | null>(null);
  useEffect(() => {
    if (restEndsAt == null || restEndsAt <= Date.now()) {
      void BullpenNative.cancelAlarm(REST_ALARM_ID).catch(() => undefined);
      if (restEndsAt != null) queueMicrotask(() => setRestDoneFor(lastAt));
      return;
    }
    const timer = setTimeout(() => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      /* 화면을 안 보는 사람에게도 — VoiceOver 가 켜져 있으면 말로(최종 검토 B16) */
      AccessibilityInfo.announceForAccessibility('쉬는 시간 끝. 다음 세트를 시작할 차례예요');
      setRestDoneFor(lastAt);
    }, restEndsAt - Date.now());
    void BullpenNative.scheduleAlarm(REST_ALARM_ID, restEndsAt, '쉬는 시간 끝', '다음 세트를 시작할 차례예요').catch(() => undefined);
    return () => clearTimeout(timer);
  }, [restEndsAt, lastAt]);
  useEffect(() => () => void BullpenNative.cancelAlarm(REST_ALARM_ID).catch(() => undefined), []);

  /*
   * 다이나믹 아일랜드 · 잠금 화면(2026-10-20 김민) — 세트를 남기면 쉬는 시계(이 화면 시계와 같이 마지막 세트부터 올라감),
   * 그 밖엔 '운동 중' 전체 시간(마치기 창의 운동 시간과 같은 기준: 이 판을 연 때 − 앞서 한 시간). 화면을 나가면 거둔다.
   */
  const startedMs = Date.parse(openedAt) - priorSeconds * 1000;
  const setLine = ex.plannedSets ? `세트 ${Math.min(mine.length, ex.plannedSets)}/${ex.plannedSets}` : `${mine.length}세트`;
  useLiveActivity(
    restOn && lastAt
      ? restEndsAt != null && restDoneFor !== lastAt
        ? { kind: 'hold', symbol: 'timer', label: '휴식', title: ex.title, detail: setLine, since: Date.parse(lastAt), until: restEndsAt }
        : { kind: 'rest', symbol: 'timer', label: '휴식', title: ex.title, detail: setLine, since: Date.parse(lastAt) }
      : { kind: 'work', symbol: 'figure.strengthtraining.traditional', label: '운동 중', title: ex.title, detail: setLine, since: startedMs }
  );

  const setCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const x of sets) counts.set(x.exerciseId, (counts.get(x.exerciseId) ?? 0) + 1);
    return counts;
  }, [sets]);
  const progress = useMemo(() => workoutSetProgress(list, setCounts, added), [list, setCounts, added]);
  const remainingSets = progress.total - progress.done + progress.pendingExtra;
  /* 프로그램 날의 마치기 안내 — 처방 세트 절반(lib/program/advance.ts 와 같은 셈 — 최종 판정은 서버) */
  const programFinish = useMemo<FinishProgram>(() => {
    if (programDay == null) return null;
    const counts = programProgress(list, sets);
    return { ...counts, day: programDay, hint: counts.missing.length ? missingProgramText(counts.missing) : null };
  }, [programDay, list, sets]);
  /*
   * 아직 안 답한 '몇 개 더?' — 프로그램이든 아니든 줄 밑에서 물은 운동(asksReserve) 모두. 예전엔 프로그램 날만 모아, 프로그램이 아닌 날은
   * 마치기가 창 없이 끝나 안 답한 답이 그대로 버려졌다. 있으면 마치기 창을 연다(답은 선택)
   */
  const unanswered = useMemo<FinishUnanswered[]>(() => list.flatMap((e) => {
    if (!asksReserve(e) || e.plannedSets == null) return [];
    const setNo = unansweredReserve(sets, e.id, e.plannedSets);
    return setNo == null ? [] : [{ exerciseId: e.id, title: e.title, setNo }];
  }), [list, sets]);
  const record = useMemo(() => newRecord(ex, mine, ex.best), [ex, mine]);

  /*
   * 폰에 담아 둔 세트를 누른 순서대로 하나씩 보낸다. 서버가 거절한 것(이미 마친 판 · 잘못된 값)은 빼고 알리고, 신호가 없어 못 보낸 것은
   * 두고 멈춘다(다음 기회에). 다른 판의 세트도 같이 보내지만(신호 없이 나간 지난 판) 그 답은 이 화면에 안 붙인다.
   */
  const flush = useCallback(async () => {
    const outcome = await drainOutbox(
      (p) => rpc<SetResult>('workout.logSet', p),
      () => undefined
    );
    if (outcome === 'offline') setOffline(true);
    else if (outcome === 'done') setOffline(false);
  }, []);
  /* 보낸 답은 누가 보냈든(이 화면 · 껍데기) 여기로 — 껍데기가 보낸 세트도 저장된 목록에 붙는다 */
  useEffect(
    () =>
      onSent((p, raw) => {
        if (p.sessionId !== sessionId) return;
        /* 보내는 사이 사람이 지운 세트 — 서버에 다시 생겼으니 한 번 더 지운다 */
        if (outbox.isDropped(p)) {
          void rpc<SetResult>('workout.deleteSet', { sessionId: p.sessionId, exerciseId: p.exerciseId, setNo: p.setNo }).then(
            (r) => !('error' in r) && setSaved(r.sets),
            () => undefined
          );
          return;
        }
        const res = raw as SetResult;
        if ('error' in res) setError(res.error);
        else setSaved(res.sets);
      }),
    [sessionId]
  );

  /* 다시 보내는 때: 화면을 열 때(지난번에 못 보낸 것), 앱으로 돌아왔을 때, 15초마다 */
  useEffect(() => {
    const kick = () => void flush();
    const timer = setInterval(kick, 15_000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') kick();
    });
    kick();
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [flush]);

  /*
   * 운동마다 아직 안 남긴 입력 — 다른 운동으로 갔다 돌아오면 그대로, 다른 운동에는 넘기지 않는다(시안 07). 고치던 세트는 초안이 아니다
   * (고치기는 그 세트의 값이라) — 옮길 때 고치기를 그만두고 고치기 전 초안을 남긴다.
   */
  const drafts = useRef(new Map<string, { weight: string; count: string; field: 'weight' | 'count'; load: LoadDraft }>());
  /* 운동을 옮기면 그 운동의 초안(없으면 빈칸)으로 바꾸고 위로 올린다 */
  const goTo = (next: number, from: RunExercise[] = list) => {
    const i = Math.min(from.length - 1, Math.max(0, next));
    drafts.current.set(ex.id, editing ? editing.draft : { weight, count, field, load: loadDraft });
    const target = from[i];
    const back = drafts.current.get(target.id);
    setAt(i);
    setWeight(back?.weight ?? '');
    setCount(back?.count ?? '');
    setLoadDraft(back?.load ?? EMPTY_LOAD_DRAFT);
    setField(back?.field ?? (kgRequired(target, null) ? 'weight' : 'count'));
    setPad(false);
    setError(null);
    setEditing(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  /** 목록 순서를 바꾸거나 뺀다 — 보던 운동은 따라가고, 뺀 것이 보던 것이면 그 자리에 올라온 운동으로 */
  const applyOrder = async (ids: string[]) => {
    setListError(null);
    setBusy(true);
    let res: { ids: string[] } | { error: string };
    try {
      res = await rpc<{ ids: string[] } | { error: string }>('workout.reorderSession', ids, sessionId);
    } catch {
      setListError('신호가 없어 순서를 바꾸지 못했어요. 신호가 잡히면 다시 해 주세요.');
      return;
    } finally {
      setBusy(false);
    }
    if ('error' in res) return setListError(res.error);
    orderDone.current(res.ids);
  };
  /*
   * 서버 답은 답이 온 그 순간의 화면(목록 · 보던 운동 · 칸)에 붙인다 — 보낼 때 그린 목록 · 보던 운동으로 붙이면 그새 옮긴 운동에서 되돌아가고,
   * 적던 무게 · 횟수 초안이 엉뚱한 운동 이름으로 남았다. 그래서 늘 마지막으로 그린 함수를 부른다(ref)
   */
  const placeOrder = (ids: string[]) => {
    const byId = new Map(list.map((e) => [e.id, e]));
    const next = ids.flatMap((id) => {
      const found = byId.get(id);
      return found ? [found] : [];
    });
    if (next.length === 0) return;
    const found = next.findIndex((e) => e.id === ex.id);
    setList(next);
    if (found >= 0) setAt(found);
    else goTo(Math.min(at, next.length - 1), next);
  };
  const orderDone = useRef(placeOrder);

  /**
   * 교체 창에서 운동을 넣었다 — 서버와 같은 규칙으로 목록을 고치고(placeExercise), 바꾼 운동을 아직 보고 있으면 그 자리 · 더한 운동으로.
   * fromId · logged 는 서버에 보낸 그 값(창이 그 차례에 넘긴 지금 운동 · 남긴 세트 수). 그새 다른 운동으로 옮겼으면 그 운동에 그대로 둔다
   */
  const applySwap = (added: RunExercise, mode: SwapMode, fromId: string, logged: number) => {
    setSheet((p) => p.which === 'swap' ? { ...p, which: null } : p);
    /* 세트를 남긴 운동을 바꿨다 — 서버처럼 원래 운동은 남긴 세트까지로 끝내고 새 운동을 뒤에(남은 세트를 맡는다) */
    const base = logged > 0 ? list.map((e) => (e.id === fromId ? { ...e, plannedSets: logged } : e)) : list;
    const next = placeExercise(base, fromId, added, mode);
    if (mode === 'replace') setAdded((prev) => {
      const slots = new Map(prev);
      slots.delete(fromId);
      return slots;
    });
    if (!next) return;
    setList(next);
    const note = added.note;
    if (note) setNotes((prev) => ({ ...prev, [added.id]: note }));
    if (added.favorite) setFavorites((prev) => new Set(prev).add(added.id));
    if (ex.id === fromId) return goTo(next.findIndex((e) => e.id === added.id), next);
    const stay = next.findIndex((e) => e.id === ex.id);
    if (stay >= 0) setAt(stay);
    else goTo(Math.min(at, next.length - 1), next);
  };
  const swapDone = useRef(applySwap);
  useEffect(() => {
    orderDone.current = placeOrder;
    swapDone.current = applySwap;
  });

  /**
   * ★ — 공용 저장소(~/training/favorites)로: 누르는 즉시 바뀌고, 같은 운동은 하나씩 바라는 값을 보낸다. 운동 영상 목록 · 상세 · 운동 추가와
   * 같은 값을 본다. 실패하면 되돌리고 제목 밑에 [다시 시도].
   */
  const favs = useFavs();
  const starred = (id: string) => favs.fav('exercise', id, favorites.has(id));
  const toggleStar = () => {
    setError(null);
    setFavorite('exercise', ex.id, !starred(ex.id), favorites.has(ex.id));
  };
  const starState = favs.status('exercise', ex.id);

  /** 고치기를 마치거나 그만둔다 — 누르기 전에 넣고 있던 값을 되돌려 놓는다 */
  const endEdit = () => {
    if (!editing) return;
    setWeight(editing.draft.weight);
    setCount(editing.draft.count);
    setField(editing.draft.field);
    setLoadDraft(editing.draft.load);
    setEditing(null);
  };

  /**
   * 남긴 세트의 칸을 눌렀다 — 그 세트를 고친다. 숫자판이 그 칸으로 열리고 아래 큰 단추가 다시 담는다, ✕ 는 그만둔다(2026-12-12 김민 — 줄의 칸에서 바로).
   * 같은 세트의 다른 칸이면 값은 그대로 두고 칸만 옮긴다.
   */
  const startEdit = (t: ShownSet, which?: 'weight' | 'count') => {
    setError(null);
    setField(which ?? (kgShown ? 'weight' : 'count'));
    setPad(true);
    padFresh.current = true;
    if (editing?.setNo === t.setNo) return;
    setEditing({ setNo: t.setNo, recordedAt: t.recordedAt, draft: editing?.draft ?? { weight, count, field, load: loadDraft } });
    /* EX-LOAD01 — 그 세트에 그때 쓴 장비(밴드 · 기구 이름 · 양손 무게 · 변형)로 칸을 채운다. 받지 않는 운동의 옛 kg 은 칸에 넣지 않는다 */
    const setDraft = loadDraftOfSet(t, contract, wUnit);
    setLoadDraft(setDraft);
    setWeight(t.weightKg != null && showsKg(contract, setDraft.variant) ? String(round1(toWeight(t.weightKg, wUnit))) : '');
    const raw = ex.isHold ? t.holdSeconds : t.reps;
    /* 분으로 받는 운동도 초로 남아 있다 — 분으로 바꿔 담는다 */
    const n = raw != null && ex.isHold && ex.inMinutes ? Math.round(raw / 60) : raw;
    setCount(n != null ? String(n) : '');
  };
  /** 지금 세트의 칸을 눌렀다 — 고치던 세트가 있으면 그만두고(하던 입력으로 되돌림) 그 칸에 숫자판 */
  const tapCell = (which: 'weight' | 'count') => {
    if (editing) endEdit();
    setError(null);
    setField(which);
    setPad(true);
    padFresh.current = true;
  };
  /* 남긴 세트 칸 누름 — 줄마다 그 세트 · 칸을 고친다(그리는 동안 만들기만, 부르는 것은 누를 때) */
  const editOf = (x: ShownSet, which: 'weight' | 'count') => () => startEdit(x, which);
  const tapWeight = () => tapCell('weight');
  const tapCount = () => tapCell('count');

  /* 큰 단추 연타 — 입력 없는 운동은 빠른 두 탭이 세트 둘이 되고 마지막이면 둘째 탭이 마치기 창을 열었다. 0.45초 안의 둘째 탭은 버린다 */
  const lastTap = useRef(0);
  /* 마지막으로 세트를 담은 때 — 그 직후 바뀐 큰 단추(다음 운동 · 마치기)를 잠깐 막는다 */
  const savedAt = useRef(0);
  const tapOnce = (fn: () => void) => {
    const now = Date.now();
    if (now - lastTap.current < 450) return;
    lastTap.current = now;
    fn();
  };

  const noInput = NO_INPUT_CATEGORIES.has(ex.category);
  const countLabel = ex.inMinutes ? '분' : ex.isHold ? '초' : '회';
  /*
   * EX-LOAD01 — 입력 칸은 얼린 기록 계약과 서버 능력(loadCapability)만 보고 고른다. 맨몸 · 받침 · 밴드 · 장비 확인 중이면 kg 칸이 없다
   * (포고 홉에 kg 이 뜨던 것). 양손 무게가 다르면 큰 kg 칸 대신 장비 칸의 왼손 · 오른손.
   */
  /*
   * 이번 세트 장비 칸은 뺐다(2026-12-08 김민: 조잡함) — 밴드 · 무게를 고르는 운동(alternative)은 묻지 않고 무게를 적으면 무게, 안 적으면 밴드로 남긴다.
   * 밴드 종류 · 역할 · 기구 이름 · 양손 다른 무게는 고르지 않은 채로(모름) 남는다.
   */
  const alt = contract?.mode === 'alternative' && !loadDraft.variant;
  const variantNow = alt ? (weight !== '' ? 'mass' : 'band') : loadDraft.variant;
  const kgShown = !noInput && showsKg(contract, alt ? 'mass' : loadDraft.variant);
  const kgNeeded = !noInput && !alt && kgRequired(ex, loadDraft.variant);
  /* kg 칸이 없는데 고른 칸이 무게로 남아 있으면 숫자판이 보이지 않는 무게를 고친다 — 그때는 횟수 칸 */
  const activeField: 'weight' | 'count' = kgShown ? field : 'count';
  /* 지난 기록의 kg 은 받는 운동에서만 보이고 채운다(고르는 운동이면 무게 변형의 기록) */
  const lastKgOk = contract ? showsKg(contract, contract.mode === 'alternative' ? 'mass' : null) : true;

  const save = () => {
    /* 첫 운동 가이드의 판정을 기다리는 중이면 그 뒤로(가이드가 뜨면 남기지 않는다 — 가이드 확인이 세트를 남기지 않게). 고치기는 막지 않는다 */
    if (!editing && afterGuide(save)) return;
    setError(null);
    /*
     * 빈 칸은 흐린 글로 남긴다 — 흐린 목표대로 했는데 칸마다 + 를 한 번 더 눌러야 했다(2026-12-08 점검 8). 칸을 미리 채우지는 않는다(김민).
     * 무게는 꼭 적는 운동만 — 무게가 선택인 운동(맨몸 + 덧단 무게)을 비워 두면 맨몸으로 한 것이라 지난 무게를 채우면 틀린다.
     */
    const fixing = editIndex >= 0 ? editing : null;
    /* 남긴 세트를 고칠 때는 흐린 글로 채우지 않는다 — 비운 칸이 '—'로 보이는데 저장은 처방 · 추천 값으로 됐다. 비우면 아래 확인이 막는다 */
    const wText = effectiveInput(weight, weightHint, kgNeeded && !fixing);
    const cText = effectiveInput(count, countHint, !fixing);
    /* 적은 값은 고른 단위 — 저장은 kg, 소수 둘째 자리까지(135lb 가 134.9lb 로 돌아오지 않게) */
    const w = !kgShown || wText === '' ? null : storedKg(fromWeight(Number(wText), wUnit));
    const n = noInput ? plannedAmount(ex) : cText === '' ? null : Number(cText);
    if (kgNeeded && (w == null || w <= 0)) {
      setError('무게를 적어 주세요.');
      setField('weight');
      return;
    }
    if (n == null || n <= 0) {
      setError(ex.isHold ? `${timeLabel}을 적어 주세요.` : '횟수를 적어 주세요.');
      setField('count');
      return;
    }
    /* 서버가 받는 한도를 여기서 먼저 — 넘는 값은 폰에 담긴 뒤 서버가 거절해 그 세트가 사라졌다(웹과 같은 까닭) */
    const countLimit = ex.isHold ? (ex.inMinutes ? AMOUNT_LIMITS.holdSeconds / 60 : AMOUNT_LIMITS.holdSeconds) : AMOUNT_LIMITS.reps;
    if (n > countLimit) {
      setError(ex.isHold ? `${timeLabel}은 30분까지 적을 수 있어요.` : `횟수는 ${countLimit}회까지 적을 수 있어요.`);
      setField('count');
      return;
    }
    if (w != null && w > AMOUNT_LIMITS.weightKg) {
      setError(`무게는 ${formatWeight(AMOUNT_LIMITS.weightKg, wUnit)}까지 적을 수 있어요.`);
      setField('weight');
      return;
    }
    /*
     * EX-LOAD01 — 이번 세트의 무게를 계약 · 고름으로 만들고, 서버와 같은 정규화로 담기 전에 먼저 본다(맞지 않으면 담지 않고 알린다 — 담은 뒤
     * 서버가 거절해 붙들리기 전에). 무게만 적는 세트는 load 를 싣지 않는다(옛 서버도 그대로 받는다).
     */
    const built = buildSetLoad({
      contract,
      draft: noInput ? { ...EMPTY_LOAD_DRAFT, variant: variantNow } : { ...loadDraft, variant: variantNow, unequal: false },
      structured,
      kg: w,
      unit: wUnit,
    });
    if (!built.ok) {
      setError(built.error);
      return;
    }
    if (contract) {
      const norm = normalizeSetLoad({
        hasProtocol: true,
        protocol: LOAD_PROTOCOL,
        resolver: built.loadResolver,
        contract,
        variant: built.variant,
        weightKg: built.weightKg,
        hasLoad: built.load !== undefined,
        load: built.load,
        structured,
      });
      if (!norm.ok) {
        setError(norm.error);
        return;
      }
    }
    /* 새 세트의 번호는 여기서 — 폰에만 있는 세트까지 세어야 안 겹치고, 번호를 함께 보내야 다시 보내도 한 줄로 남는다 */
    const setNo = fixing?.setNo ?? nextSetNo(mine.map((x) => x.setNo));
    if (setNo > AMOUNT_LIMITS.sets) return setError('세트가 너무 많아요.');
    /* 고칠 때는 '몇 개 더?' 답을 그대로 싣는다 — 안 보낸 답이 대기열에 있으면 새 값이 그 답을 덮어 잃는다 */
    const keptRir = fixing ? mine.find((x) => x.setNo === setNo)?.rir : undefined;
    const entry = {
      setNo,
      weightKg: built.weightKg,
      reps: ex.isHold ? null : n,
      holdSeconds: ex.isHold ? (ex.inMinutes ? n * 60 : n) : null,
      ...(keptRir != null ? { rir: keptRir } : {}),
      /* EX-LOAD01 — 새 화면의 약속 번호(늘), 구조화 무게(밴드 · 섞임 · 양손 다른 무게 · 기구 이름)와 그 해석기 판, 고른 변형 */
      loadProtocol: LOAD_PROTOCOL,
      ...(built.load !== undefined ? { load: built.load, loadResolver: built.loadResolver } : {}),
      ...(built.variant ? { variant: built.variant } : {}),
    };
    /* 이 세트로 지난 최고를 새로 넘었으면 성공 떨림(줄에 '새 최고'), 아니면 가볍게 톡 */
    const before = newRecord(ex, mine, ex.best);
    const after = newRecord(ex, [...mine.filter((m) => m.setNo !== setNo), entry], ex.best);
    const beatNow = after != null && after.setNo === setNo && (before == null || after.value > before.value);
    if (beatNow) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else tick();

    savedAt.current = nowMs();
    /* 폰에 먼저 담는다 — 신호가 없어도 여기서 끝나고, 보내기는 뒤에서 */
    outbox.add({ sessionId, exerciseId: ex.id, ...entry, recordedAt: fixing?.recordedAt ?? new Date().toISOString() });
    /* 첫 운동 가이드 — 이 운동은 이제 해 본 운동이다(화면을 나갔다 와도 '처음' 가이드를 다시 띄우지 않게) */
    const performedKey = exerciseGuideItem(ex)?.key;
    if (performedKey) startGuide.markPerformed(performedKey);
    if (fixing) endEdit();
    else {
      /*
       * 무게 · 횟수를 그대로 둔다 — 다음 세트도 대개 같은 값이다(2026-12-08 점검: 횟수를 비우면 '+'가 1부터라 8회까지 일곱 번 더 눌러야 했다).
       * 세트마다 목표가 다른 프로그램(% 방식)은 칸을 비운다 — 다음 세트의 목표가 흐린 글로 보이게(그대로 두면 1세트 무게가 2 · 3세트에 저장됐다).
       * 숫자판은 첫 키가 칸을 갈아 쓴다(padFresh).
       */
      // 직접 바꿔 기록한 값은 이번 세트에만 쓴다. 다음 세트는 지정한 목표를 다시 따른다.
      if (ex.setTargets != null || goals.weight) setWeight('');
      if (ex.setTargets != null || goals.count) setCount('');
      setEditing(null);
      setField('count');
      typed.current.delete(ex.id);
      /* 지운 세트의 번호를 새 세트가 받을 수 있다(가장 작은 빈 번호) — 되돌리기가 새 세트를 덮지 않게 거둔다 */
      setUndo(null);
    }
    setPad(false);
    void flush();
  };

  /** 같은 세트(판 · 운동 · 번호)를 무게 · 횟수 · 시각 그대로 '몇 개 더?'만 붙여 다시 담는다 — 0 도 답이다(null 은 미응답) */
  const answerRirFor = (exerciseId: string, setNo: number, n: number) => {
    const t = sets.find((x) => x.exerciseId === exerciseId && x.setNo === setNo);
    if (!t || t.held || !unanswered.some((u) => u.exerciseId === exerciseId && u.setNo === setNo)) return;
    const queued = outbox.snapshot().find((p) => p.sessionId === sessionId && p.exerciseId === exerciseId && p.setNo === setNo);
    if (queued?.held) return;
    tick();
    /* 원래 세트도 아직 안 갔으면 구조화 무게까지 그대로 보낸다. */
    if (queued) {
      outbox.add({ ...queued, rir: n });
      void flush();
      return;
    }
    resendSet(t, n, false);
    const answer = outbox.snapshot().find((p) => p.sessionId === sessionId && p.exerciseId === exerciseId && p.setNo === setNo);
    if (answer) setRirResends((prev) => [...prev.filter((p) => pending.includes(p)), answer]);
  };
  /**
   * 남긴 세트를 같은 번호 · 값 · 시각으로 다시 담는다 — '몇 개 더?' 답(rir 만 붙임)과 지운 세트 되돌리기(restore: 서버에서 지워졌으니 구조화 무게까지 다시).
   */
  const resendSet = (t: ShownSet, rir: number | null, restore: boolean) => {
    const exerciseId = t.exerciseId;
    /*
     * EX-LOAD01 — '몇 개 더?'만 붙이는 다시 담기는 구조화 무게(load)를 싣지 않는다(없음 = 서버에 있는 밴드 · 섞인 무게를 그대로 둔다).
     * 다만 양손 무게가 다른 세트는 kg 칸이 비어 무게를 다시 실어야 '무게를 적어 주세요'로 막히지 않는다(같은 값). 고르는 운동이면 그 세트의 변형.
     * 받지 않는 운동에 옛 kg 이 남은 세트는 그 kg 을 지우지 않게 예전 약속(번호 없음)으로 보낸다 — 서버가 옛 앱처럼 원래 값을 보존한다.
     */
    const cc = contractOf(list.find((e) => e.id === exerciseId) ?? {});
    const d = loadDraftOfSet(t, cc, wUnit);
    const kgOk = showsKg(cc, d.variant);
    const parts = t.load?.kind === 'mass' && t.load.parts && t.load.kg == null ? t.load : undefined;
    const legacyKg = cc != null && !kgOk && t.weightKg != null;
    outbox.add({
      sessionId,
      exerciseId: t.exerciseId,
      setNo: t.setNo,
      weightKg: kgOk || legacyKg ? t.weightKg : null,
      reps: t.reps,
      holdSeconds: t.holdSeconds,
      recordedAt: t.recordedAt,
      ...(rir != null ? { rir } : {}),
      ...(legacyKg ? {} : { loadProtocol: LOAD_PROTOCOL }),
      ...(!legacyKg && cc?.mode === 'alternative' && d.variant ? { variant: d.variant } : {}),
      ...(!legacyKg && restore && structured && t.load ? { load: t.load, loadResolver: RESOLVER_VERSION } : !legacyKg && parts ? { load: parts, loadResolver: RESOLVER_VERSION } : {}),
    });
    void flush();
  };

  /* 폰에만 있던 세트의 서버 지우기(답을 기다리지 않는다) — 되돌리기는 이것이 끝난 뒤에 */
  const deleting = useRef<Promise<void> | null>(null);
  /** 세트를 지운다 — 지웠으면 true(신호가 없어 서버 세트를 못 지웠으면 false, 그 세트는 그대로) */
  const drop = async (t: ShownSet): Promise<boolean> => {
    setError(null);
    if (editing?.setNo === t.setNo) endEdit();
    const key = { sessionId, exerciseId: t.exerciseId, setNo: t.setNo };
    /* 폰에 담긴 것부터 뺀다 — 빼지 않으면 뒤에서 보내져 되살아난다 */
    outbox.drop(key);
    if (!saved.some((x) => x.exerciseId === key.exerciseId && x.setNo === key.setNo)) {
      /*
       * 화면엔 폰에만 있던 세트 — 그래도 서버에 지우라고 한 번 보낸다(보내기는 됐는데 답만 못 받았거나 아직 가는 중일 수 있다, 서버 지우기는
       * 없으면 아무 일 없음). 신호가 없으면 조용히 넘긴다 — 폰에서는 이미 뺐다.
       */
      deleting.current = rpc<SetResult>('workout.deleteSet', key).then(
        (res) => void (!('error' in res) && setSaved(res.sets)),
        () => undefined
      );
      return true;
    }
    setBusy(true);
    try {
      const res = await rpc<SetResult>('workout.deleteSet', key);
      if ('error' in res) {
        setError(res.error);
        return false;
      }
      setSaved(res.sets);
      return true;
    } catch {
      setError('신호가 없어 지금은 지울 수 없어요. 신호가 잡히면 다시 눌러 주세요.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /**
   * 줄 끝 휴지통 — 묻지 않고 지운 뒤 아래에 5초 '되돌리기'(2026-12-12 김민: 밀어서 지우기는 몰라서 못 쓴다 · 휴지통으로).
   * 붙든 세트는 폰에만 있는 값이라 되돌릴 수 없어 그대로 묻는다.
   */
  const trashing = useRef<string | null>(null);
  const trashSet = async (t: ShownSet, n: number) => {
    if (t.held) return discardHeld(t);
    /* 두 번 누름 — 첫 지우기가 끝나기 전의 둘째는 버린다(같은 세트를 두 번 지우러 가 오류가 떴다) */
    const k = `${t.exerciseId}:${t.setNo}`;
    if (trashing.current === k) return;
    trashing.current = k;
    try {
      if (await drop(t)) {
        tick();
        /* 숫자판을 접어 되돌리기가 보이게 — 판이 열린 동안엔 되돌리기 줄이 숨어 5초가 그냥 지났다 */
        setPad(false);
        setUndo({ set: t, n });
      }
    } finally {
      trashing.current = null;
    }
  };
  /** 되돌리기 — 같은 번호 · 값 · 시각으로 다시 담는다(그새 같은 번호의 세트가 생겼으면 덮지 않는다) */
  const undoDelete = () => {
    const u = undo;
    setUndo(null);
    if (!u || sets.some((x) => x.exerciseId === u.set.exerciseId && x.setNo === u.set.setNo)) return;
    tick();
    /* 폰에만 있던 세트면 서버 지우기가 아직 가는 중일 수 있다 — 끝난 뒤에 다시 담아야 되살린 세트를 그 지우기가 지우지 않는다 */
    void (deleting.current ?? Promise.resolve()).then(() => resendSet(u.set, u.set.rir ?? null, true));
  };

  /**
   * EX-LOAD01 — 붙든 세트 [버리기]: 묻고 나서 폰에서만 뺀다(서버에 이미 있는 값은 그대로). 대기열은 이 단추 말고는 붙든 세트를 빼지 않는다.
   */
  const discardHeld = (t: ShownSet) => {
    showAppAlert('이 세트를 버릴까요?', '폰에만 있던 이 세트의 값이 사라져요. 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '버리기',
        style: 'destructive',
        onPress: () => {
          if (editing?.setNo === t.setNo) endEdit();
          outbox.discard({ sessionId, exerciseId: t.exerciseId, setNo: t.setNo });
        },
      },
    ]);
  };

  /* 어느 칸을 움직일지 인자로 받는다 — 상태로 읽으면 칸을 고른 그 누름에서는 아직 옛 칸이다 */
  /* 폭은 단위를 따른다(kg 2.5 · lb 5), 추천이 있는 날의 덤벨 · 케틀벨은 한 손 2kg · 2.5lb(next-weight.ts). 버티기는 5초씩, 분으로 받는 유산소와 횟수는 하나씩 */
  const dumbbellStep = (ex.programSlot || ex.suggestedKg != null) && weightKindOf(ex.equipment) === 'dumbbell';
  const weightStep = wUnit === 'lb' ? (dumbbellStep ? UNIT_LB.dumbbell : UNIT_LB.barbell) : dumbbellStep ? UNIT_KG.dumbbell : WEIGHT_STEP;
  const countStep = ex.isHold && !ex.inMinutes ? 5 : 1;
  /* 버티기 타이머가 끝났다 · 멈췄다 — 그 초를 칸에 넣는다(남기기는 사람이) */
  const holdDone = (seconds: number) => {
    /* 남긴 세트를 고치는 중에 끝났으면 그 세트가 아니라 지금 세트의 초안에 넣는다(고치기를 마치면 초안이 돌아온다) */
    typed.current.add(ex.id);
    if (editing) return setEditing({ ...editing, draft: { ...editing.draft, count: String(seconds), field: 'count' } });
    setCount(String(seconds));
    if (pad) return;
    setField('count');
    padFresh.current = true;
  };
  /* 세트 표의 '지난번' 값(지난 판의 같은 번호 세트) — 지금 줄에서 누르면 무게 · 횟수 칸에 그대로 넣는다(Hevy 의 PREVIOUS 처럼) */
  /* % 방식은 주차마다 무게가 달라 '지난' 값을 넣으면 오늘 목표를 덮었다 — 칩을 안 보인다(최종 검토 B9) */
  const prevOf = (i: number) => (ex.setTargets != null ? null : (ex.lastSets?.[i] ?? null));
  const fillPrev = (p: NonNullable<ReturnType<typeof prevOf>>) => {
    if (kgShown && p.weightKg != null) setWeight(String(round1(toWeight(p.weightKg, wUnit))));
    const n = ex.isHold ? p.holdSeconds : p.reps;
    if (n != null) setCount(String(ex.isHold && ex.inMinutes ? Math.round(n / 60) : n));
    setError(null);
    typed.current.add(ex.id);
    void Haptics.selectionAsync();
  };
  const bump = (which: 'weight' | 'count', delta: number) => {
    setField(which);
    setError(null);
    /*
     * 빈 칸은 흐린 글(추천 · 지난번 · 처방)부터 — '+'는 그 값, '−'는 그 값에서 한 칸 아래. 흐린 글도 없는 빈 칸의 '−'는 바꾸는 것이 없으니 적은 것으로 치지 않는다
     * (2026-12-08 최종 검토 13: 빈 칸 '−'가 아무 일도 안 하고, 나갈 때 '남기지 않았어요' 창만 띄웠다)
     */
    const now = which === 'weight' ? weight : count;
    const hint = which === 'weight' ? weightHint : (countHint ?? plusStart);
    if (now === '' && hint == null && delta < 0) return;
    if (!editing) typed.current.add(ex.id);
    const step = which === 'weight' ? weightStep : countStep;
    const raw = now === '' && hint != null ? (delta > 0 ? Number(hint) : Number(hint) - step) : (Number(now) || 0) + delta * step;
    if (which === 'weight') {
      const next = Math.max(0, raw);
      setWeight(next === 0 ? '' : String(Number(next.toFixed(1))));
    } else {
      const limit = ex.isHold ? (ex.inMinutes ? AMOUNT_LIMITS.holdSeconds / 60 : AMOUNT_LIMITS.holdSeconds) : AMOUNT_LIMITS.reps;
      const next = Math.min(limit, Math.max(0, raw));
      setCount(next === 0 ? '' : String(next));
    }
  };

  /*
   * 처방 세트(+ 표 끝 '세트 추가'로 더한 수)를 다 남긴 운동 — 큰 단추가 [다음 운동](마지막이면 [운동 마치기]). 저절로 넘기지 않는다.
   * 처방이 없는 운동(직접 넣은 운동)은 늘 세트 완료.
   */
  const planned = ex.plannedSets != null && ex.plannedSets > 0 ? ex.plannedSets : null;
  const goal = planned != null ? planned + (added.get(ex.id) ?? 0) : null;
  const filled = goal != null && mine.length >= goal;
  const targetMet = editIndex < 0 && filled;
  /** '세트 추가' — 표 끝에 한 줄(남긴 세트가 이미 목표보다 많으면 그 뒤로) */
  const addSet = () => {
    if (!addedReady || planned == null) return;
    if (Math.max(goal ?? planned, mine.length) >= AMOUNT_LIMITS.sets) return setError('세트를 더 추가할 수 없어요.');
    tick();
    setAdded((prev) => new Map(prev).set(ex.id, Math.max(goal ?? planned, mine.length) - planned + 1));
  };
  /** 더한 줄 빼기 — 아직 안 남긴 더한 줄만 */
  const removeAdded = () =>
    setAdded((prev) => {
      const next = new Map(prev);
      const n = (prev.get(ex.id) ?? 0) - 1;
      if (n > 0) next.set(ex.id, n);
      else next.delete(ex.id);
      return next;
    });
  const allDone = targetMet && at === list.length - 1;
  const nextExercise = () => advanceTo(at + 1);
  /* 적고 안 남긴 세트가 있으면 먼저 묻는다 — [남기기]는 그 세트를 담고 멈춘다(마치기는 한 번 더) */
  const askUnsaved = (go: () => void, verb: string) => {
    const here = typed.current.has(ex.id) && editIndex < 0 && !noInput;
    const leaving = verb !== '건너뛰기' || at === list.length - 1;
    const others = leaving ? list.filter((e) => e.id !== ex.id && typed.current.has(e.id)) : [];
    if (!here && !others.length) return go();
    const message = [here ? `${ex.title} ${liveText}` : null, ...others.map((e) => e.title)].filter(Boolean).join('\n');
    showAppAlert('적은 세트를 남기지 않았어요', message, [
      here ? { text: '남기기', onPress: save } : { text: '확인하기', onPress: () => goTo(list.indexOf(others[0])) },
      { text: `그냥 ${verb}`, style: 'destructive', onPress: go },
      { text: '취소', style: 'cancel' },
    ]);
  };
  /* 마치기 창 — 손볼 게 있을 때만(못 보낸 세트 · 세트 없음 · 오류 · 결과 확인). 연 때의 본운동 시간은 창 안에서 멈춘 숫자(최종 값은 서버가 다시 셈) */
  const showFinishSheet = (error: string | null = null) => {
    setFinishMinutes(Math.max(0, Math.round((priorSeconds * 1000 + (nowMs() - Date.parse(openedAt))) / 60000)));
    if (sheet.which !== 'finish') openSheet('finish');
    setFinishError(error);
    /* 못 보낸 세트가 있으면 지금 한 번 더 보내 본다 */
    void flush();
  };
  /* 마쳤다 — 축하 화면(09)으로 바꿔 넣는다(뒤로 가기로 닫힌 운동 화면에 돌아가지 않게). 초안은 지운다 */
  const finished = (receipt: FinishReceipt) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    closeSheet();
    prefetchWorkoutDone(receipt.sessionId);
    /* 바꿔 넣기는 메모 막기가 풀린 뒤(아래 효과) — 적던 메모가 있으면 '작성 중' 창이 떠 끝난 판 위에 남았다 */
    void AsyncStorage.removeItem(addedKey(sessionId)).catch(() => undefined);
    setDoneId(receipt.sessionId);
  };
  const navigation = useNavigation();
  const focused = useIsFocused();
  const [holding, setHolding] = useState(false);
  const [coachSync, setCoachSync] = useState<'idle' | 'saving' | 'loading' | 'retry'>('idle');
  const [coachVersion, setCoachVersion] = useState(0);
  const syncedVersion = useRef(0);
  const aliveCoach = useRef(true);
  useLayoutEffect(() => {
    aliveCoach.current = true;
    return () => { aliveCoach.current = false; };
  }, []);
  useLayoutEffect(() => bindLiveWorkout({
    read: () => {
      const state = navigation.getState();
      if (!state) return;
      const path = state.routes.slice(0, state.index + 1).filter(r => !r.name.startsWith('coach-'));
      if (path.at(-1)?.name !== 'workout') return;
      return {
        sessionId, exerciseId: ex.id, setCount: saved.length,
        ready: restored && !holding && coachSync === 'idle' && phase === 'idle' && !busy && !editing && !sheet.which && !menu &&
          !typed.current.size && !added.size && addedReady && !persistFailed &&
          !outbox.snapshot().some(x => x.sessionId === sessionId),
      };
    },
    begin: () => {
      setCoachSync('saving');
      return () => {
        if (!aliveCoach.current) return;
        setCoachSync('loading');
        setCoachVersion(v => v + 1);
      };
    },
  }));
  // Refresh on every attempted approval, even if the response was lost.
  // This reads the existing session only. Never call startWorkout on resume.
  useEffect(() => {
    if (!coachVersion || syncedVersion.current === coachVersion) return;
    let active = true;
    void rpc<LoadResult>('app-workout.loadAppWorkout').then(r => {
      if (!active) return;
      if (!r.ok || r.sessionId !== sessionId || !r.exercises.length) {
        if (r.ok || r.to) return leave(r.ok ? '/training' : r.to ?? '/training');
        return setCoachSync('retry');
      }
      if (outbox.snapshot().some(x => x.sessionId === sessionId) || typed.current.size) return setCoachSync('retry');
      const i = positionAfterEdit(r.exercises.map(e => e.id), ex.id, at);
      const next = r.exercises[i];
      syncedVersion.current = coachVersion;
      setList(r.exercises);
      setSaved(r.initialSets);
      setAt(i);
      setPrefilled(null);
      drafts.current.clear();
      setWeight('');
      setCount('');
      setLoadDraft(EMPTY_LOAD_DRAFT);
      setField(kgRequired(next, null) ? 'weight' : 'count');
      setPad(false);
      setUndo(null);
      setError(null);
      setCoachSync('idle');
    }).catch(() => { if (active) setCoachSync('retry'); });
    return () => { active = false; };
  }, [coachVersion, sessionId, ex.id, at]);
  const [doneId, setDoneId] = useState<string | null>(null);
  useEffect(() => {
    if (doneId && focused) router.replace(`/workout-done?id=${doneId}&fresh=1` as Href);
  }, [doneId, focused]);

  /** 판 상태부터 본다(답을 못 받았을 때) — 마쳤으면 완료로, 아직 열려 있으면 같은 제출로 다시 마칠 수 있게, 못 물으면 미확인 그대로 */
  const checkFinish = async () => {
    if (!navigation.isFocused()) return;
    setPhase('checking');
    try {
      const st = await rpc<{ state: 'ACTIVE' | 'ABANDONED' | 'missing' } | { state: 'FINISHED'; receipt: FinishReceipt }>('workout.finishStatus', { sessionId });
      if (!navigation.isFocused()) return setPhase('unknown');
      if (st.state === 'FINISHED') return finished(st.receipt);
      if (st.state === 'ACTIVE') {
        setPhase('idle');
        setFinishError('운동은 아직 열려 있어요. 다시 마칠 수 있어요.');
        return;
      }
      setPhase('idle');
      closeSheet();
      /* 저절로 닫힌 판 · 없는 판 — 말없이 나가지 않는다(2026-12-08 점검) */
      showAppAlert(st.state === 'ABANDONED' ? '오래 멈춰 있던 운동이라 기록으로 닫혔어요. 남긴 세트는 저장돼 있어요.' : '운동을 찾지 못했어요.');
      return leave(TRAINING_HOME_HREF);
    } catch (e) {
      if (navigation.isFocused() && e instanceof RpcError && e.code === 'redirect') return leave(e.to ?? '/login');
      setPhase('unknown');
    }
  };
  /* 결과를 못 받은 채(unknown) 앱을 떠났다 돌아오면 다시 묻는다 — 그사이 신호가 돌아왔을 수 있다 */
  useEffect(() => {
    if (!focused || phase !== 'unknown') return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void checkFinish();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checkFinish 는 판 번호만 본다(그 차례의 함수면 된다)
  }, [phase, focused]);

  const finish = async () => {
    if (phase !== 'idle') return;
    setFinishAfterSend(false);
    /*
     * EX-LOAD01-R1 — 마치기 직전에 살아 있는 대기열을 다시 본다(이 계정 · 이 판). 보류를 포함해 못 보낸 세트가 남았으면 마치지 않는다 —
     * 창이 열린 뒤 · 빼기의 비동기 이어짐이 관문을 건너뛰어 원래 값을 두고 판을 닫지 않게(GPT 완료 기준 결정).
     */
    const left = outbox.snapshot().filter((p) => p.sessionId === sessionId);
    if (left.length > 0) {
      const held = left.filter((p) => !!p.held).length;
      showFinishSheet(
        held > 0
          ? `보류한 세트 ${held}개가 남아 있어 마치지 않았어요. 못 보낸 기록에서 다시 보내거나 고치거나 버린 뒤에 마쳐 주세요.`
          : `세트 ${left.length}개가 아직 서버로 가지 않아 마치지 않았어요. 보내진 뒤에 마쳐 주세요.`
      );
      return;
    }
    setFinishError(null);
    setPhase('busy');
    try {
      const res = await rpc<{ ok: true; receipt: FinishReceipt } | { error: string; state: 'active' | 'missing' | 'closed' }>('workout.finishSession', {
        sessionId,
      });
      if ('ok' in res) return finished(res.receipt);
      setPhase('idle');
      if (res.state === 'missing' || res.state === 'closed') {
        closeSheet();
        showAppAlert(res.error);
        return leave(TRAINING_HOME_HREF);
      }
      showFinishSheet(res.error);
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect') return leave(e.to ?? '/login');
      /* 서버가 닫았는데 답만 못 받았을 수 있다 — 다시 마치기 전에 판 상태부터(창을 열어 확인 중임을 보인다) */
      showFinishSheet();
      setPhase('unknown');
      void checkFinish();
    }
  };

  /*
   * 시안 B(2026-12-08) — 손볼 게 없으면 창 없이 바로 마친다. 강도는 완료 화면에서 묻는다. 안 한 운동이 남았으면(메뉴의 마치기) 한 번 묻는다 —
   * 마치면 되돌릴 수 없어서.
   *
   * 방금 남긴 세트가 아직 가는 중이면(보류 · 폰 저장 실패가 아니면) 보내기를 기다렸다가 저절로 마친다 — 예전엔 마치기 창이 끼어들어 한 번 더
   * 눌러야 했고, 신호가 없으면 기다리는 것 말고 길이 없었다(2026-12-08 점검). 1.5초 안에 다 가면 창 없이 마치고, 아니면 창이 '끝나면 저절로
   * 마칠게요'를 보인다. 창을 닫으면 그만둔다.
   */
  const [finishAfterSend, setFinishAfterSend] = useState(false);
  /* 저절로 마칠 차례인가 — 화면 글은 위 상태, 판정은 이 값(효과 안에서 상태를 바꾸지 않게) */
  const autoFinish = useRef(false);
  const sendWait = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (sendWait.current) clearTimeout(sendWait.current);
  }, []);
  const finishNow = () => {
    if (pending.length === 0) return void finish();
    autoFinish.current = true;
    setFinishAfterSend(true);
    void flush();
    if (sendWait.current) clearTimeout(sendWait.current);
    sendWait.current = setTimeout(() => {
      sendWait.current = null;
      if (outbox.snapshot().some((p) => p.sessionId === sessionId)) showFinishSheet();
    }, 1500);
  };
  useEffect(() => {
    if (!autoFinish.current || phase !== 'idle' || pending.length > 0) return;
    autoFinish.current = false;
    if (sendWait.current) clearTimeout(sendWait.current);
    sendWait.current = null;
    void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 보내기가 끝난 그 차례에 한 번(finish 는 그때의 판을 본다)
  }, [finishAfterSend, phase, pending.length]);
  const openFinishNow = () => {
    if (phase !== 'idle' || sets.length === 0 || remainingSets > 0 || persistFailed || pending.some((p) => !!p.held) || unanswered.length > 0 || programFinish?.hint)
      return showFinishSheet(phase === 'idle' ? null : finishError);
    finishNow();
  };
  const openFinish = () => askUnsaved(openFinishNow, '마치기');

  /* 세트 없이 나가기 — 빈 판을 지우고 트레이닝으로. 일정은 그대로라 다시 시작하거나 고칠 수 있다(서버 discardEmptySession) */
  const discardEmpty = async () => {
    if (phase !== 'idle') return;
    if (outbox.snapshot().some((p) => p.sessionId === sessionId)) return setFinishError('세트가 아직 서버로 가는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    setFinishError(null);
    setPhase('busy');
    try {
      const res = await rpc<{ ok: true } | { error: string }>('workout.discardEmptySession', { sessionId });
      setPhase('idle');
      if ('error' in res) return setFinishError(res.error);
      void AsyncStorage.removeItem(addedKey(sessionId)).catch(() => undefined);
      closeSheet();
      leave(TRAINING_HOME_HREF);
    } catch (e) {
      setPhase('idle');
      if (e instanceof RpcError && e.code === 'redirect') return leave(e.to ?? '/login');
      setFinishError('신호가 약해요. 잠시 뒤 다시 눌러 주세요.');
    }
  };

  /**
   * '이 세트 빼고 마치기'(시안 08 예외) — 가는 중인 보내기를 기다리고, 서버가 가진 세트와 같은 열쇠로 견준 뒤 서버에 이미 있는 세트는 대기열에서만
   * 걷고(보낸 것으로), 서버에 없는 것만 뺀다. 견줄 수 없으면(신호 없음) 아무것도 빼지 않는다.
   */
  const excludeAndFinish = () => {
    /* EX-LOAD01-R1 — 보류한 세트(held)는 빼지 않는다: 숫자가 서버와 같아도 밴드 · 기구 같은 구조화 값의 저장은 증명되지 않고(가짜 확인),
       지우면 원래 값을 잃는다. 보류는 못 보낸 기록에 남아 사람이 하나씩 다시 보내거나 버린다(렌더 검토 D3) */
    const mineP = pending.filter((p) => !p.held);
    const lines = mineP.map((p) => `${list.find((e) => e.id === p.exerciseId)?.title ?? '운동'} ${p.setNo}번 세트`).join('\n');
    showAppAlert(`세트 ${mineP.length}개를 빼고 마칠까요?`, `${lines}\n\n서버에 이미 들어간 세트는 그대로 남기고, 없는 세트만 빼요. 뺀 세트는 되돌릴 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '빼고 마치기',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setPhase('busy');
            setFinishError(null);
            /*
             * 보내기 · 서버 세트 확인은 10초까지만 기다린다 — 신호가 약하면 세트마다 20초씩 걸려 창이 '마치는 중'에 40초 넘게 묶였다.
             * 넘기면 아무것도 빼지 않고 창을 풀어 준다(가던 보내기는 뒤에서 그대로 간다)
             */
            const check = (async () => {
              await flush();
              await outbox.idle();
              const r = await rpc<{ sets: SavedSet[] } | { error: string }>('workout.sessionSets', { sessionId });
              if ('error' in r) throw new Error(r.error);
              return r.sets;
            })();
            let timer: ReturnType<typeof setTimeout> | undefined;
            const late = new Promise<'late'>((resolve) => {
              timer = setTimeout(() => resolve('late'), EXCLUDE_WAIT_MS);
            });
            let server: SavedSet[];
            try {
              const got = await Promise.race([check, late]);
              if (got === 'late') {
                check.catch(() => undefined);
                setPhase('idle');
                setFinishError('신호가 약해 서버에 있는 세트를 확인하지 못했어요. 아무것도 빼지 않았어요. 신호가 잡히면 다시 해 주세요.');
                return;
              }
              server = got;
            } catch {
              setPhase('idle');
              setFinishError('서버에 있는 세트를 확인하지 못해 아무것도 빼지 않았어요. 신호가 잡히면 다시 해 주세요.');
              return;
            } finally {
              clearTimeout(timer);
            }
            const now = outbox.snapshot().filter((p) => p.sessionId === sessionId && !p.held);
            for (const p of now) {
              const there = server.find((x) => x.exerciseId === p.exerciseId && x.setNo === p.setNo);
              const same =
                there &&
                there.weightKg === p.weightKg &&
                there.reps === p.reps &&
                there.holdSeconds === p.holdSeconds &&
                (p.rir === undefined || (there.rir ?? null) === p.rir);
              /*
               * 서버에 같은 번호의 세트가 있으면(같은 값이든, 아직 못 보낸 고치기든) 대기열에서만 걷는다 — 서버 세트는 그대로 남긴다
               * (고치기를 빼다 서버에 있던 원래 세트까지 지우던 것 — 2026-12-08 점검. 창 글 '서버에 이미 들어간 세트는 그대로'와 같게)
               */
              if (same || there) {
                outbox.remove(p);
                continue;
              }
              outbox.drop(p);
              try {
                const d = await rpc<SetResult>('workout.deleteSet', { sessionId, exerciseId: p.exerciseId, setNo: p.setNo });
                if (!('error' in d)) server = d.sets;
              } catch {
                /* 지우기를 못 보냈다 — 서버에 다른 값이 남았을 수 있다. 마치지 않고 알린다 */
                setPhase('idle');
                setSaved(server);
                setFinishError('세트를 빼는 중에 신호가 끊겼어요. 다시 해 주세요.');
                return;
              }
            }
            setSaved(server);
            setPhase('idle');
            void finish();
          })();
        },
      },
    ]);
  };

  /*
   * 칸은 사람이 채운다(2026-12-08 김민 — 미리 채우지 않는다). 추천(내 목표) · 지난번 무게 · 처방 횟수는 빈 칸에 흐린 글로만 보이고, −/+ 는 그 값부터
   * 시작한다. 다시 연 판만 이 운동의 마지막 세트(내가 적은 값)로 채운다. 바뀐 것을 그린 그 차례에 한 번만 셈한다(React 의 '앞 차례 값으로 상태 맞추기').
   */
  const suggestText = kgShown && suggestKg != null ? String(displayKg(suggestKg, wUnit, ex.equipment, suggestIsMine)) : null;
  if (prefilled !== ex.id && !editing) {
    setPrefilled(ex.id);
    const lastMine = mine[mine.length - 1];
    if (!noInput && !typed.current.has(ex.id) && weight === '' && count === '' && lastMine && !(ex.setTargets != null && target != null)) {
      if (!goals.weight && kgShown && lastMine.weightKg != null) setWeight(String(round1(toWeight(lastMine.weightKg, wUnit))));
      const n = lastMine.holdSeconds ?? lastMine.reps;
      if (!goals.count && n != null) setCount(String(ex.isHold && ex.inMinutes ? Math.round(n / 60) : n));
    }
  }
  /* 빈 칸의 흐린 글 — 무게는 추천(내 목표) · 없으면 지난번, 횟수 · 시간은 처방(세트마다 목표가 다른 프로그램은 그 세트의 것) */
  /*
   * % 방식이면 지난 판(다른 주차) 무게는 쓰지 않는다 — 처방보다 더 하는 세트는 목표가 없어 지난 판 무게가 흐린 글이 되고, 빈 칸으로 남기면 그 무게가 저장됐다.
   * 그 세트는 오늘 바로 앞 세트의 무게로(2026-12-08 최종 검토 A2).
   */
  const beforeKg = ex.setTargets != null && target == null ? (mine[targetIndex - 1]?.weightKg ?? null) : null;
  /*
   * 무게가 선택인 운동(맨몸 + 덧단 무게 · 밴드 또는 무게)은 흐린 무게를 보이지 않는다 — 비워 두면 무게 없이 남는데, 칸 · 남은 줄 · 읽어 주는 글에
   * 흐린 무게가 떠 그 무게로 남는 것처럼 보였다
   */
  // 흐린 무게는 빈칸 저장에도 쓰인다. 오래된 기록은 지난 세트에만 표시한다.
  const canReuseLast = ex.last?.date && recentWeightDate(ex.last.date, dateKey ?? toDateKey(new Date()));
  const weightHint = !kgNeeded
    ? null
    : (suggestText ??
      (!kgShown
        ? null
        : beforeKg != null
          ? String(round1(toWeight(beforeKg, wUnit)))
          : ex.setTargets == null && canReuseLast && lastKgOk && ex.last?.weightKg != null
            ? String(round1(toWeight(ex.last.weightKg, wUnit)))
            : null));
  const plannedHint = target ? (target.plus ? null : target.reps) : plannedAmountOrNull(ex);
  const countHint = plannedHint != null && plannedHint > 0 ? String(ex.isHold && ex.inMinutes ? Math.round(plannedHint / 60) : plannedHint) : null;
  /* 할 수 있는 만큼 하는 세트(5+) — 빈 칸에 저절로 담지는 않고(직접 센 개수를 적어야 한다) 흐린 글로 '5+', '+'는 5부터(최종 검토 B9: '—회'로 보였다) */
  const plusStart = target?.plus && target.reps > 0 ? String(target.reps) : null;
  const countShow = countHint ?? (plusStart != null ? `${plusStart}+` : null);
  /* EX-LOAD01 — kg 칸은 계약이 무게를 받을 때만, 이름도 계약이 말한다('무게(봉 포함)' · '무게(한 손 · 한 개)' · '케이블 머신 설정값') */
  const fields = [
    ...(kgShown
      ? [
          {
            key: 'weight' as const,
            label: kgLabel(contract, alt ? 'mass' : loadDraft.variant),
            hint: weightHint,
            value: weight,
            unit: wUnit,
            step: String(weightStep),
          },
        ]
      : []),
    { key: 'count' as const, label: ex.isHold ? timeLabel : '횟수', hint: countShow, value: count, unit: countLabel, step: String(countStep) },
  ];
  const bundle =
    (ex.programSlot?.group && (list[at - 1]?.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST) ||
    (list[at + 1]?.programSlot?.group && (ex.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST);
  const warmup = ex.programSlot?.slot === 'bigLower' && wUnit === 'kg' ? warmupLine(ex.setTargets?.[0]?.kg ?? ex.suggestedKg) : null;
  const shown = (kg: number) => (wUnit === 'lb' ? roundForDisplay(kg, 'lb', weightKindOf(ex.equipment)) : kg);
  /* 영상 — 있으면 늘 위에 크게(2026-12-08 김민: 기본으로 보이게). 예전엔 첫 세트 뒤 작은 칸으로 접었다 */
  const hasVideo = Boolean(ex.videoPath || ex.referenceVideoId);
  /*
   * 영상 높이 — 원래 비율 그대로 크게 두되 작은 폰(높이 760 밑)은 화면의 약 40% 까지(2026-12-08 점검 14: SE 처럼 작은 폰에서 세로 영상이 화면을 다 차지해 운동을 옮길
   * 때마다 이름 · 세트를 내려서 봐야 했다). 원래 높이보다 크게 하지 않는다(가로 영상에 검은 띠가 생기지 않게).
   */
  const videoHeight = Math.min(Math.round((winW - 32) / (ex.aspectRatio ?? (ex.videoPath ? 9 / 16 : 16 / 9))), height < 760 ? Math.round(height * 0.42) : 420);
  /* 처방 밑 '지난번' 한 줄 */
  /* 지난번 양을 모르면(시간 운동인데 횟수만 남은 옛 기록 등) 줄을 안 보인다 — '지난번 ?'가 떴다 */
  const lastAmount = ex.last ? (ex.isHold ? (ex.last.holdSecondsDone != null ? formatSeconds(ex.last.holdSecondsDone) : null) : ex.last.repsDone != null ? `${ex.last.repsDone}회` : null) : null;
  /* 세트 줄마다 '지난' 값이 있으면 위 요약 줄은 겹쳐서 뺀다 */
  const lastLine =
    ex.last && lastAmount && !ex.lastSets?.length ? `지난번 ${ex.last.weightKg != null && lastKgOk ? `${formatWeight(ex.last.weightKg, wUnit)} × ` : ''}${lastAmount}` : null;
  /* 워밍업 계단 — 첫 세트 전에만 목록 맨 위 W 줄(안내 꼬리 글은 뗀다) */
  const warmText = !suggestIsMine && mine.length === 0 && editIndex < 0 ? (warmup?.replace(/ · 적지 않아도 돼요$/, '') ?? ex.warmupNote?.replace(/^워밍업 /, '') ?? null) : null;
  const plannedText = noInput
    ? ex.isHold
      ? formatSeconds(plannedAmount(ex))
      : `${plannedAmount(ex)}회`
    : `${plannedAmountOrNull(ex) != null && ex.isHold && ex.inMinutes ? Math.round(plannedAmountOrNull(ex)! / 60) : (plannedAmountOrNull(ex) ?? '—')}${countLabel}`;
  /* 고치는 중이면 칸은 그 세트 값이라 남은 줄은 고치기 전 초안으로(무게가 빠진 '8회'만 남던 것 — 2026-12-08 점검) */
  const liveW = editIndex >= 0 && editing ? editing.draft.weight : weight;
  const liveC = editIndex >= 0 && editing ? editing.draft.count : count;
  /* 칸이 비었으면 목표를 흐리게(칸의 흐린 글과 같은 값 — 무게까지). 하나라도 적었으면 적은 값 */
  const savedW = effectiveInput(liveW, weightHint, kgNeeded && editIndex < 0);
  const savedC = effectiveInput(liveC, countHint, editIndex < 0);
  const liveText = noInput ? plannedText
    : `${kgShown && savedW !== '' ? `${savedW}${wUnit} × ` : ''}${savedC || '—'}${countLabel}${!liveC && savedC ? ' (목표 적용)' : ''}`;

  /*
   * 세트 표(2026-12-12 김민 — 유명 기록 앱처럼 한 표에서): 남긴 세트 · 지금 세트(칸이 곧 입력) · 남은 세트(흐린 목표)를 처음부터 다 깐다.
   * 세트마다 목표가 다른 프로그램이면 그 세트의 목표, 아니면 지금 칸의 값(비었으면 흐린 글)을 흐리게. 처방을 다 채우면 지금 줄이 없다.
   */
  const numText = (n: number | null) => (n == null ? '' : String(ex.isHold && ex.inMinutes ? Math.round(n / 60) : n));
  /* 칸에 쓰는 무게 — 단위는 표 머리에 한 번(양손 무게가 다르면 '왼 · 오' 글 그대로) */
  const kgCellText = (x: ShownSet) => {
    const lt = setLoadText(x, contract, wUnit);
    if (!lt.kg) return '—';
    return lt.kg.includes('·') ? lt.kg : lt.kg.replace(/(kg|lb)$/, '');
  };
  const prevShort = (i: number) => {
    const p = prevOf(i);
    if (!p) return null;
    const n = ex.isHold ? p.holdSeconds : p.reps;
    if (n == null) return null;
    return `${kgShown && p.weightKg != null ? `${round1(toWeight(p.weightKg, wUnit))} × ` : ''}${numText(n)}`;
  };
  const nowRow = !filled ? mine.length : null;
  const nextRows: { i: number; kg: string; n: string; added: boolean }[] = [];
  for (let i = mine.length + 1; goal != null && i < goal; i++) {
    const t = ex.setTargets?.[i];
    nextRows.push({
      i,
      kg: t ? (t.kg != null ? String(shown(t.kg)) : '') : liveW || weightHint || '',
      n: noInput ? plannedText : t ? `${t.reps}${t.plus ? '+' : ''}` : liveC || countShow || '',
      added: planned != null && i >= planned,
    });
  }
  /* 숫자판 머리 — 어느 세트의 어느 칸인지(무게 이름은 계약이 말한다: '무게(봉 포함)' · '무게(한 손 · 한 개)' …) */
  const padWhat =
    activeField === 'weight' ? `${kgLabel(contract, alt ? 'mass' : loadDraft.variant)} ${wUnit}` : ex.isHold ? timeLabel : '횟수';
  const padRow = editIndex >= 0 ? editIndex + 1 : mine.length + 1;
  /* 세트 줄 수 — 번호를 잇는 세로 줄은 첫 줄의 위 · 마지막 줄의 아래를 비운다 */
  const rowCount = (nowRow != null ? nowRow + 1 : mine.length) + nextRows.length;
  const padOpen = pad && !noInput;
  /* 운동 설명 · 자세 — 운동 상세가 위에 쌓여 이 판(입력 중인 세트 · 쉬는 시계 · 지금 운동)은 그대로. 오늘 배정된 구성을 같이 넘긴다 */
  const openInfo = () =>
    router.push({
      pathname: '/library/exercise/[id]',
      params: {
        id: ex.id,
        session: sessionId,
        today: ex.prescription ? `${ex.prescription}${ex.perSide && !ex.prescription.includes('좌우 각각') ? ' (좌우 각각)' : ''}` : '',
      },
    } as Href);
  /* 지금 · 고치는 세트의 값 칸 — 고르면 하늘색 테두리와 옅은 빛(숫자판이 이 칸에 적는다) */
  const boxLook = (on: boolean) =>
    on
      ? { borderWidth: 2, borderColor: c.sky, backgroundColor: c.page, boxShadow: `0 0 0 4px ${withAlpha(c.sky, 0.18)}` }
      : { borderWidth: 1, borderColor: c.lineStrong, backgroundColor: c.page };
  /* 끝낸 세트 칸 — 카드 위의 옅은 초록을 섞어 둔 불투명 색. 투명 초록으로 옮겨 가면 가운데에서 밝게 번쩍였다 */
  const doneFill = mixHex(c.card, c.ok, 0.1);
  const activeRow = padOpen ? (editIndex >= 0 ? editIndex : mine.length) : null;
  /* 판이 올라오면 스크롤 칸이 줄어든다 — 그 줄어든 높이(onLayout)를 받은 뒤에 연 줄을 판 위로 맞춘다. 높이가 안 바뀌면(이미 열린 판) 바로 */
  const reveal = useRef<number | null>(null);
  /* fromLayout — 줄어든 높이를 받은 때. 그 전(시간으로 부른 때)에 이미 보이면 기다린다 — 옛 높이로 재면 판 뒤에 가려질 줄을 보인다고 본다 */
  const revealRow = (fromLayout: boolean) => {
    const i = reveal.current;
    const r = i == null ? null : rowBox.current.get(i);
    if (!r) return;
    const top = listY.current + r.y;
    const bottom = top + r.h;
    if (bottom > scrollY.current + viewH.current - 12) scrollRef.current?.scrollTo({ y: bottom - viewH.current + 12, animated: true });
    else if (top < scrollY.current) scrollRef.current?.scrollTo({ y: Math.max(0, top - 12), animated: true });
    else if (!fromLayout) return;
    reveal.current = null;
  };
  useEffect(() => {
    if (activeRow == null) return;
    reveal.current = activeRow;
    const t = setTimeout(() => revealRow(false), 250);
    const done = setTimeout(() => {
      reveal.current = null;
    }, 1500);
    return () => {
      clearTimeout(t);
      clearTimeout(done);
    };
  }, [activeRow, field]);

  return (
    <View style={[s.fill, { backgroundColor: c.page }]}>
      {/* 옆으로 쓸어 닫기는 끈다 — 기구를 든 손이 화면 끝을 스쳐 운동 화면이 닫혔다. 나가기는 ✕ 로 */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        {/* ─────────── 위: ✕ · 진행(누르면 오늘 목록) · 목록 ─────────── 운동 마치기는 운동 메뉴(⋯)와 큰 단추에 */}
        <View style={[s.header, { paddingTop: inset.top + 8 }]}>
          <Press onPress={() => askUnsaved(() => consumeOrgReturn() || leave(TRAINING_HOME_HREF), '나가기')} accessibilityRole="button" accessibilityLabel="나가기" style={s.iconBtn}>
            <View style={[s.circle, { backgroundColor: c.chip }]}>
              <Icon name="x" size={15} color={c.muted} />
            </View>
          </Press>
          <Press onPress={() => openSheet('list')} accessibilityRole="button" accessibilityLabel={`${themeLabel} · ${at + 1}/${list.length} · 오늘 운동 목록 열기`} style={s.progress}>
            <View style={s.progressTop}>
              <Text style={[s.tinyBold, { color: c.muted }]}>
                {at + 1} / {list.length}
              </Text>
              <Elapsed since={startedMs} c={c} />
            </View>
            <View style={s.segments}>
              {list.map((item, i) => {
                const n = setCounts.get(item.id) ?? 0;
                const fill = n === 0 ? 0 : item.plannedSets ? Math.min(1, n / item.plannedSets) : 1;
                return (
                  <View key={item.id} style={[s.segment, { backgroundColor: i === at ? c.sky + '40' : c.line }]}>
                    <Animated.View
                      style={{ width: `${fill * 100}%`, height: '100%', backgroundColor: c.action, borderRadius: 2, transitionProperty: 'width', transitionDuration: 320, transitionTimingFunction: EASE_OUT }}
                    />
                  </View>
                );
              })}
            </View>
          </Press>
          <Press onPress={() => openSheet('list')} accessibilityRole="button" accessibilityLabel="오늘 운동 목록" style={s.iconBtn}>
            <View style={[s.circle, { backgroundColor: c.chip }]}>
              <Icon name="list" size={16} color={c.muted} />
            </View>
          </Press>
        </View>

        {/*
          못 보낸 세트가 있을 때만. 폰 저장소에 쓴 것이 확인된 때만 '폰에 저장해 두었다'고 말한다 — 저장소 쓰기가 실패하면 메모리에만 있어
          앱을 닫으면 사라질 수 있다(시안 07 '이 기기 저장 실패')
        */}
        {unsent.length > 0 && (persistFailed || offline || slowUnsent === oldestUnsent) ? (
          <View accessibilityRole="alert" style={[s.banner, { backgroundColor: persistFailed ? c.danger + '14' : offline ? c.warnBg : c.chip, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <SymbolView name="icloud.slash" size={16} tintColor={persistFailed ? c.danger : offline ? c.warn : c.muted} />
            <Text style={[s.small, { flex: 1, color: persistFailed ? c.danger : offline ? c.warn : c.muted }]}>
              {persistFailed
                ? `세트 ${unsent.length}개를 이 기기에 저장하지 못했어요. 앱을 닫으면 사라질 수 있어요.`
                : offline
                  ? `신호가 없어요. 세트 ${unsent.length}개를 폰에 저장해 두었고, 신호가 잡히면 저절로 보내요.`
                  : `세트 ${unsent.length}개 보내는 중…`}
            </Text>
            {persistFailed ? (
              <Press onPress={() => void outbox.retryPersist().then(() => flush())} accessibilityRole="button" style={s.textBtn}>
                <Text style={[s.smallBold, { color: c.link }]}>다시 저장</Text>
              </Press>
            ) : null}
          </View>
        ) : null}
        {/* EX-LOAD01 — 붙든 세트는 지우지 않았다. 어느 운동인지 알려 그 운동의 세트 줄에서 고치거나 버리게 한다(누르면 그 운동으로) */}
        {heldSets.length > 0 ? (
          <Press
            onPress={() => {
              /* 지금 운동에 있으면 그 세트 줄로 굴린다(예전엔 지금 운동이면 아무 일도 없었다), 아니면 그 운동으로 */
              const here = heldSets.find((p) => p.exerciseId === ex.id);
              const r = here ? rowBox.current.get(mine.findIndex((x) => x.setNo === here.setNo)) : undefined;
              if (here) {
                if (r) scrollRef.current?.scrollTo({ y: Math.max(0, listY.current + r.y - 12), animated: true });
                return;
              }
              const i = list.findIndex((e) => e.id === heldSets[0].exerciseId);
              if (i >= 0) advanceTo(i);
            }}
            accessibilityRole="button"
            style={[s.banner, { backgroundColor: c.warnBg, flexDirection: 'row', alignItems: 'center', gap: 8 }]}
          >
            <SymbolView name="exclamationmark.triangle" size={16} tintColor={c.warn} />
            <Text style={[s.small, { flex: 1, color: c.warn }]}>
              확인이 필요한 세트 {heldSets.length}개가 있어요
              {(() => {
                const titles = [...new Set(heldSets.map((p) => list.find((e) => e.id === p.exerciseId)?.title ?? '운동'))];
                return ` · ${titles.slice(0, 2).join(', ')}${titles.length > 2 ? ` 외 ${titles.length - 2}개` : ''}`;
              })()}
              . 세트 줄에서 고치거나 버려 주세요.
            </Text>
          </Press>
        ) : null}

        <ScrollView
          ref={scrollRef}
          style={s.fill}
          contentContainerStyle={[s.content, READABLE, { flexGrow: 1 }]}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={32}
          onScroll={(e) => {
            scrollY.current = e.nativeEvent.contentOffset.y;
          }}
          onLayout={(e) => {
            viewH.current = e.nativeEvent.layout.height;
            revealRow(true);
          }}
        >
          {/* 영상 — 운동마다 새 재생기(앞 운동 영상이 이어 돌지 않게) */}
          {hasVideo ? (
            <View style={s.video}>
              <ExerciseMedia key={ex.id} path={ex.videoPath} referenceVideoId={ex.referenceVideoId} thumbUrl={ex.thumbUrl} aspectRatio={ex.aspectRatio} height={videoHeight} />
            </View>
          ) : null}
          <View style={s.titleRow}>
            {/* 처방 줄 — 목표 바꾸기 창은 뺐다(2026-12-08 김민: 조잡함) */}
            <View style={{ flex: 1, minWidth: 0 }}>
              {/* 이름 옆 ⓘ — 운동 설명 · 자세(메뉴 안에도 같은 줄이 있다, 2026-12-12 김민: 바로 보이게) */}
              <View style={s.titleLine}>
                <Text lineBreakStrategyIOS="hangul-word" style={[s.title, { color: c.ink, flexShrink: 1 }]}>
                  {ex.title}
                  {starred(ex.id) ? <Text style={{ color: c.link, fontSize: 18 }}> ★</Text> : null}
                </Text>
                <Press onPress={openInfo} accessibilityRole="button" accessibilityLabel={`${ex.title} 운동 설명`} hitSlop={8} style={s.infoBtn}>
                  <Icon name="info" size={19} color={c.muted} strokeWidth={2.2} />
                </Press>
              </View>
              {ex.prescription || lastLine ? (
                <Text style={[s.sub, { color: c.muted }]}>
                  {ex.target?.override ? <Text style={{ color: c.link, fontWeight: '700' }}>내 목표 · </Text> : null}
                  {ex.prescription}
                  {ex.perSide && !ex.prescription?.includes('좌우 각각') ? ' (좌우 각각)' : ''}
                  {lastLine ? `${ex.prescription ? '\n' : ''}${lastLine}` : ''}
                </Text>
              ) : null}
            </View>
            {/* 지금 운동 메뉴 — 즐겨찾기 · 바꾸기/추가 · 목표 · 메모 · 내 기록 · 운동 설명 · 마치기 */}
            <Press onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={`${ex.title} 메뉴`} style={s.iconBtn}>
              <View style={[s.circle, { backgroundColor: c.chip, width: 36, height: 36, borderRadius: 18 }]}>
                <Icon name="ellipsis" size={18} color={c.ink} />
              </View>
            </Press>
          </View>
          {starState.error ? (
            <Press onPress={() => retryFav('exercise', ex.id, favorites.has(ex.id))} accessibilityRole="button" style={[s.textBtn, { alignSelf: 'flex-start' }]}>
              <Text style={[s.small, { color: c.danger }]}>
                {starState.lost ? starState.error : `즐겨찾기를 저장하지 못했어요. ${starState.error}`}
                {starState.canRetry ? <Text style={{ color: c.link, fontWeight: '700' }}> 다시 시도</Text> : null}
              </Text>
            </Press>
          ) : null}
          {isOptionalProgramExercise(ex) ? (
            <View style={s.optional}>
              <Text style={[s.tag, { color: c.ink, backgroundColor: c.chip }]}>선택</Text>
              <View style={{ flex: 1 }} />
              {at < list.length - 1 ? (
                <Press onPress={() => advanceTo(at + 1)} accessibilityRole="button" style={s.textBtn}>
                  <Text style={[s.smallBold, { color: c.link }]}>건너뛰기</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {bundle ? <Text style={[s.small, { color: c.muted }]}>번갈아 한 세트씩</Text> : null}

          {/* 내 메모 — 있으면 이름 밑에(할 때마다 떠올릴 것), 남기기는 운동 메뉴에서 */}
          {/* 운동마다 새로 붙이지 않는다 — 쓰던 메모가 다른 운동으로 옮기면 사라졌다(2026-12-08 점검). 초안은 운동 번호와 같이 들고 있다 */}
          <NoteBox
            quiet
            openRequest={noteAsk}
            leaving={doneId != null}
            exerciseId={ex.id}
            note={notes[ex.id] ?? null}
            onSaved={(id, note) =>
              setNotes((prev) => {
                const next = { ...prev };
                if (note) next[id] = note;
                else delete next[id];
                return next;
              })
            }
            c={c}
          />


          {/*
            세트 표(2026-12-12 김민 — 유명 기록 앱과 견줘): 모든 줄이 같은 자리에 무게 칸 · 횟수 칸을 두어 값이 세로로 맞는다(Hevy · Strong · Fitbod ·
            Alpha Progression 공통). 상태는 칸 모양으로 — 남긴 세트는 채운 칸(누르면 그 값만 고침 · 끝에 휴지통), 지금 세트는 이름표 달린 테두리 칸
            (누르면 숫자판), 남은 세트는 옅은 테두리 칸. 세트 번호는 세로 줄로 잇는다(Fitbod). 끝에 '세트 추가'.
          */}
          <View
            onLayout={(e) => {
              listY.current = e.nativeEvent.layout.y;
            }}
            style={[s.setList, { backgroundColor: c.card, boxShadow: c.float, marginTop: 12 }]}
          >
            {warmText ? (
              <View style={s.warmRow}>
                <Text style={[s.warmMark, { color: c.muted }]}>W</Text>
                <Text numberOfLines={2} style={[s.small, { color: c.muted, flex: 1 }]}>
                  {warmText}
                </Text>
              </View>
            ) : null}
            {/* 처음 그릴 때(화면을 열 때 · 운동을 옮길 때)는 들어오는 움직임 없이 — 바뀔 때만 움직인다 */}
            <LayoutAnimationConfig key={ex.id} skipEntering>
            {(
              [
                ...mine.map((x, i) => ({ i, kind: 'done' as const, x })),
                ...(nowRow != null ? [{ i: nowRow, kind: 'now' as const, x: null }] : []),
                ...nextRows.map((r) => ({ i: r.i, kind: 'next' as const, x: null, r })),
              ] as { i: number; kind: RowKind; x: ShownSet | null; r?: (typeof nextRows)[number] }[]
            ).map((row) => {
              const { i, kind, x } = row;
              /* 자리마다 같은 뷰 — 지금 세트를 남기면 그 줄이 그대로 '끝냄'으로, 밑 줄이 '지금'으로 바뀐다(운동이 바뀌면 새로) */
              const key = `${ex.id}:${i}`;
              const fixingThis = kind === 'done' && i === editIndex;
              const live = editIndex < 0;
              const lit = kind === 'now' && live;
              /* EX-LOAD01 — 무게 글은 그 세트에 실제로 쓴 것: kg(받는 운동만) · 양손 다른 무게 · 밴드 · 기구 이름. 받지 않는 운동의 옛 kg 은 흐리게 따로 */
              const lt = x ? setLoadText(x, contract, wUnit) : null;
              const kgText = x ? kgCellText(x) : '';
              const nText = x ? numText(x.holdSeconds ?? x.reps) : '';
              /* 보내는 중 표시는 오래 걸리거나 신호가 없을 때만 — 보내자마자 떴다 사라지며 줄이 출렁였다 */
              const waiting = !!x?.pending && pendingShown;
              const doneExtras = !!x && !!lt && (record?.setNo === x.setNo || x.rir != null || !!x.held || waiting || !!lt.detail || lt.excludedKg != null);
              const p = kind === 'now' && live ? prevOf(i) : null;
              const pt = p ? prevShort(i) : null;
              const chip = kind === 'now' && !noInput && !!pt && !!p;
              const removable = kind === 'now' ? live && planned != null && i >= planned && (added.get(ex.id) ?? 0) > 0 : kind === 'next' && !!row.r?.added;
              /* '몇 개 더?' — 그 세트 줄 바로 밑에 묻는다. 아래 단추 · 쉬는 시계 · 숫자판은 그대로라 세트 추가 · 다음 운동을 막지 않는다 */
              const asking = kind === 'done' && live && !!x && !x.held &&
                unanswered.some((u) => u.exerciseId === ex.id && u.setNo === x.setNo);
              const cellLook = (on: boolean) =>
                kind === 'done' && !fixingThis
                  ? { borderWidth: 1, borderColor: doneFill, backgroundColor: doneFill }
                  : kind === 'next'
                    ? { borderWidth: 1, borderStyle: 'dashed' as const, borderColor: c.line, backgroundColor: withAlpha(c.page, 0) }
                    : boxLook(on);
              return (
                <View key={key} onLayout={kind === 'next' ? undefined : (e) => rowBox.current.set(i, { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}>
                  <View style={s.row}>
                    {/* 세트 번호를 잇는 세로 줄 — 번호 위 · 아래 반쪽씩이라 줄 높이가 움직여도 따라간다 */}
                    <View style={s.rail}>
                      <View style={[s.railHalf, { backgroundColor: i === 0 || rowCount < 2 ? 'transparent' : c.line }]} />
                      <SetBadge kind={kind} n={i + 1} lit={lit} label={kind === 'done' ? `${i + 1}세트 끝냄` : undefined} c={c} />
                      <View style={[s.railHalf, { backgroundColor: i === rowCount - 1 && planned == null ? 'transparent' : c.line }]} />
                    </View>
                    {noInput ? (
                      <SetCell key="one" look={cellLook(false)} tall={false}>
                        <Animated.Text
                          numberOfLines={1}
                          style={[s.boxNum, { color: kind === 'next' ? withAlpha(c.muted, 0.6) : c.ink, transitionProperty: 'color', transitionDuration: 200 }]}
                        >
                          {x ? (x.holdSeconds != null ? formatSeconds(x.holdSeconds) : `${x.reps}회`) : kind === 'next' ? row.r?.n : plannedText}
                        </Animated.Text>
                      </SetCell>
                    ) : (
                      fields.map((f) => {
                        const on = padOpen && (kind === 'now' ? live : fixingThis) && activeField === f.key;
                        const v =
                          kind === 'done'
                            ? fixingThis
                              ? f.value
                              : f.key === 'weight'
                                ? kgText === '—'
                                  ? ''
                                  : kgText
                                : nText
                            : kind === 'now'
                              ? f.key === 'weight'
                                ? liveW
                                : liveC
                              : f.key === 'weight'
                                ? (row.r?.kg ?? '')
                                : (row.r?.n ?? '');
                        const shownText = v === '' ? (kind === 'now' ? (f.hint ?? '—') : '—') : v;
                        const faint = kind === 'next' || v === '';
                        return (
                          <SetCell
                            key={f.key}
                            look={cellLook(on)}
                            tall={kind === 'now'}
                            label={f.label}
                            labelColor={on ? c.link : c.muted}
                            onPress={kind === 'done' ? editOf(x!, f.key) : kind === 'now' ? (f.key === 'weight' ? tapWeight : tapCount) : undefined}
                            a11yLabel={
                              kind === 'done'
                                ? `${i + 1}세트 ${f.label} ${v || '없음'}${v && !v.includes('·') ? f.unit : ''} 고치기`
                                : kind === 'now'
                                  ? `${i + 1}세트 ${f.label} ${v || '비어 있음'}${!v && f.hint ? `, 권장 ${f.hint}` : ''}`
                                  : undefined
                            }
                          >
                            <Animated.Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.6}
                              style={[
                                s.boxNum,
                                {
                                  color: kind === 'next' ? withAlpha(c.muted, 0.6) : faint ? withAlpha(c.muted, 0.55) : c.ink,
                                  transitionProperty: 'color',
                                  transitionDuration: 200,
                                },
                              ]}
                            >
                              {shownText}
                              {shownText !== '—' && !shownText.includes('·') ? (
                                <Text style={[s.unit, { color: kind === 'next' ? withAlpha(c.muted, 0.6) : c.muted }]}> {f.unit}</Text>
                              ) : null}
                            </Animated.Text>
                          </SetCell>
                        );
                      })
                    )}
                    <View style={s.endBtn}>
                      {kind === 'done' ? (
                        <Animated.View key="trash" entering={FadeIn.duration(200)}>
                          <Press onPress={() => void trashSet(x!, i + 1)} accessibilityRole="button" accessibilityLabel={`${i + 1}세트 지우기`} style={s.endBtn}>
                            <Icon name="trash2" size={17} color={withAlpha(c.muted, 0.75)} />
                          </Press>
                        </Animated.View>
                      ) : removable ? (
                        /* 표 끝 '세트 추가'로 붙인 줄은 남기기 전이면 뺄 수 있다 */
                        <Animated.View key="drop" entering={FadeIn.duration(200)}>
                          <Press onPress={removeAdded} accessibilityRole="button" accessibilityLabel="더한 세트 빼기" style={s.endBtn}>
                            <Icon name="x" size={17} color={c.muted} />
                          </Press>
                        </Animated.View>
                      ) : null}
                    </View>
                  </View>
                  <Collapse open={chip || doneExtras || asking}>
                    {i < rowCount - 1 || planned != null ? <View pointerEvents="none" style={[s.railLine, { backgroundColor: c.line }]} /> : null}
                    {chip && p && pt ? (
                      /* 지난번 같은 세트 — 누르면 그 값 그대로(Hevy 의 PREVIOUS 처럼) */
                      <View style={s.extras}>
                        <Press onPress={() => fillPrev(p)} accessibilityRole="button" accessibilityLabel={`지난번 ${pt} 그대로 넣기`} hitSlop={6} style={[s.prevChip, { backgroundColor: c.chip }]}>
                          <Icon name="history" size={13} color={c.link} />
                          <Text style={[s.prevText, { color: c.link }]}>
                            지난번 {kgShown && p.weightKg != null ? `${formatWeight(p.weightKg, wUnit)} × ` : ''}
                            {numText(ex.isHold ? p.holdSeconds : p.reps)}
                            {countLabel}
                          </Text>
                        </Press>
                      </View>
                    ) : x && lt && doneExtras ? (
                      <>
                        <View style={s.extras}>
                          {record?.setNo === x.setNo ? <Text style={[s.badge, { backgroundColor: c.action, color: c.onAction }]}>새 최고</Text> : null}
                          {x.rir != null ? <Text style={[s.badge, { backgroundColor: c.chip, color: c.muted }]}>여유 {x.rir >= 4 ? '4+' : x.rir}</Text> : null}
                          {x.held ? (
                            <View accessibilityLabel="확인이 필요한 세트" style={s.badgeIcon}>
                              <SymbolView name="exclamationmark.triangle" size={11} tintColor={c.danger} />
                              <Text style={[s.tinyBold, { color: c.danger }]}>확인</Text>
                            </View>
                          ) : waiting ? (
                            <View accessibilityLabel="아직 서버에 안 간 세트" style={s.badgeIcon}>
                              <SymbolView name="icloud.slash" size={11} tintColor={c.warn} />
                              <Text style={[s.tinyBold, { color: c.warn }]}>대기</Text>
                            </View>
                          ) : null}
                          {lt.detail ? (
                            <Text numberOfLines={2} style={[s.tiny, { color: c.muted, flexShrink: 1 }]}>
                              {lt.detail}
                            </Text>
                          ) : null}
                          {lt.excludedKg != null ? (
                            <Text style={[s.tiny, { color: c.muted, flexShrink: 1 }]}>기록된 무게 {formatWeight(lt.excludedKg, wUnit)} · 이 운동은 무게 없이 기록해 계산에서 뺐어요</Text>
                          ) : null}
                        </View>
                        {/*
                          EX-LOAD01 — 붙든 세트: 서버가 받지 않았거나 저장했다는 확인이 없다. 지우지 않고 까닭을 보이고, [고치기](다시 담으면 다시 보냄) ·
                          [버리기](폰에서만 뺀다, 묻고 나서). 계정을 모르는 세트는 고치면 지금 계정 것이 되므로 버리기만.
                        */}
                        {x.held ? (
                          <View style={[s.held, { backgroundColor: c.danger + '12' }]}>
                            <Text style={[s.small, { color: c.danger }]}>{x.held.message}</Text>
                            <View style={{ flexDirection: 'row', gap: 4 }}>
                              {x.held.code !== 'OWNER_UNKNOWN' ? (
                                <Press onPress={() => startEdit(x)} accessibilityRole="button" accessibilityLabel={`${i + 1}세트 고치기`} style={s.textBtn}>
                                  <Text style={[s.smallBold, { color: c.link }]}>고치기</Text>
                                </Press>
                              ) : null}
                              <Press onPress={() => discardHeld(x)} accessibilityRole="button" accessibilityLabel={`${i + 1}세트 버리기`} style={s.textBtn}>
                                <Text style={[s.smallBold, { color: c.danger }]}>버리기</Text>
                              </Press>
                            </View>
                          </View>
                        ) : null}
                      </>
                    ) : null}
                    {asking && x ? (
                      <View style={s.rirAsk}>
                        <RirQuestion setNo={x.setNo} reserve={ex.programSlot?.reserve ?? null} onAnswer={(n) => answerRirFor(ex.id, x.setNo, n)} c={c} />
                      </View>
                    ) : null}
                  </Collapse>
                </View>
              );
            })}
            </LayoutAnimationConfig>
            {planned != null ? (
              <Press onPress={addSet} accessibilityRole="button" style={s.addRow}>
                {/* 세트 줄과 같은 번호 칸 — 위 반쪽 세로 줄이 마지막 세트에서 + 까지 잇고, + 는 글자와 같은 높이 가운데(예전엔 칸 위에 붙어 17pt 떠 보였다) */}
                <View style={s.rail}>
                  <View style={[s.railHalf, { backgroundColor: rowCount > 0 ? c.line : 'transparent' }]} />
                  <View style={[s.setNo, { borderWidth: 1.5, borderColor: c.link, borderStyle: 'dashed' }]}>
                    <Icon name="plus" size={15} color={c.link} strokeWidth={2.6} />
                  </View>
                  <View style={s.railHalf} />
                </View>
                <Text style={[s.bodyBold, { color: c.link }]}>세트 추가</Text>
              </Press>
            ) : null}
          </View>

          {showHistory ? (
            <View style={[s.formBox, { backgroundColor: c.card, boxShadow: c.float }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[s.bodyBold, { color: c.ink, flex: 1 }]}>내 기록</Text>
                <Press onPress={() => setShowHistory(false)} accessibilityRole="button" accessibilityLabel="내 기록 닫기" style={s.iconBtn}>
                  <Icon name="x" size={16} color={c.muted} />
                </Press>
              </View>
              <HistoryPanel key={ex.id} exerciseId={ex.id} excludeSessionId={sessionId} unit={wUnit} c={c} />
            </View>
          ) : null}

        </ScrollView>

        {/* ─────────── 아래: 누르는 곳 ─────────── 자판이 떠 있는 동안은 감춘다(메모를 쓰는 중) */}
        {!keyboard ? (
          <View style={[s.bottom, { paddingBottom: Math.max(12, inset.bottom), paddingHorizontal: barSide }]}>
            {error ? (
              <Animated.Text entering={FadeIn.duration(180)} style={[s.error, { color: c.danger, backgroundColor: c.danger + '14' }]}>
                {error}
              </Animated.Text>
            ) : null}

            {/* '몇 개 더?'는 세트 줄 밑에서 묻는다 — 예전엔 이 판 전체를 물음으로 갈아 끼워 세트 추가 뒤 기록 · 숫자판 · 쉬는 시계가 숨었다 */}
            <>
                {editIndex >= 0 && editingExcludedKg != null ? (
                  <Text style={[s.small, s.center, { color: c.link }]}>기록된 무게({formatWeight(editingExcludedKg, wUnit)})는 이 운동에서 쓰지 않아 고치면 빠져요</Text>
                ) : null}

                {/* 아래 판의 바뀜(쉬는 시계 · 숫자판 · 되돌리기)은 옅게 들고 난다 — 세트를 남기는 순간 판 전체가 툭 바뀌었다(2026-12-12 김민) */}
                {restOn && lastAt && !padOpen ? (
                  <Animated.View entering={FadeIn.duration(240).delay(60)} exiting={FadeOut.duration(120)}>
                    <RestLine
                      since={lastAt}
                      goal={restGoal}
                      onShift={(d) => setRestMod({ at: lastAt, delta: (restMod?.at === lastAt ? restMod.delta : 0) + d, skip: false })}
                      onSkip={() => setRestMod({ at: lastAt, delta: restMod?.at === lastAt ? restMod.delta : 0, skip: true })}
                      c={c}
                    />
                  </Animated.View>
                ) : null}

                {/*
                  버티기 운동 — 타이머로 재면 칸에 그 초가 들어간다(분으로 받는 유산소는 빼고). 칸이 없는 모빌리티 · 워밍업 버티기도 처방 초로 잰다
                  (최종 검토 B14: 워밍업 화면엔 타이머가 있는데 여기엔 없었다) — 그때는 세기만 하고 세트는 사람이 누른다.
                */}
                {/* 숫자판 · 고치기 동안엔 숨기기만 한다 — 떼면 돌던 시계와 끝 알림이 사라져 버틴 시간을 잃었다 */}
                {ex.isHold && !ex.inMinutes ? (
                  <Animated.View key={`${ex.id}:${mine.length}`} entering={FadeIn.duration(220)} style={pad || editIndex >= 0 ? s.hidden : undefined}>
                    <HoldTimer
                      goal={noInput ? plannedAmount(ex) || 30 : Number(countHint) || Number(count) || 30}
                      onDone={noInput ? () => undefined : holdDone}
                      onRunning={setHolding}
                      beforeStart={(begin) => afterGuide(begin)}
                      onBegin={() => { if (lastAt) setRestMod({ at: lastAt, delta: 0, skip: true }); }}
                      c={c}
                    />
                  </Animated.View>
                ) : null}

                {padOpen ? (
                  <Animated.View entering={FadeInDown.duration(220).withInitialValues({ opacity: 0, transform: [{ translateY: 16 }] })} exiting={FadeOutDown.duration(140)} style={[s.padBox, { backgroundColor: c.chip }]}>
                    {/* 판 머리 — 어느 세트 · 어느 칸인지, 양옆 −/+ 는 한 칸 크기만큼(칸 밑에 따로 있던 동그라미를 판 안으로) */}
                    <View style={s.padHead}>
                      <Pressable
                        onPress={() => bump(activeField, -1)}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`${padWhat} ${activeField === 'weight' ? weightStep : countStep} 줄이기`}
                        style={({ pressed }) => [s.bumpBtn, { backgroundColor: c.card, opacity: pressed ? 0.6 : 1 }]}
                      >
                        <Text style={[s.bumpText, { color: c.ink }]}>−{activeField === 'weight' ? weightStep : countStep}</Text>
                      </Pressable>
                      <View style={s.padMid}>
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.padLabel, { color: c.muted }]}>
                          <Text style={{ color: c.ink, fontWeight: '800' }}>{padRow}세트</Text> · {padWhat}
                          {editIndex >= 0 ? ' 고치기' : ''}
                        </Text>
                        {/* 판이 쉬는 시계 자리를 덮는 동안에도 쉰 시간은 보이게 */}
                        {restOn && lastAt ? <RestReadout since={lastAt} goal={restGoal} c={c} /> : null}
                      </View>
                      <Pressable
                        onPress={() => bump(activeField, 1)}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`${padWhat} ${activeField === 'weight' ? weightStep : countStep} 늘리기`}
                        style={({ pressed }) => [s.bumpBtn, { backgroundColor: c.card, opacity: pressed ? 0.6 : 1 }]}
                      >
                        <Text style={[s.bumpText, { color: c.ink }]}>+{activeField === 'weight' ? weightStep : countStep}</Text>
                      </Pressable>
                    </View>
                    <NumberPad
                      onChange={(update) => {
                        /* 칸을 누른 뒤 첫 키는 채워 둔 값을 갈아 쓴다(10 에 8 을 누르면 108 이 되던 것 — 2026-12-08 점검). 그 뒤 키는 이어 붙인다 */
                        const fresh = padFresh.current;
                        padFresh.current = false;
                        setError(null);
                        if (!editing) typed.current.add(ex.id);
                        (activeField === 'weight' ? setWeight : setCount)((prev) => update(fresh ? '' : prev));
                      }}
                      allowDecimal={activeField === 'weight'}
                      keyHeight={short ? 44 : 48}
                      c={c}
                    />
                    {/* 다 넣었으면 — 무게면 다음 칸으로, 횟수까지 넣었으면 판을 접는다. 남긴 세트를 고칠 때는 아래 큰 단추가 저장한다 */}
                    {editIndex < 0 ? (
                      <Press
                        onPress={() => {
                          padFresh.current = true;
                          if (activeField === 'weight') setField('count');
                          else setPad(false);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={activeField === 'weight' ? '횟수 칸으로' : '숫자판 닫기'}
                        style={[s.padOk, { height: short ? 44 : 48, backgroundColor: c.action + '26' }]}
                      >
                        <Text style={[s.bodyBold, { color: c.link }]}>
                          {/* 기록하는 단추로 읽히지 않게 — 무게면 다음 칸, 횟수면 판을 닫는다 */}
                          {activeField === 'weight' ? '다음' : '닫기'}
                        </Text>
                      </Press>
                    ) : null}
                  </Animated.View>
                ) : null}

                {/* 방금 지운 세트 — 묻는 창 대신 5초 되돌리기 */}
                {undo && undo.set.exerciseId === ex.id && !padOpen ? (
                  <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(140)} accessibilityLiveRegion="polite" style={[s.undoBar, { backgroundColor: c.card }]}>
                    <Icon name="trash2" size={16} color={c.muted} />
                    <Text numberOfLines={1} style={[s.bodyBold, { color: c.ink, flex: 1 }]}>
                      {undo.n}세트를 지웠어요
                    </Text>
                    <Press onPress={undoDelete} accessibilityRole="button" hitSlop={6} style={s.textBtn}>
                      <Text style={[s.bodyBold, { color: c.link }]}>되돌리기</Text>
                    </Press>
                  </Animated.View>
                ) : null}

                {/* 서버를 기다리지 않는다 — 폰에 담는 순간 끝난다. 고치는 중이면 옆에 그만두기(지우기는 표의 휴지통), 끝에 코치 버튼 칸 */}
                <View style={s.bigRow}>
                  <SkyButton
                    animateLabel
                    style={{ flex: 1, minHeight: pad && short ? 52 : 58 }}
                    busy={ending && phase !== 'unknown'}
                    icon={phase === 'unknown' ? undefined : editIndex >= 0 ? 'pencil' : targetMet ? undefined : 'check'}
                    label={
                      /* 결과를 못 받은 채 창을 닫았으면 이 단추로 다시 확인한다 — 돌개 '마치는 중'에 묶여 아무것도 못 했다 */
                      phase === 'unknown'
                        ? '마친 결과 확인'
                        : phase === 'checking'
                          ? '결과 확인 중'
                          : ending
                            ? '마치는 중'
                            : editIndex >= 0
                              ? `${editIndex + 1}세트 고치기`
                              : allDone
                                ? '운동 마치기'
                                : targetMet
                                  ? `다음 운동 · ${list[at + 1]?.title ?? ''}`
                                  : `${mine.length + 1}세트 완료`
                    }
                    onPress={() => {
                      if (phase === 'unknown') {
                        showFinishSheet(finishError);
                        return void checkFinish();
                      }
                      /* 세트를 남기자마자 같은 자리가 [다음 운동] · [운동 마치기]로 바뀐다 — 1초 안의 한 번 더 누름은 버린다(마지막 세트 뒤 연타가 운동을 마쳤다) */
                      if (targetMet && nowMs() - savedAt.current < 1000) {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        return;
                      }
                      tapOnce(targetMet && !allDone ? nextExercise : allDone ? openFinish : save);
                    }}
                  />
                  {editIndex >= 0 && (
                    <Press
                      onPress={() => {
                        endEdit();
                        setPad(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="고치기 그만두기"
                      style={[s.roundBtn, { backgroundColor: c.chip }]}
                    >
                      <Icon name="x" size={20} color={c.muted} />
                    </Press>
                  )}
                  {/* 고치는 동안에도 코치 칸을 둔다 — 칸이 빠지면 버튼이 제자리로 돌아가 ✕ 를 덮었다(2026-12-08 점검) */}
                  <DockRowSlot left={barSide} right={barSide} minRow={220} />
                </View>
            </>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <ListSheet
        key={`list-${sheet.n}`}
        open={sheet.which === 'list'}
        exercises={list}
        sets={sets}
        at={at}
        busy={busy}
        error={listError}
        onJump={(i) => {
          closeSheet();
          advanceTo(i);
        }}
        onAdd={() => {
          setListError(null);
          setSwapWant('add');
          openSheet('swap');
        }}
        onApply={(ids) => void applyOrder(ids)}
        onClose={() => {
          closeSheet();
          setListError(null);
        }}
        c={c}
      />
      <SwapSheet
        key={`swap-${sheet.n}`}
        open={sheet.which === 'swap'}
        sessionId={sessionId}
        current={ex}
        /* 세트를 남긴 운동의 '바꾸기'도 replace 로 보낸다 — 서버가 더하기로 두고 원래 운동을 화면이 센 세트(가는 중 포함)까지로 끝낸다 */
        mode={swapWant}
        fromLogged={swapWant === 'replace' ? mine.length : undefined}
        inPlanIds={list.map((e) => e.id)}
        onDone={(added, mode) => swapDone.current(added, mode, ex.id, swapWant === 'replace' ? mine.length : 0)}
        onClose={closeSheet}
        c={c}
      />
      <FinishSheet
        key={`finish-${sheet.n}`}
        open={sheet.which === 'finish'}
        sets={sets}
        exercises={list}
        minutes={finishMinutes}
        remainingSets={remainingSets}
        progress={progress}
        pending={finishPending}
        answerDelayed={pendingShown && finishPending.length < pending.length}
        autoFinish={finishAfterSend}
        offline={offline}
        persistFailed={persistFailed}
        program={programFinish}
        unanswered={unanswered}
        phase={phase}
        error={finishError}
        unit={wUnit}
        onRir={(id, no, n) => answerRirFor(id, no, n)}
        onRetrySend={() => void outbox.retryPersist().then(() => flush())}
        onExclude={excludeAndFinish}
        onDiscard={() => void discardEmpty()}
        onFinish={finishNow}
        onCheck={() => void checkFinish()}
        onClose={() => {
          if (phase === 'busy' || phase === 'checking') return;
          autoFinish.current = false;
          setFinishAfterSend(false);
          closeSheet();
          if (phase === 'idle') setFinishError(null);
        }}
        c={c}
      />
      {/* 지금 운동 메뉴 */}
      <Sheet fit open={menu} onClose={() => setMenu(false)} title={ex.title} c={c}>
        <View style={{ gap: 4 }}>
          {/* 못 하는 운동 넘기기 — 위 진행 막대 · 목록 안에 숨어 있어 몰랐다(최종 검토 B10). 남긴 세트는 그대로, 마지막 운동이면 마치기로 */}
          {!targetMet ? (
            <MenuRow
              icon="arrow-right"
              label={at < list.length - 1 ? '이 운동 건너뛰기' : '이 운동 건너뛰고 마치기'}
              onPress={() => {
                setMenu(false);
                askUnsaved(() => (at < list.length - 1 ? advanceTo(at + 1) : openFinishNow()), '건너뛰기');
              }}
              c={c}
            />
          ) : null}
          <MenuRow
            icon="star"
            label={starred(ex.id) ? '즐겨찾기에서 빼기' : '즐겨찾기에 담기'}
            onPress={() => {
              setMenu(false);
              toggleStar();
            }}
            c={c}
          />
          {/* 바꾸기 — 세트를 남긴 운동이면 남은 세트를 새 운동이 맡는다. 추가 — 하던 운동은 그대로 두고 바로 뒤에 */}
          {planned == null || mine.length < planned ? (
            <MenuRow
              icon="arrow-left-right"
              label={mine.length > 0 ? '남은 세트 다른 운동으로' : '운동 바꾸기'}
              onPress={() => {
                setMenu(false);
                setSwapWant('replace');
                openSheet('swap');
              }}
              c={c}
            />
          ) : null}
          <MenuRow
            icon="plus"
            label="운동 추가"
            onPress={() => {
              setMenu(false);
              setSwapWant('add');
              openSheet('swap');
            }}
            c={c}
          />
          <MenuRow
            icon="sticky-note"
            label={notes[ex.id] ? '메모 고치기' : '메모'}
            onPress={() => {
              setMenu(false);
              setNoteAsk((n) => n + 1);
            }}
            c={c}
          />
          <MenuRow
            icon="history"
            label="내 기록"
            onPress={() => {
              setMenu(false);
              setShowHistory(true);
            }}
            c={c}
          />
          {/* 운동 설명 · 자세 — 운동 상세가 위에 쌓여 이 판(입력 중인 세트 · 쉬는 시계 · 지금 운동)은 그대로. 오늘 배정된 구성을 같이 넘긴다 */}
          <MenuRow
            icon="info"
            label="운동 설명"
            onPress={() => {
              setMenu(false);
              openInfo();
            }}
            c={c}
          />
          <MenuRow
            icon="circle-check"
            label="운동 마치기"
            onPress={() => {
              setMenu(false);
              openFinish();
            }}
            c={c}
          />
        </View>
      </Sheet>
      {startGuide.element}
      {coachSync !== 'idle' ? (
        <View style={[StyleSheet.absoluteFill, s.centerBox, { backgroundColor: c.page, zIndex: 1000 }]} accessibilityViewIsModal>
          <Text style={[s.bodyBold, { color: c.ink }]}>{coachSync === 'retry' ? '남은 운동을 불러오지 못했어요.' : '남은 운동을 확인하고 있어요.'}</Text>
          {coachSync === 'retry' ? <>
            <ActionButton label="다시 불러오기" onPress={() => { setCoachSync('loading'); setCoachVersion(v => v + 1); }} />
            <Press onPress={() => leave(TRAINING_HOME_HREF)} accessibilityRole="button"><Text style={[s.body, { color: c.ink }]}>트레이닝으로</Text></Press>
          </> : null}
        </View>
      ) : null}
    </View>
  );
}

function MenuRow({ icon, label, onPress, c }: { icon: IconName; label: string; onPress: () => void; c: Palette }) {
  return (
    <Press onPress={onPress} accessibilityRole="button" style={[s.menuRow, { backgroundColor: c.card }]}>
      <Icon name={icon} size={18} color={c.ink} />
      <Text style={[s.bodyBold, { color: c.ink, flex: 1 }]}>{label}</Text>
    </Press>
  );
}

const s = StyleSheet.create({
  /* EX-LOAD01-R1 — '목표' · '한 것' 한 줄 */
  fill: { flex: 1 },
  menuRow: { minHeight: 52, borderRadius: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  centerBox: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingBottom: 4 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  segments: { flexDirection: 'row', gap: 3, marginTop: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  banner: { paddingHorizontal: 16, paddingVertical: 8 },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { fontSize: 23, fontWeight: '800', letterSpacing: -0.5 },
  titleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  /* 이름 첫 줄 가운데에 맞춘다(23pt 글자의 줄 높이 약 28) */
  infoBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  sub: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  video: { marginBottom: 8 },
  warmRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 6 },
  warmMark: { width: 28, textAlign: 'center', fontSize: 11, fontWeight: '800' },
  moreRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderTopWidth: StyleSheet.hairlineWidth },
  ringLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  ringTarget: { fontSize: 12, fontWeight: '700' },
  restLine: { gap: 6, paddingHorizontal: 4, paddingBottom: 8 },
  restBtn: { minHeight: 32, paddingHorizontal: 8, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  restBtnText: { fontSize: 13, fontWeight: '700' },
  holdBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, borderRadius: 12, marginTop: 8 },
  holdStop: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  hidden: { display: 'none' },
  holdRun: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 16, paddingHorizontal: 16, marginTop: 8 },
  /* 큰 글씨면 단추가 다음 줄로 내려간다(한 줄에 밀어 넣으면 겹쳤다) */
  restLineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', rowGap: 4 },
  restLineTime: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  restLineTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  restLineFill: { height: '100%', borderRadius: 3, backgroundColor: SKY.mid },
  roundBtn: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  optional: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  tag: { fontSize: 13, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  textBtn: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  formBox: { ...SURFACE.inset, marginTop: 8 },
  setList: { borderRadius: 20, overflow: 'hidden', paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, paddingLeft: 14, paddingRight: 4, paddingVertical: 6 },
  /* 세트 번호 자리 — 위아래로 세로 줄을 이어 번호를 하나의 흐름으로(Fitbod). 줄의 위아래 여백까지 닿게 늘인다 */
  rail: { width: 30, alignSelf: 'stretch', alignItems: 'center', marginRight: 4, marginVertical: -6 },
  railHalf: { flex: 1, width: 2, borderRadius: 1 },
  /* 줄 밑 덧붙임 칸에서 세로 줄을 잇는다 */
  railLine: { position: 'absolute', left: 28, top: 0, bottom: 0, width: 2, borderRadius: 1 },
  noText: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  badgeCheck: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  cell: { flex: 1, minWidth: 0 },
  box: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  collapseInner: { position: 'absolute', left: 0, right: 0, top: 0 },
  boxLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0 },
  boxNum: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, fontWeight: '600', letterSpacing: 0 },
  endBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  extras: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingLeft: 56, paddingRight: 48, marginTop: -2, paddingBottom: 6 },
  rirAsk: { paddingLeft: 12, paddingRight: 16, paddingTop: 2, paddingBottom: 10 },
  prevChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 10, borderRadius: 15 },
  prevText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingLeft: 14, paddingRight: 16, paddingVertical: 6 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  badgeIcon: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  padHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  padMid: { flex: 1, minWidth: 0, alignItems: 'center' },
  padLabel: { alignSelf: 'stretch', textAlign: 'center', fontSize: 14, fontWeight: '600' },
  restMini: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bumpBtn: { minWidth: 72, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  bumpText: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  undoBar: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 16, paddingLeft: 16, paddingRight: 4 },
  setNo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  /* 세트 줄의 첫 줄(무게 × 횟수) — 밑에 밴드 · 기구 이름 줄이 붙을 수 있어 세로 칸 안에 둔다 */
  setLine: { fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  held: { marginLeft: 56, marginRight: 12, marginBottom: 8, padding: 10, borderRadius: 12, gap: 2 },
  badge: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  bottom: { paddingHorizontal: 12, paddingTop: 8, gap: 10 },
  error: { fontSize: 13, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
  padBox: { borderRadius: 16, padding: 6, gap: 6 },
  padOk: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fillBtn: { alignSelf: 'center', minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  bigRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 13, lineHeight: 18 },
  smallBold: { fontSize: 13, fontWeight: '600' },
  tiny: { fontSize: 11 },
  tinyBold: { fontSize: 11, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  bodyBold: { fontSize: 15, fontWeight: '600' },
  center: { textAlign: 'center' },
});
