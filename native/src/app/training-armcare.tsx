import { ARMCARE_GEAR, missingGear, selectable, toggleGear } from '@/lib/armcare/gear';
import type { ArmcareChoice, ArmcareKind } from '@/lib/armcare/routine';
import { cacheEpoch } from '~/lib/store';
import { useCoachAttach } from '~/coach/attach-store';
import { workAttachOf } from '~/coach/attach-model';
import { ARMCARE_PURPOSE_TEXT } from '@/lib/pitching-content';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { toDateKey } from '@/lib/pitch-stats';
import { GuideTab, GuideSkeleton } from '~/armcare/guide';
import type { AppArmcareGuideTab, AppArmcareItem, AppArmcareTodayTab } from '@/lib/armcare/today-load';
import { checkOutbox, drainChecks, onCheckResult } from '~/armcare/outbox';
import { PainGuideButton } from '~/armcare/pain-guide-sheet';
import { sendCheck } from '~/armcare/send';
import { act, leave, offlineAs } from '~/mechanics/parts';
import { RADIUS, SPACE, SURFACE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { showAppAlert } from '~/shell/app-dialog';
import { openCheckin } from '~/shell/web-nav';
import { recordsHref } from '~/records/intent';
import { Checklist, RoutineRow, WeekDots, doneWith, openPlay, useCheckIntents } from '~/training/armcare-parts';
import { FavButton, HeadIconButton } from '~/training/fav-button';
import { ARMCARE_TONE, ArmGlyph } from '~/training/part-rows';
import { MoreButton, SkyButton } from '~/training/today-start';
import { HomeCardLight } from '~/shell/home-card-light';
import { Sheet } from '~/workout/sheets';
import { Fold, Screen, SectionHead, s, useScreenData } from '~/training/screen';
import { useRememberPart } from '~/training/remember';
import { Press } from '~/shell/press';

/**
 * 암케어(앱 화면) — 웹 /training?view=armcare(&tab=guide)(app/(app)/training/training-page.tsx 의 armcare 칸 · armcare-section.tsx)를 옮겼다.
 * 자료는 웹과 같은 함수로 모은다(app/actions/app-training-parts.ts → lib/armcare/today-load.ts). 트레이닝 탭의 암케어 카드에서 들어온다.
 *
 */
type RoutineDraft = { scope: string; picked: ArmcareKind | null; gear: string[] | null };
type DraftProps = { selection: RoutineDraft | null; onDraft: (value: RoutineDraft | null) => void };

const TABS = [
  { value: 'today', label: '루틴' },
  { value: 'guide', label: '부위별 보강' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export default function TrainingArmcareScreen() {
  useRememberPart('armcare');
  const c = usePalette();
  const params = useLocalSearchParams<{ tab?: string }>();
  // 부위별 보강으로 전환하면 TodayCard가 사라지므로 생성 전 선택은 상위 화면에서 보관한다.
  const [selection, onDraft] = useState<RoutineDraft | null>(null);
  const tab: Tab = params.tab === 'guide' ? 'guide' : 'today';
  const state = useScreenData<AppArmcareTodayTab | AppArmcareGuideTab>('app-training-parts.loadAppArmcare', tab, `training-armcare:${tab}`);
  const scroll = useRef<ScrollViewInstance>(null);
  const { load } = state;

  /*
   * 따라 하기에서 신호가 없어 폰에 남은 체크를 이어 보낸다(웹 SendPendingChecks) — 하나라도 남겼으면 다시 받아 체크가 보이게.
   * 껍데기(앱을 켤 때 · 앞에 올 때)가 보낸 것도 듣는다.
   */
  const pendingReload = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const off = onCheckResult((_p, r) => {
      if (r && typeof r === 'object' && 'error' in r) return;
      /* 여러 개를 이어 보내면 다 보낸 뒤 한 번만 */
      clearTimeout(pendingReload.current);
      pendingReload.current = setTimeout(() => void load(), 400);
    });
    return () => {
      off();
      clearTimeout(pendingReload.current);
    };
  }, [load]);

  useFocusEffect(useCallback(() => {
    void drainChecks(sendCheck, () => undefined);
  }, []));
  const refresh = async () => {
    await drainChecks(sendCheck, () => undefined);
    clearTimeout(pendingReload.current);
    await state.refresh();
  };

  const reload = useCallback(() => {
    // 직접 다시 보내기를 마쳤으면 전송 알림이 예약한 목록 조회를 대체한다.
    clearTimeout(pendingReload.current);
    return load();
  }, [load]);

  const pick = (t: Tab) => {
    router.setParams({ tab: t });
  };

  const data = state.data && state.data.tab === tab ? state.data : null;
  // 대기 중인 체크가 있으면 재전송과 목록 조회를 한 버튼에서 처리한다.
  const waiting = useCheckIntents(data?.tab === 'today' ? data.dateKey : '').size;
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <Screen
      title="암케어"
      loading={tab === 'guide' ? <GuideSkeleton c={c} /> : undefined}
      tabs={TABS}
      tab={tab}
      onTab={pick}
      state={{ ...state, data, refresh, load: refresh, failed: waiting ? null : state.failed }}
      scrollRef={scroll}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <FavButton onPress={() => router.push('/training/armcare-area?area=favorites' as Href)} c={c} />
          <HeadIconButton icon="info" label="암케어 안내" onPress={() => setGuideOpen(true)} c={c} />
        </View>
      }
    >
      <ArmcareGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} c={c} />
      {data?.tab === 'today' ? (
        <TodayTab selection={selection} onDraft={onDraft} data={data} waiting={waiting} fresh={state.fresh} failure={state.failed} reload={reload} c={c} />
      ) : data?.tab === 'guide' ? (
        <GuideTab data={data} reload={load} c={c} />
      ) : null}
    </Screen>
  );
}

/**
 * 즐겨찾기 모음 — 별을 단 암케어 운동만(2026-10-20 김민: "즐겨찾기한 운동을 빨리 찾는 입구"). 부위별 보강 칸의 자료(운동 · 별 · 내 루틴)를 쓰고,
 * 루틴 칸에서 열면 그 자료를 한 번 받는다. 별을 끄면 목록에서 빠진다.
 */
/* ----------------------------- 루틴 칸 ----------------------------- */

/** 받아 둔 값의 까닭 — 오늘 카드 · 내 루틴이 같은 글로 막는다 */
const staleText = (oldDay: boolean, failed: boolean) =>
  oldDay ? '이전 날짜의 루틴이에요. 새로 불러온 뒤 시작해요.' : failed ? '최신 상태를 확인하지 못했어요. 다시 불러온 뒤 시작해요.' : '최신 상태를 확인하는 중이에요.';

/** 오늘 루틴의 얼굴 — 바뀌면 오늘 루틴 카드를 새로 그린다(고른 단계 · 장비 · 고치는 중을 비움) */
function routineKeyOf(custom: AppArmcareTodayTab['custom']) {
  if (custom.kind !== 'routine') return custom.kind;
  if (custom.off) return 'off';
  const r = custom.routine;
  return r ? `${r.kind}:${r.items.map((it) => it.exercise.id).join(',')}` : 'none';
}

/*
 * 2026-10-30 시안 01 — 오늘 할 행동이 먼저: 오늘 루틴 카드 하나(상태마다 주 단추 하나) → 접힌 구성 → 내 루틴 → 최근 7일 → 암케어 안내.
 * 열기만으로는 읽기다 — 루틴 만들기 · 다시 만들기 · 체크는 누를 때만. 받아 둔 값(fresh 아님)이거나 다른 날 것이면 시작 · 만들기 · 체크를 막는다.
 */
function TodayTab({ data, waiting, fresh, failure, reload, c, selection, onDraft }: DraftProps & { data: AppArmcareTodayTab; waiting: number; fresh: boolean; failure: string | null; reload: () => Promise<void>; c: Palette }) {
  /* 이 폰의 오늘과 다른 날의 값(밤새 열어 둔 화면 · 어제 받아 둔 값) — 새로 받기 전에는 오늘 것으로 확정하지 않는다 */
  const oldDay = data.dateKey !== toDateKey(new Date());
  const ready = fresh && !oldDay;
  const failed = failure != null;
  const [retrying, setRetrying] = useState(false);
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const retry = async () => {
    setRetrying(true);
    setRetryNote(null);
    try {
      const result = await drainChecks(sendCheck, () => undefined);
      if (result === 'offline') setRetryNote('연결을 확인하고 다시 보내 주세요.');
      if (result === 'auth') setRetryNote('다시 로그인해 주세요.');
      if (result === 'done') await reload();
    } finally {
      setRetrying(false);
    }
  };
  const canAdd = data.routines.length < data.routineMax;
  /*
   * 내 루틴 ▶ — 서버가 체크인 전 · 쉬는 날이면 모든 루틴을 돌려보낸다(lib/armcare/play-load.ts). 예전엔 ▶ 가 켜져 있다가 웹으로 튕겼다 →
   * 미리 막고 줄 안에 까닭. 받아 둔 값(어제 것일 수 있다)이면 어제 날짜로 기록되지 않게 같이 막고 까닭은 목록 위에 한 번
   */
  const playWhy = data.custom.kind === 'checkin' ? '체크인을 남긴 뒤 시작할 수 있어요' : data.custom.kind === 'rest' ? '오늘은 쉬는 날이라 시작할 수 없어요' : null;
  return (
    <View style={{ gap: 16 }}>
      {waiting > 0 ? (
        <View style={[s.box, { backgroundColor: c.chip }]}>
          <View style={s.between}>
            <Text style={[s.small, { flex: 1, color: c.muted }]}>{waiting}개 전송 대기{failure ? ' · ' + failure : ''}</Text>
            <Press accessibilityRole="button" disabled={retrying} onPress={() => void retry()} style={[s.textBtn, { minHeight: 44 }]}>
              <Text style={[s.smallBold, { color: c.link }]}>{retrying ? '보내는 중' : '다시 보내기'}</Text>
            </Press>
          </View>
          {retryNote ? <Text style={[s.small, { color: c.muted }]}>{retryNote}</Text> : null}
        </View>
      ) : null}
      <TodayCard selection={selection} onDraft={onDraft} key={`${data.dateKey}|${routineKeyOf(data.custom)}`} data={data} ready={ready} oldDay={oldDay} failed={failed} reload={reload} c={c} />

      {/* 내 루틴 — 한 카드에 줄로(2026-12-09 시안). 줄을 누르면 고치기, 오른쪽 재생은 따라 하기 */}
      <View style={{ gap: 10 }}>
        <SectionHead title="내 루틴" c={c} />
        {data.painToday && data.routines.length > 0 ? (
          <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>오늘 통증을 남기셨어요. 쉬는 걸 권해요.</Text>
        ) : null}
        {!ready && data.routines.length > 0 ? <Text style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>{staleText(oldDay, failed)}</Text> : null}
        <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
          {data.routines.map((r, i) => (
            <View key={r.id} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
              <RoutineRow routine={r} dateKey={data.dateKey} canPlay={ready && !playWhy} why={ready ? playWhy : null} onDeleted={() => void reload()} c={c} />
            </View>
          ))}
          {canAdd ? (
            <Press
              onPress={() => router.push('/training/routine/new' as Href)}
              accessibilityRole="button"
              style={[st.addRow, data.routines.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <SymbolView name="plus" size={14} weight="semibold" tintColor={c.link} />
              <Text style={[s.bodyBold, { color: c.link }]}>{data.routines.length === 0 ? '내 루틴 만들기' : '새 루틴 만들기'}</Text>
            </Press>
          ) : null}
        </View>
        {!canAdd ? <Text style={[s.tiny, { color: c.muted, paddingHorizontal: 4 }]}>루틴은 {data.routineMax}개까지 둘 수 있어요.</Text> : null}
      </View>

      <WeekDots week={data.week} c={c} />
    </View>
  );
}

/** 암케어 안내 — 제목 옆 ⓘ 로 여는 시트(목적과 던지기 전 워밍업 길) */
function ArmcareGuideSheet({ open, onClose, c }: { open: boolean; onClose: () => void; c: Palette }) {
  return (
    <Sheet open={open} onClose={onClose} title="암케어 안내" fit c={c}>
      <View style={{ gap: 10, paddingBottom: 8 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>강화 · 보통 · 회복</Text>
        <Text style={[s.small, { color: c.muted }]}>회복과 보통에는 밴드와 덤벨이 필요해요. 강화에는 케이블과 벤치도 필요해요.</Text>
        <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.cooldown}</Text>
        <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.strength}</Text>
        <Press
          onPress={() => {
            onClose();
            router.push('/library/warmup' as Href);
          }}
          accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={[s.bodyBold, { color: c.link }]}>던지기 전 워밍업 보기 ›</Text>
        </Press>
      </View>
    </Sheet>
  );
}

/** 단계 고르는 칸(2026-12-12 김민) — 루틴 종류와 짝: strength 강화 · light 보통 · recovery 회복 */
const TIERS = [
  ['strength', '강화'],
  ['light', '보통'],
  ['recovery', '회복'],
] as const;
const TIER_LABEL: Record<string, string> = { strength: '강화 루틴', light: '보통 루틴', recovery: '회복 루틴' };
/**
 * 오늘 루틴 카드 — 상태마다 주 단추 하나:
 *   체크인 전 → 체크인하기 · 만들기 전 → 오늘 루틴 만들기(운동 수 · 시간 없음) · 준비 → 시작하기 · 일부 → 이어하기 · 모두 → 기록 확인 ·
 *   쉬는 날 → 시작 단추 없음 · 구성 바뀜 → 바뀐 구성 확인(구성을 펴서 다시 만들기 · 이대로 시작) · 다른 날 값 → 다시 불러오기.
 * 수행 수는 서버 값 + 폰 대기열의 의도(대기는 '전송 대기'로 가른다). 시작은 루틴 만들기 · 일반 운동 시작이 아니다(따라 하기 화면이 서버 조건을 다시 본다).
 */
function TodayCard({
  selection,
  onDraft,
  data,
  ready,
  oldDay,
  failed,
  reload,
  c,
}: DraftProps & {
  data: AppArmcareTodayTab;
  ready: boolean;
  oldDay: boolean;
  failed: boolean;
  reload: () => Promise<void>;
  c: Palette;
}) {
  const custom = data.custom;
  const dateKey = data.dateKey;
  /*
   * 코치에 물을 때 붙일 것(COACH-UX-135 4) — 오늘 루틴 이름 · 끝냈는지만(통증 · 재활 · 쉬는 날은 붙이지 않는다). 장비는 이 화면이 모른다
   */
  useCoachAttach(
    custom.kind === 'routine' && custom.routine && custom.routine.kind === custom.decision.kind && !custom.off && !custom.pain
      ? workAttachOf('armcare', custom.decision.label, custom.routine.items.length && custom.routine.items.every(it => it.done) ? 'done' : 'planned', [])
      : null
  );
  const [making, setMaking] = useState(false);
  const updatingRoutine = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const intents = useCheckIntents(dateKey);
  const scope = JSON.stringify([cacheEpoch(), dateKey, data.revision, routineKeyOf(custom)]);
  const current = selection?.scope === scope ? selection : null;
  const picked = current?.picked ?? null;
  const draft = current?.gear ?? null;
  const setPicked = (kind: ArmcareKind) => onDraft({ scope, picked: kind, gear: draft });
  const [editing, setEditing] = useState(false);
  /* 장비가 빠져 잠긴 단계를 눌렀다 — 장비 칸을 잠깐 밝혀 어디를 켤지 보인다 */
  const [nudged, setNudged] = useState(false);
  const gear = draft ?? data.equipment ?? [];
  const syncing = intents.size > 0;
  const updateRoutine = async (request: () => Promise<{ ok: true } | { error: string }>, failure: string) => {
    if (!ready || updatingRoutine.current) return;
    if (syncing) {
      setError('운동 기록을 저장하고 있어요. 저장한 뒤 다시 시도해 주세요.');
      return;
    }
    updatingRoutine.current = true;
    setMaking(true);
    setError(null);
    try {
      const res = await request();
      if ('error' in res) {
        if ('stale' in res && res.stale) {
          onDraft(null);
          setEditing(false);
          await reload();
        }
        setError(offlineAs(res.error, failure));
      } else {
        /* 고른 단계 · 장비는 새 루틴이 그려질 때 카드를 새로 그려 비운다(routineKeyOf) — 여기서 먼저 비우면 화면 로더가 새 값을 늦게 그리는 사이
           '단계를 선택해 주세요'가 잠깐 보였다 */
        await reload();
        onDraft(null);
        setEditing(false);
      }
    } finally {
      updatingRoutine.current = false;
      setMaking(false);
    }
  };
  const make = (choice: ArmcareChoice) =>
    updateRoutine(
      () => act<{ ok: true }>('armcare.makeArmcareRoutine', { choice, equipment: gear, dateKey, revision: data.revision }),
      '루틴을 만들지 못했어요.'
    );
  /* 루틴 취소(2026-12-01) — 만들기 전으로. 하나라도 수행했으면 서버가 막는다(그때는 다시 만들기) */
  const cancel = () => {
    if (!ready || updatingRoutine.current) return;
    showAppAlert('오늘 루틴을 취소할까요?', '오늘 만든 루틴이 사라져요. 다시 하려면 새로 만들어 주세요.', [
      { text: '그대로 두기', style: 'cancel' },
      {
        text: '루틴 취소',
        style: 'destructive',
        onPress: () => updateRoutine(() => act<{ ok: true }>('armcare.cancelArmcareRoutine', { dateKey, revision: data.revision }), '루틴을 취소하지 못했어요.'),
      },
    ]);
  };

  /* 카드 면 — 트레이닝 탭 오늘 카드와 같은 빛 · 그림자(2026-12-09 시안). 쉬는 날만 경고색 */
  const shell = (body: ReactNode, tone: 'hero' | 'warn' = 'hero') => (
    <View style={[st.today, tone === 'hero' ? { backgroundColor: c.card, boxShadow: c.floatHero } : { backgroundColor: c.warnBg }]}>
      {tone === 'hero' ? <HomeCardLight c={c} radius={RADIUS.card} bottomEdge={false} leftEdge={false} /> : null}
      {body}
    </View>
  );
  const title = (t: string) => (
    <Text style={[st.todayTitle, { color: c.ink }]} accessibilityRole="header">
      {t}
    </Text>
  );
  const sub = (t: string) => <Text style={[s.body, { color: c.muted }]}>{t}</Text>;
  /* 머리 — 왼쪽 상태 · 이름 · 한 줄, 오른쪽 팔 그림 칸(트레이닝 오늘 카드의 종류 칸과 같은 자리) */
  const head = (label: string, t: string, line?: string | null, live = false) => (
    <View style={st.heroHead}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={st.heroLabel}>
          {live ? <View style={[st.liveDot, { backgroundColor: ARMCARE_TONE.pill[0] }]} /> : null}
          <Text style={[st.heroLabelText, { color: c.muted }]}>{label}</Text>
        </View>
        <Text style={[st.heroTitle, { color: c.ink }]} accessibilityRole="header">
          {t}
        </Text>
        {line ? <Text style={[st.heroSub, { color: c.muted }]}>{line}</Text> : null}
      </View>
      <View style={[st.kindTile, { backgroundColor: withAlpha(ARMCARE_TONE.glyph[1], 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(ARMCARE_TONE.glyph[1], 0.22)}` }]}>
        <ArmGlyph size={36} />
      </View>
    </View>
  );
  /* 받아 둔 값 — 새로 받기 전에는 시작 · 만들기를 막고 까닭을 한 줄 */
  const staleLine = !ready ? <Text style={[s.small, { color: c.muted }]}>{staleText(oldDay, failed)}</Text> : null;

  if (oldDay)
    return shell(
      <>
        {title('새로 불러와 주세요')}
        {staleLine}
        <ArmButton label="다시 불러오기" onPress={() => void reload()} busy={making} />
      </>
    );

  if (custom.kind === 'checkin')
    return shell(
      <>
        {head('오늘 암케어', '오늘 상태부터', '체크인을 남긴 뒤 단계와 장비를 골라 주세요.')}
        <ArmButton label="체크인하기" onPress={() => openCheckin()} busy={making} />
      </>
    );

  if (custom.kind === 'rest')
    return shell(
      <>
        <Text style={[st.todayTitle, { color: c.warn }]} accessibilityRole="header">
          오늘은 팔 쉬기
        </Text>
        <Text style={[s.body, { color: c.ink }]}>{custom.reason}</Text>
        {custom.pain ? (
          data.painView ? (
            <PainGuideButton pain={data.painView} tone="warn" c={c} />
          ) : (
            <Press onPress={() => leave('/training?view=armcare')} accessibilityRole="link" style={[s.chip, { backgroundColor: c.card, alignSelf: 'flex-start' }]}>
              <Text style={[s.smallBold, { color: c.warn }]}>통증 안내 보기 ›</Text>
            </Press>
          )
        ) : null}
        <Text style={[s.small, { color: c.muted }]}>오늘 시작할 수 있는 루틴은 없어요.</Text>
        <Press onPress={() => openCheckin()} accessibilityRole="button" style={[s.textBtn, { paddingHorizontal: 0, alignSelf: 'flex-start' }]}>
          <Text style={[s.smallBold, { color: c.link }]}>체크인 확인하기</Text>
        </Press>
      </>,
      'warn'
    );

  if (custom.kind !== 'routine') return null;
  const { decision, routine } = custom;
  const extras = (
    <>
      {custom.afterThrowing ? <Text style={[s.small, { color: c.ink }]}>{custom.afterThrowing}</Text> : null}
      {custom.pain && data.painView ? <PainGuideButton pain={data.painView} tone="sky" c={c} /> : null}
    </>
  );
  const errorLine = error ? <Text style={[s.small, st.errorBox, { color: c.danger, backgroundColor: c.dangerBg }]}>{error}</Text> : null;
  const limit = data.creation ?? custom.recommended ?? decision;
  const required = (k: ArmcareKind) => data.continuing && k === 'strength' ? 'light' : k;
  const allowed = (k: ArmcareKind) => selectable(k, limit.kind, ARMCARE_GEAR);
  const can = (k: ArmcareKind) => allowed(k) && !missingGear(required(k), gear).length;
  const chosen = limit.kind === 'recovery' ? 'recovery' : picked && allowed(picked) ? picked : null;
  const pick = chosen && can(chosen) ? chosen : null;
  const needGear = missingGear('light', gear);
  const gearFirst = needGear.length > 0;
  const extra = missingGear(required('strength'), gear);
  const hint = limit.kind === 'strength' && extra.length
    ? '보통·회복 가능 · 강화에는 ' + extra.join(' · ') + ' 장비가 필요해요.'
    : TIERS.filter(([k]) => can(k)).map(([, name]) => name).join(' · ') + ' 가능';
  const purpose = {
    strength: '어깨와 팔꿈치 주변 근력을 강화해요.',
    light: '어깨와 팔꿈치를 균형 있게 관리해요.',
    recovery: '가벼운 동작으로 어깨와 팔을 풀어줘요.',
  };
  const nudge = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNudged(true);
    setTimeout(() => setNudged(false), 1200);
  };
  const chooseGear = (g: string) => {
    const next = toggleGear(gear, g);
    onDraft({ scope, picked, gear: next });
    setError(null);
  };
  const tierSeg = (
    <View style={[st.len, { backgroundColor: withAlpha(c.ink, 0.05) }]} accessibilityRole="radiogroup">
      {TIERS.map(([kind, name]) => {
        const on = chosen === kind;
        const ok = can(kind);
        return (
          <Press
            key={kind}
            onPress={() => {
              if (!ok) {
                nudge();
                return showAppAlert(name + ' 단계 안내', !allowed(kind) ? limit.reason : missingGear(required(kind), gear).join(' · ') + ' 장비가 필요해요.');
              }
              setError(null);
              setNudged(false);
              setPicked(kind);
            }}
            disabled={!ready || making || (on && ok)}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: on, disabled: !ok }}
            style={[st.lenSeg, on && { backgroundColor: c.raised, boxShadow: c.float }]}
          >
            <Text style={[st.lenText, { color: on ? c.ink : ok ? c.muted : withAlpha(c.muted, 0.35) }]}>{name}</Text>
          </Press>
        );
      })}
    </View>
  );

  if (!routine || editing)
    return shell(
      <>
        {head('오늘 암케어', chosen ? TIER_LABEL[chosen] : gearFirst ? '장비를 먼저 선택해 주세요' : '단계를 선택해 주세요', limit.kind === 'strength' ? null : limit.reason)}
        {extras}
        {staleLine}
        {gearFirst ? <Text style={[s.smallBold, { color: c.warn }]}>필요한 장비 · {needGear.join(' · ')}</Text> : null}
        {tierSeg}
        {chosen ? sub(purpose[chosen]) : null}
        {data.advisory ? sub(data.advisory) : null}
        {syncing ? sub('운동 기록을 저장한 뒤 루틴을 만들 수 있어요.') : null}
        <View style={[st.gearBox, nudged && { backgroundColor: withAlpha(c.warn, 0.12) }]}>
          {['기본 장비', data.continuing ? '강화 장비 · 변경 가능' : '강화 추가 장비', '선택 장비'].map((group,i) => (
          <View key={group} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={[s.smallBold, { width: i === 2 ? '100%' : 108, color: c.ink }]}>{group}</Text>
            {ARMCARE_GEAR.slice(i*2, i === 2 ? undefined : i*2+2).map((g) => {
              const on = gear.includes(g);
              return (
                <Press key={g} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  accessibilityLabel={g} disabled={making || !ready} onPress={() => chooseGear(g)}
                  style={[s.chip, { minHeight: 44, justifyContent: 'center', backgroundColor: on ? withAlpha(c.link, 0.12) : c.card }]}>
                  <Text style={[s.smallBold, { color: on ? c.link : c.muted }]}>{on ? '✓ ' : ''}{g}</Text>
                </Press>
              );
            })}
          </View>))}
          {hint && !gearFirst ? <Text style={[s.small, { color: c.muted }]}>{hint}</Text> : null}
        </View>
        <ArmButton label={making ? '만드는 중…' : routine ? '선택한 단계로 다시 만들기' : '오늘 루틴 만들기'}
          onPress={() => { if (pick) void make(pick); }} busy={making} disabled={!ready || !pick || syncing} />
        {routine ? (
          <QuietLinks links={[{ label: '변경 취소', onPress: () => { setEditing(false); onDraft(null); setError(null); } }]} disabled={making} c={c} />
        ) : custom.off ? <Text style={[s.small, { color: c.muted }]}>오늘은 쉬는 날이에요. 다시 만들면 쉬기가 해제돼요.</Text>
          : ready ? <QuietLinks links={[{ label: '오늘은 쉬기', onPress: () => void make('off') }]} disabled={making} c={c} /> : null}
        {errorLine}
      </>
    );

  const n = routine.items.length;
  const done = routine.items.filter((it) => doneWith(it, intents)).length;
  const counts = routine.items.map(it => {
    const pending = checkOutbox.visible().find(p => p.dateKey === dateKey && p.exerciseId === it.exercise.id);
    return doneWith(it, intents) ? it.sets ?? 1 : pending?.undo ? 0 : pending?.setsDone ?? it.setsDone ?? 0;
  });
  const setCount = counts.reduce((a,b) => a+b,0);
  const totalSets = routine.items.reduce((sum,it) => sum+(it.sets ?? 1),0);
  const needed = [...new Set(routine.items.filter(it => !doneWith(it,intents)).flatMap(it => it.exercise.equipment).filter(g => g !== '맨몸'))];
  const allDone = n > 0 && done === n;
  const unsafeCount = routine.items.filter((it) => it.unsafe && !doneWith(it, intents)).length;
  const needsTier = !allDone && routine.kind !== decision.kind;
  const changed = needsTier || (!allDone && unsafeCount > 0);
  const startQuery = `d=${dateKey}`;
  const start = () => {
    if (!ready || needsTier || updatingRoutine.current) return;
    openPlay('today', startQuery);
  };
  const label = allDone ? '오늘 완료' : setCount > 0 ? '하는 중' : '오늘 암케어';
  /* 고치기를 열면 지금 루틴의 단계를 골라 둔다 — 장비만 바꿀 때 단계를 다시 고르지 않게(지금 고를 수 없는 단계면 pick 이 비운다) */
  const startEdit = () => {
    onDraft({ scope, picked: routine.kind, gear: null });
    setEditing(true);
  };
  const madeLinks: QuietLink[] =
    !ready || allDone
      ? []
      : [
          ...(changed && !needsTier ? [{ label: '이대로 시작', onPress: start }] : []),
          ...(!changed && can(routine.kind) ? [{ label: '다시 만들기', onPress: () => void make(routine.kind) }] : []),
          ...(setCount === 0 ? [{ label: '루틴 취소', onPress: cancel, danger: true }] : []),
        ];

  return (
    <View style={{ gap: 10 }}>
      {shell(
        <>
          {head(label, routine.label, `운동 ${n}개 · 약 ${routine.estimatedMinutes}분`, setCount > 0 && !allDone)}
          {changed ? sub(routine.kind !== decision.kind ? `오늘 상태가 바뀌었어요. ${decision.reason}` : `몸 상태가 바뀌어 지금은 권하지 않는 운동이 ${unsafeCount}개 있어요.`) : null}
          {extras}
          {!allDone && ready && !changed ? (
            <Press accessibilityRole="button" onPress={startEdit} disabled={making} style={[s.between, { minHeight: 44 }]}>
              <Text numberOfLines={2} style={[s.small, { flex: 1, color: c.muted }]}>{needed.length ? '필요 장비 · ' + needed.join(' · ') : '맨몸'}</Text>
              <Text style={[s.smallBold, { color: c.link }]}>단계 · 장비 변경 ›</Text>
            </Press>
          ) : null}
          <View style={{ gap: 8 }} accessible accessibilityLabel={`${totalSets}세트 중 ${setCount}세트 완료`}>
            <View style={s.between}>
              <Text style={[s.smallBold, { color: c.ink }]}>
                {`${setCount} / ${totalSets}세트 완료`}
              </Text>
              <Text style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>
                {Math.round(100 * setCount / Math.max(totalSets, 1))}%
              </Text>
            </View>
            <View style={st.bars}>
              {Array.from({ length: totalSets }, (_,i) => (
                <View key={i} style={[st.barSeg, { backgroundColor: i < setCount ? ARMCARE_TONE.pill[0] : withAlpha(c.ink, 0.1) }]} />
              ))}
            </View>
          </View>
          {staleLine}
          {allDone ? (
            <ArmButton label="기록 확인" onPress={() => leave(recordsHref({ date: dateKey, category: 'training', recordId: `armcare:${dateKey}` }))} busy={making} disabled={!ready} />
          ) : changed ? (
            <ArmButton label="단계 · 장비 다시 선택" onPress={startEdit} busy={making} disabled={!ready} />
          ) : (
            <View style={st.mainRow}>
              <View style={{ flex: 1 }}>
                <ArmButton label={setCount > 0 ? '이어하기' : '시작하기'} onPress={start} play busy={making} disabled={!ready} />
              </View>
              <MoreButton label="다시 만들기 · 취소" items={madeLinks} disabled={making} />
            </View>
          )}
          {changed ? <Text style={[s.small, { color: c.muted }]}>{setCount > 0 ? `완료한 ${setCount}세트는 그대로 남아요. ` : ''}{needsTier ? '지금 가능한 단계로 다시 만들어 주세요.' : '이대로 시작하면 지금 권하지 않는 운동은 빼고 열어요.'}</Text> : null}
          {/* 구성이 바뀐 날만 글 단추로 — '이대로 시작'이 주 단추와 나란한 선택이라 숨기지 않는다 */}
          {changed ? <QuietLinks links={madeLinks} disabled={making} c={c} /> : null}
          {errorLine}
        </>
      )}
      {!needsTier || setCount > 0 ? (
        <Composition items={needsTier ? routine.items.filter((it) => doneWith(it, intents)) : routine.items}
          notes={needsTier ? [] : routine.notes} completedOnly={needsTier} dateKey={dateKey} ready={ready || (failed && !oldDay)} reload={reload} c={c} />
      ) : null}
    </View>
  );
}

/** 오늘 카드의 주 단추 — 트레이닝 탭 암케어 '시작하기'와 같은 보라 */
function ArmButton({ label, onPress, play = false, busy = false, disabled = false }: { label: string; onPress: () => void; play?: boolean; busy?: boolean; disabled?: boolean }) {
  /* 단추는 운동 단추와 같은 하늘(2026-12-12 — 보라 단추가 트레이닝 채도를 키웠다). 암케어 색은 팔 그림 칸 · 진행 칸에만 */
  return <SkyButton label={label} play={play} busy={busy} disabled={disabled} onPress={onPress} />;
}

type QuietLink = { label: string; onPress: () => void; danger?: boolean };
/** 단추 밑 작은 글 단추 줄 — '다른 걸 할까요?' 칩 · 다시 만들기 칩을 대신한다(2026-12-09 시안) */
function QuietLinks({ links, disabled, c }: { links: QuietLink[]; disabled: boolean; c: Palette }) {
  if (links.length === 0) return null;
  return (
    <View style={st.quiet}>
      {links.map((l, i) => (
        <Fragment key={l.label}>
          {i > 0 ? <Text style={[st.quietDot, { color: c.line }]}>·</Text> : null}
          <Press accessibilityRole="button" onPress={l.onPress} disabled={disabled} style={[st.quietBtn, disabled && { opacity: 0.5 }]}>
            <Text style={[st.quietText, { color: l.danger ? c.danger : c.muted }]}>{l.label}</Text>
          </Press>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * 운동 구성 — 펴진 채 시작(2026-12-09 시안), 운동 이름 · 처방 · 수동 체크 · 자세 · 영상. 머리를 누르면 접는다.
 * 구성이 바뀐 날의 다시 만들기 · 이대로 시작은 위 오늘 카드가 맡는다.
 */
function Composition({
  completedOnly,
  items,
  notes,
  dateKey,
  ready,
  reload,
  c,
}: {
  completedOnly: boolean;
  items: AppArmcareItem[];
  notes: string[];
  dateKey: string;
  ready: boolean;
  reload: () => Promise<void>;
  c: Palette;
}) {
  const [open, setOpen] = useState(true);
  return (
    <View style={[st.compo, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Press onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={st.compoHead}>
        <Text style={[s.bodyBold, { color: c.ink, flex: 1 }]}>{completedOnly ? '이미 완료한 운동' : '오늘 운동'}</Text>
        <Text style={[s.small, { color: c.muted }]}>{items.length}개</Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
      </Press>
      {open ? (
        <View style={{ gap: 12, paddingBottom: 14 }}>
          {notes.length > 0 ? (
            <Fold label={`안내 ${notes.length}개`} c={c}>
              {notes.map((t) => (
                <Text key={t} style={[s.small, { color: c.muted }]}>
                  {t}
                </Text>
              ))}
            </Fold>
          ) : null}
          <Checklist items={items} dateKey={dateKey} fresh={ready} doneLabel={completedOnly ? '기록 유지' : undefined} compact onChanged={() => void reload()} c={c} />
        </View>
      ) : null}
    </View>
  );
}

/* ----------------------------- 부위별 보강 칸 ----------------------------- */

const st = StyleSheet.create({
  /* overflow hidden — 카드 빛(HomeCardLight)이 둥근 모서리 밖으로 안 나가게. 바깥 그림자는 그대로 */
  today: { ...SURFACE.card, gap: SPACE.gap, overflow: 'hidden' },
  todayTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  len: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  lenSeg: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  /* 밝힐 때 자리가 안 움직이게 — 바깥 여백을 당기고 같은 만큼 안쪽에 둔다 */
  gearBox: { gap: 8, margin: -8, padding: 8, borderRadius: 12 },
  lenText: { fontSize: 14, fontWeight: '600' },
  mainRow: { flexDirection: 'row', gap: 8 },
  quiet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', marginTop: -6 },
  quietBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  quietText: { fontSize: 14, fontWeight: '600' },
  quietDot: { fontSize: 14 },
  bars: { flexDirection: 'row', gap: 4 },
  barSeg: { flex: 1, height: 6, borderRadius: 3 },
  errorBox: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  compo: { borderRadius: RADIUS.card, paddingHorizontal: SPACE.side },
  compoHead: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 },
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  addRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SPACE.side },
});
