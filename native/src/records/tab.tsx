import { ActionButton } from '~/shell/action-button';
import { type Href } from 'expo-router';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInDown, useAnimatedRef, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecordItem } from '@/lib/records/day-records';
import { READABLE_WIDE } from '~/lib/layout';
import { usePrefs } from '~/lib/prefs';
import { RADIUS, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useFocusRefresh, useOnTabActive, useRetapTop, useTabActive } from '~/shell/tab-pager';
import { openRecordsAt, useRecordsIntent } from '~/shell/tab-intent';
import { PitchSeg } from '~/pitch/seg';
import { calendarLoading, recordsItemsOf, searchRecords, shiftMonth, workoutDetailOpen } from './model';
import { dateOfRecord, pitchLogIdOf, recordsIntent, RECORDS_PATH, resolveRecentDate, type RecordsIntent } from './intent';
import { applySavedWorkoutChecks, loadOlderMonth, reloadRecords, resetRecordsStore, useRecords } from './store';
import { loadMe } from '~/pitch/api';
import { sessionEpoch } from '~/lib/rpc';
import { RecordsDashboard } from './dash/dashboard';
import { SegmentControl } from './dash/segment';
import { loadDashPrefs, saveDashPrefs } from './dash/prefs';
import type { DashPeriod, Segment } from './dash/model';
import { useRecordsPull } from './pull-refresh';
import { RecordsHeader } from './header';
import { recordChoicesOf, workoutRouteOf, type RecordChoice } from './quick-entry';
import { PastWorkoutSheet } from './past-workout-sheet';
import { DayCard, FeedFilterBar, MonthBar, MonthCalendar, MonthDivider, RoundButton, SearchBar, TextButton, type RecordAction } from './feed';
import { dayMarks, dayOf, feedDays, feedFilterAfterIntent, monthLabel, sameDayIn, type FeedFilter, type FeedRecord } from './feed-model';
import { DayPanel } from './day';

export { RECORDS_PATH };

export const resetRecordsCache = () => resetRecordsStore();

/** 날짜를 안 준 부탁(최근 · 기록 하나)이 목록을 기다리는 동안 — 목록이 오면 그날로 */
type Waiting = Pick<RecordsIntent, 'category' | 'recordId' | 'recent'>;
type RecordsView = 'calendar' | 'stats';
type RefreshKind = 'scroll' | 'pull' | 'retry';
/** 찾기 결과에서 한 번에 그리는 날 수 — 끝에 가까워지면 이만큼씩 더 */
const PAGE = 14;
const monthIn = FadeInDown.duration(170).withInitialValues({ opacity: 0.4, transform: [{ translateY: -7 }] });

// Isolate try/finally so React Compiler can reuse the list when tab focus changes.
async function refreshRecords(
  today: string,
  view: RecordsView,
  month: string,
  setReadRevision: (update: (n: number) => number) => void,
  setRefreshing: (kind: RefreshKind | null) => void
) {
  try {
    await reloadRecords(today);
    if (view === 'calendar') await loadOlderMonth(month, true);
    setReadRevision((n) => n + 1);
  } finally {
    setRefreshing(null);
  }
}

/**
 * 기록 탭(앱 화면) — 투구 · 운동 · 암케어 · 투구 레슨 · 컨디션 기록을 한곳에서 본다.
 * 메인은 달력(2026-12-19 김민 확정 시안 8 · 9 · 14): [전체 · 투구 · 운동 · 암케어] [통계] → '12월 ‹ ›' · 찾기 · 기록 남기기 → 달력(기록한 날은 묶음 색 점).
 *   날짜를 누르면 달력 밑에 그날이 뜬다 — 컨디션 · 수면 띠와 기록마다 타일 하나(day.tsx). 타일을 누르면 상세 화면(detail.tsx).
 *   찾는 동안에는 달력 대신 찾은 날들이 카드로 선다(시안 6 · 7 의 하루 카드).
 * 다른 탭에서 연 날짜와 묶음, 기록 하나는 shell/tab-intent.ts 의 기록 탭 부탁으로 받는다.
 * 자료는 이미 남은 기록을 읽기만 한다(app.loadAppRecords). 위에 쌓인 화면에서 돌아오면 달 · 묶음 · 자리를 그대로 두고 새로 받는다.
 */
export function RecordsTab({
  sharedHeader = false,
  today,
  bottom,
  onTab,
  standalone = false,
  pitchSetup = false,
}: {
  sharedHeader?: boolean;
  today: string;
  bottom: number;
  onTab: (href: string) => void;
  /** 하단 탭에 기록이 따로 있는가(판 15 사이트 탭) — 아니면 옛 [투구 | 기록] 고르개를 보인다 */
  standalone?: boolean;
  /** 투구 첫 설정 전 — 투구 기록 남기기는 투구 탭의 첫 설정부터 */
  pitchSetup?: boolean;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const stackContent = width < 360 || fontScale >= 1.3;
  const { speed, weight } = usePrefs();
  const release = useRelease();
  const measurementsAllowed = canOpen('/velocity', release);
  const s = useRecords(today);
  const [view, setView] = useState<RecordsView>('calendar');
  /* 통계(시안 18) — 투구 · 운동 · 암케어 고르개와 기간. 마지막으로 고른 것을 계정마다 되살린다(dash/prefs) */
  const [segment, setSegment] = useState<Segment>('pitch');
  const [period, setPeriod] = useState<DashPeriod>('12w');
  const statsTouched = useRef(false);
  const statsOwner = useRef<string | null>(null);
  const [readRevision, setReadRevision] = useState(0);
  /* 달력이 보이는 달 · 고른 날(null = 오늘) */
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? today;
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  /* 목록 묶음과 통계 묶음은 따로 둔다 — 한쪽을 바꿔도 다른 쪽은 그대로 */
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [refreshing, setRefreshing] = useState<RefreshKind | null>(null);
  /*
   * 트레이닝 첫 설정 잠금(R2) — 최근 운동 줄은 지난 운동 상세를 열 수 있는 계정에만. 앱이 켤 때 이미 받는 계정 정보(loadMe, 계정마다 한 번)를 다시 쓴다.
   * 모르면(받는 중 · 실패 · 옛 서버) null — 줄을 감춘다. 출시 단계의 트레이닝 잠금(release)은 따로 본다(model.workoutDetailOpen)
   */
  const [trainingLock, setTrainingLock] = useState<{ epoch: number; locked: boolean | null } | null>(null);
  useEffect(() => {
    if (view !== 'stats') return;
    let alive = true;
    const epoch = sessionEpoch();
    void loadMe().then(
      (me) => { if (alive && epoch === sessionEpoch()) setTrainingLock({ epoch, locked: typeof me.locks?.training === 'boolean' ? me.locks.training : null }); },
      () => { if (alive && epoch === sessionEpoch()) setTrainingLock({ epoch, locked: null }); },
    );
    return () => { alive = false; };
  }, [view]);
  const detailOpen = workoutDetailOpen(release, trainingLock && trainingLock.epoch === sessionEpoch() ? trainingLock.locked : null);
  /* 마지막으로 고른 묶음 · 기간을 계정마다 한 번 되살린다 — 사람이 이미 골랐으면 덮지 않는다 */
  useEffect(() => {
    if (view !== 'stats') return;
    let alive = true;
    void loadMe().then(async (me) => {
      if (!alive || statsOwner.current === me.userId) return;
      statsOwner.current = me.userId;
      const saved = await loadDashPrefs(me.userId, today);
      if (!alive || statsTouched.current) return;
      setSegment(saved.segment);
      setPeriod(saved.period);
    }, () => undefined);
    return () => { alive = false; };
  }, [view, today]);
  const commitStats = (nextSegment: Segment, nextPeriod: DashPeriod) => {
    statsTouched.current = true;
    setSegment(nextSegment);
    setPeriod(nextPeriod);
    if (statsOwner.current) saveDashPrefs(statsOwner.current, nextSegment, nextPeriod);
  };
  /* 위 '+' 의 고르기(오늘) · 지난 운동 시트를 연 날 */
  const [menuOpen, setMenuOpen] = useState(false);
  const [barBox, setBarBox] = useState<{ bottom: number; right: number } | null>(null);
  const [pastFor, setPastFor] = useState<string | null>(null);
  const active = useTabActive();
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) {
      setView('calendar');
      setSearchOpen(false);
      setQuery('');
      setMenuOpen(false);
    }
  }
  const reduceMotion = useReducedMotion();
  const viewOpacity = useSharedValue(1);
  const viewAnimation = useAnimatedStyle(() => ({ opacity: viewOpacity.get() }));
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  /* 가리킨 기록 하나 — 그 카드로 굴려 잠시 칠한다(같은 기록도 다시 가리키면 다시 굴린다) */
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /* 자정을 넘기면(껍데기가 오늘을 다시 물음) 이번 달을 보던 사람은 새 달로 */
  const [seenToday, setSeenToday] = useState(today);
  if (seenToday !== today) {
    setSeenToday(today);
    if (month === seenToday.slice(0, 7) && picked == null) setMonth(thisMonth);
  }

  /* 저장된 기록만(RECORDS-CHRISTMAS R1) — 시작만 한 빈 운동은 줄 · 달력 점 · 찾기에 안 든다 */
  const items = useMemo(() => recordsItemsOf({ older: s.older, items: s.items, pending: s.pending }, measurementsAllowed), [measurementsAllowed, s.older, s.items, s.pending]);
  const marks = useMemo(() => dayMarks(items), [items]);

  /** 그날을 고른다 — 달력도 그 달로 */
  const goTo = (date: string) => {
    setPicked(date === today ? null : date);
    setMonth(date.slice(0, 7));
  };

  /* 날짜를 안 준 부탁의 날 — 목록이 있어야 안다. 없으면(아직 받는 중) 기다린다 */
  const dayFor = (w: Waiting, list: readonly RecordItem[] | null): string | null => {
    if (!list) return null;
    if (w.recordId) {
      const d = dateOfRecord(list, w.recordId);
      if (d) return d;
    }
    return w.recent ? resolveRecentDate(list, w.category, today) : today;
  };
  /* 기다리던 부탁의 날 — 목록이 오면 그날, 못 받았으면(받아 둔 것도 없음) 오늘 */
  const resolved = waiting ? (s.items ? dayFor(waiting, items) : s.error ? today : null) : null;
  if (waiting && resolved) {
    setWaiting(null);
    goTo(resolved);
  }

  const searching = searchOpen && query.trim().length > 0;
  const loading = calendarLoading(s, `${month}-01`, searching, waiting != null && resolved == null);
  /* 찾는 동안에만 날 카드 목록 — 평소에는 달력과 고른 날 하루 */
  const days = useMemo(() => (searching ? feedDays(searchRecords(items, query, 'all'), filter) : []), [filter, items, query, searching]);
  const day = useMemo(() => dayOf(items, selected, filter), [filter, items, selected]);
  /* 묶음 · 찾는 말이 바뀌면 처음 몇 날부터 다시 */
  const feedKey = `${filter}|${searching ? query.trim() : ''}`;
  const [seenFeed, setSeenFeed] = useState(feedKey);
  if (seenFeed !== feedKey) {
    setSeenFeed(feedKey);
    setLimit(PAGE);
  }
  const shown = days.slice(0, limit);

  const overflow = viewportHeight > 0 && contentHeight > viewportHeight + 2;
  const scrolls = refreshing === 'scroll' || (overflow && refreshing !== 'pull');
  const refresh = async (kind: RefreshKind = 'retry') => {
    if (refreshing) return;
    setRefreshing(kind);
    await refreshRecords(today, view, month, setReadRevision, setRefreshing);
  };
  const pull = useRecordsPull(!scrolls && refreshing == null, () => refresh('pull'));

  /* 최근 창보다 옛 달을 고르면 그 달만 더 받는다 — 받아 둔 달이 쓰기 뒤로 낡았거나 실패했으면 다시(낡지 않았으면 아무것도 안 함, R2) */
  useEffect(() => { void loadOlderMonth(month); }, [month, s.from]);
  /* 다른 탭 · 위에 쌓인 화면(투구 기록 · 운동 · 체크인)에서 돌아오면 새로 받는다 — 달 · 묶음 · 자리는 그대로 */
  useOnTabActive(() => void reloadRecords(today));
  useFocusRefresh(() => {
    void reloadRecords(today);
    if (view === 'calendar') void loadOlderMonth(month, true);
    setReadRevision((n) => n + 1);
  });
  const scroll = useAnimatedRef<Animated.ScrollView>();
  /* 묶음(투구 · 운동 · 암케어)을 바꾸면 맨 위부터 — 앞 묶음에서 굴린 자리에 머물지 않게 */
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [segment, filter, view, scroll]);
  useRetapTop(() => scroll.current?.scrollTo({ y: 0, animated: true }));
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    if (!reduceMotion) {
      viewOpacity.set(0.58);
      viewOpacity.set(withTiming(1, { duration: 210, easing: Easing.out(Easing.cubic) }));
    }
  }, [reduceMotion, view, viewOpacity]);

  const closeSearch = () => {
    if (searchOpen) Keyboard.dismiss();
    setSearchOpen(false);
    setQuery('');
  };
  useRecordsIntent((i, { fromSave }) => {
    setFocus(i.recordId ? { id: i.recordId } : null);
    const record = i.recordId ? items.find((r) => r.id === i.recordId) ?? null : null;
    /* 저장 뒤 돌아오기 — 달 · 자리는 그대로, 방금 남긴 줄이 고른 묶음에 가려지면 전체로 */
    if (fromSave) {
      setFilter((current) => feedFilterAfterIntent(current, i.category, record));
      return;
    }
    setView(i.view === 'stats' ? 'stats' : 'calendar');
    setExpandedRecord(i.recordId);
    setMenuOpen(false);
    closeSearch();
    if (i.view === 'stats') {
      /* '지난 운동' 같은 통계 링크는 그 묶음으로 연다(컨디션은 따로 없다) */
      if (i.category === 'pitch') setSegment('pitch');
      else if (i.category === 'training') setSegment('workout');
      setWaiting(null);
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    setFilter((current) => feedFilterAfterIntent(current, i.category, record));
    if (i.date) {
      setWaiting(null);
      goTo(i.date);
    } else if (i.recordId || i.recent) {
      const d = dayFor(i, s.items ? items : null);
      if (d) {
        setWaiting(null);
        goTo(d);
      } else setWaiting({ category: i.category, recordId: i.recordId, recent: i.recent });
    } else {
      setWaiting(null);
      goTo(today);
    }
  });

  /* 가리킨 기록 — 목록에 들어오면(저장 뒤 새로 받은 뒤일 수 있다) 그날을 고르고 그 타일을 잠시 칠한다 */
  const focusDay = focus ? items.find((r) => r.id === focus.id)?.date ?? null : null;
  const [handledFocus, setHandledFocus] = useState<typeof focus>(null);
  if (focus && handledFocus !== focus && focusDay && view === 'calendar') {
    setHandledFocus(focus);
    goTo(focusDay);
    setFlash(focus.id);
  }
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [flash]);

  const pick = (date: string) => {
    setExpandedRecord(null);
    setWaiting(null);
    setFocus(null);
    goTo(date);
  };
  const stepMonth = (dir: -1 | 1) => {
    const next = shiftMonth(month, dir);
    if (next > thisMonth) return;
    setMonth(next);
    const d = sameDayIn(next, selected, today);
    setPicked(d === today ? null : d);
    setExpandedRecord(null);
  };
  const chooseFilter = (next: FeedFilter) => {
    setFilter(next);
    setExpandedRecord(null);
    setFocus(null);
  };

  /*
   * 기록 남기기(RECORDS-HOME-QUICK-ENTRY-STATS) — 투구(오늘까지 · 첫 설정 뒤 · 열 수 있을 때)와 운동(오늘은 트레이닝 진행 화면, 어제 ~ 7일 전은 지난 운동 체크 시트).
   * 위 '+' 는 달력에서 고른 날에 남긴다(처음엔 오늘). 찾는 중 · 받는 중이면 없다. 투구는 홈과 같은 날짜별 투구 입력 · 저장 · 기록 탭 돌아오기를 그대로 쓴다.
   */
  const choicesFor = (day: string) => recordChoicesOf({
    day, today, searching, loading,
    pitchOk: !pitchSetup && canOpen('/pitch/edit', release),
    liveOk: canOpen('/training-today', release),
    pastOk: canOpen(`/training/day/${day}`, release),
  });
  const dayChoices = choicesFor(selected);
  /* 돌아올 때의 묶음 — 고른 묶음이 투구를 가리면 '투구'로 돌려받아 방금 남긴 줄이 보이게 */
  const pitchEntryHref = (date: string, id?: string, cat: 'all' | 'pitch' = filter === 'all' ? 'all' : 'pitch') => {
    const q = ['fromRecords=1', id ? `id=${encodeURIComponent(id)}` : null, searching ? null : `cat=${cat}`].filter(Boolean).join('&');
    return `/pitch/${date}?${q}`;
  };
  const runChoice = (choice: RecordChoice, day: string) => {
    setMenuOpen(false);
    if (choice === 'pitch') return pushOpen(pitchEntryHref(day) as Href);
    if (workoutRouteOf(day, today) === 'live') return pushOpen({ pathname: '/training-today' as Href as never, params: { today } });
    setPastFor(day);
  };
  /* 저장이 끝났을 때 사람이 아직 목록을 보고 있는가 — 늦게 온 답이 통계로 옮긴 화면을 바꾸지 않게 */
  const seenView = useRef(view);
  useEffect(() => { seenView.current = view; }, [view]);
  const onPastSaved = (date: string, names: string[]) => {
    const id = applySavedWorkoutChecks(date, names);
    void reloadRecords(today);
    setReadRevision((n) => n + 1);
    if (seenView.current !== 'calendar') return;
    setFilter((current) => (current === 'all' || current === 'workout' ? current : 'all'));
    setExpandedRecord(null);
    setFocus({ id });
  };
  const actionsFor = (r: RecordItem): RecordAction[] => {
    const actions: RecordAction[] = [];
    if (r.kind === 'checkin') return actions;
    if (r.kind === 'pitch') {
      const id = pitchLogIdOf(r.id);
      if (id && !r.rested && !r.measurement && canOpen('/pitch/edit', release)) {
        actions.push({ label: '수정', onPress: () => pushOpen(pitchEntryHref(r.date, id) as Href) });
      }
      const href = r.measurement
        ? `/pitch/${r.date}?measurement=${encodeURIComponent(r.id.slice('pitch:measure-'.length))}`
        : `/pitch/${r.date}`;
      if (canOpen(href, release)) actions.push({ label: r.measurement ? '측정 상세' : '그날 투구 상세', onPress: () => pushOpen(href as Href) });
      return actions;
    }
    const href = `/training/day/${r.date}?kind=${r.kind}` as const;
    if (canOpen(href, release)) {
      const label = r.kind === 'training' ? '운동 상세' : r.kind === 'armcare' ? '암케어 상세' : '레슨 상세';
      actions.push({ label, onPress: () => pushOpen(href) });
    }
    return actions;
  };
  const workoutVisible = (r: RecordItem) => (r.kind === 'training' || r.kind === 'armcare' || r.kind === 'drill')
    && canOpen(`/training/day/${r.date}?kind=${r.kind}`, release);
  const speedOf = (r: FeedRecord) => (r.kind === 'pitch' && canOpen(`/pitch/${r.date}`, release) ? speed : null);

  const showingCalendar = view === 'calendar';
  const awayFromToday = month !== thisMonth || picked != null;
  /* 타일을 누르면 상세 화면 — 구속 측정 줄은 측정 상세로 바로 */
  const openDetail = (r: FeedRecord) => {
    if (r.kind === 'pitch' && r.measurement) return pushOpen(`/pitch/${r.date}?measurement=${encodeURIComponent(r.id.slice('pitch:measure-'.length))}` as Href);
    pushOpen({ pathname: '/records/detail' as Href as never, params: { id: r.id, date: r.date, today } });
  };
  /* 찾기 결과가 끝에 가까워지면 다음 날들을 더 그린다 */
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (searching && contentOffset.y + layoutMeasurement.height > contentSize.height - 900) {
      setLimit((n) => (n < days.length ? n + PAGE : n));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top + 12 }}>
      <RecordsHeader
        c={c}
        nextView={showingCalendar ? '통계' : '목록'}
        showMenu={!sharedHeader}
        leading={showingCalendar
          ? <FeedFilterBar value={filter} onChange={chooseFilter} c={c} />
          : <SegmentControl value={segment} onChange={(next) => commitStats(next, period)} c={c} />}
        onToggleView={() => {
          closeSearch();
          setMenuOpen(false);
          setView(showingCalendar ? 'stats' : 'calendar');
        }}
      />
      {showingCalendar ? (
        <View style={[styles.bar, READABLE_WIDE]}
          onLayout={({ nativeEvent: { layout } }) => {
            const next = { bottom: layout.y + layout.height, right: layout.x + layout.width };
            setBarBox((prev) => (prev && prev.bottom === next.bottom && prev.right === next.right ? prev : next));
          }}>
          {searchOpen ? (
            <SearchBar query={query} c={c} onClose={closeSearch}
              onChange={(value) => {
                setQuery(value);
                setExpandedRecord(null);
              }} />
          ) : (
            <MonthBar c={c} label={monthLabel(month, today)} onPrev={() => stepMonth(-1)} onNext={() => stepMonth(1)} nextDisabled={month >= thisMonth}
              right={(
                <>
                  {awayFromToday ? <TextButton label="오늘" onPress={() => pick(today)} c={c} /> : null}
                  <RoundButton icon="search" label="기록 찾기" c={c}
                    onPress={() => {
                      setMenuOpen(false);
                      setExpandedRecord(null);
                      setSearchOpen(true);
                    }} />
                  {dayChoices.length ? (
                    <RoundButton solid icon="plus" c={c}
                      label={dayChoices.length === 1 ? (dayChoices[0] === 'pitch' ? '투구 기록 남기기' : '운동 기록 남기기') : '기록 남기기'}
                      expanded={dayChoices.length > 1 ? menuOpen : undefined}
                      onPress={() => (dayChoices.length === 1 ? runChoice(dayChoices[0], selected) : setMenuOpen(!menuOpen))} />
                  ) : null}
                </>
              )} />
          )}
        </View>
      ) : (
        <View pointerEvents="none" style={[READABLE_WIDE, { paddingHorizontal: SPACE.side }]}>
          <View style={[styles.statsDivider, { borderBottomColor: c.line }]} />
        </View>
      )}
      <GestureDetector gesture={pull.gesture}>
        <View style={styles.scrollBody} collapsable={false}>
          <Animated.View pointerEvents="none" accessibilityElementsHidden={refreshing !== 'pull'} style={[styles.refreshIndicator, pull.indicator]}>
            {refreshing === 'pull' ? <ActivityIndicator color={c.link} accessibilityLabel="새로고침 중" /> : <Icon name="arrow-down" size={19} color={c.link} />}
          </Animated.View>
          <Animated.ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            scrollEnabled={scrolls}
            alwaysBounceVertical={scrolls}
            bounces={scrolls}
            onScroll={onScroll}
            scrollEventThrottle={64}
            onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
            onContentSizeChange={(_, height) => setContentHeight(height)}
            /*
             * 새로고침은 늘 붙여 두고 굴리기만 켜고 끈다 — iOS 는 refreshControl 을 붙였다 떼면 안의 화면을 통째로 새로 붙여, 펼친 운동 기록이 받는 순간
             * 길어져(넘침) 다시 붙고(돌개 · 짧아짐) 또 붙는 것을 끝없이 되풀이했다(돌개가 안 멈추고 깜빡임, 2026-12-08 시뮬레이터 점검).
             */
            refreshControl={<RefreshControl refreshing={refreshing === 'scroll'} onRefresh={() => void refresh('scroll')} tintColor={c.link} />}
            style={[styles.scrollBody, pull.body, viewAnimation]}
            contentContainerStyle={[styles.content, { paddingBottom: bottom + 16 }, READABLE_WIDE]}
          >
            {standalone ? null : <PitchSeg value={RECORDS_PATH} onTab={onTab} />}
            {view === 'stats' ? (
              <RecordsDashboard
                segment={segment}
                period={period}
                onPeriod={(next) => commitStats(segment, next)}
                base={s}
                revision={readRevision}
                measurementsAllowed={measurementsAllowed}
                today={today}
                units={{ speed: speed, weight: weight }}
                trainingOpen={detailOpen}
                onOpenDay={(date, category, recordId) => openRecordsAt(recordsIntent({ date, category, recordId }))}
                onAdd={(seg) => seg === 'pitch'
                  ? (!pitchSetup && canOpen('/pitch/edit', release) ? pushOpen(pitchEntryHref(today, undefined, 'pitch') as Href) : onTab('/pitch'))
                  : pushOpen({ pathname: '/training-today' as Href as never, params: { today } })}
                onOpenPrograms={() => onTab('/training')}
                onRetry={() => void refresh()}
                c={c}
              />
            ) : (
              <>
                {searching ? null : (
                  <Animated.View key={month} entering={reduceMotion ? undefined : monthIn}>
                    <MonthCalendar month={month} today={today} picked={selected} marks={marks} only={filter === 'all' ? null : filter} onPick={pick} c={c} />
                  </Animated.View>
                )}
                <View style={styles.feed}>
                  {loading ? (
                    <View style={[styles.stateCard, { backgroundColor: c.card, boxShadow: c.float }]}>
                      {s.items == null && s.error ? (
                        <View style={styles.state}>
                          <Icon name="circle-alert" size={20} color={c.danger} />
                          <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{s.error}</Text>
                          <ActionButton glass compact label="다시 불러오기" onPress={() => void refresh()} style={{ marginTop: 4 }} />
                        </View>
                      ) : (
                        <RecordsLoading color={c.muted} />
                      )}
                    </View>
                  ) : !searching ? (
                    <DayPanel day={day} speedOf={speedOf} flashId={flash} onOpen={openDetail} c={c} />
                  ) : shown.length === 0 ? (
                    <View style={[styles.stateCard, { backgroundColor: c.card, boxShadow: c.float }]}>
                      <EmptyLine c={c} text="찾는 기록이 없어요" />
                    </View>
                  ) : (
                    shown.map((found, i) => {
                      /* 달이 바뀌는 자리에 가름 */
                      const m = found.date.slice(0, 7);
                      const before = i > 0 ? shown[i - 1].date.slice(0, 7) : null;
                      const divider = m !== before ? monthLabel(m, today) : null;
                      return (
                        <Fragment key={found.date}>
                          {divider ? <MonthDivider label={divider} c={c} /> : null}
                          <DayCard
                            day={found}
                            today={today}
                            speedOf={speedOf}
                            expandedId={expandedRecord}
                            flashId={flash}
                            stack={stackContent}
                            actionsFor={actionsFor}
                            workoutVisible={workoutVisible}
                            revision={readRevision}
                            addActions={[]}
                            onToggle={(id) => setExpandedRecord((current) => (current === id ? null : id))}
                            onLayout={() => undefined}
                            c={c}
                          />
                        </Fragment>
                      );
                    })
                  )}
                </View>
              </>
            )}
            {view === 'calendar' && s.items && s.error ? <Text style={[TYPE.sub, { color: c.muted }]}>{s.error} 받아 둔 기록이에요.</Text> : null}
          </Animated.ScrollView>
        </View>
      </GestureDetector>
      {/* '+' 고르기 — 달 줄 바로 밑 오른쪽에 뜬다. 밖을 누르면 접힌다(iOS 는 부모 밖으로 나간 자식이 눌리지 않아 화면 전체 판 위에 그린다) */}
      {menuOpen && dayChoices.length > 1 && barBox ? (
        <Pressable accessible={false} onPress={() => setMenuOpen(false)} style={[StyleSheet.absoluteFill, styles.scrim]}>
          <View style={[styles.menuAt, { top: barBox.bottom + 2, right: Math.max(SPACE.side, width - barBox.right + SPACE.side) }]}>
            <RecordMenu choices={dayChoices} onChoose={(choice) => runChoice(choice, selected)} c={c} />
          </View>
        </Pressable>
      ) : null}
      {/* 날짜 열쇠로 그린다 — 다른 날 · 닫기면 고른 것이 사라진다 */}
      {pastFor ? (
        <PastWorkoutSheet key={pastFor} date={pastFor} c={c}
          onClose={() => setPastFor(null)}
          onSaved={onPastSaved}
          onSetup={() => { setPastFor(null); pushOpen('/setup/training' as Href); }}
        />
      ) : null}
    </View>
  );
}

/** 기록 고르기 두 줄 — 투구 · 운동(홈과 같은 그림). '+' 밑에 뜬다 */
function RecordMenu({ choices, onChoose, c }: { choices: RecordChoice[]; onChoose: (choice: RecordChoice) => void; c: Palette }) {
  return (
    <View accessibilityRole="menu" style={[styles.menu, { backgroundColor: c.card }]}>
      {choices.map((choice, i) => (
        <Press key={choice} accessibilityRole="menuitem" accessibilityLabel={choice === 'pitch' ? '투구 기록하기' : '운동 기록하기'} onPress={() => onChoose(choice)}
          style={[styles.menuRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Icon name={choice === 'pitch' ? 'baseball' : 'dumbbell'} size={20} color={c.link} />
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.card, styles.menuText, { color: c.ink }]}>{choice === 'pitch' ? '투구' : '운동'}</Text>
          <Icon name="chevron-right" size={15} color={c.muted} />
        </Press>
      ))}
    </View>
  );
}

function EmptyLine({ c, text }: { c: Palette; text: string }) {
  return (
    <View style={styles.state}>
      <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>{text}</Text>
    </View>
  );
}

function RecordsLoading({ color }: { color: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 450);
    return () => clearTimeout(timer);
  }, []);
  return visible ? <ActivityIndicator accessibilityLabel="기록을 불러오는 중이에요" color={color} style={styles.loading} /> : <View style={styles.loading} />;
}

const styles = StyleSheet.create({
  scrollBody: { flex: 1 },
  content: { paddingHorizontal: SPACE.side, gap: SPACE.gap },
  refreshIndicator: { position: 'absolute', top: 11, alignSelf: 'center', zIndex: 1 },
  /* 달 줄 — 고르개 줄 밑, 굴리는 목록 위에 붙어 있다 */
  bar: { marginTop: 12, marginBottom: 10 },
  statsDivider: { height: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  feed: { gap: SPACE.gap, marginTop: -4 },
  stateCard: { borderRadius: RADIUS.card, overflow: 'hidden' },
  scrim: { zIndex: 5 },
  menuAt: { position: 'absolute', width: 220 },
  menu: { borderRadius: RADIUS.card, overflow: 'hidden', boxShadow: '0 12px 32px rgba(0,0,0,0.45), inset 0 0 0 0.5px rgba(255,255,255,0.1)' },
  menuRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  menuText: { flex: 1 },
  state: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 18 },
  loading: { minHeight: 56, paddingVertical: 18 },
});
