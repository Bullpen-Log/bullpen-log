import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ThrowingProgram } from '@/lib/mechanics/throwing-catalog';
import { addDays } from '@/lib/mechanics/throwing';
import { VELO_DAYS, VELO_START_AHEAD_WEEKS } from '@/lib/mechanics/throwing-calendar';
import { CoachBubble, MineBubble } from '~/coach/chat-bubbles';
import { ComposerGlow } from '~/coach/chat-composer';
import { GLOW } from '~/coach/chat-follow';
import { CoachGlassButton } from '~/coach/coach-glass';
import { DM, chatChrome, coachAvatar } from '~/coach/chat-edges';
import { CoachAvatarView, DayDivider, HeaderVeil } from '~/coach/chat-veil';
import { useCoachDockSlot } from '~/coach/dock-store';
import type { Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { s } from '~/training/screen';
import {
  INTRO_STEPS,
  MANUAL_START,
  NOT_READY_LABEL,
  initialSurvey,
  normalizeStartInput,
  surveyConfirmations,
  surveyCtx,
  surveyDayLabel,
  surveyDraft,
  surveyReduce,
  surveyView,
  type SurveyAction,
  type SurveyCtx,
  type SurveyDraft,
  type SurveyGuide,
  type SurveyStart,
  type SurveyState,
} from '~/training/velocity-survey-model';
import { Reason } from './velocity-ui';

/** 실제 코치 대화의 표시 요소만 사용한다. 대화 저장 · AI 요청 없이 서버의 등록 조건을 그대로 따른다. */
const AVATAR = coachAvatar('ai', 'ko');
export type SurveySync = { refreshing: boolean; refresh: () => void; failed: string | null; load: () => void };

// 프로그램 설문은 짧은 문답과 첨부 카드를 같은 폭으로 읽는다.
// 참고 DM의 수신 말풍선은 열의 1/7에서 시작해 6/7에서 끝난다.
const GROUP_INSET = 8;
const MESSAGE_GAP = 2;
const COLUMN_MAX = DM.readMax + DM.gutter * 2;
const REVEAL_MS = 280;
const SEND_MS = 260;
const TYPING_HEIGHT = 38;
type Turn = { survey: SurveyState; shown: number; phase: 'normal' | 'sending' | 'sent' | 'revealing' };
type Event = (SurveyAction & { source: SurveyState; animateReply: boolean }) | { type: 'deliver'; turn: Turn; reduced: boolean };

function advance(turn: Turn, action: Event, ctx: SurveyCtx): Turn {
  if (action.type === 'deliver') {
    // 이전, 고치기, 닫기 직전에 예약한 메시지는 새 질문으로 넘어오지 않는다.
    if (action.turn !== turn) return turn;
    if (turn.phase === 'sending') return { ...turn, phase: 'sent' };
    if (turn.phase === 'revealing') return { ...turn, phase: 'normal' };
    return { ...turn, shown: turn.shown + 1, phase: action.reduced ? 'normal' : 'revealing' };
  }
  // 이미 처리한 질문의 연속 터치가 앞 질문까지 되돌리지 않도록 한다.
  if (turn.survey !== action.source) return turn;
  const survey = surveyReduce(turn.survey, action, ctx);
  if (survey === turn.survey) return turn;
  const { transcript } = surveyView(survey, ctx);
  let shown = transcript.length;
  if (action.type === 'notReady' || (action.type === 'answer' && !survey.manual)) {
    // 내 답까지는 즉시 보여 주고, 이번 차례의 코치 말만 한 개씩 보낸다.
    while (shown && transcript[shown - 1].from === 'coach') shown--;
  }
  const sending = action.animateReply && survey.answers.length > turn.survey.answers.length;
  return { survey, shown, phase: sending ? 'sending' : 'normal' };
}

// 짧은 대화에서는 화면이 움직이지 않아 내 답이 갑자기 나타난다.
// 전송 위치는 처음부터 확보하고 말풍선만 아래에서 올린다. 본문 노드는 교체하지 않는다.
function SentReply({ active, children }: { active: boolean; children: ReactNode }) {
  const progress = useSharedValue(active ? 0 : 1);
  useLayoutEffect(() => {
    if (!active) return;
    progress.set(withTiming(1, { duration: SEND_MS, easing: Easing.linear }));
    return () => {
      cancelAnimation(progress);
      progress.set(1);
    };
  }, [active, progress]);
  const motion = useAnimatedStyle(() => {
    const t = progress.get();
    const rest = 1 - t;
    return { opacity: t * (2 - t), transform: [{ translateY: 18 * rest * rest * rest }] };
  });
  return <Animated.View testID={active ? 'velocity-sending' : undefined} style={motion}>{children}</Animated.View>;
}

function Dot({ index, phase, c }: { index: number; phase: SharedValue<number>; c: Palette }) {
  const motion = useAnimatedStyle(() => {
    const wave = 0.5 - 0.5 * Math.cos((phase.get() - index * 0.18) * Math.PI * 2);
    return { opacity: 0.46 + wave * 0.54, transform: [{ translateY: -wave * 3 }, { scale: 1 + wave * 0.16 }] };
  });
  return <Animated.View testID="velocity-typing-dot" style={[st.dot, { backgroundColor: c.ink }, motion]} />;
}

function Typing({ c }: { c: Palette }) {
  const reduced = useReducedMotion();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    phase.set(withRepeat(withTiming(1, { duration: 940, easing: Easing.linear }), -1));
    return () => cancelAnimation(phase);
  }, [phase, reduced]);
  return (
    <View accessible accessibilityLabel="프로그램 코치가 입력 중입니다" style={st.coachRow}>
      <CoachAvatarView avatar={AVATAR} size={DM.inlineAvatar} c={c} />
      <View style={[st.typing, { backgroundColor: c.chip }]}>
        {[0, 1, 2].map((i) => <Dot key={i} index={i} phase={phase} c={c} />)}
      </View>
    </View>
  );
}

// 입력 표시와 같은 좌측 위 모서리에서 바탕을 펼친다.
// 문장의 최종 크기는 한 번만 잰다. 글자 자체를 늘리거나 매 프레임 대화 목록을 밀지 않는다.
function Arrival({ c, active, children }: { c: Palette; active: boolean; children: ReactNode }) {
  const progress = useSharedValue(active ? 0 : 1);
  useLayoutEffect(() => {
    if (!active) return;
    progress.set(withTiming(1, { duration: REVEAL_MS, easing: Easing.linear }));
    return () => {
      cancelAnimation(progress);
      progress.set(1);
    };
  }, [active, progress]);
  const expanding = useAnimatedStyle(() => {
    const t = progress.get();
    const open = 1 - Math.pow(1 - t, 3);
    return {
      width: `${open * 100}%`,
      height: `${open * 100}%`,
      opacity: Math.min(1, (1 - t) * 3),
    };
  });
  const message = useAnimatedStyle(() => {
    const t = Math.max(0, (progress.get() - 0.16) / 0.84);
    const remaining = (1 - t) * (1 - t);
    return { opacity: 1 - remaining, transform: [{ translateY: 6 * remaining }] };
  });
  return (
    <View style={st.arrival}>
      {active ? <Animated.View testID="velocity-arrival" pointerEvents="none" style={[st.opening, { backgroundColor: c.chip }, expanding]} /> : null}
      <Animated.View style={message}>{children}</Animated.View>
    </View>
  );
}

// 그림 안의 숫자와 이름도 실제 텍스트로 남겨 글자 확대와 화면 읽기를 지원한다.
const guideTitle = { plan: '16주 훈련 순서', week: '첫 주 일정', gear: '첫날 준비물', later: '이후 준비물' };
function GuideCard({ guide, width, c }: { guide: SurveyGuide; width: number; c: Palette }) {
  const [expanded, setExpanded] = useState(false);
  const { kind, rows } = guide;
  const { fontScale } = useWindowDimensions();
  const stacked = width < 246 * fontScale;
  const later = kind === 'later';
  const label = guideTitle[kind];
  const colors = [c.link, c.ok, c.warn, c.muted];
  return (
    <View style={{ marginTop: DM.innerGap, backgroundColor: c.chip, borderRadius: DM.outerRadius, overflow: 'hidden' }}>
      {kind === 'gear' ? (
        <View style={{ width: '100%', aspectRatio: 1.5 }}>
          <Image
            source={require('../../assets/training/velocity-first-day.jpg')}
            accessible
            accessibilityLabel="장비 예시 사진. 왼쪽은 밴드와 손목 중량, 가운데는 플라이오볼과 야구공, 오른쪽은 위로 던지기 공입니다."
            resizeMode="contain"
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      ) : null}
      {later ? (
        <Press
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? '이후 준비물 접기' : '이후 준비물 보기'}
          onPress={() => setExpanded((v) => !v)}
          style={{ minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center' }}
        >
          <Text style={[s.smallBold, { color: c.link }]}>{expanded ? '이후 준비물 접기  −' : '이후 준비물 보기  ＋'}</Text>
        </Press>
      ) : (
        <Text style={[s.body, { color: c.ink, fontWeight: '700', marginHorizontal: 14, marginTop: 12 }]}>
          {label}{kind === 'gear' ? ' · 예시' : ''}
        </Text>
      )}
      {!later || expanded ? (
        <View style={{ paddingHorizontal: 14, paddingTop: later ? 0 : 8, paddingBottom: 13, gap: 6 }}>
          {guide.strip && (!stacked || kind === 'plan') ? (
            <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 3, marginBottom: 4 }}>
              {guide.strip.map((group, index) => (
                <View key={index} style={{ flex: 1, gap: 4 }}>
                  {kind === 'week' ? (
                    <Text style={[s.smallBold, { color: c.ink, textAlign: 'center' }]}>{'월화수목금토일'[index]}</Text>
                  ) : null}
                  <View style={{ backgroundColor: colors[group] ?? c.link, borderRadius: 3, height: 7 }} />
                </View>
              ))}
            </View>
          ) : null}
          {rows.map((row, i) => (
            <View key={i} accessible style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? 2 : 10 }}>
              {kind === 'gear' ? (
                <Text style={[s.body, { color: c.ink, flexShrink: 1 }]}>{'·  ' + row.label}</Text>
              ) : (
                <>
                  <Text style={[s.body, { fontWeight: '600', color: guide.strip ? colors[i] ?? c.link : c.link, minWidth: stacked ? 0 : 82 * fontScale }]}>{row.label}</Text>
                  <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flexShrink: 1 }]}>{row.value}</Text>
                </>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function VeloSurvey({
  program, saving, start, top, final, onClose, sync, c,
}: {
  program: ThrowingProgram;
  saving: boolean;
  start: SurveyStart;
  top?: ReactNode;
  final: (draft: SurveyDraft, confirmations: { confirmations: string[]; confirms: string[] }, previous: ReactNode) => ReactNode;
  onClose: () => void;
  sync?: SurveySync;
  c: Palette;
}) {
  useCoachDockSlot('hidden', 2);
  const [ctx] = useState<SurveyCtx>(() => surveyCtx(program, start));
  const [turn, dispatch] = useReducer((t: Turn, a: Event) => advance(t, a, ctx), undefined, (): Turn => ({ survey: initialSurvey(), shown: 0, phase: 'normal' }));
  const view = surveyView(turn.survey, ctx);
  const msgs = view.transcript.slice(0, turn.shown);
  const incoming = view.transcript[turn.shown];
  const sending = turn.phase === 'sending';
  const revealing = turn.phase === 'revealing';
  const typing = !!incoming && !sending && !revealing;
  const waiting = !!incoming || revealing || sending;
  const review = !waiting && view.current === 'review';
  const draft = review ? surveyDraft(turn.survey, ctx) : null;
  const { width, height, fontScale } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const [pane, setPane] = useState({ width, height });
  const [header, setHeader] = useState(inset.top + 50);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const chrome = chatChrome({ areaH: pane.height - inset.top, fontScale, homePad: view.manual && keyboardOpen ? 0 : inset.bottom });
  const scroll = useRef<ScrollViewInstance>(null);
  const transcriptSize = useRef({ height: 0, content: 0 });
  const following = useRef(true);
  const userDrag = useRef(false);
  const [reading, setReading] = useState(false);
  const lastReply = useRef<number | null>(null);
  const reduced = useReducedMotion();

  // 짧은 답은 빠르게, 읽을 분량이 긴 안내는 한 박자 더 기다린다.
  // 내 답이 올라오는 시간도 원래의 첫 응답 대기 시간에 포함한다.
  const replyDelay = incoming ? 620 + Math.min(460, incoming.text.length * 6) : 0;
  const motionTime = sending ? SEND_MS : REVEAL_MS;
  const delay = sending || revealing ? (reduced ? 0 : motionTime) : replyDelay - (turn.phase === 'sent' ? SEND_MS : 0);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => dispatch({ type: 'deliver', turn, reduced }), delay);
    return () => clearTimeout(timer);
  }, [turn, delay, reduced, waiting]);

  const follow = useCallback(() => {
    if (!following.current || review) return;
    userDrag.current = false;
    scroll.current?.scrollToEnd({ animated: !reduced });
  }, [review, reduced]);
  useLayoutEffect(() => { follow(); }, [turn, follow]);

  function track({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) {
    // 새 메시지가 도착하면 앞선 자동 스크롤의 끝이 이미 지난 위치가 될 수 있다.
    if (!userDrag.current || review || view.manual) return;
    const away = contentSize.height - contentOffset.y - layoutMeasurement.height > 32;
    following.current = !away;
    setReading(away);
  }
  function resume() {
    userDrag.current = false;
    setReading(false);
    following.current = true;
  }
  function send(action: SurveyAction, event?: GestureResponderEvent) {
    if (saving || (waiting && action.type !== 'back')) return;
    const time = event?.nativeEvent?.timestamp;
    if (typeof time === 'number' && time > 0) {
      if (view.current.startsWith('confirm:') && lastReply.current != null && time >= lastReply.current && time - lastReply.current < 350) return;
      lastReply.current = time;
    }
    if (view.manual) Keyboard.dismiss();
    resume();
    // 답을 보내기 전 측정값으로 결정한다. 스크롤이 필요한 구간은 기존 이동을 그대로 둔다.
    const { height: viewport, content } = transcriptSize.current;
    const room = 2 * DM.line * fontScale + 2 * DM.padY + 2 * DM.groupGap + TYPING_HEIGHT;
    const animateReply = !reduced && action.type === 'answer' && INTRO_STEPS.some((step) => step === view.current)
      && content > 0 && viewport - content >= room;
    dispatch({ ...action, source: turn.survey, animateReply });
  }
  const back = () => send(view.manual ? { type: 'manual', on: false } : { type: 'back' });
  const previous = view.canBack ? (
    <Press
      accessibilityRole="button"
      accessibilityLabel="이전으로"
      accessibilityHint={view.manual ? '날짜 선택으로 돌아갑니다' : view.hold ? '방금 질문을 다시 확인합니다' : '직전 답변을 취소하고 이전 질문으로 돌아갑니다'}
      disabled={saving}
      onPress={back}
      style={st.previous}
    >
      <Icon name="chevron-left" size={16} color={c.muted} />
      <Text style={[s.body, { flexShrink: 1, color: c.muted, fontWeight: '600' }]}>이전으로</Text>
    </Press>
  ) : null;
  const retry = sync?.failed ? (
    <Press accessibilityRole="button" onPress={sync.load} style={st.error}>
      <Text style={[s.small, { flex: 1, color: c.danger }]}>{sync.failed}</Text>
      <Text style={[s.smallBold, { color: c.link }]}>다시 시도</Text>
    </Press>
  ) : null;
  const topPad = header + chrome.feather;
  const column = Math.min(pane.width, COLUMN_MAX);
  const face = DM.avatarInset + DM.inlineAvatar + DM.avatarGap;
  const bubbleInset = Math.max(column / 7, DM.gutter + face);
  const maxWidth = Math.max(0, column - 2 * bubbleInset);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.fill, { backgroundColor: c.page }]}>
      <View
        style={s.fill}
        onLayout={({ nativeEvent: { layout } }) => setPane((prev) =>
          prev.width === layout.width && prev.height === layout.height ? prev : { width: layout.width, height: layout.height })}
      >
        {!review ? <ComposerGlow c={c} focused={view.manual} style={{ left: -40, right: -40, bottom: chrome.bottomPad - GLOW.below - GLOW.height }} /> : null}
        <ScrollView
          ref={scroll}
          style={s.fill}
          contentContainerStyle={{ paddingTop: topPad, paddingBottom: review ? chrome.bottomPad + 16 : chrome.restGap }}
          scrollIndicatorInsets={{ top: header }}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => {
            if (view.manual || review) return;
            userDrag.current = true;
            following.current = false;
          }}
          onMomentumScrollEnd={(e) => {
            track(e);
            userDrag.current = false;
          }}
          onScrollEndDrag={track}
          onContentSizeChange={(_width, content) => {
            transcriptSize.current.content = content;
            follow();
          }}
          onLayout={(event) => {
            transcriptSize.current.height = event.nativeEvent.layout.height;
            follow();
          }}
          refreshControl={sync ? <RefreshControl refreshing={sync.refreshing} onRefresh={sync.refresh} progressViewOffset={header} /> : undefined}
        >
          <View style={st.column}>
            <DayDivider c={c} label="오늘" />
            {!review ? retry : null}
            {top}
            <View
              accessibilityRole="list"
              style={{ gap: MESSAGE_GAP, paddingLeft: bubbleInset - face - DM.gutter, paddingRight: GROUP_INSET - DM.gutter }}
            >
              {msgs.map((m, i) => {
                const first = msgs[i - 1]?.from !== m.from;
                const last = (msgs[i + 1] ?? (typing ? incoming : null))?.from !== m.from;
                const latest = !reduced && i === msgs.length - 1;
                const bubble = m.from === 'coach' ? <CoachBubble c={c} text={m.text} by={null} first={first} last={last} maxWidth={maxWidth} /> : null;
                return (
                  <View key={m.id} style={first && i > 0 ? st.newGroup : null}>
                    {m.from === 'me' ? (
                      <SentReply active={sending && latest}>
                        <MineBubble c={c} text={m.text} first={first} last={last} maxWidth={maxWidth} />
                      </SentReply>
                    ) : (
                      <View style={st.coachRow} accessibilityLiveRegion="polite">
                        <View style={{ width: DM.inlineAvatar }}>{last ? <CoachAvatarView avatar={AVATAR} size={DM.inlineAvatar} c={c} /> : null}</View>
                        <View style={{ flex: 1 }}>
                          <Arrival c={c} active={revealing && latest}>
                            {m.guide ? (
                              <View style={{ width: maxWidth, maxWidth: '100%' }}>
                                {bubble}
                                <GuideCard guide={m.guide} width={maxWidth} c={c} />
                              </View>
                            ) : bubble}
                          </Arrival>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
              {typing ? <View style={msgs.at(-1)?.from === 'me' ? st.newGroup : null}><Typing c={c} /></View> : null}
            </View>
            {draft ? (
              <View
                style={st.summary}
                onLayout={({ nativeEvent: { layout } }) => {
                  if (!following.current) return;
                  following.current = false;
                  scroll.current?.scrollTo({ y: Math.max(0, layout.y - 84 * fontScale), animated: !reduced });
                }}
              >
                <Summary saving={saving} draft={draft} answers={view.answers} ctx={ctx} onEdit={(step) => send({ type: 'edit', step })} c={c} />
                {final(draft, surveyConfirmations(turn.survey, ctx), previous)}
                {retry}
              </View>
            ) : null}
          </View>
        </ScrollView>
        {!review ? (
          <View style={[st.replyBar, { maxHeight: Math.max(88, (pane.height - topPad) * 0.48), paddingBottom: chrome.bottomPad }]}>
            {previous}
            <ScrollView
              key={view.current + String(view.manual)}
              style={{ flex: 1, flexGrow: 1, minWidth: 0 }}
              contentContainerStyle={st.tray}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              {reading ? (
                <View style={st.replies}>
                  <Reply label="최근 대화로" tone="quiet" c={c} onPress={() => { resume(); follow(); }} />
                </View>
              ) : waiting ? null : view.manual ? (
                <ManualStart example={start.starts[0]} today={start.today} onSend={(value) => send({ type: 'answer', step: 'start', value })} c={c} />
              ) : (
                <View style={st.replies}>
                  {view.choices.map((ch) => (
                    <Reply
                      key={ch.value ?? 'none'}
                      label={ch.label}
                      onPress={(e) => send({ type: 'answer', step: view.current, value: ch.value, label: ch.label }, e)}
                      tone={ch.value === MANUAL_START ? 'quiet' : 'main'}
                      c={c}
                    />
                  ))}
                  {view.current.startsWith('confirm:') && !view.hold ? (
                    <Reply label={NOT_READY_LABEL} onPress={(e) => send({ type: 'notReady', step: view.current }, e)} tone="quiet" c={c} />
                  ) : null}
                </View>
              )}
            </ScrollView>
          </View>
        ) : null}
        <HeaderVeil c={c} height={header} feather={chrome.feather} />
        <View style={[st.head, { paddingTop: inset.top + 4 }]} onLayout={(e) => setHeader(Math.round(e.nativeEvent.layout.height))}>
          <View style={st.title}>
            <CoachAvatarView avatar={AVATAR} size={DM.headerAvatar} c={c} />
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={[st.name, { color: c.ink }]}>프로그램 코치</Text>
              <Text numberOfLines={1} style={[st.subtitle, { color: c.muted }]}>{program.name}</Text>
            </View>
          </View>
          <CoachGlassButton c={c} icon="x" label="대화 닫기" disabled={saving} onPress={onClose} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** 빠른 답 — 한 번 누르면 바로 보낸다(같은 질문의 두 번째 누름은 상태가 버린다) */
function Reply({ label, onPress, tone, c }: { label: string; onPress: (e: GestureResponderEvent) => void; tone: 'main' | 'quiet'; c: Palette }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[st.reply, { borderColor: c.line, backgroundColor: c.card, boxShadow: c.float }]}
    >
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: tone === 'main' ? c.link : c.ink, fontWeight: '600' }]}>
        {label}
      </Text>
    </Press>
  );
}

/** 시작 월요일 직접 입력 — 여덟 자리 또는 YYYY-MM-DD, 보내기 단추는 입력칸 바로 옆(숫자 자판에도 닿는다) */
function ManualStart({ today, example, onSend, c }: { today: string; example?: string; onSend: (value: string) => void; c: Palette }) {
  const digits = example?.replace(/-/g, '') ?? 'YYYYMMDD';
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  function send() {
    const r = normalizeStartInput(text, today);
    if ('error' in r) return setError(r.error);
    setError(null);
    onSend(r.value);
  }
  return (
    <View style={{ gap: 8 }}>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
        {`오늘부터 ${VELO_START_AHEAD_WEEKS}주 안의 월요일 · 예시 ${digits}`}
      </Text>
      <View style={[st.inputRow, { backgroundColor: c.chip, borderColor: error ? c.danger : c.line }]}>
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (error) setError(null);
          }}
          onSubmitEditing={send}
          keyboardType="numbers-and-punctuation"
          returnKeyType="send"
          autoFocus
          placeholder={digits}
          placeholderTextColor={c.muted}
          accessibilityLabel="시작 월요일 직접 입력"
          accessibilityHint="여덟 자리 숫자 또는 연-월-일로 입력합니다"
          style={[st.input, { color: c.ink }]}
        />
        <Press accessibilityRole="button" accessibilityLabel="보내기" onPress={send} style={st.send}>
          <View style={[st.arrow, { backgroundColor: c.action }]}><Icon name="arrow-up" size={18} strokeWidth={2.6} color={c.onAction} /></View>
        </Press>
      </View>
      {error ? <Reason text={error} tone="danger" c={c} /> : null}
    </View>
  );
}

/** 마지막 확인 — 고른 값 그대로, 줄마다 고치기(그 질문부터 다시 답한다) */
function Summary({
  saving,
  draft,
  answers,
  ctx,
  onEdit,
  c,
}: {
  saving: boolean;
  draft: SurveyDraft;
  answers: { step: string; label: string }[];
  ctx: SurveyCtx;
  onEdit: (step: string) => void;
  c: Palette;
}) {
  const label = (step: string) => answers.find((a) => a.step === step)?.label ?? '';
  const confirmed = ctx.confirms.filter((k) => answers.some((a) => a.step === `confirm:${k.key}`)).length;
  const rows: { title: string; value: string; step: string }[] = [
    { title: '역할', value: label('role'), step: 'role' },
    { title: '시작 월요일', value: `${surveyDayLabel(draft.startOn)}부터 ${surveyDayLabel(addDays(draft.startOn, VELO_DAYS - 1))}까지`, step: 'start' },
    { title: '개인 드릴', value: `${label('drill1')}  ${label('drill2')}`, step: 'drill1' },
    ...(draft.rollIn ? [{ title: '롤인 공 색 순서', value: label('rollIn'), step: 'rollIn' }] : []),
    { title: '하이브리드 B 강도', value: label('hybridB'), step: 'hybridB' },
    { title: '시작 전 확인', value: `${confirmed}/${ctx.confirms.length} 확인`, step: `confirm:${ctx.confirms[0]?.key}` },
  ];
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.smallBold, { color: c.muted }]}>고른 내용</Text>
      {rows.map((r, i) => (
        <View key={r.title} style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[s.small, { color: c.muted }]}>{r.title}</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
              {r.value}
            </Text>
          </View>
          <Press accessibilityRole="button" accessibilityLabel={`${r.title} 고치기`} disabled={saving} onPress={() => onEdit(r.step)} style={st.edit}>
            <Text style={[s.small, { color: c.link, fontWeight: '600' }]}>고치기</Text>
          </Press>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  head: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: DM.headerGutter, flexDirection: 'row', alignItems: 'center', gap: 2 },
  title: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 4 },
  name: { fontSize: 16, lineHeight: 20, fontWeight: '600', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, lineHeight: 16 },
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: DM.gutter },
  error: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8, paddingHorizontal: 12 },
  newGroup: { marginTop: DM.groupGap - MESSAGE_GAP },
  coachRow: { paddingLeft: DM.avatarInset, flexDirection: 'row', alignItems: 'flex-end', gap: DM.avatarGap },
  arrival: { alignSelf: 'flex-start', maxWidth: '100%' },
  opening: { position: 'absolute', left: 0, top: 0, minWidth: 58, minHeight: TYPING_HEIGHT, borderRadius: DM.outerRadius },
  typing: { height: TYPING_HEIGHT, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: DM.outerRadius },
  dot: { width: 6, height: 6, borderRadius: 3 },
  summary: { paddingHorizontal: 10, marginTop: 12, gap: 8 },
  replyBar: { width: '100%', maxWidth: DM.readMax, alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 12 },
  previous: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingRight: 6, marginVertical: 8, maxWidth: '40%' },
  tray: { width: '100%', minHeight: 60, paddingLeft: 6, paddingRight: 12, paddingVertical: 8 },
  replies: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  reply: { minHeight: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 17, paddingVertical: 10, justifyContent: 'center', maxWidth: '100%' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 23, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 15, fontSize: 16 },
  send: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  edit: { minHeight: 44, minWidth: 56, alignItems: 'flex-end', justifyContent: 'center' },
});
