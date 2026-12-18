import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import { HomeCardLight } from '~/shell/home-card-light';
import { LockCover } from '~/shell/locked';
import { canOpen, useRelease } from '~/shell/release';
import * as Haptics from 'expo-haptics';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { toast } from '~/shell/toast';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CardAction, ProgramRowCard, ProgramShelf, TrainingCard } from '@/lib/report/training-home-data';
import { ThrowNoteCard } from '~/mechanics/parts';
import type { TrainingPart } from '@/lib/training-part';
import { rpc, RpcError } from '~/lib/rpc';
import { cacheEpoch, cacheGet, cacheSet } from '~/lib/store';
import { useWeightUnit } from '~/lib/weight-unit';
import { volumeIn } from '@/lib/workout/summarize';
import { SURFACE, RADIUS, SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { recordsHref } from '~/records/intent';
import { READABLE } from '~/lib/layout';
import { useFocusRefresh, useOnTabActive, useRetapTop } from '~/shell/tab-pager';
import { PageHead, ScreenName } from '~/shell/heading';
import { MenuButton } from '~/shell/menu-button';
import { Icon } from '~/shell/icon';
import { Pulse } from '~/shell/motion';
import { Press } from '~/shell/press';
import { PartRows, Ring, TodayRing, rowState } from './part-rows';
import { ArmcareInline } from './armcare-today';
import { MechanicsInline } from './mechanics-inline';
import { detailTarget, partHeadText, todayRingOf } from './switch-state';
import { TrainingSwitch, type SwitchHead } from './training-switch';
import { ProgramCards } from './program-cards';
import { CARD_MOVE, KindIcon, MoreButton, SKY, SkyButton, TodayStart, sendQueuedSets, type KindKey } from './today-start';
import { TrainingLoadButton } from './load-report';
import type { TrainingLoadReport } from '@/lib/report/training-load-report';
import { RecoveryNotice } from '~/workout/recovery-notice';

/**
 * 트레이닝 탭 첫 화면(앱 화면) — 2026-10-29 확정 디자인: 오늘 트레이닝(상태마다 주 단추 하나) → 암케어 · 메커니즘 작은 카드 둘 →
 * 프로그램 가로 카드 → 운동 영상. 판정은 웹 트레이닝 홈과 같은 lib/report/training-home-data.ts(app.loadAppTraining) — 상태 · 운동 수 · 분은
 * 그날 일정의 실제 값만(state · plan 칸, 옛 서버면 action · tone 으로 짐작). [시작]은 운동 화면(/workout)을 바로 밀고, 암케어 · 메카닉 따라 하기 ·
 * 각 앱의 전체 화면도 앱 화면이다. 지난날 트레이닝 기록은 기록 탭(날짜별)에서 본다 — 예전 날짜 띠 · 이번 주 한 줄은 걷었다.
 */
type Loaded = { loadReport?: TrainingLoadReport | null; today: string; cards: TrainingCard[]; programs?: ProgramShelf | null; program?: ProgramRowCard | null };
let cached: Loaded | null = null;
export const resetTrainingCache = () => {
  cached = null;
};

type TodayState = NonNullable<TrainingCard['state']>;
/** 옛 서버(why 칸 없음)의 안 만든 날 기본 글 — 사라진 일정의 까닭과 가른다 */
const NOT_MADE = '오늘 일정을 아직 안 만들었어요';
/** 옛 서버(state 칸 없음)의 카드 — action · tone 으로 짐작 */
const stateOf = (card: TrainingCard): TodayState =>
  card.state ??
  (card.tone === 'done' ? 'done' : card.action?.kind === 'workout' ? (card.action.resume ? 'active' : 'planned') : 'none');


export function TrainingTab({ sharedHeader = false, today, bottom, onWeb }: { sharedHeader?: boolean; today: string; bottom: number; onWeb: (href: string) => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [data, setData] = useState<Loaded | null>(() => (cached?.today === today ? cached : null));
  const [error, setError] = useState<string | null>(null);
  /* 이 화면을 연 뒤 서버에서 한 번 받았나 — 받아 둔 카드의 '드릴 공 남기기'는 이미 남긴 뒤일 수 있어, 새로 받은 뒤에만 보인다 */
  const [fresh, setFresh] = useState(false);
  /* 껍데기가 그릴 때마다 새 onWeb 을 넘긴다 — 불러오기가 그것에 묶이면 그릴 때마다 다시 받았다 */
  const onWebRef = useRef(onWeb);
  useEffect(() => {
    onWebRef.current = onWeb;
  });

  const load = useCallback(() => {
    const e = cacheEpoch();
    return rpc<({ ok: true } & Loaded) | { ok: false; error: string; to?: string }>('app.loadAppTraining', true).then(
      (r) => {
        if (e !== cacheEpoch()) return;
        if (!r.ok) {
          if (r.to) onWebRef.current(r.to);
          return setError(r.error);
        }
        cached = r;
        void cacheSet('training', r);
        setData(r);
        setFresh(true);
        setError(null);
      },
      (err: unknown) => {
        /* 로그인이 풀렸으면 다른 화면처럼 그 주소로(로그인) */
        if (err instanceof RpcError && err.code === 'redirect') return onWebRef.current(err.to ?? '/login');
        setError(err instanceof Error ? err.message : '불러오지 못했어요.');
      }
    );
  }, []);
  useEffect(() => {
    let alive = true;
    if (!cached)
      void cacheGet('training').then((v) => {
        const d = v as Loaded | null;
        if (alive && d?.today === today && !cached) setData(d);
      });
    void load();
    return () => {
      alive = false;
    };
  }, [load, today]);

  /* 탭을 옮겼다 돌아오면 새로 받는다(판이 붙어 있어 마운트로는 안 받는다) */
  useOnTabActive(() => void load());
  /* 운동 · 체크인(앱 화면)에서 돌아오면 다시 받는다 — '이어서'·'마쳤어요'가 바로 바뀌게 */
  useFocusRefresh(() => void load());

  /*
   * [시작] — 운동 화면을 바로 밀고, 판을 여는 것(서버)은 그 화면이 한다(app/workout.tsx ?start=). 워밍업 · 쉬는 날 · 웹으로 보내는 것도 거기서.
   * [이어서 하기]는 판을 새로 열지 않는다 — 운동 화면이 열린 판(가장 최근 ACTIVE)을 그대로 읽는다. 자정 전에 시작한 어제 판도 이 길로 이어진다
   * (startWorkout 은 오늘 날짜 판만 봐서 어제 판을 두고 새 판을 열었다).
   */
  /* 빨리 두 번 누르면 운동 화면이 둘 쌓였다(최종 검토 B15) — 1초 안의 두 번째 누름은 버린다 */
  const lastOpen = useRef(0);
  const startWorkout = (a: Extract<CardAction, { kind: 'workout' }>) => {
    if (Date.now() - lastOpen.current < 1000) return;
    lastOpen.current = Date.now();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push((a.resume ? '/workout' : `/workout?start=${a.program ? 'program' : 'daily'}`) as Href);
  };
  /* 카드 · 줄을 누르면 그 앱의 전체 화면 — 모두 앱 화면이다. 암케어 · 메카닉은 늘 이 화면으로 들어가 시작 · 이어하기를 안에서 한다 */
  const openPart = (app: TrainingPart) => router.push(detailTarget(app, today) as unknown as Href);

  /* 지금 탭(트레이닝)을 다시 누르면 맨 위로 */
  const topRef = useRef<ScrollViewInstance>(null);
  useRetapTop(() => topRef.current?.scrollTo({ y: 0, animated: true }));

  /* 출시 전 베타 정책 — 잠긴 카드에 자물쇠 덮개(정책이 바뀌면 다시 그린다) */
  const release = useRelease();
  const cardOf = (app: TrainingPart) => data?.cards.find((x) => x.app === app) ?? null;
  const todayCard = cardOf('today');
  const armcare = cardOf('armcare');
  const mechanics = cardOf('mechanics');
  const day = data?.today ?? today;
  /* 펼친 칸이 읽은 실제 상태(머리 줄 글) — 칸이 떨어지면(날짜 · 계정이 바뀜) 비운다 */
  const [inlineStatus, setInlineStatus] = useState<{ armcare?: string | null; mechanics?: string | null }>({});
  const setArmcareStatus = useCallback((v: string | null) => setInlineStatus((p) => (p.armcare === v ? p : { ...p, armcare: v })), []);
  const setMechanicsStatus = useCallback((v: string | null) => setInlineStatus((p) => (p.mechanics === v ? p : { ...p, mechanics: v })), []);

  return (
    <ScrollView
      ref={topRef}
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[{ paddingTop: inset.top + 12, paddingBottom: bottom + 24, paddingHorizontal: SPACE.side, gap: SPACE.gap }, READABLE]}
    >
      {sharedHeader ? (
        <ScreenName title="트레이닝" />
      ) : (
        <PageHead title="트레이닝">
          {!sharedHeader && <MenuButton />}
        </PageHead>
      )}

      {error && !data ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Text style={{ color: c.danger, fontSize: 15 }}>{error}</Text>
          <ActionButton compact label="다시 불러오기" onPress={() => void load()} />
        </View>
      ) : null}
      {error && data ? <Text style={{ color: c.muted, fontSize: 13 }}>새로 받지 못했어요. 마지막으로 받은 내용이에요.</Text> : null}
      {/* EX-LOAD01-R1 — 못 보낸 세트(붙들림 · 오래됨 · 읽을 수 없음)가 있을 때만 한 줄 → 복구 화면(/workout-recovery) */}
      <RecoveryNotice />

      {/*
       * 오늘 운동 · 암케어 · 투구 레슨 펼치기 판(TRAINING-SWITCH-1218) — 하나만 펼치고, 머리 줄은 늘 그 상세 화면으로. 출시 전 베타로 잠긴 칸은
       * 자물쇠 덮개(LockCover) — 펼치지 않는다
       */}
      {data ? (
        <TrainingSwitch
          day={day}
          locks={{ today: false, armcare: !canOpen('/training-armcare', release), mechanics: !canOpen('/training-mechanics', release) }}
          heads={{
            today: todayHead(todayCard),
            armcare: partHead('armcare', armcare, inlineStatus.armcare ?? null),
            mechanics: partHead('mechanics', mechanics, inlineStatus.mechanics ?? null),
          }}
          onDetail={openPart}
          panels={{
            today: () =>
              todayCard ? (
                <TodayHero
                  bare
                  card={todayCard}
                  loadButton={<TrainingLoadButton report={data?.today === today && !error ? data.loadReport : null} refresh={load} />}
                  today={day}
                  onOpen={() => openPart('today')}
                  onWorkout={startWorkout}
                  onRecord={() => onWeb(recordsHref({ date: day, category: 'training' }))}
                  onReview={() => topRef.current?.scrollTo({ y: 0, animated: false })}
                  onCreated={async () => {
                    await load();
                    topRef.current?.scrollTo({ y: 0, animated: false });
                  }}
                  onWeb={onWeb}
                />
              ) : null,
            armcare: () => <ArmcareInline day={day} onChanged={() => void load()} onStatus={setArmcareStatus} />,
            mechanics: () => (
              <MechanicsInline day={day} openDetail={() => openPart('mechanics')} onChanged={() => void load()} onStatus={setMechanicsStatus} />
            ),
          }}
        />
      ) : !error ? (
        <Pulse style={[styles.skel, { height: 236, backgroundColor: c.line }]} />
      ) : null}

      {/* 판이 펼쳐지고 접힐 때 밑의 카드들이 같은 움직임으로 따라 내려간다(today-start CARD_MOVE) */}
      <Animated.View layout={CARD_MOVE} style={{ gap: SPACE.gap }}>
      {data?.program ? (
        /* 근력 프로그램 줄은 진행 중일 때만(2026-12-14) — 암케어 · 투구 레슨은 위 펼치기 판으로 옮겼다 */
        <PartRows
          armcare={null}
          mechanics={null}
          program={data.program}
          programInCard={todayCard?.state === 'active' && todayCard.action?.kind === 'workout' && todayCard.action.program}
          onProgram={(p, start) =>
            start
              ? startWorkout({ kind: 'workout', program: true, resume: p.state === 'active' })
              : router.push(`/training/program/${p.id}` as Href)
          }
          lockArmcare={false}
          lockMechanics={false}
          onOpen={openPart}
        />
      ) : null}
      {/* 웹 트레이닝 홈의 드릴 공 줄과 같은 부품 — 메카닉 드릴로 던진 공을 투구 기록에 남기라는 한 줄 */}
      {fresh && mechanics?.throwNote ? <ThrowNoteCard note={mechanics.throwNote} c={c} /> : null}

      {data?.programs ? <ProgramCards key={data.programs.activeId} shelf={data.programs} today={day} /> : null}

      {/* 영상 라이브러리 — 운동 영상 · 투구 드릴(2026-10-29 상단 메뉴 개편으로 더보기에서 옮겨 왔다 — 드릴은 트레이닝 소속) */}
      <View style={[styles.library, { backgroundColor: c.card, boxShadow: c.float }]}>
        {(
          [
            { href: '/library/training', title: '운동 영상', icon: 'clapperboard' },
            { href: '/library/mechanics', title: '투구 드릴', icon: 'target' },
            { href: '/training/settings', title: '트레이닝 설정', icon: 'settings' },
          ] as const
        ).map((it, i) => (
          <LockCover key={it.href} locked={!canOpen(it.href, release)} label={it.title} radius={0}>
          <Press
            accessibilityRole="button"
            accessibilityLabel={it.title}
            onPress={() => router.push(it.href as Href)}
            style={[styles.video, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <View style={[styles.videoIcon, { backgroundColor: withAlpha(c.link, 0.12) }]}>
              <Icon name={it.icon} size={18} color={c.link} />
            </View>
            <Text style={[styles.videoTitle, { color: c.ink }]}>{it.title}</Text>
            <Icon name="chevron-right" size={16} color={c.muted} />
          </Press>
          </LockCover>
        ))}
      </View>
      </Animated.View>
    </ScrollView>
  );
}

/* ------------------------- 펼치기 판 머리 줄(TRAINING-SWITCH-1218) ------------------------- */

const kindOfCard = (card: TrainingCard): KindKey => {
  const state = stateOf(card);
  return state === 'rest' || card.kind === 'recovery' ? 'r' : card.kind === 'power' ? 'p' : 'w';
};
/**
 * 오늘 운동 머리 — 상태는 그날 일정의 실제 값(stateOf)만. 링은 암케어 · 투구 레슨과 같은 그림(종목 수 — switch-state todayRingOf),
 * 읽어 주는 글에는 실제 마친 종목 수(ringText)
 */
function todayHead(card: TrainingCard | null): SwitchHead {
  const state = card ? stateOf(card) : null;
  const ring = todayRingOf(state, card?.plan, card?.progress);
  const icon = <TodayRing k={card ? kindOfCard(card) : 'w'} {...ring} />;
  const ringText = state === 'active' && ring.total > 0 ? `${ring.total}종목 중 ${ring.done}종목 마침` : undefined;
  if (!card || !state) return { name: '오늘 운동', status: '운동 구성', sub: '맞춤 · 웨이트 · 파워 · 회복', icon };
  const program = card.steps != null;
  const status =
    state === 'done' ? '오늘 완료' : state === 'active' ? '운동 중' : state === 'rest' ? '쉬는 날' : state === 'none' ? '운동 구성' : program ? '근력 프로그램' : '운동 예정';
  const title = state === 'rest' && !program ? '오늘은 쉬어요' : card.plan?.title ?? null;
  const sub = state === 'none' ? '맞춤 · 웨이트 · 파워 · 회복' : title ? `${status} · ${title}` : status;
  return { name: '오늘 운동', status, sub, icon, count: ringText };
}
/**
 * 암케어 · 투구 레슨 머리 — 링은 오늘 할 것의 칸 · 마친 수(예전 두 줄 카드와 같은 그림 · 같은 판정). 글은 펼친 칸이 읽은 실제 상태(override)가
 * 먼저(R2 — 만든 뒤 '아직 안 만든' 글 · 장비가 빠졌는데 '준비 완료'가 보였다)
 */
function partHead(kind: 'armcare' | 'mechanics', card: TrainingCard | null, override: string | null): SwitchHead {
  const name = kind === 'armcare' ? '암케어' : '투구 레슨';
  const rs = card ? rowState(card) : null;
  const text = partHeadText(kind, rs ? { done: rs.done, note: rs.note, hasRow: rs.row != null } : null, override);
  const icon = <Ring kind={kind} total={rs?.row?.total ?? 1} done={rs?.row ? rs.row.done : rs?.done ? 1 : 0} />;
  const count = rs?.row && !rs.done ? `${rs.row.total}개 중 ${rs.row.done}개 마침` : undefined;
  return { name, ...text, icon, count };
}

/**
 * 오늘 트레이닝 카드(2026-12-07 김민 시안) — 일정 없음 · 운동을 다 뺀 날은 '오늘 뭐 할까요?' 칸 넷(today-start.tsx), 그 밖은 위에 상태 · 이름 · 한 줄과
 * 오른쪽 종류 그림, 밑에 상태마다 할 일 하나: 예정 '운동 시작' + '다시 만들기'(카드가 그 자리에서 칸 넷으로) · 운동 중 진행 막대 + '이어서 하기' ·
 * 마침 시간 · 세트 · 볼륨 칸 + 오른쪽 위 '기록 ›' · 쉬는 날 까닭 한 줄 + '일정 보기' · 프로그램 날 세션 칸 막대 + '운동 시작'.
 */
function TodayHero({
  loadButton,
  card,
  today,
  onOpen,
  onWorkout,
  onRecord,
  onCreated,
  onReview,
  onWeb,
  bare = false,
}: {
  /** 펼치기 판 안 — 카드 테두리 · 상태 글(머리 줄에 있다) · 종류 그림 칸을 뺀다 */
  bare?: boolean;
  loadButton: React.ReactNode;
  card: TrainingCard;
  today: string;
  onOpen: () => void;
  onWorkout: (a: Extract<CardAction, { kind: 'workout' }>) => void;
  /** '기록'(마친 운동 읽기) — 기록 탭 그날 · 트레이닝으로(PITCH-RECORDS-MINIMAL01 R2) */
  onRecord: () => void;
  /** 오늘 뭐 할까요?에서 운동을 만든 뒤 — 탭을 다시 받는다 */
  onCreated: () => Promise<void> | void;
  onReview: () => void;
  onWeb: (href: string) => void;
}) {
  const c = usePalette();
  const unit = useWeightUnit();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 360 || fontScale >= 1.3;
  const state = stateOf(card);
  const focusResult = useRef(false);
  const [remake, setRemake] = useState(false);
  /*
   * 만든 일정 지우기(2026-12-12 김민 — '오늘 운동' 화면과 같은 plan-edit.clearTodayPlan). 못 보낸 세트를 먼저 보낸다 — 서버엔 세트 0개인 판은
   * 지우기 검사(workingOutToday)가 걷어 그 세트가 붙을 곳을 잃는다(다시 만들기와 같은 가드). 지운 뒤 탭을 다시 받아 '오늘 뭐 할까요?'로
   */
  const clearing = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const clearPlan = async () => {
    if (clearing.current) return;
    clearing.current = true;
    setDeleting(true);
    try {
      if (!(await sendQueuedSets())) return toast('아직 보내지 못한 세트가 있어요. 신호가 잡힌 뒤 다시 눌러 주세요.', 'error');
      const r = await rpc<{ ok: true } | { error: string }>('plan-edit.clearTodayPlan');
      if ('error' in r) return toast(r.error, 'error');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onCreated();
    } catch {
      toast('신호가 약해 지우지 못했어요.', 'error');
    } finally {
      clearing.current = false;
      setDeleting(false);
    }
  };
  const plan = card.plan;
  const workout = card.action?.kind === 'workout' ? card.action : null;
  const program = card.steps != null;
  const kind: KindKey = kindOfCard(card);
  /* 카드 면 — 펼치기 판 안(bare)에서는 판이 면이라 테두리 없이 */
  const box = (children: React.ReactNode) =>
    bare ? (
      <View style={styles.bare}>{children}</View>
    ) : (
      <Animated.View layout={CARD_MOVE} style={[styles.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <HomeCardLight c={c} radius={RADIUS.card} bottomEdge={false} leftEdge={false} />
        {children}
      </Animated.View>
    );

  /*
   * 불러오지 못한 카드(서버 safe 의 대신 카드 — state 없이 tone 'warn') — 만들기 칸을 그리면 이미 만든 일정이 없는 줄 알고 다시 만들 수 있었다
   * (2026-12-13 점검). 까닭 한 줄과 다시 받기만.
   */
  if (!card.state && card.tone === 'warn' && !card.action)
    return box(
      <>
        {bare ? null : <Text style={[styles.heroTitle, { color: c.ink }]}>오늘 운동</Text>}
        <Text style={[styles.heroSub, styles.warning, { color: c.warn, backgroundColor: c.warnBg }]}>지금은 불러오지 못했어요.</Text>
        <SkyButton label="다시 불러오기" onPress={() => void onCreated()} />
      </>
    );

  /* 일정 없음 · 다시 만들기 — 칸 넷. 다시 만들기는 '취소'로 원래 카드로 */
  if (state === 'none' || (remake && state === 'planned')) {
    /* 만든 일정이 사라진 까닭('일정에 남은 운동이 없어요' · '오늘 일정을 다시 만들어 주세요') — 안 만든 날의 기본 글은 제목과 겹쳐 뺀다 */
    const why = state !== 'none' ? null : card.why !== undefined ? card.why : card.status !== NOT_MADE ? card.status : null;
    return box(
      <>
        {why ? <Text style={[TYPE.body, { color: c.muted }]}>{why}</Text> : null}
        <TodayStart
          loadButton={loadButton}
          today={today}
          onReview={onReview}
          onCreated={async () => {
            focusResult.current = true;
            await onCreated();
            setRemake(false);
          }}
          onWeb={onWeb}
          onCancel={
            remake
              ? () => {
                  setRemake(false);
                }
              : undefined
          }
        />
      </>
    );
  }

  const title = state === 'rest' && !program ? '오늘은 쉬어요' : (plan?.title ?? '오늘 운동');
  const active = state === 'active' ? card.progress : null;
  const progress = active?.sets ?? active;
  const breakdown = active?.sets && [
    active.sets.extra ? `추가 ${active.sets.extra}세트` : '',
    active.sets.optional ? `선택 ${active.sets.optional}세트` : '',
  ].filter(Boolean).join(' · ');
  const facts =
    card.tone === 'warn' || state === 'rest'
      ? card.status
      : progress
        ? `${active?.sets ? '계획 ' : ''}${progress.done} / ${progress.total}${active?.sets ? '세트' : '종목'} · ${active?.minutes}분째${breakdown ? `\n${breakdown}` : ''}`
        : plan
          ? (plan.sub ?? [plan.count != null ? `${plan.count}종목` : null, plan.minutes ? `약 ${plan.minutes}분` : null].filter(Boolean).join(' · ')) || null
          : null;
  const label =
    state === 'done' ? '오늘 완료' : state === 'active' ? '운동 중' : state === 'rest' ? '쉬는 날' : program ? '근력 프로그램' : '운동 예정';
  const labelColor = state === 'done' ? c.ok : c.muted;
  const stats = state === 'done' ? card.stats : null;

  return box(
    <>
      {/* 머리는 나란한 두 단추 — '기록'을 머리 단추 안에 넣으면 VoiceOver 가 안쪽 단추에 닿지 못한다. 펼치기 판 안에서는 상태 글이 판 머리 줄에 있다 */}
      <View style={{flexDirection:'row', alignItems:'center', flexWrap:'wrap', gap:6, justifyContent: bare ? 'flex-end' : 'space-between', marginBottom:-8}}>
        {bare ? null : (
          <Press onPress={onOpen} accessibilityRole="button" accessibilityLabel={label} style={{minHeight:44,justifyContent:'center',flexGrow:1}}>
            <View style={styles.heroLabel}>
              {state === 'done' ? <Icon name="check" size={14} color={c.ok} strokeWidth={3} /> : null}
              {state === 'active' ? <View style={[styles.liveDot, { backgroundColor: c.ok, boxShadow: `0 0 0 3px ${withAlpha(c.ok, 0.2)}` }]} /> : null}
              <Text style={[styles.heroLabelText, { color: labelColor }]}>{label}</Text>
            </View>
          </Press>
        )}
        {loadButton}
      </View>
      <View style={styles.heroHead}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`오늘 트레이닝, ${label}, ${title}${facts ? `. ${facts}` : ''}`}
          onPress={onOpen}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Text
            ref={(node) => {
              if (!node || !focusResult.current) return;
              focusResult.current = false;
              requestAnimationFrame(() => AccessibilityInfo.sendAccessibilityEvent(node, 'focus'));
            }}
            lineBreakStrategyIOS="hangul-word" style={[styles.heroTitle, bare && styles.bareTitle, { color: c.ink }]} numberOfLines={narrow ? undefined : 1} adjustsFontSizeToFit={!narrow}>
            {title}
          </Text>
          {facts ? (
            <Text style={[styles.heroSub, { color: c.muted }, card.tone === 'warn' && [styles.warning, { color: c.warn, backgroundColor: c.warnBg }]]}>
              {facts}
            </Text>
          ) : null}
        </Press>
        {state === 'done' ? (
          <Press
            accessibilityRole="button"
            accessibilityLabel="운동 기록 보기"
            onPress={onRecord}
            style={[styles.recordPill, { backgroundColor: withAlpha(c.link, 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(c.link, 0.25)}` }]}
          >
            <Text style={[styles.recordText, { color: c.link }]}>기록</Text>
            <Icon name="chevron-right" size={13} color={c.link} strokeWidth={2.6} />
          </Press>
        ) : fontScale >= 1.6 || bare ? null : (
          <Press
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            onPress={onOpen}
            style={[styles.kindTile, { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` }]}
          >
            <KindIcon k={kind} size={34} />
          </Press>
        )}
      </View>

      {state === 'planned' && plan?.notice ? (
        <Text accessibilityLiveRegion="polite" style={[styles.heroSub, { color: c.warn, marginBottom: 12 }]}>{plan.notice}</Text>
      ) : null}

      {card.steps && state !== 'done' ? <StepBar index={card.steps.index} total={card.steps.total} /> : null}

      {progress ? (
        <View style={[styles.bar, { backgroundColor: c.page }]}>
          <View style={[styles.barFill, { width: `${Math.floor((100 * progress.done) / Math.max(1, progress.total))}%`, backgroundColor: SKY.top }]} />
        </View>
      ) : null}

      {stats ? (
        <View style={styles.stats}>
          <Stat c={c} value={String(stats.minutes)} unit="분" />
          <Stat c={c} value={String(stats.sets)} unit="세트" />
          {/* 볼륨은 잰 무게가 있는 날만(회복 · 맨몸 날은 0) — 단위만으로 알기 어려워 이 칸만 밑에 이름. 설정 무게 단위로(저장은 kg) */}
          {stats.volumeKg > 0 ? <Stat c={c} value={Math.round(volumeIn(stats.volumeKg, unit)).toLocaleString('ko-KR')} unit={unit} caption="볼륨" /> : null}
        </View>
      ) : null}

      {state === 'planned' && workout ? (
        <View style={styles.startRow}>
          <SkyButton style={{ flex: 1 }} label="운동 시작" play onPress={() => onWorkout(workout)} />
          {/* 다시 만들기 · 삭제는 ⋯ 하나로(2026-12-12 김민 — 글자 단추 둘이 시작 단추 밑에서 너무 컸다). 프로그램 날은 둘 다 없다 */}
          {!program ? (
            <MoreButton
              label="일정 다시 만들기 · 삭제"
              disabled={deleting}
              items={[
                { label: '다시 만들기', onPress: () => setRemake(true) },
                { label: '일정 삭제', onPress: () => showAppAlert('오늘 일정을 삭제할까요?', '완료 체크는 남아요.', [
                  { text: '취소', style: 'cancel' },
                  { text: '삭제', style: 'destructive', onPress: () => void clearPlan() },
                ]), danger: true },
              ]}
            />
          ) : null}
        </View>
      ) : state === 'active' && workout ? (
        <SkyButton label="이어서 하기" play onPress={() => onWorkout(workout)} />
      ) : state === 'rest' || (state !== 'done' && !workout) ? (
        <Press accessibilityRole="button" onPress={onOpen} style={styles.linkRow}>
          <Text style={[styles.linkText, { color: c.link }]}>일정 보기</Text>
        </Press>
      ) : null}
    </>
  );
}

/** 마친 날 숫자 칸 — 숫자는 가운데, 이름은 볼륨만 숫자 밑에 작게(큰 글씨에서 숫자와 겹치지 않게 칸이 늘어난다) */
function Stat({ c, value, unit, caption }: { c: Palette; value: string; unit: string; caption?: string }) {
  return (
    <View style={[styles.stat, { backgroundColor: withAlpha(c.ink, 0.035), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.06)}` }]}>
      <Text style={[styles.statValue, { color: c.ink }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        <Text style={[styles.statUnit, { color: c.muted }]}> {unit}</Text>
      </Text>
      {caption ? <Text style={[styles.statCaption, { color: c.muted }]}>{caption}</Text> : null}
    </View>
  );
}

/** 근력 프로그램 세션 칸 — 마친 세션은 하늘, 남은 것은 옅게. 칸이 많으면(24 넘게) 한 줄 막대로 */
function StepBar({ index, total }: { index: number; total: number }) {
  const c = usePalette();
  const done = Math.max(0, Math.min(total, index - 1));
  if (total > 24)
    return (
      <View style={[styles.bar, { backgroundColor: c.page }]}>
        <View style={[styles.barFill, { width: `${Math.round((100 * done) / total)}%`, backgroundColor: SKY.top }]} />
      </View>
    );
  return (
    <View style={styles.steps} accessibilityLabel={`${total}세션 중 ${index}번째`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.step, { backgroundColor: i < done ? SKY.top : i === done ? withAlpha(SKY.top, 0.45) : withAlpha(c.ink, 0.08) }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skel: { borderRadius: 24 },
  /* overflow hidden — 접을 때 사라지는 칸이 줄어드는 카드 밖(밑 카드 위)에 잔상으로 남지 않게 카드 테두리에서 잘린다. 바깥 그림자는 그대로 그려진다 */
  hero: { ...SURFACE.card, gap: SPACE.gap, overflow: 'hidden' },
  bare: { gap: SPACE.gap },
  bareTitle: { fontSize: 20, letterSpacing: -0.4, marginTop: 0 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  recordPill: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 44, paddingHorizontal: 14, borderRadius: 22 },
  recordText: { fontSize: 13, fontWeight: '700' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  steps: { flexDirection: 'row', gap: 3 },
  step: { flex: 1, height: 5, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, minHeight: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8 },
  statValue: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4 },
  statUnit: { fontSize: 12, fontWeight: '600' },
  statCaption: { textAlign: 'center', fontSize: 10, fontWeight: '700', marginTop: 1 },
  linkRow: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: -4 },
  linkText: { fontSize: 14, fontWeight: '600' },
  startRow: { flexDirection: 'row', gap: 8 },
  warning: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 },
  library: { borderRadius: RADIUS.card },
  video: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56 },
  videoIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  videoTitle: { flex: 1, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
});

