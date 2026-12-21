import { Fragment, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { router, useLocalSearchParams, useFocusEffect, useIsFocused, useNavigation, type Href } from 'expo-router';
import { AccessibilityInfo, ActivityIndicator, AppState, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Easing, ReduceMotion, runOnJS, useReducedMotion, useSharedValue, type SharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { applyCoachAdjust, previewCoachAdjust } from '@/app/actions/coach';
import type {
  applyCoachCard,
  applyCoachGoal,
  checkCoachRecord,
  coachCardStatus,
  clearCoachThreadRecord,
  loadCoachChat,
  loadCoachThread,
  loadCoachThreads,
  openCoachEvidence,
  sendCoachMessage,
} from '@/app/actions/coach-chat';
import type { CoachAdjust } from '@/lib/coach/adjust';
import type { GoalOffer } from '@/lib/coach/goal';
import type { CoachAct, OpenScreen } from '@/lib/coach/act';
import { coachName } from '@/lib/coach/names';
import { withdrawsOf } from '@/lib/coach/intent';
import { COACH_IDS, type CoachId } from '@/lib/coach/style';
import { isCoachLocale, type CoachLocale } from '@/lib/coach/locale';
import { readSource, titleFromText, type ThreadSource } from '@/lib/coach/thread-rules';
import { applyDevLanguageParam, rememberServerCoachLocale, useAppCoachLocale } from '~/lib/app-language';
import { SURFACE, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { cachedCoachId, cachedCoachThread, coachCacheEpoch, dropCoachThread, rememberCoachId, storeCoachThread } from '~/coach/chat-cache';
import { coachFixtureChat, coachFixtureOf, coachFixtureReply, coachLocalOf, rememberCoachFixture } from '~/coach/chat-fixture';
import { coachOwnerKey, coachRpc } from '~/coach/coach-rpc';
import { coachHistoryOf, coachSheetSize, noteCoachHistory, type CoachHistory } from '~/coach/chat-size';
import { CoachBubble, FailedRow, MineBubble } from '~/coach/chat-bubbles';
import { PhotoBackdrop, useChatWallpaper } from '~/coach/chat-wallpaper';
import { ChatComposer, ComposerGlow, READ_MAX } from '~/coach/chat-composer';
import { DM, anchorOf, anchorOffset, boxReadable, chatChrome, chatEdges, scrollForAnchor, type ReadAnchor, coachAvatar, composerFit, dmBubbleWidth, dayLabel, dayOfKey, PLACE_SETTLE_MS, keepsEnd, lastAnswerOffset, placeToKeep, longReply, readableBand, timeline, type TimelineItem, type TimelineRow } from '~/coach/chat-edges';
import { CoachAvatarView, DayDivider, HeaderVeil } from '~/coach/chat-veil';
import { FirstConversation, otherFocusChoice } from '~/coach/first-conversation';
import { awaitingFirstFollowUp, firstMemory, firstOptions, firstReviewChoice, otherFocusOptions } from '@/lib/coach/first-conversation';
import { ChatEmpty } from '~/coach/chat-empty';
import { DRAFT_TITLE, GLOW, chatTopics, followStart, followStep, overflowMenu, restPlace, threadTitle, type FollowEvent, type FollowState, type ScrollMetrics, type Topic } from '~/coach/chat-follow';
import { closeDrawer, drawerClosed, drawerDone, drawerFocusTarget, drawerOpened, interceptsClose, openDrawer, type DrawerExit, type DrawerState } from '~/coach/drawer-model';
import { COACH_SURFACE, listPanelWidth } from '~/coach/surface-model';
import { ThreadDrawer } from '~/coach/thread-drawer';
import { dockShellNow, useDockShell } from '~/coach/dock-store';
import { ownerGate } from '~/coach/owner-gate';
import { CoachSurface, useCoachSurface } from '~/coach/surface';
import { useThreadActions } from '~/coach/thread-actions';
import { CoachPanels, useCoachPanels } from '~/coach/coach-panels';
import { CoachSettingsContent } from '~/coach/settings-content';
import { RecordBand, ThreadHeader } from '~/coach/thread-header';
import { actTypeText, coachCopy, goalOfferLabel, type CoachCopy } from '~/coach/i18n';
import type { StyleView } from '~/coach/style-draft';
import { composerGate, failureText, featuresOf, gateText, generalAfterReply, recheckDelay, sendFailureOf, type ComposerGate, type ServerFeatures } from '~/coach/send-state';
import { beginWorkoutEdit, workoutView } from '~/coach/live-workout';
import { confirmOf } from '@/lib/coach/card';
import { openWithdrawn, reconcileWithdrawn, useWithdrawn, withdrawCards } from '~/coach/withdraw-store';
import { withdrawTargets } from '~/coach/withdraw-model';
import { afterApply, afterOpen, afterStatus, cardActionable, cardHead, initialCardPhase, receiptOf, retireCards, shownPhase, type CardPhase, type ReceiptView } from '~/coach/card-state';
import { COACH_CAPS, autoOpen, monthsToRefresh, tripHref } from '~/coach/trip-model';
import { navNow, startTrip } from '~/coach/trip-store';
import { VIEWS, viewHref } from '@/lib/coach/views';
import { refreshMonth } from '~/pitch/store';
import { markWrite } from '~/lib/rpc';
import { uxCopy } from '~/coach/i18n-ux';
import { AttachChip } from '~/coach/attach-chip';
import { NOTE_MAX, attachChipView, chipAfter, chipShape, sentAttachOf, type ChipState, type SentAttach } from '~/coach/attach-model';
import { clearStagedAttach, peekCoachAttach } from '~/coach/attach-store';
import type { Starters } from '@/lib/coach/starters';
import { pickOpenThread, recoverMissing, suggestionAction, threadStore, useThreadStore, type Pending, type ThreadStore } from '~/coach/thread-store';
import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { canOpen, noticeLocked, pushOpen } from '~/shell/release';
import { leaveTo, openCheckin } from '~/shell/web-nav';

/** 지금 셸의 계정(로그인한 사람의 원래 번호) — 답을 기다린 뒤 쓸지는 ownerGate 로 가린다(감사 14) */
const shellOwner = () => dockShellNow().owner;

type Chat = Extract<Awaited<ReturnType<typeof loadCoachChat>>, { ok: true }>;
type Msg = Chat['messages'][number];
type Preview = Extract<Awaited<ReturnType<typeof previewCoachAdjust>>, { ok: true }>;
type ThreadData = Extract<Awaited<ReturnType<typeof loadCoachThread>>, { ok: true }>;
/** 대화와 상관없는 칸 — 동의 · 막힘 · 남은 마디 · 먼저 말 걸기 · 지금 코치(2026-12-11 — 대화 목록 · 코치 설정이 알려 준 번호, 모르면 null) */
type GeneralFields = Pick<Chat, 'consented' | 'consent' | 'block' | 'left' | 'nudges'> & Partial<Pick<Chat, 'resetAt' | 'blockWhy'>>;
/** locale — 서버가 동의 글 · 이름을 그린 언어(style.locale, 대화 목록만 준다 — 모르면 null). 동의할 때 이 언어를 함께 보낸다 */
type General = GeneralFields & { coach: CoachId | null; locale: CoachLocale | null; kangStrong: boolean; resetAt: string | null; blockWhy: Chat['blockWhy'] };
type RecordState = { ok: true; label: string } | { ok: false } | null;
/** 지금 보이는 대화 하나 — key 는 대화 번호(초안도 번호가 있다) */
/** main — 메인 대화(2026-12-09): 이름이 늘 '메인 대화' · 이름 바꾸기 없음 · 지우기는 비우기 */
type Shown = { key: string; saved: boolean; title: string; source: ThreadSource | null; record: RecordState; messages: Msg[]; unreadIds: string[]; main?: boolean };

/** 창 밖에서 그려질 일은 없지만(늘 CoachSurface 안) 굴리기 감지기가 비지 않게 */
const NO_GESTURE = Gesture.Native();

/** 신호 끊김 표시(글은 그릴 때 앱 언어로 — coach/i18n.ts chatWeak). 서버가 준 막힘 글은 그대로 보인다 */
const WEAK = '\u0000weak';
/** 옛 서버의 '없는 대화' 글 — 견주기만 하고 화면에 보이지 않는다. 새 서버는 missing 으로 알린다(R2) */
const GONE_ERROR = '이 대화는 지워졌어요.';
/** 큰 글씨 — 낮은 창에 첫 화면이 다 들지 않으면 처음부터 높은 창으로(같은 창, coach/surface.tsx) */
const BIG_TEXT = 1.35;

/** 날짜(YYYY-MM-DD)의 요일 — 월요일부터 0(코치 카드 · 날짜 줄, coach/i18n.ts weekdaysMonFirst 와 같은 차례) */
const dayIndexOf = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
/** 날짜(YYYY-MM-DD) → 그 언어의 '12월 9일(화)' */
const dateLabel = (t: CoachCopy, d: string) => t.actDate(Number(d.slice(5, 7)), Number(d.slice(8)), dayIndexOf(d));

/** 바꿀 거리 한 줄 — 카드 제목 */
function adjustLabel(t: CoachCopy, a: CoachAdjust): string {
  switch (a.kind) {
    case 'minutes':
      return t.adjustMinutes(dayIndexOf(a.date), a.minutes);
    case 'skip':
      return t.adjustSkip(dayIndexOf(a.date));
    case 'move':
      return t.adjustMove(dayIndexOf(a.from), dayIndexOf(a.to));
    case 'busy':
      return t.adjustBusy;
  }
}

/** 서버 값의 코치 번호(대화 목록만 준다) — 모르는 값이면 null */
const coachOfStyle = (style: unknown): CoachId | null => {
  const id = (style as { coach?: unknown } | null | undefined)?.coach;
  return typeof id === 'string' && (COACH_IDS as readonly string[]).includes(id) ? (id as CoachId) : null;
};
/** 서버 값의 언어(대화 목록 · 코치 설정만 준다) — 모르는 값이면 null */
const localeOfStyle = (style: unknown): CoachLocale | null => {
  const l = (style as { locale?: unknown } | null | undefined)?.locale;
  return isCoachLocale(l) ? l : null;
};
/** 코치 번호 · 언어가 없는 응답(대화 하나 · 받아 둔 대화)이면 앞의 값을 그대로 둔다 */
const generalOf = (
  g: GeneralFields & { style?: unknown },
  previous?: Pick<General, 'coach' | 'locale' | 'kangStrong'> | null
): General => ({
  consented: g.consented,
  consent: g.consent,
  block: g.block,
  left: g.left,
  /* 하루 · 월 상한의 다시 쓸 수 있는 때 · 까닭(UX-135 2) — 옛 서버 · 받아 둔 값이면 없음 */
  resetAt: typeof g.resetAt === 'string' ? g.resetAt : null,
  blockWhy: g.blockWhy ?? null,
  nudges: g.nudges,
  coach: coachOfStyle(g.style) ?? previous?.coach ?? null,
  locale: localeOfStyle(g.style) ?? previous?.locale ?? null,
  kangStrong: g.style == null ? (previous?.kangStrong ?? false) : (g.style as { kangStrong?: unknown }).kangStrong === true,
});
const shownOf = (key: string, d: ThreadData): Shown => ({
  key,
  saved: true,
  title: d.thread.title,
  source: d.thread.source,
  main: d.thread.main === true,
  record: d.record,
  messages: d.messages,
  unreadIds: d.unreadIds,
});

/**
 * 코치에게 말하기(docs/designs/ai-coach.md 10-6) — 코치 창(R4 표면) 안의 대화 화면. 처음이면 국외 이전 동의(U43), 그다음 대화.
 * 대화 여러 개(2026-12-07, docs/superpowers/specs/2026-12-07-coach-conversations-design.md): 머리 [≡ 목록] [제목 ▾] [✎ 새 대화] [⚙] [✕],
 * 대화마다 쓰던 글 · AI 기억 따로, 늦게 온 답은 보낸 대화로만(coach/thread-store.ts). 기록 입구로 열면 서버가 확인한 이름표 띠.
 * 한 창, 두 높이(2026-12-07 R3, coach/chat-size.ts): 보일 대화가 비었으면 낮게(약 48%) 열고, 끌어 올리거나 처음 보내면 같은 창이 높아진다.
 * 답 밑 바꿀 거리 카드는 조정 단추와 같은 미리보기 → [적용](app/actions/coach.ts). AI 가 저장 · 적용하지 않는다.
 */
type Source = { kind?: string; id?: string; jobId?: string; label?: string; fromHome?: string; size?: string; fixture?: string; lang?: string };

/** 기록 입구(route 의 kind · id · jobId) — 아는 기록만 */
const entryOf = (s: Source): ThreadSource | null => readSource({ kind: s.kind, id: s.id, ...(s.jobId ? { jobId: s.jobId } : {}) });

/** 열 때 높이의 근거 — 다시 열면 보일 대화(마지막으로 본 대화)가 비었나. 기록 입구 · 처음이면 지난번 셈 */
function historyForOpen(owner: string | null, entry: ThreadSource | null): CoachHistory | null {
  if (!owner || entry) return coachHistoryOf(owner);
  const store = threadStore(owner);
  const last = store.lastViewed();
  if (!last) return coachHistoryOf(owner);
  if (store.isDraft(last)) return store.pending(last).length ? 'some' : 'empty';
  const cached = cachedCoachThread(owner, last);
  return cached ? (cached.messages.length ? 'some' : 'empty') : coachHistoryOf(owner);
}

/*
 * 창 한 장(R4, coach/surface.tsx) — S 에서 자라 이 높이(낮게 · 높게)가 되고, 닫히면 S 로 돌아간다. 대화 화면은 그 안에 한 번만 붙는다.
 */
export default function CoachChatScreen() {
  const source = useLocalSearchParams<Source>();
  const { height: winH, fontScale } = useWindowDimensions();
  const [opened] = useState(() => {
    /* 개발 빌드 시험 대화(coach/chat-fixture.ts) — 한 번 열면 그 뒤 S 로 여는 코치도 같은 시험 대화 */
    const fixture = coachFixtureOf(source.fixture);
    /* 개발 빌드 '이 기기 안의 코치'(coach/chat-fixture.ts) — 진짜 화면 그대로, 답만 이 기기 메모리에서 */
    rememberCoachFixture(fixture ?? coachLocalOf(source.fixture));
    const owner = dockShellNow().owner;
    const size = coachSheetSize(source.size, fixture === 'empty' ? 'empty' : fixture ? 'some' : historyForOpen(owner ? coachOwnerKey(owner) : null, entryOf(source)), winH);
    /* 큰 글씨면 첫 문장 · 추천 둘이 낮은 창에 다 들지 않는다 — 작은 글씨로 억지로 채우지 않고 높은 창(설계 '새 대화 · 작은 창') */
    return size === 'compact' && !source.size && fontScale >= BIG_TEXT ? 'full' : size;
  });
  /* 개발 빌드 — ?lang=en|ja|ko|device 로 코치 화면 언어를 바꿔 본다(실제 앱에서는 무시, lib/app-language.ts). 그리는 중에 바꾸지 않게 효과에서 */
  useEffect(() => applyDevLanguageParam(source.lang), [source.lang]);
  // 계정이 바뀌면 이전 대화와 미리보기까지 함께 비운다.
  const account = useDockShell().owner;
  const listP = useSharedValue(0);
  useEffect(() => { listP.set(0); }, [account, listP]);
  const [detent, setDetent] = useState<0 | 1>(opened === 'full' ? 1 : 0);
  return (
    <CoachSurface drawerProgress={listP} opened={opened} onDetent={setDetent}>
      <CoachPanels key={account} embedded><CoachChatBody listP={listP} source={source} opened={opened} expanded={detent === 1} /></CoachPanels>
    </CoachSurface>
  );
}

function CoachChatBody({ listP, source, opened, expanded }: { listP: SharedValue<number>; source: Source; opened: 'compact' | 'full'; expanded: boolean }) {
  const c = usePalette();
  const surface = useCoachSurface();
  const panels = useCoachPanels();
  const threadActions = useThreadActions();
  const owner = coachOwnerKey(dockShellNow().owner ?? '');
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const ux = uxCopy(locale);
  /* 서버가 알린 기능(R2) — 목록을 받을 때마다 다시 적는다. 모르면 옛 서버로 본다(붙인 자료를 보내지 않는다) */
  const serverFeatures = useRef<ServerFeatures | null>(null);
  /* 개발 빌드 시험 대화(coach/chat-fixture.ts) — 서버를 부르지 않는다 */
  const fixture = coachFixtureOf(source.fixture);
  const store: ThreadStore = useThreadStore(fixture ? `fixture:${fixture}` : owner);
  const [entry] = useState(() => entryOf(source));
  const inset = useSafeAreaInsets();
  /* 입력 줄 밑 여백 — 높은 창이 화면 바닥에 닿을 때만 홈 막대 자리를 비운다(낮은 창은 바닥에서 떠 있고, 자판이 오르면 창이 자판 위에 선다) */
  const [kbShown, setKbShown] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => setKbShown(true));
    const b = Keyboard.addListener('keyboardWillHide', () => setKbShown(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  /*
   * DM 가장자리(COACH-DM-1212, coach/chat-edges.ts) — 대화 목록 한 장이 창 맨 위부터 입력 알약의 다 덮인 줄까지 이어지고, 머리는 그 위에 떠 있고,
   * 알약 · 덧붙임은 앞에 있다. 머리 · 알약 · 덧붙임 · 칸 높이를 재서 가려진 몫과 쉬는 자리를 한 곳에서 셈한다
   */
  const [headerH, setHeaderH] = useState(67);
  const [areaH, setAreaH] = useState(0);
  const [bar, setBar] = useState<{ pillH: number; accessoriesH: number }>({ pillH: DM.pillMin, accessoriesH: 0 });
  const onBarMetrics = useCallback((m: { pillH: number; accessoriesH: number }) => setBar((cur) => (cur.pillH === m.pillH && cur.accessoriesH === m.accessoriesH ? cur : m)), []);
  const [composerFocused, setComposerFocused] = useState(false);
  /** 읽기 열의 목록 안 자리(위 여백 등 부모 자리) — 마디 자리는 이것 기준이라 더해서 목록 좌표로 */
  const readY = useRef(0);
  /* 다시 열면 마지막으로 본 대화를 받아 둔 것으로 바로 그리고 뒤에서 새로 읽는다 — 빈 창이 낮게 · 높게 출렁이지 않게 */
  const [general, setGeneral] = useState<General | null>(() => {
    if (fixture) return generalOf(coachFixtureChat(fixture, locale));
    const cached = entry ? null : cachedCoachThread(owner, threadStore(owner).lastViewed());
    return cached ? generalOf(cached, { coach: cachedCoachId(owner), locale: null, kangStrong: false }) : null;
  });
  /*
   * 받아 둔 대화 글은 서버가 지금 이 계정의 동의 · 세대를 확인한 뒤에만 보인다(2026-12-11 감사 19) — 다른 기기에서 AI 를 끄고 이 폰이 꺼진 망이면
   * 받아 둔 글이 계속 보였다. 고른 대화(store.open)는 그대로 두고, 확인 전 · 확인 실패면 글 없이 불러오기 · 다시 시도 안내만.
   */
  const [shown, setShown] = useState<Shown | null>(() => {
    if (fixture) return { key: 'fixture', saved: false, title: t.fixtureTitle, source: null, record: null, messages: coachFixtureChat(fixture, locale).messages, unreadIds: [] };
    return null;
  });
  const [ready, setReady] = useState(!!fixture);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** AI 를 못 쓸 때 앱이 기록에서 바로 찾은 답(COACH-V2-1216) — 대화에 남지 않는다. 다른 대화 · 새로 쓰기 · 보내기에 걷힌다 */
  const [localHit, setLocalHit] = useState<{ key: string; text: string; open: { date: string; id: string; label: string } | null } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const reduceMotion = useReducedMotion();
  /*
   * 따라 내려가기(설계 '답변을 읽는 전체 창') — 끝 근처(약 80pt)에서 읽거나 직접 보냈을 때만 새 마디를 따라가고,
   * 지난 답을 읽는 동안 새 답이 오면 자리를 두고 '최신 답변'을 보인다. 끝에 있는지는 손으로 굴린 것만 정한다(coach/chat-follow.ts followStep)
   */
  const metrics = useRef<ScrollMetrics>({ y: 0, viewport: 0, content: 0 });
  const follow = useRef<FollowState>(followStart(0));
  const userScroll = useRef(false);
  const [unseen, setUnseen] = useState(false);
  const emptyRef = useRef(true);
  const toRest = useCallback((animated: boolean) => {
    if (restPlace(emptyRef.current) === 'top') scroll.current?.scrollTo({ y: 0, animated });
    else scroll.current?.scrollToEnd({ animated });
  }, []);
  const applyFollow = (e: FollowEvent) => {
    const r = followStep(follow.current, e);
    follow.current = r.state;
    setUnseen(r.state.unseen);
    if (r.scroll) toRest(!reduceMotion);
  };
  /* 기록 입구로 만든 초안의 이름표(서버 확인값) — 초안은 서버에 없어서 여기 둔다 */
  const labels = useRef(new Map<string, RecordState>());
  const positioned = useRef(false);
  /* 찾기 결과로 연 마디(UX-135 5) — 처음 자리를 그 마디로. 잠깐 표시하고, 근처 창(partial) · 못 찾음(missing)은 한 줄로 알린다 */
  const jumpTo = useRef<string | null>(null);
  const [starters, setStarters] = useState<(Starters & {firstSpeech?:'polite'|'casual'}) | null>(null);
  const [pauseKey,setPauseKey]=useState<string|null>(null);
  const [otherKey,setOtherKey]=useState<string|null>(null);
  /*
   * 붙일 화면 자료(UX-135 4 · CONTEXT-ACCEPTANCE) — 코치 단추가 누른 그때 찍은 것만, 처음엔 미리보기(off). '붙이기'를 누른 것만 보낸다.
   * 기록 입구 · 시험 대화는 붙이지 않는다(기록 입구는 그 기록 대화가 따로 있다)
   */
  const [attach, setAttach] = useState<ChipState>(() => {
    const a = entry || fixture ? null : peekCoachAttach(shellOwner());
    return a ? { a, on: false } : null;
  });
  /* 첨부 메모를 쓰는 중인가 — 낮은 창에서 그 칸만 남긴다(attach-model chipShape) */
  const [noteFocused, setNoteFocused] = useState(false);
  useEffect(() => clearStagedAttach(), []);
  /* 열린 대화가 바뀌면 켜진 칩을 미리보기로 — 다른 대화에 실리지 않고, 돌아와도 다시 켜지지 않는다(R2). 그리는 중에 맞춘다(React 권장 꼴) */
  const openKey = shown?.key ?? null;
  const [chipKey, setChipKey] = useState(openKey);
  if (chipKey !== openKey) {
    setChipKey(openKey);
    setAttach((cur) => chipAfter(cur, { thread: openKey }));
  }
  const [hilite, setHilite] = useState<string | null>(null);
  const [jumpNote, setJumpNote] = useState<'partial' | 'missing' | null>(null);
  /* 찾은 마디 표시는 잠깐(3초)만 */
  useEffect(() => {
    if (!hilite) return;
    const timer = setTimeout(() => setHilite(null), 3000);
    return () => clearTimeout(timer);
  }, [hilite]);
  /* 메인 대화 번호(2026-12-09, 서버가 대화 목록과 함께 준다) — 코치 단추로 열면 이 대화, 열린 대화를 지우면 여기로 돌아온다 */
  const mainId = useRef<string | null>(null);
  /* 지워진 메인을 새로 받은 횟수(R2, coach/thread-store.ts recoverMissing) — 메인을 제대로 불러오면 0 */
  const mainTries = useRef(0);
  /* 시험 대화의 화면 열쇠 */
  const seq = useRef(0);

  const key = fixture ? 'fixture' : store.open();
  const text = shown ? store.draft(shown.key) : '';
  const pending = shown ? store.pending(shown.key) : [];
  const thinking = pending.some((p) => p.state === 'sending');

  /* 저장된 대화를 바꾸면 받아 둔 것도 맞춘다(다시 열 때 바로 그리게) */
  useEffect(() => {
    if (fixture || !shown?.saved || !general) return;
    storeCoachThread(owner, shown.key, {
      ok: true,
      ...general,
      messages: shown.messages,
      unreadIds: shown.unreadIds,
      thread: { id: shown.key, title: shown.title, source: shown.source, main: !!shown.main },
      record: shown.record,
      savedRequests: [],
    });
  }, [fixture, shown, general, owner]);

  const showDraft = useCallback(
    (k: string) => {
      const src = store.sourceOf(k);
      positioned.current = false;
      noteCoachHistory(owner, 0);
      setFailed(null);
      setShown({ key: k, saved: false, title: DRAFT_TITLE, source: src, record: src ? (labels.current.get(k) ?? null) : null, messages: [], unreadIds: [] });
      if (src && !labels.current.has(k)) {
        coachRpc<Awaited<ReturnType<typeof checkCoachRecord>>>('coach-chat.checkCoachRecord', src).then(
          (r) => {
            const rec: RecordState = r.ok ? { ok: true, label: r.label } : { ok: false };
            labels.current.set(k, rec);
            setShown((cur) => (cur?.key === k ? { ...cur, record: rec } : cur));
          },
          () => {}
        );
      }
    },
    [owner, store]
  );

  const loadThread = useCallback(
    async (k: string) => {
      /* 받아 둔 글로 먼저 그리지 않는다 — 서버 확인 뒤에만(감사 19). 다른 대화로 옮기면 그 전 글도 걷는다 */
      setShown((cur) => (cur?.key === k ? cur : null));
      const at = coachCacheEpoch();
      /* 찾기 결과로 열었으면 그 마디 자리 창을 서버가 다시 확인해 준다(그 사람 · 그 대화 · 30일 안만, UX-135 5) */
      const around = store.takeJump?.(k) ?? null;
      /* 이 폰에서 거둔 카드를 먼저 읽는다 — 다시 연 대화에서 거둔 단추가 잠깐이라도 살아나지 않게 */
      await openWithdrawn(owner);
      const r = await (around
        ? coachRpc<Awaited<ReturnType<typeof loadCoachThread>>>('coach-chat.loadCoachThread', k, { around })
        : coachRpc<Awaited<ReturnType<typeof loadCoachThread>>>('coach-chat.loadCoachThread', k)
      ).catch(() => null);
      if (store.open() !== k) return;
      /* 읽는 동안 비웠다(AI 끄기 · 지우기 · 로그아웃) — 늦게 온 답으로 지운 대화를 되살리지 않는다(감사 19) */
      if (at !== coachCacheEpoch()) return setShown((cur) => (cur?.key === k ? null : cur));
      /* 확인하지 못했다(꺼진 망 등) — 앞서 보이던 글도 걷고 다시 시도 안내만(확인 못 한 글을 되살리지 않는다) */
      if (!r) {
        setShown((cur) => (cur?.key === k ? null : cur));
        return setFailed(WEAK);
      }
      if (!r.ok) {
        /* 막힘(코치 전 · 접근)은 대화를 잊지 않고 알린다 — 없는 대화만 잊는다(R2). 옛 서버는 '없음' 표시가 없어 지워짐 글로 가른다 */
        const flag = (r as { missing?: unknown }).missing;
        const missing = typeof flag === 'boolean' ? flag : r.error === GONE_ERROR;
        if (!missing) {
          /*
           * 서버가 이 대화를 지금 보여 주지 않는다(코치 전 · 동의 끊김 등, 2026-12-11 감사 19) — 앞서 확인한 글 · 동의 화면도 걷는다(네트워크 실패와 같게).
           * 고른 대화와 쓰던 글은 그대로 둔다. 없는 대화가 아니라 잊지 않는다
           */
          setShown((cur) => (cur?.key === k ? null : cur));
          return setFailed(r.error);
        }
        /*
         * 그새 지워진 대화(다른 기기 · 30일 · AI 끄기 뒤 옛 메인) — 잊는다. 메인이었으면 서버가 함께 준 지금 메인으로 한 번에 옮기고(쓰던 글도),
         * 같은 번호를 다시 주거나 상한을 넘으면 메인을 비워 새 초안으로(끝없이 다시 고르지 않는다)
         */
        const wasMain = k === mainId.current;
        const next = recoverMissing({ key: k, main: mainId.current, serverMain: r.mainId ?? null, tries: mainTries.current });
        mainId.current = next.main;
        mainTries.current = next.tries;
        dropCoachThread(owner, k);
        /* 쓰던 글은 메인끼리만 옮긴다 — 지워진 주제 대화의 글은 예전처럼 버린다 */
        if (wasMain && next.main) store.moveDraft(k, next.main);
        else store.forget(k);
        return;
      }
      if (k === mainId.current) mainTries.current = 0;
      /* 답을 못 받고 끊겼지만 서버에는 저장된 보내기 — '보내지 못했어요' 줄을 지운다(같은 말이 두 번 보이지 않게) */
      store.settle(k, r.savedRequests);
      store.markSaved(k);
      setFailed(null);
      setGeneral((g) => generalOf(r, g ?? { coach: cachedCoachId(owner), locale: null, kangStrong: false }));
      setNotice(r.block);
      positioned.current = false;
      const jump = (r as { jump?: { messageId?: unknown; found?: unknown; partial?: unknown } }).jump;
      const found = around && jump?.found === true && jump.messageId === around;
      jumpTo.current = found ? around : null;
      setHilite(found ? around : null);
      setJumpNote(!around ? null : !found ? 'missing' : jump?.partial === true ? 'partial' : null);
      setShown(shownOf(k, r));
      void reconcileWithdrawn();
    },
    [owner, store]
  );

  /* 처음 열 때 어떤 대화를 보이나(설계 6-3) — 기록 입구 → 그 기록의 대화 · 안 읽은 먼저 말 걸기 → 마지막으로 본 대화 → 가장 최근 → 새 초안.
   * 보내지 않은 글이 있는 새 대화를 마지막으로 봤으면 그 대화가 먼저(글이 말없이 사라지지 않게). 기록 입구면 어느 쪽으로 갈지 묻는다 */
  const live = useRef(true);
  useEffect(() => () => {
    live.current = false;
  }, []);
  const openInitial = useCallback(async () => {
    /* 읽기를 시작한 계정 — 기다리는 동안 계정이 바뀌면 이 답은 쓰지 않는다(감사 14) */
    const gate = ownerGate(shellOwner);
    const [list, rec] = await Promise.all([
      coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(() => null),
      entry ? coachRpc<Awaited<ReturnType<typeof checkCoachRecord>>>('coach-chat.checkCoachRecord', entry).catch(() => null) : Promise.resolve(null),
    ]);
    if (!live.current || !gate.still()) return;
    if (!list) return setFailed(WEAK);
    if (!list.ok) return setFailed(list.error);
    setFailed(null);
    const g = generalOf(list);
    if (g.coach) rememberCoachId(owner, g.coach);
    /* 앱 언어가 지원 밖이면 서버가 쓴 언어(계정에 저장된 언어)로 화면 글을 맞춘다 — 동의 글 · 코치 이름과 같은 언어(lib/coach/locale.ts) */
    if (g.locale) rememberServerCoachLocale(g.locale, gate.from);
    setGeneral(g);
    setNotice(list.block);
    serverFeatures.current = featuresOf(list);
    mainId.current = list.mainId ?? null;
    /* 옛 서버면 없다 — 예전처럼 한 장 */
    setStarters((list as { starters?: Starters }).starters ?? null);
    /*
     * 코치 단추로 열면 늘 메인(검토 05) — 보내지 않은 새 대화는 지우지 않고 목록의 '이어서 쓰기'로 남긴다.
     * 기록 입구도 그 초안을 지우지 않는다(묻지 않고 기록 대화로 — 초안은 그대로 남는다)
     */
    const last = store.lastViewed();
    const pick = pickOpenThread({
      main: mainId.current,
      sourceThread: rec && rec.ok ? rec.threadId : null,
      source: entry,
      unreadNudge: list.threads.find((th) => th.kind === 'nudge' && th.unread > 0)?.id ?? null,
      lastViewed: last,
      newest: list.threads[0]?.id ?? null,
      /* 지난번에 본 대화가 저장 전 초안이면 기본 대화로 삼지 않는다(메인 없는 옛 서버) */
      ...(last && store.isDraft(last) ? { lastViewed: null } : {}),
    });
    const go = () => {
      if (pick.kind === 'draft') {
        const k = store.newDraft(pick.source);
        labels.current.set(k, pick.source ? (rec && rec.ok ? { ok: true, label: rec.label } : { ok: false }) : null);
      } else store.setOpen(pick.id);
      setReady(true);
    };
    go();
  }, [entry, store, owner]);
  useEffect(() => {
    if (fixture) return;
    const timer = setTimeout(() => void openInitial(), 0);
    return () => clearTimeout(timer);
  }, [fixture, openInitial]);

  /* 열린 대화가 바뀌면(목록에서 고름 · 새 대화 · 지움 · 설정에서 모두 지움) 그 대화를 보인다 */
  useEffect(() => {
    if (fixture || !ready) return;
    if (!key) {
      /* 열린 대화를 지웠으면 메인으로(메인이 없을 때만 새 초안) */
      if (mainId.current) store.setOpen(mainId.current);
      else store.newDraft();
      return;
    }
    /* 다음 차례에 — 이 효과 안에서 바로 화면 상태를 바꾸지 않는다(연쇄 다시 그리기 막기) */
    const timer = setTimeout(() => {
      if (store.isDraft(key)) showDraft(key);
      else void loadThread(key);
    }, 0);
    return () => clearTimeout(timer);
  }, [key, ready, fixture, store, showDraft, loadThread]);

  /* 목록 · 설정 · 다른 화면에서 돌아오면 지금 대화를 새로 읽는다(카드로 바꾼 것 · 새 답) */
  const refreshFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!refreshFocused.current) {
        refreshFocused.current = true;
        return;
      }
      const k = store.open();
      if (!fixture && k && !store.isDraft(k)) void loadThread(k);
    }, [fixture, store, loadThread])
  );

  /*
   * 높아지기 — 같은 창이 그 자리에서 높아진다(쓰던 글 · 고른 칸 · 커서 · 대화 굴린 자리 그대로, coach/surface.tsx expand). 손잡이 · 머리 끌기와
   * 화면 읽기 '크게 보기'만. 12-09: 낮은 창이 일하는 대화라 보내도 · 답이 와도 커지지 않는다. 끌어 올리고 내린 높이는 창이 알려 준다(expanded)
   */
  const expand = useCallback(() => surface?.expand(), [surface]);
  /* 닫기 — 창이 S 로 줄어들어 돌아간 뒤 그 길(뒤로 · 홈으로 · 다른 화면 열기) */
  const close = useCallback((then?: () => void) => (surface ? surface.close(then) : then ? then() : router.back()), [surface]);

  /*
   * 대화 목록 서랍(12-09, coach/drawer-model.ts) — 같은 창 안. 낮은 창이면 창이 먼저 커지고(약 260ms) 65% 쯤에 목록이 왼쪽에서 겹쳐 들어온다.
   * 밑의 대화 · 쓰던 글 · 굴린 자리는 그대로 두고(지우거나 다시 만들지 않음) 흐리게 덮는다. 목록을 닫으면 큰 창에 남는다.
   * 자판이 올라와 있으면 쓰던 글은 저장소에 그대로 두고 자판을 내리며 연다(찾기 칸은 누를 때만 자판).
   */
  const [drawer, setDrawerState] = useState<DrawerState>(drawerClosed);
  const drawerRef = useRef<DrawerState>(drawerClosed);
  const setDrawer = useCallback((next: DrawerState) => {
    drawerRef.current = next;
    setDrawerState(next);
  }, []);
  const moreBtn = useRef<ComponentRef<typeof Pressable>>(null);
  const listBtn = useRef<ComponentRef<typeof Pressable>>(null);
  const listTitle = useRef<ComponentRef<typeof View>>(null);
  const headingRef = useRef<ComponentRef<typeof Text>>(null);
  const pendingFocus = useRef<'list-button' | 'heading' | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [sheetW, setSheetW] = useState(0);
  const [listRevision, setListRevision] = useState(0);
  const drawerOpen = drawer.phase !== 'closed';
  const savedScroll = useRef<number | null>(null);
  const onDrawerOpened = useCallback(() => {
    setDrawer(drawerOpened(drawerRef.current));
    if (listTitle.current) AccessibilityInfo.sendAccessibilityEvent?.(listTitle.current, 'focus');
  }, [setDrawer]);
  const onDrawerClosed = useCallback(
    (why: DrawerExit) => {
      setDrawer(drawerDone(drawerRef.current));
      /* 화면 읽기 초점 — 그냥 닫으면 목록 단추로, 고르거나 새로 시작하면 그 대화 제목으로(밑 효과가 숨김이 풀리고 그 대화가 보인 뒤에) */
      pendingFocus.current = drawerFocusTarget(why);
      setFocusTick((n) => n + 1);
    },
    [setDrawer]
  );
  const openList = useCallback(() => {
    if (fixture) return;
    const r = openDrawer(drawerRef.current, expanded ? 1 : 0, reduceMotion);
    if (!r.plan) return;
    setDrawer(r.state);
    savedScroll.current = metrics.current.y;
    if (Keyboard.isVisible()) Keyboard.dismiss();
    surface?.dragOff.set(1);
    if (r.plan.grow) surface?.moveDetent(1, r.plan.growMs);
    listP.set(
      withDelay(
        r.plan.listDelay,
        withTiming(1, { duration: r.plan.listMs, easing: Easing.bezier(0.34, 0.12, 0.22, 1), reduceMotion: ReduceMotion.Never }, (done) => {
          if (done) runOnJS(onDrawerOpened)();
        })
      )
    );
  }, [fixture, expanded, surface, reduceMotion, setDrawer, listP, onDrawerOpened]);
  const closeList = useCallback(
    (why: DrawerExit) => {
      const r = closeDrawer(drawerRef.current, reduceMotion);
      if (!r.plan) return;
      setDrawer(r.state);
      listP.set(
        withTiming(0, { duration: r.plan.listMs, easing: Easing.bezier(0.4, 0, 0.6, 1), reduceMotion: ReduceMotion.Never }, (done) => {
          if (done) runOnJS(onDrawerClosed)(why);
        })
      );
      if (why === 'cancel' && savedScroll.current != null) {
        scroll.current?.scrollTo({ y: savedScroll.current, animated: false });
      }
      savedScroll.current = null;
    },
    [reduceMotion, setDrawer, listP, onDrawerClosed]
  );
  /*
   * 목록을 닫은 뒤 초점(R3) — 밑의 대화가 화면 읽기에 다시 보이고(숨김 풀림) 자리가 선 뒤에 옮긴다. 고른 대화는 그 대화가 실제로 그려진 뒤에만
   * (지난 대화의 제목 · 가려진 입력 · 닫힌 화면으로 가지 않게)
   */
  useEffect(() => {
    const target = pendingFocus.current;
    if (drawer.phase !== 'closed' || !target) return;
    if (target === 'heading' && (!shown || shown.key !== key)) return;
    const timer = setTimeout(() => {
      pendingFocus.current = null;
      const el = target === 'heading' ? headingRef.current : listBtn.current;
      if (el) AccessibilityInfo.sendAccessibilityEvent?.(el, 'focus');
    }, 350);
    return () => clearTimeout(timer);
  }, [drawer.phase, shown, key, focusTick]);
  /* 목록이 열린 동안 닫기 · 뒤 화면 누름 · 화면 읽기 '나가기'는 목록부터 닫는다(두 번째에 창이 S 로) */
  useEffect(() => {
    surface?.setCloseGuard(() => {
      if (panels.active) { panels.close(); return true; }
      if (!interceptsClose(drawerRef.current)) return false;
      closeList('cancel');
      return true;
    });
    return () => surface?.setCloseGuard(null);
  }, [surface, closeList, panels]);
  useEffect(() => { surface?.dragOff.set(panels.active || drawerOpen ? 1 : 0); }, [surface, panels.active, drawerOpen]);

  /** 보내기 전 막힘의 글(UX-135 2, coach/send-state.ts gateText) */
  const gateNotice = (gate: ComposerGate): string | null => gateText(locale, gate, general?.block ?? null, new Date());
  /** 동의 · 남은 마디 · 다시 쓸 수 있는 때를 서버에서 다시(UX-135 2 — 앱 복귀 · 상한이 풀릴 때 · 동의가 바뀐 때). 기다리는 동안 계정이 바뀌면 쓰지 않는다 */
  const refreshGeneral = async (k: string | null) => {
    if (fixture) return;
    if (k && !store.isDraft(k)) return void loadThread(k);
    const gate = ownerGate(shellOwner);
    const list = await coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(() => null);
    if (!list?.ok || !gate.still()) return;
    serverFeatures.current = featuresOf(list);
    setStarters(list.starters ?? null);
    setGeneral((g) => generalOf(list, g));
    setNotice(null);
  };
  /* 앱 복귀 · 시각 맞춤 타이머가 부르는 최신 refreshGeneral */
  const refreshGeneralEvent = useEffectEvent((k: string | null) => refreshGeneral(k));
  /* 답이 온 때의 화면 — 지금 이 창이 맨 위인지 · 밑에 셸 말고 다른 화면이 있는지(COACH-V2-1216 저절로 열기) */
  const navigation = useNavigation();
  const stackDepthBelow = () => Math.max(0, ((navigation.getState() as { routes?: unknown[] } | undefined)?.routes?.length ?? 1) - 1);

  const focused = useIsFocused();
  /*
   * 앱이 앞으로 돌아오면 열린 대화를 다시 확인한다(2026-12-11 감사 19) — 다른 기기에서 AI 를 끄고 이 폰이 뒤에 있다 돌아왔을 때 앞서 보이던 글을
   * 서버 확인 없이 계속 두지 않는다. 확인하지 못하면(꺼진 망) loadThread 가 글을 걷고 다시 시도 안내만 남긴다.
   */
  const focusedNow = useRef(focused);
  useEffect(() => {
    focusedNow.current = focused;
  }, [focused]);
  useEffect(() => {
    if (fixture) return;
    let was = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const back = was !== 'active' && next === 'active';
      was = next;
      if (!back || !focusedNow.current) return;
      const k = store.open();
      if (k && !store.isDraft(k)) void loadThread(k);
      /* 새 주제 초안이면 대화는 없지만 동의 · 남은 마디 · 다시 쓸 수 있는 때는 다시 본다(UX-135 2) */ else if (k) void refreshGeneralEvent(k);
    });
    return () => sub.remove();
  }, [fixture, store, loadThread]);
  /* 상한이 풀리는 때(서버가 준 시각) 조금 뒤에 다시 확인 — 앱이 앞에 있고 이 화면일 때만, 계정 · 날짜가 바뀌면 새로 잰다(UX-135 2) */
  const resetAt = general?.resetAt ?? null;
  useEffect(() => {
    if (fixture || !focused) return;
    const ms = recheckDelay(resetAt, new Date());
    if (ms == null) return;
    const timer = setTimeout(() => {
      if (AppState.currentState === 'active') void refreshGeneralEvent(store.open());
    }, ms);
    return () => clearTimeout(timer);
  }, [fixture, focused, resetAt, store, owner]);
  /* 알약 밑 여백 — 높은 창이 화면 바닥에 닿을 때만 홈 막대 자리를 한 번 비운다(자판이 올라오면 창이 자판 위라 비우지 않는다) */
  /* 가로 자판처럼 낮은 칸이면 머리 · 흐림 띠 · 여백을 얇게(COACH-V2-5000-R2, chat-edges.ts chatChrome) */
  const chrome = chatChrome({ areaH, fontScale: useWindowDimensions().fontScale, homePad: expanded && !kbShown ? inset.bottom - COACH_SURFACE.bottom : 0 });
  const { bottomPad } = chrome;
  const measured = { areaH, headerH, bottomPad, feather: chrome.feather, restGap: chrome.restGap, line: chrome.line, ...bar };
  const fit = composerFit(measured, expanded);
  // 읽음과 스크롤은 실제로 가려진 높이만 사용한다.
  const edges = chatEdges({ ...measured, accessoriesH: Math.min(bar.accessoriesH, fit.notesMaxH) });
  const { occTop, occBottom } = edges;
  const boxes = useRef(new Map<string, { y: number; height: number }>());
  /* 읽던 자리 — 폰을 돌리면 줄이 다시 나뉘므로, 굴릴 때 적어 둔 마디와 몫으로 되돌린다 */
  const reading = useRef<ReadAnchor | null>(null);
  const turned = useRef<ReadAnchor | null>(null);
  const viewport = useRef({ y: 0, height: 0 });
  /*
   * 자판을 접을 때 지킬 자리 — 창이 커지는 동안 iOS 가 굴림을 맨 위로 밀어 올려 읽던 답이 사라졌다(COACH-V2-5000-R2). 내려간다는 알림에서 자리를 잡고
   * 높이가 바뀔 때마다 되돌린다(닫히는 동안 높이는 커졌다 줄었다를 되풀이한다). 그동안의 굴림은 '읽던 자리'로 적지 않는다
   */
  const growing = useRef<{ to: 'end' | ReadAnchor; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const holdPlace = useCallback((occ: number) => {
    const g = growing.current;
    if (!g) return;
    const go = () => {
      if (g.to === 'end') return void toRest(false);
      const y = scrollForAnchor(boxes.current, g.to, occ - readY.current);
      if (y != null) scroll.current?.scrollTo({ y, animated: false });
    };
    go();
    if (g.timer) clearTimeout(g.timer);
    g.timer = setTimeout(() => {
      go();
      if (growing.current === g) growing.current = null;
    }, PLACE_SETTLE_MS);
  }, [toRest]);
  useEffect(() => {
    const hide = Keyboard.addListener('keyboardWillHide', () => {
      /* '마지막 답의 글부터'로 맞춘 뒤에는 끝도 아니고 적어 둔 자리도 없다 — 지금 맨 위에 보이는 마디에서 셈한다 */
      const to = placeToKeep(follow.current.following, reading.current ?? anchorOf(boxes.current, viewport.current.y - readY.current, occTop));
      if (to) growing.current = { to, timer: null };
    });
    return () => hide.remove();
  }, [occTop]);
  const dropPlace = useCallback(() => {
    if (growing.current?.timer) clearTimeout(growing.current.timer);
    growing.current = null;
  }, []);
  useEffect(() => dropPlace, [dropPlace]);
  const inFlight = useRef(new Set<string>());
  const checkVisible = useCallback(() => {
    if (panels.active || drawerOpen || fixture || !focused || AppState.currentState !== 'active' || !general?.consented || !shown) return;
    const { y, height } = viewport.current;
    if (!height) return;
    /* 머리 · 알약 · 덧붙임에 가려진 마디는 읽음이 아니다 — 한 '보이는 구역'(coach/chat-edges.ts) */
    const band = readableBand({ y, viewport: height }, { occTop, occBottom });
    const ids = shown.unreadIds.filter(id => {
      const box = boxes.current.get(id);
      return box && !inFlight.current.has(id) && boxReadable({ y: readY.current + box.y, height: box.height }, band);
    }).slice(0, 100);
    if (!ids.length) return;
    ids.forEach(id => inFlight.current.add(id));
    void coachRpc('coach-chat.readCoachMessages', ids).then(() => {
      setShown(cur => cur ? { ...cur, unreadIds: cur.unreadIds.filter(id => !ids.includes(id)) } : cur);
    }).catch(() => {}).finally(() => ids.forEach(id => inFlight.current.delete(id)));
  }, [general, shown, focused, fixture, panels.active, drawerOpen, occTop, occBottom]);
  useEffect(() => {
    if (!focused || !general?.consented || !shown?.unreadIds.length) return;
    const timer = setInterval(checkVisible, 450);
    return () => clearInterval(timer);
  }, [general, shown, focused, checkVisible]);

  const agree = async () => {
    if (!general) return;
    /* 동의 글을 보여 준 언어를 함께 — 서버가 그 글을 그린 언어(style.locale), 모르면 화면 언어. 서버가 어느 글에 동의했는지 남긴다(2026-12-11) */
    const gate = ownerGate(shellOwner);
    const r = await coachRpc<{ ok: true } | { error: string }>('coach-chat.agreeCoachAi', general.consent.version, general.locale ?? locale).catch(() => null);
    /* 기다리는 동안 계정이 바뀌었다 — 그 사람의 화면에 이 결과를 쓰지 않는다(감사 14) */
    if (!gate.still()) return;
    if (!r) return toast(t.weakTap);
    if ('error' in r) return toast(r.error || t.tryAgain);
    const k = store.open();
    const list = await coachRpc<Awaited<ReturnType<typeof loadCoachThreads>>>('coach-chat.loadCoachThreads').catch(() => null);
    if (list?.ok && gate.still()) {
      serverFeatures.current = featuresOf(list);
      setStarters(list.starters ?? null);
      const g = generalOf(list, general);
      if (g.coach) rememberCoachId(owner, g.coach);
      if (g.locale) rememberServerCoachLocale(g.locale, gate.from);
      setGeneral(g);
      setNotice(list.block);
    }
    if (gate.still() && k && !store.isDraft(k)) void loadThread(k);
  };

  /* 보내기 — 글은 그 대화 밑 '보내는 중'으로 옮겨지고, 답은 보낸 대화로만 돌아간다(그새 다른 대화를 열었어도) */
  /* sent — 그 보내기 줄에 얼린 자료(R2). 처음 보낼 때도 다시 보낼 때도 이것만 싣는다(지금 칩을 다시 읽지 않는다) */
  const deliver = async (k: string, requestId: string, newThread: boolean, said: string, sent: SentAttach | null) => {
    setNotice(null);
    setLocalHit(null);
    const src = newThread ? store.sourceOf(k) : null;
    /* 답을 기다리는 동안 화면을 옮겼으면 늦은 답이 화면을 끌고 가지 않는다(COACH-V2-1216) */
    const navBefore = navNow();
    /* 거두는 말 · 고쳐 부르는 말이면 답을 기다리지 않고 그 단추부터 닫는다 — 답이 유실돼도 다시 살아나지 않는다(COACH-V2-5000-R2 P0) */
    if (shown?.key === k) withdrawCards(withdrawTargets(shown.messages, said));
    try {
      const at = coachCacheEpoch();
      const r = await coachRpc<Awaited<ReturnType<typeof sendCoachMessage>>>('coach-chat.sendCoachMessage', said, src, { threadId: k, requestId, newThread, caps: (intake || followGreeting) && !paused && k===shown?.key && !sent ? [...COACH_CAPS,'first-session'] : COACH_CAPS, liveWorkout: workoutView(), ...(sent ? { attach: sent.a } : {}) });
      /* 보내는 동안 비웠다 — 늦게 온 답을 붙이지 않는다(서버도 지운 뒤면 저장하지 않는다, 감사 19) */
      if (at !== coachCacheEpoch()) {
        store.failSend(requestId);
        return;
      }
      if ('blocked' in r && r.gone && k === mainId.current && r.mainId && r.mainId !== k) {
        /*
         * 다른 기기에서 AI 를 껐다 켜서 이 메인이 지워졌다(R2) — 보낸 글을 입력칸으로 돌려 새 메인으로 옮기고 연다(저절로 다시 보내지 않는다).
         * 보던 대화가 따로 있으면 메인 번호와 글만 옮긴다
         */
        store.failSend(requestId);
        store.takeBack(requestId);
        const fresh = r.mainId;
        const viewing = store.open() === k;
        mainId.current = fresh;
        mainTries.current = 0;
        dropCoachThread(owner, k);
        store.moveDraft(k, fresh);
        if (viewing) store.setOpen(fresh);
        toast(t.chatMainRestarted);
        return;
      }
      if ('blocked' in r && r.pending) {
        /* 같은 보내기가 아직 답을 쓰는 중 — 못 보낸 줄로 남겨 같은 번호로 다시 보내게(두 번째 AI 부르기 없이 저장된 답을 받는다) */
        store.failSend(requestId);
        if (store.open() === k) setNotice(r.blocked);
        return;
      }
      if ('error' in r || 'blocked' in r) {
        /* 막힘 · 확인 실패는 저장하지 않았다 — 글을 입력칸으로 돌려준다. 까닭 코드(UX-135 2)로 할 일을 가른다(저절로 다시 보내지 않는다) */
        store.failSend(requestId);
        /* 글을 입력칸으로 — 그새 쓴 글이 있으면 덮지 않고 '보내지 못함' 줄로 남긴다(C04) */
        const back = store.takeBack(requestId);
        const why = sendFailureOf(r);
        if (why?.kind === 'daily' || why?.kind === 'budget') {
          /* 상한 — 남은 0 · 다시 쓸 수 있는 때를 바로 그린다(보내기 · 다시 보내기가 서버 부르기 전에 막힌다) */
          setGeneral((g) => (g ? { ...g, left: 0, resetAt: why.resetAt, blockWhy: why.kind as 'daily' | 'budget' } : g));
        }
        if (why?.kind === 'consent') void refreshGeneral(k);
        /* 붙인 자료를 서버가 열 수 없다 — 그 자료는 버리고(다른 것을 대신 붙이지 않는다) 글만 돌려준다. 그새 새로 잡힌 칩은 건드리지 않는다(UX-135 4 · R2) */
        if (sent && why?.kind === 'source') {
          if (store.open() === k) setNotice(uxCopy(locale).attachGone);
          return;
        }
        /*
         * 글이 그 대화 입력칸으로 돌아왔고 그 대화가 아직 열려 있으면 — 같이 보냈던 칩도 미리보기로만(꺼진 채) 돌려준다. 다시 '붙이기'를 눌러야 실린다.
         * 다른 대화가 열렸거나 지웠거나 글이 줄로 남았으면 돌려주지 않는다(C04). 새 칩이 있으면 그대로
         */
        if (sent && back !== null && store.open() === k) setAttach((cur) => cur ?? sent.chip);
        if (store.open() === k) setNotice(failureText(locale, why, 'error' in r ? r.error || t.chatResend : r.blocked, new Date()));
        /* 상한 · 장애여도 앱이 기록에서 바로 찾은 답이 있으면 같이 보인다 — 저장되지 않는 제한된 답 */
        /* 거두는 말이면 답을 못 받았어도 서버가 기다리던 제안을 끝냈다 — 화면의 단추도 닫는다 */
        if ('blocked' in r && withdrawsOf(said)) setShown((cur) => (cur && cur.key === k ? { ...cur, messages: retireCards(cur.messages, { said }) } : cur));
        if ('blocked' in r && r.local && store.open() === k) setLocalHit({ key: k, ...r.local });
        return;
      }
      const landed = store.finishSend(requestId, r.reply);
      if (!landed) return;
      /* 저장된 두 마디의 만든 때(COACH-DM-1212) — 옛 서버면 없음(지어내지 않는다 — 날짜 줄 없이, 다시 읽으면 서버 시각) */
      const times = r as { at?: unknown; saidAt?: unknown };
      const mine: Msg = { id: `me-${requestId}`, role: 'user', text: said, adjusts: [], goal: null, act: null, cards: [], author: null, ...(typeof times.saidAt === 'string' ? { at: times.saidAt } : {}) };
      /* 이 답을 쓴 코치 — 서버가 준 스냅숏(감사 9). 옛 서버면 없음(지금 코치 이름을 붙이지 않는다) */
      const author = (r as { author?: unknown }).author;
      const reply: Msg = { id: r.messageId, role: 'coach', text: r.reply, adjusts: r.adjusts, goal: r.goal, act: r.act, cards: r.cards, ...(r.evidence?.length ? { evidence: r.evidence } : {}), author: typeof author === 'string' ? (author as CoachId) : null, ...(typeof times.at === 'string' ? { at: times.at } : {}) };
      /*
       * 남은 마디는 계정 것 — 다른 대화에 내린 답이어도 바꾼다. 마지막 마디를 썼으면 서버가 준 까닭 · 다시 쓸 수 있는 때로 바로 막힘 글을 그리고,
       * 없으면(옛 서버) 서버에 다시 묻는다(UX-135 2 · 검토 02)
       */
      const after = generalAfterReply({ consented: true, left: r.left }, r);
      setGeneral((g) => (g ? generalAfterReply(g, r).next : g));
      if (after.refetch) void refreshGeneral(null);
      if (landed === store.open()) {
        if (navigation.isFocused() && AppState.currentState === 'active' && !store.draft(landed) && r.cards.some(card => card.liveSessionId)) expand();
        /* 다시 읽은 대화에 이미 들어 있으면(끊긴 뒤 저장된 답을 다시 받은 것) 두 번 붙이지 않는다 */
        setShown((cur) =>
          cur && cur.key === landed
            ? { ...cur, saved: true, title: cur.saved ? cur.title : titleFromText(said), messages: cur.messages.some((m) => m.id === reply.id) ? cur.messages : [...retireCards(cur.messages, { said, proposed: reply.cards.some((k) => k.changes) }), mine, reply] }
            : cur
        );
      } else dropCoachThread(owner, landed);
      /* 열어 달라고 한 화면 — 그새 아무것도 바뀌지 않았을 때만 바로 연다. 아니면 카드의 열기 단추로 남는다 */
      const go = r.cards.find((x) => x.auto && (x.open?.kind === 'view' || x.open?.kind === 'back'));
      const verdict = go && autoOpen({
        auto: true,
        sameThread: landed === store.open(),
        focused: navigation.isFocused(),
        active: AppState.currentState === 'active',
        draft: store.draft(landed),
        navBefore,
        navNow: navNow(),
        tab: go.open?.kind === 'view' && VIEWS[go.open.view]?.route === 'index',
        deepStack: stackDepthBelow() > 1,
      });
      if (go && verdict === 'open') openCoachCard(go, { reply: r.reply, coach: typeof author === 'string' ? author : null, close: surface?.close });
    } catch {
      /* 연결 끊김(서버에 닿지 못함) — 못 보낸 줄로 남겨 같은 번호로 다시 보내게(저절로 다시 보내지 않는다, 같은 질문은 서버가 한 번만 센다) */
      store.failSend(requestId);
      if (store.open() === k) setNotice(failureText(locale, sendFailureOf('network'), t.chatResend, new Date()));
    }
    void reconcileWithdrawn();
    /* 답 · 못 보낸 줄이 붙으면 따라 내려갈지는 길이가 바뀔 때 정한다(onContentSizeChange — 읽던 자리를 빼앗지 않게) */
  };

  const send = (said: string) => {
    const body = said.trim();
    if (!body || !shown || !general) return;
    /* 남은 0 · 동의 없음 · 확인 안 된 기록이면 서버를 부르지 않고 쓴 글을 그대로 둔다(UX-135 2) */
    const gate = composerGate(general, shown.record);
    if (gate.kind !== 'ready') return setNotice(gateNotice(gate));
    /* 직접 보냈다 — 지난 답을 읽던 중이어도 내 말이 보이게 내려간다 */
    applyFollow({ type: 'send' });
    if (fixture) {
      const mine: Msg = { id: `fx-me-${++seq.current}`, role: 'user', text: body, adjusts: [], goal: null, act: null, cards: [], at: new Date().toISOString() };
      store.setDraft(shown.key, '');
      setShown((cur) => (cur ? { ...cur, messages: [...cur.messages, mine] } : cur));
      setTimeout(() => {
        setShown((cur) => (cur ? { ...cur, messages: [...cur.messages, { id: `fx-r-${++seq.current}`, role: 'coach', text: coachFixtureReply(body, locale), adjusts: [], goal: null, act: null, cards: [], at: new Date().toISOString() }] } : cur));
      }, 700);
      return;
    }
    /* 이 대화에서 '붙이기'한 칩만 이 글과 함께 쓴다 — 보내기 줄에 얼리고 입력칸에서는 걷는다(보내는 중 둘째 글에 다시 실리지 않게, R2) */
    const sent = sentAttachOf(attach, shown.key);
    /*
     * 붙이기를 모르는 옛 서버(목록에 features 없음)는 붙인 칸을 말없이 버리고 마디는 센다 — 보내지 않고 쓴 글 · 칩을 그대로 두고 알린다(R2).
     * 칩을 걷으면 예전처럼 글만 보낸다
     */
    if (sent && !serverFeatures.current?.attach) return setNotice(ux.attachUnavailable);
    const { requestId, newThread } = store.startSend(shown.key, body, sent);
    if (sent) setAttach(null);
    void deliver(shown.key, requestId, newThread, body, sent);
  };

  const retry = (requestId: string, said: string) => {
    if (!shown) return;
    /* 다시 보내기도 같은 막힘을 먼저 — 남은 0 이면 서버를 부르지 않는다(UX-135 2) */
    if (general) {
      const gate = composerGate(general, shown.record);
      if (gate.kind !== 'ready') return setNotice(gateNotice(gate));
    }
    /* 실패한 그 줄의 대화가 지금 열린 대화일 때만(늦게 불린 콜백은 아무것도 보내지 않는다, C04) */
    /* 얼려 둔 자료가 있는 줄은 지금 서버가 붙이기를 받을 때만 — 아니면 알리고 줄은 다시 보낼 수 있게 둔다(R2) */
    const again = store.retry(requestId, store.open(), !!serverFeatures.current?.attach);
    if (again === 'attach') return setNotice(ux.attachUnavailable);
    if (!again) return;
    applyFollow({ type: 'send' });
    /* 실패한 그 줄의 대화 · 글 · 얼린 자료 그대로 — 늦게 불린 콜백이어도 지금 열린 다른 대화로 보내지 않는다(R2) */
    void deliver(again.key, again.requestId, again.newThread, again.text, again.attach);
  };

  /* 첫 화면 추천 — 입력칸에 초안만 넣는다(보내지 않는다). 쓰던 글이 있으면 먼저 묻는다 */
  const suggest = (s: Topic) => {
    if (!shown) return;
    const k = shown.key;
    const put = () => {
      store.setDraft(k, s.draft);
      requestAnimationFrame(() => input.current?.focus());
    };
    if (suggestionAction(store.draft(k)) === 'insert') return put();
    panels.show({ kind: 'form', title: t.chatReplaceTitle, detail: t.chatReplaceDetail, submit: t.chatReplaceSubmit, apply: put });
  };

  const newConversation = () => {
    if (fixture) return;
    if (shown && !shown.saved && !shown.messages.length && !shown.source && !store.draft(shown.key) && !pending.length) {
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    /* 쓰던 새 대화는 지우지 않는다 — 목록의 '이어서 쓰기'로 남는다(검토 05) */
    const k = shown?.key;
    if (k && store.isBusyDraft(k)) toast(uxCopy(locale).draftKept);
    store.newDraft();
  };

  function openSettings() {
    if (!expanded) surface?.moveDetent(1, reduceMotion ? 0 : 260);
    panels.show({ kind: 'page', content: <CoachSettingsContent embedded onClose={panels.close} onConsent={() => {
        panels.close();
        if (drawerRef.current.phase !== 'closed') closeList('cancel');
      }}
      onStyle={(style: StyleView, from: string | null) => {
        /* 설정 화면이 그 값을 읽은 계정(from)이 지금 계정일 때만(감사 14) — 다른 계정의 늦은 답을 이 화면에 쓰지 않는다 */
        if (from === null || shellOwner() !== from) return;
        /* 코치를 바꾸면 대화 머리 이름도 바로(옛 이름이 남지 않게) */
        rememberCoachId(owner, style.coach);
        if (style.locale) rememberServerCoachLocale(style.locale, from);
        setGeneral((g) => (g ? { ...g, coach: style.coach, locale: style.locale, kangStrong: style.kangStrong } : g));
      }}
      onReset={(why) => {
        setListRevision(n => n + 1);
        if (why === 'off') {
          setGeneral(cur => cur && { ...cur, consented: false, left: 0 });
          setNotice(null);
        }
      }} /> });
  }

  const more = () => {
    const choices = {
      new: { label: t.newChat, icon: 'plus', run: newConversation },
      settings: { label: t.settingsTitle, icon: 'settings', run: openSettings },
      rename: { label: t.listRename, icon: 'pencil', run: () => {
        if (shown?.saved) threadActions.rename(shown.key, shown.title, (title) => setShown(cur => cur?.key === shown.key ? { ...cur, title } : cur));
      } },
      delete: { label: shown?.main ? t.chatClearMain : t.listDelete, icon: 'trash2', danger: true, run: () => {
        if (!shown?.saved) return;
        const k = shown.key;
        /* 메인은 마디만 비우고 같은 대화로 남는다 — 다시 읽어 빈 메인을 그린다(쓰던 글은 그대로) */
        if (shown.main)
          return threadActions.remove(k, () => {
            dropCoachThread(owner, k);
            void loadThread(k);
            toast(t.chatMainCleared);
          }, true);
        threadActions.remove(k, () => {
          dropCoachThread(owner, k);
          store.forget(k);
          toast(t.listDeleted);
        });
      } },
    } as const;
    panels.show({ kind: 'menu', title: t.chatMenuTitle, onDismiss: () => {
      if (moreBtn.current) AccessibilityInfo.sendAccessibilityEvent?.(moreBtn.current, 'focus');
    }, choices: overflowMenu({ saved: !!shown?.saved && !fixture, main: !!shown?.main && !fixture }).map(k => choices[k]) });
  };

  /* 기록 없이 계속 — 저장된 대화는 서버에서 기록을 떼고, 초안은 기록만 뗀다 */
  const continueWithoutRecord = async () => {
    if (!shown) return;
    const k = shown.key;
    if (shown.saved) {
      const r = await coachRpc<Awaited<ReturnType<typeof clearCoachThreadRecord>>>('coach-chat.clearCoachThreadRecord', k).catch(() => null);
      if (!r || 'error' in r) return toast(r && 'error' in r ? r.error : t.weakTap);
    } else {
      store.clearSource(k);
      labels.current.delete(k);
    }
    setShown((cur) => (cur?.key === k ? { ...cur, source: null, record: null } : cur));
  };

  /* 보내기 전 막힘(UX-135 2) — 남은 0 이면 보내기 단추를 끄고 쓴 글은 그대로 */
  const sendGate = general ? composerGate(general, shown?.record ?? null) : null;
  const chip = attach ? attachChipView(locale, attach) : null;
  /* 첫 화면 추천 — 서버가 확인한 사실로 고른 열쇠(UX-135 6), 최대 2장 */
  const topics = shown ? chatTopics(shown.source, shown.record, locale, starters) : [];
  const chipOn = !!attach?.on;
  const empty = !!shown && shown.messages.length === 0 && pending.length === 0;
  useLayoutEffect(() => { emptyRef.current = empty; }, [empty]);
  const count = shown ? shown.messages.length + pending.length : 0;
  /* 머리 제목 — 초안은 지금 코치 이름(모르면 '새 대화'), 메인은 앱 언어의 '메인 대화', 그 밖은 저장된 제목(선수가 붙인 이름 그대로) */
  const coachId = general ? general.coach : cachedCoachId(owner);
  const draftTitle = coachId ? coachName(coachId, locale).full : t.newChat;
  const headTitle = fixture ? t.fixtureTitle : shown?.saved && shown.main ? t.mainTitle : threadTitle(!!shown?.saved, shown?.title ?? '', draftTitle);

  const lastLine=shown?.messages.at(-1);
  const followOptions=lastLine?.role==='coach' ? firstOptions(lastLine.text) : null;
  const intakeKey=owner+'|'+shown?.key;
  const paused=pauseKey===intakeKey;
  const firstTurn=!!starters?.intro && !shown?.messages.length;
  const followGreeting = !!(starters?.firstSpeech && shown?.main && !chip && !shown.source &&
    !starters.keys.includes('pain') && lastLine?.role === 'coach' && awaitingFirstFollowUp(lastLine.text));
  const intake=!!(general?.consented && starters?.firstSpeech && locale==='ko' && shown?.main &&
    !fixture && !shown.source && !chip && !workoutView() && !starters.keys.includes('pain') &&
    (firstTurn || followOptions));
  const consultation=intake && !pending.length && sendGate?.kind==='ready' && shown ?
    <FirstConversation c={c} casual={starters?.firstSpeech==='casual'} recent={!!starters?.lastThrow}
      paused={paused} options={firstTurn&&otherKey===intakeKey ? otherFocusOptions : followOptions}
      onPause={()=>setPauseKey(paused?null:intakeKey)}
      onChoose={label=>{
        if(label === otherFocusChoice){setOtherKey(intakeKey);return;}
        const remember=label === firstReviewChoice;
        const draft=remember ? firstMemory(shown.messages) : label;
        if(!draft) return;
        if(remember || text.trim()) return suggest({draft,icon:'log',title:label,sub:''});
        send(draft);
      }}/> : null;

  const toLatest = () => applyFollow({ type: 'latest' });

  /* 길이가 바뀌었다 — 처음이면 안 읽은 첫 마디(없으면 끝)로, 그다음은 끝을 따라가는 중일 때만 따라간다 */
  const onGrow = (content: number) => {
    metrics.current = { ...metrics.current, content };
    if (!shown) return;
    if (!positioned.current) {
      const first = jumpTo.current ?? shown.unreadIds[0];
      if (!first) toRest(false);
      else {
        const box = boxes.current.get(first);
        if (!box) return;
        scroll.current?.scrollTo({ y: anchorOffset(readY.current + box.y, occTop), animated: false });
      }
      positioned.current = true;
      follow.current = followStart(count, !first);
      setUnseen(false);
      return;
    }
    applyFollow({ type: 'content', count });
  };

  /* 손으로 굴린 것만 '끝에서 읽는 중인가'를 바꾼다(끌기 · 미끄러짐이 끝날 때) */
  const onUserScrollEnd = () => {
    userScroll.current = false;
    applyFollow({ type: 'user', metrics: metrics.current });
  };

  /*
   * 대화 줄(COACH-DM-1212) — 저장된 마디와 보내는 중 · 못 보낸 줄을 한 차례로. 날짜 줄 · 묶음은 기기 시간대 달력으로 그릴 때마다 다시 셈한다
   * (저장된 대화를 바꾸지 않는다 — 날짜 줄은 마디 수 · 찾기 번호 · 읽음 · 보내기 상태 · AI 기억 밖)
   */
  const entries: ({ kind: 'msg'; m: Msg } | { kind: 'pending'; p: Pending })[] = shown
    ? [...shown.messages.map((m) => ({ kind: 'msg' as const, m })), ...pending.map((p) => ({ kind: 'pending' as const, p }))]
    : [];
  const rows = timeline(
    entries.map((e): TimelineItem =>
      e.kind === 'msg'
        ? { id: e.m.id, role: e.m.role, author: e.m.author ?? null, at: e.m.at ?? null, breakAfter: e.m.cards.length > 0 || e.m.adjusts.length > 0 || !!e.m.goal || !!e.m.act }
        : { id: e.p.requestId, role: 'user', at: e.p.at ?? null, failed: e.p.state === 'failed' }
    )
  );
  const bubbleWidth = dmBubbleWidth(sheetW);
  const today = new Date();
  const chatOn = !!shown && !!general && general.consented;
  const wallpaper = useChatWallpaper(chatOn && !fixture, locale, coachId);
  const photo = !!wallpaper.uri;
  /* 낮은 창 + 자판 — 끝을 따라가던 사람에게 마지막 답의 글부터 보인다(링크 · 카드만 남지 않게). 지난 답을 읽던 사람의 자리는 그대로 */
  const lastMsg = shown?.messages.at(-1);
  const lastId = !pending.length && lastMsg?.role === 'coach' ? lastMsg.id : null;
  useEffect(() => {
    if (!chrome.tight || !kbShown || !lastId) return;
    const timer = setTimeout(() => {
      const box = boxes.current.get(lastId);
      if (!box || !follow.current.following) return;
      dropPlace();
      const to = lastAnswerOffset(box, { top: readY.current, height: viewport.current.height - occTop - occBottom, occTop });
      if (to != null) scroll.current?.scrollTo({ y: to, animated: false });
    }, 60);
    return () => clearTimeout(timer);
  }, [chrome.tight, kbShown, lastId, occTop, occBottom, areaH, dropPlace]);
  // 처음 배치하거나 자판이 전환되는 동안의 순간적인 높이 변화는 무시한다. 입력이 짧아져도 자동으로 접지 않는다.
  useEffect(() => {
    if (!fit.expand || !surface || !chatOn || !focused || drawerOpen || panels.active) return;
    const timer = setTimeout(() => surface.moveDetent(1, reduceMotion ? 0 : 240), 100);
    return () => clearTimeout(timer);
  }, [fit.expand, surface, chatOn, focused, drawerOpen, panels.active, reduceMotion]);

  return (
    // 자판은 창이 비킨다(낮은 창은 자판 위로 통째로, 높은 창은 바닥만 — coach/surface-model.ts coachSheetRect). 창 좌우는 이미 안전 영역 안.
    <View style={{ flex: 1, backgroundColor: c.page }} onLayout={(e) => {
      const w = e.nativeEvent.layout.width;
      if (sheetW > 0 && Math.abs(w - sheetW) > 1) turned.current = reading.current;
      setSheetW(w);
    }}>
      {/*
       * 납작하게 접지 않는다(notifications/screen.tsx 와 같은 까닭) — formSheet 는 시트 안쪽 틀 바로 밑의 목록(ScrollView)을 찾아 시트 맨 위(0,0)로
       * 옮긴다(react-native-screens correctScrollViewFrame). 이 틀이 남으면 목록은 제자리
       */}
      {/* 목록 서랍이 열린 동안 밑의 대화 · 입력은 화면 읽기에서 숨긴다(누름은 서랍의 흐린 덮개가 받는다) */}
      <View collapsable={false} style={{ flex: 1 }} accessibilityElementsHidden={drawerOpen} importantForAccessibility={drawerOpen ? 'no-hide-descendants' : 'auto'}>
        {chatOn && shown && general ? (
          <View style={{ flex: 1 }} onLayout={(e) => setAreaH(Math.round(e.nativeEvent.layout.height))}>
            {/* 입력 뒤 빛 — 대화 글 뒤 층(꾸밈, 누름 없음). 알약 밑 GLOW.below 에 기준 */}
            {wallpaper.uri ? <PhotoBackdrop uri={wallpaper.uri} c={c} /> :
              <ComposerGlow c={c} focused={composerFocused} style={{ left: -40, right: -40, bottom: bottomPad - GLOW.below - GLOW.height }} />}
            {/* 굴리기는 창 끌기와 같이 알아본다 — 맨 위에서 아래로 끌면 창이 내려가고, 굴러가 있으면 굴리기가 먼저(coach/surface.tsx). 낮은 창은 굴리지 않고 창을 끈다 */}
            <GestureDetector gesture={surface?.scrollGesture ?? NO_GESTURE}>
              {/* 목록 한 장 — 창 맨 위(떠 있는 머리 뒤)부터 알약의 다 덮인 줄(T + r)까지. 직선 끝은 알약 뒤에 숨는다 */}
              <ScrollView
                ref={scroll}
                style={[StyleSheet.absoluteFill, { bottom: edges.scrollBottom }]}
                contentContainerStyle={[{ alignItems: 'center', paddingTop: edges.padTop, paddingBottom: edges.padBottom, flexGrow: 1 }, empty && { justifyContent: 'center' }]}
                scrollIndicatorInsets={{ top: headerH, bottom: occBottom }}
                onLayout={e => {
                  const h = e.nativeEvent.layout.height;
                  const before = metrics.current;
                  viewport.current.height = h;
                  metrics.current = { ...before, viewport: h };
                  holdPlace(occTop);
                  /* 자판이 오르거나 창이 낮아지거나 알약이 자라 보이는 높이가 줄었다 — 끝을 읽던 중이면 끝이 알약 밑에 숨지 않게(읽던 중이면 위 자리 그대로) */
                  if (keepsEnd({ before: before.viewport, now: h, following: follow.current.following, content: before.content })) toRest(false);
                }}
                bounces={false} keyboardShouldPersistTaps="handled"
                scrollEventThrottle={16} onScroll={e => {
                  const y = e.nativeEvent.contentOffset.y;
                  viewport.current.y = y;
                  metrics.current = { ...metrics.current, y };
                  surface?.scrollY.set(y);
                  if (userScroll.current) applyFollow({ type: 'user', metrics: metrics.current });
                  if (!turned.current && !growing.current) reading.current = follow.current.following ? null : anchorOf(boxes.current, y - readY.current, occTop);
                }}
                onScrollBeginDrag={() => { userScroll.current = true; dropPlace(); }}
                onScrollEndDrag={onUserScrollEnd}
                onMomentumScrollBegin={() => { userScroll.current = true; }}
                /* 앱이 굴린 것(scrollTo)도 iOS 는 '굴림 끝'을 보낸다 — 손으로 굴리던 때만 따라가기를 다시 정한다 */
                onMomentumScrollEnd={() => { if (userScroll.current) onUserScrollEnd(); }}
                onContentSizeChange={(_w, h) => {
                  onGrow(h);
                  const at = turned.current;
                  if (!at) return;
                  requestAnimationFrame(() => {
                    const to = scrollForAnchor(boxes.current, at, occTop - readY.current);
                    turned.current = null;
                    if (to != null) scroll.current?.scrollTo({ y: to, animated: false });
                  });
                }}>
                {/* 말풍선과 조작 뒤의 빈 공간만 길게 누른다. 글 선택과 스크롤은 원래 뷰가 받는다. */}
                {wallpaper.hold ? <Pressable style={StyleSheet.absoluteFill} accessible={false} delayLongPress={480} onLongPress={wallpaper.hold} /> : null}
                {/* 읽기 열 — 알약과 같은 X(바깥 약 8pt), 넓은 화면에서도 약 660pt 안 */}
                <View pointerEvents="box-none" style={st.read} onLayout={(e) => { readY.current = e.nativeEvent.layout.y; }}>
                {jumpNote ? (
                  <View style={[st.jumpNote, { borderColor: c.line, backgroundColor: c.page }]} accessible accessibilityLiveRegion="polite">
                    <Text style={[TYPE.sub, { color: c.muted, flex: 1 }]}>{jumpNote === 'partial' ? ux.jumpPartial : ux.jumpMissing}</Text>
                    {jumpNote === 'partial' ? (
                      <ActionButton
                        label={ux.jumpLatest}
                        compact
                        tone="secondary"
                        onPress={() => {
                          setJumpNote(null);
                          setHilite(null);
                          void loadThread(shown.key);
                        }}
                      />
                    ) : null}
                  </View>
                ) : null}
                {empty && (!consultation || paused) ? (
                  <Pressable accessible={false} onLongPress={wallpaper.hold} delayLongPress={480} style={photo ? [st.photoEmpty, { backgroundColor: c.page }] : null}>
                    <ChatEmpty c={c} compact={!expanded} topics={topics} intro={starters?.intro ? ux.starterIntro : null} onPick={suggest} />
                  </Pressable>
                ) : null}
                {entries.map((e, i) => {
                  const row = rows[i];
                  /* 묶음 안 3pt · 묶음 사이 12pt. 날짜 줄이 있으면 그 줄이 위 여백을 맡는다 */
                  const gap = i === 0 || row.divider ? 0 : row.first ? DM.groupGap : DM.innerGap;
                  const divider = row.divider ? <DayDivider photo={photo} c={c} label={dayLabel(dayOfKey(row.divider), locale, today)} /> : null;
                  if (e.kind === 'pending') {
                    const p = e.p;
                    return (
                      <Fragment key={p.requestId}>
                        {divider}
                        <View pointerEvents="box-none" style={{ gap: 8, marginTop: gap }}>
                          <MineBubble maxWidth={bubbleWidth} c={c} text={p.text} state={p.state} first={row.first} last={row.last} />
                          {p.state === 'failed' ? <FailedRow c={c} onRetry={() => retry(p.requestId, p.text)} onEdit={() => {
                                if (store.takeBack(p.requestId) === null) setNotice(ux.editKeepsDraft);
                                input.current?.focus();
                              }} /> : null}
                        </View>
                      </Fragment>
                    );
                  }
                  const m = e.m;
                  return (
                    <Fragment key={m.id}>
                      {divider}
                      {/* 마디 자리는 말풍선 몸(날짜 줄 밑)부터 — 읽음 · 찾기는 이 자리에 읽기 열의 자리를 더해 쓴다 */}
                      <View pointerEvents="box-none" style={{ marginTop: gap }} onLayout={ev => {
                        const { y, height } = ev.nativeEvent.layout;
                        boxes.current.set(m.id, { y, height });
                        if (!positioned.current && m.id === (jumpTo.current ?? shown.unreadIds[0])) {
                          positioned.current = true;
                          jumpTo.current = null;
                          follow.current = followStart(count, false);
                          scroll.current?.scrollTo({ y: anchorOffset(readY.current + y, occTop), animated: false });
                        }
                      }}>
                        <View pointerEvents="box-none" style={m.id === hilite ? [st.hilite, { backgroundColor: c.skyTint }] : null}>
                          <Bubble photo={photo} maxWidth={longReply(m.text) ? dmBubbleWidth(sheetW, true) : bubbleWidth} m={m} c={c} coach={coachId} locale={locale} row={row} />
                        </View>
                      </View>
                    </Fragment>
                  );
                })}
                {consultation}
                {thinking ? <Text accessibilityLiveRegion="polite" style={[TYPE.sub, st.thinking, { color: c.muted }, photo && [st.photoThinking, { backgroundColor: c.page }]]}>{t.chatThinking}</Text> : null}
                </View>
              </ScrollView>
            </GestureDetector>
            {/* 지난 답을 읽는 동안 새 답이 왔다 — 자리는 두고 누르면 끝으로. 알약 · 덧붙임 바로 위 */}
            {unseen ? (
              <View pointerEvents="box-none" style={[st.latestWrap, { bottom: edges.scrollBottom + edges.latestBottom }]}>
                <Press accessibilityRole="button" accessibilityLabel={t.chatLatest} accessibilityHint={t.chatLatestHint} onPress={toLatest} style={st.latestHit}>
                  <View style={[st.latest, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
                    <Icon name="arrow-down" size={15} strokeWidth={2.6} color={c.link} />
                    <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>{t.chatLatest}</Text>
                  </View>
                </Press>
              </View>
            ) : null}
            {/* 입력 알약 · 덧붙임 — 대화 앞(누름을 받는다). 알약의 둥근 윗변 자체가 지나가는 대화를 가린다 */}
            <View pointerEvents="box-none" style={[st.bar, { paddingBottom: bottomPad }]}>
              <ChatComposer
                c={c}
                wallpaper={wallpaper.button}
                inputRef={input}
                value={text}
                onChange={(v) => {
                  store.setDraft(shown.key, v);
                  if (localHit) setLocalHit(null);
                }}
                placeholder={shown.source ? t.composerPlaceholderRecord : t.composerPlaceholder}
                onSend={() => send(text)}
                busy={thinking}
                blocked={sendGate?.kind !== 'ready'}
                notice={notice ?? (sendGate?.kind === 'quota' || sendGate?.kind === 'blocked' ? gateNotice(sendGate) : null)}
                usage={sendGate?.kind === 'ready' && general.left <= 5 ? t.composerUsage(general.left) : null}
                inputMaxH={fit.inputMaxH} inputPad={fit.inputPad}
                notesMaxH={fit.notesMaxH}
                onMetrics={onBarMetrics}
                onFocusChange={setComposerFocused}
                accessory={
                  localHit?.key === shown.key ? (
                    <LocalHit c={c} hit={localHit} />
                  ) : chip ? (
                    <AttachChip
                      c={c}
                      on={chipOn}
                      label={chip.label}
                      a11y={chip.a11y}
                      state={chip.state}
                      hint={ux.attachHint}
                      toggle={chip.toggle}
                      toggleA11y={chip.toggleA11y}
                      dismiss={chip.dismiss}
                      videoNote={chip.videoNote}
                      shape={chipShape(chrome.tight, noteFocused)}
                      onNoteFocus={setNoteFocused}
                      onToggle={() => setAttach((cur) => chipAfter(cur, cur?.on ? 'exclude' : 'include', shown?.key ?? null))}
                      onDismiss={() => setAttach((cur) => chipAfter(cur, 'dismiss'))}
                      note={
                        attach?.a.kind === 'compare'
                          ? {
                              value: attach.note ?? '',
                              max: NOTE_MAX,
                              placeholder: ux.attachNotePlaceholder,
                              a11y: ux.attachNoteA11y,
                              only: !!attach.noteOnly,
                              onlyLabel: ux.attachNoteOnlyLabel,
                              onlyA11y: ux.attachNoteOnlyA11y,
                              onChange: (v: string) => setAttach((cur) => chipAfter(cur, { note: v })),
                              onOnly: () => setAttach((cur) => chipAfter(cur, 'noteOnly')),
                            }
                          : null
                      }
                    />
                  ) : null
                }
              />
            </View>
          </View>
        ) : (
          <View style={{ flex: 1, paddingTop: headerH }}>
            {(!shown || !general) && !failed ? <ActivityIndicator style={{ marginTop: 40 }} /> : null}
            {shown && general && !general.consented ? <ConsentView locale={general.locale ?? locale} consent={general.consent} onAgree={() => void agree()} c={c} t={t} /> : null}
          </View>
        )}
        {/* 머리 밑 점점 흐려지기 — 대화가 머리 뒤로 지나갈 때만(동의 · 불러오기 화면은 머리 밑에서 시작) */}
        {chatOn ? <HeaderVeil c={c} height={headerH} feather={chrome.feather} /> : null}
        {/* 떠 있는 머리 — 두 높이 모두 같다. 낮을 때는 '크게 보기' 동작을 함께 읽어 준다(손잡이를 끌지 못하는 사람) */}
        <View pointerEvents="box-none" style={st.head} onLayout={(e) => setHeaderH(Math.round(e.nativeEvent.layout.height))}>
          <View style={{ paddingHorizontal: DM.headerGutter, paddingTop: chrome.headerTop }}>
            <ThreadHeader
              c={c}
              title={headTitle}
              isDraft={!shown?.saved}
              coach={fixture ? null : coachId}
              kangStrong={general?.kangStrong}
              main={!!shown?.main && !fixture}
              expanded={expanded}
              onExpand={expand}
              onList={openList}
              listRef={listBtn}
              titleRef={headingRef}
              onMore={more}
              tight={chrome.tight}
              onAnswer={kbShown && (chrome.tight || fit.fallback) ? () => Keyboard.dismiss() : undefined}
              moreRef={moreBtn}
              onClose={() => close(source.fromHome === '1' ? () => leaveTo('/today') : undefined)}
            />
          </View>
          {shown?.record ? <RecordBand c={c} record={shown.record} onContinue={() => void continueWithoutRecord()} onClose={() => close()} /> : null}
          {failed ? <View style={{ padding: 16, gap: 10 }}><Text style={[TYPE.body, { color: c.danger }]}>{failed === WEAK ? t.chatWeak : failed}</Text><ActionButton label={t.recheck} compact tone="secondary" onPress={() => { setFailed(null); const k = store.open(); if (ready && k && !store.isDraft(k)) void loadThread(k); else if (!ready) void openInitial(); }} /></View> : null}
        </View>
      </View>
      {drawerOpen && sheetW > 0 ? (
        <ThreadDrawer
          c={c}
          owner={owner}
          key={listRevision}
          onSettings={openSettings}
          bottomInset={kbShown ? 0 : Math.max(0, inset.bottom - COACH_SURFACE.bottom - 12)}
          closing={drawer.phase === 'closing'}
          progress={listP}
          width={listPanelWidth(sheetW)}
          reduceMotion={reduceMotion}
          onCancel={() => closeList('cancel')}
          onDone={(why) => closeList(why)}
          onRename={(id, title) => setShown(cur => cur?.key === id ? { ...cur, title } : cur)}
          titleRef={listTitle}
        />
      ) : null}
    </View>
  );
}

/** 국외 이전 동의 — 글은 서버가 준 그 언어 그대로(바꾸지 않는다), 칸 이름 · 단추만 앱 언어 */
function ConsentView({ consent: d, locale, onAgree, c, t }: { locale: CoachLocale; consent: Chat['consent']; onAgree: () => void; c: Palette; t: CoachCopy }) {
  const language = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[locale];
  const rows: [string, string][] = [
    [t.consentTo, d.to],
    [t.consentWhen, d.when],
    [t.consentItems, d.items],
    [t.consentNotSent, d.notSent],
    [t.consentPurpose, d.purpose],
    [t.consentRetention, d.retention],
    [t.consentRefusal, d.refusal],
  ];
  return (
    <ScrollView contentContainerStyle={{ padding: SPACE.side, gap: 12 }}>
      <Text accessibilityRole="header" accessibilityLanguage={language} style={[TYPE.card, { color: c.ink }]}>{d.title}</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={{ gap: 2 }}>
          <Text accessibilityRole="header" accessibilityLanguage={language} style={[TYPE.sub, { color: c.muted, fontWeight: '700' }]}>{k}</Text>
          <Text accessibilityLanguage={language} style={[TYPE.body, { color: c.ink }]}>{v}</Text>
        </View>
      ))}
      <ActionButton label={t.consentAgree} onPress={onAgree} />
    </ScrollView>
  );
}

/**
 * 마디 하나(COACH-DM-1212) — 내 말은 오른쪽 파란 말풍선, 코치 답은 왼쪽 중립 말풍선과 그 묶음 마지막 말풍선 옆 작은 얼굴(쓴 코치 — 모르면 중립,
 * 지금 코치로 붙이지 않는다). 카드 · 목표 · 기록 초안은 말풍선 밖 바로 밑(말풍선과 같은 왼쪽 줄)
 */
function Bubble({ m, c, coach, locale, row, maxWidth, photo }: { photo: boolean; maxWidth?: number; m: Msg; c: Palette; coach: CoachId | null; locale: CoachLocale; row: TimelineRow }) {
  if (m.role === 'user') return <MineBubble maxWidth={maxWidth} c={c} text={m.text} first={row.first} last={row.last} />;
  /* 이 답을 쓴 코치가 지금 코치와 다르면 그 이름 · 누가 썼는지 모르는 옛 답은 지금 코치가 AI 코치가 아닐 때 중립 이름표(감사 9) — 묶음 첫 말풍선 위에만 */
  const author = m.author && COACH_IDS.includes(m.author) ? m.author : null;
  const by = !row.first ? null : author ? (author !== coach ? coachName(author, locale).short : null) : coach && coach !== 'ai' ? coachCopy(locale).coachLegacyLabel : null;
  const evidence = m.evidence ?? [];
  const extras = m.adjusts.length > 0 || !!m.goal || !!m.act || m.cards.length > 0 || evidence.length > 0;
  return (
    <View pointerEvents="box-none" style={{ gap: 10 }}>
      <View pointerEvents="box-none" style={st.incoming}>
        <View style={st.avatarSlot}>{row.avatar ? <CoachAvatarView avatar={coachAvatar(author, locale)} size={DM.inlineAvatar} c={c} /> : null}</View>
        <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0 }}>
          <CoachBubble photo={photo} maxWidth={maxWidth} c={c} text={m.text} by={by} first={row.first} last={row.last} />
        </View>
      </View>
      {extras ? (
        <View style={st.extras}>
          {evidence.length ? <EvidenceRow messageId={m.id} items={evidence} c={c} /> : null}
          {m.adjusts.map((a, i) => (
            <AdjustCard key={`${m.id}-${i}`} a={a} c={c} />
          ))}
          {m.goal ? <GoalOfferCard messageId={m.id} offer={m.goal} c={c} /> : null}
          {m.act ? <ActCard act={m.act} c={c} /> : null}
          {m.cards.map((k) => (
            <CardView key={`${m.id}-${k.id}`} messageId={m.id} card={k} reply={m.text} coach={author} c={c} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * 코치 카드(개인 비서 1단계, lib/coach/card.ts) — 코치가 도구로 낸 제안 하나. 눌러야 실행된다: 화면 열기 · 투구 기록 초안은 그 화면을 열고,
 * 나머지는 서버가 그 마디에서 카드를 다시 읽어 확인한 뒤 실행한다(coach-chat.applyCoachCard). 취소는 서버에도 남는다.
 */
function CardView({ messageId, card, reply, coach, c }: { messageId: string; card: CardData; reply: string; coach: CoachId | null; c: Palette }) {
  const surface = useCoachSurface();
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  /* 제안 · 초안 · 화면 열기 · 적용됨 · 지금 불가(COACH-UX-135 3, coach/card-state.ts) — 열기 · 초안은 적용이 아니다 */
  const [local, setPhase] = useState<CardPhase | null>(null);
  /* 서버에 저장된 끝(적용 · 새 제안으로 바뀜 · 취소 · 시간 지남)이 이 화면에서 누른 것보다 먼저다 — 대화를 다시 읽으면 바로 따른다 */
  const stored = initialCardPhase(card);
  const held = useWithdrawn(messageId, card.id);
  const phase = held === 'cancelled' && stored !== 'applied' && local !== 'applied' ? 'cancelled' : shownPhase(stored, local, held === 'held' || (held !== null && local === null));
  const [receiptNow, setReceipt] = useState<ReceiptView | null>(null);
  const receipt = receiptNow ?? receiptOf(card);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const settle = (next: CardPhase, got: ReceiptView | null) => {
    setPhase(next);
    if (next !== 'applied') return;
    setReceipt(got);
    /* 저장됐다 — 투구 달 · 홈 · 기록 탭이 옛 값을 들고 있지 않게 새로 받는다 */
    if (got) {
      markWrite();
      for (const m of monthsToRefresh(got.views)) void refreshMonth(m);
    }
    const line = got?.line ?? t.cardApplied;
    AccessibilityInfo.announceForAccessibility(line);
    toast(line);
  };
  /** 답을 못 받았다 — 다시 누르기 전에 저장됐는지부터 묻는다. 그것도 못 받으면 '확인하지 못함'(저장됐다 · 안 됐다 말하지 않는다) */
  const readStatus = () => coachRpc<Awaited<ReturnType<typeof coachCardStatus>>>('coach-chat.coachCardStatus', messageId, card.id).catch(() => null);
  const landStatus = (r: unknown) => {
    const s = afterStatus(r);
    setBusy(false);
    setErr(s.phase === 'proposed' ? t.weakTap : null);
    settle(s.phase, s.receipt);
  };
  const check = async () => {
    setBusy(true);
    landStatus(await readStatus());
  };
  const askEvent = useEffectEvent(readStatus);
  const landEvent = useEffectEvent(landStatus);
  /* 거두려 했는데 서버는 이미 저장했다(다른 기기 · 늦은 답) — 취소됐다고 하지 않고 저장된 결과를 받아 보인다 */
  useEffect(() => {
    if (held !== 'applied' && held !== 'missing') return;
    let live = true;
    void askEvent().then((r) => {
      if (live) landEvent(r);
    });
    return () => {
      live = false;
    };
  }, [held]);
  const run = async () => {
    const o = card.open;
    if (o) {
      setErr(null);
      const opened = openCoachCard(card, { reply, coach, close: surface?.close });
      return setPhase(opened ? afterOpen(card) : null);
    }
    /* 지우기 · 그만두기는 한 번 더 묻는다(4단계) */
    if (card.confirm && !(await ask(card.confirm, card.cta, t.cancel, [...(card.changes ?? []).map((x) => `${x.label} ${x.from} → ${x.to}`), ...card.lines].join('\n')))) return;
    const live = card.liveSessionId ? beginWorkoutEdit(card.liveSessionId) : undefined;
    if (card.liveSessionId && !live) {
      setErr(t.liveEditPending);
      return;
    }
    setBusy(true);
    setErr(null);
    const confirm = confirmOf(card);
    const r = await coachRpc<Awaited<ReturnType<typeof applyCoachCard>>>('coach-chat.applyCoachCard', messageId, card.id,
      ...(confirm ? [live ? { ...confirm, liveWorkout: live.view } : confirm] : [])
    ).catch(() => null).finally(() => live?.finish());
    /* 답이 유실됐다 — 다시 누르기 전에 저장됐는지부터 */
    if (!r) return void check();
    setBusy(false);
    const next = afterApply(r);
    /* 끊김(답 없음)은 약한 연결 글, 서버가 준 까닭은 그대로 */
    setErr(next.phase === 'applied' ? null : (next.error ?? (r ? t.tryAgain : t.weakTap)));
    settle(next.phase, receiptOf(r));
  };
  /* 취소 — 단추를 바로 닫고 서버에도 남긴다. 끊겨도 단추를 되살리지 않고 연결되면 다시 부탁한다 */
  const cancel = () => {
    withdrawCards([{ m: messageId, c: card.id }]);
    void reconcileWithdrawn();
  };
  const header =
    { applied: u.cardApplied, undone: u.cardUndone, closed: u.cardUnavailable, draft: u.cardDraft, opened: u.cardOpen, suggest: t.cardSuggest, needsTap: t.cardNeedsTap }[cardHead(phase, !!receipt?.undone, !!card.open)];
  const keepLabel = t.keepWorkout;
  const doneText = receipt?.line ?? (card.open?.kind === 'log' ? t.cardDoneLog : t.tagApplied);
  const showLines = phase !== 'applied' && phase !== 'cancelled' && phase !== 'withdrawing' && phase !== 'unavailable' && phase !== 'ended';
  const quiet = phase === 'unavailable' || phase === 'ended' || phase === 'cancelled' || phase === 'withdrawing';
  /* 화면 · 기록 열기는 한 줄 단추로 — 답보다 큰 카드가 대화를 밀어내지 않게. 누르는 자리는 44 이상 */
  if (card.open?.kind === 'view' || card.open?.kind === 'back')
    return (
      <View style={{ gap: 6 }}>
        <Press accessibilityRole="button" accessibilityLabel={`${card.title}, ${card.cta}`} onPress={() => void run()} style={[st.openRow, { backgroundColor: c.chip }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { flexShrink: 1, color: c.link, fontWeight: '600' }]}>{card.title}</Text>
          <Icon name="chevron-right" size={16} color={c.link} />
        </Press>
        {err ? <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.danger }]}>{err}</Text> : null}
      </View>
    );
  return (
    <View style={[st.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <Text style={[TYPE.sub, { color: quiet ? c.muted : c.link, fontWeight: '700' }]}>{header}</Text>
      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{card.title}</Text>
      {showLines && card.changes?.length ? (
        <View style={{ gap: 6 }}>
          {card.changes.map((x) => (
            <View key={x.label} accessible accessibilityLabel={u.changeA11y(x)} style={[st.change, { backgroundColor: c.chip }]}>
              <Text style={[TYPE.sub, { color: c.muted }]}>{x.label}</Text>
              <Text style={[TYPE.body, { color: c.muted }]}>
                {x.from} <Text style={{ color: c.muted }}>→</Text> <Text style={{ color: c.ink, fontWeight: '700' }}>{x.to}</Text>
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {showLines
        ? card.lines.map((l, i) => (
            <Text key={i} style={[TYPE.sub, { color: c.muted }]}>
              {card.liveSessionId ? l.replaceAll(' / ', '\n').replace(' · ' + t.liveCompleted + ' ', '\n' + t.liveCompleted + ' ') : l}
            </Text>
          ))
        : null}
      {phase === 'applied' && (!card.liveSessionId || receipt?.line) ? <Text style={[TYPE.sub, { color: receipt?.line ? c.ink : c.link }]}>{doneText}</Text> : null}
      {phase === 'applied' && receipt?.undo && !receipt.undone ? <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>{u.cardUndoHint}</Text> : null}
      {phase === 'opened' ? <Text style={[TYPE.sub, { color: c.muted }]}>{u.cardOpened()}</Text> : null}
      {phase === 'drafted' ? <Text style={[TYPE.sub, { color: c.muted }]}>{u.cardDrafted()}</Text> : null}
      {phase === 'cancelled' ? <Text style={[TYPE.sub, { color: c.muted }]}>{t.tagCancelled}</Text> : null}
      {phase === 'ended' ? <Text style={[TYPE.sub, { color: c.ink }]}>{u.cardReplaced}</Text> : null}
      {phase === 'withdrawing' ? (
        <>
          <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.muted }]}>{u.cardWithdrawing}</Text>
          <ActionButton label={u.cardCheck} compact tone="secondary" onPress={() => void reconcileWithdrawn()} />
        </>
      ) : null}
      {phase === 'unknown' ? (
        <>
          <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.ink }]}>{u.cardUnknown}</Text>
          <ActionButton label={u.cardCheck} compact tone="secondary" busy={busy} disabled={busy} onPress={() => void check()} />
        </>
      ) : null}
      {err ? (
        <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: phase === 'unavailable' ? c.ink : c.danger }]}>
          {err}
        </Text>
      ) : null}
      {cardActionable(phase) ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {card.open ? null : <ActionButton label={card.id.startsWith('wo-') ? keepLabel : t.cancel} compact tone="secondary" disabled={busy} onPress={cancel} style={{ flex: 1 }} />}
          <ActionButton label={card.liveSessionId ? t.applyLive : card.cta} a11yLabel={card.liveSessionId ? t.applyRemaining : card.changes?.length ? u.applyA11y(card.cta, card.changes.map((x) => u.changeA11y(x)).join(' ')) : undefined} compact busy={busy} disabled={busy} onPress={() => void run()} style={{ flex: 1 }} />
        </View>
      ) : null}
    </View>
  );
}
type CardData = Msg['cards'][number];
/**
 * 여는 카드 하나 — 화면 이름 · 칸은 이 앱의 표(lib/coach/views.ts)로만 주소를 만든다. 모르는 화면 · 잠긴 화면이면 열지 않고 false.
 * 보통 화면은 코치 창 위에 얹는다(뒤로 가면 대화 · 그 밑의 원래 화면이 그대로). 하단 탭 안의 화면만 창을 닫고 셸에서 연다.
 */
function openCoachCard(card: CardData, o: { reply: string; coach: string | null; close?: (then?: () => void) => void }): boolean {
  const open = card.open;
  if (!open) return false;
  if (open.kind === 'screen') {
    openScreen(open.screen, o.close);
    return true;
  }
  if (open.kind === 'log') {
    pushOpen({ pathname: '/pitch/edit' as Href as never, params: { date: open.date, type: open.type, ...(open.count ? { count: String(open.count) } : {}) } });
    return true;
  }
  if (open.kind === 'back') {
    if (o.close) o.close();
    else router.back();
    return true;
  }
  const href = viewHref(open.view, open.params);
  if (!href) return false;
  if (!canOpen(href)) {
    noticeLocked();
    return false;
  }
  const def = VIEWS[open.view];
  if (def.route === 'index') {
    const go = () => leaveTo(href);
    if (o.close) o.close(go);
    else go();
    return true;
  }
  const seq = startTrip({ href, route: def.route, record: open.view === 'pitch' ? (open.params?.id ?? null) : null, reply: o.reply, coach: o.coach });
  /* 번호를 주소에 싣는다 — 같은 화면을 다시 열었을 때 앞 요청의 늦은 알림이 이 요청을 끝내지 않게 */
  pushOpen(tripHref(href, seq) as Href);
  return true;
}

/** 근거 — 이 답의 숫자가 나온 기록. 누를 때 서버가 지금도 내 기록인지 다시 본 뒤에만 연다 */
function EvidenceRow({ messageId, items, c }: { messageId: string; items: readonly { id: string; label: string }[]; c: Palette }) {
  const locale = useAppCoachLocale();
  const u = uxCopy(locale);
  const t = coachCopy(locale);
  const [busy, setBusy] = useState<string | null>(null);
  const tap = async (id: string) => {
    if (busy) return;
    setBusy(id);
    const gate = ownerGate(shellOwner);
    const r = await coachRpc<Awaited<ReturnType<typeof openCoachEvidence>>>('coach-chat.openCoachEvidence', messageId, id).catch(() => null);
    setBusy(null);
    if (!gate.still()) return;
    if (!r) return toast(t.weakTap, 'error');
    if ('error' in r) return toast(r.error, 'error');
    const href = viewHref('pitch', { date: r.date, id: r.id });
    if (href) pushOpen(href as Href);
  };
  return (
    <View style={st.evidence}>
      <Text style={[TYPE.sub, { color: c.muted, width: '100%' }]}>{u.evidenceLabel}</Text>
      {items.map((e) => (
        <Press key={e.id} accessibilityRole="button" accessibilityLabel={u.evidenceOpen(e.label)} disabled={busy != null} onPress={() => void tap(e.id)} style={[st.evidenceChip, { backgroundColor: c.chip, opacity: busy === e.id ? 0.5 : 1 }]}>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>{e.label}</Text>
        </Press>
      ))}
    </View>
  );
}

/** AI 를 못 쓸 때 앱이 바로 찾은 기록 한 줄 — 저장되지 않는 제한된 답이라고 적는다 */
function LocalHit({ c, hit }: { c: Palette; hit: { text: string; open: { date: string; id: string; label: string } | null } }) {
  const u = uxCopy(useAppCoachLocale());
  const href = hit.open ? viewHref('pitch', { date: hit.open.date, id: hit.open.id }) : null;
  return (
    <View accessibilityLiveRegion="polite" style={[st.localHit, { backgroundColor: c.chip }]}>
      <Text style={[TYPE.sub, { color: c.muted }]}>{u.localAnswer}</Text>
      <Text style={[TYPE.body, { color: c.ink }]}>{hit.text}</Text>
      {href && hit.open ? <ActionButton compact tone="secondary" label={u.evidenceOpen(hit.open.label)} onPress={() => pushOpen(href as Href)} /> : null}
    </View>
  );
}

const ask = (title: string, cta: string, cancel: string, detail: string) =>
  new Promise<boolean>((done) =>
    showAppAlert(title, detail || undefined, [
      { text: cancel, style: 'cancel', onPress: () => done(false) },
      { text: cta, style: 'destructive', onPress: () => done(true) },
    ], { cancelable: true, onDismiss: () => done(false) })
  );

/** 화면 열기 — 대화 창을 닫고 연다(체크인은 웹 흐름) */
const SCREEN_HREF: Record<Exclude<OpenScreen, 'checkin'>, string> = {
  training: '/training-today',
  armcare: '/training-armcare',
  mechanics: '/training-mechanics',
  lab: '/lab',
  calendar: '/calendar',
  programs: '/training/programs',
  settings: '/training/settings',
};
function openScreen(screen: OpenScreen, close?: (then?: () => void) => void) {
  if (screen === 'checkin') return openCheckin();
  /* 창이 S 로 돌아간 뒤 그 화면을 연다 */
  const go = () => {
    router.back();
    pushOpen(SCREEN_HREF[screen] as Href);
  };
  if (close) close(go);
  else go();
}

/**
 * 대신 해 주기(자비스 5단계, lib/coach/act.ts) — 투구 기록 초안은 기록 창을 채워 열 뿐, 저장은 그 창에서 선수가 한다(강도는 거기서 고른다).
 * 남기고 돌아오면 대화를 다시 읽어 '기록했어요'(서버가 그날 그 종류 기록을 보고 정한다).
 */
function ActCard({ act, c }: { act: CoachAct; c: Palette }) {
  const surface = useCoachSurface();
  const t = coachCopy(useAppCoachLocale());
  if (act.kind === 'open')
    return <ActionButton label={t.actOpen(t.openLabel[act.screen])} compact tone="secondary" onPress={() => openScreen(act.screen, surface?.close)} style={{ width: '100%' }} />;
  /* 투구 종류는 서버 값(한국어 낱말)을 그대로 보내고 보이는 글만 그 언어로 */
  const type = actTypeText(t, act.type);
  return (
    <View style={[st.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <Text style={[TYPE.sub, { color: c.link, fontWeight: '700' }]}>{t.actDraftHead}</Text>
      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{`${dateLabel(t, act.date)} ${type}${act.count ? t.actCount(act.count) : ''}`}</Text>
      {act.done ? (
        <Text style={[TYPE.sub, { color: c.link }]}>{t.actHasRecord(type)}</Text>
      ) : (
        <>
          <Text style={[TYPE.sub, { color: c.muted }]}>{act.count ? t.actNeedEffort : t.actNeedCount}</Text>
          <ActionButton
            label={t.actReview}
            compact
            onPress={() => pushOpen({ pathname: '/pitch/edit' as Href as never, params: { date: act.date, type: act.type, ...(act.count ? { count: String(act.count) } : {}) } })}
          />
        </>
      )}
    </View>
  );
}

/** 목표 제안 카드(자비스 2단계) — [정하기] · [지우기]를 눌러야 정해진다. 제안은 서버가 그 마디에서 다시 읽는다 */
function GoalOfferCard({ messageId, offer, c }: { messageId: string; offer: GoalOffer; c: Palette }) {
  const [state, setState] = useState<'idle' | 'busy' | 'applied'>(offer.applied ? 'applied' : 'idle');
  const [err, setErr] = useState<string | null>(null);
  const t = coachCopy(useAppCoachLocale());
  const set = offer.kind === 'set';
  /* 무엇 · 언제 확인은 코치가 정한 글 그대로, 둘레 글만 앱 언어 */
  const label = set ? goalOfferLabel(t, offer.what, dateLabel(t, offer.checkOn), offer.trigger || null) : t.goalClearLabel;
  const apply = async () => {
    setState('busy');
    setErr(null);
    const r = await coachRpc<Awaited<ReturnType<typeof applyCoachGoal>>>('coach-chat.applyCoachGoal', messageId).catch(() => null);
    if (!r || 'error' in r) {
      setState('idle');
      return setErr(r && 'error' in r ? r.error || t.tryAgain : t.weakTap);
    }
    setState('applied');
    toast(set ? t.goalSetDone : t.goalClearDone);
  };
  return (
    <View style={[st.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <Text style={[TYPE.sub, { color: c.link, fontWeight: '700' }]}>{set ? t.goalHeadSet : t.goalHeadClear}</Text>
      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{label}</Text>
      {set ? <Text style={[TYPE.sub, { color: c.muted }]}>{t.goalNote}</Text> : null}
      {err ? <Text style={[TYPE.sub, { color: c.danger }]}>{err}</Text> : null}
      {state === 'applied' ? (
        <Text style={[TYPE.sub, { color: c.link }]}>{set ? t.goalSetTag : t.goalClearTag}</Text>
      ) : (
        <ActionButton label={set ? t.goalSetButton : t.goalClearButton} compact busy={state === 'busy'} onPress={() => void apply()} />
      )}
    </View>
  );
}

/** 바꿀 거리 카드 — [미리보기] → 바뀐 칸 → [적용] [취소]. 미리보기 · 적용은 조정 단추와 같은 서버 길 */
function AdjustCard({ a, c }: { a: CoachAdjust; c: Palette }) {
  const t = coachCopy(useAppCoachLocale());
  const [p, setP] = useState<Preview | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'applied' | 'cancelled'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const preview = async () => {
    setState('busy');
    setErr(null);
    const r = await coachRpc<Awaited<ReturnType<typeof previewCoachAdjust>>>('coach.previewCoachAdjust', a).catch(() => null);
    setState('idle');
    if (!r) return setErr(t.weakTap);
    if ('error' in r) return setErr(r.error || t.tryAgain);
    setP(r);
  };
  const apply = async () => {
    if (!p) return;
    setState('busy');
    const r = await coachRpc<Awaited<ReturnType<typeof applyCoachAdjust>>>('coach.applyCoachAdjust', a, p.token).catch(() => null);
    if (!r || 'error' in r) {
      setState('idle');
      setP(null);
      return setErr(r && 'error' in r ? r.error || t.tryAgain : t.weakTap);
    }
    setState('applied');
    toast(t.adjustChanged);
  };
  return (
    <View style={[st.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <Text style={[TYPE.sub, { color: c.link, fontWeight: '700' }]}>{t.adjustHead}</Text>
      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{adjustLabel(t, a)}</Text>
      {state === 'applied' ? <Text style={[TYPE.sub, { color: c.link }]}>{t.tagApplied}</Text> : null}
      {state === 'cancelled' ? <Text style={[TYPE.sub, { color: c.muted }]}>{t.tagCancelled}</Text> : null}
      {p && state !== 'applied' && state !== 'cancelled'
        ? p.changed.map((x) => (
            <View key={x.date} style={{ gap: 1 }}>
              <Text style={[TYPE.sub, { color: c.muted, fontWeight: '700' }]}>{t.weekdaysMonFirst[dayIndexOf(x.date)]}</Text>
              <Text style={[TYPE.sub, { color: c.muted, textDecorationLine: 'line-through' }]}>{x.before}</Text>
              <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>{x.after}</Text>
            </View>
          ))
        : null}
      {err ? <Text style={[TYPE.sub, { color: c.danger }]}>{err}</Text> : null}
      {state === 'idle' || state === 'busy' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {p ? (
            <>
              <ActionButton label={t.cancel} compact tone="secondary" onPress={() => setState('cancelled')} style={{ flex: 1 }} />
              <ActionButton label={t.adjustApply} compact busy={state === 'busy'} onPress={() => void apply()} style={{ flex: 1 }} />
            </>
          ) : (
            <ActionButton label={t.adjustPreview} compact tone="secondary" busy={state === 'busy'} onPress={() => void preview()} style={{ flex: 1 }} />
          )}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { ...SURFACE.inset, width: '100%', borderWidth: StyleSheet.hairlineWidth },
  /* 읽기 열 — 알약과 같은 바깥 여백(DM.gutter) · 같은 최대 폭 */
  read: { width: '100%', maxWidth: READ_MAX + DM.gutter * 2, paddingHorizontal: DM.gutter },
  head: { position: 'absolute', top: 0, left: 0, right: 0 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: DM.gutter },
  incoming: { paddingLeft: DM.avatarInset, flexDirection: 'row', alignItems: 'flex-end', gap: DM.avatarGap },
  avatarSlot: { width: DM.inlineAvatar },
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  openRow: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, borderCurve: 'continuous', paddingLeft: 14, paddingRight: 10, paddingVertical: 8 },
  evidence: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  evidenceChip: { minHeight: 44, justifyContent: 'center', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  localHit: { borderRadius: 16, borderCurve: 'continuous', padding: 12, gap: 6 },
  extras: { marginLeft: DM.avatarInset + DM.inlineAvatar + DM.avatarGap, marginRight: '8%', gap: 12 },
  photoEmpty: { padding: 12, borderRadius: 22 },
  photoThinking: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden', borderRadius: 12 },
  thinking: { marginTop: DM.groupGap, marginLeft: DM.avatarInset + DM.inlineAvatar + DM.avatarGap },
  latestWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  hilite: { borderRadius: 16, padding: 4, margin: -4 },
  jumpNote: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12 },
  latestHit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  latest: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
});
