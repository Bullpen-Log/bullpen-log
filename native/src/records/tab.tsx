import { type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecordItem } from '@/lib/records/day-records';
import { shiftDateKey } from '@/lib/pitch-stats';
import { READABLE_WIDE } from '~/lib/layout';
import { usePrefs } from '~/lib/prefs';
import { SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { PageHead } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useFocusRefresh, useOnTabActive, useRetapTop } from '~/shell/tab-pager';
import { useRecordsIntent } from '~/shell/tab-intent';
import { weekdayKo } from '~/home/plan-model';
import { PitchSeg } from '~/pitch/seg';
import { FILTERS, CATEGORY_LABEL, dayRecords, kindsOn, korDay, monthWeeks, sameDayIn, searchRecords, shiftMonth, weekOf, type RecordFilter } from './model';
import { dateOfRecord, pitchLogIdOf, RECORDS_PATH, resolveRecentDate, type RecordsIntent } from './intent';
import { loadOlderMonth, reloadRecords, resetRecordsStore, useRecords } from './store';
import { TimelineRow } from './row';

export { RECORDS_PATH };

export const resetRecordsCache = () => resetRecordsStore();

/** 날짜를 안 준 부탁(최근 · 기록 하나)이 목록을 기다리는 동안 — 목록이 오면 그날로 */
type Waiting = Pick<RecordsIntent, 'category' | 'recordId' | 'recent'>;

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
  const s = useRecords(today);
  const [selected, setSelected] = useState(today);
  const [expanded, setExpanded] = useState(false);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  const [filter, setFilter] = useState<RecordFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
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

  const items = useMemo(() => {
    const byId = new Map<string, RecordItem>();
    for (const r of [...Object.values(s.older).flat(), ...(s.items ?? [])]) byId.set(r.id, r);
    return [...byId.values()];
  }, [s.items, s.older]);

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

  /* 옛 달을 고르면 그 달만 더 받는다 */
  useEffect(() => loadOlderMonth(month), [month, s.from]);
  /* 다른 탭 · 위에 쌓인 화면(투구 기록 · 운동 · 체크인)에서 돌아오면 새로 받는다 — 날짜 · 묶음 · 자리는 그대로 */
  useOnTabActive(() => void reloadRecords(today));
  useFocusRefresh(() => void reloadRecords(today));
  const scroll = useRef<ScrollViewInstance>(null);
  useRetapTop(() => scroll.current?.scrollTo({ y: 0, animated: true }));

  useRecordsIntent((i, { fromSave }) => {
    setFocus(i.recordId ? { id: i.recordId } : null);
    if (fromSave) return;
    setExpandedRecord(null);
    setExpanded(false);
    setSearchOpen(false);
    setQuery('');
    setFilter(i.category);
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
  const list = searching ? searchRecords(items, query, filter) : dayRecords(items, day, filter);
  const loadingArchive = !searching && !!s.from && day < s.from && !s.older[month] && !s.error;
  const loading = s.items == null || (waiting != null && resolved == null) || loadingArchive;
  const firstUse = s.items != null && s.items.length === 0 && Object.values(s.older).every((x) => x.length === 0);

  /* 가리킨 줄로 굴리기 — 목록 칸의 자리와 그 줄의 자리를 다 안 뒤에 한 번 */
  const listY = useRef<number | null>(null);
  const rowY = useRef(new Map<string, number>());
  const scrolledFor = useRef<typeof focus>(null);
  const visibleFocus = focus && list.some((r) => r.id === focus.id) ? focus : null;
  const tryScroll = useCallback(() => {
    if (!visibleFocus || scrolledFor.current === visibleFocus || listY.current == null) return;
    const focus = visibleFocus;
    const y = rowY.current.get(focus.id);
    if (y == null) return;
    scrolledFor.current = focus;
    scroll.current?.scrollTo({ y: Math.max(0, listY.current + y - 120), animated: true });
    setFlash(focus.id);
  }, [visibleFocus]);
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
    setExpandedRecord(null);
    setWaiting(null);
    setSelected(d);
    setFocus(null);
  };
  const step = (dir: -1 | 1) => pick(expanded ? sameDayIn(shiftMonth(month, dir), day) : shiftDateKey(day, dir * 7), false);

  /* '+ 투구 기록' — 한 날만 보일 때(찾는 중이 아님) · 전체 · 투구 묶음 · 오늘까지 · 투구 기록을 열 수 있을 때(출시 정책 · 첫 설정) */
  const canAddPitch = !searching && !loading && (filter === 'all' || filter === 'pitch') && day <= today && !pitchSetup && canOpen('/pitch/edit', release);
  const editHref = (date: string, id?: string) => {
    const q = [`date=${date}`, id ? `id=${encodeURIComponent(id)}` : null, 'compact=1', searching ? null : `cat=${filter}`].filter(Boolean).join('&');
    return `/pitch/edit?${q}`;
  };
  const actionsFor = (r: RecordItem) => {
    const actions: { label: string; onPress: () => void }[] = [];
    if (r.kind === 'checkin') return actions;
    if (r.kind === 'pitch') {
      const id = pitchLogIdOf(r.id);
      if (id && !r.rested && canOpen('/pitch/edit', release)) {
        actions.push({ label: '수정', onPress: () => pushOpen(editHref(r.date, id) as Href) });
      }
      const href = `/pitch/${r.date}` as const;
      if (canOpen(href, release)) actions.push({ label: '그날 투구 상세', onPress: () => pushOpen(href) });
      return actions;
    }
    const href = `/training/day/${r.date}?kind=${r.kind}` as const;
    if (canOpen(href, release)) {
      const label = r.kind === 'training' ? '운동 상세' : r.kind === 'armcare' ? '암케어 상세' : '드릴 상세';
      actions.push({ label, onPress: () => pushOpen(href) });
    }
    return actions;
  };

  return (
    <ScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[{ paddingTop: inset.top + 12, paddingBottom: bottom + 24, paddingHorizontal: SPACE.side, gap: 14 }, READABLE_WIDE]}
    >
      <PageHead title="기록">
        <Press
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? '찾기 닫기' : '기록 찾기'}
          accessibilityState={{ expanded: searchOpen }}
          onPress={() => {
            if (searchOpen) setQuery('');
            setExpandedRecord(null);
            setSearchOpen((o) => !o);
          }}
          style={[styles.iconBtn, searchOpen && { backgroundColor: withAlpha(c.link, 0.14) }]}
        >
          <Icon name={searchOpen ? 'x' : 'search'} size={20} color={searchOpen ? c.link : c.ink} />
        </Press>
        {!sharedHeader && <MenuButton />}
      </PageHead>
      {standalone ? null : <PitchSeg value={RECORDS_PATH} onTab={onTab} />}
      {searchOpen ? (
        <View style={[styles.search, { backgroundColor: c.card, borderColor: c.line }]}>
          <Icon name="search" size={16} color={c.muted} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setExpandedRecord(null);
            }}
            placeholder="날짜 · 종류 · 메모로 찾기"
            placeholderTextColor={c.muted}
            accessibilityLabel="기록 찾기 글"
            returnKeyType="search"
            style={[styles.searchInput, { color: c.ink }]}
          />
          {query ? (
            <Press accessibilityRole="button" accessibilityLabel="찾는 글 지우기" onPress={() => { setQuery(''); setExpandedRecord(null); }} style={styles.clear}>
              <Icon name="x" size={16} color={c.muted} />
            </Press>
          ) : null}
        </View>
      ) : null}

      {/* 달 · 이전 · 오늘 · 다음 — 달을 누르면 달 전체를 펴고 접는다(편 동안 이전 · 다음은 달 단위) */}
      <View style={[styles.monthRow, stackContent && styles.monthStack]}>
        <Press
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월, ${expanded ? '달 접기' : '달 전체 보기'}`}
          onPress={() => setExpanded((x) => !x)}
          style={styles.monthBtn}
        >
          <Text maxFontSizeMultiplier={1.55} style={[TYPE.card, styles.monthLabel, { color: c.ink }]}>{`${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`}</Text>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
        </Press>
        <View style={styles.tools}>
          <Press accessibilityRole="button" accessibilityLabel={expanded ? '이전 달' : '이전 주'} onPress={() => step(-1)} style={styles.navBtn}>
            <Icon name="chevron-left" size={18} color={c.link} />
          </Press>
          <Press accessibilityRole="button" accessibilityLabel="오늘로" onPress={() => pick(today)} style={styles.todayBtn}>
            <Text style={{ color: c.link, fontSize: 14, fontWeight: '600' }}>오늘</Text>
          </Press>
          <Press accessibilityRole="button" accessibilityLabel={expanded ? '다음 달' : '다음 주'} onPress={() => step(1)} style={styles.navBtn}>
            <Icon name="chevron-right" size={18} color={c.link} />
          </Press>
        </View>
      </View>
      <View
        style={[
          styles.calendar,
          { backgroundColor: c.card },
          width < 360 && { marginHorizontal: 4 - SPACE.side, paddingHorizontal: 0 },
        ]}
      >
        {expanded ? (
          <View>
            <View style={styles.week}>
              {['월', '화', '수', '목', '금', '토', '일'].map((w) => (
                <Text key={w} maxFontSizeMultiplier={1.5} style={[styles.weekHead, { color: c.muted }]}>{w}</Text>
              ))}
            </View>
            {monthWeeks(month).map((week, index) => (
              <View key={index} style={styles.week}>
                {week.map((d, col) =>
                  d ? <DayButton key={d} date={d} small today={today} selected={day === d} marks={kindsOn(items, d)} onPress={() => pick(d)} c={c} /> : <View key={col} style={styles.cell} />
                )}
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.week, width < 328 && { gap: 0 }]}>
            {weekOf(day).map((d) => (
              <DayButton key={d} date={d} today={today} selected={day === d} marks={kindsOn(items, d)} onPress={() => pick(d)} c={c} />
            ))}
          </View>
        )}
      </View>

      {/* 묶음 넷 — 찾는 동안에도 같이 돈다, 고른 날은 그대로 남는다 */}
      <View accessibilityRole="tablist" style={styles.filters}>
        {FILTERS.map((f) => {
          const on = filter === f.value;
          return (
            <Press
              key={f.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                commit();
                setFilter(f.value);
                setExpandedRecord(null);
                setFocus(null);
              }}
              style={[styles.chip, { backgroundColor: on ? c.skyTint : 'transparent', borderColor: on ? withAlpha(c.link, 0.45) : 'transparent' }]}
            >
              <Text style={{ color: on ? c.link : c.muted, fontSize: 15, fontWeight: on ? '700' : '600' }}>{f.label}</Text>
            </Press>
          );
        })}
      </View>

      {/* 고른 날(찾는 중이면 '찾은 기록') · 그날 투구 남기기 */}
      <View style={styles.dayTitle}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.card, styles.date, { color: c.ink }]}>
            {searching ? '찾은 기록' : `${korDay(day)} ${weekdayKo(day)}`}
          </Text>
          {!loading && list.length > 0 ? <Text style={[styles.count, { color: c.muted }]}>{list.length}개</Text> : null}
        </View>
        {canAddPitch ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel={`${korDay(day)} 투구 기록 남기기`}
            onPress={() => pushOpen(editHref(day) as Href)}
            style={[styles.add, { backgroundColor: c.action }]}
          >
            <Icon name="plus" size={16} color={c.onAction} />
            <Text style={{ color: c.onAction, fontSize: 15, fontWeight: '600' }}>투구 기록</Text>
          </Press>
        ) : null}
      </View>

      <View
        onLayout={(e) => {
          listY.current = e.nativeEvent.layout.y;
          tryScroll();
        }}
        style={[styles.list, { backgroundColor: c.card }]}
      >
        {loading ? (
          s.items == null && s.error ? (
            <View style={styles.state}>
              <Icon name="circle-alert" size={20} color={c.danger} />
              <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{s.error}</Text>
              <Press accessibilityRole="button" onPress={() => void reloadRecords(today)} style={[styles.retry, { backgroundColor: c.action }]}>
                <Text style={{ color: c.onAction, fontSize: 15, fontWeight: '600' }}>다시 불러오기</Text>
              </Press>
            </View>
          ) : (
            <RecordsLoading color={c.muted} />
          )
        ) : firstUse ? (
          <EmptyLine c={c} text="아직 남긴 기록이 없어요" />
        ) : list.length === 0 ? (
          <EmptyLine c={c} text={searching ? '찾는 기록이 없어요' : filter === 'all' ? '기록 없음' : `${CATEGORY_LABEL[filter]} 기록 없음`} />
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
      </View>
      {s.items && s.error ? <Text style={{ color: c.muted, fontSize: 13 }}>{s.error} 받아 둔 기록이에요.</Text> : null}

    </ScrollView>
  );
}

function DayButton({ date, today, selected, marks, small = false, onPress, c }: { date: string; today: string; selected: boolean; marks: number; small?: boolean; onPress: () => void; c: Palette }) {
  const isToday = date === today;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${korDay(date)} ${weekdayKo(date)}요일${isToday ? ', 오늘' : ''}, ${marks ? `기록 ${marks}종류` : '기록 없음'}`}
      onPress={onPress}
      style={[small ? styles.cell : styles.day, selected && { backgroundColor: c.action }, !selected && isToday && { borderWidth: 1.5, borderColor: withAlpha(c.link, 0.5) }]}
    >
      {small ? null : <Text maxFontSizeMultiplier={1.5} style={{ color: selected ? withAlpha(c.onAction, 0.85) : c.muted, fontSize: 12 }}>{weekdayKo(date)}</Text>}
      <Text maxFontSizeMultiplier={1.45} style={[TYPE.num, { color: selected ? c.onAction : c.ink, fontSize: small ? 16 : 18 }]}>{Number(date.slice(8, 10))}</Text>
      <View style={styles.marks}>
        {Array.from({ length: Math.min(3, marks) }, (_, i) => (
          <View key={i} style={[styles.mark, { backgroundColor: selected ? c.onAction : c.link }]} />
        ))}
      </View>
    </Press>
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
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 14 },
  searchInput: { flex: 1, fontSize: 16, minHeight: 44 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthLabel: { fontSize: 18 },
  monthStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  monthBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  tools: { flexDirection: 'row', alignItems: 'center' },
  navBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  todayBtn: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  calendar: { borderRadius: 20, padding: 6 },
  week: { flexDirection: 'row', gap: 2 },
  day: { flex: 1, minWidth: 0, minHeight: 66, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 3 },
  weekHead: { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 13, paddingVertical: 6 },
  cell: { flex: 1, minWidth: 0, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2 },
  marks: { flexDirection: 'row', gap: 2, height: 4 },
  mark: { width: 4, height: 4, borderRadius: 2 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: { minWidth: 44, minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center' },
  dayTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  heading: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, alignItems: 'baseline', columnGap: 9, rowGap: 3 },
  date: { fontSize: 20 },
  count: { fontSize: 14, fontVariant: ['tabular-nums'] },
  add: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  list: { borderRadius: 20, overflow: 'hidden' },
  searchDate: { fontSize: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  state: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 18 },
  retry: { marginTop: 4, minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  loading: { paddingVertical: 18 },
});
