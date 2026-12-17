import { withQueuedSets, summarizeToday, progressLabel } from '@/lib/workout/today-display';
import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useRef, useState, useSyncExternalStore } from 'react';
import { router, type Href } from 'expo-router';
import { type ScrollViewInstance, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Thumb } from '~/lib/thumb';
import { formatAmount } from '@/lib/exercise-meta';
import { withJosa } from '@/lib/korean';
import { formatSummary, volumeIn } from '@/lib/workout/summarize';
import type { OutingLineText } from '@/lib/outing-line';
import type { WeightUnit } from '@/lib/units';
import { STATE_NOTICE_TEXT, moreText, type StateNotice } from '@/lib/report/state-notice';
import type { TodayGroup, TodayPlan, TodayRow, TrainingToday } from '@/lib/report/training-today-data';
import { act, offlineAs } from '~/mechanics/parts';
import { setFavorite, useFavs } from '~/training/favorites';
import { withAlpha, type Palette } from '~/lib/ui';
import { EffortGuide, Sheet, SwapSheet } from '~/workout/sheets';
import { trainingEffortLevel } from '@/lib/training-effort';
import { SwipeRow } from '~/shell/swipe-row';
import { AddSheet } from './forms';
import { Card, LinkRow, s, useWeightUnit, type TodayActions } from './parts';
import { Press } from '~/shell/press';
import { Icon } from '~/shell/icon';
import { HomeCardLight } from '~/shell/home-card-light';
import { RADIUS } from '~/lib/ui';
import { KindIcon, SKY, TodayStart, type KindKey } from '~/training/today-start';
import { outbox } from '~/workout/outbox';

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
            value: done.volumeKg > 0 ? Math.round(volumeIn(done.volumeKg, unit)).toLocaleString('ko-KR') : '—', // 탭 카드와 같은 반올림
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

export function OutingRow({ line, c, a }: { line: OutingLineText; c: Palette; a: TodayActions }) {
  return (
    <View style={[st.lineCard, { backgroundColor: c.card, boxShadow: c.float }]}>
      <SymbolView name="calendar.badge.clock" size={16} tintColor={c.link} />
      <View style={{ flex: 1 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>{line.main}</Text>
        {line.guess ? <Text style={[s.tiny, { color: c.muted }]}>{line.guess}</Text> : null}
      </View>
    </View>
  );
}

/** 처방을 멈춘 날(웹 멈춤 카드) — 할 일은 체크인 */
/** 운동을 멈춘 날 — 체크인 길은 서버가 정한다('new' 남기기 · 'fix' 고치기 · null 없음). 옛 서버 답(칸 없음)은 남기기 */
export function HaltedCard({ reason, checkin = 'new', c, a }: { reason: string; checkin?: 'new' | 'fix' | null; c: Palette; a: TodayActions }) {
  return (
    <Card c={c} tone="warn">
      <Text style={[s.bodyBold, { color: c.warn }]}>오늘은 운동을 쉬어요</Text>
      <Text style={[s.body, { color: c.warn }]}>{reason}</Text>
      {checkin ? <LinkRow c={c} label={checkin === 'fix' ? '체크인 고치기' : '오늘 체크인 남기기'} onPress={a.checkin} /> : null}
    </Card>
  );
}

/* ----------------------------- 일정 만들기 ----------------------------- */

/**
 * 아직 안 만든 날 · 남은 운동이 없는 날 — 트레이닝 탭과 같은 '오늘 뭐 할까요?'(칸 넷 → 부위 · 시간 · 장비 → 만들기, 부하가 높으면 '강도를 낮출까요?').
 * note 는 남은 운동이 없는 까닭 · 일정이 스러진 까닭 한 줄.
 */
export function MakeCard({ note, today, c, a, onReview }: { onReview: () => void; note: string | null; today: string; c: Palette; a: TodayActions }) {
  return (
    <View style={[st.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <HomeCardLight c={c} radius={RADIUS.card} />
      {note ? <Text style={[s.body, { color: c.muted }]}>{note}</Text> : null}
      <TodayStart today={today} onReview={onReview} onCreated={async () => { await a.reload(); onReview(); }} onWeb={a.web} />
    </View>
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
  data,
  c,
  a,
}: {
  plan: TodayPlan;
  data: TrainingToday;
  c: Palette;
  a: TodayActions;
}) {
  const remakeRef = useRef<ScrollViewInstance>(null);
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
  /*
   * 실패 글은 누른 줄 밑에(id — 'clear' 는 일정 삭제, 위 카드 단추 밑). 예전엔 목록 맨 위에 떠 아래 줄을 누르면 화면 밖이라 안 보였다
   */
  const [error, setErrorState] = useState<{ id: string; text: string } | null>(null);
  const setError = (e: { id: string; text: string } | null) => {
    if (e) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setErrorState(e);
  };
  const pending = useRef(new Set<string>());
  const [listOpen, setListOpen] = useState(false);
  const unit = useWeightUnit();
  const favs = useFavs();

  /*
   * 폰에서 아직 서버로 가는 중인 이 판의 세트 — 운동 중 화면처럼 '한 운동'으로 센다(최종 검토 A4: 모르고 빼거나 바꾸면 늦게 도착한 세트가 '오늘 목록에
   * 없는 운동'으로 거절됐다). 그런 세트가 있으면 다시 만들기도 숨긴다(A3 — 서버엔 세트 0개라 판이 지워졌다).
   */
  const queue = useSyncExternalStore(outbox.subscribe, outbox.snapshot);
  const queued = new Set(data.sessionId ? queue.filter((p) => p.sessionId === data.sessionId).map((p) => p.exerciseId) : []);
  const groups: TodayGroup[] = plan.groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((r) => !local.gone.includes(r.id))
        /* 별은 공용 저장소 — 운동 영상 · 운동 진행에서 바꾼 것이 바로 보인다(~/training/favorites) */
        .map((r) => {
          const progress = r.progress && withQueuedSets(r.progress, queue
            .filter(p => p.sessionId === data.sessionId && p.exerciseId === r.id).map(p => p.setNo));
          const done = progress ? progress.setNos.length >= progress.target : (local.done[r.id] ?? r.done) || queued.has(r.id);
          return { ...r, progress, done, favorite: favs.fav('exercise', r.id, r.favorite) };
        }),
    }))
    .filter((g) => g.items.length > 0);
  const all = groups.flatMap((g) => g.items);
  const doneCount = all.filter((r) => r.done).length;
  const sets = !data.done && (data.resume || queued.size > 0) ? summarizeToday(all) : null;
  const fraction = sets ? sets.done / sets.total : all.length ? doneCount / all.length : 0;
  const hasSets = (r: TodayRow) => !!r.progress?.setNos.length || queued.has(r.id);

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
      setError({ id: r.id, text: offlineAs(res.error, '저장하지 못했어요.') });
    }
  };
  /* 받은 서버 값(별) — 공용 저장소가 늦게 온 옛 목록과 새 값을 가른다 */
  const served = new Map(plan.groups.flatMap((g) => g.items.map((r) => [r.id, r.favorite] as const)));
  const star = (r: TodayRow) => {
    setError(null);
    setFavorite('exercise', r.id, !r.favorite, served.get(r.id) ?? false);
  };
  /* 그 줄의 실패 글 — 체크 · 빼기, 그리고 별(공용 저장소가 줄마다 쥔다) */
  const rowError = (r: TodayRow) => (error?.id === r.id ? error.text : null) ?? favs.status('exercise', r.id).error ?? null;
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
      return setError({ id: r.id, text: offlineAs(res.error, '저장하지 못했어요.') });
    }
    await a.reload();
  };
  /* 줄의 [삭제](2026-12-03) — 밀어서 빼기와 같은 동작, 보이는 단추라 한 번 묻는다 */
  const confirmRemove = (r: TodayRow) =>
    showAppAlert(`${withJosa(r.title, '을/를')} 목록에서 뺄까요?`, r.done ? '완료 체크도 함께 지워져요.' : undefined, [
      { text: '그대로 두기', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => void remove(r) },
    ]);

  /* 만든 일정 지우기(2026-12-12 김민) — 일정만 비우고 '오늘 뭐 할까요?'로. 운동 중이면 서버가 막는다. 체크해 둔 완료는 남는다 */
  const clearing = useRef(false);
  const clearPlan = async () => {
    if (clearing.current) return;
    clearing.current = true;
    setError(null);
    const res = await act<{ ok: true }>('plan-edit.clearTodayPlan');
    clearing.current = false;
    if ('error' in res) return setError({ id: 'clear', text: offlineAs(res.error, '지우지 못했어요.') });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await a.reload();
  };
  const confirmClear = () =>
    showAppAlert('오늘 일정을 삭제할까요?', doneCount > 0 ? '완료 체크는 남아요.' : undefined, [
      { text: '그대로 두기', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => void clearPlan() },
    ]);

  const [menu, setMenu] = useState<TodayRow | null>(null);
  /* 줄을 누르면 운동 상세 — 운동 영상 목록 · 운동 중과 같은 화면(2026-12-08 김민). 뒤로는 이 화면으로 */
  const openDetail = (r: TodayRow) => router.push({ pathname: '/library/exercise/[id]', params: { id: r.id, from: 'today' } } as Href);
  const canRemove = (r: TodayRow) => editable && !(sessionId && (r.done || hasSets(r)));
  const canToggle = !sessionId && !data.done;
  /* 마친 날은 '운동 중'이 아니다 — 완료 개수만 보고 마친 날에도 '● 운동 중'이 떴다(최종 검토 A1) */
  const started = !data.done && (data.resume || doneCount > 0 || queued.size > 0);
  const list = (
    <View style={{ gap: 20 }}>
      {groups.map((g, index) => (
        <View key={g.slot + index} style={{ gap: 8 }}>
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
                error={rowError(r)}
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
            {/* 운동 중에는 남긴 세트가 완료를 정한다 — 손 체크를 풀어도 다시 읽으면 돌아와서 운동 전에만. 마친 날도 안 보인다(세트를 남긴 운동에 '완료 취소'가 떴다) */}
            {!canToggle ? null : (
              <MenuItem c={c} icon="check" label={menu.done ? '완료 취소' : '완료로 표시'} onPress={() => { const r = menu; setMenu(null); void toggle(r); }} />
            )}
            {menu.done || hasSets(menu) || !editable ? null : (
              <MenuItem c={c} line={canToggle} icon="arrow-left-right" label="다른 운동으로 교체" onPress={() => { const r = menu; setMenu(null); setTimeout(() => setSwapping(r), MENU_GONE_MS); }} />
            )}
            <MenuItem c={c} line={canToggle || !(menu.done || hasSets(menu) || !editable)} icon="star" label={menu.favorite ? '즐겨찾기 해제' : '즐겨찾기'} onPress={() => { star(menu); setMenu(null); }} />
            {canRemove(menu) ? (
              <MenuItem c={c} line icon="trash2" danger label="목록에서 삭제" onPress={() => { const r = menu; setMenu(null); confirmRemove(r); }} />
            ) : null}
          </View>
        </Sheet>
      ) : null}
      {swapping ? (
        <SwapSheet
          open
          current={{ id: swapping.id, title: swapping.title, plannedSets: swapping.progress?.target }}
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
              <Text style={[st.heroLabelText, { color: c.muted }]}>{data.done ? '오늘 완료' : started ? '운동 중' : '오늘 운동'}</Text>
            </View>
            <Text style={[st.heroTitle, { color: c.ink }]} numberOfLines={2}>
              {plan.title.replace(/^오늘은 /, '')}
            </Text>
            <Text style={[st.heroSub, { color: c.muted }]}>{sets ? progressLabel(sets) : started || data.done ? `${doneCount} / ${all.length}종목` : `${all.length}종목 · 약 ${plan.minutes}분`}</Text>
          </View>
          <View style={[st.kindTile, { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}>
            <KindIcon k={KIND_ICON[plan.kind ?? 'weight']} size={34} />
          </View>
        </View>
        {started || data.done ? (
          <View style={[st.heroBar, { backgroundColor: c.page }]}>
            <View style={{ height: '100%', borderRadius: 4, width: `${fraction * 100}%`, backgroundColor: SKY.top }} />
          </View>
        ) : null}
        {data.resume || data.done || queued.size > 0 ? null : (
          <View style={st.heroBtns}>
            <Press
              accessibilityRole="button"
              onPress={() => setRemake(true)}
              style={[st.remake, { backgroundColor: withAlpha(c.link, 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(c.link, 0.25)}` }]}
            >
              <Icon name="refresh-cw" size={13} color={c.link} strokeWidth={2.6} />
              <Text style={[st.remakeText, { color: c.link }]}>다시 만들기</Text>
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityLabel="오늘 일정 삭제"
              onPress={confirmClear}
              style={[st.remake, { backgroundColor: withAlpha(c.danger, 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(c.danger, 0.25)}` }]}
            >
              <Icon name="trash2" size={13} color={c.danger} strokeWidth={2.6} />
              <Text style={[st.remakeText, { color: c.danger }]}>삭제</Text>
            </Press>
          </View>
        )}
        {error?.id === 'clear' ? <Text style={[s.small, { color: c.danger }]}>{error.text}</Text> : null}
      </View>
      {plan.autoPain || (plan.notice && !started && !data.done) || (plan.cut && (plan.cut.label ?? '회복 데이라') !== '회복 데이라') || plan.droppedForSafety > 0 || (plan.droppedForArmcare ?? 0) > 0 ? (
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
          {plan.notice && !started && !data.done ? (
            <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>{plan.notice}</Text>
          ) : null}
          {plan.cut && (plan.cut.label ?? '회복 데이라') !== '회복 데이라' ? (
            <Text style={[s.tiny, { color: c.warn }]}>{plan.cut.label} {plan.cut.requested}분 → {plan.cut.minutes}분</Text>
          ) : null}
          {plan.droppedForSafety > 0 ? (
            <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>
              몸 상태가 바뀌어 무리인 운동 {plan.droppedForSafety}개를 뺐어요.
            </Text>
          ) : null}
          {(plan.droppedForArmcare ?? 0) > 0 ? (
            <Text style={[s.small, { color: c.muted }]}>
              오늘 암케어와 같은 팔 운동 {plan.droppedForArmcare}개는 뺐어요.
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* 다시 만들기 — 트레이닝 탭과 같은 '오늘 뭐 할까요?'(2026-12-08 점검 10). 만들면 닫고 다시 읽는다 */}
      {remake ? (
        <Sheet open scrollRef={remakeRef} onClose={() => setRemake(false)} title="다시 만들기" c={c}>
          <TodayStart
            today={data.today}
            onReview={() => remakeRef.current?.scrollTo({ y: 0, animated: false })}
            onCreated={async () => {
              setRemake(false);
              await a.reload();
            }}
            onWeb={a.web}
          />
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

      {/* 강도 · 느낀점 — 마친 날(또는 운동 판 없이 손으로 체크한 날)만. 운동 중에는 묻지 않는다(2026-12-08 점검 12) */}
      {data.done || (!data.resume && doneCount > 0) ? <NoteView note={data.note} anyDone today={data.today} c={c} a={a} /> : null}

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
  error,
}: {
  /** 이 줄에서 난 실패(체크 · 빼기 · 별) — 줄 밑에 */
  error: string | null;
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
  /* 좁은 창 · 큰 글씨 — 사진을 줄이고 이름을 더 감는다(320pt 에서 이름 칸이 100pt 남짓이었다) */
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 360 || fontScale >= 1.3;
  const sq = narrow ? st.sqSmall : st.sq;
  return (
    <SwipeRow
      actions={[
        { label: r.favorite ? '즐겨찾기 해제' : '즐겨찾기', color: '#ff9500', onPress: onStar },
        ...(onRemove ? [{ label: '빼기', color: '#ff3b30', onPress: onRemove }] : []),
      ]}
    >
      <View>
        <View style={[st.row2, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          {/* 읽어 줄 때 처방 · 완료도 — 이름만 읽어 무엇을 얼마나 하는지, 했는지를 몰랐다(최종 검토 B16) */}
          <Press
            accessibilityRole="button"
            accessibilityLabel={[r.title, r.done ? '완료' : r.progress ? `${r.progress.setNos.length}/${r.progress.target}세트` : null, r.prescription, last ? `지난번 ${last}` : null].filter(Boolean).join(', ')}
            accessibilityHint="영상과 설명을 열어요"
            onPress={onOpen}
            style={[st.rowMain, narrow && { gap: 10 }]}
          >
            <View>
              {r.thumbUrl ? (
                <Thumb uri={r.thumbUrl} style={[sq, { backgroundColor: c.line }]} />
              ) : (
                <View style={[sq, { backgroundColor: withAlpha(c.ink, 0.05), alignItems: 'center', justifyContent: 'center' }]}>
                  <Icon name="dumbbell" size={22} color={c.muted} />
                </View>
              )}
              <View pointerEvents="none" style={[st.sqRim, sq, { boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.1)}` }]} />
              {r.done ? (
                <View style={[st.doneDot, { backgroundColor: SKY.top, borderColor: c.card }]}>
                  <Icon name="check" size={12} color="#ffffff" strokeWidth={3.2} />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text numberOfLines={narrow ? 4 : 2} lineBreakStrategyIOS="hangul-word" style={[st.name, { color: c.ink }]}>
                {r.title}
              </Text>
              {r.progress && r.progress.setNos.length > 0 && !r.done ? (
                <Text style={[s.small, { color: c.link }]}>{r.progress.setNos.length}/{r.progress.target}세트 진행</Text>
              ) : null}
              {r.prescription ? (
                <Text lineBreakStrategyIOS="hangul-word" style={[st.rx, { color: withAlpha(c.ink, 0.86) }]}>
                  {r.prescription}
                </Text>
              ) : null}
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
        {error ? (
          <Text accessibilityLiveRegion="polite" style={[s.small, st.rowError, { color: c.danger }]}>
            {error}
          </Text>
        ) : null}
      </View>
    </SwipeRow>
  );
}

/*
 * ⋯ 메뉴 창이 다 내려간 뒤에 교체 창을 연다 — 내려가는 중에 다른 창을 띄우면 iOS 가 그 창을 못 띄워 '교체'를 눌러도 아무 일이 없었다(2026-12-09 김민).
 * shell/menu-button.tsx 와 같은 까닭
 */
const MENU_GONE_MS = 400;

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
  const level = value != null ? trainingEffortLevel(value) : null;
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
      </View>
      <Text style={[s.smallBold, { color: c.ink }]}>운동 강도 · {value == null ? '아직 안 골랐어요' : `${value} / 10`}</Text>
      {/* 다섯 칸씩 두 줄(1~5 · 6~10) — 열 칸 한 줄은 칸이 20pt 남짓이라 누르기 어려웠다. 뜻은 밑 한 줄이 고른 칸만 말한다 */}
      <View style={{ gap: 6 }}>
        {[1, 6].map((from) => (
          <View key={from} style={st.levels}>
            {Array.from({ length: 5 }, (_, i) => from + i).map((n) => (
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
                <Text style={[st.levelNum, { color: value === n ? c.onAction : c.ink }]}>{n}</Text>
              </Press>
            ))}
          </View>
        ))}
      </View>
      {/* 고른 칸의 기준 한 줄 '이름 · 뜻'(운동 완료 화면과 같다) — 고른 뒤에만 */}
      {level ? <Text style={[s.small, { color: c.muted }]}>{`${level.label} · ${level.detail}`}</Text> : null}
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
      {saved ? (
        <Press accessibilityRole="button" accessibilityLabel="취소" onPress={() => setEditing(false)} style={st.cancel}>
          <Text style={[s.bodyBold, { color: c.muted }]}>취소</Text>
        </Press>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  stat: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  line: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineCard: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  lineBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  cancel: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  hero: { borderRadius: RADIUS.card, padding: 20, gap: 14 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  heroBar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heroBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  remake: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 14, borderRadius: 22 },
  remakeText: { fontSize: 13, fontWeight: '700' },
  section: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, marginHorizontal: 2 },
  sectionCount: { fontSize: 15, fontWeight: '600' },
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row2: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingVertical: 12 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 },
  sq: { width: 64, height: 64, borderRadius: 16 },
  sqSmall: { width: 48, height: 48, borderRadius: 12 },
  sqRim: { position: 'absolute', top: 0, left: 0 },
  rowError: { paddingLeft: 14, paddingRight: 14, paddingBottom: 10, marginTop: -4 },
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
  levels: { flexDirection: 'row', gap: 6 },
  level: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  /* 운동 완료 화면(workout-done.tsx chipText)과 같은 글자 */
  levelNum: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  input: { minHeight: 80, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, textAlignVertical: 'top' },
});
