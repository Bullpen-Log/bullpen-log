import { Image as ShotImage } from 'expo-image';
import { Stack } from 'expo-router';
import { useDeferredValue, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, SectionList, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { recentLine, type RecentEntry } from '~/compare/doc';
import { historyDay, historyMonths, historyPick, type HistoryMonth } from '~/compare/history';
import { compareStorage, useCompareStore } from '~/compare/store';
import { IconBtn } from '~/compare/ui/workspace-parts';
import { DOCK_CLEARANCE } from '~/coach/dock-model';
import { useCoachDockSlot } from '~/coach/dock-store';
import { HIGHLIGHT_ART } from '~/home/highlight-card';
import { READABLE } from '~/lib/layout';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { thumbSource, usePathThumbs, type Thumb } from '~/pitch/store';
import { ActionButton } from '~/shell/action-button';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

/*
 * 영상 비교 메인(김민 12-22 A 홈 카드 · 시안 '영상 비교 시안' 캔버스의 'A 다듬음'): 큰 제목 → 소개 카드(홈 하이라이트 영상 비교 카드 그대로 + 비교 시작)
 * → 비교 기록(해 넘기기 · 그 해 달 칩으로 골라 그 달만 한 카드 — A · B 첫 장면, 제목 · 날, 메모. 찾기 중에는 모든 달을 달 머리로). 기록이 없으면 '쓰는 법' 세 칸.
 */
const ART = HIGHLIGHT_ART.compare;
/** 그림 비율 — 늘리지 않고 오른쪽(화면 그림) 기준으로 채운다 */
const ART_RATIO = (() => {
  const s = ART.image != null ? Image.resolveAssetSource(ART.image) : null;
  return s?.width && s.height ? s.width / s.height : 2;
})();
const INTRO_MIN = 168;
const SHOT = { w: 46, h: 64 };
const ROW_PAD = 16;
const ROW_GAP = 14;
/** 장면 그림은 앞 60개만 받는다 — ponytail: 더 긴 기록은 보일 때 받기(onViewableItemsChanged)로 바꾸면 된다 */
const THUMB_LIMIT = 60;

/** 맨 위 소개 카드 — 그림 위 제목과 '비교 시작' 하나. 큰 글씨면 그림을 빼고 글에 자리를 준다(홈 카드와 같은 기준) */
function IntroCard({ onStart, disabled }: { onStart: () => void; disabled: boolean }) {
  const c = usePalette();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const showArt = fontScale < 1.35;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[st.intro, { minHeight: showArt ? Math.max(INTRO_MIN, width / ART_RATIO) : INTRO_MIN, backgroundColor: ART.background, borderColor: c.line, boxShadow: c.floatHero }]}>
      {showArt && ART.image != null ? (
        <Image accessibilityIgnoresInvertColors source={ART.image} style={[st.introArt, { aspectRatio: ART_RATIO }]} />
      ) : null}
      <View style={st.introCopy}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[st.introTitle, showArt && st.introTitleArt, { color: ART.ink }]}>
          {'같은 순간을\n나란히 비교'}
        </Text>
        <ActionButton label="비교 시작" a11yLabel="새 비교 시작" compact onPress={onStart} disabled={disabled} />
      </View>
    </View>
  );
}

/** 기록이 없을 때만 — 쓰는 법 세 칸 */
function Steps({ c }: { c: Palette }) {
  const steps: [IconName, string][] = [['film', '두 영상\n고르기'], ['link', '같은 장면\n맞추기'], ['pencil', '선 · 각도\n그리기']];
  return (
    <View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[TYPE.section, st.sectionHead, { color: c.ink }]}>쓰는 법</Text>
      <View style={[st.steps, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <HomeCardLight c={c} leftEdge={false} />
        {steps.map(([icon, label]) => (
          <View key={icon} style={st.step}>
            <View style={[st.stepIcon, { backgroundColor: c.chip }]}><Icon name={icon} size={22} color={c.link} /></View>
            <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.ink, textAlign: 'center' }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A · B 첫 장면 하나 — 비교 화면과 같은 A(짙은) · B(파랑) 표 */
function Shot({ t, letter, c }: { t: Thumb | undefined; letter: 'A' | 'B'; c: Palette }) {
  return (
    <View style={[st.shot, { backgroundColor: c.chip }]}>
      {t ? <ShotImage source={thumbSource(t)} contentFit="cover" transition={160} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        : <Icon name="film" size={16} color={c.muted} />}
      <View style={[st.badge, { backgroundColor: letter === 'A' ? 'rgba(16,40,59,0.78)' : c.action }]}>
        <Text maxFontSizeMultiplier={1.2} style={st.badgeText}>{letter}</Text>
      </View>
    </View>
  );
}

/** 비교 기록 한 줄 — 한 카드에 묶인 줄(처음 줄이 카드 위 모서리와 빛, 끝 줄이 아래 모서리) */
function HistoryRow({ entry, first, last, shots, now, onOpen }: {
  entry: RecentEntry; first: boolean; last: boolean; shots: [Thumb | undefined, Thumb | undefined]; now: number; onOpen: () => void;
}) {
  const c = usePalette();
  const when = historyDay(entry, now);
  const line = recentLine(entry);
  return (
    <Press accessibilityRole="button" accessibilityLabel={[entry.title, when, line].filter(Boolean).join(', ')} accessibilityHint="저장한 비교를 열어요"
      onPress={onOpen} style={[st.row, { backgroundColor: c.card }, first && st.rowFirst, last && st.rowLast]}>
      {first ? <HomeCardLight c={c} bottomEdge={false} leftEdge={false} /> : null}
      <View style={st.pair}>
        <Shot t={shots[0]} letter="A" c={c} />
        <Shot t={shots[1]} letter="B" c={c} />
      </View>
      <View style={st.details}>
        <View style={st.titleLine}>
          <Text numberOfLines={1} style={[TYPE.card, st.rowTitle, { color: c.ink }]}>{entry.title}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: c.muted }]}>{when}</Text>
        </View>
        {line ? <Text numberOfLines={1} style={[TYPE.body, st.rowLine, { color: c.ink }]}>{line}</Text> : null}
      </View>
      {last ? null : <View style={[st.separator, { backgroundColor: c.line }]} />}
    </Press>
  );
}

/** 달 머리 — '12월 3' */
function MonthHead({ label, count, first, c }: { label: string; count: number; first: boolean; c: Palette }) {
  return (
    <View accessibilityRole="header" accessibilityLabel={`${label} 비교 ${count}개`} style={[st.monthHead, !first && st.monthGap]}>
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.buttonCompact, { color: c.ink }]}>{label}</Text>
      <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>{count}</Text>
    </View>
  );
}

/** 달 칩 — 누르면 그 달 기록만(김민 12-22). 달이 하나면 안 그린다 */
function MonthChips({ months, picked, onPick, c }: { months: HistoryMonth[]; picked: string | undefined; onPick: (key: string) => void; c: Palette }) {
  if (months.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.chipsBleed} contentContainerStyle={st.chips}>
      {months.map((m) => {
        const on = m.key === picked;
        return (
          <Press key={m.key} accessibilityRole="button" accessibilityLabel={`${m.label} 비교 ${m.data.length}개`} accessibilityState={{ selected: on }}
            hitSlop={{ top: 4, bottom: 4 }} onPress={() => onPick(m.key)} style={[st.chip, { backgroundColor: on ? c.skyTint : c.chip }]}>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: on ? c.link : c.muted }]}>{m.month}</Text>
          </Press>
        );
      })}
    </ScrollView>
  );
}

/** 해 넘기기 '‹ 2026년 ›' — 기록이 두 해 이상일 때만. 왼쪽이 지난해 */
function YearStepper({ years, year, onYear, c }: { years: string[]; year: string | undefined; onYear: (year: string) => void; c: Palette }) {
  if (years.length < 2 || !year) return null;
  const i = years.indexOf(year);
  const older = years[i + 1];
  const newer = i > 0 ? years[i - 1] : undefined;
  const arrow = (to: string | undefined, icon: 'chevron-left' | 'chevron-right', label: string) => (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !to }} disabled={!to} hitSlop={{ left: 4, right: 4 }}
      onPress={() => to && onYear(to)} style={[st.yearArrow, !to && st.dim]}>
      <Icon name={icon} size={18} color={c.link} />
    </Press>
  );
  return (
    <View style={st.stepper}>
      {arrow(older, 'chevron-left', '지난해')}
      <Text maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite" style={[TYPE.buttonCompact, { color: c.ink }]}>{year}년</Text>
      {arrow(newer, 'chevron-right', '다음 해')}
    </View>
  );
}

/** 영상 비교 메인 — 기록이 없어도 소개 카드는 보인다 */
export function CompareSessions({ onNew, onOpen, onBack }: { onNew: () => void; onOpen: (id: string) => void; onBack: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { owner, version } = useCompareStore();
  const [entries, setEntries] = useState<RecentEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [yearPick, setYearPick] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const query = useDeferredValue(searching ? text : '').trim().toLocaleLowerCase();
  useEffect(() => {
    const storage = compareStorage();
    if (!owner || !storage) return;
    let alive = true;
    void storage.recent(Infinity).then((result) => {
      if (!alive) return;
      setEntries(result);
      setFailed(false);
    }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [owner, version, retry]);
  /* AI 코치 하단 버튼 — 기본 자리(왼쪽 아래). 목록 끝 줄이 그 밑에 깔리지 않게 그만큼 더 비운다 */
  const dockReserve = useCoachDockSlot(null);
  const found = (query ? entries?.filter(entry =>
    [entry.title, entry.memo, ...(Array.isArray(entry.labels) ? entry.labels : [])].some(label => typeof label === 'string' && label.toLocaleLowerCase().includes(query))
  ) : entries) ?? [];
  const months = historyMonths(found, now);
  /* 고른 해 · 달 — 없거나 지워졌으면 가장 최근. 찾기 중에는 모든 달 */
  const sel = historyPick(months, yearPick, pick);
  const shown = searching ? months : months.filter(m => m.key === sel.month);
  const pickYear = (year: string) => {
    setYearPick(year);
    setPick(null);
  };
  const thumbs = usePathThumbs(shown.flatMap(m => m.data).slice(0, THUMB_LIMIT).flatMap(e => [e.thumbPath, e.thumbPathB]).filter((p): p is string => !!p));
  const shot = (p: string | null | undefined) => (p ? thumbs[p] : undefined);
  const closeSearch = () => {
    setSearching(false);
    setText('');
  };

  const head = searching ? undefined : (
    <View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[TYPE.hero, { color: c.ink }]}>영상 비교</Text>
      <View style={st.introGap}><IntroCard onStart={onNew} disabled={!owner} /></View>
      {entries && !entries.length && !failed ? <Steps c={c} /> : null}
      {entries?.length ? (
        <>
          <View style={[st.historyRow, st.sectionHead]}>
            <View style={st.historyHead}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[TYPE.section, { color: c.ink }]}>비교 기록</Text>
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.muted }]}>{entries.length}</Text>
            </View>
            <YearStepper years={sel.years} year={sel.year} onYear={pickYear} c={c} />
          </View>
          <MonthChips months={sel.months} picked={sel.month} onPick={setPick} c={c} />
        </>
      ) : null}
    </View>
  );
  const empty = failed ? (
    <View style={st.empty}>
      <Text style={[TYPE.body, { color: c.muted }]}>비교 기록을 불러오지 못했어요.</Text>
      <ActionButton label="다시 시도" tone="secondary" compact onPress={() => setRetry(n => n + 1)} />
    </View>
  ) : !entries ? (
    <ActivityIndicator style={st.empty} color={c.muted} accessibilityLabel="비교 기록 불러오는 중" />
  ) : query ? (
    <Text style={[TYPE.body, st.empty, { color: c.muted, textAlign: 'center' }]}>검색에 맞는 비교가 없어요.</Text>
  ) : undefined;

  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <Stack.Screen options={{ gestureEnabled: true }} />
      <View style={[READABLE, st.content]}>
        <View style={st.header}>
          <IconBtn icon="back" label="뒤로" onPress={onBack} size={26} />
          {entries?.length ? (
            <Press accessibilityRole="button" accessibilityLabel={searching ? '찾기 닫기' : '비교 찾기'} accessibilityState={{ selected: searching }}
              onPress={searching ? closeSearch : () => setSearching(true)} style={[st.searchBtn, { backgroundColor: searching ? c.action : c.chip }]}>
              <Icon name="search" size={20} color={searching ? c.onAction : c.link} />
            </Press>
          ) : null}
        </View>
        {searching ? (
          <View style={[st.search, { backgroundColor: c.card, borderColor: c.line }]}>
            <Icon name="search" size={18} color={c.muted} />
            <TextInput accessibilityLabel="비교 찾기" placeholder="제목 · 메모 · 영상 찾기" placeholderTextColor={c.muted} autoFocus
              value={text} onChangeText={setText} returnKeyType="search" style={[st.input, { color: c.ink }]} />
          </View>
        ) : null}
        <SectionList style={st.screen} sections={shown} keyExtractor={entry => entry.id} stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: inset.bottom + SPACE.side + (dockReserve ? DOCK_CLEARANCE : 0) }}
          keyboardShouldPersistTaps="handled" ListHeaderComponent={head} ListEmptyComponent={empty}
          renderSectionHeader={({ section }) => (searching
            ? <MonthHead label={section.label} count={section.data.length} first={section.key === shown[0]?.key} c={c} /> : null)}
          renderItem={({ item, index, section }) => (
            <HistoryRow entry={item} first={index === 0} last={index === section.data.length - 1} now={now}
              shots={[shot(item.thumbPath), shot(item.thumbPathB)]} onOpen={() => onOpen(item.id)} />
          )} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, gap: 8, paddingHorizontal: SPACE.side },
  header: { minHeight: CONTROL.icon, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -12 },
  searchBtn: { width: CONTROL.icon, height: CONTROL.icon, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap, paddingHorizontal: 12, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: CONTROL.compact, paddingVertical: 6, fontSize: 16 },
  introGap: { marginTop: 16 },
  intro: { borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  introArt: { position: 'absolute', top: 0, right: 0, bottom: 0 },
  introCopy: { flex: 1, gap: 16, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16, justifyContent: 'space-between', alignItems: 'flex-start' },
  introTitle: { fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.78 },
  introTitleArt: { maxWidth: '55%' },
  sectionHead: { marginTop: 32, marginBottom: 12 },
  historyRow: { minHeight: CONTROL.icon, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', marginRight: -10 },
  yearArrow: { width: 36, height: CONTROL.icon, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.3 },
  chipsBleed: { marginHorizontal: -SPACE.side, marginBottom: 12 },
  chips: { gap: 8, paddingHorizontal: SPACE.side },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  monthHead: { flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingTop: 12, paddingBottom: 8, paddingHorizontal: 4 },
  monthGap: { paddingTop: 24 },
  steps: { flexDirection: 'row', paddingTop: 20, paddingBottom: 18, paddingHorizontal: 8, borderRadius: RADIUS.card },
  step: { flex: 1, alignItems: 'center', gap: 10 },
  stepIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: ROW_GAP, paddingVertical: 12, paddingHorizontal: ROW_PAD, overflow: 'hidden' },
  rowFirst: { borderTopLeftRadius: RADIUS.card, borderTopRightRadius: RADIUS.card },
  rowLast: { borderBottomLeftRadius: RADIUS.card, borderBottomRightRadius: RADIUS.card },
  separator: { position: 'absolute', left: ROW_PAD + SHOT.w * 2 + 2 + ROW_GAP, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  pair: { flexDirection: 'row', gap: 2, borderRadius: 10, overflow: 'hidden' },
  shot: { width: SHOT.w, height: SHOT.h, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, left: 4, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 11, lineHeight: 16, fontWeight: '700' },
  details: { flex: 1, minWidth: 0, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rowTitle: { flex: 1, minWidth: 0 },
  rowLine: { opacity: 0.8 },
  empty: { alignItems: 'center', gap: CONTROL.gap, paddingVertical: SPACE.section },
});
