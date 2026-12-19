import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { loadAppTrainingRecord } from '@/app/actions/app-training-parts';
import { ARMCARE_AREAS } from '@/lib/armcare/anatomy';
import { formatAmount } from '@/lib/exercise-meta';
import type { WorkoutRecord } from '@/lib/workout/record-model';
import { Bar, BarButton } from '~/community/parts';
import { READABLE_WIDE } from '~/lib/layout';
import { usePrefs } from '~/lib/prefs';
import { rpc } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { RADIUS, SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { thumbSource, useMonth, usePathThumbs } from '~/pitch/store';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useFocusRefresh } from '~/shell/tab-pager';
import { SEGMENT_COLOR, Well } from './dash/parts';
import { KIND_ICON, Pips } from './day';
import { openExerciseDetail } from './exercise-sheet';
import { detailStats, detailTitle, exerciseCols, rowView, setLine, type FeedRecord, type Stat } from './feed-model';
import { pitchLogIdOf } from './intent';
import { recordsItemsOf } from './model';
import { loadOlderMonth, reloadRecords, useRecords } from './store';

/**
 * 기록 상세(2026-12-19 김민 확정 시안 14) — 기록 탭 달력의 타일을 누르면 옆에서 들어온다. 읽기만 하고, 고치기는 머리의 '수정'이 기존 화면을 연다.
 * 실제 운동 앱의 요약 방식: 제목 → 수수한 수치 세 칸(이름표 위 · 값 아래) → 세부 카드. 세트는 줄 표(운동) · 두 열 목록(암케어 · 레슨).
 * 숫자와 단위는 본문과 같은 글꼴 · 같은 크기로 붙인다. 글자 크기는 20 · 18 · 17 · 15 · 13 다섯 단계.
 */
type LoadResult = Awaited<ReturnType<typeof loadAppTrainingRecord>>;
type WorkoutKind = WorkoutRecord['kind'];

export function RecordDetailScreen({ id, date, today }: { id: string; date: string; today: string }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { speed } = usePrefs();
  const release = useRelease();
  const s = useRecords(today);
  const [revision, setRevision] = useState(0);
  /* 최근 창보다 옛 날이면 그 달만 더 받는다 */
  useEffect(() => { void loadOlderMonth(date.slice(0, 7)); }, [date, s.from]);
  /* 수정 화면에서 돌아오면 새로 받는다 */
  useFocusRefresh(() => {
    void reloadRecords(today);
    setRevision((n) => n + 1);
  });
  const items = recordsItemsOf({ older: s.older, items: s.items, pending: s.pending }, canOpen('/velocity', release));
  const found = items.find((r) => r.id === id);
  const record: FeedRecord | null = found && found.kind !== 'checkin' ? found : null;

  const editHref = (() => {
    if (!record) return null;
    if (record.kind === 'pitch') {
      const logId = pitchLogIdOf(record.id);
      return logId && !record.rested && !record.measurement && canOpen('/pitch/edit', release) ? `/pitch/${record.date}?fromRecords=1&id=${encodeURIComponent(logId)}` : null;
    }
    const href = `/training/day/${record.date}?kind=${record.kind}`;
    return canOpen(href, release) ? href : null;
  })();

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Bar c={c} back="뒤로" title={detailTitle(date)}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
        right={editHref ? <BarButton label="수정" onPress={() => pushOpen(editHref as Href)} c={c} /> : null} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: inset.bottom + 32 }, READABLE_WIDE]}>
        {record ? (
          <Body record={record} speed={record.kind === 'pitch' && canOpen(`/pitch/${record.date}`, release) ? speed : null} revision={revision} c={c} />
        ) : (
          <Card c={c} style={styles.state}>
            {s.items == null && !s.error ? <ActivityIndicator accessibilityLabel="기록을 불러오는 중이에요" color={c.muted} /> : (
              <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>{s.items == null ? s.error : '기록을 찾을 수 없어요'}</Text>
            )}
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

function Body({ record: r, speed, revision, c }: { record: FeedRecord; speed: 'kmh' | 'mph' | null; revision: number; c: Palette }) {
  const release = useRelease();
  const workoutKind: WorkoutKind | null = r.kind === 'pitch' ? null : r.kind;
  const workoutOpen = workoutKind != null && canOpen(`/training/day/${r.date}?kind=${workoutKind}`, release);
  const w = useWorkout(r.date, workoutOpen ? workoutKind : null, revision);
  const performed = w.record?.exercises.filter((e) => e.done || e.sets?.length) ?? [];
  const setTotal = w.record ? performed.reduce((n, e) => n + (e.sets?.length ?? 0), 0) : null;
  const view = rowView(r, speed);
  const icon = KIND_ICON[view.icon];
  const stats = detailStats(r, speed, setTotal);
  const note = r.kind === 'pitch' ? r.memo : r.kind === 'training' ? r.note ?? null : null;
  return (
    <>
      <Card c={c} style={styles.top}>
        <View style={styles.titleRow}>
          <Well name={icon.name} tone={icon.tone} size={36} c={c} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} numberOfLines={2} style={[styles.title, { color: c.ink }]}>{view.title}</Text>
        </View>
        {stats.length ? <StatRow stats={stats} c={c} /> : null}
      </Card>
      {r.kind === 'pitch' ? <PitchBlocks record={r} c={c} /> : null}
      {r.kind === 'armcare' && r.areas?.length ? (
        <Block title="부위" count={`${r.areas.length}/${ARMCARE_AREAS.length}`} c={c}>
          <View style={styles.areas}>
            {[0, 1].map((col) => (
              <View key={col} style={styles.grow}>
                {ARMCARE_AREAS.slice(col * 4, col * 4 + 4).map((a) => {
                  const on = r.areas!.includes(a.key);
                  return (
                    <View key={a.key} accessible accessibilityLabel={`${a.label}${on ? '' : ', 안 함'}`} style={styles.area}>
                      <View style={[styles.areaDot, { backgroundColor: on ? SEGMENT_COLOR.armcare : withAlpha(c.ink, 0.12) }]} />
                      <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, { color: on ? c.ink : withAlpha(c.muted, 0.6) }]}>{a.label}</Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </Block>
      ) : null}
      {workoutOpen && workoutKind ? (
        <Block title={workoutKind === 'training' ? '운동' : '동작'} count={performed.length ? String(performed.length) : null} c={c}>
          {!w.record && !w.error ? <ActivityIndicator accessibilityLabel="상세 불러오는 중" color={c.muted} style={styles.loading} /> : null}
          {workoutKind === 'training' ? performed.map((e, i) => <ExerciseSets key={e.id} exercise={e} first={i === 0} date={r.date} c={c} />) : null}
          {workoutKind !== 'training' && performed.length ? <MoveList list={performed} date={r.date} care={workoutKind === 'armcare'} c={c} /> : null}
          {w.record && !performed.length ? <Text style={[TYPE.body, { color: c.muted }]}>세트 기록 없음</Text> : null}
          {w.error ? (
            <Press accessibilityRole="button" onPress={w.retry} style={styles.retry}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>{w.error} 다시 시도</Text>
            </Press>
          ) : null}
        </Block>
      ) : null}
      {note ? (
        <Block title="메모" c={c}>
          <Text style={[TYPE.body, styles.memo, { color: c.ink }]}>{note}</Text>
        </Block>
      ) : null}
    </>
  );
}

/** 수치 세 칸 — 이름표 위 · 값 아래. 칸 폭은 늘 셋으로 나눈다(값이 둘이어도 자리가 안 흔들리게) */
function StatRow({ stats, c }: { stats: Stat[]; c: Palette }) {
  return (
    <View style={[styles.stats, { borderTopColor: c.line }]}>
      {[0, 1, 2].map((i) => {
        const st = stats[i];
        return (
          <View key={i} accessible={!!st} accessibilityLabel={st ? `${st.label} ${st.value}` : undefined}
            style={[styles.stat, i > 0 && st ? { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line, paddingLeft: 16 } : null]}>
            {st ? (
              <>
                <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, { color: c.muted }]}>{st.label}</Text>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.statValue, { color: c.ink }]}>{st.value}</Text>
              </>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function PitchBlocks({ record: r, c }: { record: Extract<FeedRecord, { kind: 'pitch' }>; c: Palette }) {
  const good = r.cuesGood ?? [];
  const bad = r.cuesBad ?? [];
  return (
    <>
      {good.length || bad.length || r.satisfaction != null ? (
        <Block title="감각" c={c} flush={!good.length && !bad.length}
          right={r.satisfaction != null ? (
            <View accessible accessibilityLabel={`만족도 5점 중 ${r.satisfaction}점`} style={styles.satisfaction}>
              <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, { color: c.muted }]}>만족도</Text>
              <Pips n={r.satisfaction} of={5} color={SEGMENT_COLOR.pitch} c={c} />
            </View>
          ) : null}>
          <View style={styles.cueList}>
            {good.length ? <Cues label="좋았던" list={good} good c={c} /> : null}
            {bad.length ? <Cues label="아쉬운" list={bad} c={c} /> : null}
          </View>
        </Block>
      ) : null}
      {r.videos > 0 ? <PitchVideos record={r} c={c} /> : null}
    </>
  );
}

function Cues({ label, list, good = false, c }: { label: string; list: string[]; good?: boolean; c: Palette }) {
  return (
    <View style={styles.cues}>
      <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, styles.cueLabel, { color: c.muted }]}>{label}</Text>
      <View style={styles.chips}>
        {list.map((cue) => (
          <View key={cue} style={[styles.chip, { backgroundColor: good ? withAlpha(SEGMENT_COLOR.pitch, 0.16) : c.chip }]}>
            <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, styles.chipText, { color: c.ink }]}>{cue}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 그 기록의 영상 — 표지 두 칸씩. 누르면 그날 투구 화면(재생은 거기서) */
function PitchVideos({ record: r, c }: { record: Extract<FeedRecord, { kind: 'pitch' }>; c: Palette }) {
  const release = useRelease();
  const logId = pitchLogIdOf(r.id);
  const { logs } = useMonth(r.date.slice(0, 7));
  const paths = logs?.find((l) => l.id === logId)?.videoPaths ?? [];
  const thumbs = usePathThumbs(paths);
  const href = `/pitch/${r.date}`;
  const open = canOpen(href, release) ? () => pushOpen(href as Href) : undefined;
  const cells: (string | null)[] = paths.length ? paths : Array.from({ length: r.videos }, () => null);
  return (
    <Block title="영상" count={String(r.videos)} c={c}>
      <View style={styles.videos}>
        {cells.map((path, i) => (
          <Press key={path ?? i} accessibilityRole="button" accessibilityLabel={`영상 ${i + 1}, 그날 투구에서 보기`} disabled={!open} onPress={open}
            style={[styles.video, { backgroundColor: c.chip, boxShadow: `inset 0 0 0 0.5px ${withAlpha(c.ink, 0.1)}` }]}>
            {path && thumbs[path] ? <Image source={thumbSource(thumbs[path])} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
            <View style={styles.play}><Icon name="play" size={15} color="#fff" /></View>
          </Press>
        ))}
      </View>
    </Block>
  );
}

/** 운동 하나 — 이름 · 세트 수, 그 밑에 세트 줄(번갈아 옅은 바탕) */
function ExerciseSets({ exercise: e, first, date, c }: { exercise: WorkoutRecord['exercises'][number]; first: boolean; date: string; c: Palette }) {
  const unit = useWeightUnit();
  const sets = e.sets ?? [];
  const head = (
    <View style={styles.exHead}>
      <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[TYPE.card, styles.grow, { color: c.ink }]}>{e.title}</Text>
      <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.tabular, { color: c.muted }]}>{sets.length ? `${sets.length}세트` : formatAmount(e, unit) ?? ''}</Text>
    </View>
  );
  return (
    <View style={[styles.exercise, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, marginTop: 18, paddingTop: 18 }]}>
      {e.method === 'exercise' ? (
        <Press accessibilityRole="button" accessibilityLabel={`${e.title}, 기록 보기`} onPress={() => openExerciseDetail({ id: e.id, title: e.title, date })}>{head}</Press>
      ) : head}
      {sets.length ? (
        <View style={styles.setTable}>
          {sets.map((set, i) => (
            <View key={set.setNo} accessible accessibilityLabel={`${i + 1}세트 ${setLine(set, unit)}`} style={[styles.setRow, i % 2 === 0 && { backgroundColor: withAlpha(c.ink, 0.045) }]}>
              <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, styles.setNo, { color: c.muted }]}>{i + 1}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, styles.setText, { color: c.ink }]}>{setLine(set, unit)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** 암케어 · 레슨 동작 — 왼쪽 이름, 오른쪽 '2 × 15회' */
function MoveList({ list, date, care, c }: { list: WorkoutRecord['exercises']; date: string; care: boolean; c: Palette }) {
  const unit = useWeightUnit();
  return (
    <View>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.moveHead}>
        <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, styles.grow, { color: c.muted }]}>동작</Text>
        <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, { color: c.muted }]}>세트 × 횟수</Text>
      </View>
      {list.map((e) => {
        const col = exerciseCols(e, unit);
        const amount = col.sets && col.amount ? `${col.sets} × ${col.amount}` : col.amount || (col.sets ? `${col.sets}세트` : '');
        const body = (
          <>
            <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[TYPE.body, styles.grow, styles.moveName, { color: c.ink }]}>{e.title}</Text>
            <Text maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.tabular, { color: c.muted }]}>{amount}</Text>
          </>
        );
        const row = [styles.move, { borderTopColor: c.line }];
        return e.method === 'exercise' ? (
          <Press key={e.id} accessibilityRole="button" accessibilityLabel={`${e.title}, ${amount}, 기록 보기`} onPress={() => openExerciseDetail({ id: e.id, title: e.title, date, care })} style={row}>{body}</Press>
        ) : (
          <View key={e.id} accessible accessibilityLabel={`${e.title}, ${amount}`} style={row}>{body}</View>
        );
      })}
    </View>
  );
}

function Card({ c, style, children }: { c: Palette; style?: object; children: ReactNode }) {
  return <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }, style]}>{children}</View>;
}

function Block({ title, count, right, flush = false, c, children }: { title: string; count?: string | null; right?: ReactNode; flush?: boolean; c: Palette; children?: ReactNode }) {
  return (
    <Card c={c} style={styles.block}>
      <View style={[styles.blockHead, flush && styles.flush]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[TYPE.body, styles.strong, { color: c.muted }]}>
          {title}{count ? <Text style={[styles.tabular, { color: c.ink }]}>{`  ${count}`}</Text> : null}
        </Text>
        {right ? <View style={styles.blockRight}>{right}</View> : null}
      </View>
      {children}
    </Card>
  );
}

/** 그날 운동 · 암케어 · 레슨의 세트 — 기록 탭 펼침(workout-preview)과 같은 읽기 */
function useWorkout(date: string, kind: WorkoutKind | null, revision: number) {
  const [record, setRecord] = useState<WorkoutRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!kind) return;
    let current = true;
    const epoch = cacheEpoch();
    const alive = () => current && cacheEpoch() === epoch;
    void rpc<LoadResult>('app-training-parts.loadAppTrainingRecord', date, kind)
      .then((result) => {
        if (!alive()) return;
        if (!result.ok || !result.record) return setError(result.ok ? '상세 기록을 찾을 수 없어요.' : '상세를 열 수 없어요.');
        setRecord(result.record);
        setError(result.record.setsKnown ? null : '세트를 불러오지 못했어요.');
      })
      .catch(() => { if (alive()) setError('상세를 불러오지 못했어요.'); });
    return () => { current = false; };
  }, [date, kind, attempt, revision]);
  return { record, error, retry: () => { setError(null); setAttempt((n) => n + 1); } };
}

const hair = StyleSheet.hairlineWidth;
const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { paddingHorizontal: SPACE.side, paddingTop: 8, gap: 12 },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  state: { minHeight: 96, alignItems: 'center', justifyContent: 'center', padding: SPACE.pad },
  top: { padding: SPACE.pad },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  stats: { flexDirection: 'row', marginTop: 16, paddingTop: 16, borderTopWidth: hair },
  stat: { flex: 1, minWidth: 0, gap: 4 },
  statValue: { fontSize: 18, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  block: { padding: SPACE.pad },
  blockHead: { minHeight: 22, flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  flush: { marginBottom: 0 },
  blockRight: { marginLeft: 'auto' },
  satisfaction: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cueList: { gap: 10 },
  cues: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cueLabel: { width: 56, lineHeight: 32 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 32, borderRadius: 16, paddingHorizontal: 12, justifyContent: 'center' },
  chipText: { fontWeight: '500' },
  videos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  video: { width: '48%', flexGrow: 1, aspectRatio: 1.6, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingLeft: 2, backgroundColor: 'rgba(0,0,0,0.45)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.25)' },
  memo: { lineHeight: 22 },
  areas: { flexDirection: 'row', gap: 20 },
  area: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10 },
  areaDot: { width: 9, height: 9, borderRadius: 5 },
  loading: { minHeight: 44 },
  retry: { minHeight: 44, justifyContent: 'center' },
  exercise: {},
  exHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  setTable: { marginTop: 10 },
  setRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingHorizontal: 10 },
  setNo: { width: 34, fontWeight: '600', fontVariant: ['tabular-nums'] },
  setText: { fontWeight: '500', fontVariant: ['tabular-nums'] },
  moveHead: { flexDirection: 'row', alignItems: 'center', minHeight: 26 },
  move: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: hair },
  moveName: { fontWeight: '500' },
});
