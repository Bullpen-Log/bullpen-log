import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PastCheckResult, PastExercise, PastWorkout } from '@/lib/workout/past-checks';
import { rpc, RpcError } from '~/lib/rpc';
import { cacheEpoch } from '~/lib/store';
import { RADIUS, TYPE, type Palette } from '~/lib/ui';
import { weekdayKo } from '~/home/plan-model';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { GlassPress } from '~/shell/glass-press';
import { Sheet } from '~/workout/sheets';
import { korDay } from './model';
import { pastRows, pruneSelection, saveLabel, titlesOf, toggleChoice } from './quick-entry';

const PAGE = 30;
type Loaded = { ok: true; past: PastWorkout } | { ok: false; to: string } | { ok: false; error: string };
type CheckReply = PastCheckResult | { error: string; code: 'auth' | 'locked'; to: string };
type Load = { state: 'loading' } | { state: 'failed'; message: string } | { state: 'blocked'; message: string; setup: boolean } | { state: 'ready'; past: PastWorkout };

const errorText = (e: unknown) =>
  e instanceof RpcError && e.code === 'offline' ? '신호가 약해 연결하지 못했어요. 다시 시도해 주세요.'
  : e instanceof RpcError && e.code === 'update' ? '앱을 업데이트해 주세요.'
  : '연결하지 못했어요. 다시 시도해 주세요.';

/**
 * 지난 운동 체크 시트(RECORDS-HOME-QUICK-ENTRY-STATS) — 어제 ~ 7일 전, 잊고 안 남긴 운동을 '했어요'로만 남긴다(시간 · 무게 · 횟수 · 세트 · 강도 · 메모를 묻지 않는다).
 * 이미 남은 운동은 체크된 채 읽기만, 그날 일정(얼려 둔 판 · 그날 일정)이 먼저, 없으면 '운동 찾기'로 보이는 운동 목록(암케어 · 드릴 뺌)에서 고른다.
 * 고를 수 있는 운동과 날짜 창은 서버가 다시 확인한다(app-training-parts.checkAppPastWorkout). 고른 것은 찾는 말을 바꿔도 · 저장이 실패해도 남고,
 * 닫거나 날짜가 바뀌면(부르는 쪽이 날짜 열쇠로 새로 그림) 사라진다. 저장되면 onSaved 로 그날 줄을 바로 고치고 시트를 닫는다.
 */
export function PastWorkoutSheet({ date, onClose, onSaved, onSetup, c }: {
  date: string;
  onClose: () => void;
  /** 서버가 받은 뒤 — 그날 이름(새로 남긴 것 + 이미 있던 것) */
  onSaved: (date: string, names: string[]) => void;
  /** 트레이닝 첫 설정 전이면 그 설정으로 */
  onSetup: () => void;
  c: Palette;
}) {
  const [attempt, setAttempt] = useState(0);
  /* 받은 결과는 그 요청의 열쇠(날짜 · 다시 시도 번호)와 함께 — 열쇠가 다르면 아직 받는 중 */
  const key = `${date}:${attempt}`;
  const [result, setResult] = useState<{ key: string; load: Load } | null>(null);
  const load: Load = result?.key === key ? result.load : { state: 'loading' };
  const setLoad = (next: Load) => setResult({ key, load: next });
  const [picks, setPicks] = useState<Set<string>>(() => new Set());
  /* 서버가 그새 고를 수 없다고 돌려준 번호 — 고른 것에서 뺀다 */
  const [rejected, setRejected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    const epoch = cacheEpoch();
    let current = true;
    const settle = (next: Load) => { if (current && epoch === cacheEpoch()) setResult({ key, load: next }); };
    rpc<Loaded>('app-training-parts.loadAppPastWorkout', date)
      .then((r) => {
        if (r.ok) settle({ state: 'ready', past: r.past });
        else if ('to' in r) settle({ state: 'blocked', message: r.to.includes('setup') ? '트레이닝 첫 설정을 먼저 마쳐 주세요.' : '로그인이 필요해요.', setup: r.to.includes('setup') });
        else settle({ state: 'blocked', message: r.error, setup: false });
      })
      .catch((e: unknown) => settle({ state: 'failed', message: errorText(e) }));
    return () => { current = false; };
  }, [date, key]);

  const past = load.state === 'ready' ? load.past : null;
  const recordedIds = useMemo(() => new Set(past?.recorded.map((e) => e.id) ?? []), [past]);
  /* 보이는 고른 것 — 다시 받은 목록에 없는 · 거절된 · 그새 기록된 번호는 세지도 보내지도 않는다 */
  const selected = useMemo(() => (past ? pruneSelection(past, picks, rejected) : picks), [past, picks, rejected]);
  const rows = useMemo(() => (past ? pastRows(past, selected, query, limit) : null), [past, selected, query, limit]);
  const count = selected.size;
  const blockedActive = !!past?.active;

  const toggle = (id: string) => {
    setPicks(toggleChoice(selected, id, recordedIds));
    setSaveError(null);
  };
  const save = async () => {
    if (!past || busy || count === 0) return;
    const ids = [...selected];
    const epoch = cacheEpoch();
    setBusy(true);
    setSaveError(null);
    try {
      const r = await rpc<CheckReply>('app-training-parts.checkAppPastWorkout', date, ids);
      if (epoch !== cacheEpoch()) return;
      if ('ok' in r) {
        onSaved(date, titlesOf(past, [...r.added, ...r.already]));
        if (alive.current) onClose();
        return;
      }
      if (!alive.current) return;
      if (r.code === 'active') {
        setLoad({ state: 'ready', past: { ...past, active: true } });
      } else if (r.code === 'locked' || r.code === 'auth') {
        setLoad({ state: 'blocked', message: r.error, setup: r.code === 'locked' });
      } else if (r.code === 'invalid') {
        /* 고를 수 있는 운동이 그새 바뀌었을 수 있다 — 거절된 것만 빼고 나머지는 두고 목록을 새로 받는다 */
        setSaveError(r.error);
        if (r.rejected?.length) setRejected((cur) => [...cur, ...r.rejected!]);
        setAttempt((n) => n + 1);
      } else setSaveError(r.error);
    } catch (e) {
      if (alive.current && epoch === cacheEpoch()) setSaveError(errorText(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const footer = past && !blockedActive ? (
    <View style={styles.footer}>
      {saveError ? <Text accessibilityLiveRegion="assertive" style={[TYPE.sub, { color: c.danger }]}>{saveError}</Text> : null}
      <ActionButton glass label={saveError ? (count ? `다시 저장 (${count})` : '다시 저장') : saveLabel(count)} disabled={count === 0} busy={busy} onPress={() => void save()} />
    </View>
  ) : undefined;

  return (
    <Sheet fit glassClose open onClose={() => { if (!busy) onClose(); }} title="지난 운동" description={`${korDay(date)} ${weekdayKo(date)}`} footer={footer} c={c}>
      {load.state === 'loading' ? (
        <ActivityIndicator accessibilityLabel="운동을 불러오는 중" color={c.muted} style={styles.state} />
      ) : load.state === 'failed' ? (
        <View style={styles.state}>
          <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{load.message}</Text>
          <ActionButton glass compact tone="secondary" label="다시 불러오기" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : load.state === 'blocked' ? (
        <View style={styles.state}>
          <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>{load.message}</Text>
          {load.setup ? <ActionButton glass compact label="설정하기" onPress={onSetup} /> : null}
        </View>
      ) : blockedActive ? (
        <View style={styles.state}>
          <Text style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>진행 중인 운동이 있어요. 트레이닝에서 이어서 기록해 주세요.</Text>
        </View>
      ) : rows ? (
        <View style={styles.body}>
          {rows.recorded.length ? (
            <Group label="기록됨" c={c}>
              {rows.recorded.map((e) => <CheckRow key={e.id} exercise={e} checked locked c={c} />)}
            </Group>
          ) : null}
          {rows.plan.length ? (
            <Group label="그날 일정" c={c}>
              {rows.plan.map((e) => <CheckRow key={e.id} exercise={e} checked={selected.has(e.id)} onPress={() => toggle(e.id)} disabled={busy} c={c} />)}
            </Group>
          ) : null}
          {rows.picked.length ? (
            <Group label="고른 운동" c={c}>
              {rows.picked.map((e) => <CheckRow key={e.id} exercise={e} checked onPress={() => toggle(e.id)} disabled={busy} c={c} />)}
            </Group>
          ) : null}
          <TextInput
            value={query}
            onChangeText={(v) => { setQuery(v); setLimit(PAGE); }}
            placeholder="운동 찾기"
            placeholderTextColor={c.muted}
            accessibilityLabel="운동 찾기"
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={[styles.search, { borderColor: c.line, color: c.ink, backgroundColor: c.card }]}
          />
          {rows.noMatch ? (
            <Text accessibilityLiveRegion="polite" style={[TYPE.sub, styles.note, { color: c.muted }]}>{`‘${query.trim()}’ 운동이 없어요`}</Text>
          ) : null}
          {rows.results.length ? (
            <View style={styles.list}>
              {rows.results.map((e) => <CheckRow key={e.id} exercise={e} checked={selected.has(e.id)} onPress={() => toggle(e.id)} disabled={busy} c={c} />)}
            </View>
          ) : null}
          {rows.more ? (
            <GlassPress c={c} accessibilityRole="button" onPress={() => setLimit((n) => n + PAGE)} style={styles.more}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>더 보기</Text>
            </GlassPress>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function Group({ label, children, c }: { label: string; children: ReactNode; c: Palette }) {
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>{label}</Text>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

/** 체크 줄 — 체크 표시 + 이름 + (읽기만이면) '기록됨'. 상태는 글자 · 읽어 주기로도 알린다 */
function CheckRow({ exercise, checked, locked = false, disabled = false, onPress, c }: {
  exercise: PastExercise; checked: boolean; locked?: boolean; disabled?: boolean; onPress?: () => void; c: Palette;
}) {
  return (
    <GlassPress c={c}
      accessibilityRole="checkbox"
      accessibilityLabel={locked ? `${exercise.title}, 기록됨` : exercise.title}
      accessibilityState={{ checked, disabled: locked || disabled }}
      disabled={locked || disabled}
      onPress={onPress}
      soft radius={RADIUS.inset} tint={checked && !locked ? c.skyTint : undefined} style={styles.row}
    >
      <Icon name={checked ? 'circle-check' : 'circle'} size={23} color={locked ? c.muted : c.link} />
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, styles.rowText, { color: locked ? c.muted : c.ink }]}>{exercise.title}</Text>
      {locked ? <Text style={[TYPE.sub, { color: c.muted }]}>기록됨</Text> : null}
    </GlassPress>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14 },
  group: { gap: 6 },
  list: { gap: 6 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS.inset },
  rowText: { flex: 1 },
  search: { minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADIUS.control, paddingHorizontal: 12, fontSize: 17 },
  note: { paddingHorizontal: 4 },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  state: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16 },
  footer: { gap: 8 },
});
