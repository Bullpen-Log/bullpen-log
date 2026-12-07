import { ActionButton } from '~/shell/action-button';
import { HomeCardLight } from '~/shell/home-card-light';
import { LockCover } from '~/shell/locked';
import { canOpen, useRelease } from '~/shell/release';
import * as Haptics from 'expo-haptics';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CardAction, ProgramShelf, TrainingCard } from '@/lib/report/training-home-data';
import { ThrowNoteCard } from '~/mechanics/parts';
import type { TrainingPart } from '@/lib/training-part';
import { rpc, RpcError } from '~/lib/rpc';
import { cacheEpoch, cacheGet, cacheSet } from '~/lib/store';
import { useWeightUnit } from '~/lib/weight-unit';
import { volumeIn } from '@/lib/workout/summarize';
import { SURFACE, RADIUS, SPACE, TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { fromApp, openCheckin } from '~/shell/web-nav';
import { recordsHref } from '~/records/intent';
import { READABLE } from '~/lib/layout';
import { useFocusRefresh, useOnTabActive, useRetapTop } from '~/shell/tab-pager';
import { PageHead } from '~/shell/heading';
import { MenuButton } from '~/shell/menu-button';
import { Icon, type IconName } from '~/shell/icon';
import { Pulse } from '~/shell/motion';
import { Press } from '~/shell/press';
import { ProgramCards } from './program-cards';
import { animateNext, KindIcon, SKY, SkyButton, TodayStart, type KindKey } from './today-start';
import { RecoveryNotice } from '~/workout/recovery-notice';

/**
 * 트레이닝 탭 첫 화면(앱 화면) — 2026-10-29 확정 디자인: 오늘 트레이닝(상태마다 주 단추 하나) → 암케어 · 메커니즘 작은 카드 둘 →
 * 프로그램 가로 카드 → 운동 영상. 판정은 웹 트레이닝 홈과 같은 lib/report/training-home-data.ts(app.loadAppTraining) — 상태 · 운동 수 · 분은
 * 그날 일정의 실제 값만(state · plan 칸, 옛 서버면 action · tone 으로 짐작). [시작]은 운동 화면(/workout)을 바로 밀고, 암케어 · 메카닉 따라 하기 ·
 * 각 앱의 전체 화면도 앱 화면이다. 지난날 트레이닝 기록은 기록 탭(날짜별)에서 본다 — 예전 날짜 띠 · 이번 주 한 줄은 걷었다.
 */
type Loaded = { today: string; cards: TrainingCard[]; programs?: ProgramShelf | null };
let cached: Loaded | null = null;
export const resetTrainingCache = () => {
  cached = null;
};

type TodayState = NonNullable<TrainingCard['state']>;
/** 옛 서버(state 칸 없음)의 카드 — action · tone 으로 짐작 */
const stateOf = (card: TrainingCard): TodayState =>
  card.state ??
  (card.tone === 'done' ? 'done' : card.action?.kind === 'workout' ? (card.action.resume ? 'active' : 'planned') : 'none');


export function TrainingTab({ sharedHeader = false, today, bottom, onWeb }: { sharedHeader?: boolean; today: string; bottom: number; onWeb: (href: string) => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const stackCards = Math.min(width, 760) - SPACE.side * 2 < 320 * Math.max(1, fontScale);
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
    return rpc<({ ok: true } & Loaded) | { ok: false; error: string; to?: string }>('app.loadAppTraining').then(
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
  const startWorkout = (a: Extract<CardAction, { kind: 'workout' }>) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push((a.resume ? '/workout' : `/workout?start=${a.program ? 'program' : 'daily'}`) as Href);
  };
  const act = (a: CardAction) => {
    if (a.kind === 'workout') return void startWorkout(a);
    if (a.kind === 'checkin') return openCheckin();
    /* 암케어 따라 하기는 앱 화면 — 웹(/armcare/play/<id>)을 거치면 한 번 더 읽고 넘긴다 */
    const armcare = /^\/armcare\/play\/([\w-]+)(\?.*)?$/.exec(a.href);
    if (armcare) return router.push(fromApp(`/armcare/${armcare[1]}${armcare[2] ?? ''}`) as Href);
    /* 메카닉 따라 하기도 앱 화면(앱 판 4) */
    const mech = /^\/mechanics\/play(\?.*)?$/.exec(a.href);
    if (mech) return router.push(fromApp(`/mechanics${mech[1] ?? ''}`) as Href);
    onWeb(a.href);
  };

  /* 카드를 누르면 그 앱의 전체 화면 — 모두 앱 화면이다 */
  const openPart = (app: TrainingPart) => {
    if (app === 'today') return router.push({ pathname: '/training-today' as Href as never, params: { today } });
    if (app === 'armcare') return router.push('/training-armcare' as Href);
    router.push('/training-mechanics' as Href);
  };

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

  return (
    <ScrollView
      ref={topRef}
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[{ paddingTop: inset.top + 12, paddingBottom: bottom + 24, paddingHorizontal: SPACE.side, gap: SPACE.gap }, READABLE]}
    >
      <PageHead title="트레이닝">
        {!sharedHeader && <MenuButton />}
      </PageHead>

      {error && !data ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Text style={{ color: c.danger, fontSize: 15 }}>{error}</Text>
          <ActionButton compact label="다시 불러오기" onPress={() => void load()} />
        </View>
      ) : null}
      {error && data ? <Text style={{ color: c.muted, fontSize: 13 }}>새로 받지 못했어요. 마지막으로 받은 내용이에요.</Text> : null}
      {/* EX-LOAD01-R1 — 못 보낸 세트(붙들림 · 오래됨 · 읽을 수 없음)가 있을 때만 한 줄 → 복구 화면(/workout-recovery) */}
      <RecoveryNotice />

      {todayCard ? (
        <TodayHero
          card={todayCard}
          today={day}
          onOpen={() => openPart('today')}
          onWorkout={startWorkout}
          onRecord={() => onWeb(recordsHref({ date: day, category: 'training' }))}
          onCreated={load}
          onWeb={onWeb}
        />
      ) : !error ? (
        <Pulse style={[styles.skel, { height: 236, backgroundColor: c.line }]} />
      ) : null}

      {armcare || mechanics ? (
        <View style={[styles.pair, stackCards && styles.pairStack]}>
          {/* 출시 전 베타로 잠긴 것(암케어 · 메커니즘)은 카드째 자물쇠 덮개 — 구속 측정 · ABS 와 같은 모양, 누르면 안내만(shell/locked.tsx LockCover) */}
          {armcare ? (
            <LockCover locked={!canOpen('/training-armcare', release)} label="암케어" radius={RADIUS.card} style={stackCards ? undefined : { flex: 1 }}>
              <MiniCard stacked={stackCards} card={armcare} title="암케어" glyph="shield-plus" fallback="루틴 보기" onPress={() => (armcare.action ? act(armcare.action) : openPart('armcare'))} onOpen={() => openPart('armcare')} />
            </LockCover>
          ) : null}
          {mechanics ? (
            <LockCover locked={!canOpen('/training-mechanics', release)} label="메커니즘" radius={RADIUS.card} style={stackCards ? undefined : { flex: 1 }}>
              <MiniCard stacked={stackCards} card={mechanics} title="메커니즘" glyph="focus" fallback="프로그램 보기" onPress={() => (mechanics.action ? act(mechanics.action) : openPart('mechanics'))} onOpen={() => openPart('mechanics')} />
            </LockCover>
          ) : null}
        </View>
      ) : data ? null : (
        <View style={[styles.pair, stackCards && styles.pairStack]}>
          <Pulse style={[styles.skel, { flex: stackCards ? undefined : 1, height: 132, backgroundColor: c.line }]} />
          <Pulse style={[styles.skel, { flex: stackCards ? undefined : 1, height: 132, backgroundColor: c.line }]} />
        </View>
      )}
      {/* 웹 트레이닝 홈의 드릴 공 줄과 같은 부품 — 메카닉 드릴로 던진 공을 투구 기록에 남기라는 한 줄 */}
      {fresh && mechanics?.throwNote ? <ThrowNoteCard note={mechanics.throwNote} c={c} /> : null}

      {data?.programs ? <ProgramCards shelf={data.programs} today={day} /> : null}

      {/* 영상 라이브러리 — 운동 영상 · 투구 드릴(2026-10-29 상단 메뉴 개편으로 더보기에서 옮겨 왔다 — 드릴은 트레이닝 소속) */}
      <View style={[styles.library, { backgroundColor: c.card, boxShadow: c.float }]}>
        {(
          [
            { href: '/library/training', title: '운동 영상', sub: '운동 찾기 · 즐겨찾기', icon: 'clapperboard' },
            { href: '/library/mechanics', title: '투구 드릴', sub: '메커니즘 요소별 드릴 영상', icon: 'target' },
          ] as const
        ).map((it, i) => (
          <LockCover key={it.href} locked={!canOpen(it.href, release)} label={it.title} radius={0}>
          <Press
            accessibilityRole="button"
            accessibilityLabel={`${it.title}, ${it.sub}`}
            onPress={() => router.push(it.href as Href)}
            style={[styles.video, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <View style={[styles.videoIcon, { backgroundColor: withAlpha(c.link, 0.12) }]}>
              <Icon name={it.icon} size={22} color={c.link} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[TYPE.card, { color: c.ink }]}>{it.title}</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>{it.sub}</Text>
            </View>
            <Icon name="chevron-right" size={18} color={c.muted} />
          </Press>
          </LockCover>
        ))}
      </View>
    </ScrollView>
  );
}

/**
 * 오늘 트레이닝 카드(2026-12-07 김민 시안) — 일정 없음 · 운동을 다 뺀 날은 '오늘 뭐 할까요?' 칸 넷(today-start.tsx), 그 밖은 위에 상태 · 이름 · 한 줄과
 * 오른쪽 종류 그림, 밑에 상태마다 할 일 하나: 예정 '운동 시작' + '다시 만들기'(카드가 그 자리에서 칸 넷으로) · 운동 중 진행 막대 + '이어서 하기' ·
 * 마침 시간 · 세트 · 볼륨 칸 + 오른쪽 위 '기록 ›' · 쉬는 날 까닭 한 줄 + '일정 보기' · 프로그램 날 세션 칸 막대 + '운동 시작'.
 */
function TodayHero({
  card,
  today,
  onOpen,
  onWorkout,
  onRecord,
  onCreated,
  onWeb,
}: {
  card: TrainingCard;
  today: string;
  onOpen: () => void;
  onWorkout: (a: Extract<CardAction, { kind: 'workout' }>) => void;
  /** '기록'(마친 운동 읽기) — 기록 탭 그날 · 트레이닝으로(PITCH-RECORDS-MINIMAL01 R2) */
  onRecord: () => void;
  /** 오늘 뭐 할까요?에서 운동을 만든 뒤 — 탭을 다시 받는다 */
  onCreated: () => Promise<void> | void;
  onWeb: (href: string) => void;
}) {
  const c = usePalette();
  const unit = useWeightUnit();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 360 || fontScale >= 1.3;
  const state = stateOf(card);
  const [remake, setRemake] = useState(false);
  const plan = card.plan;
  const workout = card.action?.kind === 'workout' ? card.action : null;
  const program = card.steps != null;
  const kind: KindKey = state === 'rest' ? 'r' : card.kind === 'recovery' ? 'r' : card.kind === 'power' ? 'p' : 'w';

  /* 일정 없음 · 다시 만들기 — 칸 넷. 다시 만들기는 '취소'로 원래 카드로 */
  if (state === 'none' || (remake && state === 'planned'))
    return (
      <View style={[styles.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <HomeCardLight c={c} radius={RADIUS.card} />
        <TodayStart
          today={today}
          onCreated={async () => {
            setRemake(false);
            await onCreated();
          }}
          onWeb={onWeb}
          onCancel={
            remake
              ? () => {
                  animateNext();
                  setRemake(false);
                }
              : undefined
          }
        />
      </View>
    );

  const title = state === 'rest' && !program ? '오늘은 쉬어요' : (plan?.title ?? '오늘 운동');
  const progress = state === 'active' ? card.progress : null;
  const facts =
    card.tone === 'warn' || state === 'rest'
      ? card.status
      : progress
        ? `${progress.done} / ${progress.total}종목 · ${progress.minutes}분째`
        : plan
          ? (plan.sub ?? [plan.count != null ? `${plan.count}종목` : null, plan.minutes ? `약 ${plan.minutes}분` : null].filter(Boolean).join(' · ')) || null
          : null;
  const label =
    state === 'done' ? '오늘 완료' : state === 'active' ? '운동 중' : state === 'rest' ? '쉬는 날' : program ? '근력 프로그램' : '운동 예정';
  const labelColor = state === 'done' ? c.ok : c.muted;
  const stats = state === 'done' ? card.stats : null;

  return (
    <View style={[styles.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <HomeCardLight c={c} radius={RADIUS.card} />
      {/* 머리는 나란한 두 단추 — '기록'을 머리 단추 안에 넣으면 VoiceOver 가 안쪽 단추에 닿지 못한다 */}
      <View style={styles.heroHead}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`오늘 트레이닝, ${label}, ${title}${facts ? `. ${facts}` : ''}`}
          onPress={onOpen}
          style={{ flex: 1, minWidth: 0 }}
        >
          <View style={styles.heroLabel}>
            {state === 'done' ? <Icon name="check" size={14} color={c.ok} strokeWidth={3} /> : null}
            {state === 'active' ? <View style={[styles.liveDot, { backgroundColor: c.ok, boxShadow: `0 0 0 3px ${withAlpha(c.ok, 0.2)}` }]} /> : null}
            <Text style={[styles.heroLabelText, { color: labelColor }]}>{label}</Text>
          </View>
          <Text style={[styles.heroTitle, { color: c.ink }]} numberOfLines={narrow ? 2 : 1} adjustsFontSizeToFit={!narrow}>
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
        ) : (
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

      {card.steps && state !== 'done' ? <StepBar index={card.steps.index} total={card.steps.total} /> : null}

      {progress ? (
        <View style={[styles.bar, { backgroundColor: c.page }]}>
          <View style={[styles.barFill, { width: `${Math.round((100 * progress.done) / Math.max(1, progress.total))}%`, backgroundColor: SKY.top }]} />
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
        <>
          <SkyButton label="운동 시작" play onPress={() => onWorkout(workout)} />
          {!program ? (
            <Press accessibilityRole="button" onPress={() => {
                animateNext();
                setRemake(true);
              }}
              style={styles.linkRow}
            >
              <Text style={[styles.linkText, { color: c.link }]}>다시 만들기</Text>
            </Press>
          ) : null}
        </>
      ) : state === 'active' && workout ? (
        <SkyButton label="이어서 하기" play onPress={() => onWorkout(workout)} />
      ) : state === 'rest' || (state !== 'done' && !workout) ? (
        <Press accessibilityRole="button" onPress={onOpen} style={styles.linkRow}>
          <Text style={[styles.linkText, { color: c.link }]}>일정 보기</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 마친 날 숫자 칸 — 숫자는 세 칸 모두 같은 높이(가운데), 이름은 볼륨만 칸 아래쪽에 작게 */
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

/** 암케어 · 메커니즘 — 이름 · 그림 칩, 오늘 할 것 한 줄(서버 글 그대로), 밑에 누르면 할 일. 카드 전체가 그 한 일이다 */
function MiniCard({
  stacked,
  card,
  title,
  glyph,
  fallback,
  onPress,
  onOpen,
}: {
  stacked: boolean;
  card: TrainingCard;
  title: string;
  glyph: IconName;
  fallback: string;
  onPress: () => void;
  onOpen: () => void;
}) {
  const c = usePalette();
  const label = card.action ? (card.action.kind === 'workout' ? '시작' : card.action.label) : fallback;
  const tone = card.tone === 'warn' ? c.warn : card.tone === 'done' ? c.ok : c.ink;
  return (
    <Press
      card
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${card.status}. ${label}`}
      accessibilityActions={[{ name: 'longpress', label: `${title} 전체 보기` }]}
      onAccessibilityAction={onOpen}
      onPress={onPress}
      onLongPress={onOpen}
      style={[stacked ? styles.miniStack : styles.mini, { backgroundColor: c.card, boxShadow: c.float }]}
    >
      <HomeCardLight c={c} radius={RADIUS.card} />
      <View style={styles.miniHead}>
        <Text style={[TYPE.card, { color: c.ink, flex: 1 }]}>{title}</Text>
        <View style={[styles.miniIcon, { backgroundColor: withAlpha(c.link, 0.12) }]}>
          <Icon name={glyph} size={17} color={c.link} />
        </View>
      </View>
      <Text style={[TYPE.buttonCompact, { color: tone }, card.tone === 'warn' && [styles.warning, { backgroundColor: c.warnBg }]]}>
        {card.tone === 'done' ? '✓ ' : ''}
        {card.status}
      </Text>
      <View style={styles.miniFoot}>
        <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
          {label}
        </Text>
        <Icon name="chevron-right" size={15} color={c.muted} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  skel: { borderRadius: 24 },
  hero: { ...SURFACE.card, gap: SPACE.gap },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  recordPill: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 36, paddingHorizontal: 13, borderRadius: 18 },
  recordText: { fontSize: 13, fontWeight: '700' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  steps: { flexDirection: 'row', gap: 3 },
  step: { flex: 1, height: 5, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, height: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  statValue: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4 },
  statUnit: { fontSize: 12, fontWeight: '600' },
  statCaption: { position: 'absolute', left: 0, right: 0, bottom: 6, textAlign: 'center', fontSize: 10, fontWeight: '700' },
  linkRow: { minHeight: 40, alignItems: 'center', justifyContent: 'center', marginTop: -4 },
  linkText: { fontSize: 14, fontWeight: '600' },
  pairStack: { flexDirection: 'column' },
  badge: { position: 'absolute', right: 2, bottom: 2, width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  miniStack: { minHeight: 132, borderRadius: RADIUS.card, padding: 16, gap: 8 },
  mini: { flex: 1, minWidth: 0, minHeight: 132, borderRadius: RADIUS.card, padding: 16, gap: 8 },
  warning: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 },
  miniHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  miniFoot: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto', minHeight: 24 },
  library: { borderRadius: RADIUS.card },
  video: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 76 },
  videoIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

