import { type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { READABLE_WIDE, columnCell, columnRow, useColumns } from '~/lib/layout';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { Segmented } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { useMenu } from '~/shell/menu-store';
import { Press } from '~/shell/press';
import { pushOpen } from '~/shell/release';
import { useOnTabActive, useRetapTop, useTabActive } from '~/shell/tab-pager';
import { PitchDayPanel } from './day-panel';
import { ComparePickBar, LogList } from './log-list';
import { MonthGrid } from './month-grid';
import { PaneTitle, paneSide } from './pane';
import { usePitchInner } from './pitch-back';
import { monthOf, reloadFeatured, reloadNoteDays, useAllLogs, useDayThumbs, useMonth, useNoteDays, useVelocityDays } from './store';

/**
 * 내 영상 › 날짜별 기록 — 예전 '투구 영상' 화면 그대로(달력 · 목록 · 그날 칸 · 대표 영상 · 2분할 비교 · 지난 영상 가져오기 · 구속 측정 관리자).
 * 갤러리의 달력 단추나 날짜가 정해진 링크(홈 그날 칸 '투구 탭에서 보기')로 열고, 닫으면 갤러리로 돌아간다. 영상이 없는 날의 기록도 여기서 본다.
 * 처음 펼 달은 이번 달, 기록이 없으면 가장 최근에 남긴 달(웹 video-calendar 와 같은 규칙).
 */
export function PitchLogPane({ today, date, bottom, onClose, onBack }: {
  today: string;
  date: string | null;
  bottom: number;
  /** 갤러리로 */
  onClose: () => void;
  /** 위 막대의 뒤로 — 링크로 왔으면 왔던 곳, 아니면 갤러리 */
  onBack: () => void;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const active = useTabActive();
  usePitchInner(active, onBack);
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const [month, setMonth] = useState(monthOf(date ?? today));
  const [monthSettled, setMonthSettled] = useState(date != null);
  const [selected, setSelected] = useState<string | null>(date);
  /* 열려 있는 동안 다른 날짜로 다시 부르면 그날로 */
  const [asked, setAsked] = useState(date);
  if (asked !== date) {
    setAsked(date);
    if (date) {
      setView('calendar');
      setMonthSettled(true);
      setMonth(monthOf(date));
      setSelected(date);
    }
  }
  /*
   * 관리자 칸은 사이트가 보낸 메뉴로 — 웹 visibleGroups 가 역할 · 권한(lib/permissions.ts)으로 거른 항목이 있으면 보인다(준관리자도, 2026-10-20).
   * 옛 사이트(메뉴에 없음)면 isAdmin 으로
   */
  const menu = useMenu();
  const hasMenu = (href: string) => menu.groups.some((g) => g.items.some((i) => i.href === href));
  const canVelocityAdmin = hasMenu('/admin/velocity') || menu.isAdmin === true;
  const panelY = useRef(0);
  /* 넓은 창(아이패드 가로) — 왼쪽 달력 · 목록, 오른쪽 고른 날 칸. 고른 날은 창 크기를 바꿔도 남는다(2026-10-26 아이패드 점검) */
  const cols = useColumns();
  const rowY = useRef(0);
  const viewH = useRef(0);
  const scrollY = useRef(0);
  const { logs, error, reload } = useMonth(month);
  const thumbs = useDayThumbs(logs);
  useOnTabActive(() => void Promise.all([reload(), reloadFeatured(), reloadNoteDays()]));
  const notes = useNoteDays();
  /* 구속 측정 클립만 있는 날도 영상 점을 — 누르면 그날 화면의 구속 칸에서 공마다 본다 */
  const measured = useVelocityDays();
  const clips = useMemo(() => Object.fromEntries(Object.entries(measured ?? {}).map(([day, v]) => [day, v.clips])), [measured]);
  const needLatest = !monthSettled && logs?.length === 0;
  const all = useAllLogs(view === 'list' || needLatest);
  if (!monthSettled && logs?.length) setMonthSettled(true);
  if (needLatest && all.logs) {
    setMonthSettled(true);
    const latest = all.logs.reduce((m, l) => (l.date > m ? l.date : m), '');
    if (latest && monthOf(latest.slice(0, 10)) !== month) setMonth(monthOf(latest.slice(0, 10)));
  }
  const scrollRef = useRef<ScrollViewInstance>(null);
  useRetapTop(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  useEffect(() => {
    if (!selected) return;
    const t = setTimeout(() => {
      /* 칸 위치는 오른쪽 열 기준이라 대략 — 밑으로 잘리면 그 칸 머리가 화면 위쪽에 오게. 넓으면 그날 칸이 오른쪽 위라 굴릴 것 없다 */
      if (cols.two) return;
      const top = rowY.current + panelY.current;
      if (top + 160 > scrollY.current + viewH.current) scrollRef.current?.scrollTo({ y: Math.max(0, top - 80), animated: true });
    }, 320);
    return () => clearTimeout(t);
  }, [selected, cols.two]);
  const dayLogs = useCallback((day: string) => ((view === 'list' ? all.logs : logs) ?? []).filter((l) => l.date.slice(0, 10) === day), [view, all.logs, logs]);

  return (
    <View testID="pitch-log" style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]}>
      <ScrollView
        ref={scrollRef}
        onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
        onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        contentContainerStyle={[{ paddingTop: 12, paddingBottom: bottom + 24, paddingHorizontal: paneSide(width), gap: SPACE.gap }, READABLE_WIDE]}
      >
        <PaneTitle title="날짜별 기록">
          <Press accessibilityRole="button" accessibilityLabel="지난 영상 가져오기" onPress={() => pushOpen('/pitch/import' as Href)} style={[st.pill, { backgroundColor: c.chip }]}>
            <Icon name="film" size={16} color={c.link} />
            <Text style={[TYPE.buttonCompact, { color: c.ink }]}>가져오기</Text>
          </Press>
          <Press accessibilityRole="button" accessibilityLabel="날짜별 기록 닫기" onPress={onClose} style={st.icon}>
            <Icon name="x" size={20} color={c.ink} />
          </Press>
        </PaneTitle>
        {/* 관리자는 셋째 칸 '구속 측정 관리자'(웹 videos-client VELOCITY_ADMIN_OPTION) — 누르면 그 화면으로 가고 고른 보기는 그대로 */}
        <Segmented<'calendar' | 'list' | 'velocity'>
          label="기록 보기 방식"
          options={[
            { value: 'calendar', label: '캘린더' },
            { value: 'list', label: '목록' },
            ...(canVelocityAdmin ? [{ value: 'velocity' as const, label: '구속 측정 관리자' }] : []),
          ]}
          value={view}
          onChange={(v) => (v === 'velocity' ? pushOpen('/admin/velocity?from=pitch' as Href) : setView(v))}
        />
        <View
          onLayout={(e) => {
            cols.onLayout(e);
            rowY.current = e.nativeEvent.layout.y;
          }}
          style={columnRow(cols.two, SPACE.section)}
        >
          <View style={columnCell(cols.two, 3, SPACE.gap)}>
            {view === 'calendar' ? (
              <>
                {error && !logs ? <Text style={{ color: c.danger, fontSize: 15 }}>{error}</Text> : null}
                <MonthGrid
                  video
                  thumbs={thumbs}
                  clips={clips}
                  notes={notes}
                  month={month}
                  today={today}
                  logs={logs}
                  selected={selected}
                  onMonth={(m) => {
                    setMonthSettled(true);
                    setMonth(m);
                    setSelected(null);
                  }}
                  onDay={(day) => setSelected((cur) => (cur === day ? null : day))}
                />
                {/* 날을 누르면 밑에 그날 칸이 펴진다(웹 video-calendar DayPanel) — 같은 날을 다시 누르면 닫힘 */}
                {selected && !cols.two ? (
                  <View onLayout={(e) => (panelY.current = e.nativeEvent.layout.y)}>
                    <PitchDayPanel key={selected} date={selected} logs={dayLogs(selected)} />
                  </View>
                ) : null}
              </>
            ) : (
              <LogList
                logs={all.logs}
                today={today}
                onReveal={(y) => scrollRef.current?.scrollTo({ y: Math.max(0, scrollY.current + y - inset.top - 72), animated: true })}
                openDate={cols.two ? selected : null}
                onOpenDate={cols.two ? setSelected : undefined}
              />
            )}
          </View>
          {/* 오른쪽 칸 — 넓을 때만 고른 날(View 는 늘 둔다 — 창 크기를 바꿔도 달력 · 목록이 새로 붙지 않게) */}
          <View style={columnCell(cols.two, 2, SPACE.gap)}>
            {!cols.two ? null : selected ? (
              <PitchDayPanel key={selected} date={selected} logs={dayLogs(selected)} full />
            ) : (
              <View style={[st.hint, { backgroundColor: c.card }]}>
                <Text style={{ color: c.muted, fontSize: 15, textAlign: 'center' }}>{view === 'list' ? '목록에서 줄을 고르면' : '달력에서 날을 고르면'} 그날 기록이 여기 보여요.</Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
      {/* 2분할 비교 고르는 중 — 하단 탭 위에 뜬 막대(웹 video-gallery) */}
      {view === 'list' ? <ComparePickBar bottom={bottom + 12} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  hint: { borderRadius: 20, paddingHorizontal: 20, paddingVertical: 28 },
  pill: { minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
