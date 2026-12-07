import { ActionButton } from '~/shell/action-button';
import { LoadingExit } from '~/shell/loading-exit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { retryFav } from '~/library/sync';
import { setFavorite, useFavs } from '~/training/favorites';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert,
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
  setsNeeded,
  warmupLine,
} from '@/lib/program/program';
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
import { SURFACE, usePalette, type Palette } from '~/lib/ui';
import { leaveTo } from '~/shell/web-nav';
import { bindLinkSession, consumeOrgReturn } from '~/org/space-store';
import { REST_DAY } from '~/training/rest-day';
import { prefetchWorkoutDone } from '~/workout/done-prefetch';
import { TRAINING_HOME_HREF } from '@/lib/training-part';
import { drainOutbox, onSent, outbox, outboxOwner, withPending, type ShownSet } from '~/workout/outbox';
import { NoteBox, NumberPad, RirQuestion, clockText } from '~/workout/parts';
import { useLiveActivity } from '~/shell/live-activity';
import { ExerciseMedia } from '~/armcare/parts';
import { HistoryPanel } from '~/training/history';
import { ListSheet, Sheet, SwapSheet } from '~/workout/sheets';
import { TargetSheet } from '~/workout/target-sheet';
import { LOAD_PROTOCOL } from '@/lib/workout/load/protocol';
import { normalizeSetLoad } from '@/lib/workout/load/recorded';
import { RESOLVER_VERSION } from '@/lib/workout/load/contract';
import { loadTargetText, pickLoadDraftSource } from '@/lib/workout/load/target';
import {
  EMPTY_LOAD_DRAFT,
  LoadExtras,
  LoadNotice,
  buildSetLoad,
  contractOf,
  draftBandSummary,
  kgLabel,
  kgRequired,
  loadDraftOfSet,
  loadDraftOfTarget,
  loadPlan,
  rememberBands,
  rememberRole,
  setLoadText,
  showsKg,
  type LoadDraft,
} from '~/workout/load-input';
import { FinishSheet, type FinishPhase, type FinishProgram } from '~/workout/finish-sheet';
import type { FinishReceipt } from '@/lib/workout/finish';
import { useWeightUnit } from '~/lib/weight-unit';
import { READABLE, useBarSide } from '~/lib/layout';
import { Press } from '~/shell/press';
import { Icon, type IconName } from '~/shell/icon';
import { SkyButton } from '~/training/today-start';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from 'react-native-svg';
import { DockRowSlot } from '~/coach/dock-room';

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
            return Alert.alert(REST_DAY.title, REST_DAY.body);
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
 * 쉬는 시계 — 권장 시간까지 링이 차오르고 끝에 빛나는 점이 따라간다(2026-12-07 김민 시안 A). 0:00 부터 올라가고, 권장 시간을 넘기면
 * 링은 가득 찬 채 숫자만 하늘색. 권장 시간이 없으면 1분에 한 바퀴. 1초마다 다시 그리는 것은 이 시계뿐 — 위 useResting 의 짝.
 */
const RING = 176;
/* 끝 점의 빛(반지름 16)이 그림 칸 안에 들게 — 12 면 위쪽이 4pt 잘렸다(2026-12-08 최종 점검) */
const RING_R = RING / 2 - 18;
const RING_TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = ((i * 6 - 90) * Math.PI) / 180;
  const major = i % 5 === 0;
  const r1 = RING_R - (major ? 24 : 20);
  const r2 = RING_R - 15;
  return { major, x1: RING / 2 + r1 * Math.cos(a), y1: RING / 2 + r1 * Math.sin(a), x2: RING / 2 + r2 * Math.cos(a), y2: RING / 2 + r2 * Math.sin(a) };
});
function RestRing({ since, target, c }: { since: string; target: number | null; c: Palette }) {
  const seconds = useRestClock(since);
  if (seconds == null) return null;
  const over = target != null && seconds >= target;
  const p = target != null && target > 0 ? Math.min(1, seconds / target) : (seconds % 60) / 60;
  const C = 2 * Math.PI * RING_R;
  const a = ((p * 360 - 90) * Math.PI) / 180;
  const kx = RING / 2 + RING_R * Math.cos(a);
  const ky = RING / 2 + RING_R * Math.sin(a);
  const arc = { cx: RING / 2, cy: RING / 2, r: RING_R, fill: 'none', strokeLinecap: 'round' as const, strokeDasharray: `${C * p} ${C}`, rotation: -90, origin: `${RING / 2}, ${RING / 2}` };
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`쉬는 시간 ${Math.floor(seconds / 60)}분 ${seconds % 60}초${target != null ? `, 권장 ${clockText(target)}` : ''}`}
      style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="restRing" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#b9e3ff" />
            <Stop offset="1" stopColor="#3f8cd8" />
          </LinearGradient>
        </Defs>
        <Circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke={c.chip} strokeWidth={14} />
        {RING_TICKS.map((t, i) => (
          <Line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? c.muted : c.line} strokeOpacity={t.major ? 0.55 : 1} strokeWidth={t.major ? 2.2 : 1.3} strokeLinecap="round" />
        ))}
        {p > 0 ? <Circle {...arc} stroke="url(#restRing)" strokeWidth={24} strokeOpacity={0.18} /> : null}
        {p > 0 ? <Circle {...arc} stroke="url(#restRing)" strokeWidth={14} /> : null}
        <Circle cx={kx} cy={ky} r={16} fill="#7dd3fc" fillOpacity={0.25} />
        <Circle cx={kx} cy={ky} r={9} fill="#ffffff" />
      </Svg>
      <Text style={[s.ringLabel, { color: c.muted }]}>쉬는 중</Text>
      <Text style={[s.ringTime, { color: over ? c.link : c.ink }]}>{clockText(seconds)}</Text>
      {target != null ? <Text style={[s.ringTarget, { color: c.muted }]}>/ {clockText(target)}</Text> : null}
    </View>
  );
}

const tick = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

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
  dailyNote = null,
  painToday = false,
  loadCapability,
  c,
}: RunPayload & { c: Palette }) {
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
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
  /* 마치기 창의 강도 · 메모 초안 — 창을 닫고 운동으로 돌아가도 남는다(이 판 · 이 계정에 묶어 폰에도) */
  const [finishDraft, setFinishDraft] = useState<{ intensity: number | null; memo: string }>({ intensity: null, memo: '' });
  /* 지금 운동 메뉴(즐겨찾기 · 바꾸기/더하기 · 마치기) */
  const [menu, setMenu] = useState(false);
  /* 교체 창을 무엇으로 열었나 — 바꾸기(replace) · 더하기(add) */
  const [swapWant, setSwapWant] = useState<SwapMode>('replace');
  const [finishMinutes, setFinishMinutes] = useState(0);
  /* 처방 세트를 다 채운 운동에서 '세트 더 하기'를 누른 운동 — 그때만 큰 단추가 다시 세트 완료 */
  const [extra, setExtra] = useState<ReadonlySet<string>>(new Set());
  /* 폰 저장소에 못 쓴 상태(~/workout/outbox) — 메모리에만 있는 세트를 '폰에 저장해 두었다'고 말하지 않게 */
  const persistFailed = useSyncExternalStore(outbox.subscribe, outbox.persistFailed);
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* 숫자판은 누를 때만 올린다 — 늘 펴 두면 방금 남긴 세트 · 쉰 시간이 밀려난다 */
  const [pad, setPad] = useState(false);
  const [askRir, setAskRir] = useState<{ exerciseId: string; setNo: number } | null>(null);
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
  const [loadDraft, setLoadDraft] = useState<LoadDraft>(() => loadDraftOfTarget(exercises[0]?.targetLoad, wUnit) ?? EMPTY_LOAD_DRAFT);
  /*
   * EX-LOAD01-R1 — 사람이 다음 세트 장비 칸을 건드린 운동(운동 번호). 건드리지 않은 칸만 내 장비 목표로 채운다 — 고치던 칸 > 목표 > 기기 기억
   * (lib/workout/load/target.ts pickLoadDraftSource). 기억으로 채운 것(onRecall)은 건드린 것으로 세지 않는다.
   */
  const [loadTouched, setLoadTouched] = useState<ReadonlySet<string>>(() => new Set());
  const recallLoad = useCallback((update: (prev: LoadDraft) => LoadDraft) => setLoadDraft(update), []);
  /* 장비 칸(스크롤 안)의 자리 — 아래 막대의 밴드 요약을 누르면 그리로 올린다 */
  const loadCardY = useRef(0);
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
  const [videoFor, setVideoFor] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<{ id: string; n: number } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  /* 칸을 미리 채운 운동(번호 · 남긴 세트 수) — 같은 운동을 다시 그릴 때 또 채우지 않게 */
  const [prefilled, setPrefilled] = useState<string | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /* 숫자판의 다음 키가 칸을 갈아 쓰는가(칸을 누른 직후 · 칸을 옮긴 직후) */
  const padFresh = useRef(true);
  /* 사람이 칸을 바꾸고 아직 남기지 않은 운동 — 나가기 · 마치기 전에 묻는다(적은 값이 말없이 사라지던 것 — 2026-12-08 점검) */
  const [typedFor, setTypedFor] = useState<string | null>(null);

  /* 다시 켜진 화면이면 보던 운동으로 — 처음 한 번만(그 뒤로는 목록이 바뀌어 번호가 어긋날 수 있다) */
  useEffect(() => {
    AsyncStorage.getItem(atKey(sessionId)).then(
      (id) => {
        const i = id ? exercises.findIndex((e) => e.id === id) : -1;
        if (i <= 0) return;
        setAt(i);
        /* 첫 운동으로 미리 채운 칸을 비우고 그 운동으로 다시 채운다(첫 운동의 무게 · 횟수가 남아 저장되던 것 — 2026-12-08 점검) */
        setWeight('');
        setCount('');
        setPrefilled(null);
        setField(kgRequired(exercises[i], null) ? 'weight' : 'count');
        /* 보던 운동으로 돌아왔다 — 그 운동의 장비 목표로(아직 아무도 손대지 않았다) */
        setLoadDraft(loadDraftOfTarget(exercises[i].targetLoad, wUnit) ?? EMPTY_LOAD_DRAFT);
      },
      () => undefined
    );
  }, [sessionId, exercises, wUnit]);

  const ex = list[at];
  useEffect(() => {
    void AsyncStorage.setItem(atKey(sessionId), ex.id).catch(() => undefined);
  }, [sessionId, ex.id]);
  /* 사람이 고친 것 — 고치는 세트가 아닐 때만 '건드림'으로 센다(고치기는 끝나면 들고 있던 칸으로 돌아간다) */
  const editingNow = editing != null;
  const exId = ex.id;
  const changeLoad = useCallback(
    (update: (prev: LoadDraft) => LoadDraft) => {
      setLoadDraft(update);
      if (!editingNow) setLoadTouched((prev) => (prev.has(exId) ? prev : new Set(prev).add(exId)));
    },
    [editingNow, exId]
  );
  /* EX-LOAD01 — 이 운동의 얼린 기록 계약(없으면 옛 서버) · 서버가 밴드 · 섞인 무게를 저장할 수 있는가(스키마 적용 뒤에만) */
  const contract = contractOf(ex);
  const structured = !!loadCapability?.structured;

  /* 마치기 초안 — 이 판 · 이 계정 것만 되살린다(다른 계정 · 다른 판의 초안이 섞이지 않게) */
  const draftKey = `bullpen-workout-finish:${outboxOwner() ?? 'anon'}:${sessionId}`;
  useEffect(() => {
    AsyncStorage.getItem(draftKey).then(
      (raw) => {
        if (!raw) return;
        const d = JSON.parse(raw) as { intensity?: unknown; memo?: unknown };
        setFinishDraft({
          intensity: typeof d.intensity === 'number' && Number.isInteger(d.intensity) && d.intensity >= 1 && d.intensity <= 10 ? d.intensity : null,
          memo: typeof d.memo === 'string' ? d.memo.slice(0, 1000) : '',
        });
      },
      () => undefined
    );
  }, [draftKey]);
  const updateFinishDraft = (next: { intensity: number | null; memo: string }) => {
    setFinishDraft(next);
    void (next.intensity == null && next.memo === ''
      ? AsyncStorage.removeItem(draftKey)
      : AsyncStorage.setItem(draftKey, JSON.stringify(next))
    ).catch(() => undefined);
  };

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
      Alert.alert('지난 운동은 기록으로 닫아요', '남긴 세트는 저장돼 있어요. 오늘 운동은 트레이닝에서 새로 시작해 주세요.', [
        { text: '확인', onPress: () => leave(TRAINING_HOME_HREF) },
      ]);
    });
    return () => sub.remove();
  }, [openedAt, lastAt, dateKey]);

  /* 권장 쉬는 시간 — 마지막 세트를 한 운동의 처방 휴식. 참고 글로만(2026-10-12 사용자: 링 · 소리 · 알림 없음) */
  const restTarget = lastSet ? (list.find((e) => e.id === lastSet.exerciseId)?.restSeconds ?? null) : null;

  /*
   * 다이나믹 아일랜드 · 잠금 화면(2026-10-20 김민) — 세트를 남기면 쉬는 시계(이 화면 시계와 같이 마지막 세트부터 올라감),
   * 그 밖엔 '운동 중' 전체 시간(마치기 창의 운동 시간과 같은 기준: 이 판을 연 때 − 앞서 한 시간). 화면을 나가면 거둔다.
   */
  const startedMs = Date.parse(openedAt) - priorSeconds * 1000;
  const setLine = ex.plannedSets ? `세트 ${Math.min(mine.length, ex.plannedSets)}/${ex.plannedSets}` : `${mine.length}세트`;
  useLiveActivity(
    resting && lastAt
      ? {
          kind: 'rest',
          symbol: 'timer',
          label: '휴식',
          title: ex.title,
          detail: restTarget != null ? `권장 ${clockText(restTarget)}` : setLine,
          since: Date.parse(lastAt),
        }
      : { kind: 'work', symbol: 'figure.strengthtraining.traditional', label: '운동 중', title: ex.title, detail: setLine, since: startedMs }
  );

  const setCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const x of sets) counts.set(x.exerciseId, (counts.get(x.exerciseId) ?? 0) + 1);
    return counts;
  }, [sets]);
  /* 프로그램 날의 마치기 안내 — 처방 세트 절반 · 아직 안 답한 '몇 개 더?'(lib/program/advance.ts 와 같은 셈 — 최종 판정은 서버) */
  const programFinish = useMemo<FinishProgram>(() => {
    if (programDay == null) return null;
    /* 선택 운동(메디신볼 던지기)은 세지 않는다 */
    const slotted = list.filter((e) => e.programSlot && !isOptionalProgramExercise(e));
    const planned = slotted.reduce((n, e) => n + (e.plannedSets ?? 0), 0);
    const logged = sets.filter((x) => slotted.some((e) => e.id === x.exerciseId)).length;
    const unanswered = slotted
      .filter((e) => asksReserve(e) && sets.some((x) => x.exerciseId === e.id && x.setNo === e.plannedSets && x.rir == null))
      .map((e) => ({ exerciseId: e.id, title: e.title, setNo: e.plannedSets as number }));
    const needed = setsNeeded(planned);
    return { planned, logged, needed, reached: planned > 0 && logged >= needed, day: programDay, unanswered };
  }, [programDay, list, sets]);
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
    /* EX-LOAD01-R1 — 사람이 건드린 칸이면 그대로, 아니면 내 장비 목표, 그것도 없으면 남겨 둔 칸(기기 기억으로 채운 것일 수 있다) */
    const seed = loadDraftOfTarget(target.targetLoad, wUnit);
    const src = pickLoadDraftSource({ touched: !!back && loadTouched.has(target.id), target: !!seed, memory: false, previous: !!back });
    setLoadDraft(src === 'draft' ? back!.load : src === 'target' ? seed! : (back?.load ?? EMPTY_LOAD_DRAFT));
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
    const byId = new Map(list.map((e) => [e.id, e]));
    const next = res.ids.flatMap((id) => {
      const found = byId.get(id);
      return found ? [found] : [];
    });
    if (next.length === 0) return;
    const found = next.findIndex((e) => e.id === ex.id);
    setList(next);
    if (found >= 0) setAt(found);
    else goTo(Math.min(at, next.length - 1), next);
  };

  /** 목표를 바꿨다 · 되돌렸다 — 서버가 돌려준 운동 하나로 그 자리만 갈아 끼운다(남긴 세트 · 순서 · 보던 운동은 그대로) */
  const applyTarget = (next: RunExercise) => {
    closeSheet();
    setList((prev) => prev.map((e) => (e.id === next.id ? next : e)));
    /*
     * EX-LOAD01-R1 — 새로 정한 장비 목표는 아직 손대지 않은 다음 세트 칸만 채운다(고치던 칸 · 고치는 세트 · 남긴 세트는 그대로).
     * 목표를 지웠으면 칸은 그대로 둔다.
     */
    const seed = next.id === ex.id && !editing ? loadDraftOfTarget(next.targetLoad, wUnit) : null;
    if (seed && pickLoadDraftSource({ touched: loadTouched.has(next.id), target: true, memory: true, previous: true }) === 'target') setLoadDraft(seed);
    /* 무게 · 횟수 칸도 새 목표로 다시 채운다(목표를 60→70 으로 바꿔도 칸에 60 이 남던 것 — 2026-12-08 점검) */
    if (next.id === ex.id && !editing) {
      if (kgShown && next.targetKg != null) setWeight(String(displayKg(next.targetKg, wUnit, next.equipment, true)));
      const planned = plannedAmountOrNull(next);
      const n = planned != null && next.isHold && next.inMinutes ? Math.round(planned / 60) : planned;
      if (n != null && n > 0) setCount(String(n));
    }
  };

  /** 교체 창에서 운동을 넣었다 — 서버와 같은 규칙으로 목록을 고치고(placeExercise), 바꿨으면 그 자리 · 더했으면 더한 운동으로 */
  const applySwap = (added: RunExercise, mode: SwapMode) => {
    closeSheet();
    /* 세트를 남긴 운동을 바꿨다 — 서버처럼 원래 운동은 남긴 세트까지로 끝내고 새 운동을 뒤에(남은 세트를 맡는다) */
    const base = swapWant === 'replace' && mine.length > 0 ? list.map((e) => (e.id === ex.id ? { ...e, plannedSets: mine.length } : e)) : list;
    const next = placeExercise(base, ex.id, added, mode);
    if (!next) return;
    setList(next);
    const note = added.note;
    if (note) setNotes((prev) => ({ ...prev, [added.id]: note }));
    if (added.favorite) setFavorites((prev) => new Set(prev).add(added.id));
    goTo(mode === 'replace' ? at : at + 1, next);
  };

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

  /** 완료한 세트 줄을 눌렀다 — 그 세트를 고친다. 한 번 더 누르면 그만둔다 */
  const startEdit = (t: ShownSet) => {
    setError(null);
    if (editing?.setNo === t.setNo) return endEdit();
    setEditing({ setNo: t.setNo, recordedAt: t.recordedAt, draft: editing?.draft ?? { weight, count, field, load: loadDraft } });
    /* EX-LOAD01 — 그 세트에 그때 쓴 장비(밴드 · 기구 이름 · 양손 무게 · 변형)로 칸을 채운다. 받지 않는 운동의 옛 kg 은 칸에 넣지 않는다 */
    const setDraft = loadDraftOfSet(t, contract, wUnit);
    setLoadDraft(setDraft);
    setWeight(t.weightKg != null && showsKg(contract, setDraft.variant) ? String(round1(toWeight(t.weightKg, wUnit))) : '');
    const raw = ex.isHold ? t.holdSeconds : t.reps;
    /* 분으로 받는 운동도 초로 남아 있다 — 분으로 바꿔 담는다 */
    const n = raw != null && ex.inMinutes ? Math.round(raw / 60) : raw;
    setCount(n != null ? String(n) : '');
    setPad(false);
  };

  /* 큰 단추 연타 — 입력 없는 운동은 빠른 두 탭이 세트 둘이 되고 마지막이면 둘째 탭이 마치기 창을 열었다. 0.45초 안의 둘째 탭은 버린다 */
  const lastTap = useRef(0);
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
  const plan = loadPlan(contract, loadDraft.variant, structured);
  const unequalOn = plan.unequal && loadDraft.unequal;
  const kgShown = !noInput && showsKg(contract, loadDraft.variant) && !unequalOn;
  const kgNeeded = !noInput && kgRequired(ex, loadDraft.variant) && !unequalOn;
  /* kg 칸이 없는데 고른 칸이 무게로 남아 있으면 숫자판이 보이지 않는 무게를 고친다 — 그때는 횟수 칸 */
  const activeField: 'weight' | 'count' = kgShown ? field : 'count';
  /* 아래 막대에 다음 세트 장비를 한 줄로(누르면 장비 칸으로) — 밴드 고름 · 양손 다른 무게. 고르는 운동에서 아직 안 골랐으면 고르라고 */
  const variantAsk = contract?.mode === 'alternative' && !loadDraft.variant;
  /*
   * EX-LOAD01-R1 — 밴드 고름 줄은 밴드를 실제로 고를 수 있을 때(plan.bandPicker)만. 구조화 저장이 꺼져 있으면 장비 칸에는 '업데이트 뒤'
   * 안내뿐이라 '밴드 아직 안 고름 · 바꾸기'가 눌러도 아무것도 못 고르는 줄이었다(렌더 검토 D2). 안내(plan.notice)와 kg · 횟수 칸은 그대로.
   */
  const loadSummary = noInput
    ? null
    : ((plan.bandPicker ? draftBandSummary(contract, loadDraft) : null) ??
      (unequalOn ? `양손 무게 · 왼 ${loadDraft.left || '—'} · 오 ${loadDraft.right || '—'}${wUnit}` : null));
  /* 지난 기록의 kg 은 받는 운동에서만 보이고 채운다(고르는 운동이면 무게 변형의 기록) */
  const lastKgOk = contract ? showsKg(contract, contract.mode === 'alternative' ? 'mass' : null) : true;

  const save = () => {
    setError(null);
    /* 적은 값은 고른 단위 — 저장은 kg, 소수 둘째 자리까지(135lb 가 134.9lb 로 돌아오지 않게) */
    const w = !kgShown || weight === '' ? null : storedKg(fromWeight(Number(weight), wUnit));
    const n = noInput ? plannedAmount(ex) : count === '' ? null : Number(count);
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
      draft: noInput ? { ...EMPTY_LOAD_DRAFT, variant: loadDraft.variant } : { ...loadDraft, unequal: unequalOn },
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
    const fixing = editIndex >= 0 ? editing : null;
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

    /* 폰에 먼저 담는다 — 신호가 없어도 여기서 끝나고, 보내기는 뒤에서 */
    outbox.add({ sessionId, exerciseId: ex.id, ...entry, recordedAt: fixing?.recordedAt ?? new Date().toISOString() });
    /* 새 세트에 쓴 밴드 · 역할을 기억한다(계정 · 운동 · 역할마다) — 다음에 이 운동을 열면 미리 골라 둔다. 지난 세트 고치기는 '마지막에 쓴 것'이 아니라 안 남긴다 */
    const own = outboxOwner();
    if (!fixing && own && built.load && (built.load.kind === 'band' || built.load.kind === 'combined')) {
      const bp = built.load.kind === 'band' ? built.load : built.load.band;
      void rememberBands(own, ex.id, bp.role, bp.bands);
      if (plan.roleChips && loadDraft.role != null) void rememberRole(own, ex.id, loadDraft.role);
    }
    /* 프로그램 날, 무게 추천 칸의 처방 마지막 세트 — 아래 자리가 '몇 개 더?' 물음으로 바뀐다 */
    if (!fixing && asksReserve(ex) && setNo === ex.plannedSets) setAskRir({ exerciseId: ex.id, setNo });
    if (fixing) endEdit();
    else {
      /*
       * 무게 · 횟수를 그대로 둔다 — 다음 세트도 대개 같은 값이다(2026-12-08 점검: 횟수를 비우면 '+'가 1부터라 8회까지 일곱 번 더 눌러야 했다).
       * 세트마다 목표가 다른 프로그램(% 방식)은 아래 미리 채우기가 다음 세트의 목표로 바꾼다. 숫자판은 첫 키가 칸을 갈아 쓴다(padFresh).
       */
      setEditing(null);
      setField('count');
      setTypedFor(null);
      /* '세트 더'는 한 세트씩 — 남기면 다시 [다음 운동]으로(계속 'N세트 완료'에 갇혔던 것 — 2026-12-08 점검). 더 하려면 '세트 더'를 또 */
      setExtra((prev) => {
        if (!prev.has(ex.id)) return prev;
        const nextSet = new Set(prev);
        nextSet.delete(ex.id);
        return nextSet;
      });
    }
    setPad(false);
    void flush();
  };

  /** '몇 개 더?' 답 — 그 세트를 같은 번호로 다시 담아 붙인다. 건너뛰면 묻기만 닫는다(안 답한 것은 마치기 창이 모아 보인다) */
  const answerRir = (n: number | null) => {
    const q = askRir;
    setAskRir(null);
    if (!q || n == null) return;
    answerRirFor(q.exerciseId, q.setNo, n);
  };
  /** 같은 세트(판 · 운동 · 번호)를 무게 · 횟수 · 시각 그대로 '몇 개 더?'만 붙여 다시 담는다 — 0 도 답이다(null 은 미응답) */
  const answerRirFor = (exerciseId: string, setNo: number, n: number) => {
    const t = sets.find((x) => x.exerciseId === exerciseId && x.setNo === setNo);
    if (!t) return;
    tick();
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
      rir: n,
      ...(legacyKg ? {} : { loadProtocol: LOAD_PROTOCOL }),
      ...(!legacyKg && cc?.mode === 'alternative' && d.variant ? { variant: d.variant } : {}),
      ...(!legacyKg && parts ? { load: parts, loadResolver: RESOLVER_VERSION } : {}),
    });
    void flush();
  };

  const drop = async (t: ShownSet) => {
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
      void rpc<SetResult>('workout.deleteSet', key).then(
        (res) => !('error' in res) && setSaved(res.sets),
        () => undefined
      );
      return;
    }
    setBusy(true);
    try {
      const res = await rpc<SetResult>('workout.deleteSet', key);
      if ('error' in res) setError(res.error);
      else setSaved(res.sets);
    } catch {
      setError('신호가 없어 지금은 지울 수 없어요. 신호가 잡히면 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * EX-LOAD01 — 붙든 세트 [버리기]: 묻고 나서 폰에서만 뺀다(서버에 이미 있는 값은 그대로). 대기열은 이 단추 말고는 붙든 세트를 빼지 않는다.
   */
  const discardHeld = (t: ShownSet) => {
    Alert.alert('이 세트를 버릴까요?', '폰에만 있던 이 세트의 값이 사라져요. 되돌릴 수 없어요.', [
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
  const bump = (which: 'weight' | 'count', delta: number) => {
    setField(which);
    setError(null);
    if (!editing) setTypedFor(ex.id);
    /* 빈 횟수 칸의 '+'는 처방 횟수부터(1부터 올라가면 8회까지 여러 번 눌러야 했다) */
    if (which === 'count' && count === '' && delta > 0) {
      const planned = plannedAmountOrNull(ex);
      const n = planned != null && ex.isHold && ex.inMinutes ? Math.round(planned / 60) : planned;
      setCount(String(n != null && n > 0 ? n : countStep));
      return;
    }
    if (which === 'weight') {
      const next = Math.max(0, (Number(weight) || 0) + delta * weightStep);
      setWeight(next === 0 ? '' : String(Number(next.toFixed(1))));
    } else {
      const limit = ex.isHold ? (ex.inMinutes ? AMOUNT_LIMITS.holdSeconds / 60 : AMOUNT_LIMITS.holdSeconds) : AMOUNT_LIMITS.reps;
      const next = Math.min(limit, Math.max(0, (Number(count) || 0) + delta * countStep));
      setCount(next === 0 ? '' : String(next));
    }
  };

  /*
   * 처방 세트를 다 남긴 운동 — 큰 단추가 [다음 운동](마지막이면 [운동 마치기]), 세트를 더 하려면 따로 '세트 더 하기'(시안 07). 저절로 넘기지 않는다.
   * 처방이 없는 운동(직접 넣은 운동)은 늘 세트 완료.
   */
  const targetMet = editIndex < 0 && ex.plannedSets != null && ex.plannedSets > 0 && mine.length >= ex.plannedSets && !extra.has(ex.id);
  const allDone = targetMet && at === list.length - 1;
  const nextExercise = () => goTo(at + 1);
  /* 적고 안 남긴 세트가 있으면 먼저 묻는다 — [남기기]는 그 세트를 담고 멈춘다(마치기는 한 번 더) */
  const askUnsaved = (go: () => void, verb: string) => {
    if (typedFor !== ex.id || editIndex >= 0 || noInput) return go();
    Alert.alert('적은 세트를 남기지 않았어요', `${ex.title} ${liveText}`, [
      { text: '남기기', onPress: save },
      { text: `그냥 ${verb}`, style: 'destructive', onPress: go },
      { text: '취소', style: 'cancel' },
    ]);
  };
  const openFinishNow = () => {
    if (phase === 'idle') setFinishError(null);
    /* 마치기 창을 연 때의 본운동 시간(창 안에서는 멈춘 숫자 — 최종 값은 서버가 다시 셈) */
    setFinishMinutes(Math.max(0, Math.round((priorSeconds * 1000 + (nowMs() - Date.parse(openedAt))) / 60000)));
    openSheet('finish');
    /* 못 보낸 세트가 있으면 지금 한 번 더 보내 본다 */
    void flush();
  };
  const openFinish = () => askUnsaved(openFinishNow, '마치기');

  /* 마쳤다 — 축하 화면(09)으로 바꿔 넣는다(뒤로 가기로 닫힌 운동 화면에 돌아가지 않게). 초안은 지운다 */
  const finished = (receipt: FinishReceipt) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void AsyncStorage.removeItem(draftKey).catch(() => undefined);
    closeSheet();
    prefetchWorkoutDone(receipt.sessionId);
    /* 바꿔 넣기는 메모 막기가 풀린 뒤(아래 효과) — 적던 메모가 있으면 '작성 중' 창이 떠 끝난 판 위에 남았다 */
    setDoneId(receipt.sessionId);
  };
  const [doneId, setDoneId] = useState<string | null>(null);
  useEffect(() => {
    if (doneId) router.replace(`/workout-done?id=${doneId}&fresh=1` as Href);
  }, [doneId]);

  /** 판 상태부터 본다(답을 못 받았을 때) — 마쳤으면 완료로, 아직 열려 있으면 같은 제출로 다시 마칠 수 있게, 못 물으면 미확인 그대로 */
  const checkFinish = async () => {
    setPhase('checking');
    try {
      const st = await rpc<{ state: 'ACTIVE' | 'ABANDONED' | 'missing' } | { state: 'FINISHED'; receipt: FinishReceipt }>('workout.finishStatus', { sessionId });
      if (st.state === 'FINISHED') return finished(st.receipt);
      if (st.state === 'ACTIVE') {
        setPhase('idle');
        setFinishError('운동은 아직 열려 있어요. 적은 내용 그대로 다시 마칠 수 있어요.');
        return;
      }
      setPhase('idle');
      closeSheet();
      /* 저절로 닫힌 판 · 없는 판 — 말없이 나가지 않는다(2026-12-08 점검) */
      Alert.alert(st.state === 'ABANDONED' ? '오래 멈춰 있던 운동이라 기록으로 닫혔어요. 남긴 세트는 저장돼 있어요.' : '운동을 찾지 못했어요.');
      return leave(TRAINING_HOME_HREF);
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect') return leave(e.to ?? '/login');
      setPhase('unknown');
    }
  };

  const finish = async (intensity: number) => {
    if (phase !== 'idle') return;
    /*
     * EX-LOAD01-R1 — 마치기 직전에 살아 있는 대기열을 다시 본다(이 계정 · 이 판). 보류를 포함해 못 보낸 세트가 남았으면 마치지 않는다 —
     * 창이 열린 뒤 · 빼기의 비동기 이어짐이 관문을 건너뛰어 원래 값을 두고 판을 닫지 않게(GPT 완료 기준 결정).
     */
    const left = outbox.snapshot().filter((p) => p.sessionId === sessionId);
    if (left.length > 0) {
      const held = left.filter((p) => !!p.held).length;
      setFinishError(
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
        intensity,
        memo: finishDraft.memo.trim() || null,
      });
      if ('ok' in res) return finished(res.receipt);
      setPhase('idle');
      if (res.state === 'missing' || res.state === 'closed') {
        closeSheet();
        Alert.alert(res.error);
        return leave(TRAINING_HOME_HREF);
      }
      setFinishError(res.error);
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect') return leave(e.to ?? '/login');
      /* 서버가 닫았는데 답만 못 받았을 수 있다 — 다시 마치기 전에 판 상태부터(같은 초안) */
      setPhase('unknown');
      void checkFinish();
    }
  };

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
      void AsyncStorage.removeItem(draftKey).catch(() => undefined);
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
  const excludeAndFinish = (intensity: number) => {
    /* EX-LOAD01-R1 — 보류한 세트(held)는 빼지 않는다: 숫자가 서버와 같아도 밴드 · 기구 같은 구조화 값의 저장은 증명되지 않고(가짜 확인),
       지우면 원래 값을 잃는다. 보류는 못 보낸 기록에 남아 사람이 하나씩 다시 보내거나 버린다(렌더 검토 D3) */
    const mineP = pending.filter((p) => !p.held);
    const lines = mineP.map((p) => `${list.find((e) => e.id === p.exerciseId)?.title ?? '운동'} ${p.setNo}번 세트`).join('\n');
    Alert.alert(`세트 ${mineP.length}개를 빼고 마칠까요?`, `${lines}\n\n서버에 이미 들어간 세트는 그대로 남기고, 없는 세트만 빼요. 뺀 세트는 되돌릴 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '빼고 마치기',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setPhase('busy');
            setFinishError(null);
            await flush();
            await outbox.idle();
            let server: SavedSet[];
            try {
              const r = await rpc<{ sets: SavedSet[] } | { error: string }>('workout.sessionSets', { sessionId });
              if ('error' in r) throw new Error(r.error);
              server = r.sets;
            } catch {
              setPhase('idle');
              setFinishError('서버에 있는 세트를 확인하지 못해 아무것도 빼지 않았어요. 신호가 잡히면 다시 해 주세요.');
              return;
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
            void finish(intensity);
          })();
        },
      },
    ]);
  };

  /*
   * 칸을 미리 채운다(2026-12-07 시안 A — '추천 담기' 단추 대신). 처음 보는 운동이고 칸이 비어 있으면 추천(내 목표) 무게, 없으면 지난 무게와
   * 처방 횟수. 세트마다 목표가 다른 프로그램(% 방식)은 세트를 남길 때마다 그 세트의 목표로('+' 세트는 횟수를 본인이). 고치는 중 · 숫자 없는 운동은
   * 건드리지 않는다. 바뀐 것을 그린 그 차례에 한 번만 셈한다(React 의 '앞 차례 값으로 상태 맞추기').
   */
  const prefillKey = ex.setTargets ? `${ex.id}:${mine.length}` : ex.id;
  const suggestText = kgShown && suggestKg != null ? String(displayKg(suggestKg, wUnit, ex.equipment, suggestIsMine)) : null;
  if (prefilled !== prefillKey && !editing) {
    setPrefilled(prefillKey);
    const empty = weight === '' && count === '';
    const lastMine = mine[mine.length - 1];
    const fresh = empty && mine.length === 0;
    if (!noInput && empty && lastMine && !(ex.setTargets != null && target != null)) {
      /* 다시 연 판 — 칸이 비었으면 이 운동의 마지막 세트 그대로 */
      if (kgShown && lastMine.weightKg != null) setWeight(String(round1(toWeight(lastMine.weightKg, wUnit))));
      const n = lastMine.holdSeconds ?? lastMine.reps;
      if (n != null) setCount(String(ex.isHold && ex.inMinutes ? Math.round(n / 60) : n));
    } else if (!noInput && (fresh || (ex.setTargets != null && target != null))) {
      if (suggestText != null) setWeight(suggestText);
      else if (fresh && kgShown && lastKgOk && ex.last?.weightKg != null) setWeight(String(round1(toWeight(ex.last.weightKg, wUnit))));
      const planned = target ? (target.plus ? null : target.reps) : plannedAmountOrNull(ex);
      const n = planned != null && ex.isHold && ex.inMinutes ? Math.round(planned / 60) : planned;
      if (n != null && n > 0) setCount(String(n));
    }
  }
  /* EX-LOAD01 — kg 칸은 계약이 무게를 받을 때만, 이름도 계약이 말한다('무게(봉 포함)' · '무게(한 손 · 한 개)' · '케이블 머신 설정값') */
  const fields = [
    ...(kgShown
      ? [
          {
            key: 'weight' as const,
            label: kgLabel(contract, loadDraft.variant),
            /* 칸의 값이 추천(내 목표) 그대로면 그 표시 */
            tag: suggestText != null && weight === suggestText ? (suggestIsMine ? '목표' : '추천') : null,
            value: weight,
            unit: wUnit,
            step: String(weightStep),
          },
        ]
      : []),
    { key: 'count' as const, label: ex.isHold ? timeLabel : '횟수', tag: null, value: count, unit: countLabel, step: String(countStep) },
  ];
  const bundle =
    (ex.programSlot?.group && (list[at - 1]?.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST) ||
    (list[at + 1]?.programSlot?.group && (ex.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST);
  const warmup = ex.programSlot?.slot === 'bigLower' && wUnit === 'kg' ? warmupLine(ex.setTargets?.[0]?.kg ?? ex.suggestedKg) : null;
  const shown = (kg: number) => (wUnit === 'lb' ? roundForDisplay(kg, 'lb', weightKindOf(ex.equipment)) : kg);
  /* 영상 — 첫 세트 전(고치는 중 아님)이나 작은 칸을 누른 운동이면 위에 크게 */
  const hasVideo = Boolean(ex.videoPath || ex.referenceVideoId);
  /* 쉬는 중이면 작은 칸으로 — 큰 영상이 쉬는 시계를 아래 판 밑으로 밀어냈다(2026-12-08 점검) */
  /* 이 운동 첫 세트 전에는 크게 — 앞 운동 뒤 쉬는 중이어도(그때가 시범을 가장 볼 때다, 2026-12-08 최종 점검) */
  const bigVideo = hasVideo && ((mine.length === 0 && editIndex < 0) || videoFor === ex.id);
  /* 처방 밑 '지난번' 한 줄 */
  const lastLine = ex.last
    ? `지난번 ${ex.last.weightKg != null && lastKgOk ? `${formatWeight(ex.last.weightKg, wUnit)} × ` : ''}${
        ex.isHold ? (ex.last.holdSecondsDone != null ? formatSeconds(ex.last.holdSecondsDone) : '?') : `${ex.last.repsDone ?? '?'}회`
      }`
    : null;
  /* 워밍업 계단 — 첫 세트 전에만 목록 맨 위 W 줄(안내 꼬리 글은 뗀다) */
  const warmText = mine.length === 0 && editIndex < 0 ? (warmup?.replace(/ · 적지 않아도 돼요$/, '') ?? ex.warmupNote?.replace(/^워밍업 /, '') ?? null) : null;
  /*
   * 아직 안 한 세트 줄 — 지금 세트(칸의 값)와 남은 처방 세트. 세트마다 목표가 다른 프로그램이면 그 세트의 목표. 처방을 다 채웠으면 없음
   * (그때는 끝에 '+ 세트 더'). 고치는 중에는 칸이 그 세트 값이라 지금 세트도 처방 양으로 적는다.
   */
  const filled = ex.plannedSets != null && ex.plannedSets > 0 && mine.length >= ex.plannedSets && !extra.has(ex.id);
  const plannedText = noInput
    ? ex.isHold
      ? formatSeconds(plannedAmount(ex))
      : `${plannedAmount(ex)}회`
    : `${plannedAmountOrNull(ex) != null && ex.isHold && ex.inMinutes ? Math.round(plannedAmountOrNull(ex)! / 60) : (plannedAmountOrNull(ex) ?? '—')}${countLabel}`;
  /* 고치는 중이면 칸은 그 세트 값이라 남은 줄은 고치기 전 초안으로(무게가 빠진 '8회'만 남던 것 — 2026-12-08 점검) */
  const liveW = editIndex >= 0 && editing ? editing.draft.weight : weight;
  const liveC = editIndex >= 0 && editing ? editing.draft.count : count;
  const liveText = noInput ? plannedText : `${kgShown && liveW !== '' ? `${liveW}${wUnit} × ` : ''}${liveC === '' ? '—' : liveC}${countLabel}`;
  const upcoming: { no: number; text: string; now: boolean }[] = [];
  if (!filled) {
    for (let i = mine.length; i < Math.max(mine.length + 1, ex.plannedSets ?? 0); i++) {
      const t = i === mine.length && editIndex < 0 ? null : ex.setTargets?.[i];
      upcoming.push({
        no: i + 1,
        /* 고치는 중에는 고치는 줄만 켠다(두 줄이 같이 파랬다) */
        now: i === mine.length && editIndex < 0,
        text: t ? `${t.kg != null && kgShown ? `${shown(t.kg)}${wUnit} × ` : ''}${t.reps}${t.plus ? '+' : ''}회` : liveText,
      });
    }
  }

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
                    <View style={{ width: `${fill * 100}%`, height: '100%', backgroundColor: c.action, borderRadius: 2 }} />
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
        {unsent.length > 0 ? (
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
              const i = list.findIndex((e) => e.id === heldSets[0].exerciseId);
              if (i >= 0 && i !== at) goTo(i);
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

        <ScrollView ref={scrollRef} style={s.fill} contentContainerStyle={[s.content, READABLE, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
          {/* 영상 — 이 운동의 첫 세트 전(또는 작은 칸을 눌렀을 때)에는 위에 크게. 운동마다 새 재생기(앞 운동 영상이 이어 돌지 않게) */}
          {bigVideo ? (
            <View style={s.video}>
              <ExerciseMedia key={ex.id} path={ex.videoPath} referenceVideoId={ex.referenceVideoId} thumbUrl={ex.thumbUrl} aspectRatio={ex.aspectRatio} />
            </View>
          ) : null}
          <View style={s.titleRow}>
            {hasVideo && !bigVideo ? (
              <Press onPress={() => setVideoFor(ex.id)} accessibilityRole="button" accessibilityLabel="자세 영상 크게 보기" style={[s.thumb, { backgroundColor: c.card }]}>
                {ex.thumbUrl ? <Image source={{ uri: ex.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : null}
                <View style={s.thumbPlay}>
                  <Icon name="play" size={13} color="#ffffff" fill="#ffffff" strokeWidth={0} />
                </View>
              </Press>
            ) : null}
            {/* 처방 줄 — 내 목표를 바꿀 수 있는 운동이면 눌러서 목표 창 */}
            <Press
              onPress={ex.target ? () => openSheet('target') : undefined}
              disabled={!ex.target}
              accessibilityRole={ex.target ? 'button' : 'text'}
              accessibilityLabel={`${ex.title}. ${ex.prescription ?? ''}${ex.target ? ', 목표를 바꾸려면 누르세요' : ''}`}
              style={{ flex: 1, minWidth: 0 }}
            >
              <Text style={[s.title, { color: c.ink }]}>
                {ex.title}
                {starred(ex.id) ? <Text style={{ color: c.link, fontSize: 18 }}> ★</Text> : null}
              </Text>
              {ex.prescription || lastLine ? (
                <Text style={[s.sub, { color: c.muted }]}>
                  {ex.target?.override ? <Text style={{ color: c.link, fontWeight: '700' }}>내 목표 · </Text> : null}
                  {ex.prescription}
                  {ex.perSide && !ex.prescription?.includes('좌우 각각') ? ' (좌우 각각)' : ''}
                  {lastLine ? `${ex.prescription ? '\n' : ''}${lastLine}` : ''}
                </Text>
              ) : null}
            </Press>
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
                <Press onPress={() => goTo(at + 1)} accessibilityRole="button" style={s.textBtn}>
                  <Text style={[s.smallBold, { color: c.link }]}>건너뛰기</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {bundle ? <Text style={[s.small, { color: c.muted }]}>번갈아 한 세트씩</Text> : null}

          {/* 내 메모 — 있으면 이름 밑에(할 때마다 떠올릴 것), 남기기는 운동 메뉴에서 */}
          {/* 운동마다 새로 붙이지 않는다 — 쓰던 메모가 다른 운동으로 옮기면 사라졌다(2026-12-08 점검). 초안은 운동 번호와 같이 들고 있다 */}
          <NoteBox
            key={`note-${noteFor?.n ?? 0}`}
            quiet
            startOpen={noteFor?.id === ex.id}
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

          {/* EX-LOAD01 — 이번 세트 장비(밴드 · 역할 · 기구 이름 · 양손 다른 무게 · 밴드/무게 고르기). 계약이 그런 칸을 말할 때만 보인다 */}
          <View
            onLayout={(e) => {
              loadCardY.current = e.nativeEvent.layout.y;
            }}
          >
            {/* EX-LOAD01-R1 — 내가 정한 장비 목표(목표)는 아래 칸 · 남긴 세트(한 것)와 따로 적는다 */}
            {!noInput && editIndex < 0 && ex.targetLoad ? (
              <Text style={[s.targetLine, { color: c.muted }]}>
                <Text style={{ color: c.ink, fontWeight: '700' }}>목표</Text> · {loadTargetText(ex.targetLoad, (kg) => formatWeight(kg, wUnit) ?? `${kg}kg`)}
              </Text>
            ) : null}
            <LoadExtras
              key={ex.id}
              contract={contract}
              structured={structured}
              draft={loadDraft}
              onChange={changeLoad}
              onRecall={recallLoad}
              unit={wUnit}
              owner={outboxOwner()}
              exerciseId={ex.id}
              variantOnly={noInput}
              remember={editIndex < 0}
              c={c}
            />
          </View>

          {/*
            세트 한 목록(시안 A) — 워밍업(W) · 남긴 세트(✓, 누르면 고치기) · 지금 세트(칸의 값) · 남은 처방 세트. 처방을 다 채우면 끝에 '+ 세트 더'.
            지우기는 고치는 중에 아래 단추 줄에서.
          */}
          <View style={[s.setList, { backgroundColor: c.card, boxShadow: c.float, marginTop: 12 }]}>
            {warmText ? (
              <View style={s.warmRow}>
                <Text style={[s.warmMark, { color: c.muted }]}>W</Text>
                <Text numberOfLines={2} style={[s.small, { color: c.muted, flex: 1 }]}>
                  {warmText}
                </Text>
              </View>
            ) : null}
            {mine.map((x, i) => {
              const fixingThis = i === editIndex;
              /* EX-LOAD01 — 무게 글은 그 세트에 실제로 쓴 것: kg(받는 운동만) · 양손 다른 무게 · 밴드 · 기구 이름. 받지 않는 운동의 옛 kg 은 흐리게 따로 */
              const lt = setLoadText(x, contract, wUnit);
              return (
                <View key={x.setNo} style={i > 0 || warmText ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
                  <Press
                    onPress={() => startEdit(x)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: fixingThis }}
                    accessibilityLabel={`${i + 1}세트 ${lt.kg ? `${lt.kg} ` : ''}${x.holdSeconds != null ? formatSeconds(x.holdSeconds) : `${x.reps}회`}`}
                    accessibilityHint={fixingThis ? '고치는 중. 다시 누르면 그만둬요' : '눌러서 고치기 · 지우기'}
                    style={[s.setRow, fixingThis ? { backgroundColor: c.action + '1f' } : null]}
                  >
                    <View style={[s.setNo, { backgroundColor: fixingThis ? c.action : c.ok + '2e' }]}>
                      <Icon name={fixingThis ? 'pencil' : 'check'} size={14} color={fixingThis ? c.onAction : c.ok} strokeWidth={3} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={[s.setLine, { color: c.ink }]}>
                        {lt.kg ? `${lt.kg} × ` : ''}
                        {x.holdSeconds != null ? formatSeconds(x.holdSeconds) : `${x.reps}회`}
                      </Text>
                      {lt.detail ? (
                        <Text numberOfLines={2} style={[s.tiny, { color: c.muted }]}>
                          {lt.detail}
                        </Text>
                      ) : null}
                      {lt.excludedKg != null ? (
                        <Text style={[s.tiny, { color: c.muted }]}>기록된 무게 {formatWeight(lt.excludedKg, wUnit)} · 이 운동은 무게 없이 기록해 계산에서 뺐어요</Text>
                      ) : null}
                    </View>
                    {record?.setNo === x.setNo ? <Text style={[s.badge, { backgroundColor: c.action, color: c.onAction }]}>새 최고</Text> : null}
                    {x.rir != null ? <Text style={[s.badge, { backgroundColor: c.chip, color: c.muted }]}>여유 {x.rir >= 4 ? '4+' : x.rir}</Text> : null}
                    {x.held ? (
                      <View accessibilityLabel="확인이 필요한 세트" style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                        <SymbolView name="exclamationmark.triangle" size={11} tintColor={c.danger} />
                        <Text style={[s.tinyBold, { color: c.danger }]}>확인</Text>
                      </View>
                    ) : x.pending ? (
                      <View accessibilityLabel="아직 서버에 안 간 세트" style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                        <SymbolView name="icloud.slash" size={11} tintColor={c.warn} />
                        <Text style={[s.tinyBold, { color: c.warn }]}>대기</Text>
                      </View>
                    ) : null}
                  </Press>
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
                </View>
              );
            })}
            {upcoming.map((u, k) => (
              <View
                key={`u${u.no}`}
                style={[
                  s.setRow,
                  mine.length > 0 || warmText || k > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null,
                  u.now ? { backgroundColor: c.sky + '17' } : null,
                ]}
              >
                <View style={[s.setNo, { backgroundColor: u.now ? c.action : c.chip }]}>
                  <Text style={[s.tinyBold, { color: u.now ? c.onAction : c.muted }]}>{u.no}</Text>
                </View>
                <Text numberOfLines={1} style={[s.setLine, { color: u.now ? c.ink : c.muted, flex: 1 }]}>
                  {u.text}
                </Text>
                {/* '세트 더'로 붙인 줄은 남기기 전이면 뺄 수 있다 */}
                {u.now && extra.has(ex.id) && ex.plannedSets != null && mine.length >= ex.plannedSets ? (
                  <Press
                    onPress={() =>
                      setExtra((prev) => {
                        const nextSet = new Set(prev);
                        nextSet.delete(ex.id);
                        return nextSet;
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="더한 세트 빼기"
                    hitSlop={8}
                    style={s.iconBtn}
                  >
                    <Icon name="x" size={15} color={c.muted} />
                  </Press>
                ) : null}
              </View>
            ))}
            {targetMet ? (
              <Press
                onPress={() => setExtra((prev) => new Set(prev).add(ex.id))}
                accessibilityRole="button"
                style={[s.moreRow, { borderTopColor: c.line }]}
              >
                <Icon name="plus" size={15} color={c.link} strokeWidth={2.6} />
                <Text style={[s.smallBold, { color: c.link }]}>세트 더</Text>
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

          {/* 쉬는 시계 — 목록 밑 남은 자리 한가운데(시안 A 링). 숫자판을 연 작은 화면에서는 접는다 */}
          {resting && lastAt && !(pad && short) ? (
            <View style={s.ringSlot}>
              <RestRing since={lastAt} target={restTarget} c={c} />
            </View>
          ) : null}
        </ScrollView>

        {/* ─────────── 아래: 누르는 곳 ─────────── 자판이 떠 있는 동안은 감춘다(메모를 쓰는 중) */}
        {!keyboard ? (
          <View style={[s.bottom, { paddingBottom: Math.max(12, inset.bottom), paddingHorizontal: barSide }]}>
            {error ? <Text style={[s.error, { color: c.danger, backgroundColor: c.danger + '14' }]}>{error}</Text> : null}

            {askRir && askRir.exerciseId === ex.id && editIndex < 0 ? (
              <RirQuestion setNo={askRir.setNo} reserve={ex.programSlot?.reserve ?? null} onAnswer={answerRir} c={c} />
            ) : (
              <>
                {/*
                  EX-LOAD01 — 무게 칸은 그 운동의 장비가 무게를 받을 때만(얼린 기록 계약). 맨몸 · 받침 · 밴드는 횟수 · 시간만 — 조끼를 입는 변형은
                  검토한 '무게를 더한 맨몸 변형'으로 따로 받는다
                */}
                {!noInput && plan.notice && !variantAsk ? <LoadNotice text={plan.notice} c={c} /> : null}
                {(loadSummary || variantAsk) && !pad ? (
                  <Press
                    onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, loadCardY.current - 8), animated: true })}
                    accessibilityRole="button"
                    accessibilityHint="이번 세트 장비로 올라가요"
                    style={[s.fillBtn, { minHeight: 36 }]}
                  >
                    <Text numberOfLines={1} style={[s.small, { color: variantAsk ? c.warn : c.ink, textAlign: 'center' }]}>
                      {variantAsk ? '밴드로 했는지 무게로 했는지 골라 주세요' : loadSummary}{' '}
                      <Text style={{ color: c.link, fontWeight: '600' }}>{variantAsk ? '고르기' : '바꾸기'}</Text>
                    </Text>
                  </Press>
                ) : null}
                {editIndex >= 0 && editingExcludedKg != null ? (
                  <Text style={[s.small, s.center, { color: c.link }]}>기록된 무게({formatWeight(editingExcludedKg, wUnit)})는 이 운동에서 쓰지 않아 고치면 빠져요</Text>
                ) : null}

                {/* 무게 · 횟수 칸(시안 3-a) — 숫자를 누르면 숫자판, 밑의 둥근 −/+ 는 그 사이 글자(한 칸 크기)만큼 */}
                {!noInput ? (
                  <View style={[s.fieldCard, { backgroundColor: c.card }]}>
                    {fields.map((f, i) => (
                      <Fragment key={f.key}>
                        {i > 0 ? <Text style={[s.times, { color: c.muted }]}>×</Text> : null}
                        <View style={s.fieldCol}>
                          <Press
                            onPress={() => {
                              setField(f.key);
                              setPad(true);
                              padFresh.current = true;
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`${f.label} ${f.value || '비어 있음'}${f.tag ? `, ${f.tag}` : ''}`}
                            style={[s.valueBox, { backgroundColor: c.page, borderColor: pad && activeField === f.key ? c.sky : c.line }]}
                          >
                            <Text numberOfLines={1} style={[s.valueLabel, { color: c.muted }]}>
                              {f.label}
                              {f.tag ? <Text style={{ color: c.link }}> · {f.tag}</Text> : null}
                            </Text>
                            <Text numberOfLines={1} style={[s.valueText, { color: f.value === '' ? c.line : c.ink }]}>
                              {f.value === '' ? '—' : f.value}
                              <Text style={[s.valueUnit, { color: c.muted }]}> {f.unit}</Text>
                            </Text>
                          </Press>
                          <View style={s.stepRow}>
                            <Pressable
                              onPress={() => bump(f.key, -1)}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`${f.label} ${f.step} 줄이기`}
                              style={({ pressed }) => [s.stepDot, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}
                            >
                              <Icon name="minus" size={16} color={c.ink} strokeWidth={2.6} />
                            </Pressable>
                            <Text style={[s.stepSize, { color: c.muted }]}>{f.step}</Text>
                            <Pressable
                              onPress={() => bump(f.key, 1)}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`${f.label} ${f.step} 늘리기`}
                              style={({ pressed }) => [s.stepDot, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}
                            >
                              <Icon name="plus" size={16} color={c.ink} strokeWidth={2.6} />
                            </Pressable>
                          </View>
                        </View>
                      </Fragment>
                    ))}
                  </View>
                ) : null}

                {pad && !noInput ? (
                  <View style={[s.padBox, { backgroundColor: c.chip }]}>
                    <NumberPad
                      onChange={(update) => {
                        /* 칸을 누른 뒤 첫 키는 채워 둔 값을 갈아 쓴다(10 에 8 을 누르면 108 이 되던 것 — 2026-12-08 점검). 그 뒤 키는 이어 붙인다 */
                        const fresh = padFresh.current;
                        padFresh.current = false;
                        setError(null);
                        if (!editing) setTypedFor(ex.id);
                        (activeField === 'weight' ? setWeight : setCount)((prev) => update(fresh ? '' : prev));
                      }}
                      allowDecimal={activeField === 'weight'}
                      keyHeight={short ? 40 : 48}
                      c={c}
                    />
                    {/* 다 넣었으면 — 무게면 다음 칸으로, 횟수까지 넣었으면 판을 접는다 */}
                    <Press
                      onPress={() => {
                        padFresh.current = true;
                        if (activeField === 'weight') setField('count');
                        else setPad(false);
                      }}
                      accessibilityRole="button"
                      style={[s.padOk, { height: short ? 40 : 48, backgroundColor: c.action + '26' }]}
                    >
                      <Text style={[s.bodyBold, { color: c.link }]}>
                        {activeField === 'weight' ? `다음 · ${ex.isHold ? timeLabel : '횟수'} →` : '확인'}
                      </Text>
                    </Press>
                  </View>
                ) : null}

                {/* 서버를 기다리지 않는다 — 폰에 담는 순간 끝난다. 고치는 중이면 양옆에 지우기 · 그만두기, 아니면 끝에 코치 버튼 칸 */}
                <View style={s.bigRow}>
                  {editIndex >= 0 ? (
                    <Press onPress={() => void drop(mine[editIndex])} accessibilityRole="button" accessibilityLabel={`${editIndex + 1}세트 지우기`} style={[s.roundBtn, { backgroundColor: c.chip }]}>
                      <Icon name="trash2" size={20} color={c.danger} />
                    </Press>
                  ) : null}
                  <SkyButton
                    style={{ flex: 1, minHeight: pad && short ? 52 : 58 }}
                    busy={allDone && ending}
                    icon={editIndex >= 0 ? 'pencil' : targetMet ? undefined : 'check'}
                    label={
                      editIndex >= 0
                        ? `${editIndex + 1}세트 고치기`
                        : allDone
                          ? '운동 마치기'
                          : targetMet
                            ? `다음 운동 · ${list[at + 1]?.title ?? ''}`
                            : `${mine.length + 1}세트 완료`
                    }
                    onPress={() =>
                      tapOnce(
                        targetMet && !allDone
                          ? nextExercise
                          : allDone
                            ? openFinish
                            : () => {
                                setVideoFor(null);
                                save();
                              }
                      )
                    }
                  />
                  {editIndex >= 0 && (
                    <Press onPress={endEdit} accessibilityRole="button" accessibilityLabel="고치기 그만두기" style={[s.roundBtn, { backgroundColor: c.chip }]}>
                      <Icon name="x" size={20} color={c.muted} />
                    </Press>
                  )}
                  {/* 고치는 동안에도 코치 칸을 둔다 — 칸이 빠지면 버튼이 제자리로 돌아가 ✕ 를 덮었다(2026-12-08 점검) */}
                  <DockRowSlot left={barSide} right={barSide} minRow={220} />
                </View>
              </>
            )}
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
          goTo(i);
          closeSheet();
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
        onDone={applySwap}
        onClose={closeSheet}
        c={c}
      />
      <TargetSheet
        key={`target-${sheet.n}-${ex.id}`}
        open={sheet.which === 'target'}
        sessionId={sessionId}
        exercise={ex}
        painToday={painToday}
        doneSets={mine.length}
        unit={wUnit}
        onDone={applyTarget}
        onClose={closeSheet}
        c={c}
      />
      <FinishSheet
        key={`finish-${sheet.n}`}
        open={sheet.which === 'finish'}
        sets={sets}
        exercises={list}
        minutes={finishMinutes}
        pending={pending}
        offline={offline}
        persistFailed={persistFailed}
        program={programFinish}
        phase={phase}
        error={finishError}
        intensity={finishDraft.intensity}
        memo={finishDraft.memo}
        dailyNote={dailyNote}
        unit={wUnit}
        onIntensity={(v) => updateFinishDraft({ ...finishDraft, intensity: v })}
        onMemo={(t) => updateFinishDraft({ ...finishDraft, memo: t })}
        onRir={(id, no, n) => answerRirFor(id, no, n)}
        onRetrySend={() => void outbox.retryPersist().then(() => flush())}
        onExclude={excludeAndFinish}
        onDiscard={() => void discardEmpty()}
        onFinish={(intensity) => void finish(intensity)}
        onCheck={() => void checkFinish()}
        onClose={() => {
          if (phase === 'busy' || phase === 'checking') return;
          closeSheet();
          if (phase === 'idle') setFinishError(null);
        }}
        c={c}
      />
      {/* 지금 운동 메뉴 */}
      <Sheet fit open={menu} onClose={() => setMenu(false)} title={ex.title} c={c}>
        <View style={{ gap: 4 }}>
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
          {mine.length > 0 ? (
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
          ) : null}
          {ex.target ? (
            <MenuRow
              icon="target"
              label="목표 바꾸기(세트 · 횟수 · 휴식 · 무게)"
              onPress={() => {
                setMenu(false);
                openSheet('target');
              }}
              c={c}
            />
          ) : null}
          <MenuRow
            icon="sticky-note"
            label={notes[ex.id] ? '메모 고치기' : '메모'}
            onPress={() => {
              setMenu(false);
              setNoteFor((prev) => ({ id: ex.id, n: (prev?.n ?? 0) + 1 }));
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
              router.push({
                pathname: '/library/exercise/[id]',
                params: {
                  id: ex.id,
                  session: sessionId,
                  today: ex.prescription ? `${ex.prescription}${ex.perSide && !ex.prescription.includes('좌우 각각') ? ' (좌우 각각)' : ''}` : '',
                },
              } as Href);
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
  targetLine: { fontSize: 13, lineHeight: 18, textAlign: 'center', marginBottom: 6 },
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
  sub: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  video: { marginBottom: 8 },
  thumb: { width: 72, height: 72, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbPlay: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  warmRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 6 },
  warmMark: { width: 28, textAlign: 'center', fontSize: 11, fontWeight: '800' },
  moreRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
  ringSlot: { flexGrow: 1, minHeight: 212, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  ringLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  ringTime: { fontSize: 44, fontWeight: '800', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  ringTarget: { fontSize: 12, fontWeight: '700' },
  fieldCard: { borderRadius: 20, padding: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  fieldCol: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 },
  times: { fontSize: 18, fontWeight: '700', paddingTop: 14 },
  valueBox: { alignSelf: 'stretch', minHeight: 50, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  valueLabel: { fontSize: 10, fontWeight: '700' },
  valueText: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  valueUnit: { fontSize: 13, fontWeight: '700', letterSpacing: 0 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  stepSize: { width: 30, textAlign: 'center', fontSize: 10, fontWeight: '700' },
  roundBtn: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  optional: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  tag: { fontSize: 13, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  textBtn: { minHeight: 40, paddingHorizontal: 8, justifyContent: 'center' },
  formBox: { ...SURFACE.inset, marginTop: 8 },
  setList: { borderRadius: 16, overflow: 'hidden' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8 },
  setNo: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  /* 세트 줄의 첫 줄(무게 × 횟수) — 밑에 밴드 · 기구 이름 줄이 붙을 수 있어 세로 칸 안에 둔다 */
  setLine: { fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  held: { paddingLeft: 54, paddingRight: 8, paddingBottom: 8, gap: 2 },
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
