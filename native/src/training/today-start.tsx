import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { CoachLimit } from '@/lib/coach/answers';
import { limitSummary, relatedLimits, sameLimits } from '@/lib/coach/training-limits';
import { CoachLimitNotice } from './coach-limit-notice';
import type { WorkoutKind } from '@/lib/checkin';
import { CHEST_ANCHOR, HIGH_ANCHOR, WALL } from '@/lib/report/isometric';
import { equipmentDisplayName } from '@/lib/exercise-meta';
import { findFocus, focusesFor, goalForUnchosen } from '@/lib/report/personalize';
import { WORKOUT_MINUTES_CHOICES } from '@/lib/report/theme';
import type { TodayMake, TrainingToday } from '@/lib/report/training-today-data';
import { rpc, RpcError } from '~/lib/rpc';
import { SPACE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { act } from '~/mechanics/parts';
import { showAppMenu } from '~/shell/app-dialog';
import { GlassFill, GLASS_SHADOW, GLASS_TEXT, SKY } from '~/shell/glass-fill';
import { toast } from '~/shell/toast';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useFocusRefresh } from '~/shell/tab-pager';
import { openCheckin } from '~/shell/web-nav';
import { drainOutbox, outbox, outboxOwner } from '~/workout/outbox';

/**
 * 오늘 운동을 아직 안 만든 날의 트레이닝 탭 카드 — '오늘 뭐 할까요?' 칸 넷(맞춤 · 웨이트 · 파워 · 회복, 2026-12-07 김민 시안 확정).
 * 칸을 누르면 카드가 커지며 그 밑에 고르기가 펼쳐진다(아래 창 대신 — 칸 넷이 남아 종류를 그 자리에서 바꾼다, 김민 결정). 사용자가 시작하고 앱이 운동을 채운다. 저장은 지금 있는 길 그대로: 고른 종류 · 부위는
 * day-cards.saveTrainingPrefs('오늘 하고 싶은 운동'), 만들기는 training-setup.generateAppTodayPlan(자동 맞춤 · 시간 · 장비).
 */

export type KindKey = 's' | 'w' | 'p' | 'r';
const KINDS: { key: KindKey; name: string; workout: WorkoutKind | null }[] = [
  { key: 's', name: '맞춤', workout: null },
  { key: 'w', name: '웨이트', workout: '웨이트' },
  { key: 'p', name: '파워', workout: '파워' },
  { key: 'r', name: '회복', workout: '회복' },
];
const kindOf = (k: KindKey) => KINDS.find((x) => x.key === k)!;

/* 종류마다 그라데이션(밝은 색 → 진한 색) — 두 겹 그림(굵은 선 + 옅은 채움)에 같이 쓴다 */
export const GRAD: Record<KindKey, [string, string]> = {
  s: ['#c7d2fe', '#818cf8'],
  w: ['#bae6fd', '#38bdf8'],
  p: ['#fde68a', '#f59e0b'],
  r: ['#a7f3d0', '#10b981'],
};
const SPARK = 'M28 8Q31 27 50 32Q31 37 28 56Q25 37 6 32Q25 27 28 8Z M50 4Q51 12 58 14Q51 16 50 24Q49 16 42 14Q49 12 50 4Z';
const BOLT = 'M36 5L12 36Q10 39 14 39H29L25 57Q24 61 28 58L52 27Q54 24 50 24H35L40 8Q41 3 36 5Z';
const LEAF = 'M14 52Q8 20 34 12Q50 7 56 8Q57 30 48 42Q36 58 14 52Z';
const VEIN = 'M15 51Q30 36 45 21';
const BAR = 'M23 32H41M9 24H8Q5 24 5 27V37Q5 40 8 40H9M55 24H56Q59 24 59 27V37Q59 40 56 40H55';
/* 단추 칸 색은 ~/shell/glass-fill 의 SKY 하나(트레이닝 · 암케어 · 메커니즘 같이) — 예전 이름으로도 받게 내보낸다 */
export { SKY };

export function KindIcon({ k, size = 30 }: { k: KindKey; size?: number }) {
  const id = `k${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const paint = `url(#${id})`;
  const shape = { fill: paint, fillOpacity: 0.3, stroke: paint, strokeWidth: 4.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const line = { fill: 'none', stroke: paint, strokeWidth: 4.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={GRAD[k][0]} />
          <Stop offset="1" stopColor={GRAD[k][1]} />
        </LinearGradient>
      </Defs>
      {k === 's' ? <Path d={SPARK} {...shape} /> : null}
      {k === 'p' ? <Path d={BOLT} {...shape} /> : null}
      {k === 'r' ? (
        <>
          <Path d={LEAF} {...shape} />
          <Path d={VEIN} {...line} />
        </>
      ) : null}
      {k === 'w' ? (
        <>
          <Rect x={12} y={16} width={11} height={32} rx={4} {...shape} />
          <Rect x={41} y={16} width={11} height={32} rx={4} {...shape} />
          <Path d={BAR} {...line} />
        </>
      ) : null}
    </Svg>
  );
}

/*
 * 카드 높이가 바뀔 때 — 카드와 그 밑(암케어 · 메커니즘 · 프로그램)이 같은 움직임으로 밀린다(training/tab.tsx 가 둘에 단다).
 * 예전 LayoutAnimation.configureNext 는 '다음 그리기 한 번'에만 걸려, 그 사이 다른 갱신(탭 새로 받기 · 다른 탭)이 먼저 그려지면 그쪽이 가져가고
 * 펼침은 움직임 없이 툭 나왔다(2026-12-09 김민 '갑자기 딱 등장할 때가 있다'). 이것은 뷰마다 붙어 늘 움직인다.
 */
/* 처음부터 바로 움직인다(ease-out) — ease-in-out 은 첫 몇 장면이 거의 안 움직여 빈 카드가 잠깐 남아 보였다 */
export const CARD_MOVE = LinearTransition.duration(280).easing(Easing.out(Easing.cubic));
/** 펼친 칸 · 안의 단계가 바뀔 때 — 카드가 늘어나는 동안 옅게 들어온다 */
const SHOW = FadeIn.duration(220).delay(40);
const HIDE = FadeOut.duration(90);

const makeOf = (r: TrainingToday): TodayMake | null => ('make' in r.body ? r.body.make : null);

/** 오늘 '하고 싶은 운동' 답(day-cards.saveTrainingPrefs 가 저장한 것). null 은 아직 안 답함 */
type Answer = NonNullable<TrainingToday['prefs']>['answer'];
/** 저장해 둔 답을 그대로 다시 보낼 칸 — 부위 열쇠는 preferredParts 맨 앞에 담겨 있다(PrefsCard 와 같은 읽기). */
const prefsInputOf = (a: Answer, date: string) => ({
  date,
  workout: a?.workout ?? null,
  parts: a?.parts.filter((p) => !findFocus(p)) ?? [],
  focus: a?.parts.map(findFocus).find((f) => f != null)?.key ?? null,
});

/** 카드 안 — 제목과 칸 넷, 그리고 시트. 만들기 재료(체크인 · 장비 · 부딪힘)는 카드가 보일 때 미리 받는다 */
export function TodayStart({
  loadButton,
  today,
  onCreated,
  onReview,
  onWeb,
  onCancel,
}: {
  today: string;
  onCreated: () => Promise<void> | void;
  onReview: () => void;
  onWeb: (href: string) => void;
  loadButton?: ReactNode;
  /** 만들어 둔 일정을 '다시 만들기'로 연 때 — 제목 줄 오른쪽 '취소'로 원래 카드로 돌아간다 */
  onCancel?: () => void;
}) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const grid = width < 360 || fontScale >= 1.3;
  const [kind, setKind] = useState<KindKey | null>(null);
  /* 한 번이라도 골랐나 — 고른 칸을 다시 눌러 접으면 맞춤으로 돌아가 켜지지 않고 아무 칸도 안 켜진다(2026-12-09 김민) */
  const [touched, setTouched] = useState(false);
  const [make, setMake] = useState<TodayMake | null>(null);
  /* 고르기 전의 답 — 만들기가 끝나지 않으면 이것으로 되돌린다(undefined 는 아직 못 받음) */
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  /* 받기가 실패했다 — 돌개만 끝없이 돌지 않게 까닭과 '다시 불러오기'(2026-12-08 점검) */
  const [loadFailed, setLoadFailed] = useState(false);
  /*
   * 만드는 중 — 칸 · 접기 · 취소를 잠근다. 예전엔 만드는 동안 다른 칸을 누르면 펼친 칸이 새로 붙고(key) 앞 만들기의 끝(되돌리기 · 닫기 · 다시 받기)이
   * 뒤 칸에 걸려 엉뚱한 일정이나 일정 둘이 생겼다. run 은 만들기 차례 — 칸을 바꾸거나 접어 바뀌었으면 늦게 끝난 만들기는 아무것도 바꾸지 않는다
   */
  const [building, setBuilding] = useState(false);
  const run = useRef(0);
  /** 만들기를 시작한다 — 돌려준 함수가 true 면 그 뒤 칸을 바꾸거나 접은 것(늦게 끝난 만들기) */
  const beginBuild = () => {
    const my = ++run.current;
    return () => run.current !== my;
  };

  /* duringBuild — 만들기가 고른 종류를 저장한 뒤 다시 받을 때. 그때 답은 아직 만들지 않은 종류라 되돌릴 값으로 안 쓴다 */
  const fetchId = useRef(0);
  const fetchMake = useCallback(
    (duringBuild = false) => {
      const id = ++fetchId.current;
      return rpc<({ ok: true } & TrainingToday) | { ok: false }>('app-training.loadAppTrainingToday').then(
        (r) => {
          const m = r.ok ? makeOf(r) : null;
          if (id !== fetchId.current) return null;
          if (m) setMake(m);
          setLoadFailed(m == null);
          if (r.ok && !duringBuild) setAnswer(r.prefs?.answer ?? null);
          return m;
        },
        () => {
          if (id === fetchId.current) setLoadFailed(true);
          return null;
        }
      );
    },
    []
  );
  useEffect(() => {
    void fetchMake();
  }, [fetchMake]);
  /* 체크인 카드 · 다른 화면에서 돌아오면 다시 받는다 — 체크인을 마쳤으면 펼친 칸이 곧바로 고르기로 바뀐다 */
  useFocusRefresh(() => void fetchMake());

  const pick = (k: KindKey) => {
    if (building) return;
    run.current++;
    void Haptics.selectionAsync();
    setTouched(true);
    /* 고른 칸을 다시 누르면 접는다 */
    if (kind === k) return setKind(null);
    setKind(k);
    /* 체크인을 막 하고 왔을 수 있다 — 열 때마다 새로 받는다(받아 둔 것은 그동안 그대로) */
    void fetchMake();
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={[st.titleRow, !onCancel && (width < 350 || fontScale >= 1.3) && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <Text style={[st.title, { color: c.ink, flexShrink: 1, flexGrow: 1 }]}>오늘 뭐 할까요?</Text>
        {onCancel ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel="다시 만들기 취소"
            accessibilityState={{ disabled: building }}
            disabled={building}
            onPress={onCancel}
            style={[st.cancel, building && { opacity: 0.45 }]}
          >
            <Text style={[st.cancelText, { color: c.muted }]}>취소</Text>
          </Press>
        ) : loadButton}
      </View>
      <View style={[st.tiles, grid && { flexWrap: 'wrap' }]}>
        {KINDS.map((k, i) => (
          <Press
            key={k.key}
            accessibilityRole="button"
            accessibilityLabel={`${k.name}, 오늘 운동 만들기`}
            onPress={() => pick(k.key)}
            disabled={building}
            accessibilityState={{ selected: kind === k.key, expanded: kind === k.key, disabled: building }}
            style={[
              st.tile,
              grid && st.tileGrid,
              building && kind !== k.key && { opacity: 0.45 },
              /* 처음엔 맞춤을 옅게 앞세우고, 고른 뒤에는 고른 칸만 — 접으면 아무 칸도 */
              (kind == null ? !touched && i === 0 : kind === k.key)
                ? { backgroundColor: withAlpha(c.link, 0.12), boxShadow: `inset 0 0 0 1.5px ${withAlpha(c.link, 0.6)}` }
                : { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.05)}` },
            ]}
          >
            <KindIcon k={k.key} size={28} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={[st.tileLabel, { color: c.ink }]}>
              {k.name}
            </Text>
          </Press>
        ))}
      </View>
      {kind ? (
        <Animated.View entering={SHOW} exiting={HIDE} style={{ gap: 16 }}>
          <View style={[st.divider, { backgroundColor: withAlpha(c.ink, 0.06) }]} />
          <StartPanel
            key={kind + (make ? '-ready' : '-loading')}
            kind={kind}
            make={make}
            updateLimits={(limits, ends) => {
              fetchId.current++;
              setMake((prev) => prev && { ...prev, coachLimits: limits, coachLimitUntil: ends });
            }}
            answer={answer}
            today={today}
            c={c}
            busy={building}
            setBusy={setBuilding}
            begin={beginBuild}
            refetch={() => fetchMake(true)}
            failed={loadFailed}
            onRetry={() => {
              setLoadFailed(false);
              void fetchMake();
            }}
            onClose={() => {
              run.current++;
              setKind(null);
            }}
            onCreated={onCreated}
            onReview={onReview}
            onWeb={onWeb}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

type Opt<T> = { value: T; label: string };
// 통증 등 몸 상태 충돌만 확인한다. 운동 기록에서 추정한 피로는 선택을 막지 않는다.
type Review = { key: string; minutes: number; reason: string };
type Warn = { title: string; sub: string; review?: Review };
const SOURCE = { s: 'custom', w: 'weight', p: 'power', r: 'recovery' } as const;

function StartPanel({
  updateLimits,
  kind,
  make,
  answer,
  today,
  c,
  busy,
  setBusy,
  begin,
  refetch,
  failed,
  onRetry,
  onClose,
  onCreated,
  onReview,
  onWeb,
}: {
  kind: KindKey;
  /** 만드는 중 — 카드(TodayStart)가 쥔다. 칸 · 접기를 같이 잠그려고 */
  busy: boolean;
  setBusy: (v: boolean) => void;
  /** 만들기 시작(TodayStart) — 돌려준 함수가 true 면 늦게 끝난 만들기 */
  begin: () => () => boolean;
  make: TodayMake | null;
  updateLimits: (limits: CoachLimit[], ends: TodayMake['coachLimitUntil']) => void;
  /** 받기가 실패했다 — 돌개 대신 까닭과 다시 불러오기 */
  failed: boolean;
  onRetry: () => void;
  answer: Answer | undefined;
  today: string;
  c: Palette;
  refetch: () => Promise<TodayMake | null>;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
  onReview: () => void;
  onWeb: (href: string) => void;
}) {
  const def = kindOf(kind);
  const previous = make?.previous?.kind === SOURCE[kind] ? make.previous : null;
  const [focus, setFocus] = useState<string | null>(() => {
    if (!previous?.focus || (kind !== 'w' && kind !== 'p')) return null;
    return focusesFor(goalForUnchosen(def.workout!)).some(f => f.key === previous.focus) ? previous.focus : null;
  });
  const [minutes, setMinutes] = useState<number | null>(() => {
    const m = previous?.minutes;
    return m && (kind === 'r' ? [45, 60] : [...WORKOUT_MINUTES_CHOICES] as number[]).includes(m) ? m : null;
  });
  const [equipOn, setEquipOn] = useState<string[] | null>(null);
  const [equipOpen, setEquipOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewTitle = useRef<React.ComponentRef<typeof Text>>(null);
  const [warn, setWarn] = useState<Warn | null>(null);

  /* 구버전 서버가 보내는 고정 환경도 선택 목록과 전송값에서 뺀다. */
  const equipment = (make?.equipment ?? []).filter(n => n !== WALL && n !== HIGH_ANCHOR && n !== CHEST_ANCHOR);
  const on = equipOn ?? (make && make.selected.length > 0 ? make.selected.filter((n) => equipment.includes(n)) : equipment);
  const equipmentSummary = !on.length ? '맨몸' : on.length === equipment.length ? '전체 선택'
    : on.length === 1 ? equipmentDisplayName(on[0]) : on.length === 2 ? on.map(equipmentDisplayName).join(' · ')
    : `${equipmentDisplayName(on[0])} 외 ${on.length - 1}개`;
  const changeGear = (next: string[]) => {
    setError(null);
    setEquipOn(next);
  };
  const focuses: Opt<string | null>[] =
    def.workout === '웨이트' || def.workout === '파워'
      ? [{ value: null, label: '자동' }, ...focusesFor(goalForUnchosen(def.workout)).map((f) => ({ value: f.key, label: f.label.replace(/^상체 (?=.)/, '') }))]
      : [];
  /* ponytail: 회복 날은 엔진이 고른 시간의 70% · 40분 상한으로 줄인다(lib/report/theme.ts RECOVERY_SHARE) — 45 → 약 30, 60 → 40. 비율이 바뀌면 같이 */
  const times: Opt<number | null>[] =
    def.workout === '회복'
      ? [
          { value: null, label: '자동' },
          { value: 45, label: '30분' },
          { value: 60, label: '40분' },
        ]
      : [{ value: null, label: '자동' }, ...WORKOUT_MINUTES_CHOICES.map((m) => ({ value: m, label: `${m}분` }))];

  /* 펼친 칸은 고른 종류가 있을 때만 붙어 있다 — 닫기는 부르는 쪽의 onClose(접기) 하나로 */
  const close = onClose;

  const limits = make?.coachLimits ?? [];
  const related = relatedLimits(limits, SOURCE[kind], focus);
  const notice = related.length ? (
    <CoachLimitNotice
      all={limits}
      day={make?.coachPeriodDay}
      ends={make?.coachLimitUntil}
      related={related}
      busy={busy}
      reload={() => { setWarn(null); onRetry(); }}
      onSaved={(next, ends) => {
        updateLimits(next, ends);
        setWarn(null);
        setError(null);
      }}
    />
  ) : null;
  const selectedTime = times.find(option => option.value === minutes)?.label;
  const build = async (checked: boolean) => {
    if (busy || !make) return;
    /* 칸을 바꿨거나 접었다 — 이 만들기의 끝은 아무것도 바꾸지 않는다 */
    const stale = begin();
    setBusy(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    /*
     * 폰에 못 보낸 세트가 있으면 먼저 보낸다 — 서버엔 세트 0개라 '운동 예정'으로 보이는 판이 다시 만들기에 지워져, 그 세트가 붙을 곳을 잃었다
     * (최종 검토 A3). 보내지 못하면 만들지 않는다. 붙든(고치거나 버릴) 세트는 사람이 정할 일이라 막지 않는다.
     */
    if (!(await sendQueuedSets())) {
      if (stale()) return;
      setBusy(false);
      return setError('아직 보내지 못한 세트가 있어요. 신호가 잡혀 보내진 뒤에 다시 만들어 주세요.');
    }
    const pickedFocus = focuses.length > 0 ? focus : null;
    /*
     * 고른 종류는 일정을 만들 때만 남긴다 — 묻는 판정이 저장된 답을 읽어 먼저 저장하지만, 묻거나 못 만들면 고르기 전 답으로 곧바로 되돌린다.
     * 예전엔 물음에서 칸을 접으면 일정 없이 그 종류만 오늘 답으로 남았다.
     */
    const before = answer;
    const undo = async () => {
      if (before === undefined) return;
      /* 안 답한 날은 '안 답함'으로(clear) — '추천대로'로 되돌리면 하지 않은 답이 남았다 */
      await act('day-cards.saveTrainingPrefs', before === null ? { date: today, workout: null, parts: [], clear: true } : prefsInputOf(before, today));
    };
    const fail = async (message: string) => {
      if (stale()) return;
      await undo();
      if (stale()) return;
      setBusy(false);
      setError(message);
    };
    const saved = await act<{ ok: true }>('day-cards.saveTrainingPrefs', { date: today, workout: def.workout, parts: [], focus: pickedFocus });
    if (stale()) return;
    if ('error' in saved) {
      setBusy(false);
      return setError(saved.error);
    }
    /* 방금 저장한 선택에 대한 몸 상태 부딪힘만 다시 확인한다. */
    if (def.workout !== '회복') {
      const m = await refetch();
      if (stale()) return;
      /* 몸 상태를 확인하지 못하면 만들지 않는다. */
      if (!m) return fail('다시 시도해 주세요.');
      if (!sameLimits(related, relatedLimits(m.coachLimits ?? [], SOURCE[kind], pickedFocus))) {
        setWarn(null);
        return fail('피해야 할 동작 설정이 바뀌었어요. 확인한 뒤 다시 만들어 주세요.');
      }
      const ask: Warn | null = !checked && m.clash
        ? { title: m.clash.reason, sub: m.clash.fallbackLabel + ' 위주로 짜요' }
        : null;
      if (ask) {
        await undo();
        if (stale()) return;
        setBusy(false);
        return setWarn(ask);
      }
    }
    const fields: [string, string][] = [
      ['mode', 'auto'],
      ['reviewPartial', '1'],
      ...(warn?.review ? [['confirmedPartial', warn.review.key] as [string, string]] : []),
      /* 직접 만든 일정 — 근력 프로그램 차례인 날이면 그날 프로그램이 비킨다(프로그램은 트레이닝 탭 줄에서, 2026-12-14 김민) */
      ['own', '1'],
      ...(minutes != null ? [['minutes', String(minutes)] as [string, string]] : []),
      ['sourceKind', SOURCE[def.key]],
      ['sourceFocus', pickedFocus ?? ''],
      ...on.map((n) => ['availableEquipment', n] as [string, string]),
    ];
    try {
      const r = await rpc<{ ok: false; error: string; review?: Review } | undefined>('training-setup.generateAppTodayPlan', fields);
      /* 만들지 못한 까닭(운동 중 등)을 답으로 돌려줄 때 */
      if (r && r.ok === false) {
        if (!r.review) return fail(r.error);
        await undo();
        if (stale()) return;
        setBusy(false);
        setEquipOpen(false);
        return setWarn({ title: minutes && selectedTime ? `목표 ${selectedTime} · 예상 약 ${r.review.minutes}분` : `예상 시간은 약 ${r.review.minutes}분이에요`, sub: r.review.reason, review: r.review });
      }
    } catch (e) {
      /* 만들기는 끝에 '/training' 으로 보낸다 — 그것이 '만들었어요'(일정 화면과 같은 판정) */
      if (!(e instanceof RpcError && e.code === 'redirect')) return fail(e instanceof Error ? e.message : '일정을 만들지 못했어요.');
      if (stale()) return;
      if (e.to !== '/training') {
        await undo();
        if (stale()) return;
        setBusy(false);
        close();
        return onWeb(e.to ?? '/login');
      }
    }
    if (stale()) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const applied = limitSummary(related);
    if (applied) toast(applied, 'info');
    await onCreated();
    if (stale()) return;
    setBusy(false);
    close();
  };

  /*
   * '체크인하고 만들기'로 체크인을 마치고 돌아오면 저절로 만들지 않는다 — 고르기(부위 · 시간 · 장비)가 펼쳐지고 [만들기]를 눌러야 만든다
   * (2026-12-09 김민 '시간 · 장비도 안 정했는데 체크인하자마자 만들어 버린다'). 펼친 칸은 그대로라 돌아오면 그 칸의 고르기가 보인다.
   */

  /* 단계(불러오는 중 → 체크인 → 묻기 → 고르기)가 바뀌면 새 단계가 옅게 들어온다 — 카드 높이는 tab.tsx 의 CARD_MOVE 가 맡는다 */
  const step = !make ? 'load' : !make.checkedIn ? 'checkin' : warn ? 'warn' : 'form';
  return (
    <Animated.View key={step} entering={step === 'load' ? undefined : SHOW}>
      {!make ? (
        <View style={st.loading}>
          {failed ? (
            <>
              <Text style={[st.failText, { color: c.muted }]}>불러오지 못했어요.</Text>
              <Press accessibilityRole="button" onPress={onRetry} style={st.retry}>
                <Text style={[st.retryText, { color: c.link }]}>다시 불러오기</Text>
              </Press>
            </>
          ) : (
            <ActivityIndicator color={c.muted} />
          )}
        </View>
      ) : !make.checkedIn ? (
        /* 체크인 전 — 단추 하나(김민 A안). 고른 칸은 펼친 채 두고 체크인 카드를 연다 — 마치고 돌아오면 고르기가 펼쳐진다 */
        <SkyButton
          label="체크인하고 만들기"
          onPress={openCheckin}
        />
      ) : warn ? (
        <View style={st.body}>
          <View style={[st.warn, { backgroundColor: withAlpha('#fbbf24', 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha('#fbbf24', 0.3)}` }]}>
            <View style={st.warnDot}>
              <Icon name="circle-alert" size={18} color="#3b2604" strokeWidth={2.6} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                ref={reviewTitle}
                onLayout={() => {
                  onReview();
                  if (reviewTitle.current) AccessibilityInfo.sendAccessibilityEvent(reviewTitle.current, 'focus');
                }}
                style={[st.warnTitle, { color: c.warn }]}
              >{warn.title}</Text>
              <Text style={[st.warnSub, { color: c.warn }]}>{warn.sub}</Text>
            </View>
          </View>
          {notice}
          <SkyButton label={busy ? '만드는 중…' : warn.review ? `약 ${warn.review.minutes}분으로 만들기` : '만들기'} busy={busy} showSpinner={false} onPress={() => void build(true)} />
          {warn.review ? (
            <Press accessibilityRole="button" disabled={busy} onPress={() => { setWarn(null); setError(null); setEquipOpen(true); }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[st.equipLabel, { flex: 0, color: c.link }]}>장비 변경</Text>
            </Press>
          ) : null}
          {error ? <Text style={[st.error, { color: c.danger }]}>{error}</Text> : null}
        </View>
      ) : (
        <View style={st.body}>
          {focuses.length > 0 ? (
            <Field label="부위" c={c}>
              <Seg c={c} options={focuses} value={focus} onChange={(v) => { setError(null); setFocus(v); }} />
            </Field>
          ) : null}
          <Field label="시간" c={c}>
            <Seg c={c} options={times} value={minutes} onChange={(v) => { setError(null); setMinutes(v); }} />
          </Field>
          {equipment.length > 0 ? (
            <View style={[st.equip, { backgroundColor: withAlpha(c.ink, 0.035), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.06)}` }]}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={`장비, ${equipmentSummary}`}
                accessibilityState={{ expanded: equipOpen }}
                onPress={() => {
                  setEquipOpen((v) => !v);
                }}
                style={st.equipRow}
              >
                <View style={[st.equipIcon, { backgroundColor: withAlpha(c.link, 0.1) }]}>
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={c.link} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M21 8l-9-5-9 5 9 5 9-5z" />
                    <Path d="M3 8v8l9 5 9-5V8" />
                    <Path d="M12 13v8" />
                  </Svg>
                </View>
                <Text style={[st.equipLabel, { color: c.ink }]}>장비</Text>
                <Text style={[st.equipValue, { color: c.muted }]}>{equipmentSummary}</Text>
                <View style={{ transform: [{ rotate: equipOpen ? '90deg' : '0deg' }] }}>
                  <Icon name="chevron-right" size={15} color={c.muted} />
                </View>
              </Press>
              {equipOpen ? (
                <Animated.View entering={SHOW} style={st.chips}>
                  <View style={{ width: '100%', flexDirection: 'row', gap: 8 }}>
                    {['전체 선택', '전체 해제'].map((label, i) => {
                      const disabled = busy || (i === 0 ? on.length === equipment.length : on.length === 0);
                      return (
                        <Press key={label} accessibilityRole="button" disabled={disabled}
                          onPress={() => changeGear(i === 0 ? equipment : [])}
                          style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: c.chip }}>
                          <Text style={[st.chipText, { color: disabled ? c.muted : c.link }]}>{label}</Text>
                        </Press>
                      );
                    })}
                  </View>
                  {equipment.map((n) => {
                    const lit = on.includes(n);
                    return (
                      <Press
                        key={n}
                        accessibilityRole="button"
                        accessibilityLabel={equipmentDisplayName(n)}
                        accessibilityState={{ selected: lit }}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          changeGear(lit ? on.filter((x) => x !== n) : [...on, n]);
                        }}
                        style={[
                          st.chip,
                          { paddingHorizontal: lit ? 14 : 23 },
                          lit
                            ? { backgroundColor: withAlpha(c.link, 0.16), boxShadow: `inset 0 0 0 1px ${withAlpha(c.link, 0.42)}` }
                            : { boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` },
                        ]}
                      >
                        {lit ? <Icon name="check" size={13} color={c.link} strokeWidth={2.8} /> : null}
                        <Text style={[st.chipText, { color: lit ? c.ink : c.muted }]}>{equipmentDisplayName(n)}</Text>
                      </Press>
                    );
                  })}
                </Animated.View>
              ) : null}
            </View>
          ) : null}
          {notice}
          <SkyButton label={busy ? '만드는 중…' : '만들기'} busy={busy} showSpinner={false} onPress={() => void build(false)} />
          {error ? <Text style={[st.error, { color: c.danger }]}>{error}</Text> : null}
        </View>
      )}
    </Animated.View>
  );
}

function Field({ label, c, children }: { label: string; c: Palette; children: ReactNode }) {
  return (
    <View style={{ gap: 9 }}>
      <Text style={[st.fieldLabel, { color: c.muted }]}>{label}</Text>
      {children}
    </View>
  );
}

/** 홈이 파인 한 줄 안의 고르기 — 고른 칸은 다른 탭 고르개처럼 밝은 회색 판(색은 단추에만). 첫 칸 '맞춤'에는 작은 반짝, '45분'은 숫자만 크게 */
function Seg<T>({ c, options, value, onChange }: { c: Palette; options: Opt<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={[st.track, { backgroundColor: c.page, boxShadow: `inset 0 1px 2px rgba(0,0,0,0.35), inset 0 0 0 1px ${withAlpha(c.ink, 0.04)}` }]}>
      {options.map((o) => {
        const sel = o.value === value;
        const color = sel ? c.ink : withAlpha(c.ink, 0.62);
        const unit = o.label.endsWith('분') ? o.label.slice(0, -1) : null;
        return (
          <Press
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: sel }}
            onPress={() => {
              void Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={[st.seg, sel && { backgroundColor: c.raised, boxShadow: c.float }]}
          >
            {o.value == null ? (
              <Svg width={11} height={11} viewBox="0 0 64 64">
                <Path d={SPARK} fill={color} stroke={color} strokeWidth={4} strokeLinejoin="round" />
              </Svg>
            ) : null}
            <Text numberOfLines={1} adjustsFontSizeToFit style={[st.segText, { color, fontWeight: sel ? '700' : '600' }]}>
              {unit ?? o.label}
              {unit ? <Text style={st.segUnit}>분</Text> : null}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/** 만들기 단추 — 옅은 하늘 그라데이션(위 빛 한 줄 · 아래 하늘 그림자). sub 는 유리 같은 둘째 단추 */
export function SkyButton({
  label,
  onPress,
  busy = false,
  showSpinner = true,
  tone = 'main',
  play = false,
  icon,
  style,
  disabled = false,
  colors,
  animateLabel = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  /** 일정 생성 후 카드가 교체될 때 로딩 뷰를 떼며 iOS에서 멈춘다. 이때는 문구만 바꾸고 잠금은 유지한다. */
  showSpinner?: boolean;
  /** 글이 바뀌면 옅게 바꿔 든다(운동 중 '3세트 완료' → '4세트 완료') — 글 · 그림이 툭 바뀌지 않게 */
  animateLabel?: boolean;
  /** 흐리게 · 누를 수 없게(운동 완료 화면 — 강도를 고르기 전) */
  disabled?: boolean;
  tone?: 'main' | 'sub';
  /** 앞에 재생 표시(운동 시작 · 이어서 하기) */
  play?: boolean;
  /** 앞에 선 그림(세트 완료 ✓ · 고치기 ✎) */
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  /** 채움 그라데이션(위 · 아래) — 안 주면 하늘색. 암케어는 보라(ARMCARE_TONE.pill) */
  colors?: readonly [string, string];
}) {
  const c = usePalette();
  const [top, bottom] = colors ?? [SKY.top, SKY.bottom];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={[
        st.button,
        disabled && { opacity: 0.45 },
        tone === 'main'
          ? { boxShadow: GLASS_SHADOW }
          : { backgroundColor: withAlpha(c.ink, 0.06), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` },
        style,
      ]}
    >
      {tone === 'main' ? <GlassFill top={top} bottom={bottom} radius={16} /> : null}
      {busy && showSpinner ? <ActivityIndicator color={tone === 'main' ? '#ffffff' : c.link} /> : null}
      {icon && !busy ? (
        <Animated.View key={animateLabel ? icon : undefined} entering={animateLabel ? FadeIn.duration(180) : undefined}>
          <Icon name={icon} size={18} color="#ffffff" strokeWidth={3} />
        </Animated.View>
      ) : null}
      {play && !busy ? (
        <View>
          <Icon name="play" size={15} color="#ffffff" fill="#ffffff" strokeWidth={0} />
        </View>
      ) : null}
      <Animated.Text
        lineBreakStrategyIOS="hangul-word"
        key={animateLabel ? label : undefined}
        entering={animateLabel ? FadeIn.duration(180) : undefined}
        style={[st.buttonText, tone === 'main' ? [GLASS_TEXT, { color: '#ffffff' }] : { color: c.link }]}
      >
        {label}
      </Animated.Text>
    </Press>
  );
}

/**
 * 주 단추 옆 ⋯ — 다시 만들기 · 삭제 · 쉬기 같은 덜 쓰는 일을 앱 동작 시트 하나로(2026-12-12 김민: 주 단추 밑 글 단추들이 너무 컸다).
 * danger 인 줄은 빨간 줄로. 시트의 줄을 누르는 것이 곧 확인이다.
 */
export function MoreButton({ label, items, disabled = false }: { label: string; items: { label: string; onPress: () => void; danger?: boolean }[]; disabled?: boolean }) {
  const c = usePalette();
  if (items.length === 0) return null;
  const open = () => {
    const danger = items.findIndex((x) => x.danger);
    showAppMenu(
      { options: [...items.map((x) => x.label), '취소'], cancelButtonIndex: items.length, destructiveButtonIndex: danger >= 0 ? danger : undefined },
      (i) => items[i]?.onPress()
    );
  };
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={open}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={[st.more, disabled && { opacity: 0.45 }, { backgroundColor: withAlpha(c.ink, 0.06), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}
    >
      <Icon name="ellipsis" size={20} color={c.muted} />
    </Press>
  );
}

const st = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cancel: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  cancelText: { fontSize: 15, fontWeight: '600' },
  tiles: { flexDirection: 'row', gap: 8 },
  /* 펼쳐도 크기가 그대로 — 예전 큰 칸(92)과 펼친 칸(74)의 가운데(2026-12-09 김민) */
  tile: { flex: 1, minWidth: 0, minHeight: 83, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 4 },
  tileGrid: { flexBasis: '46%' },
  tileLabel: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 4 },
  failText: { fontSize: 15 },
  retry: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  retryText: { fontSize: 15, fontWeight: '600' },
  body: { gap: 20 },
  divider: { height: StyleSheet.hairlineWidth * 2, marginHorizontal: -SPACE.pad },
  fieldLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  track: { flexDirection: 'row', minHeight: 44, borderRadius: 14, padding: 4, gap: 2 },
  seg: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  segText: { fontSize: 14, letterSpacing: -0.2 },
  segUnit: { fontSize: 11, opacity: 0.75 },
  equip: { borderRadius: 15, overflow: 'hidden' },
  equipRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 10, paddingRight: 14 },
  equipIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  equipLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  equipValue: { flexShrink: 1, maxWidth: '62%', textAlign: 'right', fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 12, paddingBottom: 12 },
  // 체크 아이콘 폭과 간격(18pt)을 양쪽 여백으로 나눠 해제해도 버튼 폭이 같다.
  chip: { minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  chipText: { flexShrink: 1, textAlign: 'center', fontSize: 13, fontWeight: '700' },
  more: { width: 54, minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 54, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  buttonText: { flexShrink: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  warn: { borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  warnDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#fbbf24', alignItems: 'center', justifyContent: 'center' },
  warnTitle: { fontSize: 15, fontWeight: '700' },
  warnSub: { fontSize: 13, opacity: 0.8 },
  error: { fontSize: 13 },
});

/** 지금 계정의 보낼 수 있는 세트를 다 보냈나(없으면 바로 true) — 다른 보내기가 돌고 있으면 그것이 끝나길 기다린다 */
export async function sendQueuedSets(): Promise<boolean> {
  const left = () => outbox.snapshot().some((p) => (p as { owner?: string }).owner === outboxOwner() && !p.held);
  if (!left()) return true;
  if ((await drainOutbox((p) => rpc('workout.logSet', p), () => undefined)) === 'busy') await outbox.idle();
  return !left();
}
