import { ActionButton } from '~/shell/action-button';
import { type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInDown, FadeInLeft, FadeInRight, LinearTransition, useAnimatedRef, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecordItem } from '@/lib/records/day-records';
import { shiftDateKey } from '@/lib/pitch-stats';
import { REHAB_ENABLED } from '@/lib/armcare/rehab-regions';
import { READABLE_WIDE } from '~/lib/layout';
import { usePrefs } from '~/lib/prefs';
import { RADIUS, SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { fadeIn } from '~/shell/motion';
import { calendarLabelColor } from '~/shell/calendar-colors';
import { WeekDateCells, WeekDateRail } from '~/shell/week-date-rail';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useFocusRefresh, useOnTabActive, useRetapTop, useTabActive } from '~/shell/tab-pager';
import { openRecordsAt, useRecordsIntent } from '~/shell/tab-intent';
import { weekdayKo } from '~/home/plan-model';
import { PitchSeg } from '~/pitch/seg';
import { FILTERS, CATEGORY_LABEL, calendarDayView, calendarLoading, calendarFilterAfterIntent, dailyCategories, korDay, monthWeeks, priorRange, recordedDays, recordsItemsOf, recordsRange, sameDayIn, savedRecords, searchRecords, settleDayFilter, shiftMonth, type RecordFilter, type RecordsPeriod, type StatsMetric, workoutDetailOpen } from './model';
import { dateOfRecord, pitchLogIdOf, recordsIntent, RECORDS_PATH, resolveRecentDate, type RecordsIntent } from './intent';
import { applySavedWorkoutChecks, dayReadOf, loadOlderMonth, recordsSnapshot, reloadRecords, resetRecordsStore, useRecords, useRecordsStatsItems } from './store';
import { TimelineRow } from './row';
import { loadMe } from '~/pitch/api';
import { sessionEpoch } from '~/lib/rpc';
import { RecordsStats, StatsControls } from './stats';
import { useRecordsPull } from './pull-refresh';
import { filterAfterWorkoutSave, pitchEntryCategory, recordChoicesOf, workoutRouteOf, type RecordChoice } from './quick-entry';
import { PastWorkoutSheet } from './past-workout-sheet';

export { RECORDS_PATH };

export const resetRecordsCache = () => resetRecordsStore();

/** 날짜를 안 준 부탁(최근 · 기록 하나)이 목록을 기다리는 동안 — 목록이 오면 그날로 */
type Waiting = Pick<RecordsIntent, 'category' | 'recordId' | 'recent'>;
type RecordsView = 'calendar' | 'stats';
type RefreshKind = 'scroll' | 'pull' | 'retry';
type CalendarJump = { date: string; direction: -1 | 0 | 1; id: number };
const calendarLayout = LinearTransition.duration(185).easing(Easing.out(Easing.cubic));
const monthIn = FadeInDown.duration(170).withInitialValues({ opacity: 0.4, transform: [{ translateY: -7 }] });
const monthFromLeft = FadeInLeft.duration(155).withInitialValues({ opacity: 0.55, transform: [{ translateX: -20 }] });
const monthFromRight = FadeInRight.duration(155).withInitialValues({ opacity: 0.55, transform: [{ translateX: 20 }] });
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 기록 탭(앱 화면, PITCH-RECORDS-MINIMAL01 R2 — 2026-11-25 사용자 확정) — 투구 · 트레이닝(운동 · 암케어 · 메커니즘) · 컨디션 기록을 한곳에서 본다.
 *   '기록' · 찾기 → 달 · 이전 · 오늘 · 다음 → 이번 주(달을 누르면 달 전체) → 전체 · 투구 · 트레이닝 · 컨디션 → 고른 날 · '+ 투구 기록' → 시간순 줄.
 * 날짜와 기록 열람은 여기서 끝난다. 행을 펼치면 보조 기록이 보이고, 수정과 운동 상세는 해당 단추가 연다.
 * 다른 탭에서 연 날짜와 묶음, 기록 하나는 shell/tab-intent.ts 의 기록 탭 부탁으로 받는다.
 * 자료는 이미 남은 기록을 읽기만 한다(app.loadAppRecords). 위에 쌓인 화면에서 돌아오면 날짜 · 묶음 · 자리를 그대로 두고 새로 받는다.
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
  const { speed } = usePrefs();
  const release = useRelease();
  const measurementsAllowed = canOpen('/velocity', release);
  const s = useRecords(today);
  const [view, setView] = useState<RecordsView>('calendar');
  const [period, setPeriod] = useState<RecordsPeriod>('30');
  const [metric, setMetric] = useState<StatsMetric>('pitches');
  const [readRevision, setReadRevision] = useState(0);
  const [selected, setSelected] = useState(today);
  const [expanded, setExpanded] = useState(false);
  const [railReset, setRailReset] = useState(0);
  const [calendarJump, setCalendarJump] = useState<CalendarJump | null>(() => ({ date: today, direction: 0, id: 0 }));
  const nextCalendarJump = useRef(0);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  /* 캘린더 그날 묶음과 통계 목록 묶음은 따로 둔다 — 한쪽을 바꿔도 다른 쪽은 그대로 */
  const [filter, setFilter] = useState<RecordFilter>('all');
  /* 묶음 되돌림을 한 번만 — 날짜 또는 링크가 바뀔 때마다 새 열쇠 */
  const [linkSeq, setLinkSeq] = useState(0);
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [refreshing, setRefreshing] = useState<RefreshKind | null>(null);
  const stats = useRecordsStatsItems(recordsRange(period, today), s, view === 'stats', readRevision);
  /* 비교(RECORDS-HOME-QUICK-ENTRY-STATS) — 켰을 때만 바로 앞 같은 날 수 기간을 같은 길로 받는다. 다시 시도는 이전 기간만 */
  const [compare, setCompare] = useState(false);
  const [priorRetry, setPriorRetry] = useState(0);
  const prior = useRecordsStatsItems(priorRange(recordsRange(period, today)), s, view === 'stats' && compare, readRevision + priorRetry);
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
  /* 그날 '기록하기' 고르기가 펴진 날 · 지난 운동 시트를 연 날 — 날짜가 바뀌면 고르기는 저절로 접힌다(고른 날 열쇠) */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pastFor, setPastFor] = useState<string | null>(null);
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const active = useTabActive();
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) setView('calendar');
  }
  const reduceMotion = useReducedMotion();
  const searchExpansion = useSharedValue(0);
  const viewOpacity = useSharedValue(1);
  const layout = reduceMotion ? undefined : calendarLayout;
  const monthTransition = reduceMotion ? undefined
    : calendarJump?.direction === -1 ? monthFromLeft
    : calendarJump?.direction === 1 ? monthFromRight
    : monthIn;
  const viewAnimation = useAnimatedStyle(() => ({ opacity: viewOpacity.get() }));
  const searchAnimation = useAnimatedStyle(() => ({
    width: `${searchExpansion.get() * 100}%`,
    opacity: searchExpansion.get(),
  }));
  useEffect(() => {
    searchExpansion.set(withTiming(searchOpen ? 1 : 0, { duration: reduceMotion ? 0 : 210, easing: Easing.out(Easing.cubic) }));
    if (searchOpen) searchInput.current?.focus();
  }, [reduceMotion, searchExpansion, searchOpen]);
  useEffect(() => { if (!active) searchInput.current?.blur(); }, [active]);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  /* 가리킨 기록 하나 — 그 줄로 굴려 잠시 칠한다(같은 기록도 다시 가리키면 다시 굴린다) */
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /* 자정을 넘기면(껍데기가 오늘을 다시 물음) 오늘을 보던 사람은 새 오늘로 */
  const seenToday = useRef(today);
  useEffect(() => {
    if (seenToday.current === today) return;
    const was = seenToday.current;
    seenToday.current = today;
    setSelected((cur) => (cur === was ? today : cur));
  }, [today]);

  /* 저장된 기록만(RECORDS-CHRISTMAS R1) — 시작만 한 빈 운동은 줄 · 달력 점 · 묶음 · 찾기에 안 든다 */
  const items = useMemo(() => recordsItemsOf({ older: s.older, items: s.items, pending: s.pending }, measurementsAllowed), [measurementsAllowed, s.older, s.items, s.pending]);
  const statsItems = useMemo(() => stats.items
    ? savedRecords(measurementsAllowed ? stats.items : stats.items.filter((r) => r.kind !== 'pitch' || !r.measurement))
    : null, [measurementsAllowed, stats.items]);
  const priorItems = useMemo(() => prior.items
    ? savedRecords(measurementsAllowed ? prior.items : prior.items.filter((r) => r.kind !== 'pitch' || !r.measurement))
    : null, [measurementsAllowed, prior.items]);

  /* 날짜를 안 준 부탁의 날 — 목록이 있어야 안다. 없으면(아직 받는 중) 기다린다 */
  const dayFor = (w: Waiting, list: readonly RecordItem[] | null): string | null => {
    if (!list) return null;
    if (w.recordId) {
      const d = dateOfRecord(list, w.recordId);
      if (d) return d;
    }
    return w.recent ? resolveRecentDate(list, w.category, today) : today;
  };
  /* 기다리던 부탁의 날 — 목록이 오면 그날, 못 받았으면(받아 둔 것도 없음) 오늘. 사람이 날 · 묶음을 고르면 그 날로 굳힌다(commit) */
  const resolved = waiting ? (s.items ? dayFor(waiting, items) : s.error ? today : null) : null;
  const day = waiting && resolved ? resolved : selected;
  const commit = () => {
    if (!waiting) return;
    setWaiting(null);
    if (resolved) setSelected(resolved);
  };
  const month = day.slice(0, 7);
  const markedDays = useMemo(() => recordedDays(items), [items]);
  const overflow = viewportHeight > 0 && contentHeight > viewportHeight + 2;
  const scrolls = refreshing === 'scroll' || (overflow && refreshing !== 'pull');
  const refresh = async (kind: RefreshKind = 'retry') => {
    if (refreshing) return;
    setRefreshing(kind);
    try {
      await reloadRecords(today);
      if (view === 'calendar') await loadOlderMonth(month, true);
      setReadRevision((n) => n + 1);
    } finally {
      setRefreshing(null);
    }
  };
  const pull = useRecordsPull(!scrolls && refreshing == null, () => refresh('pull'));

  /* 옛 달을 고르면 그 달만 더 받는다 */
  /* 날짜를 고를 때마다 — 받아 둔 달이 쓰기 뒤로 낡았거나 실패했으면 다시 받는다(낡지 않았으면 아무것도 안 함, R2) */
  useEffect(() => { void loadOlderMonth(month); }, [day, month, s.from]);
  /* 다른 탭 · 위에 쌓인 화면(투구 기록 · 운동 · 체크인)에서 돌아오면 새로 받는다 — 날짜 · 묶음 · 자리는 그대로 */
  useOnTabActive(() => void reloadRecords(today));
  useFocusRefresh(() => {
    void reloadRecords(today);
    if (view === 'calendar') void loadOlderMonth(month, true);
    setReadRevision((n) => n + 1);
  });
  const scroll = useAnimatedRef<Animated.ScrollView>();
  useRetapTop(() => scroll.current?.scrollTo({ y: 0, animated: true }));
  const previousView = useRef(view);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (previousView.current === view) return;
    previousView.current = view;
    if (!reduceMotion) {
      viewOpacity.set(0.58);
      viewOpacity.set(withTiming(1, { duration: 210, easing: Easing.out(Easing.cubic) }));
    }
  }, [reduceMotion, scroll, view, viewOpacity]);

  useRecordsIntent((i, { fromSave }) => {
    setFocus(i.recordId ? { id: i.recordId } : null);
    /* 저장 뒤 돌아오기 — 날짜 · 자리는 그대로, 묶음만 입력을 연 묶음으로(방금 남긴 줄이 다시 나타난 줄에 가려지지 않게, R2) */
    if (fromSave) {
      setFilter((current) => calendarFilterAfterIntent(current, i));
      return;
    }
    setView(i.view === 'stats' ? 'stats' : 'calendar');
    setRailReset((n) => n + 1);
    setCalendarJump(null);
    setExpandedRecord(i.recordId);
    setExpanded(false);
    if (searchOpen) Keyboard.dismiss();
    setSearchOpen(false);
    setQuery('');
    setLinkSeq((n) => n + 1);
    if (i.view === 'stats') {
      /* '지난 운동' 같은 통계 링크는 그 묶음에 맞는 추세로 연다(통계에는 기록 목록 · 묶음이 없다 — 컨디션은 요약의 체크인 날 수로만) */
      if (i.category === 'pitch') setMetric('pitches');
      else if (i.category === 'training') setMetric('workoutDays');
      setWaiting(null);
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    setFilter((current) => calendarFilterAfterIntent(current, i));
    if (i.date) {
      setWaiting(null);
      setSelected(i.date);
    } else if (i.recordId || i.recent) {
      const d = dayFor(i, s.items ? items : null);
      if (d) {
        setWaiting(null);
        setSelected(d);
      } else setWaiting({ category: i.category, recordId: i.recordId, recent: i.recent });
    } else {
      setWaiting(null);
      setSelected(today);
    }
    if (!i.recordId) scroll.current?.scrollTo({ y: 0, animated: false });
  });
  const searching = searchOpen && query.trim().length > 0;
  const loading = calendarLoading(s, day, searching, waiting != null && resolved == null);
  const firstUse = s.items != null && items.length === 0;

  /*
   * 그날 묶음(RECORDS-CHRISTMAS R1) — 저장된 묶음이 0~1개면 줄을 숨기고, 섞인 날은 전체 + 있는 묶음만. 찾는 중 · 통계는 넷 그대로.
   * 날을 옮겨도 고른 묶음이 그날 있으면 그대로. 그날을 다 받고(받는 중 · 실패 아님) 없다는 게 확인되면 '전체'로 돌린다(링크로 연 날도 같다).
   */
  const dayView = useMemo(() => calendarDayView(items, day, filter), [items, day, filter]);
  /* 확인 = 그날을 덮는 요청(최근 창 또는 그 달)이 마지막 쓰기 뒤에 성공으로 끝남 — 다른 요청이 끝난 것으로 단정하지 않는다(R2) */
  if (view === 'calendar' && !searching) {
    const next = settleDayFilter({ filter, present: dayView.present, read: loading ? 'pending' : dayReadOf(day), key: `${day}|${linkSeq}`, settledFor });
    if (next.settledFor !== settledFor) setSettledFor(next.settledFor);
    if (next.filter !== filter) setFilter(next.filter);
  }
  /* 줄이 숨은 날(묶음 0~1개)은 그날 전체를 본다 — 고른 묶음은 남겨 두어 다음 섞인 날에 다시 쓴다 */
  const { strip, dayFilter } = dayView;
  const list = searching ? searchRecords(items, query, filter) : dayView.list;

  /* 가리킨 줄로 굴리기 — 목록 칸의 자리와 그 줄의 자리를 다 안 뒤에 한 번 */
  const listY = useRef<number | null>(null);
  const rowY = useRef(new Map<string, number>());
  const scrolledFor = useRef<typeof focus>(null);
  const visibleFocus = view === 'calendar' && focus && list.some((r) => r.id === focus.id) ? focus : null;
  const tryScroll = useCallback(() => {
    if (!visibleFocus || scrolledFor.current === visibleFocus || listY.current == null) return;
    const focus = visibleFocus;
    const y = rowY.current.get(focus.id);
    if (y == null) return;
    scrolledFor.current = focus;
    scroll.current?.scrollTo({ y: Math.max(0, listY.current + y - 120), animated: true });
    setFlash(focus.id);
  }, [scroll, visibleFocus]);
  useEffect(() => {
    const frame = requestAnimationFrame(tryScroll);
    return () => cancelAnimationFrame(frame);
  }, [tryScroll]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [flash]);

  const pick = (d: string, closeMonth = true) => {
    if (closeMonth) setExpanded(false);
    setCalendarJump(null);
    setExpandedRecord(null);
    setWaiting(null);
    setSelected(d);
    setFocus(null);
  };
  const jumpTo = (date: string, direction: CalendarJump['direction']) => {
    pick(date, false);
    setCalendarJump({ date, direction, id: ++nextCalendarJump.current });
  };
  const step = (dir: -1 | 1) => jumpTo(expanded ? sameDayIn(shiftMonth(month, dir), day) : shiftDateKey(day, dir * 7), dir);

  /*
   * 그날 '기록하기'(RECORDS-HOME-QUICK-ENTRY-STATS) — 투구(오늘까지 · 첫 설정 뒤 · 열 수 있을 때)와 운동(오늘은 트레이닝 진행 화면, 어제 ~ 7일 전은 지난 운동 체크 시트).
   * 찾는 중 · 그날을 받는 중이면 없다(전과 같은 가드). 하나뿐이면 바로 연다. 투구는 홈과 같은 날짜별 투구 입력 · 저장 · 기록 탭 돌아오기를 그대로 쓴다.
   */
  const choices = recordChoicesOf({
    day, today, searching, loading,
    pitchOk: !pitchSetup && canOpen('/pitch/edit', release),
    liveOk: canOpen('/training-today', release),
    pastOk: canOpen(`/training/day/${day}`, release),
  });
  const menuOpen = menuFor === day && choices.length > 1;
  const pitchEntryHref = (date: string, id?: string, cat: RecordFilter = dayFilter) => {
    const q = ['fromRecords=1', id ? `id=${encodeURIComponent(id)}` : null, searching ? null : `cat=${cat}`].filter(Boolean).join('&');
    return `/pitch/${date}?${q}`;
  };
  const runChoice = (choice: RecordChoice) => {
    setMenuFor(null);
    if (choice === 'pitch') return pushOpen(pitchEntryHref(day, undefined, pitchEntryCategory(dayFilter)) as Href);
    if (workoutRouteOf(day, today) === 'live') return pushOpen({ pathname: '/training-today' as Href as never, params: { today } });
    setPastFor(day);
  };
  const openRecordMenu = () => (choices.length === 1 ? runChoice(choices[0]) : setMenuFor(menuOpen ? null : day));
  /* 저장이 끝났을 때 사람이 아직 그날 캘린더를 보고 있는가 — 늦게 온 답이 다른 날 · 통계로 옮긴 화면을 바꾸지 않게 */
  const seen = useRef({ day, view });
  useEffect(() => { seen.current = { day, view }; }, [day, view]);
  const onPastSaved = (date: string, names: string[]) => {
    const id = applySavedWorkoutChecks(date, names);
    void reloadRecords(today);
    setReadRevision((n) => n + 1);
    if (seen.current.day !== date || seen.current.view !== 'calendar') return;
    const present = dailyCategories(recordsItemsOf(recordsSnapshot(), measurementsAllowed), date);
    setFilter((current) => filterAfterWorkoutSave(current, present));
    setExpandedRecord(null);
    setFocus({ id });
  };
  const actionsFor = (r: RecordItem) => {
    const actions: { label: string; onPress: () => void }[] = [];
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
      const label = r.kind === 'training' ? '운동 상세' : r.kind === 'armcare' ? '암케어 상세' : '드릴 상세';
      actions.push({ label, onPress: () => pushOpen(href) });
    }
    return actions;
  };

  const workoutVisible = (r: RecordItem) => (r.kind === 'training' || r.kind === 'armcare' || r.kind === 'drill')
    && canOpen(`/training/day/${r.date}?kind=${r.kind}`, release);
  const showingCalendar = view === 'calendar';
  const periodEnd = recordsRange(period, today).to;
  const related = showingCalendar ? [] : [
    { title: '타격 기록', href: '/hitting' },
    { title: '영양 기록', href: `/nutrition?date=${periodEnd}` },
    ...(REHAB_ENABLED ? [{ title: '재활 기록', href: '/rehab' }] : []),
  ].filter(({ href }) => canOpen(href, release));
  const categoryStrip = (values: readonly RecordFilter[] | null, current: RecordFilter, choose: (value: RecordFilter) => void) => values ? (
    <Animated.View layout={layout} accessibilityRole="tablist" style={styles.filters}>
      {FILTERS.filter((f) => values.includes(f.value)).map((f) => {
        const on = current === f.value;
        return (
          <Press
            key={f.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              choose(f.value);
              setExpandedRecord(null);
              setFocus(null);
            }}
            style={[styles.chip, { backgroundColor: on ? c.skyTint : 'transparent', borderColor: on ? withAlpha(c.link, 0.45) : 'transparent' }]}
          >
            <Text style={{ color: on ? c.link : c.muted, fontSize: 15, fontWeight: on ? '700' : '600' }}>{f.label}</Text>
          </Press>
        );
      })}
    </Animated.View>
  ) : null;
  const nextViewLabel = showingCalendar ? '통계' : '캘린더';

  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top + 12 }}>
      <View style={[styles.header, READABLE_WIDE]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.55} style={[TYPE.title, styles.headerTitle, { color: c.ink }]}>기록</Text>
        <View style={styles.searchSlot}>
          <Animated.View accessibilityElementsHidden={!searchOpen} importantForAccessibility={searchOpen ? 'auto' : 'no-hide-descendants'} pointerEvents={searchOpen ? 'auto' : 'none'} style={[styles.search, { backgroundColor: c.card, borderColor: c.line }, searchAnimation]}>
              <TextInput
                ref={searchInput}
                editable={searchOpen}
                value={query}
                onChangeText={(value) => {
                  setQuery(value);
                  setExpandedRecord(null);
                }}
                placeholder="기록 검색"
                placeholderTextColor={c.muted}
                accessibilityLabel="기록 검색"
                returnKeyType="search"
                clearButtonMode="while-editing"
                style={[styles.searchInput, { color: c.ink }]}
              />
          </Animated.View>
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? '찾기 닫기' : '기록 찾기'}
          accessibilityState={{ expanded: searchOpen }}
          onPress={() => {
            if (searchOpen) {
              Keyboard.dismiss();
              setQuery('');
            }
            setExpandedRecord(null);
            /* 통계에는 기록 목록이 없다 — 찾기는 캘린더의 찾기 칸으로(기간 · 지표 · 비교는 그대로 둔다) */
            if (view === 'stats') {
              setView('calendar');
              setSearchOpen(true);
              return;
            }
            setSearchOpen(!searchOpen);
          }}
          style={[styles.iconBtn, searchOpen && { backgroundColor: withAlpha(c.link, 0.14) }]}
        >
          <Icon name={searchOpen ? 'x' : 'search'} size={20} color={searchOpen ? c.link : c.ink} />
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`${nextViewLabel} 보기`}
          onPress={() => {
            if (searchOpen) {
              Keyboard.dismiss();
              setSearchOpen(false);
              setQuery('');
            }
            setView(showingCalendar ? 'stats' : 'calendar');
          }}
          style={styles.viewButton}
        >
          <Animated.View key={view} entering={reduceMotion ? undefined : fadeIn} style={styles.viewPill}>
            <Text maxFontSizeMultiplier={1.45} style={[styles.viewLabel, { color: c.link }]}>{nextViewLabel}</Text>
          </Animated.View>
        </Press>
        {!sharedHeader && <MenuButton />}
      </View>
      {view === 'stats' ? (
        <View style={[styles.statsBar, READABLE_WIDE]}>
          <StatsControls
            today={today} period={period} c={c}
            onPeriod={(next) => { setPeriod(next); setExpandedRecord(null); }}
          />
        </View>
      ) : null}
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
            onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
            onContentSizeChange={(_, height) => setContentHeight(height)}
            /*
             * 새로고침은 늘 붙여 두고 굴리기만 켜고 끈다 — iOS 는 refreshControl 을 붙였다 떼면 안의 화면을 통째로 새로 붙여, 펼친 운동 기록이 받는 순간
             * 길어져(넘침) 다시 붙고(돌개 · 짧아짐) 또 붙는 것을 끝없이 되풀이했다(돌개가 안 멈추고 날짜 띠가 깜빡임, 2026-12-08 시뮬레이터 점검).
             */
            refreshControl={<RefreshControl refreshing={refreshing === 'scroll'} onRefresh={() => void refresh('scroll')} tintColor={c.link} />}
            style={[styles.scrollBody, pull.body, viewAnimation]}
            contentContainerStyle={[styles.content, { paddingBottom: bottom + 16 }, READABLE_WIDE]}
          >
            {standalone ? null : <PitchSeg value={RECORDS_PATH} onTab={onTab} />}
            {view === 'calendar' ? (
              <Animated.View layout={layout} style={styles.calendar}>
                {/* 달 · 이전 · 오늘 · 다음 — 달을 누르면 달 전체를 펴고 접는다(편 동안 이전 · 다음은 달 단위) */}
                <View style={[styles.monthRow, stackContent && styles.monthStack]}>
                  <Press
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    accessibilityLabel={`${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월, ${expanded ? '달 접기' : '달 전체 보기'}`}
                    onPress={() => {
                      if (!expanded && calendarJump && calendarJump.direction !== 0) {
                        setCalendarJump({ ...calendarJump, direction: 0 });
                      }
                      setExpanded(!expanded);
                    }}
                    style={styles.monthBtn}
                  >
                    <Text maxFontSizeMultiplier={1.55} style={[TYPE.card, styles.monthLabel, { color: c.ink }]}>{`${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`}</Text>
                    <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color={c.muted} />
                  </Press>
                  <View style={styles.tools}>
                    <Press accessibilityRole="button" accessibilityLabel={expanded ? '이전 달' : '이전 주'} onPress={() => step(-1)} style={styles.navBtn}>
                      <Icon name="chevron-left" size={18} color={c.link} />
                    </Press>
                    <Press accessibilityRole="button" accessibilityLabel="오늘로" onPress={() => jumpTo(today, today === day ? 0 : today < day ? -1 : 1)} style={styles.todayBtn}>
                      <Text maxFontSizeMultiplier={1.45} style={[styles.todayLabel, { color: c.link }]}>오늘</Text>
                    </Press>
                    <Press accessibilityRole="button" accessibilityLabel={expanded ? '다음 달' : '다음 주'} onPress={() => step(1)} style={styles.navBtn}>
                      <Icon name="chevron-right" size={18} color={c.link} />
                    </Press>
                  </View>
                </View>
                <Animated.View collapsable={false} layout={layout} style={expanded ? styles.calendarWindow : undefined}>
                  {expanded ? (
                    <Animated.View key={`${month}:${calendarJump?.id ?? 'grid'}`} entering={monthTransition}>
                      <View style={styles.week}>
                        {WEEKDAYS.map((label) => (
                          <Text key={label} maxFontSizeMultiplier={1.45} style={[styles.weekHead, { color: calendarLabelColor(c, label === '토' ? 'blue' : label === '일' ? 'red' : 'normal') }]}>{label}</Text>
                        ))}
                      </View>
                      {monthWeeks(month).map((week, index) => (
                        <WeekDateCells key={index} days={week} date={day} today={today} markedDays={markedDays} onSelect={pick} c={c} weekdays={false} inCard />
                      ))}
                    </Animated.View>
                  ) : (
                    <WeekDateRail weekJump={calendarJump} resetKey={railReset} date={day} today={today} markedDays={markedDays} onSelect={pick} c={c} inCard />
                  )}
                </Animated.View>
              </Animated.View>
            ) : null}

            {view === 'calendar' ? categoryStrip(searching ? FILTERS.map((f) => f.value) : strip, filter, (value) => { commit(); setFilter(value); }) : null}
            {view === 'stats' ? (
              <RecordsStats
                items={statsItems}
                error={stats.error}
                today={today}
                period={period}
                metric={metric}
                onMetric={setMetric}
                compare={compare}
                onCompare={setCompare}
                priorItems={priorItems}
                priorError={prior.archiveError}
                onPriorRetry={() => setPriorRetry((n) => n + 1)}
                onRetry={() => void refresh()}
                /* 최근 운동 — 캘린더의 그날 · 그 기록을 연다(기존 기록 탭 부탁 길: 찾기 · 묶음을 걷고 그 줄을 펼쳐 실제 세트를 보인다) */
                onOpenWorkout={detailOpen ? (latest) => openRecordsAt(recordsIntent({ date: latest.date, category: 'training', recordId: latest.id })) : null}
                c={c}
              />
            ) : (
              <>
                {/* 고른 날(찾는 중이면 '찾은 기록') · 그날 투구 남기기 */}
                <Animated.View layout={layout} style={styles.dayTitle}>
                  <View style={styles.heading}>
                    <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.date, { color: c.ink }]}>
                      {searching ? '찾은 기록' : `${korDay(day)} ${weekdayKo(day)}`}
                    </Text>
                    {!loading && list.length > 0 ? <Text style={[styles.count, { color: c.muted }]}>{list.length}개</Text> : null}
                  </View>
                  {/* 기록이 있는 날은 머리의 '기록하기' — 이미 남긴 투구가 빠뜨린 운동 남기기를 가리지 않게(빈 날은 아래 '기록 없음' 칸에) */}
                  {choices.length && dayView.present.length ? (
                    <RecordButton day={day} open={menuOpen} single={choices.length === 1 ? choices[0] : null} onPress={openRecordMenu} c={c} />
                  ) : null}
                </Animated.View>
                {menuOpen && dayView.present.length ? <RecordMenu choices={choices} onChoose={runChoice} c={c} /> : null}

                <Animated.View
                  layout={layout}
                  onLayout={(e) => {
                    listY.current = e.nativeEvent.layout.y;
                    tryScroll();
                  }}
                  style={[styles.list, { backgroundColor: c.card, boxShadow: c.float }]}
                >
                  {/* 가리킨 행이 잠시 강조되는 동안에는 바탕의 빛과 겹치지 않게 한다. */}
                  {flash ? null : <HomeCardLight c={c} radius={RADIUS.card} />}
                  {loading ? (
                    s.items == null && s.error ? (
                      <View style={styles.state}>
                        <Icon name="circle-alert" size={20} color={c.danger} />
                        <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{s.error}</Text>
                        <ActionButton compact label="다시 불러오기" onPress={() => void refresh()} style={{ marginTop: 4 }} />
                      </View>
                    ) : (
                      <RecordsLoading color={c.muted} />
                    )
                  ) : firstUse && choices.length === 0 ? (
                    <EmptyLine c={c} text="아직 남긴 기록이 없어요" />
                  ) : list.length === 0 && !searching && dayView.present.length === 0 ? (
                    <View style={styles.state}>
                      <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>기록 없음</Text>
                      {choices.length ? (
                        <>
                          {/* 단추는 늘 남는다 — 다시 누르면 접힌다(펴짐 상태 · 초점 유지) */}
                          <RecordButton day={day} open={menuOpen} single={choices.length === 1 ? choices[0] : null} onPress={openRecordMenu} c={c} />
                          {menuOpen ? <RecordMenu choices={choices} onChoose={runChoice} c={c} inset /> : null}
                        </>
                      ) : null}
                    </View>
                  ) : list.length === 0 ? (
                    <EmptyLine c={c} text={searching ? '찾는 기록이 없어요' : dayFilter === 'all' ? '기록 없음' : `${CATEGORY_LABEL[dayFilter]} 기록 없음`} />
                  ) : (
                    list.map((r, i) => (
                      <Fragment key={r.id}>
                        {searching && (i === 0 || list[i - 1].date !== r.date) ? (
                          <Text style={[styles.searchDate, { color: c.muted }, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>{`${korDay(r.date)} · ${weekdayKo(r.date)}`}</Text>
                        ) : null}
                        <TimelineRow
                          record={r}
                          first={i === 0 || (searching && list[i - 1].date !== r.date)}
                          highlighted={flash === r.id}
                          expanded={expandedRecord === r.id}
                          stackValue={stackContent}
                          actions={expandedRecord === r.id ? actionsFor(r) : []}
                          showWorkout={workoutVisible(r)}
                          revision={readRevision}
                          speed={r.kind === 'pitch' && canOpen(`/pitch/${r.date}`, release) ? speed : null}
                          onToggle={() => setExpandedRecord((current) => current === r.id ? null : r.id)}
                          onLayout={(y) => {
                            rowY.current.set(r.id, y);
                            if (focus?.id === r.id) tryScroll();
                          }}
                          c={c}
                        />
                      </Fragment>
                    ))
                  )}
                </Animated.View>
              </>
            )}
            {related.length > 0 && !searching ? (
              <View style={styles.related}>
                {related.map(({ title, href }) => (
                  <Press key={href} accessibilityRole="button" onPress={() => onTab(href)}
                    style={[styles.relatedLink, { backgroundColor: c.card, boxShadow: c.float }]}
                  >
                    <Text style={[TYPE.buttonCompact, { color: c.link }]}>{title}</Text>
                    <Icon name="chevron-right" size={15} color={c.link} />
                  </Press>
                ))}
              </View>
            ) : null}
            {(view === 'calendar' || stats.items) && s.items && s.error ? <Text style={{ color: c.muted, fontSize: 13 }}>{s.error} 받아 둔 기록이에요.</Text> : null}

          </Animated.ScrollView>
        </View>
      </GestureDetector>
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

/** '기록하기' — 고르기가 하나뿐이면 그 이름(투구 기록 · 운동 기록)으로 바로 연다 */
function RecordButton({ day, open, single, onPress, c }: { day: string; open: boolean; single: RecordChoice | null; onPress: () => void; c: Palette }) {
  const label = single === 'pitch' ? '투구 기록' : single === 'workout' ? '운동 기록' : '기록하기';
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${korDay(day)} ${label}`}
      accessibilityState={single ? undefined : { expanded: open }}
      onPress={onPress}
      style={[styles.add, { backgroundColor: c.action }]}
    >
      <Icon name="plus" size={16} color={c.onAction} />
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.onAction }]}>{label}</Text>
    </Press>
  );
}

/** 그날 고르기 두 줄 — 투구 · 운동(홈과 같은 그림) */
function RecordMenu({ choices, onChoose, c, inset = false }: { choices: RecordChoice[]; onChoose: (choice: RecordChoice) => void; c: Palette; inset?: boolean }) {
  return (
    <View accessibilityRole="menu" style={[styles.menu, inset ? styles.menuInset : { backgroundColor: c.card, boxShadow: c.float }]}>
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
  return visible ? <ActivityIndicator accessibilityLabel="기록을 불러오는 중이에요" color={color} style={styles.loading} /> : null;
}

const styles = StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: SPACE.side },
  viewButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  viewPill: { minHeight: 30, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  viewLabel: TYPE.buttonCompact,
  headerTitle: { flexShrink: 0 },
  searchSlot: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
  search: { overflow: 'hidden', height: 40, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  searchInput: { fontSize: 16, minHeight: 38, paddingHorizontal: 10 },
  scrollBody: { flex: 1 },
  content: { paddingHorizontal: SPACE.side, gap: SPACE.gap },
  refreshIndicator: { position: 'absolute', top: 11, alignSelf: 'center', zIndex: 1 },
  calendar: { gap: 4 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthLabel: { fontSize: 19, fontWeight: '800', flexShrink: 1 },
  monthStack: { flexDirection: 'column', alignItems: 'stretch' },
  monthBtn: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingStart: 2 },
  tools: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end' },
  navBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  todayBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  todayLabel: { fontSize: 15, fontWeight: '600', paddingHorizontal: 6 },
  calendarWindow: { overflow: 'hidden' },
  week: { flexDirection: 'row', gap: 3 },
  weekHead: { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 14, fontWeight: '600', paddingVertical: 3 },
  statsBar: { paddingHorizontal: SPACE.side },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  related: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  relatedLink: { minHeight: 44, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 3 },
  chip: { minWidth: 44, minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center' },
  dayTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  heading: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, alignItems: 'baseline', columnGap: 9, rowGap: 3 },
  date: { fontSize: 20 },
  count: { fontSize: 14, fontVariant: ['tabular-nums'] },
  add: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  menu: { borderRadius: RADIUS.card, overflow: 'hidden' },
  menuInset: { alignSelf: 'stretch' },
  menuRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  menuText: { flex: 1 },
  list: { position: 'relative', borderRadius: RADIUS.card, overflow: 'hidden' },
  searchDate: { fontSize: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  state: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 18 },
  loading: { paddingVertical: 18 },
});
