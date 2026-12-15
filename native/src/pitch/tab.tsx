import { type Href } from 'expo-router';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, PRESSED, SPACE, TYPE, usePalette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { PageHead, ScreenName, Segmented } from '~/shell/heading';
import { PitchSeg } from '~/pitch/seg';
import { recordsHref } from '~/records/intent';
import { ComparePickBar, LogList } from './log-list';
import { MonthGrid } from './month-grid';
import { PitchDayPanel } from './day-panel';
import { ArmStatusChip, ArmStatusPanel, PitchTodayCard, usePitchTodayState } from './today-card';
import { CompareMark, GaugeMark, PitcherMark, ZoneMark } from './dock-art';
import { RecentComparisons } from './recent-compare';
import { RecentPitches } from './recent-rows';
import { weekdayKo } from '~/home/plan-model';
import { monthOf, reloadFeatured, reloadNoteDays, useAllLogs, useDayThumbs, useMonth, useNoteDays } from './store';

import { READABLE_WIDE, TwoColumns, columnCell, columnRow, useColumns } from '~/lib/layout';
import { useOnTabActive, useRetapTop } from '~/shell/tab-pager';
import { useTabIntent } from '~/shell/tab-intent';
import { useMenu } from '~/shell/menu-store';
import { MenuButton } from '~/shell/menu-button';
import { LockedBlock } from '~/shell/locked';

/**
 * 투구 탭(앱 화면) — 첫 화면과 투구 기록이 이 판 하나를 나눠 쓴다(2026-10-20 김민: 종목 홈 추가).
 * 홈('투구', /videos): 2026-10-29 확정 디자인 '소프트 솔리드 툴 도크' — 제목 · 메뉴, 오늘 날짜 · 팔 상태, 도구 도크(3D 동작 분석 · 구속 측정 · ABS),
 * 오늘 투구 카드(투구 · 휴식 기록), 최근 투구. 트레이닝 · 암케어 · 메카닉은 트레이닝 탭, 운동 영상 · 투구 드릴은 트레이닝 탭 · 더보기로 옮겼다.
 * 투구 영상(/videos?view=videos, 웹이 스스로 연 옛 ?view=log 도): 찾기 · 달력(그날 공 수 · 영상 점) + 목록(2분할 비교) · 지난 영상 가져오기 ·
 * 구속 측정 관리자. 날짜를 누르면 그날 화면(/pitch/[date]). 남긴 기록 읽기(오늘 기록 보기 · 최근 투구 · 전체)는 기록 탭으로(PITCH-RECORDS-MINIMAL01 R2).
 * 웹 투구 탭(app/(app)/videos)과 같은 규칙.
 */
export function PitchTab({
  sharedHeader = false,
  today,
  bottom,
  onWeb,
  onTab,
  log = false,
  recordsTab = false,
}: {
  sharedHeader?: boolean;
  today: string;
  bottom: number;
  onWeb: (href: string) => void;
  onTab: (href: string) => void;
  log?: boolean;
  /** 하단 탭에 기록이 따로 있는가(판 15 사이트 탭) — 있으면 옛 [투구 | 기록] 고르개를 숨긴다 */
  recordsTab?: boolean;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  /* 위 고정 막대가 있으면 큰 제목을 걷는다(하단 탭 · 막대가 지금 탭을 이미 보인다) */
  const quiet = sharedHeader;
  /* [캘린더 | 목록] — 웹 투구 탭 고르개(pitch-log-heading.tsx PITCH_VIEW_OPTIONS). 찾기는 목록에만(웹 video-gallery 와 같다) */
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  /*
   * 관리자 칸은 사이트가 보낸 메뉴로 — 웹 visibleGroups 가 역할 · 권한(lib/permissions.ts)으로 거른 항목이 있으면 보인다(준관리자도, 2026-10-20).
   * 옛 사이트(메뉴에 없음)면 isAdmin 으로
   */
  const menu = useMenu();
  const hasMenu = (href: string) => menu.groups.some((g) => g.items.some((i) => i.href === href));
  const canAbs = hasMenu('/abs') || menu.isAdmin === true;
  const canVelocityAdmin = hasMenu('/admin/velocity') || menu.isAdmin === true;
  /* 오늘 투구 · 팔 상태(같은 값) — 팔 상태 칸은 주의 · 위험이면 처음부터 편다(안전 문장을 숨기지 않는다), 알약으로 접고 편다 */
  const todayState = usePitchTodayState(today);
  const armLevel = todayState.current?.status.level;
  const armKey = `${today}:${armLevel ?? ''}:${todayState.current?.status.headline ?? ''}`;
  const [armView, setArmView] = useState<{ key: string; open: boolean } | null>(null);
  const armOpen = armView?.key === armKey ? armView.open : armLevel === 'danger' || armLevel === 'caution';
  const [month, setMonth] = useState(monthOf(today));
  const [monthSettled, setMonthSettled] = useState(false);
  /* 고른 날 — 밑에 그날 칸(웹 video-calendar). 펴지면 320ms 뒤 화면 밖이면 굴려 보인다 */
  const [selected, setSelected] = useState<string | null>(null);
  const panelY = useRef(0);
  /*
   * 넓은 창(아이패드 가로)의 기록 — 왼쪽 달력 · 목록, 오른쪽 고른 날 칸(목록에서 줄을 누르면 그날 화면을 덮어 열지 않고 오른쪽에). 좁으면 예전처럼
   * 달력 밑에 그날 칸 · 목록 줄은 그날 화면(2026-10-26 아이패드 점검). 고른 날은 창 크기를 바꿔도 남는다.
   */
  const cols = useColumns();
  const rowY = useRef(0);
  const viewH = useRef(0);
  const scrollY = useRef(0);
  // 홈은 달력에서 고른 과거 달과 별개로 오늘의 달을 읽으며 같은 달을 중복 요청하지 않는다.
  const { logs, error, reload } = useMonth(log ? month : monthOf(today));
  const home = { logs, error, reload };
  // 홈에는 영상 썸네일이 없다. 달력에 들어갔을 때만 장면을 준비한다.
  const thumbs = useDayThumbs(log ? logs : null);
  /* 탭을 옮겼다 돌아오면 새로 받는다(판은 붙어 있다) */
  useOnTabActive(() => void Promise.all([reload(), reloadFeatured(), reloadNoteDays()]));
  const notes = useNoteDays();
  /* 홈 그날 칸의 '투구 탭에서 보기' — 달력이 그날을 연 채로(웹 /videos?date=) */
  useTabIntent('pitch', (d) => {
    setView('calendar');
    setMonthSettled(true);
    setMonth(monthOf(d));
    setSelected(d);
  });
  /* 처음 펼 달 — 이번 달에 기록이 없으면 가장 최근에 기록을 남긴 달(웹 video-calendar). 한 번 정했거나 달을 직접 옮겼으면 안 건드린다 */
  const needLatest = !monthSettled && logs?.length === 0;
  // 이번 달 기록이 없을 때만 과거에서 최근 한 건을 찾는다. 매 진입마다 전체 영상을 받지 않는다.
  const needHomeHistory = !log && home.logs !== null && !home.logs.some((l) => l.date.slice(0, 10) <= today);
  const all = useAllLogs((log && view === 'list') || needLatest || needHomeHistory);
  if (!monthSettled && logs?.length) setMonthSettled(true);
  if (needLatest && all.logs) {
    setMonthSettled(true);
    const latest = all.logs.reduce((m, l) => (l.date > m ? l.date : m), '');
    if (latest && monthOf(latest.slice(0, 10)) !== month) setMonth(monthOf(latest.slice(0, 10)));
  }
  /* 지금 탭(투구)을 다시 누르면 맨 위로 */
  const scrollRef = useRef<ScrollViewInstance>(null);
  useRetapTop(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  /* 홈 ↔ 기록을 바꾸면 맨 위부터(같은 판이라 굴린 자리가 남는다) */
  useEffect(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), [log]);
  useEffect(() => {
    if (!selected) return;
    const t = setTimeout(() => {
      /* 칸 위치는 오른쪽 열 기준이라 대략 — 밑으로 잘리면 그 칸 머리가 화면 위쪽에 오게 */
      /* 넓으면 그날 칸이 오른쪽 위라 굴릴 것 없다 */
      if (cols.two) return;
      const top = rowY.current + panelY.current;
      if (top + 160 > scrollY.current + viewH.current) scrollRef.current?.scrollTo({ y: Math.max(0, top - 80), animated: true });
    }, 320);
    return () => clearTimeout(t);
  }, [selected, cols.two]);
  const dayLogs = (day: string) => ((view === 'list' ? all.logs : logs) ?? []).filter((l) => l.date.slice(0, 10) === day);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      ref={scrollRef}
      onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
      onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={32}
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[
        { paddingTop: inset.top + 12, paddingBottom: bottom + 24, paddingHorizontal: SPACE.side, gap: SPACE.gap },
        READABLE_WIDE,
      ]}
    >
      {log ? (
        <>
          {/* 투구 첫 화면으로 — 하단바가 종목 바(‹)였을 때의 돌아가는 길(2026-10-27 HIG 검토 A안). 하단바 투구를 다시 눌러도 된다 */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="투구로 돌아가기"
            onPress={() => onWeb('/videos')}
            hitSlop={6}
            style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
          >
            <Icon name="back" size={22} color={c.link} />
            <Text style={{ color: c.link, fontSize: 17 }}>투구</Text>
          </Pressable>
          {/* 지난 영상 가져오기는 드물게 쓰여 머리 오른쪽 작은 알약으로(2026-10-21 김민: 달력 위 큰 칸이 첫 시야를 차지했다) */}
          <PageHead title="투구 영상">
            {/* 내 영상(즐겨찾기 · 비교 재료) — 기록 탭 아래 바로가기 카드를 걷어 투구 영상 머리로(PITCH-RECORDS-MINIMAL01 R2) */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="내 영상"
              onPress={() => pushOpen('/my-videos' as Href)}
              hitSlop={4}
              style={({ pressed }) => [styles.iconPill, { backgroundColor: c.chip }, pressed && PRESSED]}
            >
              <Icon name="clapperboard" size={18} color={c.link} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="지난 영상 가져오기"
              onPress={() => pushOpen('/pitch/import' as Href)}
              style={({ pressed }) => [styles.importBtn, { backgroundColor: c.chip }, pressed && PRESSED]}
            >
              <Icon name="film" size={16} color={c.link} />
              <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>가져오기</Text>
            </Pressable>
          </PageHead>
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
              <View style={[styles.pickHint, { backgroundColor: c.card }]}>
                <Text style={{ color: c.muted, fontSize: 15, textAlign: 'center' }}>{view === 'list' ? '목록에서 줄을 고르면' : '달력에서 날을 고르면'} 그날 기록이 여기 보여요.</Text>
              </View>
            )}
          </View>
          </View>
        </>
      ) : (
        <>
          {/* 머리 — 제목 · 전체 메뉴(☰), 그 밑 오늘 날짜 · 팔 상태 알약(2026-10-29 확정 디자인) */}
          {quiet ? <ScreenName title="투구" /> : (
            <PageHead title="투구">
              {/* 투구 영상 달력 · 목록(가져오기 · 2분할 비교 · 구속 측정 관리자) — 남긴 기록 읽기는 기록 탭으로 옮겨 머리 작은 알약으로 */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="투구 영상 · 가져오기 · 비교"
                onPress={() => onWeb('/videos?view=videos')}
                style={({ pressed }) => [styles.importBtn, { backgroundColor: c.chip }, pressed && PRESSED]}
              >
                <Icon name="film" size={16} color={c.link} />
                <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>영상</Text>
              </Pressable>
              {!sharedHeader && <MenuButton />}
            </PageHead>
          )}
          {recordsTab ? null : <PitchSeg value="/videos" onTab={onTab} />}
          <View style={styles.dateRow}>
            <View style={styles.date} accessible accessibilityLabel={`오늘 ${Number(today.slice(5, 7))}월 ${Number(today.slice(8, 10))}일 ${weekdayKo(today)}요일`}>
              <Text style={[TYPE.num, { color: c.ink, fontSize: 28, lineHeight: 32 }]}>{Number(today.slice(8, 10))}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{`${Number(today.slice(5, 7))}월 · ${weekdayKo(today)}요일`}</Text>
            </View>
            {quiet ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ArmStatusChip state={todayState} open={armOpen} onPress={() => setArmView({ key: armKey, open: !armOpen })} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="투구 영상 · 가져오기 · 비교"
                  onPress={() => onWeb('/videos?view=videos')}
                  style={({ pressed }) => [styles.videoBtn, { backgroundColor: c.chip }, pressed && PRESSED]}
                >
                  <Icon name="film" size={18} color={c.link} />
                </Pressable>
              </View>
            ) : (
              <ArmStatusChip state={todayState} open={armOpen} onPress={() => setArmView({ key: armKey, open: !armOpen })} />
            )}
          </View>
          {armOpen ? <ArmStatusPanel state={todayState} /> : null}
          {/*
            도구 도크 — 왼쪽 큰 3D 동작 분석(기능으로 들어가는 문, 탭이 3D 뷰어가 되지 않는다), 오른쪽 위 구속 측정 · 아래 ABS.
            아이패드에서는 도크 · 오늘 투구와 최근 투구를 두 열로, 휴대폰은 같은 읽기 순서로 잇는다.
          */}
          <TwoColumns ratio={[1, 1]} gap={20} left={
            <View style={{ gap: 14 }}>
              <ToolDock canAbs={canAbs} />
              <PitchTodayCard today={today} logs={home.logs} state={todayState} onRecords={() => onWeb(recordsHref({ date: today, category: 'pitch' }))} />
            </View>
          } right={
            <RecentPitches
              today={today}
              logs={[...(home.logs ?? []), ...(all.logs ?? [])]}
              loading={home.logs === null || (needHomeHistory && all.logs === null)}
              error={home.error || (needHomeHistory ? all.error : null)}
              onAll={() => onWeb(recordsHref({ category: 'pitch', view: 'stats' }))}
              onOpen={(l) => onWeb(recordsHref({ date: l.date.slice(0, 10), category: 'pitch', recordId: `pitch:${l.id}` }))}
              onRetry={() => void home.reload()}
            />
          } />
        </>
      )}
    </ScrollView>
    {/* 2분할 비교 고르는 중 — 하단 탭 위에 뜬 막대(웹 video-gallery) */}
    {log && view === 'list' ? <ComparePickBar bottom={bottom + 12} /> : null}
    </View>
  );
}

/**
 * 도구 도크(2026-10-29 확정 디자인 '소프트 솔리드 툴 도크' → 2026-11-02 영상 비교를 3D 와 같은 줄로) — 2×2:
 *   3D 동작 분석 | 영상 비교
 *   구속 측정    | ABS
 * 큰 3D 카드가 혼자 차지하던 자리를 줄여 두 분석 도구(3D · 영상 비교)를 첫 화면에 같이 둔다. 높이는 시작값(위 136 · 아래 120)을 바닥으로만
 * — 큰 글씨면 글이 늘어난 만큼 커진다. 좁은 창 · 큰 글씨(카드 폭 140 밑)는 한 줄에 하나씩 쌓는다(자르지 않음).
 * ABS 는 권한(사이트 메뉴 · 관리자)이 있을 때만 연다 — 없으면 같은 자리에 잠긴 블럭. 출시 전 베타로 잠긴 기능은 모양은 그대로, 누르면 안내만
 * (shell/release.ts — 영상 비교는 /pitch/* 라 지금 베타 정책상 잠겨 있다. 공개 범위는 정책 표가 정하고 여기서 넓히지 않는다).
 */
function ToolDock({ canAbs }: { canAbs: boolean }) {
  const c = usePalette();
  /* 정책이 바뀌면(로그인 · 서버 답) 다시 그린다 */
  const release = useRelease();
  const { width, fontScale } = useWindowDimensions();
  const cardW = (Math.min(width, 520) - SPACE.side * 2 - 12) / 2;
  const stacked = cardW < 140 * Math.min(fontScale, 2);
  /* 3D 그림은 카드 폭의 52%(110~132) — 위 줄 높이 136 안에 이름과 같이 든다 */
  const art = Math.min(132, Math.max(76, cardW * 0.52));
  const compareOpen = canOpen('/pitch/compare', release);
  const row = stacked ? styles.dockCol : styles.dockRow;
  return (
    <View style={styles.dock}>
      <View style={row}>
        <Press
          card
          accessibilityRole="button"
          accessibilityLabel="3D 동작 분석"
          onPress={() => pushOpen('/lab' as Href)}
          style={[styles.tool, styles.top, { backgroundColor: c.card, boxShadow: c.floatHero }]}
        >
          <HomeCardLight c={c} radius={RADIUS.card} />
          <PitcherMark size={art} />
          <Text lineBreakStrategyIOS="hangul-word" style={[styles.toolBig, { color: c.ink }]}>
            3D 동작 분석
          </Text>
        </Press>
        {compareOpen ? (
          <Press
            card
            accessibilityRole="button"
            accessibilityLabel="영상 비교"
            accessibilityHint="두 투구 영상을 같은 동작에 맞춰 함께 봐요"
            onPress={() => pushOpen({ pathname: '/pitch/compare' as Href as never, params: { new: '1', src: 'pitch' } })}
            style={[styles.tool, styles.top, { backgroundColor: c.card, boxShadow: c.float }]}
          >
            <HomeCardLight c={c} radius={RADIUS.card} />
            <CompareMark size={Math.min(84, art * 0.72)} c={c} />
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.toolBig, { color: c.ink }]}>
              영상 비교
            </Text>
          </Press>
        ) : (
          <LockedBlock icon="film" size={54} label="영상 비교" style={[styles.flex, { minHeight: 136 }]} />
        )}
      </View>
      <View style={row}>
        {/* 출시 전 베타로 잠긴 일반 · 준관리자 — ABS 와 같은 잠긴 블럭(회색 판 + 자물쇠, 누르면 안내만) */}
        {!canOpen('/velocity?mode=speed', release) ? (
          <LockedBlock icon="gauge" size={50} label="구속 측정" style={[styles.flex, { minHeight: 120 }]} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="구속 측정"
            onPress={() => pushOpen('/velocity?mode=speed' as Href)}
            style={({ pressed }) => [styles.tool, styles.bottom, { backgroundColor: c.card, boxShadow: c.float }, pressed && PRESSED]}
          >
            <GaugeMark size={60} c={c} />
            <Text lineBreakStrategyIOS="hangul-word" style={[styles.toolLabel, { color: c.ink }]}>
              구속 측정
            </Text>
          </Pressable>
        )}
        {canAbs && canOpen('/velocity?mode=abs', release) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ABS"
            onPress={() => pushOpen('/velocity?mode=abs' as Href)}
            style={({ pressed }) => [styles.tool, styles.bottom, { backgroundColor: c.card, boxShadow: c.float }, pressed && PRESSED]}
          >
            <ZoneMark size={44} c={c} />
            <Text style={[styles.toolLabel, { color: c.ink }]}>ABS</Text>
          </Pressable>
        ) : (
          /* 권한이 없으면 베타의 잠긴 블럭과 같은 모양 — 회색 판 + 자물쇠, 누르면 작은 안내 */
          <LockedBlock icon="zone" size={44} label="ABS" style={[styles.flex, { minHeight: 120 }]} />
        )}
      </View>
      {compareOpen ? <RecentComparisons /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pickHint: { borderRadius: 20, paddingHorizontal: 20, paddingVertical: 28 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', minHeight: 44, marginLeft: -6, marginBottom: -8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: -4 },
  date: { flexDirection: 'row', alignItems: 'baseline', gap: 9, flexShrink: 1 },
  dock: { gap: 12 },
  dockRow: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  dockCol: { gap: 12 },
  flex: { flex: 1 },
  tool: { flex: 1, borderRadius: RADIUS.card, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 14 },
  top: { position: 'relative', minHeight: 136 },
  bottom: { minHeight: 120 },
  toolBig: { fontSize: 20, fontWeight: '700', letterSpacing: -0.6, textAlign: 'center' },
  toolLabel: { fontSize: 15, fontWeight: '600', letterSpacing: -0.3, textAlign: 'center' },
  /* 머리 오른쪽 '가져오기' 알약 — '분석' 알약(AnalysisPill)과 같은 44 */
  iconPill: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  videoBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  importBtn: { minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
});
