import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LATER_CATEGORY } from '@/lib/categories';
import { showAppMenu } from '~/shell/app-dialog';
import {
  GOALS,
  KIT_GROUPS,
  KIT_KEYS,
  LANES,
  LEVEL_NAMES,
  PRESETS,
  addKit,
  applyPreset,
  availabilityOf,
  facetsFor,
  kitGroupOf,
  kitLabel,
  kitNames,
  missingLabel,
  presetOn,
  removeKit,
  selectDrills,
  type Availability,
  type BlockReason,
  type SelectorPick,
  type SelectorQuery,
  type SelectorResult,
} from '@/lib/mechanics/drill-selector';
import { splitInstagramReference } from '@/lib/mechanics/reference-draft';
import { Thumb } from '~/lib/thumb';
import { RADIUS, type Palette } from '~/lib/ui';
import { Segmented } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useScreenData } from '~/training/screen';
import { Sheet } from '~/workout/sheets';
import { EXERCISE_LIST, remember, type Drill, type Exercise } from './parts';
import { savePickerQuery } from './picker-state';

/**
 * 목적 · 장비로 드릴 찾기(04 메커니즘 후보 6ce496fc59, 2026-12-18 승인) — 투구 드릴 목록 안의 한 보기.
 * 목적 · 훈련(본훈련 · 학습 · 워밍업 · 던지기 · 파워) · 난이도 · 자세한 움직임 · 있는 장비를 고르면 바로 셋까지(서로 다른 묶음) 보인다.
 * 셈은 lib/mechanics/drill-selector(시험 있음). 실제 공개 · 재생 여부는 받은 드릴 목록(파워는 운동 목록)으로 막는다.
 * 카드는 기존 드릴 상세(/library/drill/<id>) · 파워는 자기 운동 상세(/library/exercise/<id>)를 연다 — 수행 · 진도 · 세션 배정은 바꾸지 않는다.
 */

const drillPlayable = (g: Drill) => Boolean(g.videoPath || g.referenceVideoId || splitInstagramReference(g.description).url);
const exercisePlayable = (x: Exercise) => Boolean(x.videoPath || x.referenceVideoId || x.instagram);
const SHOWN_BLOCKS: BlockReason[] = ['단계 초과', '본훈련 단계 밖', '공을 놓는 동작', '공 크기 확정 전', '촬영 대기', '재생 불가', '보류 또는 숨김', '파워 미공개'];

export function DrillPicker({ drills, query, onChange, c }: { drills: readonly Drill[]; query: SelectorQuery; onChange: (q: SelectorQuery) => void; c: Palette }) {
  const [kitOpen, setKitOpen] = useState(false);
  const [moreGoals, setMoreGoals] = useState(false);
  const [showFacets, setShowFacets] = useState(false);
  const wanted = kitNames([query.want, query.withTool].filter((v): v is string => !!v)).join(' + ');
  const set = (patch: Partial<SelectorQuery>) => {
    const next = { ...query, ...patch };
    if ('want' in patch || (next.withTool && !next.kit.includes(next.withTool))) {
      if (!('want' in patch)) next.want = null;
      next.withTool = null;
    }
    savePickerQuery(next);
    onChange(next);
  };
  const drillAvail = useMemo(
    () =>
      availabilityOf({
        drills: drills.map((g) => ({ id: g.id, playable: drillPlayable(g), held: g.held === true, later: g.category === LATER_CATEGORY })),
        exercises: [],
      }),
    [drills]
  );
  const facets = facetsFor(query.goal, query.lane);
  const toolKeys = KIT_KEYS.filter((k) => kitGroupOf(k) === '도구');
  const chooseWant = () => {
    const options = ['지정 안 함', ...toolKeys.map(kitLabel), '취소'];
    showAppMenu({ title: '꼭 쓸 장비', options, cancelButtonIndex: options.length - 1 }, (i) => {
      if (i === 0) set({ want: null });
      else if (i > 0 && i <= toolKeys.length) set({ want: toolKeys[i - 1], kit: addKit(query.kit, toolKeys[i - 1]) });
    });
  };

  return (
    <View style={{ gap: 16 }}>
      <Group title="무엇을 연습할까요?" c={c} action={
        <Press accessibilityRole="button" accessibilityState={{ expanded: moreGoals }} style={st.textBtn} onPress={() => setMoreGoals(!moreGoals)}>
          <Text style={[st.bold, { color: c.link }]}>{moreGoals ? '접기' : '목적 전체'}</Text>
        </Press>
      }>
        <Chips items={GOALS.filter((g, i) => moreGoals || i < 6 || g === query.goal).map((g) => ({ key: g, label: g, on: g === query.goal, onPress: () => set({ goal: g, facet: null }) }))} c={c} />
      </Group>

      <Group title="훈련" c={c}>
        <Chips
          items={LANES.map((l) => ({
            key: l.value,
            label: l.label,
            on: l.value === query.lane,
            onPress: () => set({ lane: l.value, facet: null, noRelease: l.value === 'throw' ? false : query.noRelease }),
          }))}
          c={c}
        />
        <Text style={[st.small, { color: c.muted }]}>{LANES.find((l) => l.value === query.lane)?.desc}</Text>
      </Group>

      <Group title="난이도" c={c}>
        <Segmented
          label="드릴 고르기 난이도"
          options={LEVEL_NAMES.map((n, i) => ({ value: String(i), label: n }))}
          value={String(query.level)}
          onChange={(v) => set({ level: Number(v) as SelectorQuery['level'] })}
        />
      </Group>

      {facets.length ? (
        <Press accessibilityRole="button" accessibilityState={{ expanded: showFacets }} onPress={() => setShowFacets(!showFacets)} style={[st.row, { justifyContent: 'space-between', minHeight: 44 }]}>
          <Text style={[st.bold, { color: c.ink }]}>세부 동작 · {query.facet ?? '전체'}</Text>
          <Text style={[st.bold, { color: c.link }]}>{showFacets ? '접기' : '선택'}</Text>
        </Press>
      ) : null}
      {showFacets && facets.length ? (
        <Group title="자세한 움직임" c={c}>
          <Chips
            items={[
              { key: '__all', label: '전체', on: query.facet == null, onPress: () => set({ facet: null }) },
              ...facets.map((f) => ({ key: f, label: f, on: f === query.facet, onPress: () => { set({ facet: f }); setShowFacets(false); } })),
            ]}
            c={c}
          />
        </Group>
      ) : null}

      <View style={[st.row, { gap: 8, flexWrap: 'wrap' }]}>
        <Toggle
          label="공을 놓지 않는 드릴만"
          on={query.noRelease}
          disabled={query.lane === 'throw'}
          onPress={() => set({ noRelease: !query.noRelease })}
          c={c}
        />
        <Press
          onPress={chooseWant}
          accessibilityRole="button"
          accessibilityLabel={`꼭 쓸 장비 ${wanted || '지정 안 함'}, 바꾸기`}
          style={[st.pill, { backgroundColor: query.want ? c.skyTint : c.chip }]}
        >
          <Text style={[st.bold, { color: query.want ? c.link : c.ink }]}>{query.want ? `꼭 쓸 장비 · ${wanted}` : '꼭 쓸 장비'}</Text>
          <Icon name="chevron-down" size={14} color={c.muted} />
        </Press>
      </View>

      <Group title="빠른 선택" c={c}>
        <Chips
          items={PRESETS.map((p) => ({
            key: p.key,
            label: p.label,
            on: presetOn(query, p),
            onPress: () => {
              const next = applyPreset(query, p);
              savePickerQuery(next);
              onChange(next);
            },
          }))}
          c={c}
        />
      </Group>

      <Group
        title="내 장비 · 공간"
        action={
          <Press onPress={() => setKitOpen(true)} accessibilityRole="button" accessibilityLabel="장비 · 공간 추가" style={st.textBtn}>
            <Icon name="plus" size={15} color={c.link} />
            <Text style={[st.bold, { color: c.link }]}>추가</Text>
          </Press>
        }
        c={c}
      >
        {query.kit.length > 0 ? (
          <View style={st.wrap}>
            {query.kit.map((k) => (
              <Press
                key={k}
                onPress={() => set({ kit: removeKit(query.kit, k), ...(query.want === k ? { want: null } : {}) })}
                accessibilityRole="button"
                accessibilityLabel={`${kitLabel(k)} 빼기`}
                style={[st.token, { backgroundColor: c.skyTint }]}
              >
                <Text style={[st.bold, { color: c.link }]}>{kitLabel(k)}</Text>
                <Icon name="x" size={13} color={c.link} />
              </Press>
            ))}
          </View>
        ) : (
          <Text style={[st.small, { color: c.muted }]}>맨몸 · 고른 장비 없음</Text>
        )}
      </Group>

      {query.lane === 'power' ? <PowerResults query={query} drillAvail={drillAvail} onAdd={(keys) => set({ kit: addKit(query.kit, ...keys) })} c={c} /> : <Results result={selectDrills(query, drillAvail)} drills={drills} exercises={null} onAdd={(keys) => set({ kit: addKit(query.kit, ...keys) })} c={c} />}

      <KitSheet open={kitOpen} kit={query.kit} onToggle={(k) => set({ kit: query.kit.includes(k) ? removeKit(query.kit, k) : addKit(query.kit, k), ...(query.want === k && query.kit.includes(k) ? { want: null } : {}) })} onClose={() => setKitOpen(false)} c={c} />
    </View>
  );
}

/** 파워 칸 — 파워는 자기 운동 ID 의 공개 · 재생으로만 판단하므로 운동 목록을 받아서 고른다 */
function PowerResults({ query, drillAvail, onAdd, c }: { query: SelectorQuery; drillAvail: Availability; onAdd: (keys: string[]) => void; c: Palette }) {
  const state = useScreenData<{ exercises: Exercise[] }>(EXERCISE_LIST, '', 'library:exercises');
  const exercises = state.data?.exercises ?? null;
  const avail = useMemo<Availability | null>(() => {
    if (!exercises) return null;
    remember(exercises);
    const power = availabilityOf({ drills: [], exercises: exercises.map((x) => ({ id: x.id, playable: exercisePlayable(x), hidden: x.hiddenAt != null })) });
    return { drill: drillAvail.drill, power: power.power };
  }, [exercises, drillAvail]);
  if (!avail)
    return state.failed ? (
      <Press onPress={() => void state.load()} accessibilityRole="button" style={st.textBtn}>
        <Text style={[st.small, { color: c.muted }]}>
          파워 운동 목록을 불러오지 못함 · <Text style={{ color: c.link, fontWeight: '700' }}>다시 불러오기</Text>
        </Text>
      </Press>
    ) : (
      <ActivityIndicator accessibilityLabel="파워 운동 목록 불러오는 중" style={{ marginTop: 12 }} />
    );
  return <Results result={selectDrills(query, avail)} drills={null} exercises={exercises} onAdd={onAdd} c={c} />;
}

function Results({ result, drills, exercises, onAdd, c }: { result: SelectorResult; drills: readonly Drill[] | null; exercises: readonly Exercise[] | null; onAdd: (keys: string[]) => void; c: Palette }) {
  const thumbOf = (p: SelectorPick) =>
    (p.route.kind === 'drill' ? drills?.find((g) => g.id === p.route.id)?.thumbUrl : exercises?.find((x) => x.id === p.route.id)?.thumbUrl) ?? null;
  const excluded = SHOWN_BLOCKS.flatMap((r) => (result.blocked[r] ? [`${r} ${result.blocked[r]}`] : []));
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[st.section, { color: c.ink }]}>
        {result.picks.length > 0 ? `추천 ${result.picks.length}개` : '맞는 드릴 없음'}
      </Text>
      {result.picks.map((p, i) => (
        <PickCard key={p.route.id} p={p} index={i} thumb={thumbOf(p)} c={c} />
      ))}
      {result.near.length > 0 ? (
        <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float, gap: 4 }]}>
          <Text style={[st.bold, { color: c.ink }]}>이것만 더 있으면</Text>
          {result.near.map((x) => {
            const options = [...new Map(x.missing.options.map(keys => [keys.join(','), keys])).values()];
            const add = [...x.missing.need, ...(options[0] ?? [])];
            return (
              <View key={x.drill.id} style={[st.row, { gap: 8, minHeight: 48 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text lineBreakStrategyIOS="hangul-word" style={[st.bold, { color: c.ink }]}>
                    {exercises ? x.drill.power?.title ?? x.drill.title : x.drill.title}
                  </Text>
                  <Text style={[st.small, { color: c.muted }]}>필요 · {missingLabel(x.missing)}</Text>
                </View>
                <Press
                  onPress={() => {
                    void Haptics.selectionAsync();
                    if (options.length < 2) onAdd(add);
                    else showAppMenu({
                      title: '사용할 수 있는 조건 선택',
                      options: [...options.map(keys => kitNames([...x.missing.need, ...keys]).join(' + ')), '취소'],
                      cancelButtonIndex: options.length,
                    }, i => { if (options[i]) onAdd([...x.missing.need, ...options[i]]); });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={options.length > 1 ? '필요 조건 선택' : `${kitNames(add).join(', ')} 추가`}
                  style={[st.addBtn, { backgroundColor: c.chip }]}
                >
                  <Icon name="plus" size={14} color={c.link} />
                  <Text style={[st.bold, { color: c.link }]}>추가</Text>
                </Press>
              </View>
            );
          })}
        </View>
      ) : null}
      {excluded.length > 0 ? <Text style={[st.small, { color: c.muted }]}>제외 · {excluded.join(' · ')}</Text> : null}
    </View>
  );
}

function PickCard({ p, index, thumb, c }: { p: SelectorPick; index: number; thumb: string | null; c: Palette }) {
  const d = p.drill;
  const open = () =>
    router.push((p.route.kind === 'drill' ? { pathname: '/library/drill/[id]', params: { id: p.route.id } } : { pathname: '/library/exercise/[id]', params: { id: p.route.id } }) as Href);
  const options = p.option.length ? [p.option] : [];
  const notes = [d.release ? null : '공을 놓지 않음', p.role === '준비' ? '준비 동작' : null].filter(Boolean) as string[];
  const label = [
    `${index + 1}번`,
    p.title,
    p.role,
    d.stage,
    `훈련 목적 ${d.goals.map((g, i) => `${i + 1}순위 ${g}`).join(', ')}`,
    d.need.length ? `필수 ${kitNames(d.need).join(', ')}` : null,
    options.length ? `사용 ${options.map((o) => kitNames(o).join(' + ')).join(' 또는 ')}` : null,
    ...notes,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Press onPress={open} accessibilityRole="button" accessibilityLabel={`${label}, 상세 보기`} style={[st.card, st.pick, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={[st.thumb, { backgroundColor: c.chip }]}>
        {thumb ? <Thumb uri={thumb} style={StyleSheet.absoluteFill} /> : <Icon name={p.role === '파워' ? 'dumbbell' : 'activity'} size={20} color={c.link} />}
        <View style={[st.num, { backgroundColor: c.card }]}>
          <Text style={[st.tiny, { color: c.ink, fontWeight: '700' }]}>{index + 1}</Text>
        </View>
      </View>
      <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[st.name, { color: c.ink }]}>
          {p.title}
        </Text>
        <View style={[st.row, { gap: 6, flexWrap: 'wrap' }]}>
          <Text style={[st.badge, { color: c.link, backgroundColor: c.skyTint }]}>{p.role}</Text>
          <Text style={[st.tiny, { color: c.muted }]}>{d.stage}</Text>
          {d.goals.map((g, i) => (
            <Text key={g} style={[st.tiny, { color: i === p.goalRank ? c.link : c.muted, fontWeight: i === p.goalRank ? '700' : '400' }]}>
              {i + 1}순위 {g}
            </Text>
          ))}
        </View>
        {d.need.length ? (
          <Text style={[st.small, { color: c.ink }]}>
            <Text style={{ color: c.muted }}>필수 </Text>
            {kitNames(d.need).join(' · ')}
          </Text>
        ) : null}
        {options.length ? (
          <Text style={[st.small, { color: c.ink }]}>
            <Text style={{ color: c.muted }}>사용 </Text>
            {options.map((o) => kitNames(o).join(' + ')).join(' 또는 ')}
          </Text>
        ) : null}
        {notes.length ? <Text style={[st.tiny, { color: c.muted }]}>{notes.join(' · ')}</Text> : null}
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

/** 장비 · 공간 · 지지 · 사람 — 묶음마다 켜고 끈다 */
function KitSheet({ open, kit, onToggle, onClose, c }: { open: boolean; kit: readonly string[]; onToggle: (k: string) => void; onClose: () => void; c: Palette }) {
  return (
    <Sheet open={open} onClose={onClose} title="내 장비 · 공간" description="사용할 수 있는 장비와 공간만 선택합니다." c={c}>
      <View style={{ gap: 16 }}>
        {KIT_GROUPS.map((group) => {
          const keys = KIT_KEYS.filter((k) => kitGroupOf(k) === group);
          if (keys.length === 0) return null;
          return (
            <View key={group} style={{ gap: 8 }}>
              <Text style={[st.bold, { color: c.muted }]}>{group}</Text>
              <View style={st.wrap}>
                {keys.map((k) => {
                  const on = kit.includes(k);
                  return (
                    <Press
                      key={k}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onToggle(k);
                      }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[st.token, { backgroundColor: on ? c.action : c.chip }]}
                    >
                      {on ? <Icon name="check" size={13} color={c.onAction} /> : null}
                      <Text style={[st.bold, { color: on ? c.onAction : c.ink }]}>{kitLabel(k)}</Text>
                    </Press>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

function Group({ title, action, children, c }: { title: string; action?: ReactNode; children: ReactNode; c: Palette }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={[st.row, { justifyContent: 'space-between' }]}>
        <Text accessibilityRole="header" style={[st.bold, { color: c.ink }]}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function Chips({ items, c }: { items: { key: string; label: string; on: boolean; onPress: () => void }[]; c: Palette }) {
  return (
    <View style={st.wrap}>
      {items.map((x) => (
        <Press
          key={x.key}
          accessibilityRole="button"
          accessibilityState={{ selected: x.on }}
          onPress={() => {
            void Haptics.selectionAsync();
            x.onPress();
          }}
          style={[st.chip, { backgroundColor: x.on ? c.action : c.chip }]}
        >
          <Text style={[st.bold, { color: x.on ? c.onAction : c.ink }]}>{x.label}</Text>
        </Press>
      ))}
    </View>
  );
}

function Toggle({ label, on, disabled, onPress, c }: { label: string; on: boolean; disabled?: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      style={[st.pill, { backgroundColor: on ? c.skyTint : c.chip, opacity: disabled ? 0.45 : 1 }]}
    >
      <Icon name={on ? 'circle-check' : 'circle'} size={15} color={on ? c.link : c.muted} />
      <Text style={[st.bold, { color: on ? c.link : c.ink }]}>{label}</Text>
    </Press>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: 'center' },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  token: { minHeight: 36, borderRadius: 18, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  textBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  addBtn: { minHeight: 40, borderRadius: 20, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  card: { borderRadius: RADIUS.card, padding: 12 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 76, height: 76, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  num: { position: 'absolute', left: 6, top: 6, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badge: { fontSize: 12, fontWeight: '700', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  section: { fontSize: 17, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  bold: { fontSize: 15, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
  tiny: { fontSize: 12, lineHeight: 16 },
});
