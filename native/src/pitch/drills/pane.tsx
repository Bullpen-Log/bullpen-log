import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LATER_CATEGORY, MECHANICS_CATEGORY_NAMES } from '@/lib/categories';
import { DRILL_EQUIPMENT, DRILL_STAGE_NAMES, focusPointLabel } from '@/lib/exercise-meta';
import { splitInstagramReference } from '@/lib/mechanics/reference-draft';
import { READABLE } from '~/lib/layout';
import { CONTROL, RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { EMPTY_DRILL_FILTERS, EMPTY_DRILL_VIEW, browseDrills, classifiedDrills, drillFilterCount, optionsOf, type DrillSort, type DrillView } from '~/library/drill-browse';
import { DRILL_LIST, EmptyAction, FilterSheet, SearchField, remember, type Drill, type FilterState } from '~/library/parts';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useRetapTop } from '~/shell/tab-pager';
import { useFavs } from '~/training/favorites';
import { useScreenData } from '~/training/screen';
import { PaneTitle, paneSide, useCloseOnLeave } from '../pane';
import { DrillPanel } from './drill-panel';
import { DrillRow } from './drill-row';
import { drillLine, needsNoGear } from './rows';

/**
 * 투구 › 드릴 영상(PITCH-FOUR-02-R1 3절) — 라이브러리(/library/mechanics)와 같은 목록 · 찾기 규칙 · 별을 쓰되, 이름을 읽어 고르는 한 줄 목록이다.
 * 지금 재생할 수 있는 공개 드릴만 보인다. 옛 이름 · 띄어쓰기가 달라도 찾는다(~/library/drill-browse). 고르면 이 안에서 상세가 열리고, 닫으면 찾던 말 ·
 * 거른 조건 · 굴린 자리가 그대로다. 라이브러리 화면의 조건은 바꾸지 않는다.
 */
type View_ = DrillView & { noGear: boolean };
const START: View_ = { ...EMPTY_DRILL_VIEW, noGear: false };
const SORTS: { value: DrillSort; label: string }[] = [
  { value: 'default', label: '기본순' },
  { value: 'name', label: '이름순' },
];
const playable = (g: Drill) => Boolean(g.videoPath || g.referenceVideoId || splitInstagramReference(g.description).url);

export function DrillsPane({ bottom, visit }: { bottom: number; visit: number }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const state = useScreenData<{ drills: Drill[] }>(DRILL_LIST, '', 'library:drills');
  const [view, setView] = useState<View_>(START);
  const [draft, setDraft] = useState<FilterState | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /* 마지막에 연 줄 — 닫으면 화면 읽기의 자리를 거기로 */
  const [opened, setOpened] = useState<string | null>(null);
  const show = useCallback((id: string) => {
    setOpen(id);
    setOpened(id);
  }, []);
  const close = useCallback(() => setOpen(null), []);
  useCloseOnLeave(visit, close);
  const list = useRef<ComponentRef<typeof FlatList<Drill>>>(null);
  const favs = useFavs();
  const top = () => list.current?.scrollToOffset({ offset: 0, animated: false });
  const change = (patch: Partial<View_>) => {
    setView({ ...view, ...patch });
    top();
  };
  useRetapTop(() => (open ? close() : list.current?.scrollToOffset({ offset: 0, animated: true })));

  const data = state.data;
  const drills = useMemo(() => {
    if (!data) return [];
    remember(data.drills);
    return classifiedDrills(data.drills).filter((g) => g.category !== LATER_CATEGORY && playable(g));
  }, [data]);
  const isFav = (g: Drill) => favs.fav('drill', g.id, g.favorite);
  const find = (v: View_) => browseDrills(v.noGear ? drills.filter((g) => needsNoGear(g.id, g.equipment)) : drills, v, isFav);
  const items = find(view);
  const groups = useMemo(
    () => [
      { key: 'focusPoints', label: '훈련 목적', options: [...new Set(drills.flatMap((g) => g.focusPoints))].sort((a, b) => a.localeCompare(b, 'ko')), optionLabel: focusPointLabel },
      { key: 'stage', label: '단계', options: DRILL_STAGE_NAMES },
      { key: 'category', label: '종류', options: optionsOf(MECHANICS_CATEGORY_NAMES, drills.flatMap((g) => g.categories ?? [g.category])) },
      { key: 'equipment', label: '장비', options: optionsOf(DRILL_EQUIPMENT, drills.flatMap((g) => g.equipment)) },
      { key: 'sort', label: '정렬', options: SORTS.map((x) => x.value), optionLabel: (v: string) => SORTS.find((x) => x.value === v)?.label ?? v },
    ],
    [drills]
  );
  const read = (f: FilterState): Partial<View_> => {
    const { sort, ...filters } = f;
    return { filters: { ...EMPTY_DRILL_FILTERS, ...filters }, sort: sort?.[0] === 'name' ? 'name' : 'default' };
  };
  const nFilters = drillFilterCount(view.filters) + (view.sort === 'name' ? 1 : 0);
  const picked = open ? (drills.find((g) => g.id === open) ?? null) : null;

  const header = (
    <View style={{ gap: 12, paddingTop: 12, paddingBottom: 4 }}>
      <PaneTitle title="드릴 영상">
        <Press
          accessibilityRole="button"
          accessibilityLabel="즐겨찾기만 보기"
          accessibilityState={{ selected: view.scope === 'fav' }}
          onPress={() => change({ scope: view.scope === 'fav' ? 'all' : 'fav' })}
          style={st.textBtn}
        >
          <Icon name="star" size={16} color={c.link} fill={view.scope === 'fav' ? c.link : 'none'} />
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>즐겨찾기</Text>
        </Press>
      </PaneTitle>
      <View style={{ marginHorizontal: -16 }}>
        <SearchField value={view.query} onChange={(query) => change({ query })} placeholder="드릴 이름 · 동작 · 장비" c={c} />
      </View>
      <View style={st.chips}>
        <Chip label="전체" on={!view.noGear} onPress={() => change({ noGear: false })} c={c} />
        <Chip label="장비 없이" on={view.noGear} onPress={() => change({ noGear: !view.noGear })} c={c} />
        <View style={{ flexGrow: 1 }} />
        <Press
          accessibilityRole="button"
          accessibilityLabel={nFilters ? `필터, ${nFilters}개 켜짐` : '필터'}
          onPress={() => setDraft({ ...view.filters, sort: view.sort === 'name' ? ['name'] : [] })}
          style={[st.chip, { backgroundColor: nFilters ? c.skyTint : c.chip }]}
        >
          <Icon name="settings2" size={16} color={nFilters ? c.link : c.ink} />
          <Text style={[TYPE.buttonCompact, { color: nFilters ? c.link : c.ink }]}>{nFilters ? `필터 ${nFilters}` : '필터'}</Text>
        </Press>
      </View>
      {state.failed && data ? (
        <Press accessibilityRole="button" onPress={() => void state.load()} style={st.notice}>
          <Text style={[TYPE.sub, { color: c.muted }]}>
            새 목록을 불러오지 못했어요. <Text style={{ color: c.link, fontWeight: '600' }}>다시 불러오기</Text>
          </Text>
        </Press>
      ) : null}
    </View>
  );

  const query = view.query.trim();
  const empty = !data ? (
    state.failed ? (
      <Empty title="드릴을 불러오지 못했어요" text={state.failed} c={c}>
        <EmptyAction label="다시 불러오기" onPress={() => void state.load()} c={c} />
      </Empty>
    ) : (
      <Skeleton c={c} />
    )
  ) : view.scope === 'fav' && !drills.some(isFav) ? (
    <Empty title="즐겨찾기한 드릴이 없어요" text="드릴 옆 별을 누르면 여기 모여요." c={c}>
      <EmptyAction label="전체 드릴 보기" onPress={() => change({ scope: 'all' })} c={c} />
    </Empty>
  ) : (
    <Empty title="맞는 드릴이 없어요" text={query ? `'${query}'로 찾은 드릴이 없어요.` : '조건에 맞는 드릴이 없어요.'} c={c}>
      {query ? <EmptyAction label="검색어 지우기" onPress={() => change({ query: '' })} c={c} /> : null}
      {nFilters || view.noGear || view.scope === 'fav' ? <EmptyAction label="조건 지우기" onPress={() => change({ ...START, query: view.query })} c={c} /> : null}
    </Empty>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <FlatList
        ref={list}
        testID="drill-list"
        data={items}
        extraData={[favs, open]}
        keyExtractor={(g) => g.id}
        renderItem={({ item, index }) => <DrillRow drill={item} line={drillLine(item.id, item.focusPoints, item.equipment)} first={index === 0} focus={!open && opened === item.id} onOpen={show} c={c} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        initialNumToRender={9}
        windowSize={9}
        refreshControl={data ? <RefreshControl refreshing={state.refreshing} onRefresh={() => void state.refresh()} /> : undefined}
        contentContainerStyle={[{ paddingHorizontal: paneSide(width), paddingBottom: bottom + 24 }, READABLE]}
      />
      {picked ? <DrillPanel drill={picked} bottom={bottom} onClose={close} /> : null}
      <FilterSheet
        open={draft != null}
        onClose={() => setDraft(null)}
        groups={groups}
        value={draft ?? {}}
        onChange={(f) => setDraft({ ...f, sort: (f.sort ?? []).slice(-1) })}
        onApply={() => {
          if (draft) change(read(draft));
          setDraft(null);
        }}
        resultCount={draft ? find({ ...view, ...read(draft) }).length : null}
        unit="드릴"
        c={c}
      />
    </View>
  );
}

function Chip({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press select selected={on} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[st.chip, { backgroundColor: on ? c.skyTint : c.chip, borderColor: on ? c.link : 'transparent' }]}>
      <Text style={[TYPE.buttonCompact, { color: on ? c.link : c.ink }]}>{label}</Text>
    </Press>
  );
}

function Empty({ title, text, children, c }: { title: string; text: string; children?: React.ReactNode; c: Palette }) {
  return (
    <View style={st.empty}>
      <Text style={[TYPE.card, { color: c.ink, textAlign: 'center' }]}>{title}</Text>
      <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>{text}</Text>
      <View style={st.actions}>{children}</View>
    </View>
  );
}

function Skeleton({ c }: { c: Palette }) {
  return (
    <View accessible accessibilityLabel="드릴을 불러오는 중">
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} style={st.skeleton}>
          <View style={{ width: 92, height: 64, borderRadius: 10, backgroundColor: c.chip }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ height: 14, width: '55%', borderRadius: 7, backgroundColor: c.chip }} />
            <View style={{ height: 12, width: '75%', borderRadius: 6, backgroundColor: c.chip }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  textBtn: { minHeight: CONTROL.compact, flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { minHeight: CONTROL.compact, borderRadius: RADIUS.pill, borderWidth: 1, borderColor: 'transparent', paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 6 },
  notice: { minHeight: 44, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, paddingTop: 48, paddingHorizontal: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingTop: 8 },
  skeleton: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
});
