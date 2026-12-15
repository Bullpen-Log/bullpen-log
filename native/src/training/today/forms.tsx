import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { BODY_PARTS, EXERCISE_EQUIPMENT, INTENSITY_LEVELS, bodyGroups, equipmentDisplayName } from '@/lib/exercise-meta';
import { equipmentConditions, equipmentSearchTags, equipmentSummary } from '@/lib/equipment-requirements';
import { matchesSearch, withJosa } from '@/lib/korean';
import type { TodayPickItem } from '@/lib/report/training-today-data';
import { act, leave } from '~/mechanics/parts';
import type { Palette } from '~/lib/ui';
import { Sheet, confirmMissingEquipment } from '~/workout/sheets';
import { Chip, LinkRow, s, type TodayActions } from './parts';
import { Press } from '~/shell/press';

/**
 * 트레이닝 '운동' 화면의 운동 추가 창 — 웹 app/(app)/training/add-exercise.tsx 를 옮겼다. 더하기는 plan-edit.addToTodayPlan(운동 중이면 그 판에
 * workout.changeSessionExercise). 일정 만들기 · 다시 만들기는 트레이닝 탭과 같은 '오늘 뭐 할까요?'(~/training/today-start — 2026-12-08 점검 10 · 11:
 * 예전 폼은 탭과 모양 · 말 · 차례가 달랐고 부하가 높으면 '부하 지수 1.42 … 컨디셔닝 어때요?'를 띄웠다).
 */

/* ----------------------------- 운동 추가 창 ----------------------------- */

const FILTERS = [
  { key: 'bodyParts', label: '목표 부위', options: BODY_PARTS },
  { key: 'intensity', label: '강도', options: INTENSITY_LEVELS.map((l) => l.name) },
  { key: 'equipment', label: '장비', options: EXERCISE_EQUIPMENT },
] as const;
type FilterKey = (typeof FILTERS)[number]['key'];
type Filter = Partial<Record<FilterKey, string[]>>;

/** 한 번에 그리는 개수 — 400개를 통째로 그리면 창이 버벅인다(웹과 같다) */
const PAGE = 40;

/** 같은 줄 안에서는 하나만 맞아도, 줄끼리는 모두 맞아야(웹 meta-filter matchesFilter) */
const matches = (f: Filter, ex: TodayPickItem) =>
  (Object.entries(f) as [FilterKey, string[]][]).every(([key, chosen]) => {
    if (chosen.length === 0) return true;
    const owned = key === 'intensity' ? [ex.intensity] : key === 'equipment' ? equipmentSearchTags(ex) : ex[key];
    return chosen.some((x) => owned.includes(x));
  });

/**
 * 오늘 목록에 운동을 더하는 창(웹 AddExercise) — 이름 찾기 · 즐겨찾기만 · 부위 · 강도 · 장비 조건, 별 단 것이 위로. 권하지 않는 운동 · 없는 장비는
 * 막지 않고 알린다. 더할 때마다 화면을 다시 읽어 아래 목록에 바로 보인다(창은 열린 채).
 */
export function AddSheet({ inPlanIds, session, onClose, c, a }: {
  /** 지금 목록에 있는 운동(화면이 다시 받을 때마다 새로) — 창을 열 때 받은 목록의 '이미 있음'은 그 뒤 바뀐 것을 모른다 */
  inPlanIds: readonly string[];
  /** 운동 중이면 그 판 — 운동 화면의 '운동 추가'와 같은 함수(workout.changeSessionExercise · 더하기)로 판 끝에 붙인다. 없으면 일정에 */
  session?: { id: string; lastId: string | null } | null;
  onClose: () => void;
  c: Palette;
  a: TodayActions;
}) {
  const [items, setItems] = useState<TodayPickItem[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  /* 더하기 실패 — 누른 줄 밑에(예전엔 목록 맨 위라 밑의 줄을 누르면 화면 밖이었다) */
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [onlyFav, setOnlyFav] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [added, setAdded] = useState<string[]>([]);
  /* 빨리 두 번 눌러도 한 번만 보낸다 — 둘째가 '이미 있어요'로 실패하면 첫째의 '넣음'까지 되돌렸다 */
  const sending = useRef(new Set<string>());

  useEffect(() => {
    let alive = true;
    void act<{ ok: true; items: TodayPickItem[] } | { ok: false; to: string }>('app-training.loadAppTrainingPicker').then((r) => {
      if (!alive) return;
      if ('error' in r) return setLoadError(r.error);
      if (!r.ok) return leave(r.to);
      setItems(r.items);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const favCount = useMemo(() => (items ?? []).filter((x) => x.favorite).length, [items]);
  const chosen = Object.values(filter).reduce((n, v) => n + (v?.length ?? 0), 0);
  const matched = useMemo(() => {
    const text = query.trim();
    return (items ?? [])
      .filter((ex) => (!onlyFav || ex.favorite) && matches(filter, ex) && (matchesSearch(ex.title, text) || matchesSearch(ex.category, text)))
      .sort((x, y) => Number(x.missing.length > 0) - Number(y.missing.length > 0)
        || Number(y.favorite) - Number(x.favorite));
  }, [items, filter, query, onlyFav]);

  const toggle = (key: FilterKey, v: string) => {
    void Haptics.selectionAsync();
    setFilter((f) => {
      const cur = f[key] ?? [];
      return { ...f, [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] };
    });
    setLimit(PAGE);
  };

  const add = async (id: string) => {
    if (sending.current.has(id)) return;
    sending.current.add(id);
    setError(null);
    setAdded((l) => [...l, id]);
    const r =
      session?.lastId
        ? await act<{ mode: string }>('workout.changeSessionExercise', { sessionId: session.id, fromId: session.lastId, toId: id, mode: 'add' })
        : await act<{ ok: true }>('plan-edit.addToTodayPlan', id);
    sending.current.delete(id);
    if ('error' in r) {
      setAdded((l) => l.filter((x) => x !== id));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return setError({ id, text: r.error });
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await a.reload();
  };

  return (
    <Sheet open onClose={onClose} title="운동 추가" c={c}>
      <TextInput
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setLimit(PAGE);
        }}
        placeholder="운동 이름으로 찾기"
        placeholderTextColor={c.muted}
        accessibilityLabel="운동 이름으로 찾기"
        clearButtonMode="while-editing"
        style={[st.search, { backgroundColor: c.card, color: c.ink, borderColor: c.line }]}
      />
      <View style={s.chips}>
        {favCount > 0 ? (
          <Chip
            c={c}
            label={`★ 즐겨찾기 ${favCount}`}
            on={onlyFav}
            onPress={() => {
              setOnlyFav((v) => !v);
              setLimit(PAGE);
            }}
          />
        ) : null}
        <Chip c={c} label={chosen > 0 ? `조건 ${chosen}` : '조건 고르기'} on={filterOpen} onPress={() => setFilterOpen((v) => !v)} />
      </View>
      {filterOpen ? (
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          {FILTERS.map((g) => (
            <View key={g.key} style={{ gap: 6 }}>
              <Text style={[s.smallBold, { color: c.muted }]}>{g.label}</Text>
              <View style={s.chips}>
                {g.options.map((o) => (
                  <Chip key={o} c={c} label={g.key === 'equipment' ? equipmentDisplayName(o) : o} on={(filter[g.key] ?? []).includes(o)} onPress={() => toggle(g.key, o)} />
                ))}
              </View>
            </View>
          ))}
          {chosen > 0 ? <LinkRow c={c} label="조건 지우기" onPress={() => setFilter({})} /> : null}
        </View>
      ) : null}
      {items ? (
        <Text style={[s.tiny, { color: c.muted }]}>
          {items.length}개 중 {matched.length}개
        </Text>
      ) : null}

      {loadError ? (
        <>
          <Text style={[s.small, st.empty, { color: c.muted, backgroundColor: c.chip }]}>{loadError}</Text>
          <LinkRow c={c} label="다시 불러오기" onPress={() => { setLoadError(null); setAttempt((n) => n + 1); }} />
        </>
      ) : !items ? (
        <Text style={[s.small, { color: c.muted, textAlign: 'center', paddingVertical: 32 }]}>불러오는 중…</Text>
      ) : matched.length === 0 ? (
        <Text style={[s.small, st.empty, { color: c.muted, backgroundColor: c.chip }]}>조건에 맞는 운동이 없어요. 조건을 줄여 보세요.</Text>
      ) : (
        <>
          {matched.slice(0, limit).map((ex) => {
            const already = inPlanIds.includes(ex.id) || added.includes(ex.id);
            const warn = [
              ex.unsafe ? '오늘 몸 상태에는 권하지 않는 운동이에요' : null,
              ex.missing.length > 0 ? `${withJosa(ex.missing.join(' · '), '이/가')} 필요해요` : null,
            ].filter(Boolean);
            const meta = [...bodyGroups(ex.bodyParts), ex.intensity, ex.difficulty, equipmentSummary(ex), ...equipmentConditions(ex)].filter(Boolean).join(' · ');
            return (
              <View key={ex.id} style={{ gap: 6 }}>
              <View style={[st.pick, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={[s.bodyBold, { color: c.ink }]}>
                    {ex.favorite ? <Text style={{ color: '#ff9500' }}>★ </Text> : null}
                    {ex.title}
                  </Text>
                  <Text style={[s.tiny, { color: c.muted }]}>{ex.category}</Text>
                  {ex.prescription ? <Text style={[s.smallBold, { color: c.muted }]}>{ex.prescription}</Text> : null}
                  {meta ? <Text style={[s.tiny, { color: c.muted }]}>{meta}</Text> : null}
                  {warn.length > 0 ? (
                    <View style={[s.row, { gap: 4, alignItems: 'flex-start' }]}>
                      <SymbolView name="exclamationmark.triangle" size={11} tintColor={c.warn} />
                      <Text style={[s.tiny, { flex: 1, color: c.warn }]}>{warn.join(' · ')}</Text>
                    </View>
                  ) : null}
                </View>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={already ? `${ex.title} 넣음` : `${ex.title} 넣기`}
                  disabled={already}
                  onPress={() => confirmMissingEquipment(ex, '더하기', () => void add(ex.id))}
                  style={[st.pickBtn, { backgroundColor: already ? c.chip : c.action }]}
                >
                  <Text style={[s.smallBold, { color: already ? c.muted : c.onAction }]}>{already ? '넣음' : '넣기'}</Text>
                </Press>
              </View>
              {error?.id === ex.id ? (
                <Text accessibilityLiveRegion="polite" style={[s.small, s.box, { color: c.danger, backgroundColor: `${c.danger}14` }]}>
                  {error.text}
                </Text>
              ) : null}
              </View>
            );
          })}
          {matched.length > limit ? (
            <Press onPress={() => setLimit((n) => n + PAGE)} accessibilityRole="button" style={[s.pill, { alignSelf: 'center' }]}>
              <Text style={[s.bodyBold, { color: c.link }]}>{matched.length - limit}개 더 보기</Text>
            </Press>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  search: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 17 },
  pick: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  pickBtn: { minHeight: 44, minWidth: 56, borderRadius: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  empty: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 24, textAlign: 'center', overflow: 'hidden' },
});
