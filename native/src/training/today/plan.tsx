import { ActionButton } from '~/shell/action-button';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import { router, type Href } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Thumb } from '~/lib/thumb';
import { NO_WORKOUT_KIND, WORKOUT_KINDS } from '@/lib/checkin';
import { findFocus, focusesFor, goalForUnchosen } from '@/lib/report/personalize';
import { formatAmount } from '@/lib/exercise-meta';
import { withJosa } from '@/lib/korean';
import { formatSummary, volumeIn } from '@/lib/workout/summarize';
import type { OutingLineText } from '@/lib/outing-line';
import type { WeightUnit } from '@/lib/units';
import { STATE_NOTICE_TEXT, moreText, type StateNotice } from '@/lib/report/state-notice';
import type { TodayGroup, TodayMake, TodayPlan, TodayRow, TrainingToday } from '@/lib/report/training-today-data';
import { act, offlineAs } from '~/mechanics/parts';
import { setFavorite, useFavs } from '~/training/favorites';
import { withAlpha, type Palette } from '~/lib/ui';
import { EffortGuide, Sheet, SwapSheet } from '~/workout/sheets';
import { trainingEffortLevel } from '@/lib/training-effort';
import { SwipeRow } from '~/shell/swipe-row';
import { AddSheet, PlanForm } from './forms';
import { Card, Chip, LinkRow, s, useWeightUnit, type TodayActions } from './parts';
import { Press } from '~/shell/press';
import { Icon } from '~/shell/icon';
import { HomeCardLight } from '~/shell/home-card-light';
import { RADIUS } from '~/lib/ui';
import { KindIcon, SKY, type KindKey } from '~/training/today-start';

/**
 * 트레이닝 '운동' 화면의 일정 쪽 조각 — 웹 app/(app)/training/ 의 state-notice-band · done-card · exercise-list · training-note ·
 * training-prefs-card · components/outing-line.tsx 를 옮겼다. 만들기 폼 · 운동 추가 창은 ./forms. 서버 동작은 웹과 같은 것을 부른다.
 */

const tick = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

/* ----------------------------- 상태 바뀜 띠 ----------------------------- */

/** 일정을 만든 뒤 판단 입력이 바뀌었을 때(웹 StateNoticeBand) — 다시 만들기는 만들 때 고른 조건 그대로 */
export function NoticeBand({ notice, fields, c, a }: { notice: StateNotice; fields: [string, string][]; c: Palette; a: TodayActions }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card c={c} tone="warn">
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <Icon name="refresh-cw" size={15} color={c.warn} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.bodyBold, { color: c.warn }]}>{STATE_NOTICE_TEXT.title}</Text>
          {[...notice.lines, ...(notice.more > 0 ? [moreText(notice.more)] : [])].map((line, i) => (
            <Text key={i} style={[s.body, { color: c.warn }]}>
              · {line}
            </Text>
          ))}
          {notice.note ? <Text style={[s.body, { color: c.warn }]}>{notice.note}</Text> : null}
        </View>
      </View>
      {notice.canRemake ? (
        <ActionButton
          busy={busy}
          label={busy ? STATE_NOTICE_TEXT.remaking : STATE_NOTICE_TEXT.remake}
          onPress={() => {
            setBusy(true);
            setError(null);
            void a.generate(fields).then((err) => {
              setBusy(false);
              setError(err);
            });
          }}
        />
      ) : notice.blockedBy === 'checkin' ? (
        <LinkRow c={c} label={STATE_NOTICE_TEXT.checkinButton} onPress={a.checkin} />
      ) : null}
      {error ? <Text style={[s.small, { color: c.danger }]}>{error}</Text> : null}
    </Card>
  );
}

/* ----------------------------- 완료 카드 ----------------------------- */

/** 운동을 마친 날 [운동 시작] 자리(웹 DoneCard) — 종료 요약과 같은 세 숫자 · 같은 줄 */
export function DoneView({ done, intensity, canResume, c, a }: {
  done: NonNullable<TrainingToday['done']>;
  intensity: number | null;
  canResume: boolean;
  c: Palette;
  a: TodayActions;
}) {
  const unit = useWeightUnit();
  return (
    <Card c={c} tone="done">
      <View style={s.between}>
        <View style={s.row}>
          <Icon name="circle-check" size={18} color={c.link} />
          <Text style={[s.cardTitle, { color: c.link }]}>오늘 운동 완료</Text>
        </View>
        {intensity != null ? <Text style={[s.smallBold, { color: c.link }]}>강도 {intensity}/10</Text> : null}
      </View>
      <View style={[s.row, { gap: 8 }]}>
        {[
          { label: '운동 시간', value: `${done.minutes}`, unit: '분' },
          { label: '총 세트', value: `${done.sets}`, unit: '세트' },
          {
            label: '총 볼륨',
            value: done.volumeKg > 0 ? volumeIn(done.volumeKg, unit).toLocaleString('ko-KR') : '—',
            unit: done.volumeKg > 0 ? unit : '',
          },
        ].map((n) => (
          <View key={n.label} style={[st.stat, { backgroundColor: c.page }]}>
            <Text style={[s.tiny, { color: c.muted }]}>{n.label}</Text>
            <Text style={[st.statValue, { color: c.ink }]}>
              {n.value}
              <Text style={[s.tiny, { color: c.muted }]}> {n.unit}</Text>
            </Text>
          </View>
        ))}
      </View>
      {done.lines.length > 0 ? (
        <View style={[s.box, { backgroundColor: c.page, paddingVertical: 2 }]}>
          {done.lines.map((l, i) => (
            <View key={l.id} style={[st.line, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <Text numberOfLines={1} style={[s.smallBold, { flex: 1, color: c.ink }]}>
                {l.title}
              </Text>
              <Text style={[s.tiny, s.num, { color: c.muted }]}>{formatSummary(l.summary, unit)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[s.small, { color: c.muted, textAlign: 'center' }]}>남긴 세트 없이 마쳤어요.</Text>
      )}
      {canResume ? (
        <Press accessibilityRole="button" disabled={a.starting} onPress={() => a.start(false)} style={[s.pill, a.starting && { opacity: 0.6 }]}>
          <Text style={[s.bodyBold, { color: c.link }]}>운동 더 하기</Text>
        </Press>
      ) : null}
    </Card>
  );
}

/* ----------------------------- 한 줄들 ----------------------------- */

/** 다음 등판 한 줄(웹 OutingLine) — 짐작이면 '바꾸기'가 체크인을 연다 */
export function OutingRow({ line, c, a }: { line: OutingLineText; c: Palette; a: TodayActions }) {
  return (
    <View style={[st.lineCard, { backgroundColor: c.card, boxShadow: c.float }]}>
      <SymbolView name="calendar.badge.clock" size={16} tintColor={c.link} />
      <View style={{ flex: 1 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>{line.main}</Text>
        {line.guess ? <Text style={[s.tiny, { color: c.muted }]}>{line.guess}</Text> : null}
      </View>
      {line.guess ? (
        <Press accessibilityRole="button" onPress={a.checkin} style={st.lineBtn}>
          <Text style={[s.bodyBold, { color: c.link }]}>바꾸기</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 처방을 멈춘 날(웹 멈춤 카드) — 할 일은 체크인 */
export function HaltedCard({ reason, c, a }: { reason: string; c: Palette; a: TodayActions }) {
  return (
    <Card c={c} tone="warn">
      <Text style={[s.bodyBold, { color: c.warn }]}>오늘은 운동을 처방하지 않았어요</Text>
      <Text style={[s.body, { color: c.warn }]}>{reason}</Text>
      <LinkRow c={c} label="오늘 체크인 남기기" onPress={a.checkin} />
    </Card>
  );
}

/* ----------------------------- 오늘 하고 싶은 운동 ----------------------------- */

/**
 * '오늘 하고 싶은 운동이 있나요?'(웹 TrainingPrefsCard) — 접힌 한 줄에서 시작, 고르면 일정 만들기가 그쪽으로 짠다. 종류와 '오늘 할 부위'
 * (2026-10-20 — 만들기 폼의 '직접 고르기'를 빼고 그 부위 고르기를 여기로, 몸 부위 여러 개 고르기는 뺐다). 부위는 preferredParts 맨 앞의 열쇠로 온다.
 */
export function PrefsCard({ prefs, today, c, a }: { prefs: NonNullable<TrainingToday['prefs']>; today: string; c: Palette; a: TodayActions }) {
  const answer = prefs.answer;
  const saved = answer?.parts.map(findFocus).find((f) => f != null) ?? null;
  const [open, setOpen] = useState(false);
  const [workout, setWorkout] = useState<string | null>(answer?.workout ?? null);
  const [focus, setFocus] = useState<string | null>(saved?.key ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summary = answer ? [answer.workout ?? NO_WORKOUT_KIND, ...(saved ? [saved.label] : [])].join(' · ') : null;
  /* 고른 종류의 목표에 있는 부위만(회복은 부위 없음) — 종류를 바꿔 목록에 없게 된 부위는 안 보낸다 */
  const focuses = workout === '회복' ? [] : focusesFor(goalForUnchosen(workout));
  const pickedFocus = focuses.some((f) => f.key === focus) ? focus : null;

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await act<{ ok: true }>('day-cards.saveTrainingPrefs', { date: today, workout, parts: [], focus: pickedFocus });
    setBusy(false);
    if ('error' in r) return setError(r.error);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setOpen(false);
    await a.reload();
  };

  /* 접힌 알약(웹 DayCard folded) — 답이 없으면 질문 · '답하기', 있으면 '오늘 설정 · 답' */
  if (!open)
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [st.prefsPill, { backgroundColor: withAlpha(c.ink, pressed ? 0.1 : 0.06) }]}
      >
        <Text numberOfLines={1} style={[s.tiny, { color: c.muted, fontWeight: '600', flexShrink: 1 }]}>
          {summary == null ? '오늘 하고 싶은 운동이 있나요?' : '오늘 설정'}
        </Text>
        <Text numberOfLines={1} style={[s.tiny, { color: summary == null ? c.link : c.ink, flexShrink: 1 }]}>
          {summary ?? '답하기'}
        </Text>
        <Icon name="pencil" size={15} color={c.muted} />
      </Pressable>
    );

  return (
    <View style={[st.prefsPanel, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.bodyBold, { color: c.ink }]}>오늘 하고 싶은 운동이 있나요?</Text>
          <Text style={[s.tiny, { color: c.muted }]}>고르면 그쪽으로 일정을 짜요. 아픈 날은 고른 것과 상관없이 회복으로 가요.</Text>
        </View>
        <Press accessibilityRole="button" onPress={() => setOpen(false)} style={st.prefsFold}>
          <Text style={[s.tiny, { color: c.muted, fontWeight: '400' }]}>접기</Text>
        </Press>
      </View>
      <View style={{ gap: 10 }}>
        <View style={s.chips}>
          <Chip c={c} label={NO_WORKOUT_KIND} on={workout == null} onPress={() => setWorkout(null)} />
          {WORKOUT_KINDS.map((k) => (
            <Chip key={k.name} c={c} label={k.name} on={workout === k.name} onPress={() => setWorkout(k.name)} />
          ))}
        </View>
        <Text style={[s.tiny, { color: c.muted }]}>
          {WORKOUT_KINDS.find((k) => k.name === workout)?.desc ?? '앱이 투구량과 몸 상태를 보고 골라요.'}
        </Text>
        {focuses.length > 0 ? (
          <>
            <Text style={[s.smallBold, { color: c.muted }]}>오늘 할 부위 (안 고르면 상체 · 하체를 번갈아 골라요)</Text>
            <View style={s.chips}>
              {focuses.map((f) => (
                <Chip
                  key={f.key}
                  c={c}
                  label={f.desc ? `${f.label} · ${f.desc}` : f.label}
                  on={pickedFocus === f.key}
                  /* 다시 누르면 비운다 — 앱이 상체 · 하체를 번갈아 정한다 */
                  onPress={() => setFocus(pickedFocus === f.key ? null : f.key)}
                />
              ))}
            </View>
          </>
        ) : null}
        {error ? <Text style={[s.small, { color: c.danger }]}>{error}</Text> : null}
        <ActionButton busy={busy} label={busy ? '저장 중…' : '선택 저장'} onPress={() => void save()} />
      </View>
    </View>
  );
}

/* ----------------------------- 일정 만들기 ----------------------------- */

/**
 * 아직 안 만든 날 · 남은 운동이 없는 날(웹 PlanForm — 자동 맞춤). '오늘 하고 싶은 운동' 카드는 웹처럼 이 카드 안, 폼 바로 위에 접힌 알약으로 —
 * 고른 답이 이 폼이 짜는 일정에 들어간다(웹 training-page planBlock).
 */
export function MakeCard({
  make,
  head,
  note,
  prefs,
  today,
  c,
  a,
}: {
  make: TodayMake;
  head: string;
  note: string | null;
  prefs: TrainingToday['prefs'];
  today: string;
  c: Palette;
  a: TodayActions;
}) {
  return (
    <Card c={c}>
      <Text style={[s.cardTitle, { color: c.ink }]}>{head}</Text>
      {note ? <Text style={[s.body, { color: c.muted }]}>{note}</Text> : null}
      {prefs ? <PrefsCard prefs={prefs} today={today} c={c} a={a} /> : null}
      <PlanForm make={make} generated={false} c={c} a={a} />
    </Card>
  );
}

/* ----------------------------- 일정 카드 · 목록 · 메모 ----------------------------- */

type Local = { done: Record<string, boolean>; gone: string[] };
const EMPTY: Local = { done: {}, gone: [] };

/**
 * 만든 날 — 일정 제목 · 체크 목록 · 오늘 운동 메모(웹 training-page 의 일정 갈래). 체크 · 별 · 빼기는 화면을 먼저 바꾸고 서버에
 * 보낸다(웹 exercise-list 와 같은 길 — 실패하면 서버가 마지막으로 확인해 준 값으로 되돌림). 빼기 · 메모 뒤에는 화면을 다시 읽는다.
 */
export function PlanBody({
  plan,
  make,
  data,
  c,
  a,
}: {
  plan: TodayPlan;
  /** '조건 바꿔 다시 만들기' 폼의 재료 */
  make: TodayMake;
  data: TrainingToday;
  c: Palette;
  a: TodayActions;
}) {
  const [remake, setRemake] = useState(false);
  const [adding, setAdding] = useState(false);
  /* 운동 시작 전 교체(2026-11-29) — 고른 줄 */
  const [swapping, setSwapping] = useState<TodayRow | null>(null);
  const [local, setLocal] = useState<Local>(EMPTY);
  /* 새로 받은 목록이면 화면에서만 바꾼 것을 걷는다 — 서버 값이 이긴다(웹 seen 과 같다) */
  const [seen, setSeen] = useState(plan.groups);
  if (seen !== plan.groups) {
    setSeen(plan.groups);
    setLocal(EMPTY);
  }
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(new Set<string>());
  const [listOpen, setListOpen] = useState(false);
  const unit = useWeightUnit();
  const favs = useFavs();

  const groups: TodayGroup[] = plan.groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((r) => !local.gone.includes(r.id))
        /* 별은 공용 저장소 — 운동 영상 · 운동 진행에서 바꾼 것이 바로 보인다(~/training/favorites) */
        .map((r) => ({ ...r, done: local.done[r.id] ?? r.done, favorite: favs.fav('exercise', r.id, r.favorite) })),
    }))
    .filter((g) => g.items.length > 0);
  const all = groups.flatMap((g) => g.items);
  const doneCount = all.filter((r) => r.done).length;

  const toggle = async (r: TodayRow) => {
    if (pending.current.has(r.id)) return;
    pending.current.add(r.id);
    tick();
    const next = !r.done;
    setError(null);
    setLocal((l) => ({ ...l, done: { ...l.done, [r.id]: next } }));
    const res = await act<{ ok: true }>('exercise-log.setExerciseDone', r.id, next, data.today);
    pending.current.delete(r.id);
    if ('error' in res) {
      setLocal((l) => ({ ...l, done: { ...l.done, [r.id]: !next } }));
      setError(offlineAs(res.error, '저장하지 못했어요.'));
    }
  };
  /* 받은 서버 값(별) — 공용 저장소가 늦게 온 옛 목록과 새 값을 가른다 */
  const served = new Map(plan.groups.flatMap((g) => g.items.map((r) => [r.id, r.favorite] as const)));
  const star = (r: TodayRow) => {
    setError(null);
    setFavorite('exercise', r.id, !r.favorite, served.get(r.id) ?? false);
  };
  const starError = all.map((r) => favs.status('exercise', r.id).error).find(Boolean) ?? null;
  /*
   * 오늘 목록은 하나(2026-12-08 김민) — 운동 중이면(sessionId) 운동 화면과 같은 함수로 그 판을 고친다. 시작 전은 일정을. 마친 날 · 판 번호를
   * 모르는 옛 서버의 운동 중은 고치지 않는다(목록이 판의 것이라 일정을 고쳐도 안 보인다).
   */
  const sessionId = data.sessionId ?? null;
  const editable = !data.done && (!data.resume || sessionId != null);
  /* 웹처럼 밀어서 [빼기]를 누르면 바로 뺀다(묻지 않음) — 실패하면 되돌리고 알린다 */
  const remove = async (r: TodayRow) => {
    setError(null);
    setLocal((l) => ({ ...l, gone: [...l.gone, r.id] }));
    const res = sessionId
      ? await act<{ ids: string[] }>('workout.reorderSession', all.filter((x) => x.id !== r.id).map((x) => x.id), sessionId)
      : await act<{ ok: true }>('plan-edit.removeFromTodayPlan', r.id);
    if ('error' in res) {
      setLocal((l) => ({ ...l, gone: l.gone.filter((x) => x !== r.id) }));
      return setError(offlineAs(res.error, '저장하지 못했어요.'));
    }
    await a.reload();
  };
  /* 줄의 [삭제](2026-12-03) — 밀어서 빼기와 같은 동작, 보이는 단추라 한 번 묻는다 */
  const confirmRemove = (r: TodayRow) =>
    Alert.alert(`${withJosa(r.title, '을/를')} 목록에서 뺄까요?`, r.done ? '완료 체크도 함께 지워져요.' : undefined, [
      { text: '그대로 두기', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => void remove(r) },
    ]);

  const [menu, setMenu] = useState<TodayRow | null>(null);
  /* 줄을 누르면 운동 상세 — 운동 영상 목록 · 운동 중과 같은 화면(2026-12-08 김민). 뒤로는 이 화면으로 */
  const openDetail = (r: TodayRow) => router.push({ pathname: '/library/exercise/[id]', params: { id: r.id, from: 'today' } } as Href);
  const canRemove = (r: TodayRow) => editable && !(sessionId && r.done);
  const started = data.resume || doneCount > 0;
  const list = (
    <View style={{ gap: 20 }}>
      {error ?? starError ? <Text style={[s.small, { color: c.danger }]}>{error ?? starError}</Text> : null}
      {groups.map((g) => (
        <View key={g.slot} style={{ gap: 8 }}>
          <Text style={[st.section, { color: c.ink }]}>
            {g.label}
            <Text style={[st.sectionCount, { color: c.muted }]}>  {g.items.length}</Text>
          </Text>
          <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
            <HomeCardLight c={c} radius={RADIUS.card} />
            {g.items.map((r, i) => (
              <ExerciseRow
                key={r.id}
                r={r}
                first={i === 0}
                unit={unit}
                c={c}
                onOpen={() => openDetail(r)}
                onStar={() => star(r)}
                onMenu={() => setMenu(r)}
                onRemove={canRemove(r) ? () => void remove(r) : undefined}
              />
            ))}
          </View>
        </View>
      ))}
      {!editable ? null : (
        <Press accessibilityRole="button" onPress={() => setAdding(true)} style={st.addRow}>
          <Icon name="plus" size={15} color={c.link} strokeWidth={2.6} />
          <Text style={[st.addText, { color: c.link }]}>운동 추가</Text>
        </Press>
      )}
      {menu ? (
        <Sheet open fit onClose={() => setMenu(null)} title={menu.title} c={c}>
          <View style={[st.menu, { backgroundColor: c.card, boxShadow: c.float }]}>
            <HomeCardLight c={c} radius={RADIUS.card} />
            {/* 운동 중에는 남긴 세트가 완료를 정한다 — 손 체크를 풀어도 다시 읽으면 돌아와서 운동 전에만 */}
            {sessionId ? null : (
              <MenuItem c={c} icon="check" label={menu.done ? '완료 취소' : '완료로 표시'} onPress={() => { const r = menu; setMenu(null); void toggle(r); }} />
            )}
            {menu.done || !editable ? null : (
              <MenuItem c={c} line={!sessionId} icon="arrow-left-right" label="다른 운동으로 교체" onPress={() => { setMenu(null); setSwapping(menu); }} />
            )}
            <MenuItem c={c} line={!sessionId || !(menu.done || !editable)} icon="star" label={menu.favorite ? '즐겨찾기 해제' : '즐겨찾기'} onPress={() => { star(menu); setMenu(null); }} />
            {canRemove(menu) ? (
              <MenuItem c={c} line icon="trash2" danger label="목록에서 삭제" onPress={() => { const r = menu; setMenu(null); confirmRemove(r); }} />
            ) : null}
          </View>
        </Sheet>
      ) : null}
      {swapping ? (
        <SwapSheet
          open
          current={{ id: swapping.id, title: swapping.title }}
          mode="replace"
          inPlanIds={all.map((r) => r.id)}
          onClose={() => setSwapping(null)}
          {...(sessionId
            ? {
                sessionId,
                onDone: () => {
                  setSwapping(null);
                  void a.reload();
                },
              }
            : {
                plan: {
                  onSwapped: () => {
                    setSwapping(null);
                    void a.reload();
                  },
                },
              })}
          c={c}
        />
      ) : null}
    </View>
  );

  return (
    <>
      <View style={[st.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <HomeCardLight c={c} radius={RADIUS.card} />
        <View style={st.heroHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={st.heroLabel}>
              {started ? <View style={[st.liveDot, { backgroundColor: c.ok, boxShadow: `0 0 0 3px ${withAlpha(c.ok, 0.2)}` }]} /> : null}
              <Text style={[st.heroLabelText, { color: c.muted }]}>{started ? '운동 중' : '오늘 운동'}</Text>
            </View>
            <Text style={[st.heroTitle, { color: c.ink }]} numberOfLines={2}>
              {plan.title.replace(/^오늘은 /, '')}
            </Text>
            <Text style={[st.heroSub, { color: c.muted }]}>{started ? `${doneCount} / ${all.length}종목` : `${all.length}종목 · 약 ${plan.minutes}분`}</Text>
          </View>
          <View style={[st.kindTile, { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}>
            <KindIcon k={KIND_ICON[plan.kind ?? 'weight']} size={34} />
          </View>
        </View>
        {started ? (
          <View style={[st.heroBar, { backgroundColor: c.page }]}>
            <View style={{ height: '100%', borderRadius: 4, width: `${all.length ? (doneCount / all.length) * 100 : 0}%`, backgroundColor: SKY.top }} />
          </View>
        ) : null}
        {data.resume ? null : (
          <Press
            accessibilityRole="button"
            onPress={() => setRemake(true)}
            style={[st.remake, { backgroundColor: withAlpha(c.link, 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(c.link, 0.25)}` }]}
          >
            <Icon name="refresh-cw" size={13} color={c.link} strokeWidth={2.6} />
            <Text style={[st.remakeText, { color: c.link }]}>다시 만들기</Text>
          </Press>
        )}
      </View>
      {plan.autoPain || plan.cut || plan.droppedForSafety > 0 ? (
        <Card c={c}>
          {plan.autoPain ? (
            <View style={[s.box, { backgroundColor: c.page, gap: 6 }]}>
              <Text style={[s.smallBold, { color: c.link }]}>
                자동 맞춤 <Text style={{ color: c.muted, fontWeight: '400' }}>{plan.autoPain.summary}</Text>
              </Text>
              <Text style={[s.body, { color: c.ink }]}>{plan.autoPain.reason}</Text>
              {plan.autoPain.caution ? <Text style={[s.body, { color: c.warn }]}>메모를 보고 조심한 곳: {plan.autoPain.caution}</Text> : null}
              <Text style={[s.small, { color: c.warn }]}>메모에 통증 같은 말이 있어요.</Text>
              <LinkRow c={c} label="통증이면 체크인 고치기" onPress={a.checkin} />
            </View>
          ) : null}
          {plan.cut ? (
            <Text style={[s.tiny, { color: c.warn }]}>
              {plan.cut.label ?? '회복 데이라'} {plan.cut.requested}분 → {plan.cut.minutes}분
            </Text>
          ) : null}
          {plan.droppedForSafety > 0 ? (
            <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>
              몸 상태가 바뀌어 무리인 운동 {plan.droppedForSafety}개를 뺐어요.
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* 조건 바꿔 다시 만들기 — 웹은 접이, 앱은 시트. 웹처럼 '오늘 하고 싶은 운동' 카드가 폼 위에 선다 */}
      {remake ? (
        <Sheet open onClose={() => setRemake(false)} title="조건 바꿔 다시 만들기" c={c}>
          <Card c={c}>
            {data.prefs ? <PrefsCard prefs={data.prefs} today={data.today} c={c} a={a} /> : null}
            <PlanForm make={make} generated c={c} a={a} onLeave={() => setRemake(false)} />
          </Card>
        </Sheet>
      ) : null}
      {adding ? <AddSheet inPlanIds={all.map((r) => r.id)} session={sessionId ? { id: sessionId, lastId: all[all.length - 1]?.id ?? null } : null} onClose={() => setAdding(false)} c={c} a={a} /> : null}

      {/* 마친 날은 목록을 접는다 — 위 완료 카드가 오늘 한 것을 숫자까지 말한다(웹 DoneFold) */}
      {data.done ? (
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float, paddingVertical: 4 }]}>
          <Press accessibilityRole="button" accessibilityState={{ expanded: listOpen }} onPress={() => setListOpen((v) => !v)} style={s.linkRow}>
            <SymbolView name={listOpen ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
            <Text style={[s.bodyBold, { flex: 1, color: c.ink }]}>오늘 목록 보기</Text>
            <Text style={[s.tiny, { color: c.muted }]}>{all.length}개</Text>
          </Press>
          {listOpen ? <View style={{ paddingBottom: 12 }}>{list}</View> : null}
        </View>
      ) : (
        list
      )}

      <NoteView note={data.note} anyDone={doneCount > 0} today={data.today} c={c} a={a} />

      {plan.tooFew ? (
        <Card c={c} tone="warn">
          <Text style={[s.small, { color: c.warn }]}>
            오늘 조건에 맞는 운동이 {plan.tooFew.count}개뿐이에요(권장 {plan.tooFew.min}개 이상).
          </Text>
        </Card>
      ) : null}
    </>
  );
}

/* 일정 그림 종류 — 트레이닝 탭 카드와 같은 판정(서버 plan.kind). 옛 서버 답이면 아령 */
const KIND_ICON: Record<NonNullable<TodayPlan['kind']>, KindKey> = { weight: 'w', power: 'p', recovery: 'r' };

/**
 * 운동 한 줄(2026-12-08 김민 — 유명 운동앱처럼 정돈) — 왼쪽 사진(마치면 귀퉁이 ✓), 이름 · 처방 · 지난번, 오른쪽 별 · ⋯(완료 · 교체 · 즐겨찾기 ·
 * 삭제). 줄을 누르면 운동 상세. 밀면 [즐겨찾기 | 빼기](웹 휴대폰 SwipeRow — 공통 틀 ~/shell/swipe-row).
 */
function ExerciseRow({
  r,
  first,
  unit,
  c,
  onOpen,
  onStar,
  onMenu,
  onRemove,
}: {
  r: TodayRow;
  first: boolean;
  unit: WeightUnit;
  c: Palette;
  onOpen: () => void;
  onStar: () => void;
  onMenu: () => void;
  onRemove?: () => void;
}) {
  const last = r.last ? formatAmount(r.last, unit) : null;
  const star = '#ff9f0a';
  return (
    <SwipeRow
      actions={[
        { label: r.favorite ? '즐겨찾기 해제' : '즐겨찾기', color: '#ff9500', onPress: onStar },
        ...(onRemove ? [{ label: '빼기', color: '#ff3b30', onPress: onRemove }] : []),
      ]}
    >
      <View>
        <View style={[st.row2, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Press accessibilityRole="button" accessibilityLabel={`${r.title} 영상과 설명`} onPress={onOpen} style={st.rowMain}>
            <View>
              {r.thumbUrl ? (
                <Thumb uri={r.thumbUrl} style={[st.sq, { backgroundColor: c.line }]} />
              ) : (
                <View style={[st.sq, { backgroundColor: withAlpha(c.ink, 0.05), alignItems: 'center', justifyContent: 'center' }]}>
                  <Icon name="dumbbell" size={22} color={c.muted} />
                </View>
              )}
              <View pointerEvents="none" style={[st.sqRim, { boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.1)}` }]} />
              {r.done ? (
                <View style={[st.doneDot, { backgroundColor: SKY.top, borderColor: c.card }]}>
                  <Icon name="check" size={12} color="#ffffff" strokeWidth={3.2} />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text numberOfLines={2} style={[st.name, { color: c.ink }]}>
                {r.title}
              </Text>
              {r.prescription ? <Text style={[st.rx, { color: withAlpha(c.ink, 0.86) }]}>{r.prescription}</Text> : null}
              {last ? (
                <Text numberOfLines={1} style={[st.last, { color: c.muted }]}>
                  지난번 {last}
                </Text>
              ) : null}
              {r.unsafe ? <Text style={[s.tiny, { color: c.warn }]}>오늘 몸 상태에는 권하지 않는 운동이에요</Text> : null}
            </View>
          </Press>
          <Press accessibilityRole="button" accessibilityLabel={r.favorite ? `${r.title} 즐겨찾기 해제` : `${r.title} 즐겨찾기`} onPress={onStar} style={st.hit}>
            <View style={[st.iconBtn, { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}>
            <Icon name="star" size={17} color={r.favorite ? star : c.muted} fill={r.favorite ? star : 'none'} />
            </View>
          </Press>
          <Press accessibilityRole="button" accessibilityLabel={`${r.title} 메뉴`} onPress={onMenu} style={st.hit}>
            <View style={[st.iconBtn, { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}>
            <Icon name="ellipsis" size={17} color={c.ink} />
            </View>
          </Press>
        </View>
      </View>
    </SwipeRow>
  );
}

function MenuItem({ c, icon, label, onPress, danger, line }: { line?: boolean; c: Palette; icon: 'check' | 'arrow-left-right' | 'star' | 'trash2'; label: string; onPress: () => void; danger?: boolean }) {
  const color = danger ? c.danger : c.ink;
  return (
    <Press accessibilityRole="button" onPress={onPress} style={[st.menuItem, line && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <View style={[st.menuIcon, { backgroundColor: withAlpha(danger ? c.danger : c.link, 0.12) }]}>
        <Icon name={icon} size={17} color={danger ? c.danger : c.link} />
      </View>
      <Text style={[st.menuText, { color }]}>{label}</Text>
    </Press>
  );
}

/** 오늘 운동이 어땠는지 — 하루에 하나(웹 TrainingNote). 강도는 1~10 중 하나를 골라야 저장된다(기본값을 채우지 않는다) */
function NoteView({ note, anyDone, today, c, a }: { note: TrainingToday['note']; anyDone: boolean; today: string; c: Palette; a: TodayActions }) {
  /* 저장한 뒤 다시 읽기가 오기 전까지 저장한 값을 보인다 — 새로 받은 메모가 오면 그것이 이긴다 */
  const [mine, setMine] = useState<TrainingToday['note'] | null>(null);
  const [seen, setSeen] = useState(note);
  if (seen !== note) {
    setSeen(note);
    setMine(null);
  }
  const cur = mine ?? note;
  const saved = cur.intensity != null;
  const [editing, setEditing] = useState(!saved);
  const [value, setValue] = useState<number | null>(note.intensity);
  const [text, setText] = useState(note.memo ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!saved && !anyDone) return null;

  if (saved && !editing)
    return (
      <Card c={c}>
        <View style={s.between}>
          <Text style={[s.bodyBold, { color: c.link }]}>✓ 오늘 운동 강도 {cur.intensity}/10</Text>
          <Press accessibilityRole="button" onPress={() => setEditing(true)} style={st.lineBtn}>
            <Text style={[s.smallBold, { color: c.link }]}>고치기</Text>
          </Press>
        </View>
        {cur.memo ? <Text style={[s.body, { color: c.ink }]}>{cur.memo}</Text> : null}
      </Card>
    );

  const save = async () => {
    if (busy) return;
    setError(null);
    if (value == null) return setError('운동 강도를 먼저 골라 주세요.');
    setBusy(true);
    const r = await act<{ ok: true }>('exercise-log.saveTrainingNote', value, text, today);
    setBusy(false);
    if ('error' in r) return setError(r.error);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setMine({ intensity: value, memo: text.trim() || null });
    setEditing(false);
    await a.reload();
  };

  return (
    <Card c={c}>
      <View style={{ gap: 2 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>오늘 운동은 어땠나요?</Text>
        <Text style={[s.tiny, { color: c.muted }]}>투구 기록과 함께 훈련 부하 계산에 반영돼요.</Text>
      </View>
      <Text style={[s.smallBold, { color: c.ink }]}>운동 강도 · {value == null ? '아직 안 골랐어요' : `${value} / 10`}</Text>
      <View style={[s.row, { gap: 6 }]}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <Press
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`강도 ${n}`}
            accessibilityState={{ selected: value === n }}
            onPress={() => {
              void Haptics.selectionAsync();
              setValue(n);
            }}
            style={[st.level, { backgroundColor: value === n ? c.action : c.chip }]}
          >
            <Text style={[s.smallBold, s.num, { color: value === n ? c.onAction : c.ink }]}>{n}</Text>
          </Press>
        ))}
      </View>
      <View style={s.between}>
        <Text style={[s.tiny, { color: c.muted }]}>1 아주 가벼움</Text>
        <Text style={[s.tiny, { color: c.muted }]}>10 최대</Text>
      </View>
      {/* 웹 IntensityGuide — 고른 칸의 기준을 바로 밑에(마치기 시트와 같은 표) */}
      {value != null ? (
        <Text style={[s.small, { color: c.muted }]}>
          <Text style={{ fontWeight: '700', color: c.ink }}>{trainingEffortLevel(value)?.label}</Text> · {trainingEffortLevel(value)?.detail}
        </Text>
      ) : null}
      <EffortGuide c={c} />
      <Text style={[s.smallBold, { color: c.ink }]}>
        느낀점 <Text style={[s.tiny, { color: c.muted, fontWeight: '400' }]}>선택</Text>
      </Text>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1000}
        placeholder="무거웠던 곳, 잘 된 동작 (안 적어도 돼요)"
        placeholderTextColor={c.muted}
        style={[st.input, { color: c.ink, backgroundColor: c.page, borderColor: c.line }]}
      />
      {error ? <Text style={[s.small, { color: c.danger }]}>{error}</Text> : null}
      <ActionButton busy={busy} label={busy ? '저장 중…' : saved ? '고쳐서 저장' : '오늘 운동 기록 저장'} onPress={() => void save()} />
      {saved ? <LinkRow c={c} label="취소" onPress={() => setEditing(false)} /> : null}
    </Card>
  );
}

const st = StyleSheet.create({
  stat: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  line: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineCard: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  lineBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  ex: { borderRadius: 16, borderWidth: 1, paddingLeft: 12, paddingRight: 12, paddingVertical: 4, gap: 4 },
  /* 웹 DayCard — 접힌 알약 · 펼친 하늘 판 · 접기 */
  prefsPill: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, borderRadius: 20, paddingHorizontal: 14 },
  prefsPanel: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  prefsFold: { minHeight: 40, marginVertical: -8, paddingHorizontal: 12, borderRadius: 20, justifyContent: 'center' },
  /* 웹 check-row 의 h-14 w-20 */
  thumb: { width: 80, height: 56, borderRadius: 12 },
  swipe: { borderRadius: 16, overflow: 'hidden' },
  hero: { borderRadius: RADIUS.card, padding: 20, gap: 14 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  heroBar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  remake: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 13, borderRadius: 17 },
  remakeText: { fontSize: 13, fontWeight: '700' },
  section: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, marginHorizontal: 2 },
  sectionCount: { fontSize: 15, fontWeight: '600' },
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row2: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingVertical: 12 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 },
  sq: { width: 64, height: 64, borderRadius: 16 },
  sqRim: { position: 'absolute', top: 0, left: 0, width: 64, height: 64, borderRadius: 16 },
  doneDot: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  rx: { fontSize: 14, fontWeight: '500' },
  last: { fontSize: 13 },
  hit: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  addText: { fontSize: 15, fontWeight: '600' },
  menu: { borderRadius: RADIUS.card, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 58, paddingHorizontal: 16 },
  menuIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  level: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  add: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  input: { minHeight: 80, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, textAlignVertical: 'top' },
});
