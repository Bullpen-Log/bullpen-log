import { CoachGlassButton } from '~/coach/coach-glass';
import { showAppAlert } from '~/shell/app-dialog';
import { Icon } from '~/shell/icon';
import { useFavs } from '~/training/favorites';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollLockScope } from '~/shell/scroll-lock';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { matchesSearch } from '@/lib/korean';
import { TRAINING_EFFORT_ASK, TRAINING_EFFORT_LEVELS, TRAINING_EFFORT_NOTE } from '@/lib/training-effort';
import { equipmentLabel, type SwapMode } from '@/lib/workout/swap';
import type { SwapChoices, SwapPick } from '@/app/actions/workout';
import type { RunExercise } from '@/lib/workout/run-exercises';
import type { VariantKey } from '@/lib/program/program';
import { rpc } from '~/lib/rpc';
import { RADIUS, TYPE, type Palette } from '~/lib/ui';
import type { ShownSet } from './outbox';
import { READABLE } from '~/lib/layout';
import { Press } from '~/shell/press';
import { Thumb } from '~/lib/thumb';

/**
 * 운동 진행 화면의 아래 시트 — 오늘 목록(웹 exercise-sheet.tsx) · 교체(swap-sheet.tsx). 마치기는 ./finish-sheet.tsx(시안 08). Sheet 는 트레이닝 운동 화면의 시트도 쓴다.
 * 아이폰 기본 시트(pageSheet)라 끌어내려 닫기가 저절로 온다.
 */
/** 내용만큼 올라오는 시트가 내려가며 걷히는 시간 — 그 뒤에 onClose */
const SHEET_OUT_MS = 200;

export function Sheet({
  open,
  onClose,
  title,
  description,
  titleAccessory,
  footer,
  children,
  c,
  fit = false,
  glassClose = false,
  scrollRef,
  onDismiss,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** 제목 바로 옆에 붙는 것(3D 리포트 동작 창의 ⓘ 설명 단추) */
  titleAccessory?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  c: Palette;
  /** 내용만큼만 올라오는 시트(뒤를 누르면 닫힘) — 짧은 내용에 화면을 다 덮는 pageSheet 는 빈 곳이 많았다(2026-10-20 김민) */
  fit?: boolean;
  glassClose?: boolean;
  scrollRef?: React.Ref<ScrollViewInstance>;
  onDismiss?: () => void;
}) {
  const inset = useSafeAreaInsets();
  /*
   * 아이폰 시트(pageSheet)는 화면 위에서 내려앉아 있어 KeyboardAvoidingView 가 자판에 가린 높이를 그 자리만큼(약 55~70pt) 적게 셈했다 — 아래 단추
   * (못 보낸 세트 '고쳐서 다시 담기')가 자판에 가렸다. 시트는 화면 바닥에 붙어 있으니 창 높이 − 시트 높이를 더한다. 시트 높이는 움직임과 상관없는 onLayout 값
   */
  const { height: windowHeight } = useWindowDimensions();
  const [pageHeight, setPageHeight] = useState(0);
  /*
   * 내용만큼 올라오는 시트는 뒤 어둠이 제자리에서 옅게 깔리고 카드만 밑에서 올라온다(아이폰 시트처럼). 예전엔 Modal 의 slide 가 어둠까지
   * 통째로 밀어 올려 카드 위로 검은 판이 같이 올라왔다(2026-10-20 김민: "필요한 창만 나오는 게 아니라 창 위로 어두운 그림자도 같이 나와").
   * 닫을 때도 카드가 내려가고 어둠이 걷힌 뒤에 onClose — 그동안 Modal 은 떠 있어야 해서 leaving 동안 내용만 걷는다(exiting 이 돈다).
   */
  const [leaving, setLeaving] = useState(false);
  /*
   * 카드가 다 내려가면 투명 창부터 내린다(gone) — 예전엔 onClose 로 부르는 쪽 화면이 다시 그려진 뒤에야 창이 내려가, 그동안 보이지 않는 창이
   * 뒤 화면의 다음 눌림을 삼켰다(2026-12-08 QA). 창이 떠 있는 동안의 눌림은 iOS 가 뒤 화면으로 넘기지 않아, 카드가 내려가는 0.2초는 그대로다.
   */
  const [gone, setGone] = useState(false);
  /* 닫았다가 다시 열면(open 을 받아 쓰는 곳) 걷어 둔 내용을 되돌린다 */
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setLeaving(false);
      setGone(false);
    }
  }
  const close = () => {
    if (!fit) return onClose();
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => {
      /* 이 시트만 다시 그려 창을 먼저 내리고, 다음 차례에 onClose(카드가 내려간 뒤라는 차례는 그대로) */
      setGone(true);
      /* 부르는 쪽이 닫기를 거절하면(저장 중 · '계속 수정') open 이 참으로 남는다 — 닫기를 부른 뒤 늘 내용을 되살린다(창이 다시 뜬다. 알림 창은 따로 된 창이라 겹치지 않는다).
       * 닫혔으면 open 이 거짓이라 보이지 않는다 */
      setTimeout(() => {
        onClose();
        setLeaving(false);
        setGone(false);
      }, 0);
    }, SHEET_OUT_MS);
  };
  const head = (
    <View style={st.head}>
      <View style={{ flex: 1 }}>
        {titleAccessory ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[st.title, { color: c.ink, flexShrink: 1 }]}>{title}</Text>
            {titleAccessory}
          </View>
        ) : (
          <Text style={[st.title, { color: c.ink }]}>{title}</Text>
        )}
        {description ? <Text style={[st.desc, { color: c.muted }]}>{description}</Text> : null}
      </View>
      {glassClose ? <CoachGlassButton clear c={c} icon="x" label="창 닫기" onPress={close} /> : <Press onPress={close} accessibilityRole="button" accessibilityLabel="닫기" style={st.close}>
        <SymbolView name="xmark.circle.fill" size={28} tintColor={c.muted} />
      </Press>}
    </View>
  );
  if (fit)
    return (
      <Modal visible={open && !gone} onDismiss={onDismiss} transparent animationType="none" onRequestClose={close}>
        {!leaving ? (
          <>
            <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(SHEET_OUT_MS)} style={st.scrim}>
              <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="닫기" />
            </Animated.View>
            {/*
              자판이 올라오면 카드도 그 위로 — 투명 Modal 은 아이폰 시트(pageSheet)와 달리 자판을 저절로 피하지 않는다(2026-10-26 아이폰 레이아웃 점검).
              pageSheet 갈래(아래)와 같은 한 가지 길(KeyboardAvoidingView padding)이고, 안 스크롤은 자판 inset 을 따로 더하지 않는다
            */}
            <KeyboardAvoidingView behavior="padding" style={st.fitWrap} pointerEvents="box-none">
              <Animated.View
                entering={SlideInDown.duration(320).easing(Easing.bezier(0.22, 1, 0.36, 1))}
                exiting={SlideOutDown.duration(SHEET_OUT_MS).easing(Easing.in(Easing.ease))}
                style={[st.fitCard, { backgroundColor: c.page, paddingBottom: footer ? 0 : Math.max(16, inset.bottom) }]}
              >
                <View style={[st.grabber, { backgroundColor: c.line }]} />
                {head}
                {/* 운동 창 안의 3D 근육 그림을 돌리는 동안 시트가 같이 굴러가지 않게(shell/scroll-lock) */}
                <ScrollLockScope>
                  {(scrollEnabled) => (
                    <ScrollView ref={scrollRef} style={st.fitScroll} scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" contentContainerStyle={[st.scroll, READABLE]}>
                      {children}
                    </ScrollView>
                  )}
                </ScrollLockScope>
                {footer ? <View style={[st.footer, { paddingBottom: Math.max(16, inset.bottom), borderTopColor: c.line }]}>{footer}</View> : null}
              </Animated.View>
            </KeyboardAvoidingView>
          </>
        ) : null}
      </Modal>
    );
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onDismiss={onDismiss} onRequestClose={onClose}>
      {/* ponytail: 아이패드처럼 가운데 뜬 시트는 아래 틈만큼 더 올라간다(가려지지는 않는다) — 거기서 쓰면 measureInWindow 로 */}
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={pageHeight ? Math.max(0, windowHeight - pageHeight) : 0}
        onLayout={(e) => setPageHeight(e.nativeEvent.layout.height)}
        style={{ flex: 1, backgroundColor: c.page }}
      >
        {head}
        <ScrollLockScope>
          {(scrollEnabled) => (
        <ScrollView ref={scrollRef} scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" contentContainerStyle={[st.scroll, READABLE]}>
          {children}
        </ScrollView>
          )}
        </ScrollLockScope>
        {footer ? <View style={[st.footer, { paddingBottom: Math.max(16, inset.bottom), borderTopColor: c.line }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ----------------------------- 오늘 목록 ----------------------------- */

/**
 * 오늘 할 운동 목록 — 누르면 그 운동으로, ↑ ↓ 로 순서, ✕ 로 오늘만 뺀다. 세트를 남긴 운동은 못 뺀다(빼면 목록에는 없는데 기록은 남는다).
 */
export function ListSheet({
  open,
  exercises,
  sets,
  at,
  busy,
  error,
  onJump,
  onAdd,
  onApply,
  onClose,
  c,
}: {
  open: boolean;
  exercises: RunExercise[];
  sets: ShownSet[];
  at: number;
  busy: boolean;
  error: string | null;
  onJump: (i: number) => void;
  onAdd: () => void;
  onApply: (ids: string[]) => void;
  onClose: () => void;
  c: Palette;
}) {
  // iOS에서는 앞 창이 닫히기 전에 다음 창을 띄우면 두 번째 창이 사라진다.
  const addAfterClose = useRef(false);
  const requestAdd = () => {
    if (Platform.OS !== 'ios') return onAdd();
    addAfterClose.current = true;
    onClose();
  };
  const countOf = (id: string) => sets.filter((x) => x.exerciseId === id).length;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= exercises.length) return;
    const ids = exercises.map((e) => e.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    onApply(ids);
  };
  /*
   * 내용만큼 올라오는 시트(fit) — 아이폰 기본 시트(pageSheet)로는 시뮬레이터에서 2초 가까이 늦게 뜰 때가 있었다(2026-12-08 QA). pageSheet 는
   * 뒤 운동 화면(영상 등)을 줄여 뒤로 미는 장면까지 그린다. 투명 창은 바로 뜨고 카드만 밑에서 올라온다
   */
  return (
    <Sheet fit open={open} onClose={onClose} title={`오늘 운동 ${exercises.length}개`} c={c}
      onDismiss={() => {
        if (!addAfterClose.current) return;
        addAfterClose.current = false;
        onAdd();
      }}
      titleAccessory={
        <Press accessibilityRole="button" accessibilityLabel="운동 추가" disabled={busy} onPress={requestAdd}
          style={{ minHeight: 44, paddingHorizontal: 6, justifyContent: 'center' }}>
          <Text style={[st.small, { fontWeight: '700', color: c.link }]}>＋ 운동 추가</Text>
        </Press>
      }
    >
      {error ? <Text style={[st.error, { color: c.danger, backgroundColor: c.danger + '14' }]}>{error}</Text> : null}
      {exercises.map((ex, i) => {
        const done = countOf(ex.id);
        const here = i === at;
        return (
          <View key={ex.id} style={[st.listRow, { borderColor: here ? c.sky : c.line, backgroundColor: c.card }]}>
            {/* 순서를 바꾸는 동안은 옮겨 가지 않는다 — 바뀌기 전 번호로 엉뚱한 운동에 갔다 */}
            <Press onPress={() => onJump(i)} disabled={busy} accessibilityRole="button" style={st.listMain}>
              <Text style={[st.listNo, { color: here ? c.link : c.muted }]}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[st.listTitle, { color: here ? c.link : c.ink, fontWeight: here ? '700' : '500' }]}>
                  {ex.title}
                </Text>
                <Text numberOfLines={1} style={[st.tiny, { color: c.muted }]}>
                  {/* 몇 세트를 했나 · 처방 대비('3세트 남김'이 '3세트 남았다'로 읽혔다 — 2026-12-08 점검 19). 못 빼는 까닭은 ✕ 를 누를 때만 */}
                  {ex.plannedSets && done > ex.plannedSets
                    ? `목표 ${ex.plannedSets}세트 완료 · 추가 ${done - ex.plannedSets}세트`
                    : done > 0 ? `${ex.plannedSets && done >= ex.plannedSets ? '✓ ' : ''}${done}${ex.plannedSets ? `/${ex.plannedSets}` : ''}세트 했어요` : (ex.prescription ?? '아직')}
                </Text>
              </View>
            </Press>
            <IconButton icon="chevron.up" a11y={`${ex.title} 위로`} disabled={busy || i === 0} onPress={() => move(i, -1)} c={c} />
            <IconButton
              icon="chevron.down"
              a11y={`${ex.title} 아래로`}
              disabled={busy || i === exercises.length - 1}
              onPress={() => move(i, 1)}
              c={c}
            />
            {/* ✕ 는 ↓ 와 떼어 둔다 — 붙어 있어 내리려다 뺐다. 빼기는 한 번 묻는다 */}
            <View style={{ width: 16 }} />
            <IconButton
              icon="xmark"
              a11y={`${ex.title} 오늘 빼기`}
              disabled={busy || exercises.length === 1}
              onPress={() =>
                done > 0
                  ? showAppAlert('세트를 남긴 운동은 뺄 수 없어요', '남긴 세트는 기록에 그대로 있어요.')
                  : showAppAlert('오늘 목록에서 뺄까요?', ex.title, [
                      { text: '취소', style: 'cancel' },
                      { text: '빼기', style: 'destructive', onPress: () => onApply(exercises.filter((e) => e.id !== ex.id).map((e) => e.id)) },
                    ])
              }
              c={c}
            />
          </View>
        );
      })}
    </Sheet>
  );
}

function IconButton({
  icon,
  a11y,
  disabled,
  onPress,
  c,
}: {
  icon: SFSymbol;
  a11y: string;
  disabled: boolean;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [st.icon, { opacity: disabled ? 0.25 : pressed ? 0.5 : 1 }]}
    >
      <SymbolView name={icon} size={18} tintColor={c.muted} />
    </Pressable>
  );
}

/** '강도를 어떻게 정하나요?' — 웹 마치기 창 IntensityGuide(kind training)와 같은 접이: 다섯 단계 + '오늘 운동 전체' 안내(트레이닝 화면이 쓴다) */
export function EffortGuide({ c }: { c: Palette }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[st.guide, { borderColor: c.line }]}>
      <Press
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={st.guideHead}
      >
        <Icon name="info" size={14} color={c.link} />
        <Text style={[st.small, { flex: 1, color: c.muted }]}>{TRAINING_EFFORT_ASK}</Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
      </Press>
      {open ? (
        <View style={[st.guideBody, { borderTopColor: c.line }]}>
          {TRAINING_EFFORT_LEVELS.map((l) => (
            <View key={l.range} style={{ flexDirection: 'row', gap: 12 }}>
              <Text style={[st.small, { width: 48, color: c.link, fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{l.range}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[st.small, { color: c.ink, fontWeight: '600' }]}>{l.label}</Text>
                <Text style={[st.small, { color: c.muted }]}>{l.detail}</Text>
              </View>
            </View>
          ))}
          <Text style={[st.small, st.guideNote, { color: c.link, backgroundColor: c.action + '14' }]}>
            <Text style={{ fontWeight: '700' }}>{TRAINING_EFFORT_NOTE.strong}</Text> {TRAINING_EFFORT_NOTE.rest}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/* ----------------------------- 교체 ----------------------------- */

/** 직접 고를 때는 준비할 수 있는지 확인한 뒤 사용자의 선택을 따른다. */
export function confirmMissingEquipment(
  item: { title: string; missing?: readonly string[] }, action: string, apply: () => void
) {
  if (!item.missing?.length) return apply();
  showAppAlert('사용할 수 있는 장비가 맞나요?', `${item.title} · ${item.missing.join(' · ')}`, [
    { text: '취소', style: 'cancel' },
    { text: action, onPress: apply },
  ]);
}


/*
 * 교체 목록에는 남은 세트와 장비가 반영된다. 같은 세션에서 같은 운동·세트·작업을 다시 열 때만 재사용한다.
 * 추천 · 막아 둔 운동 · 즐겨찾기 · 최근은 열 때마다 새로 받는다.
 */
let libraryCache: SwapPick[] | null = null;
/* 썸네일 주소(직접 찍은 영상)는 서명 기한이 1시간이라 30분 넘게 들고 있지 않는다(2026-12-08 최종 점검) */
let libraryAt = 0;
let libraryKey: string | null = null;
const LIBRARY_FRESH_MS = 30 * 60_000;
const needLibrary = () => libraryCache == null || Date.now() - libraryAt > LIBRARY_FRESH_MS;
type Tab = 'similar' | 'mine' | 'search';
const TABS: { value: Tab; label: string }[] = [
  { value: 'similar', label: '비슷한 운동' },
  { value: 'mine', label: '즐겨찾기·최근' },
  { value: 'search', label: '찾기' },
];
const PAGE = 30;

/**
 * 운동 중에 운동을 바꾸거나 더하는 창 — 비슷한 운동 · 즐겨찾기·최근 · 찾기. 오늘 몸 상태로 안 되는 운동은 막아 둔다(서버가 넣을 때 한 번 더 본다).
 * 세트를 남긴 운동은 바꾸지 않고 바로 뒤에 더한다(lib/workout/swap.ts swapMode).
 */
export function SwapSheet({
  open,
  sessionId,
  current,
  mode,
  fromLogged,
  inPlanIds,
  onDone,
  onClose,
  program,
  plan,
  c,
}: {
  open: boolean;
  /** 운동 중 바꾸기면 판 번호 — 오늘 운동 준비의 '오늘만 바꾸기'(program)면 없다 */
  sessionId?: string;
  current: Pick<RunExercise, 'id' | 'title'> & { plannedSets?: number | null };
  mode: SwapMode;
  /** 화면이 센 지금 운동의 세트 수(가는 중 포함) — 서버가 남은 세트를 자를 때 쓴다 */
  fromLogged?: number;
  inPlanIds: string[];
  onDone?: (exercise: RunExercise, mode: SwapMode) => void;
  onClose: () => void;
  /**
   * 오늘 운동 준비(시안 05)의 '오늘만 바꾸기' — 같은 창 · 같은 후보(비슷한 · 즐겨찾기 · 최근 · 찾기 · 주의)를 프로그램 칸 기준으로 받고
   * (program.programSwapChoices), 고르면 그날 바꿈만 저장한다(program.swapProgramToday — 고정 운동 · 다음 세션은 그대로). 원래 운동을 고르면 바꿈을 지운다.
   */
  program?: {
    variant: VariantKey;
    swappedFromId: string | null;
    onSwapped: () => void;
    /** 앞으로 계속 바꾸기(program.keepProgramSwap) — 원래 나올 운동. 그 운동을 고르면 계속 바꾼 것을 지운다 */
    keepFromId?: string;
  };
  /** 운동 시작 전 트레이닝 화면의 교체(2026-11-29) — 후보는 plan-edit 기준, 고르면 오늘 일정의 그 자리를 바꾼다 */
  plan?: { onSwapped: () => void };
  c: Palette;
}) {
  const [choices, setChoices] = useState<SwapChoices | null>(null);
  const [library, setLibrary] = useState<SwapPick[] | null>(libraryCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  /* 넣지 못한 까닭은 누른 줄 밑에 — 맨 위에 두면 아래쪽 줄을 누른 사람에게는 안 보이고 단추만 되돌아갔다 */
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('similar');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const programVariant = program?.variant ?? null;
  const forPlan = plan != null;
  const [retry, setRetry] = useState(0);
  // 교체용 처방은 운동별 목표와 이미 기록한 세트에 따라 달라진다.
  const cacheKey = sessionId && !forPlan && !programVariant
    ? JSON.stringify([sessionId, current.id, mode, fromLogged, current.plannedSets]) : null;

  /* 열 때만 묻는다 — 창은 닫힌 채로도 붙어 있다(닫히는 움직임), 열 때마다 새로 그려져 그때 한 번 */
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const withLibrary = !cacheKey || cacheKey !== libraryKey || needLibrary();
    (forPlan
      ? rpc<SwapChoices | { error: string }>('workout.planSwapChoices', { exerciseId: current.id, withLibrary })
      : programVariant
      ? rpc<SwapChoices | { error: string }>('program.programSwapChoices', {
          exerciseId: current.id,
          variant: programVariant,
          withLibrary,
        })
      : rpc<SwapChoices | { error: string }>('workout.swapChoices', {
          sessionId,
          fromLogged,
          mode,
          exerciseId: current.id,
          withLibrary,
        })
    ).then(
      (res) => {
        if (!alive) return;
        if ('error' in res) return setLoadError(res.error);
        if (res.library) {
          libraryKey = cacheKey;
          libraryCache = res.library;
          libraryAt = Date.now();
          setLibrary(res.library);
        }
        setChoices(res);
      },
      () => alive && setLoadError('연결을 확인하고 다시 시도해 주세요.')
    );
    return () => {
      alive = false;
    };
  }, [open, sessionId, current.id, programVariant, forPlan, fromLogged, mode, cacheKey, retry]);

  /*
   * 닫은 창에 늦게 온 실패는 띄우지 않는다(열고 닫을 때마다 · 떼어질 때 차례를 올리고, 누른 때의 차례와 다르면 글 · 떨림을 버린다).
   * 성공은 늘 알린다 — 서버는 이미 바꿨으니 부르는 쪽 목록도 맞춰야 한다(운동 화면은 지금 보던 운동에 머문다, workout.tsx applySwap)
   */
  const openGen = useRef(0);
  useEffect(
    () => () => {
      openGen.current += 1;
    },
    [open]
  );
  const pick = async (id: string) => {
    const gen = openGen.current;
    const live = () => gen === openGen.current;
    const fail = (text: string) => {
      if (!live()) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError({ id, text });
    };
    setError(null);
    setBusyId(id);
    if (plan) {
      try {
        const r = await rpc<{ ok: true } | { error: string }>('plan-edit.swapInTodayPlan', current.id, id);
        if ('error' in r) fail(r.error);
        else plan.onSwapped();
      } catch {
        fail('신호가 없어 바꾸지 못했어요. 지금 운동은 그대로예요.');
      } finally {
        setBusyId(null);
      }
      return;
    }
    if (program) {
      try {
        const r = program.keepFromId
          ? await rpc<{ ok: true } | { error: string }>('program.keepProgramSwap', {
              variant: program.variant,
              fromId: program.keepFromId,
              exerciseId: id === program.keepFromId ? null : id,
            })
          : await rpc<{ ok: true } | { error: string }>('program.swapProgramToday', {
              variant: program.variant,
              exerciseId: id === program.swappedFromId ? null : id,
            });
        if ('error' in r) fail(r.error);
        else program.onSwapped();
      } catch {
        fail('신호가 없어 바꾸지 못했어요. 지금 운동은 그대로예요.');
      } finally {
        setBusyId(null);
      }
      return;
    }
    try {
      const res = await rpc<{ exercise: RunExercise; mode: SwapMode } | { error: string }>('workout.changeSessionExercise', {
        sessionId,
        fromId: current.id,
        toId: id,
        mode,
        fromLogged,
      });
      if ('error' in res) fail(res.error);
      else onDone?.(res.exercise, res.mode);
    } catch {
      fail('신호가 없어 넣지 못했어요. 신호가 잡히면 다시 눌러 주세요.');
    } finally {
      setBusyId(null);
    }
  };

  const byId = useMemo(() => new Map((library ?? []).map((p) => [p.id, p])), [library]);
  const inPlan = useMemo(() => new Set(inPlanIds), [inPlanIds]);
  const blocked = useMemo(() => new Set(choices?.blockedIds ?? []), [choices]);
  /* 별은 공용 저장소의 값 — 운동 영상 · 운동 진행에서 바꾼 것이 바로(~/training/favorites). 서버가 준 즐겨찾기 차례 뒤에 이 앱에서 새로 단 것 */
  const favs = useFavs();
  const served = new Set(choices?.favoriteIds ?? []);
  const favoriteIds = [
    ...(choices?.favoriteIds ?? []).filter((id) => favs.fav('exercise', id, true)),
    ...(library ?? []).flatMap((p) => (!served.has(p.id) && favs.fav('exercise', p.id, false) ? [p.id] : [])),
  ];
  const favorites = new Set(favoriteIds);
  const pickable = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const found = id === current.id ? undefined : byId.get(id);
      return found ? [found] : [];
    });
  /* 별이 바뀌면(공용 저장소) 다시 줄 세운다 — 수백 개라 그릴 때마다 해도 가볍다 */
  const text = query.trim();
  const matched = (library ?? [])
    .filter((p) => p.id !== current.id && (matchesSearch(p.title, text) || matchesSearch(p.category, text)))
    .sort((a, b) => Number(!!a.missing?.length) - Number(!!b.missing?.length)
      || Number(favorites.has(b.id)) - Number(favorites.has(a.id)));
  const halted = choices?.halted ?? null;
  const kind = (p: SwapPick) => `${p.category} · ${equipmentLabel(p.equipment, p.id)}`;

  const row = (p: SwapPick, sub: string) => {
    const already = inPlan.has(p.id);
    const unsafe = blocked.has(p.id);
    const off = already || halted != null || busyId != null;
    /* 썸네일 — 옛 서버는 칸이 없다(undefined) */
    const thumb = p.thumbUrl;
    return (
      <View key={p.id} style={[st.pick, { backgroundColor: c.card, borderColor: c.line }]}>
        {thumb ? <Thumb uri={thumb} style={[st.pickThumb, { backgroundColor: c.chip }]} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[st.bodyBold, { color: c.ink }]}>
            {favorites.has(p.id) ? '★ ' : ''}
            {p.title}
          </Text>
          <Text style={[st.tiny, { color: c.muted }]}>{sub}</Text>
          {p.prescription ? <Text style={[st.tiny, { color: c.muted }]}>{p.prescription}</Text> : null}
          {p.missing?.length ? <Text style={[st.tiny, { color: c.warn }]}>준비물 확인 · {p.missing.join(' · ')}</Text> : null}
          {unsafe && !halted ? <Text style={[st.tiny, { color: c.warn }]}>오늘 몸 상태에는 권하지 않는 운동이에요</Text> : null}
          {error?.id === p.id ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[st.error, { color: c.danger, backgroundColor: c.danger + '14', marginTop: 4 }]}>
              {error.text}
            </Text>
          ) : null}
        </View>
        <Press
          accessibilityLabel={`${p.title} ${already ? '목록에 있음' : mode === 'replace' ? '바꾸기' : '더하기'}`}
          onPress={() => confirmMissingEquipment(p, mode === 'replace' ? '바꾸기' : '더하기', () => void pick(p.id))}
          disabled={off}
          accessibilityRole="button"
          style={[st.pickBtn, { backgroundColor: already || halted ? c.chip : c.action, opacity: off && !already ? 0.6 : 1 }]}
        >
          <Text style={[st.smallBold, { color: already || halted ? c.muted : c.onAction }]}>
            {busyId === p.id ? '넣는 중…' : already ? '목록에 있음' : mode === 'replace' ? '바꾸기' : '더하기'}
          </Text>
        </Press>
      </View>
    );
  };

  const empty = (text: string) => <Text style={[st.empty, { backgroundColor: c.chip, color: c.muted }]}>{text}</Text>;
  const favoritePicks = pickable(favoriteIds);
  const recentPicks = pickable(choices?.recentIds ?? []);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={program ? (program.keepFromId ? '앞으로 계속 바꾸기' : '오늘만 바꾸기') : mode === 'replace' ? '운동 교체' : '운동 추가'}
      description={
        plan
          ? `‘${current.title}’ 대신 할 운동을 고르세요.`
          : program
          ? program.keepFromId
            ? `‘${current.title}’ 대신 앞으로 할 운동을 골라요.`
            : `‘${current.title}’ 대신 오늘 할 운동을 골라요.`
          : mode === 'replace'
            ? fromLogged
              ? `‘${current.title}’ 대신 남은 세트를 할 운동을 고르세요. 남긴 ${fromLogged}세트는 그대로예요.`
              : `‘${current.title}’ 대신 할 운동을 고르세요.`
            : `고른 운동을 ‘${current.title}’ 바로 다음에 더해요.`
      }
      c={c}
    >
      <View style={[st.tabs, { backgroundColor: c.chip }]} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Press
            select
            selected={tab === t.value}
            key={t.value}
            onPress={() => setTab(t.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.value }}
            style={[st.tab, tab === t.value ? { backgroundColor: c.card } : null]}
          >
            <Text style={[st.small, { color: c.ink, fontWeight: tab === t.value ? '700' : '500' }]}>{t.label}</Text>
          </Press>
        ))}
      </View>
      {tab === 'search' ? (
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
      ) : null}
      {halted ? <Text style={[st.error, { color: c.danger, backgroundColor: c.danger + '14' }]}>{halted}</Text> : null}
      {loadError ? (
        <View>
          {empty(loadError)}
          <Press accessibilityRole="button" onPress={() => { setLoadError(null); setRetry(n => n + 1); }} style={st.textBtn}>
            <Text style={[st.bodyBold, { color: c.link }]}>다시 시도</Text>
          </Press>
        </View>
      ) : !choices || !library ? (
        <Text style={[st.small, st.center, { color: c.muted, paddingVertical: 32 }]}>불러오는 중…</Text>
      ) : tab === 'similar' ? (
        choices.similar.length === 0 ? (
          empty(
            halted
              ? '오늘은 운동을 더하거나 바꿀 수 없어요.'
              : '오늘 장비와 몸 상태로 할 수 있는 비슷한 운동을 찾지 못했어요. ‘찾기’에서 골라 주세요.'
          )
        ) : (
          choices.similar.flatMap(({ id, reason }) => {
            const p = byId.get(id);
            return p ? [row(p, reason)] : [];
          })
        )
      ) : tab === 'mine' ? (
        favoritePicks.length === 0 && recentPicks.length === 0 ? (
          empty('아직 즐겨찾기도 최근에 한 운동도 없어요. 운동 메뉴(⋯)에서 즐겨찾기에 담으면 여기 모여요.')
        ) : (
          <>
            {favoritePicks.length > 0 ? <Text style={[st.section, { color: c.muted }]}>즐겨찾기</Text> : null}
            {favoritePicks.map((p) => row(p, kind(p)))}
            {recentPicks.length > 0 ? <Text style={[st.section, { color: c.muted }]}>최근에 한 운동</Text> : null}
            {recentPicks.map((p) => row(p, kind(p)))}
          </>
        )
      ) : matched.length === 0 ? (
        empty(`‘${query.trim()}’에 맞는 운동이 없어요.`)
      ) : (
        <>
          {matched.slice(0, limit).map((p) => row(p, kind(p)))}
          {matched.length > limit ? (
            <Press onPress={() => setLimit((n) => n + PAGE)} accessibilityRole="button" style={st.textBtn}>
              <Text style={[st.bodyBold, { color: c.link }]}>{matched.length - limit}개 더 보기</Text>
            </Press>
          ) : null}
        </>
      )}
      {plan ? null : (
        <Text style={[st.tiny, st.center, { color: c.muted }]}>
          {program ? (program.keepFromId ? '이 운동이 나오는 세션마다 바뀌어요.' : '오늘 세션에만 바뀌어요.') : '오늘 진행 중인 운동에만 적용돼요.'}
        </Text>
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8, gap: 8 },
  title: TYPE.section,
  desc: { fontSize: 15, marginTop: 4, lineHeight: 21 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8 },
  scroll: { paddingHorizontal: 20, paddingBottom: 24, gap: 8 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  fitWrap: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  fitCard: { maxHeight: '88%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, overflow: 'hidden' },
  fitScroll: { flexGrow: 0, flexShrink: 1 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 8 },
  error: { fontSize: 13, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
  small: TYPE.sub,
  smallBold: { fontSize: 13, fontWeight: '600' },
  tiny: { fontSize: 11, lineHeight: 16 },
  body: TYPE.body,
  bodyBold: TYPE.card,
  center: { textAlign: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingLeft: 8, paddingVertical: 4 },
  listMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  listNo: { width: 20, textAlign: 'center', fontSize: 13, fontVariant: ['tabular-nums'] },
  listTitle: { fontSize: 15 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  big: { height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  bigText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  textBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  note: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, gap: 4, overflow: 'hidden' },
  guide: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  guideHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12 },
  guideBody: { borderTopWidth: StyleSheet.hairlineWidth, padding: 12, gap: 10 },
  guideNote: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  question: { fontSize: 17, fontWeight: '700', marginTop: 8 },
  levels: { flexDirection: 'row', gap: 4, marginTop: 8 },
  level: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  levelText: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  levelEnds: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  input: { minHeight: 64, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, fontSize: 17, textAlignVertical: 'top' },
  tabs: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  tab: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  search: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 17 },
  section: { fontSize: 11, fontWeight: '600', marginTop: 8 },
  pick: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  pickThumb: { width: 48, height: 48, borderRadius: 8 },
  pickBtn: { minHeight: 44, borderRadius: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  empty: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 24, textAlign: 'center', fontSize: 13, lineHeight: 18, overflow: 'hidden' },
});
