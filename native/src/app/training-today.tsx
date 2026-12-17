import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import * as Haptics from 'expo-haptics';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { toast } from '~/shell/toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toDateKey } from '@/lib/pitch-stats';
import type { TrainingToday } from '@/lib/report/training-today-data';
import { leave } from '~/mechanics/parts';
import { rpc, RpcError } from '~/lib/rpc';
import { REST_DAY } from '~/training/rest-day';
import { cacheEpoch, cacheGet, cacheSet } from '~/lib/store';
import { usePalette } from '~/lib/ui';
import { useWebNav, openCheckin } from '~/shell/web-nav';
import { Card, s, type TodayActions } from '~/training/today/parts';
import { DoneView, HaltedCard, MakeCard, NoticeBand, OutingRow, PlanBody } from '~/training/today/plan';
import { ProgramCardView, ProgramDoneView } from '~/training/today/program';
import { ProgramStartView } from '~/training/today/program-start';
import { READABLE, READABLE_WIDE, columnCell, columnRow, useColumns } from '~/lib/layout';
import { Icon } from '~/shell/icon';
import { Segmented } from '~/shell/heading';
import { useRememberPart } from '~/training/remember';
import { CoachNote } from '~/coach/note';
import { SkyButton, sendQueuedSets } from '~/training/today-start';
import { DockRowSlot, useDockBottom } from '~/coach/dock-room';

/**
 * 트레이닝 '운동' 앱 화면 — 웹 /training(기본 칸, app/(app)/training/training-page.tsx)을 옮겼다. 앱 트레이닝 탭(native/src/training/tab.tsx)의 운동
 * 카드에서 들어온다. 무엇을 그릴지는 웹과 같은 곳에서 읽는다(app/actions/app-training.ts → lib/report/training-today-data.ts).
 *
 * 웹과 같은 차례: 근력 프로그램 카드 → 프로그램 결과 → 상태 바뀜 띠 → 완료 카드 · [운동 시작] → 프로그램 고르기 → 다음 등판 → 일정 자리(멈춤 ·
 * 프로그램 날 한 줄 · 만들기 · 남은 것 없음 · 일정 카드와 체크 목록 · 오늘 운동 메모). 체크 · 별 · 빼기 · 메모 · 일정 만들기(자동 맞춤 ·
 * 조건 바꿔 다시 만들기) · 운동 추가 · 오늘 하고 싶은 운동 · 프로그램 고르기 · 시작 · 건너뛰기 · 그만두기 · 고정 운동 바꾸기는 웹과 같은 서버 동작을
 * 부른다(시트). 지난 날 기록은 앱 화면(/training/day/<날짜>), 트레이닝 설정은 앱 화면(/training/settings — 머리 톱니).
 *
 * [운동 시작]은 트레이닝 탭과 같은 길(판을 열면 서버가 운동 화면으로 보낸다 → 앱 운동 화면). 운동을 마치면 운동 화면이 웹을 축하 화면으로 보내고
 * 닫는데, 그 화면이 이 화면 밑에 깔리지 않게 이 화면도 같이 닫는다(useWebNav).
 */
type LoadResult = ({ ok: true } & TrainingToday) | { ok: false; to: string };

const KEY = 'training-today';
/* 메모리에 둔 마지막 값 — 로그인 세대(cacheEpoch)가 같을 때만 쓴다(로그아웃 뒤 다른 사람에게 앞사람 운동이 비치지 않게) */
let memory: { epoch: number; data: TrainingToday } | null = null;
const remembered = () => (memory?.epoch === cacheEpoch() ? memory.data : null);

/** 칸 안 카드 사이 — 본문 상자(s.content)의 gap 과 같다 */
const GAP = 16;

export default function TrainingTodayScreen() {
  useRememberPart('today');
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const dockPad = useDockBottom(Math.max(24, inset.bottom + 16));
  /* program — 트레이닝 탭 프로그램 커버에서 왔으면 그 프로그램 소개를 편 채로(training/program-cards.tsx) */
  const params = useLocalSearchParams<{ today?: string; program?: string; fromHome?: string; source?: string }>();
  const registered = params.source === 'program';
  const [choice, setChoice] = useState<'program' | 'daily'>(registered ? 'program' : 'daily');
  const fromHome = params.fromHome === '1';
  const backTitle = fromHome ? '홈' : '트레이닝';
  /* 트레이닝 탭이 서버의 오늘을 넘기면 그것(시험 계정 날짜까지), 없으면 폰의 오늘 — 받아 둔 값이 그날 것일 때만 먼저 보인다 */
  const today = typeof params.today === 'string' ? params.today : toDateKey(new Date());
  const [data, setData] = useState<TrainingToday | null>(() => (!registered && remembered()?.today === today ? remembered() : null));
  const [failed, setFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(false);
  /* 넓은 창의 두 칸(아래 본문) — 훅이라 일찍 돌려주기 전에 */
  const cols = useColumns({ ratio: [2, 3] });

  const load = useCallback((): Promise<void> => {
    const e = cacheEpoch();
    return rpc<LoadResult>('app-training.loadAppTrainingToday').then(
      (r) => {
        if (e !== cacheEpoch()) return;
        if (!r.ok) return leave(r.to);
        memory = { epoch: e, data: r };
        void cacheSet(KEY, r);
        setData(r);
        setFailed(null);
      },
      (err: unknown) => {
        if (err instanceof RpcError && err.code === 'redirect') return leave(err.to ?? '/login');
        setFailed(err instanceof RpcError && err.code === 'update' ? '앱을 업데이트해 주세요.' : '신호가 약해 운동을 불러오지 못했어요.');
      }
    );
  }, []);

  useEffect(() => {
    let alive = true;
    const e = cacheEpoch();
    if (!registered && !remembered())
      void cacheGet(KEY).then((v) => {
        const d = v as TrainingToday | null;
        if (alive && e === cacheEpoch() && d?.today === today && !remembered()) setData(d);
      });
    void load();
    return () => {
      alive = false;
    };
  }, [load, today, registered]);

  /* 운동을 마치면 운동 화면이 웹을 축하 화면(/workout/done)으로 보낸다 — 이 화면이 그 위에 남으면 축하 · 힘듦 칩이 안 보여, 돌아오면 같이 닫는다 */
  const finished = useRef(false);
  useWebNav(
    useCallback((href: string) => {
      if (href.startsWith('/workout/done')) finished.current = true;
    }, [])
  );
  /* 운동 · 체크인(앱 화면)에서 돌아오면 다시 받는다 — '이어서'·완료 카드가 바로 바뀌게 */
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (finished.current) {
        finished.current = false;
        router.back();
        return;
      }
      if (focused.current) void load();
      focused.current = true;
    }, [load])
  );

  /* [시작] — 트레이닝 탭과 같다: 판을 열면 서버가 운동 화면 · 쉬는 날 화면으로 보낸다(운동 화면이면 앱 화면, 트레이닝이면 다시 읽기, 나머지는 웹) */
  /* 상태(starting)는 다음 그리기에야 바뀌어 빨리 두 번 누르면 둘 다 지나갔다(최종 검토 B15) — 누른 그 순간 잠근다 */
  const scrollRef = useRef<ScrollViewInstance>(null);
  const startLock = useRef(false);
  const start = async (program: boolean) => {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await rpc(program ? 'program.startProgramWorkout' : 'workout.startWorkout');
      await load();
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect' && e.to) {
        if (e.to.startsWith('/workout/run')) router.push('/workout' as Href);
        /* 워밍업 창도 앱 화면으로(판 7) — 웹을 거치지 않고 */
        else if (e.to.startsWith('/workout/warmup')) router.push('/warmup' as Href);
        /* 통증을 남긴 날 — 웹 /workout/rest 와 같은 말을 알림창으로 */
        else if (e.to.startsWith('/workout/rest')) showAppAlert(REST_DAY.title, REST_DAY.body);
        else if (e.to === '/training') await load();
        else leave(e.to);
      } else toast(`운동을 열지 못했어요. ${e instanceof Error ? e.message : '신호가 약해요. 잠시 뒤 다시 눌러 주세요.'}`, 'error');
    } finally {
      /* 운동 화면으로 넘어가는 동안 한 번 더 눌러도 둘이 쌓이지 않게 잠깐 더 잠근다 */
      setTimeout(() => (startLock.current = false), 800);
      setStarting(false);
    }
  };

  /* 일정 만들기 — 웹 폼과 같은 만들기(generateTodayPlan)가 끝에 '/training' 으로 보내는 것이 '만들었어요'다 */
  const generate = async (fields: [string, string][]): Promise<string | null> => {
    /* 못 보낸 세트가 붙을 판을 지우지 않게 먼저 보낸다(최종 검토 A3 — 오늘 뭐 할까요?와 같은 가드) */
    if (!(await sendQueuedSets())) return '아직 보내지 못한 세트가 있어요. 신호가 잡혀 보내진 뒤에 다시 만들어 주세요.';
    try {
      const r = await rpc<{ ok: false; error: string } | void>('training-setup.generateAppTodayPlan', fields);
      if (r && r.ok === false) return r.error;
    } catch (e) {
      if (!(e instanceof RpcError && e.code === 'redirect')) return e instanceof Error ? e.message : '일정을 만들지 못했어요.';
      if (e.to !== '/training') {
        leave(e.to ?? '/login');
        return null;
      }
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setChoice('daily');
    await load();
    return null;
  };

  const actions: TodayActions = {
    reload: load,
    start: (program) => void start(program),
    starting,
    checkin: () => openCheckin(),
    generate,
    web: leave,
  };

  /* 왼쪽 버튼은 이 화면을 연 탭으로 돌아간다. 오른쪽은 트레이닝 설정(큰 제목 없이 — 2026-12-05 김민) */
  const header = (
    <View style={[st.bar, { paddingTop: inset.top + 4, backgroundColor: c.page }]}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={`${backTitle}으로 돌아가기`} style={({ pressed }) => [st.back, pressed && { opacity: 0.6 }]}>
        <Icon name="back" size={24} color={c.link} />
        <Text style={{ color: c.link, fontSize: 17 }}>{backTitle}</Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="트레이닝 설정"
        onPress={() => router.push('/training/settings' as Href)}
        style={({ pressed }) => [st.pill, { backgroundColor: c.chip }, pressed && { opacity: 0.6 }]}
      >
        <Icon name="settings2" size={16} color={c.link} />
        <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>설정</Text>
      </Pressable>
    </View>
  );

  if (!data) {
    return (
      <View style={[s.fill, { backgroundColor: c.page }]}>
        {header}
        <View style={[s.fill, s.centerBox]}>
          {failed ? (
            <>
              <Text style={[s.body, { color: c.ink, textAlign: 'center' }]}>{failed}</Text>
              <ActionButton
                label="다시 불러오기"
                onPress={() => {
                  setFailed(null);
                  void load();
                }}
              />
            </>
          ) : (
            <ActivityIndicator />
          )}
        </View>
      </View>
    );
  }

  const b = data.body;
  const wide = cols.two;
  const makeCard = b.kind === 'make' || b.kind === 'empty' ? (
    <MakeCard
      onReview={() => scrollRef.current?.scrollTo({ y: 0, animated: false })}
      today={data.today}
      note={b.kind === 'make' ? b.stale : b.dropped ? '몸 상태가 바뀌어 무리인 운동이 모두 빠졌어요.' : '만들어 둔 일정에 남은 운동이 없어요.'}
      c={c}
      a={actions}
    />
  ) : null;
  const both = !data.resume && b.kind === 'plan' && data.programCard?.kind === 'go' && data.programCard.canStart &&
    data.programCard.todayState === 'none' && data.screen.canStart && !data.done;
  const programSelected = both && choice === 'program';
  const startLabel = data.resume ? '이어서 하기' : programSelected ? '프로그램 시작' : both ? `${b.plan.title.replace(/^오늘은 /, '')} 시작` : '운동 시작';
  const showMakeFirst = fromHome && data.programCard?.kind !== 'go' && makeCard !== null && !data.done;

  return (
    <View style={[s.fill, { backgroundColor: c.page }]}>
      {header}
      <ScrollView ref={scrollRef} automaticallyAdjustKeyboardInsets
        style={s.fill}
        contentContainerStyle={[s.content, { paddingBottom: dockPad }, READABLE_WIDE]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        {/*
          넓은 창(아이패드 가로)이면 왼쪽 오늘 상태(프로그램 · 알림 · 시작/마침 · 등판), 오른쪽 오늘 운동 목록 · 만들기 — 시작 단추를 보면서 운동을 훑는다
          (2026-10-26 아이패드 점검). 좁으면 예전 차례 · 폭 720. 재는 상자는 늘 끝까지, View 차례는 늘 같다
        */}
        <View onLayout={cols.onLayout}>
        <View style={[columnRow(wide && !both, 20), (!wide || both) && READABLE]}>
        <View style={columnCell(wide && !both, 1, GAP)}>
        {failed ? <Text style={[s.small, { color: c.danger }]}>{failed}</Text> : null}
        {showMakeFirst && data.notice ? <NoticeBand notice={data.notice} fields={data.remakeFields} c={c} a={actions} /> : null}
        {showMakeFirst ? makeCard : null}
        <CoachNote />

        {both ? (
          <>
            <Segmented<'daily' | 'program'>
              label="시작할 운동"
              options={[{ value: 'daily', label: '오늘 운동' }, { value: 'program', label: '근력 프로그램' }]}
              value={choice}
              onChange={(value) => { if (!startLock.current && !starting) setChoice(value); }}
            />
            <Text style={[s.small, { color: c.muted }]}>첫 세트를 기록하기 전까지는 운동을 바꿀 수 있어요.</Text>
          </>
        ) : null}
        {data.programCard && (!both || programSelected) ? <ProgramCardView p={data.programCard} c={c} a={actions} both={both} /> : null}
        {data.programDone ? <ProgramDoneView result={data.programDone} c={c} /> : null}

        {!showMakeFirst && data.notice ? <NoticeBand notice={data.notice} fields={data.remakeFields} c={c} a={actions} /> : null}

        {data.done ? (
          <DoneView done={data.done} intensity={data.note.intensity} canResume={data.screen.canResume} c={c} a={actions} />
        ) : null}

        {data.programStart ? <ProgramStartView ps={data.programStart} c={c} a={{ ...actions, reload: () => { setChoice('program'); return load(); } }} initialId={typeof params.program === 'string' ? params.program : undefined} /> : null}

        {data.outing ? <OutingRow line={data.outing} c={c} a={actions} /> : null}
        </View>
        {!programSelected ? <View style={columnCell(wide && !both, 1, GAP)}>

        {b.kind === 'halted' ? (
          <HaltedCard reason={b.reason} checkin={b.checkin} c={c} a={actions} />
        ) : b.kind === 'plan' ? (
          <PlanBody plan={b.plan} data={data} c={c} a={actions} />
        ) : b.kind === 'program' ? (
          /* 프로그램 날 — 날 이름은 위 프로그램 카드가 말한다(웹과 같다). 만들어 둔 일정이 오늘 쉬는 까닭만 한 줄(없으면 일정이 말없이 사라졌다) */
          b.planResting ? (
            <Card c={c}>
              <Text style={[s.body, { color: c.muted }]}>{b.planResting}</Text>
            </Card>
          ) : null
        ) : showMakeFirst ? null : makeCard}
        </View> : null}
        </View>
        </View>
      </ScrollView>
      {!data.done && data.screen.canStart ? (
        <View style={[st.foot, { paddingBottom: Math.max(14, inset.bottom + 6), backgroundColor: c.page, boxShadow: `0 -18px 18px -6px ${c.page}` }]}>
          {/* 줄 맨 끝에 코치 칸 — 동그라미가 단추 오른쪽 끝을 덮었다(좁으면 줄 오른쪽 위, 코치를 못 쓰면 칸 없음) */}
          <View style={st.footRow}>
            <SkyButton
              key={fontScale}
              style={{ flex: 1, paddingVertical: 8 }}
              label={startLabel}
              play={fontScale < 1.6 || !both}
              busy={starting}
              onPress={() => void start(programSelected)}
            />
            <DockRowSlot left={FOOT_SIDE} right={FOOT_SIDE} gap={8} />
          </View>
        </View>
      ) : null}
    </View>
  );
}


/** 바닥 [운동 시작] 줄의 양옆 여백 — 코치 칸(DockRowSlot)도 같은 값으로 잰다 */
const FOOT_SIDE = 16;

const st = StyleSheet.create({
  foot: { paddingHorizontal: FOOT_SIDE, paddingTop: 8 },
  footRow: { flexDirection: 'row', alignItems: 'stretch' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 16, minHeight: 44 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  strip: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, minHeight: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dots: { flexDirection: 'row', gap: 2, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
