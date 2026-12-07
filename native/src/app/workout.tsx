import { ActionButton } from '~/shell/action-button';
import { LoadingExit } from '~/shell/loading-exit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { retryFav } from '~/library/sync';
import { setFavorite, useFavs } from '~/training/favorites';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
import type { SavedSet } from '@/app/actions/workout';
import type { RunExercise } from '@/lib/workout/run-exercises';
import type { RunPayload } from '@/lib/workout/run-load';
import { BullpenNative } from '../../modules/bullpen-native';
import { rpc, RpcError } from '~/lib/rpc';
import { SPACE, SURFACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { leaveTo } from '~/shell/web-nav';
import { bindLinkSession, consumeOrgReturn } from '~/org/space-store';
import { REST_DAY } from '~/training/rest-day';
import { prefetchWorkoutDone } from '~/workout/done-prefetch';
import { TRAINING_HOME_HREF } from '@/lib/training-part';
import { drainOutbox, onSent, outbox, outboxOwner, withPending, type ShownSet } from '~/workout/outbox';
import { NoteBox, NumberPad, RestPill, RirQuestion, SetDots, clockText } from '~/workout/parts';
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
import { Icon } from '~/shell/icon';
import { WorkoutWikiDescription } from '~/wiki/workout-description';
import { DockRowSlot } from '~/coach/dock-room';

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
  /* 숫자로 실려 오면 그것(EX-RX01 — 내 목표 · 추천, 웹과 같다). 처방 글의 '휴식 1분 30초'를 횟수로 잘못 읽지 않게 */
  const known = ex.isHold ? ex.plannedHoldSeconds : ex.plannedReps;
  if (known != null && known > 0) return known;
  const m = [...(ex.prescription ?? '').matchAll(/(\d+)\s*(회|초|분)/g)].pop();
  if (!m) return 1;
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

/** 1초마다 다시 그리는 것은 이 알약뿐 — 위 useResting 의 짝 */
function LiveRestPill({ since, target, c }: { since: string; target: number | null; c: Palette }) {
  const seconds = useRestClock(since);
  return seconds == null ? null : <RestPill seconds={seconds} target={target} c={c} />;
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
      · {clockText(sec)}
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
  /* 자세 설명 · 영상 — 운동을 옮겨도 편 채로 둔다(한 번 편 사람은 다음 운동에서도 본다) */
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  /* 다시 켜진 화면이면 보던 운동으로 — 처음 한 번만(그 뒤로는 목록이 바뀌어 번호가 어긋날 수 있다) */
  useEffect(() => {
    AsyncStorage.getItem(atKey(sessionId)).then(
      (id) => {
        const i = id ? exercises.findIndex((e) => e.id === id) : -1;
        if (i <= 0) return;
        setAt(i);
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

  const hasForm = Boolean(ex.description || ex.videoPath || ex.referenceVideoId);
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
  };

  /** 교체 창에서 운동을 넣었다 — 서버와 같은 규칙으로 목록을 고치고(placeExercise), 바꿨으면 그 자리 · 더했으면 더한 운동으로 */
  const applySwap = (added: RunExercise, mode: SwapMode) => {
    closeSheet();
    const next = placeExercise(list, ex.id, added, mode);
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
      /* 무게는 남기고 횟수만 비운다 — 다음 세트도 대개 같은 무게다(방금 본인이 넣은 값) */
      setEditing(null);
      setCount('');
      setField('count');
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

  /** '추천 95kg 담기' — 무게만(횟수는 본인이). 세트마다 목표가 다르면 그 세트의 무게와 횟수('+' 세트는 횟수를 본인이) */
  const fillSuggested = () => {
    if (suggestKg == null || !kgShown) return;
    setWeight(String(displayKg(suggestKg, wUnit, ex.equipment, suggestIsMine)));
    if (target && !target.plus) setCount(String(target.reps));
    setError(null);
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

  const fillLast = () => {
    if (!ex.last) return;
    /* EX-LOAD01 — kg 칸이 있는 운동만 지난 kg 을 채운다(맨몸 운동의 옛 시험 kg 을 다시 채우지 않게) */
    if (ex.last.weightKg != null && kgShown && lastKgOk) setWeight(String(round1(toWeight(ex.last.weightKg, wUnit))));
    const raw = ex.isHold ? ex.last.holdSecondsDone : ex.last.repsDone;
    const n = raw != null && ex.inMinutes ? Math.round(raw / 60) : raw;
    if (n != null) setCount(String(n));
    setError(null);
  };

  /* 어느 칸을 움직일지 인자로 받는다 — 상태로 읽으면 칸을 고른 그 누름에서는 아직 옛 칸이다 */
  const bump = (which: 'weight' | 'count', delta: number) => {
    setField(which);
    if (which === 'weight') {
      /* 폭은 단위를 따른다(kg 2.5 · lb 5), 추천이 있는 날의 덤벨 · 케틀벨은 한 손 2kg · 2.5lb(next-weight.ts) */
      const dumbbell = (ex.programSlot || ex.suggestedKg != null) && weightKindOf(ex.equipment) === 'dumbbell';
      const step = wUnit === 'lb' ? (dumbbell ? UNIT_LB.dumbbell : UNIT_LB.barbell) : dumbbell ? UNIT_KG.dumbbell : WEIGHT_STEP;
      const next = Math.max(0, (Number(weight) || 0) + delta * step);
      setWeight(next === 0 ? '' : String(Number(next.toFixed(1))));
    } else {
      const limit = ex.isHold ? (ex.inMinutes ? AMOUNT_LIMITS.holdSeconds / 60 : AMOUNT_LIMITS.holdSeconds) : AMOUNT_LIMITS.reps;
      /* 버티기는 5초씩, 분으로 받는 유산소와 횟수는 하나씩 */
      const step = ex.isHold && !ex.inMinutes ? 5 : 1;
      const next = Math.min(limit, Math.max(0, (Number(count) || 0) + delta * step));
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
  const openFinish = () => {
    if (phase === 'idle') setFinishError(null);
    /* 마치기 창을 연 때의 본운동 시간(창 안에서는 멈춘 숫자 — 최종 값은 서버가 다시 셈) */
    setFinishMinutes(Math.max(0, Math.round((priorSeconds * 1000 + (Date.now() - Date.parse(openedAt))) / 60000)));
    openSheet('finish');
    /* 못 보낸 세트가 있으면 지금 한 번 더 보내 본다 */
    void flush();
  };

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
              if (same) {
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

  /* EX-LOAD01 — kg 칸은 계약이 무게를 받을 때만, 이름도 계약이 말한다('무게(봉 포함)' · '무게(한 손 · 한 개)' · '케이블 머신 설정값') */
  const fields = [
    ...(kgShown
      ? [{ key: 'weight' as const, label: `${kgLabel(contract, loadDraft.variant)}${!kgNeeded ? ' (없으면 비워두세요)' : ''}`, value: weight, unit: wUnit }]
      : []),
    { key: 'count' as const, label: ex.isHold ? timeLabel : '횟수', value: count, unit: countLabel },
  ];
  const nextTitle = at < list.length - 1 ? list[at + 1].title : null;
  const bundle =
    (ex.programSlot?.group && (list[at - 1]?.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST) ||
    (list[at + 1]?.programSlot?.group && (ex.restSeconds ?? Infinity) <= BUNDLE_SHORT_REST);
  const warmup = ex.programSlot?.slot === 'bigLower' && wUnit === 'kg' ? warmupLine(ex.setTargets?.[0]?.kg ?? ex.suggestedKg) : null;
  const shown = (kg: number) => (wUnit === 'lb' ? roundForDisplay(kg, 'lb', weightKindOf(ex.equipment)) : kg);

  return (
    <View style={[s.fill, { backgroundColor: c.page }]}>
      {/* 옆으로 쓸어 닫기는 끈다 — 기구를 든 손이 화면 끝을 스쳐 운동 화면이 닫혔다. 나가기는 ✕ 로 */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        {/* ─────────── 위: 보는 곳 ─────────── */}
        <View style={[s.header, { paddingTop: inset.top + 8, backgroundColor: c.card, borderBottomColor: c.line }]}>
          <Press onPress={() => consumeOrgReturn() || leave(TRAINING_HOME_HREF)} accessibilityRole="button" accessibilityLabel="나가기" style={s.iconBtn}>
            <View style={[s.circle, { backgroundColor: c.chip }]}>
              <Icon name="x" size={14} color={c.muted} />
            </View>
          </Press>
          {/* 진행 막대 · 목록 단추 — 누르면 오늘 목록. 운동마다 한 칸이 세트를 남길수록 찬다 */}
          <Press onPress={() => openSheet('list')} accessibilityRole="button" accessibilityLabel="오늘 운동 목록 열기" style={s.progress}>
            <View style={[s.listPill, { backgroundColor: c.action + '1f', flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
              {/* 웹 ListOrdered 그림 */}
              <SymbolView name="list.number" size={13} tintColor={c.link} />
              <Text style={[s.smallBold, { color: c.link }]}>
                목록 {at + 1}/{list.length}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text numberOfLines={1} style={[s.tiny, { color: c.muted, flexShrink: 1 }]}>
                  {themeLabel}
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
            </View>
          </Press>
          <Press onPress={openFinish} disabled={ending} accessibilityRole="button" style={[s.endPill, { backgroundColor: c.chip }]}>
            <Text style={[s.smallBold, { color: c.ink }]}>{ending ? '정리 중' : '운동 종료'}</Text>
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

        <ScrollView ref={scrollRef} style={s.fill} contentContainerStyle={[s.content, READABLE]} keyboardShouldPersistTaps="handled">
          <View style={s.titleRow}>
            <Text style={[s.title, { color: c.ink }]}>
              {ex.title}
              {starred(ex.id) ? <Text style={{ color: c.link, fontSize: 18 }}> ★</Text> : null}
            </Text>
            {/* 지금 운동 메뉴 — 즐겨찾기 · 교체(기록 전) / 추가(기록 후) · 운동 마치기(시안 07: 자주 하는 세트 기록을 앞에 두고 나머지는 한 곳에) */}
            <Press
              onPress={() => setMenu(true)}
              accessibilityRole="button"
              accessibilityLabel={`${ex.title} 메뉴`}
              style={[s.iconBtn, { marginTop: 2 }]}
            >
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
          {ex.prescription || ex.target ? (
            <Press
              onPress={ex.target ? () => openSheet('target') : undefined}
              disabled={!ex.target}
              accessibilityRole={ex.target ? 'button' : 'text'}
              accessibilityLabel={ex.target ? `목표 ${ex.prescription ?? ''}, 바꾸려면 누르세요` : undefined}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, minHeight: ex.target ? 44 : undefined }}
            >
              <Text style={[s.body, { color: c.muted, flex: 1 }]}>
                {ex.target?.override ? <Text style={{ color: c.link, fontWeight: '700' }}>내 목표 · </Text> : null}
                {ex.prescription}
                {/* 처방 줄에 이미 '(좌우 각각)'이 있으면 다시 붙이지 않는다 */}
                {ex.perSide && !ex.prescription?.includes('좌우 각각') ? ' (좌우 각각)' : ''}
              </Text>
              {ex.target ? <Text style={[s.smallBold, { color: c.link, paddingTop: 2 }]}>목표 ›</Text> : null}
            </Press>
          ) : null}
          {isOptionalProgramExercise(ex) ? (
            <View style={s.optional}>
              <Text style={[s.tag, { color: c.ink, backgroundColor: c.chip }]}>선택</Text>
              <Text style={[s.small, { color: c.muted, flex: 1 }]}>메디신볼을 못 던지면 건너뛰어도 돼요</Text>
              {at < list.length - 1 ? (
                <Press onPress={() => goTo(at + 1)} accessibilityRole="button" style={s.textBtn}>
                  <Text style={[s.smallBold, { color: c.link }]}>건너뛰기</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {warmup ? <Text style={[s.small, { color: c.muted }]}>{warmup}</Text> : null}
          {bundle ? <Text style={[s.small, { color: c.muted }]}>바로 이어서 · 한 세트씩 번갈아 해요</Text> : null}
          {target ? (
            <Text style={[s.bodyBold, { color: c.ink, marginTop: 4 }]}>
              이번 세트 · {target.reps}회{target.plus ? '+' : ''}
              {target.kg != null ? ` · ${shown(target.kg)}${wUnit}` : ''}
            </Text>
          ) : null}
          {ex.plannedSets != null && ex.plannedSets > 0 ? <SetDots planned={ex.plannedSets} done={mine.length} c={c} /> : null}

          {/* 내 메모 — 할 때마다 떠올려야 하는 것이라 이름 바로 밑에 */}
          <NoteBox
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

          {/* 자세 · 영상과 내 기록 — 웹 session-client 와 같은 두 칸(자세 영상이 없는 운동은 내 기록 한 칸). 내 기록은 지금 판을 뺀 지난 기록 */}
          <View style={s.formRow}>
            {hasForm ? (
              <Press
                onPress={() => setShowForm((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showForm }}
                style={[s.formBtn, { backgroundColor: c.card }]}
              >
                <Text style={[s.smallBold, { color: showForm ? c.link : c.ink }]}>{showForm ? '자세 설명 접기' : 'ⓘ 자세·영상 보기'}</Text>
              </Press>
            ) : null}
            <Press
              onPress={() => setShowHistory((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showHistory }}
              style={[s.formBtn, { backgroundColor: c.card }]}
            >
              <Text style={[s.smallBold, { color: showHistory ? c.link : c.ink }]}>{showHistory ? '내 기록 접기' : '내 기록'}</Text>
            </Press>
          </View>
          {showForm && hasForm ? (
            <View style={[s.formBox, { backgroundColor: c.card, boxShadow: c.float }]}>
              {/* 운동마다 새 재생기 — 같은 자리라 앞 운동의 영상이 다음 운동에서도 돌지 않게. 웹 LibraryVideo 처럼 미리보기 그림 → 눌러 재생 */}
              <ExerciseMedia key={ex.id} path={ex.videoPath} referenceVideoId={ex.referenceVideoId} thumbUrl={ex.thumbUrl} aspectRatio={ex.aspectRatio} />
              {/* 싱커위키 낱말(SINKER-WIKI01) — 설명 글자는 그대로, 아는 말만 눌러 뜻 창(같은 화면 위 Modal)을 연다. 이 판의 세트 값 · 시계 · 영상은 그대로 */}
              {ex.description ? <WorkoutWikiDescription key={ex.id} text={ex.description} c={c} /> : null}
              {/* 운동 상세 — 위에 쌓여 이 판(입력 중인 세트 · 쉬는 시계 · 지금 운동)은 그대로. 오늘 배정된 구성을 같이 넘긴다 */}
              <Press
                onPress={() =>
                  router.push({
                    pathname: '/library/exercise/[id]',
                    params: {
                      id: ex.id,
                      session: sessionId,
                      today: ex.prescription
                        ? `${ex.prescription}${ex.perSide && !ex.prescription.includes('좌우 각각') ? ' (좌우 각각)' : ''}`
                        : '',
                    },
                  } as Href)
                }
                accessibilityRole="link"
                style={[s.textBtn, { alignSelf: 'flex-start', paddingHorizontal: 0 }]}
              >
                <Text style={[s.smallBold, { color: c.link }]}>운동 상세 ›</Text>
              </Press>
            </View>
          ) : null}
          {showHistory ? (
            <View style={[s.formBox, { backgroundColor: c.card, boxShadow: c.float }]}>
              <HistoryPanel key={ex.id} exerciseId={ex.id} excludeSessionId={sessionId} unit={wUnit} c={c} />
            </View>
          ) : null}

          {ex.last ? (
            <Text style={[s.small, { color: c.muted, marginTop: 4 }]}>
              지난번 {ex.last.weightKg != null && lastKgOk ? `${formatWeight(ex.last.weightKg, wUnit)} × ` : ''}
              {ex.isHold
                ? ex.last.holdSecondsDone != null
                  ? formatSeconds(ex.last.holdSecondsDone)
                  : '?'
                : `${ex.last.repsDone ?? '?'}회`}{' '}
              ({ex.last.date.slice(5).replace('-', '월 ')}일)
            </Text>
          ) : null}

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

          {/* 오늘 이 운동에서 남긴 세트 — 줄을 누르면 고치고, 오른쪽 휴지통은 지운다 */}
          <View style={{ marginTop: 16 }}>
            {mine.length === 0 ? (
              <Text style={[s.empty, { backgroundColor: c.card, color: c.muted }]}>첫 세트를 마치면 여기에 쌓여요.</Text>
            ) : (
              <>
              {/* EX-LOAD01-R1 — 남긴 세트는 '한 것'(목표와 따로). 목표를 바꿔도 여기는 그대로다 */}
              <Text style={[s.targetLine, { color: c.muted, textAlign: 'left', fontWeight: '700' }]}>한 것</Text>
              <View style={[s.setList, { backgroundColor: c.card, boxShadow: c.float }]}>
                {mine.map((x, i) => {
                  const fixingThis = i === editIndex;
                  /* EX-LOAD01 — 무게 글은 그 세트에 실제로 쓴 것: kg(받는 운동만) · 양손 다른 무게 · 밴드 · 기구 이름. 받지 않는 운동의 옛 kg 은 흐리게 따로 */
                  const lt = setLoadText(x, contract, wUnit);
                  return (
                    <View key={x.setNo} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
                    <View
                      style={[
                        s.setRow,
                        fixingThis ? { backgroundColor: c.action + '14' } : null,
                      ]}
                    >
                      <Press
                        onPress={() => startEdit(x)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: fixingThis }}
                        accessibilityHint={fixingThis ? '고치는 중. 다시 누르면 그만둬요' : '눌러서 고치기'}
                        style={s.setMain}
                      >
                        <View style={[s.setNo, { backgroundColor: fixingThis ? c.action : c.chip }]}>
                          <Text style={[s.tinyBold, { color: fixingThis ? c.onAction : c.muted }]}>{i + 1}</Text>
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
                        {x.rir != null ? (
                          <Text style={[s.badge, { backgroundColor: c.chip, color: c.muted }]}>여유 {x.rir >= 4 ? '4+' : x.rir}</Text>
                        ) : null}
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
                        <Icon name="pencil" size={16} color={fixingThis ? c.link : c.muted} />
                      </Press>
                      <Press
                        onPress={() => void drop(x)}
                        accessibilityRole="button"
                        accessibilityLabel={`${i + 1}세트 지우기`}
                        style={s.iconBtn}
                      >
                        <Icon name="trash2" size={18} color={c.muted} />
                      </Press>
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
                    </View>
                  );
                })}
              </View>
              </>
            )}
          </View>
        </ScrollView>

        {/* ─────────── 아래: 누르는 곳 ─────────── 자판이 떠 있는 동안은 감춘다(메모를 쓰는 중) */}
        {!keyboard ? (
          <View style={[s.bottom, { paddingBottom: Math.max(12, inset.bottom), paddingHorizontal: barSide, backgroundColor: c.card, borderTopColor: c.line }]}>
            {resting && lastAt && !(pad && short) ? <LiveRestPill since={lastAt} target={restTarget} c={c} /> : null}
            {error ? <Text style={[s.error, { color: c.danger, backgroundColor: c.danger + '14' }]}>{error}</Text> : null}

            {askRir && askRir.exerciseId === ex.id && editIndex < 0 ? (
              <RirQuestion setNo={askRir.setNo} reserve={ex.programSlot?.reserve ?? null} onAnswer={answerRir} c={c} />
            ) : (
              <>
                {noInput && editIndex < 0 ? (
                  <Text style={[s.small, s.center, { color: c.muted }]}>
                    {ex.prescription ? `${ex.prescription} · ` : ''}숫자 없이 세트만 체크해요
                  </Text>
                ) : null}
                {/*
                  EX-LOAD01 — 무게 칸은 그 운동의 장비가 무게를 받을 때만(얼린 기록 계약). 맨몸 · 받침 · 밴드는 횟수 · 시간만 — 조끼를 입는 변형은
                  검토한 '무게를 더한 맨몸 변형'으로 따로 받는다. ± 는 자판 없이 2.5kg 만 올릴 때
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
                {!noInput
                  ? fields.map((f) => (
                      <View key={f.key} style={s.fieldRow}>
                        <Pressable
                          onPress={() => bump(f.key, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={`${f.label} 줄이기`}
                          style={({ pressed }) => [s.step, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}
                        >
                          <Text style={[s.stepText, { color: c.ink }]}>−</Text>
                        </Pressable>
                        <Press
                          onPress={() => {
                            setField(f.key);
                            setPad(true);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${f.label} ${f.value || '비어 있음'}`}
                          style={[
                            s.field,
                            { backgroundColor: pad && activeField === f.key ? c.sky + '1a' : c.chip },
                            pad && activeField === f.key ? { borderWidth: 2, borderColor: c.sky } : null,
                          ]}
                        >
                          <Text numberOfLines={1} style={[s.small, { color: c.muted, flexShrink: 1 }]}>
                            {f.label}
                          </Text>
                          <Text style={[s.fieldValue, { color: f.value === '' ? c.line : c.ink }]}>
                            {f.value === '' ? '—' : f.value}
                            <Text style={[TYPE.unit, { color: c.muted }]}> {f.unit}</Text>
                          </Text>
                        </Press>
                        <Pressable
                          onPress={() => bump(f.key, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={`${f.label} 늘리기`}
                          style={({ pressed }) => [s.step, { backgroundColor: c.chip, opacity: pressed ? 0.6 : 1 }]}
                        >
                          <Text style={[s.stepText, { color: c.ink }]}>+</Text>
                        </Pressable>
                      </View>
                    ))
                  : null}

                {pad && !noInput ? (
                  <View style={[s.padBox, { backgroundColor: c.chip }]}>
                    <NumberPad
                      onChange={activeField === 'weight' ? setWeight : setCount}
                      allowDecimal={activeField === 'weight'}
                      keyHeight={short ? 40 : 48}
                      c={c}
                    />
                    {/* 다 넣었으면 — 무게면 다음 칸으로, 횟수까지 넣었으면 판을 접는다 */}
                    <Press
                      onPress={() => (activeField === 'weight' ? setField('count') : setPad(false))}
                      accessibilityRole="button"
                      style={[s.padOk, { height: short ? 40 : 48, backgroundColor: c.action + '26' }]}
                    >
                      <Text style={[s.bodyBold, { color: c.link }]}>
                        {activeField === 'weight' ? `다음 · ${ex.isHold ? timeLabel : '횟수'} →` : '확인'}
                      </Text>
                    </Press>
                  </View>
                ) : null}

                {!pad && !noInput ? (
                  editIndex >= 0 ? (
                    <View style={[s.editing, { backgroundColor: c.action + '1a' }]}>
                      <Text style={[s.small, { color: c.link, flex: 1 }]}>
                        ✎ {editIndex + 1}세트를 고치는 중이에요
                        {editingExcludedKg != null
                          ? `\n기록된 무게(${formatWeight(editingExcludedKg, wUnit)})는 이 운동에서 쓰지 않아 고치면 빠져요`
                          : ''}
                      </Text>
                      <Press onPress={endEdit} accessibilityRole="button" style={s.textBtn}>
                        <Text style={[s.smallBold, { color: c.link }]}>그만두기</Text>
                      </Press>
                    </View>
                  ) : suggestKg != null && kgShown ? (
                    <View>
                      <Press onPress={fillSuggested} accessibilityRole="button" style={s.fillBtn}>
                        <Text style={[s.smallBold, { color: c.link }]}>
                          ↺ {suggestIsMine ? '목표' : '추천'} {displayKg(suggestKg, wUnit, ex.equipment, suggestIsMine)}
                          {wUnit} 담기
                        </Text>
                      </Press>
                      {/* 자유 운동의 추천은 까닭 한 줄 — 왜 올랐는지(안 올랐는지) 보여야 믿고 담는다 */}
                      {ex.suggestNote && !suggestIsMine ? <Text style={[s.tiny, s.center, { color: c.muted }]}>{ex.suggestNote}</Text> : null}
                      {/* 바벨 큰 운동의 워밍업 계단 — 첫 세트 전에만(추천 무게의 50 · 70 · 85%) */}
                      {ex.warmupNote && !suggestIsMine && mine.length === 0 ? <Text style={[s.tiny, s.center, { color: c.muted }]}>{ex.warmupNote}</Text> : null}
                    </View>
                  ) : ex.last ? (
                    <Press onPress={fillLast} accessibilityRole="button" style={s.fillBtn}>
                      <Text style={[s.smallBold, { color: c.link }]}>↺ 지난번 그대로 담기</Text>
                    </Press>
                  ) : null
                ) : null}

                {/* 서버를 기다리지 않는다 — 폰에 담는 순간 끝난다 */}
                {/* 큰 단추 줄 맨 끝에 코치 버튼 칸 — 동그라미가 단추 오른쪽에 선다(좁으면 단추 오른쪽 위, 코치를 못 쓰면 칸 없음) */}
                <View style={s.bigRow}>
                  <Pressable
                    onPress={() => tapOnce(targetMet && !allDone ? nextExercise : allDone ? openFinish : save)}
                    disabled={allDone && ending}
                    accessibilityRole="button"
                    style={({ pressed }) => [s.big, { flex: 1, height: pad && short ? 64 : 72, backgroundColor: c.action, opacity: pressed ? 0.85 : 1 }]}
                  >
                    <Text numberOfLines={1} style={[TYPE.button, { color: c.onAction, paddingHorizontal: SPACE.side }]}>
                      {editIndex >= 0
                        ? `✎ ${editIndex + 1}세트 고치기`
                        : allDone
                          ? '운동 마치기'
                          : targetMet
                            ? `다음 운동 · ${list[at + 1]?.title ?? ''}`
                            : `✓ ${mine.length + 1}세트 완료`}
                    </Text>
                  </Pressable>
                  <DockRowSlot left={barSide} right={barSide} minRow={220} />
                </View>
                {targetMet ? (
                  <Press
                    onPress={() => setExtra((prev) => new Set(prev).add(ex.id))}
                    accessibilityRole="button"
                    style={[s.fillBtn, { alignSelf: 'center' }]}
                  >
                    <Text style={[s.smallBold, { color: c.link }]}>＋ 세트 더 하기</Text>
                  </Press>
                ) : null}
              </>
            )}

            {/* 숫자판이 열려 있으면 운동 이동은 감춘다 — 지금 할 일은 숫자 넣기다 */}
            {!pad ? (
              <View style={s.navRow}>
                <Press
                  onPress={() => goTo(at - 1)}
                  disabled={at === 0}
                  accessibilityRole="button"
                  style={[s.nav, { backgroundColor: c.chip, opacity: at === 0 ? 0.3 : 1 }]}
                >
                  <Text style={[s.smallBold, { color: c.ink }]}>‹ 이전 운동</Text>
                </Press>
                <Press
                  onPress={() => goTo(at + 1)}
                  disabled={nextTitle == null}
                  accessibilityRole="button"
                  style={[s.nav, { backgroundColor: c.chip, opacity: nextTitle == null ? 0.3 : 1 }]}
                >
                  {/* 다음이 무엇인지 이름까지 — 목록을 안 열어도 보이게 */}
                  <Text numberOfLines={1} style={[s.smallBold, { color: c.ink }]}>
                    {nextTitle ? `다음 · ${nextTitle} ›` : '다음 운동 ›'}
                  </Text>
                </Press>
              </View>
            ) : null}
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
        /* 폰에만 있는 세트까지 센다 — 서버는 아직 모르는 세트다 */
        mode={mine.length > 0 ? 'add' : 'replace'}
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
          {/* 세트를 남긴 운동이면 [추가] — 하던 운동은 두고 바로 뒤에 더한다 */}
          <MenuRow
            icon={mine.length > 0 ? 'plus' : 'arrow-left-right'}
            label={mine.length > 0 ? '운동 추가' : '운동 바꾸기'}
            onPress={() => {
              setMenu(false);
              openSheet('swap');
            }}
            c={c}
          />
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
            icon="list"
            label="오늘 운동 목록"
            onPress={() => {
              setMenu(false);
              openSheet('list');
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

function MenuRow({ icon, label, onPress, c }: { icon: 'star' | 'plus' | 'arrow-left-right' | 'list' | 'circle-check' | 'target'; label: string; onPress: () => void; c: Palette }) {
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  listPill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center' },
  segments: { flexDirection: 'row', gap: 3, marginTop: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  endPill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center' },
  banner: { paddingHorizontal: 16, paddingVertical: 8 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 2 },
  title: { ...TYPE.section, flex: 1, paddingTop: 4 },
  chipBtn: { marginTop: 4, minHeight: 40, borderRadius: 20, paddingHorizontal: 12, justifyContent: 'center' },
  optional: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  tag: { fontSize: 13, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  textBtn: { minHeight: 40, paddingHorizontal: 8, justifyContent: 'center' },
  formRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  formBtn: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  formBox: { ...SURFACE.inset, marginTop: 8 },
  empty: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, fontSize: 15, overflow: 'hidden' },
  setList: { borderRadius: 16, overflow: 'hidden' },
  setRow: { flexDirection: 'row', alignItems: 'center' },
  setMain: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingVertical: 8 },
  setNo: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  setText: { flex: 1, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  /* 세트 줄의 첫 줄(무게 × 횟수) — 밑에 밴드 · 기구 이름 줄이 붙을 수 있어 세로 칸 안에 둔다 */
  setLine: { fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  held: { paddingLeft: 48, paddingRight: 8, paddingBottom: 8, gap: 2 },
  badge: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  bottom: { paddingHorizontal: 12, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  error: { fontSize: 13, textAlign: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  step: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 26 },
  field: { flex: 1, height: 56, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fieldValue: { fontSize: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  padBox: { borderRadius: 16, padding: 6, gap: 6 },
  padOk: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  editing: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingLeft: 14, paddingRight: 4 },
  fillBtn: { alignSelf: 'center', minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  big: { borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  bigRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  navRow: { flexDirection: 'row', gap: 8 },
  nav: { flex: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 13, lineHeight: 18 },
  smallBold: { fontSize: 13, fontWeight: '600' },
  tiny: { fontSize: 11 },
  tinyBold: { fontSize: 11, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  bodyBold: { fontSize: 15, fontWeight: '600' },
  center: { textAlign: 'center' },
});
