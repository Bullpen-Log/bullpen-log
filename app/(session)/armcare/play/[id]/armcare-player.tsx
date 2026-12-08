'use client';

import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { goBack } from '@/components/back-link';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  X,
} from '@/components/icon';
import { LibraryVideo } from '@/components/library-video';
import { useWakeLock } from '@/components/use-wake-lock';
import { markExerciseDone, refreshTrainingLists } from '@/app/actions/exercise-log';
import { checkId, checkOutbox } from '@/lib/armcare/check-outbox';
import { formatSeconds } from '@/lib/exercise-meta';
import { REST_CLOCK_LIMIT_SECONDS } from '@/lib/workout/rest';
import {
  DescriptionText,
  MethodNote,
  useExerciseDescription,
  type ArmcareExerciseView,
} from '@/app/(app)/training/armcare-media';
import { useAlarm } from '@/components/use-alarm';
import { nativeCancelAlarm, nativeScheduleAlarm } from '@/lib/native-bridge';
import { RehabSessionCheck, type RehabCheckInitial } from './rehab-check';
import type { ArmcareSwapRequest } from '@/lib/armcare/swap';
import { ArmcareSwapSheet } from './swap-sheet';

/** 따라 할 운동 하나 — 서버(page.tsx)가 만들어 넘긴다 */
export type PlayerItem = {
  exercise: ArmcareExerciseView;
  /** 이 루틴에서 할 세트 */
  sets: number;
  reps: number | null;
  holdSeconds: number | null;
  /** 세트 사이 쉬는 시간(초) */
  restSeconds: number;
  perSide: boolean;
  /** 그날 이미 체크한 운동 */
  doneBefore: boolean;
  /** 지금 몸 상태에는 권하지 않는 운동 — 루틴 목록과 같은 규칙(lib/armcare/today.ts) */
  unsafe: boolean;
  /** 자동 루틴에서 바꿀 수 있는 암케어 운동. */
  replaceable?: boolean;
  /** 이름 밑 한마디 — 재활 운동의 '가볍게' · '아프지 않은 높이까지'(재활 2편). 없으면 안 그린다 */
  note?: string | null;
  /** 짝 운동의 앞 · 뒤 — 앱 따라 하기가 한 세트씩 번갈아 한다(native/src/armcare/run-state.ts). 웹은 차례대로 */
  pair?: 'first' | 'second';
};

type Clock = { kind: 'hold' | 'rest'; endsAt: number; total: number };

type State = {
  index: number;
  /** 운동마다 한 세트 수 */
  sets: number[];
  /** 운동마다 다 했는가 */
  done: boolean[];
  /** 좌우 각각 버티는 운동에서 지금 버틸 쪽 — 0 한쪽, 1 반대쪽 */
  side: 0 | 1;
  clock: Clock | null;
  finished: boolean;
  /** 방금 마친 운동 — 잠깐 '완료'를 띄운다 */
  justDone: { index: number; at: number } | null;
};

type Action =
  | { type: 'hold'; at: number }
  | { type: 'set'; at: number }
  /* 시계가 다 돌았거나 [다 버텼어요]·[쉬기 건너뛰기]를 눌렀다 — 어느 시계인지 함께 */
  | { type: 'clock-end'; clock: Clock; at: number }
  | { type: 'go'; index: number }
  | { type: 'finish' }
  | { type: 'toast-end'; justDone: State['justDone'] };

/**
 * 좌우 각각 버티는 운동 — 한 세트에 한쪽씩 두 번 버틴다.
 * 암케어 버티기 운동 14개 중 12개가 그렇다(2026-09-26 기준).
 */
const twoSides = (it: PlayerItem) => it.perSide && it.holdSeconds != null;

/** 아직 안 한 다음 운동 — 없으면 null */
function nextUndone(done: boolean[], from: number): number | null {
  for (let k = 1; k <= done.length; k++) {
    const i = (from + k) % done.length;
    if (!done[i]) return i;
  }
  return null;
}

function reduce(s: State, a: Action, items: PlayerItem[]): State {
  switch (a.type) {
    case 'hold': {
      const secs = items[s.index].holdSeconds ?? 0;
      return { ...s, clock: { kind: 'hold', endsAt: a.at + secs * 1000, total: secs } };
    }
    case 'set': {
      const i = s.index;
      /* 한쪽을 버텼다 — 세트는 반대쪽까지 해야 끝난다 */
      if (twoSides(items[i]) && s.side === 0) return { ...s, side: 1, clock: null };
      const sets = s.sets.map((n, k) => (k === i ? n + 1 : n));
      if (sets[i] < items[i].sets) {
        /* 아직 세트가 남았다 — 쉬는 시계. 운동 화면처럼 10분에서 자른다 */
        const secs = Math.min(items[i].restSeconds, REST_CLOCK_LIMIT_SECONDS);
        return {
          ...s,
          sets,
          side: 0,
          clock:
            secs > 0 ? { kind: 'rest', endsAt: a.at + secs * 1000, total: secs } : null,
        };
      }
      /* 이 운동을 마쳤다 — 안 한 다음 운동으로. 체크는 아래 effect 가 남긴다 */
      const done = s.done.map((d, k) => (k === i ? true : d));
      const next = nextUndone(done, i);
      const justDone = { index: i, at: a.at };
      return next == null
        ? { ...s, sets, done, side: 0, clock: null, finished: true, justDone }
        : { ...s, sets, done, side: 0, clock: null, index: next, justDone };
    }
    case 'clock-end':
      /*
       * 시계가 끝나는 순간 단추도 눌렀으면 둘 다 들어온다. 먼저 온 것이 시계를 바꿔
       * 두므로, 뒤에 온 것은 여기서 버린다 — 한 세트를 두 번 세지 않게.
       */
      if (s.clock !== a.clock) return s;
      return a.clock.kind === 'hold'
        ? reduce(s, { type: 'set', at: a.at }, items)
        : { ...s, clock: null };
    case 'go':
      return { ...s, index: a.index, side: 0, clock: null };
    case 'finish':
      return { ...s, clock: null, finished: true };
    case 'toast-end':
      return s.justDone === a.justDone ? { ...s, justDone: null } : s;
  }
}

function initState(list: PlayerItem[]): State {
  const done = list.map((it) => it.doneBefore);
  const first = done.findIndex((d) => !d);
  return {
    index: first === -1 ? 0 : first,
    sets: list.map((it) => (it.doneBefore ? it.sets : 0)),
    done,
    side: 0,
    clock: null,
    finished: list.length > 0 && first === -1,
    justDone: null,
  };
}

/** 버티기 · 쉬기 시계의 앱 알림 이름 — 같은 이름으로 걸면 앞의 것을 바꾼다(lib/native-bridge.ts) */
const CLOCK_ALARM_ID = 'armcare-clock';

/** 이만큼 아무것도 안 누르면 화면 잠금을 놓는다 — 운동 화면이 쉬는 시계를 거두는 10분 */
const IDLE_MS = REST_CLOCK_LIMIT_SECONDS * 1000;

/**
 * 루틴 따라하기 — 운동 하나씩 크게, 세트와 버티기·쉬기 시계를 대신 세 준다.
 *
 * 2026-09-26 사용자분과 정한 품질 올리기의 둘째 — 목록을 읽지 않고 따라만 하면 되게.
 * 맞춤 루틴과 내 루틴이 함께 쓴다(page.tsx). 운동의 마지막 세트를 마치면 그 운동을
 * 체크하고(markExerciseDone — 루틴 목록의 체크와 같은 기록), 안 한 다음 운동으로 넘어간다.
 * 이미 체크한 운동은 건너뛴다.
 *
 * 버티는 운동은 [버티기 시작]을 누르면 시계가 세고 끝나면 진동·소리로 알린다. 세트
 * 사이는 운동에 적힌 휴식만큼 쉬는 시계가 돈다 — 건너뛸 수 있다.
 *
 * 화면이 꺼지지 않게 잡아 두되, 10분 동안 아무것도 안 누르면 놓는다(운동 화면과 같은 규칙).
 */
export function ArmcarePlayer({
  title,
  backHref,
  dateKey,
  notice,
  items: initialItems,
  replacePlanIds,
  rehabCheck = null,
}: {
  title: string;
  backHref: string;
  /** 이 루틴의 날(YYYY-MM-DD) — 체크를 이 날에 남긴다(자정을 넘겨도) */
  dateKey: string;
  /** 위에 한 번 알릴 것 — 만든 뒤 바뀐 몸 상태, 통증을 남긴 날 */
  notice: string | null;
  items: PlayerItem[];
  replacePlanIds?: string[];
  /**
   * 재활 따라하기(/armcare/play/rehab)면 끝에 3문항을 묻는다(재활 2편 — rehab-check.tsx). 이미 남긴 답이 있으면
   * initial 로 미리 골라 둔다. 맞춤 · 내 루틴은 null.
   */
  rehabCheck?: { initial: RehabCheckInitial } | null;
}) {
  /*
   * 목록은 이 화면에서 확인한 교체만 반영한다. 서버에서 다시 그려질 때(마친 목록을
   * 새로 그릴 때 등) 새 items 가 오는데, 진행 상태(몇 번째 · 몇 세트)는 처음 목록의 차례를
   * 가리킨다. 그 사이 목록이 바뀌면(다른 기기에서 운동을 뺐다 등) 없는 운동을 읽다 오류가
   * 나거나 다른 운동이 체크됐다(2026-09-26 검토).
   */
  const [items, setItems] = useState(initialItems);
  const [planIds, setPlanIds] = useState(replacePlanIds);
  const [swapRequest, setSwapRequest] = useState<ArmcareSwapRequest | null>(null);
  const [state, dispatch] = useReducer(
    (s: State, a: Action) => reduce(s, a, items),
    items,
    initState
  );
  /*
   * 큰 단추는 운동이 바뀌어도 같은 자리라, 마지막 '세트 끝'을 두 번 누르면 둘째 탭이 다음 운동의 1세트로 들어갔다
   * (2026-10-16). 0.45초 안의 둘째 탭은 버린다 — 한 세트를 그보다 빨리 하는 일은 없다.
   */
  const lastTap = useRef(0);
  const tap = (a: Action) => {
    const now = Date.now();
    if (swapRequest || now - lastTap.current < 450) return;
    lastTap.current = now;
    dispatch(a);
  };
  const { arm, ring } = useAlarm();

  /* 10분 동안 안 누르면 화면 잠금을 놓는다 */
  const lastTouch = useRef(0);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    lastTouch.current = Date.now();
    const id = setInterval(() => {
      setIdle(Date.now() - lastTouch.current > IDLE_MS);
    }, 30_000);
    return () => clearInterval(id);
  }, []);
  useWakeLock(!idle && !state.finished);

  /*
   * 체크 — 마친 운동을 기록에 남긴다. 먼저 폰에 담고(lib/armcare/check-outbox.ts) 뒤에서
   * 하나씩 보낸다. 한 운동은 한 번만 담는다(queued).
   *
   * 신호가 끊겨 못 보낸 것은 폰에 남아 다시 보낸다 — 다음 운동을 마칠 때, 신호가 돌아올
   * 때, 앱으로 돌아올 때, 15초마다, [다시 보내기]를 누를 때. 따라하기를 닫아도 암케어
   * 목록을 열면 이어서 보낸다(training/pending-checks.tsx). 예전에는 보내다 끊기면 그
   * 오류가 화면 전체로 번졌고(2026-09-26 검토), 못 보낸 것을 메모리에만 들고 있어 나가면
   * 말없이 사라졌다(2026-09-27 검토).
   *
   * 보내는 동작은 이 화면을 다시 그리지 않는다(markExerciseDone). 목록·홈은 다 마치면
   * 한 번 새로 그린다(아래 refreshTrainingLists).
   */
  const pending = useSyncExternalStore(
    checkOutbox.subscribe,
    checkOutbox.snapshot,
    checkOutbox.serverSnapshot
  );
  const queued = useRef(new Set<string>());
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());
  /* 서버가 받지 않은 것(지운 운동 등) — 다시 보내도 안 되므로 폰에서 빼고 알린다 */
  const [refused, setRefused] = useState<{ ids: string[]; message: string } | null>(null);
  const [offline, setOffline] = useState(false);

  const flush = useCallback(async () => {
    const outcome = await checkOutbox.drain(
      () => true,
      (p) => markExerciseDone(p.exerciseId, p.dateKey),
      (p, res) => {
        const id = checkId(p);
        if ('error' in res) {
          setRefused((r) => ({
            ids: [...(r?.ids ?? []).filter((x) => x !== id), id],
            message: res.error,
          }));
        } else {
          setSaved((prev) => new Set(prev).add(id));
        }
      },
      /* 화면 이동 같은 Next.js 자체 신호(로그인이 풀려 옮겨 가기 등)는 그대로 넘긴다 */
      unstable_rethrow
    );
    if (outcome === 'offline') setOffline(true);
    else if (outcome === 'done') setOffline(false);
  }, []);

  useEffect(() => {
    let added = false;
    items.forEach((it, i) => {
      const id = it.exercise.id;
      if (!state.done[i] || it.doneBefore || queued.current.has(id)) return;
      queued.current.add(id);
      checkOutbox.add({ exerciseId: id, dateKey, recordedAt: new Date().toISOString() });
      added = true;
    });
    if (added) void flush();
  }, [items, state.done, dateKey, flush]);

  /* 다시 보내는 때 — 신호가 돌아올 때, 앱으로 돌아올 때, 15초마다, 처음 열 때(지난번 것) */
  useEffect(() => {
    const kick = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === 'visible') kick();
    };
    window.addEventListener('online', kick);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(kick, 15_000);
    kick();
    return () => {
      window.removeEventListener('online', kick);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [flush]);

  /* 이 루틴에서 새로 마친 운동 — 남았는지(saved) · 못 받았는지(refused) · 아직인지 */
  const newlyDone = items
    .filter((it, i) => state.done[i] && !it.doneBefore)
    .map((it) => checkId({ exerciseId: it.exercise.id, dateKey }));
  const refusedHere = newlyDone.filter((id) => refused?.ids.includes(id));
  const unsaved = newlyDone.filter((id) => !saved.has(id) && !refusedHere.includes(id));
  const waiting = pending.filter((p) => newlyDone.includes(checkId(p))).length;

  /*
   * 다 마쳤고 체크가 모두 남았으면 목록·홈을 한 번 새로 그리게 한다. 체크는 화면을 다시
   * 그리지 않고 남겼으므로, 이것이 없으면 뒤로 가기로 돌아간 목록이 체크 전 모습일 수 있다.
   */
  const refreshed = useRef(false);
  const settled = state.finished && newlyDone.length > 0 && unsaved.length === 0;
  useEffect(() => {
    if (!settled || refreshed.current) return;
    refreshed.current = true;
    refreshTrainingLists().catch(() => {});
  }, [settled]);

  /*
   * 시계 — 끝나는 순간에 한 번. 버티기가 끝나면 세트를(좌우 각각이면 한쪽을) 마친다.
   *
   * 아이폰은 화면이 꺼지거나 앱을 벗어난 동안 타이머가 멈춰, 돌아오면 화면 숫자(벽시계)는 0:00 인데 남은 만큼 더 기다린
   * 뒤에야 끝났다. 화면으로 돌아올 때 벽시계로 한 번 더 본다.
   */
  useEffect(() => {
    const clock = state.clock;
    if (!clock) return;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      ring(clock.kind);
      dispatch({ type: 'clock-end', clock, at: Date.now() });
    };
    const id = setTimeout(end, Math.max(0, clock.endsAt - Date.now()));
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() >= clock.endsAt) end();
    };
    document.addEventListener('visibilitychange', onVisible);
    /*
     * 아이폰 앱이면 끝날 시각에 알림도 걸어 둔다 — 폰을 잠그거나 다른 앱에 가 있으면 위 시계 · 소리가 멈춰, 버티기 ·
     * 쉬기가 끝나도 조용했다(2026-10-03 점검). 시계가 바뀌거나(끝남 · 건너뛰기 · 다른 운동) 화면을 나가면 거둔다.
     * 앱이 앞에 떠 있는 동안에는 알림이 안 뜨고 위 소리가 알린다. 사파리 · PC 에서는 아무 일도 안 한다.
     */
    nativeScheduleAlarm(
      CLOCK_ALARM_ID,
      clock.endsAt,
      clock.kind === 'hold' ? '버티기 끝' : '쉬는 시간 끝',
      clock.kind === 'hold'
        ? '다 버텼어요. 돌아와서 이어 가요'
        : '다음 세트를 시작할 차례예요'
    );
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', onVisible);
      nativeCancelAlarm(CLOCK_ALARM_ID);
    };
  }, [state.clock, ring]);

  /*
   * 운동이 바뀌면 맨 위(영상 · 이름)부터 — 자세 설명을 읽느라 내려가 있던 자리에 다음
   * 운동이 뜨면, 무엇을 할 차례인지가 화면 밖에 있다. 운동 화면(/workout/run)과 같다.
   */
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [state.index]);

  /* 완료 알림은 잠깐만 */
  useEffect(() => {
    const justDone = state.justDone;
    if (!justDone) return;
    const id = setTimeout(() => dispatch({ type: 'toast-end', justDone }), 1800);
    return () => clearTimeout(id);
  }, [state.justDone]);

  const touch = () => {
    lastTouch.current = Date.now();
    if (idle) setIdle(false);
  };

  const shell = { title, backHref, items, state, onTouch: touch, onPress: arm };
  /* 신호가 없어 폰에 남은 체크 수 — 보내는 중이면 세지 않는다 */
  const unsent = offline ? waiting : 0;
  const resend = () => void flush();
  const notSaved = (
    <>
      {unsent > 0 && <Unsent count={unsent} onRetry={resend} />}
      {refusedHere.length > 0 && refused && (
        <p className="rounded-xl border border-danger-line bg-danger-bg px-3.5 py-2.5 text-footnote leading-relaxed break-keep text-danger">
          체크 {refusedHere.length}개를 남기지 못했어요. {refused.message}
        </p>
      )}
    </>
  );

  if (items.length === 0) {
    return (
      <Shell {...shell}>
        <p className="px-5 py-16 text-center text-sm text-muted">
          따라 할 운동이 없어요.
        </p>
      </Shell>
    );
  }

  if (state.finished) {
    const count = state.done.filter(Boolean).length;
    const all = count === items.length;
    return (
      <Shell {...shell}>
        {/* 재활은 밑에 3문항이 붙어 길어진다 — 가운데 맞춤 대신 위에서부터 굴러가게 */}
        <div
          className={
            rehabCheck
              ? 'flex-1 overflow-y-auto px-5 py-8 text-center'
              : 'grid flex-1 place-items-center px-6 text-center'
          }
        >
          <div className={rehabCheck ? 'mx-auto max-w-md space-y-4' : 'space-y-4'}>
            {count > 0 && (
              <span className="finish-pop mx-auto grid h-20 w-20 place-items-center rounded-full bg-sky text-white">
                <Check className="h-10 w-10" />
              </span>
            )}
            <p className="text-heading text-2xl text-ink">
              {all ? '루틴 끝!' : '오늘은 여기까지'}
            </p>
            <p className="text-sm text-muted">
              {all
                ? `운동 ${count}개를 모두 마쳤어요`
                : `운동 ${items.length}개 중 ${count}개를 마쳤어요`}
              {count > 0 &&
                unsaved.length === 0 &&
                refusedHere.length === 0 &&
                ' · 기록에 체크됐어요'}
              {unsaved.length > 0 && unsent === 0 && ' · 기록에 남기는 중…'}
            </p>
            {notSaved}
            {rehabCheck && count > 0 && (
              <RehabSessionCheck
                dateKey={dateKey}
                settled={unsaved.length === 0}
                initial={rehabCheck.initial}
              />
            )}
            {/*
              앞으로 가는 링크(push)면 기록이 트레이닝 → 암케어 → 따라하기(완료) → 암케어로 쌓여, 암케어의 '‹ 트레이닝'이 뒤로
              가며 이 완료 화면을 다시 띄웠다(2026-10-12 사용자). 뒤로 가거나(앞이 암케어면) 갈아 끼운다(goBack).
            */}
            <BackTo
              href={backHref}
              className="inline-flex rounded-xl bg-sky px-5 py-3 text-sm font-semibold text-white hover:bg-sky-strong"
            >
              암케어로 돌아가기
            </BackTo>
          </div>
        </div>
      </Shell>
    );
  }

  const it = items[state.index];
  const ex = it.exercise;
  const doneSets = state.sets[state.index];
  const done = state.done[state.index];
  const clock = state.clock;
  /* 좌우 각각 버티는 운동이면 어느 쪽인지 붙인다 */
  const sideLabel = twoSides(it) ? (state.side === 0 ? '한쪽 ' : '반대쪽 ') : '';
  const amount =
    it.holdSeconds != null
      ? `${formatSeconds(it.holdSeconds)} 버티기`
      : it.reps != null
        ? `${it.reps}회`
        : '';
  const toast = state.justDone ? items[state.justDone.index].exercise.title : null;
  const canSwap = planIds?.includes(ex.id) && it.replaceable && !done && doneSets === 0 && state.side === 0 && !clock;

  const swapped = (replacement: PlayerItem) => {
    if (!swapRequest) return;
    const fromId = swapRequest.fromId;
    setItems((current) => current.map((row) => row.exercise.id === fromId ? replacement : row));
    setPlanIds((ids) => ids?.map((id) => id === fromId ? replacement.exercise.id : id));
    setSwapRequest(null);
  };

  return (
    <Shell {...shell}>
      <div ref={scroller} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl space-y-4 px-4 py-4">
          {notice && (
            <p className="flex items-start gap-2 rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2.5 text-footnote leading-relaxed break-keep text-warn">
              <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              {notice}
            </p>
          )}

          {/*
            운동마다 새로 그린다(key). 예전에는 영상과 자세 설명이 운동이 바뀌어도 같은
            부품으로 남아, 다음 운동으로 넘어가도 앞 운동의 영상이 돌고 설명 칸은 빈 채였다
            (2026-09-26 검토).
          */}
          <div key={ex.id} className="space-y-4">
            {ex.videoPath || ex.referenceVideoId ? (
              <LibraryVideo
                path={ex.videoPath}
                referenceVideoId={ex.referenceVideoId}
                title={ex.title}
                thumbUrl={ex.thumbUrl}
                aspectRatio={ex.aspectRatio}
              />
            ) : ex.thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ex.thumbUrl} alt="" className="w-full rounded-2xl object-cover" />
            ) : null}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-heading min-w-0 text-2xl leading-tight break-keep text-ink">
                  {ex.title}
                </h1>
                {canSwap && planIds && (
                  <button
                    type="button"
                    className="min-h-11 shrink-0 rounded-full bg-surface-2 px-3 text-sm font-semibold text-sky-strong"
                    onClick={() => setSwapRequest({ dateKey, fromId: ex.id, planIds })}
                  >
                    운동 바꾸기
                  </button>
                )}
              </div>
              <p className="text-base font-semibold text-sky-strong">
                {amount}
                {it.perSide && ' · 좌우 각각'} · {it.sets}세트
              </p>
              {it.note && (
                <p className="text-sm font-semibold break-keep text-ink/80">
                  {it.note}
                </p>
              )}
              <SetDots total={it.sets} done={doneSets} />
              {it.unsafe && !done && (
                <p className="flex items-start gap-1.5 pt-1 text-footnote leading-relaxed break-keep text-warn">
                  <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  지금 몸 상태에는 권하지 않는 운동이에요. 건너뛰어도 돼요.
                </p>
              )}
            </div>

            <HowTo exercise={ex} />
          </div>
          {notSaved}
        </div>
      </div>

      {swapRequest && (
        <ArmcareSwapSheet request={swapRequest} title={ex.title} onDone={swapped} onClose={() => setSwapRequest(null)} />
      )}

      {/* 누르는 막대 — 엄지가 닿는 아래에 */}
      <div className="border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xl space-y-2.5">
          {toast && (
            <p
              key={state.justDone?.at}
              role="status"
              className="finish-pop text-center text-sm font-semibold text-sky-strong"
            >
              ✓ {toast} 완료
            </p>
          )}
          {clock ? (
            <div className="space-y-2">
              <Countdown
                key={clock.endsAt}
                clock={clock}
                label={clock.kind === 'hold' ? `${sideLabel}버티는 중` : '쉬는 중'}
              />
              <button
                type="button"
                onClick={() => tap({ type: 'clock-end', clock, at: Date.now() })}
                className="w-full rounded-xl border border-line-strong py-3 text-sm font-semibold text-ink hover:border-sky"
              >
                {clock.kind === 'hold' ? '다 버텼어요' : '쉬기 건너뛰기'}
              </button>
            </div>
          ) : done ? (
            <p className="py-3 text-center text-sm font-semibold text-sky-strong">
              ✓ 오늘 이미 한 운동이에요
            </p>
          ) : it.holdSeconds != null ? (
            <button
              type="button"
              onClick={() => tap({ type: 'hold', at: Date.now() })}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky py-4 text-base font-bold text-white hover:bg-sky-strong"
            >
              <Play className="h-5 w-5" /> {sideLabel}
              {formatSeconds(it.holdSeconds)} 버티기 시작 ({doneSets + 1}/{it.sets})
            </button>
          ) : (
            <button
              type="button"
              onClick={() => tap({ type: 'set', at: Date.now() })}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky py-4 text-base font-bold text-white hover:bg-sky-strong"
            >
              <Check className="h-5 w-5" /> 세트 끝 ({doneSets + 1}/
              {it.sets})
            </button>
          )}

          {/* 손가락 크기(48px) — 28px 라 큰 단추를 누르려다 밑의 '끝내기'가 눌리곤 했다. 큰 단추와 사이도 띄운다 */}
          <div className="mt-2 flex items-center justify-between text-sm font-semibold text-muted">
            <button
              type="button"
              disabled={state.index === 0}
              onClick={() => dispatch({ type: 'go', index: state.index - 1 })}
              className="-mx-2 inline-flex min-h-12 items-center gap-1 rounded-lg px-2 active:bg-surface-2 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" /> 이전
            </button>
            {state.index < items.length - 1 ? (
              <button
                type="button"
                onClick={() => dispatch({ type: 'go', index: state.index + 1 })}
                className="-mx-2 inline-flex min-h-12 items-center gap-1 rounded-lg px-2 active:bg-surface-2"
              >
                다음 <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => dispatch({ type: 'finish' })}
                className="-mx-2 inline-flex min-h-12 items-center gap-1 rounded-lg px-2 active:bg-surface-2"
              >
                끝내기 <Check className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}

/** 머리글 — 닫기 · 제목 · 몇 번째 · 운동마다 한 칸짜리 진행 막대 */
function Shell({
  title,
  backHref,
  items,
  state,
  onTouch,
  onPress,
  children,
}: {
  title: string;
  backHref: string;
  items: PlayerItem[];
  state: State;
  /** 화면을 만졌다 — 화면 잠금을 다시 잡는다 */
  onTouch: () => void;
  /** 무엇이든 눌렀다 — 끝 알림 소리를 깨워 둔다(누른 순간에만 깨울 수 있다) */
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col" onPointerDown={onTouch} onClickCapture={onPress}>
      <header className="border-b border-line bg-surface px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <BackTo
            href={backHref}
            aria-label="따라하기 닫기"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </BackTo>
          <p className="min-w-0 flex-1 truncate text-subhead font-bold text-ink">
            {title}
          </p>
          {items.length > 0 && (
            <span className="shrink-0 text-sm font-semibold text-muted tabular-nums">
              {Math.min(state.index + 1, items.length)} / {items.length}
            </span>
          )}
        </div>
        {items.length > 0 && (
          <div className="mx-auto mt-2.5 flex max-w-xl gap-1" aria-hidden>
            {items.map((item, i) => (
              <span
                key={item.exercise.id}
                className={`h-1.5 flex-1 rounded-full ${
                  state.done[i]
                    ? 'bg-sky'
                    : i === state.index && !state.finished
                      ? 'bg-sky/40'
                      : 'bg-surface-2'
                }`}
              />
            ))}
          </div>
        )}
      </header>
      {children}
    </div>
  );
}

/** 남은 시간 '0:45' */
const clockText = (secs: number) =>
  `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

/**
 * 버티기 · 쉬기 시계 — 남은 시간과 막대.
 *
 * 스스로 초를 센다. 예전에는 화면 전체가 0.2초마다 다시 그려졌고, 시계가 새로 시작하는
 * 순간에는 지난 시각으로 남은 시간을 셈해 45초 쉬기가 잠깐 '3:45'로 보였다(2026-09-26
 * 검토). 시계마다 새로 만들어(key) 시작하는 그 순간의 시각부터 센다.
 */
function Countdown({ clock, label }: { clock: Clock; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((clock.endsAt - now) / 1000));
  return (
    <>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-muted">{label}</span>
        <span className="text-numeric text-4xl tabular-nums text-ink">{clockText(left)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full rounded-full motion-safe:transition-[width] duration-200 ${
            clock.kind === 'hold' ? 'bg-sky' : 'bg-line-strong'
          }`}
          style={{ width: `${clock.total ? (left / clock.total) * 100 : 0}%` }}
        />
      </div>
    </>
  );
}

/** 신호가 없어 못 남긴 체크 — 몇 개인지와 [다시 보내기]. 폰에 담아 뒀다 저절로도 보낸다 */
function Unsent({ count, onRetry }: { count: number; onRetry: () => void }) {
  return (
    <p className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2.5 text-footnote leading-relaxed break-keep text-warn">
      인터넷이 끊겨 체크 {count}개를 아직 못 남겼어요. 폰에 담아 뒀다가 신호가 돌아오면
      보내요.{' '}
      <button type="button" onClick={onRetry} className="font-semibold text-sky-strong">
        다시 보내기
      </button>
    </p>
  );
}

function SetDots({ total, done }: { total: number; done: number }) {
  return (
    <span className="flex gap-1.5" aria-label={`${total}세트 중 ${done}세트`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-2.5 w-2.5 rounded-full ${i < done ? 'bg-sky' : 'bg-line-strong'}`}
        />
      ))}
    </span>
  );
}

/**
 * 자세 설명 — 펼쳐야 받아 온다(글이 길어 처음부터 펼치지 않는다). 리바운드처럼 방식이
 * 붙은 운동이면 그 방식의 설명도 함께(MethodNote). 받는 법은 '자세·영상 보기'와 같다
 * (armcare-media.tsx 의 useExerciseDescription).
 */
function HowTo({ exercise }: { exercise: ArmcareExerciseView }) {
  const desc = useExerciseDescription(exercise.id);
  return (
    <details
      className="group rounded-xl bg-surface-2 px-3.5 py-2.5"
      onToggle={(e) => {
        if (e.currentTarget.open) desc.load();
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-muted">
        <Info className="h-3.5 w-3.5" /> 자세 설명
      </summary>
      <div className="mt-2 space-y-3">
        <DescriptionText desc={desc} />
        <MethodNote method={exercise.method} />
      </div>
    </details>
  );
}

/** 암케어로 돌아가는 링크 — 앞으로 쌓지 않고 뒤로 가거나 갈아 끼운다(goBack). 새 탭 · 가운데 누름은 그대로 링크 */
function BackTo({
  href,
  className,
  children,
  'aria-label': ariaLabel,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  const router = useRouter();
  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        goBack(router, href);
      }}
    >
      {children}
    </Link>
  );
}
