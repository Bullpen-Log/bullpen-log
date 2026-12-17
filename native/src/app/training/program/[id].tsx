import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  PROGRAM_ADVANCE_NOTE,
  PROGRAM_EQUIPMENT_NOTE,
  isScheduledOnly,
  programChoiceList,
  programDef,
  programOutline,
  sessionTitle,
  type PerWeek,
} from '@/lib/program/program';
import { withJosa } from '@/lib/korean';
import { rpc, RpcError } from '~/lib/rpc';
import { showAppAlert } from '~/shell/app-dialog';
import { toast } from '~/shell/toast';
import { act } from '~/mechanics/parts';
import { RADIUS, SPACE, SURFACE, TYPE, usePalette, withAlpha } from '~/lib/ui';
import { CONTENT_MAX, READABLE } from '~/lib/layout';
import { useDockBottom, useDockCircleHere } from '~/coach/dock-room';
import { dockRowFits, readableLeft } from '~/coach/dock-model';
import { Segmented, SectionHead } from '~/shell/heading';
import { layoutMove } from '~/home/day-card';
import { Icon } from '~/shell/icon';
import { fadeIn } from '~/shell/motion';
import { Press } from '~/shell/press';
import { openCheckin } from '~/shell/web-nav';
import { OVER, OVER_SHADOW, PhotoBadges, PhotoFace, PROGRAM_COVERS } from '~/training/program-cards';
import { newRequestId, useTrainingToday } from '~/training/program/data';
import { RepinSheet } from '~/training/today/program-start';
import { FlowBar, FooterActions, type FooterAction } from '~/videos/flow-parts';

/**
 * 프로그램 상세(2026-10-30 확정 시안 01) — 트레이닝 탭의 프로그램 카드를 누르면 연다. 보기만 한다: 열었다고 등록 · 세션 · 진도가 바뀌지 않는다.
 *
 * 차례(2026-11-22 김민 "난잡하고 조잡해" — 다시 짬): 머리 카드(커버 · 이름 · 요약 · 기간/한 주에/모두 숫자 셋 · 주당 횟수 고르개) → 진도 →
 * 주차별 일정(주 고르개 하나 · 세션마다 카드, 지난주와 달라진 양은 파랑) → 안내(이런 분께 · 진행 방식 · 효과 · 장비 · 접힌 자세한 규칙) → 아래 고정 단추.
 * 예전의 '운동 구성'(첫 주 세션 탭)은 1주차 일정과 같은 내용이라 합쳤고, 대상 · 장비 상자는 안내와 겹쳐 뺐다.
 *
 * 단추는 서버의 오늘 판정을 그대로 따른다(app-training.loadAppTrainingToday): 시작 전이면 [시작 준비], 이 프로그램을 하는 중이면 오늘 상태에 따라
 * [오늘 운동 확인] · [운동 이어하기] · [체크인하기], 다른 프로그램을 하는 중이면 [진행 중 프로그램 보기], 오늘 일정을 이미 만든 날 · 자격이 안 되는
 * 날은 까닭만. 숨김 · 옛 프로그램은 새로 보이지 않는다(하는 중인 사람만 자기 프로그램을 본다).
 */
export default function ProgramDetailScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { id, perWeek: pwParam } = useLocalSearchParams<{ id: string; perWeek?: string }>();
  const { data, failed, reload } = useTrainingToday();
  const choice = programChoiceList().find((p) => p.id === id) ?? null;
  const def = choice ? programDef(choice.id) : null;
  const card = data?.programCard ?? null;
  const isThis = card != null && card.programId === id;
  const otherActive = card != null && !isThis;
  const [perWeekPick, setPerWeekPick] = useState<PerWeek | null>(pwParam === '2' ? 2 : pwParam === '3' ? 3 : null);
  const [week, setWeek] = useState(0);
  const [sel, setSel] = useState(0);
  const [repin, setRepin] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startingRef = useRef(false);
  const weekScroll = useRef<ScrollViewInstance>(null);
  const [lastData, setLastData] = useState({ data, id });
  if (lastData.data !== data || lastData.id !== id) {
    setLastData({ data, id });
    setError(null);
  }
  const [starting, setStarting] = useState(false);
  /* 등록 요청 번호 — 다시 눌러도(응답 유실) 같은 번호라 둘이 생기지 않는다(서버 startProgram) */
  const requestId = useRef<string | null>(null);

  /* 다른 화면(오늘 운동 · 체크인)에서 돌아오면 판정을 다시 읽는다 */
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) void reload();
      focused.current = true;
    }, [reload])
  );

  const perWeeks = def?.perWeek ?? [];
  /* 하는 중이면 그 주당 횟수, 아니면 3번(되는 프로그램만) */
  const perWeek: PerWeek = perWeekPick ?? (isThis && card && (card.perWeek === 2 || card.perWeek === 3) ? card.perWeek : perWeeks.includes(3) ? 3 : 2);
  const outline = def ? programOutline(def, perWeek, data?.programHolds) : null;

  /* 첫 조회 또는 진도 변경 때만 현재 세션으로 옮긴다. 둘러보는 동안에는 선택한 주를 유지한다. */
  const day = isThis && card?.perWeek === perWeek ? card.day : 1;
  const preview = `${id}:${perWeek}:${day}`;
  const [shown, setShown] = useState('');
  if (shown !== preview && outline) {
    setShown(preview);
    const i = Math.max(0, outline.weekRows.findIndex((w) => w.days.some((d) => d.day === day)));
    setWeek(i);
    setSel(Math.max(0, outline.weekRows[i].days.findIndex((d) => d.day === day)));
  }

  /* 숨김 · 옛 프로그램 — 새로 보이지 않는다. 하는 중인 사람에게만 짧은 안내 */
  if (!choice || !def || !outline) {
    return (
      <View style={{ flex: 1, paddingTop: inset.top, backgroundColor: c.page }}>
        <FlowBar title="프로그램" onBack={() => router.back()} />
        <View style={{ padding: 24, gap: 12 }}>
          {isThis && card ? (
            <>
              <Text style={[TYPE.hero, { color: c.ink }]}>{card.name}</Text>
              <Text style={[TYPE.body, { color: c.muted }]}>지금은 새로 고를 수 없는 프로그램이에요. 하던 기록은 그대로 남아 있어요.</Text>
            </>
          ) : (
            <Text style={[TYPE.body, { color: c.muted }]}>지금은 볼 수 없는 프로그램이에요.</Text>
          )}
        </View>
      </View>
    );
  }

  const ps = data?.programStart ?? null;
  const blocked = choice.audience === 'basics' ? (ps?.basicsBlocked ?? null) : (ps?.blocked ?? null);
  const doneThis = data?.programDone != null && data.programDone.name === choice.name;

  /** 확인 창 뒤 서버 동작 — 끝나면 알리고 다시 읽는다(그만두기). 하는 동안 · 실패는 아래 고정 단추 위 한 곳에 */
  const confirm = (head: string, detail: string, label: string, pendingLabel: string, action: string, doneText: string) =>
    showAppAlert(head, detail, [
      { text: '취소', style: 'cancel' },
      {
        text: label,
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setPending(pendingLabel);
            setError(null);
            const r = await act<{ ok: true }>(action);
            setPending(null);
            if ('error' in r) return setError(r.error);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            toast(doneText);
            await reload();
          })();
        },
      },
    ]);

  /* 정해 둔 운동만 하는 프로그램은 시작 준비 없이 여기서 바로 등록한다(2026-12-06 김민 — 경력 · 장비는 묻지 않는다) */
  const startNow = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    requestId.current ??= newRequestId();
    setStarting(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const r = await rpc<{ ok: true } | { error: string; code?: string }>('program.startProgram', { programId: choice.id, perWeek, requestId: requestId.current });
      if ('ok' in r) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        toast('프로그램을 시작했어요');
        void reload();
        if (router.canDismiss()) router.dismissAll();
        router.push('/training-today?source=program' as Href);
        return;
      }
      if (r.code === 'exists' && (await reload())?.programCard) return;
      setError(r.error);
    } catch (e) {
      if (e instanceof RpcError && e.code === 'redirect' && e.to) router.push(e.to as Href);
      else setError('신호가 약해요. 다시 눌러 주세요.');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  /* 아래 고정 단추 — 서버 판정 그대로 */
  let primary: FooterAction | null = null;
  let note: string | null = null;
  if (!data) {
    primary = failed ? { label: '다시 불러오기', onPress: () => void reload() } : { label: '불러오는 중', onPress: () => undefined, busy: true };
    note = failed ? '시작할 수 있는지 확인하지 못했어요. 설명은 그대로 볼 수 있어요.' : null;
  } else if (isThis && card) {
    if (card.todayState === 'active') {
      primary = { label: `${card.day}번 세션 이어하기`, icon: 'play', onPress: () => router.push('/workout' as Href) };
    } else if (card.todayState === 'finished') {
      note = `오늘 운동을 마쳤어요.${card.nextLabel ? ` 다음 세션 · ${sessionTitle(card.nextLabel)}` : ''}`;
      primary = { label: '오늘 운동 확인', onPress: () => router.push('/training-today' as Href) };
    } else if (card.kind === 'needCheckin') {
      primary = { label: '체크인하기', onPress: () => openCheckin() };
      note = '체크인을 남기면 오늘 몸 상태에 맞춰 정해요.';
    } else if (card.kind === 'done') note = '프로그램을 다 마쳤어요.';
    else if (card.kind === 'go' && card.canStart) {
      primary = { label: `${card.day}번 세션 시작`, icon: 'play', onPress: () => router.push('/workout?start=program' as Href) };
    } else {
      primary = { label: '오늘 운동 확인', onPress: () => router.push('/training-today' as Href) };
      if (card.kind === 'otherMode') note = '오늘은 다른 운동을 시작했어요. 이 세션은 다음에 해요.';
      else if (card.kind === 'painWait') note = '통증 기록이 있어 프로그램을 잠시 쉬어요.';
      else if (card.kind === 'go') note = '이번 세션에 할 수 있는 운동이 남아 있지 않아요.';
      else note = card.restText ?? '오늘은 쉬어요.';
    }
  } else if (otherActive && card) {
    primary = card.programId
      ? { label: '진행 중 프로그램 보기', onPress: () => router.replace(`/training/program/${card.programId}` as Href) }
      : { label: '진행 중 프로그램 보기', onPress: () => router.push('/training-today' as Href) };
    note = `지금 ${withJosa(card.name, '을/를')} 하고 있어요. 바꾸려면 그 프로그램을 먼저 그만둬요.`;
  } else if (ps == null) {
    note = '지금은 프로그램을 시작할 수 없어요.';
  } else if (blocked) {
    note = `${blocked.reason} ${blocked.action}`;
  } else if (isScheduledOnly(def, perWeek) && !ps.needBirth) {
    primary = { label: '프로그램 시작', busy: starting, onPress: () => void startNow() };
  } else {
    /* 고를 운동이 있는 프로그램 · 생년월일이 없는 옛 계정은 시작 준비에서 */
    primary = { label: '시작 준비', onPress: () => router.push({ pathname: '/training/program-start' as never, params: { id: choice.id, perWeek: String(perWeek) } }) };
  }
  /* 그만두는 중이면 단추를 막고 그 위에 진행을, 시작 · 그만두기 실패는 여기 한 곳에만(본문 끝에도 같은 글이 겹쳐 보였다) */
  if (pending) note = pending;
  else if (error) note = error;

  const wk = outline.weekRows[Math.min(week, outline.weekRows.length - 1)];
  const dayRow = wk.days[Math.min(sel, wk.days.length - 1)];
  /* 정해 둔 운동만 하는 프로그램은 박스를 안 쓰고, 메디신볼은 던지기 칸(선택)이 있을 때만(스퍼트) */
  const throws = outline.weekRows.some((w) => w.days.some((d) => d.items.some((it) => it.optionalSlot)));
  const lead = def.intro ?? [choice.summary, choice.how].filter(Boolean).join(' ');
  /* 좌우 각각 하는 운동 — 카드 목록과 같게(서버가 정해 둔 운동 이름만 보낸다) */
  const perSide = new Set(data?.perSideTitles ?? []);
  const phases = def.phases ?? [];
  /* '1~3주'처럼 긴 주차는 동그라미에 안 들어가 알약으로 넓힌다(모든 단계 같은 폭) */
  const dotW = phases.some((ph) => ph.when.length > 2) ? 52 : 32;

  return (
    <View style={{ flex: 1, paddingTop: inset.top, backgroundColor: c.page }}>
      <FlowBar title="프로그램" onBack={() => router.back()} backLabel="뒤로 가기" />
      <ScrollView contentContainerStyle={[{ padding: SPACE.side, gap: 28, paddingBottom: 32 }, READABLE]}>
        {/* 머리 — 트레이닝 탭 카드와 같은 사진 · 기간 · 이름 */}
        <View style={[st.hero, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
          <PhotoFace source={PROGRAM_COVERS[choice.id]} />
          <PhotoBadges p={choice} c={c} active={isThis} />
          <View style={st.heroCopy}>
            <Text style={[OVER_SHADOW, { color: OVER.meta, fontSize: 12, fontWeight: '600' }]}>
              {outline.weeks}주 · 주 {perWeek}회 · {outline.totalDays}세션
            </Text>
            <Text accessibilityRole="header" numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={[st.heroName, OVER_SHADOW, { color: OVER.ink }]}>
              {choice.name}
            </Text>
          </View>
        </View>

        {/* 설명 — 어떤 프로그램인지 · 주차 흐름 */}
        <View style={{ gap: 20 }}>
          <Text style={[TYPE.reading, { color: c.ink }]}>{lead}</Text>
          {phases.length > 0 ? (
            <View style={st.steps}>
              <View style={[st.stepLine, { left: dotW / 2 - 0.5, backgroundColor: c.line }]} />
              {phases.map((ph, i) => {
                const last = i === phases.length - 1;
                return (
                  <View key={ph.when} style={st.step} accessible accessibilityLabel={`${ph.when}, ${ph.title}. ${ph.text}`}>
                    <View style={[st.dot, { width: dotW, backgroundColor: last ? c.action : c.chip }]}>
                      <Text style={{ color: last ? c.onAction : c.link, fontSize: 12, fontWeight: '700' }}>{ph.when}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 2, paddingTop: 5 }}>
                      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{ph.title}</Text>
                      <Text style={[TYPE.sub, { color: c.muted }]}>{ph.text}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>

        {/* 진행 중이면 실제 진도 — 완료와 건너뜀을 따로 */}
        {isThis && card ? (
          <View style={[st.card, SURFACE.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <Text style={[TYPE.card, { color: c.ink }]}>{sessionTitle(card.dayLabel)}</Text>
            <View accessibilityRole="progressbar" accessibilityLabel="프로그램 진행" accessibilityValue={{ min: 0, max: card.total, now: card.completed + card.skipped }} style={[st.bar, { backgroundColor: withAlpha(c.ink, 0.08) }]}>
              <View style={{ width: `${(card.completed / card.total) * 100}%`, backgroundColor: c.action }} />
              <View style={{ width: `${(card.skipped / card.total) * 100}%`, backgroundColor: withAlpha(c.action, 0.35) }} />
            </View>
            <Text style={[TYPE.sub, { color: c.muted }]}>
              완료 {card.completed} · 건너뜀 {card.skipped} / {card.total}세션
            </Text>
          </View>
        ) : doneThis ? (
          <View style={[st.card, SURFACE.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <Text style={[TYPE.card, { color: c.ink }]}>이 프로그램을 다 마쳤어요</Text>
            <Text style={[TYPE.sub, { color: c.muted }]}>
              완료 {data?.programDone?.completed} · 건너뜀 {data?.programDone?.skipped} · {data?.programDone?.weeks}주
            </Text>
          </View>
        ) : null}

        {/* 세션 미리보기 — 주차 · 세션을 골라 하나씩(진도는 바뀌지 않는다). 무게는 사람마다라 세트 · 횟수만 */}
        <View style={{ gap: 12 }}>
          <SectionHead title="세션 미리보기" />
          {perWeeks.length > 1 ? (
            <Segmented
              label="한 주에 몇 번"
              options={perWeeks.map((n) => ({ value: String(n), label: `주 ${n}회` }))}
              value={String(perWeek)}
              onChange={(v) => {
                setPerWeekPick(v === '2' ? 2 : 3);
                setWeek(0);
                setSel(0);
              }}
            />
          ) : null}
          {outline.weekRows.length > 7 ? (
            /* 주가 많으면(웨이브 12주) 한 줄에 몰지 않고 옆으로 민다 — 같은 고르개 모양, 칸 폭은 그대로(2026-12-06 김민) */
            <ScrollView
              key={preview}
              ref={weekScroll}
              onContentSizeChange={() => weekScroll.current?.scrollTo({ x: Math.max(0, week - 1) * 60, animated: false })}
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityRole="radiogroup"
              accessibilityLabel="주차"
              style={[st.weekTrack, { backgroundColor: c.chip }]}
              contentContainerStyle={st.weekRow}
            >
              {outline.weekRows.map((w, i) => {
                const on = i === week;
                return (
                  <Press
                    key={w.week}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setWeek(i);
                      setSel(0);
                    }}
                    style={[st.weekCell, on && { backgroundColor: c.raised, boxShadow: c.float }]}
                  >
                    <Text style={{ color: on ? c.ink : c.muted, fontSize: 13, fontWeight: on ? '600' : '500', fontVariant: ['tabular-nums'] }}>{w.week}주</Text>
                  </Press>
                );
              })}
            </ScrollView>
          ) : (
            <Segmented
              label="주차"
              options={outline.weekRows.map((w, i) => ({ value: String(i), label: `${w.week}주` }))}
              value={String(week)}
              onChange={(v) => {
                setWeek(Number(v));
                setSel(0);
              }}
            />
          )}
          {wk.light || wk.note ? (
            <Text style={[TYPE.sub, { color: c.muted, paddingHorizontal: 4 }]}>{[wk.light ? '가볍게 하는 주예요' : null, wk.note].filter(Boolean).join(' · ')}</Text>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {wk.days.map((d, i) => {
              const on = i === sel;
              return (
                <Press
                  key={d.day}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setSel(i)}
                  style={[st.chip, on ? { backgroundColor: c.ink } : { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
                >
                  <Text style={{ color: on ? c.page : c.muted, fontSize: 13, fontWeight: '600' }}>{d.day}번 세션</Text>
                </Press>
              );
            })}
          </ScrollView>
          <Animated.View key={`${perWeek}-${dayRow.day}`} entering={fadeIn} style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            {dayRow.items.map((it, j) => (
              <View key={`${it.variant}-${j}`} style={[st.row, j > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <Text style={[TYPE.body, { color: c.ink }]} lineBreakStrategyIOS="hangul-word">
                  {it.optionalSlot ? <Text style={{ color: c.link, fontWeight: '600' }}>선택 · </Text> : null}
                  {it.title ?? it.label}
                  {it.assist ? <Text style={{ color: c.muted, fontSize: 12 }}>{'  '}보조</Text> : null}
                </Text>
                <Text style={[TYPE.sub, TYPE.numInline, { color: c.muted }]}>
                  {it.dose}
                  {it.title && perSide.has(it.title) ? ' · 좌우 각각' : ''}
                </Text>
              </View>
            ))}
          </Animated.View>
        </View>

        <View style={[st.gear, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>사용하는 장비</Text>
          {choice.required.length > 0 ? (
            <View style={st.gearWrap}>
              {choice.required.map((e) => (
                <View key={e} style={[st.gearChip, { backgroundColor: c.chip }]}>
                  <Text numberOfLines={1} style={[TYPE.sub, { color: c.ink }]}>
                    {e}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[TYPE.body, { color: c.ink }]}>맨몸으로 할 수 있어요</Text>
          )}
          {throws ? <Text style={[TYPE.sub, { color: c.muted }]}>{PROGRAM_EQUIPMENT_NOTE}</Text> : null}
          <Text style={[TYPE.sub, { color: c.muted }]}>{PROGRAM_ADVANCE_NOTE}</Text>
        </View>

        {/* 진행 중 — 고정 운동 바꾸기 · 그만두기(기존 확인 절차 그대로) */}
        {isThis && card ? (
          <Animated.View layout={layoutMove} style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            {!isScheduledOnly(def, perWeek) ? (
              <Press accessibilityRole="button" onPress={() => setRepin(true)} style={st.foldRow}>
                <Text style={[TYPE.body, { flex: 1, color: c.ink, fontWeight: '600' }]}>고정 운동 바꾸기</Text>
                <Icon name="chevron-right" size={16} color={c.muted} />
              </Press>
            ) : null}
            <Press
              accessibilityRole="button"
              disabled={pending != null}
              onPress={() =>
                confirm('프로그램을 그만둘까요?', '지금 하던 프로그램은 여기서 끝나요. 기록은 남아요.', '그만두기', '그만두는 중…', 'program.stopProgram', '프로그램을 그만뒀어요')
              }
              style={[st.foldRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <Text style={[TYPE.body, { flex: 1, color: c.danger, fontWeight: '600' }]}>프로그램 그만두기</Text>
            </Press>
          </Animated.View>
        ) : null}
      </ScrollView>
      <ProgramFooter primary={primary} note={note} noteTone={!pending && error ? 'danger' : undefined} locked={pending != null} />
      {repin && card ? (
        <RepinSheet pinned={card.pinned} onClose={() => setRepin(false)} c={c} a={{ reload: async () => void (await reload()), start: () => undefined, starting: false, checkin: () => undefined, generate: async () => null, web: () => undefined }} />
      ) : null}
    </View>
  );
}

/**
 * 아래 고정 단추 · 안내(TRAINING-UX-ACCESS-01 R1). 단추가 있으면 공용 FooterActions 그대로 — 코치 동그라미가 단추 줄 끝 칸에 선다.
 * 단추 없이 안내만 있는 날(막힌 날 · 마친 날 · 쉬는 날)은 공용 막대가 동그라미 칸을 만들지 않아 기본 자리 동그라미가
 * 안내 끝을 덮었다 → 이 화면 안에서만 같은 모양의 막대에 안내를 담고, 밑을 동그라미 윗변 + 16 까지 비운다(useDockBottom — 코치를 못 쓰면 원래 여백).
 * 단추 줄이 좁아 동그라미가 줄 위로 가는 폭(줄 칸이 안 맞음)에서도 그 동그라미가 안내를 덮으므로, 같은 방법으로 단추 · 안내를 함께 올린다.
 * 줄 칸 판정은 공용 막대의 칸(DockRowSlot: 양옆 readableLeft(창, 16) · 사이 4 · 최소 160)과 같게 본다.
 */
export function ProgramFooter({
  primary: action,
  note,
  noteTone,
  locked = false,
}: {
  primary: FooterAction | null;
  note: string | null;
  noteTone?: 'danger';
  locked?: boolean;
}) {
  /* locked — 그만두는 중이라 단추를 막는다 */
  const lastPush = useRef(0);
  const primary = action && {
    ...action, disabled: locked || action.disabled,
    onPress: () => {
      const now = Date.now();
      if (now - lastPush.current < 1000) return;
      lastPush.current = now;
      action.onPress();
    },
  };
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { width: win } = useWindowDimensions();
  const here = useDockCircleHere();
  const bottom = useDockBottom(Math.max(inset.bottom, 12));
  const side = readableLeft(win, 16, CONTENT_MAX);
  const rowSlot = dockRowFits(win, side, side, 4, 160);
  if (!note || (action && (!here || rowSlot))) return <FooterActions primary={primary} note={note} noteTone={noteTone} />;
  return (
    <View style={[st.footer, { paddingBottom: bottom, backgroundColor: c.page, borderTopColor: c.line }, READABLE]}>
      <FooterActions inline primary={primary} note={note} noteTone={noteTone} />
    </View>
  );
}

const st = StyleSheet.create({
  /* 공용 FooterActions 의 바닥 막대와 같은 모양(videos/flow-parts.tsx styles.footer) */
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, width: '100%', alignSelf: 'center' },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  hero: { minHeight: 210, borderRadius: RADIUS.card, overflow: 'hidden', justifyContent: 'space-between' },
  heroCopy: { paddingHorizontal: 18, paddingBottom: 16, gap: 4 },
  heroName: { fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7 },
  steps: { gap: 14 },
  stepLine: { position: 'absolute', top: 16, bottom: 16, width: StyleSheet.hairlineWidth },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  dot: { height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  weekTrack: { flexGrow: 0, borderRadius: 28 },
  weekRow: { padding: 4, gap: 4 },
  weekCell: { minWidth: 56, minHeight: 44, paddingHorizontal: 12, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: { gap: 2, minHeight: 44, paddingHorizontal: 18, paddingVertical: 12 },
  gear: { borderRadius: RADIUS.inset, paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  gearWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  gearChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  foldRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: SPACE.pad, paddingVertical: 12 },
});
