import { useIsFocused, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle } from 'react-native-reanimated';
import { MECHANICS_ELEMENTS } from '@/lib/mechanics/elements';
import { LESSON_ISSUES, lessonIssue, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import { EMPTY_CONDITIONS, type ConditionKey, type LessonConditions, type LessonHold, type LessonLevel, type LessonTarget } from '@/lib/mechanics/lesson-match';
import { conditionLabel, conditionLabels } from '@/lib/mechanics/lesson-turn';
import { LESSON_DOCK } from '~/coach/dock-lesson';
import { READABLE } from '~/lib/layout';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { EmptyAction, type Drill } from '~/library/parts';
import { Segmented } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { sinkerLessonLift } from '~/shell/tab-bar-compact';
import { useOnTabActive, useRetapTop, useTabActive } from '~/shell/tab-pager';
import { useTabReduceMotion } from '~/shell/tab-motion-preference';
import { useScreenData } from '~/training/screen';
import { DrillPanel } from '../drills/drill-panel';
import { DrillRow } from '../drills/drill-row';
import { pickLine } from '../drills/rows';
import { PaneTitle, paneSide, useCloseOnLeave } from '../pane';
import { usePitchInner } from '../pitch-back';
import { recommendedNext, lectureLabel, type LectureKey } from './course';
import { CourseLine, CourseList, LectureTeaser, ProgressFace } from './course-list';
import { courseStore, setReturnIntent, useCourse, useReturnIntent } from './course-store';
import { EdgeFade } from './edge';
import { LessonField, type LessonAiView } from './field';
import { requestLessonFocus } from './focus';
import {
  PICKS_LOADING_TEXT,
  PICKS_UNREAD_TEXT,
  bareScreen,
  drillNote,
  gatedScreen,
  lineShown,
  openableDrills,
  painHeld,
  practiceOf,
  presetNeed,
  resultFace,
  returnFits,
  returnIntentOf,
  returnOf,
  roomFace,
  roomWait,
  waitingFace,
  type CourseGateInput,
  type GatedScreenView,
  type Practice,
} from './gate';
import { LecturePlayer } from './player';
import { lectureStatus, type CourseView } from './progress';
import { dropsPending } from './room';
import { lessonEdge, lessonFieldHeight, lessonSpace } from './space';
import { lessonTalk, type LessonState, type LessonTalkLine } from './state';
import { lessonRoom, useLesson, watchLessonBlock } from './store';

/**
 * 투구 › 레슨(PITCH-FOUR-02-R1 4 · 6절) — 고민(대표 다섯 + 더보기)이나 동작(여섯 단계)을 한 번 누르면 이 화면에서 집중할 동작 · 이유 한 줄 · 추천 드릴이
 * 나온다. 아래 질문 칸으로 말해도 같은 고민 · 조건이 바뀔 뿐이고, 추천은 늘 같은 규칙(lib/mechanics/lesson-match.ts)이 지금 볼 수 있는 드릴에서 고른다.
 * 몸 상태 · 수준 · 드릴 목록은 서버(pitch-lesson.loadPitchLesson)에서 받는다. 어제 받아 둔 몸 상태로는 추천하지 않는다.
 *
 * 강의 과정(PITCH-LESSON-01 R1) — 질문 칸이 먼저다(처음에는 짧은 안내 한 줄, 누르면 같은 칸에 커서). 질문 하나는 먼저 볼 강의 하나에 이어지고,
 * 그 강의를 마치기 전에는 질문과 강의 안내만 보인다(gate.ts). 마치면 같은 질문 · 조건 그대로 지금 자격으로 다시 고른다 — 다시 보내지 않는다.
 * 21강은 짧은 강의 줄에서 눌러야 펴지고, 어느 강의든 바로 볼 수 있다. 뒤로는 드릴 상세 → 강의 → 강의 목록 → 고른 질문 → 투구 홈 차례로 닫는다.
 *
 * R2 검토 — 강의 판정은 방(오늘 몸 상태 · 드릴 목록)과 따로 선다: 방을 못 읽었거나 통증인 날에도 강의를 마치기 전의 이유 · 동작 자세히는 감춘다
 * (gate.ts resultFace). 멈춘 동안에는 지난 추천 · 드릴 설명을 펼쳐도 보이지 않는다(painHeld). 진도를 못 읽었으면 다시 불러오기를 준다(waitingFace).
 * 방을 못 읽은 동안에도 방과 상관없는 말(멈춤 · 레슨 밖 · 되묻기와 보기 · 강의 안내)은 그대로 보인다(gate.ts bareScreen) — 답이 사라진 채 두지 않는다.
 *
 * 본문 자리(R2, space.ts) — 굴리는 본문은 질문 칸 위에서 끝난다. 질문 칸 · 하단바가 쓰는 자리는 배치에서 비워 두어, 어느 만큼 굴렸든 줄이 질문 칸 뒤나
 * 질문 칸과 하단바 사이로 보이지 않는다. 자판이 질문 칸을 밀어 올리면 본문 끝도 같은 값(sinkerLessonLift)으로 함께 오른다. 질문 칸이 없으면 비우지 않는다.
 */
type Data = { today: string; drills: Drill[]; hold: LessonHold | null; cap: LessonLevel | null; ai: LessonAiView };
const CHIPS: { key: ConditionKey; label: string }[] = [
  { key: 'tools', label: '장비 없이' },
  { key: 'noBall', label: '공 없이' },
  { key: 'noThrow', label: '던지기 없이' },
  { key: 'tight', label: '좁은 곳' },
];
const playable = (d: Drill) => Boolean(d.videoPath || d.referenceVideoId);
const elementOf = (key: string | null) => MECHANICS_ELEMENTS.find((e) => e.key === key) ?? null;
const clear = () => lessonRoom.dispatch({ type: 'clear' });

export function LessonPane({ today, bottom, visit, onDrills, onTab }: { today: string; bottom: number; visit: number; onDrills: () => void; onTab: (href: string) => void }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const active = useTabActive();
  const s = useLesson();
  const state = useScreenData<Data>('pitch-lesson.loadPitchLesson', '', 'pitch-lesson');
  const { data, load } = state;
  /* 강의 진도 — 이 폰에만, 확인된 계정마다. 처음 · 계정이 바뀐 뒤에 읽고, 실패는 칸을 다시 열거나 '다시 불러오기'로 */
  const courseView = useCourse();
  useOnTabActive(() => {
    void load();
    void courseStore.ensure();
  });
  useEffect(() => watchLessonBlock(() => void load()), [load]);
  useEffect(() => {
    if (active && courseView.status === 'idle') void courseStore.ensure();
  }, [active, courseView.status]);
  const course = useMemo<CourseGateInput>(() => {
    const ready = courseView.status === 'ready';
    return { ready, failed: courseView.status === 'failed', done: (k: LectureKey) => ready && courseView.items[k]?.complete === true };
  }, [courseView]);
  const intent = useReturnIntent();

  const [open, setOpen] = useState<string | null>(null);
  /* 마지막에 연 줄 — 상세를 닫으면 화면 읽기의 자리를 거기로 */
  const [opened, setOpened] = useState<string | null>(null);
  const show = (id: string) => {
    setOpen(id);
    setOpened(id);
  };
  const close = useCallback(() => setOpen(null), []);
  /* 강의 목록 · 강의 — 둘 다 레슨 칸 위에 덮는다. 닫아도 쓰던 글 · 고른 질문은 그대로 */
  const [courseOpen, setCourseOpen] = useState(false);
  const [lecture, setLecture] = useState<LectureKey | null>(null);
  const closeCourse = useCallback(() => setCourseOpen(false), []);
  const closeLecture = useCallback(() => setLecture(null), []);
  const closeAll = useCallback(() => {
    setOpen(null);
    setCourseOpen(false);
    setLecture(null);
  }, []);
  useCloseOnLeave(visit, closeAll);
  /* 강의에서 돌아오면 오늘 몸 상태 · 이용 상태를 새로 읽는다 — 돌아온 질문은 지금 자격으로 다시 고른다 */
  const watching = useRef<LectureKey | null>(null);
  useEffect(() => {
    if (watching.current && !lecture) void load();
    watching.current = lecture;
  }, [lecture, load]);

  const library = useMemo(() => (data?.drills ?? []).map((d) => ({ id: d.id, playable: playable(d), stage: d.stage })), [data]);
  /* 몸 상태는 오늘 것만 믿는다 */
  const live = data && (state.fresh || data.today === today) ? data : null;
  const room = useMemo(() => (live ? { library, hold: live.hold, cap: live.cap } : null), [live, library]);
  const view = useMemo(() => (room ? gatedScreen(s, room, course) : null), [s, room, course]);
  const roomFailed = Boolean(state.failed);
  const practice = useMemo<Practice | null>(() => (lecture ? practiceOf(lecture, s, room, course, roomFailed) : null), [lecture, room, s, course, roomFailed]);
  /* 방을 못 읽었을 때 보일 것 — 방 없이도 참인 말만(멈춤 · 레슨 밖 · 되묻기 · 강의 판정) */
  const bare = useMemo(() => (view ? null : bareScreen(s, course)), [view, s, course]);

  /*
   * 이용 조건이 바뀌면(동의를 거둠 · 나이 · 이용권 · 잠김) 기다리던 질문을 거둔다 — 늦게 온 답을 쓰지 않는다. 한도로 읽힌 막힘은 거두지 않는다:
   * 기다리는 그 질문이 마지막 자리 · 이달 예약을 쥐고 있어도 그렇게 읽히고, 그 답은 값을 치른 것이다(room.ts dropsPending).
   */
  const drops = data ? dropsPending(data.ai) : false;
  const asking = s.pending !== null;
  useEffect(() => {
    if (drops && asking) lessonRoom.dispatch({ type: 'cancel' });
  }, [drops, asking]);
  /* 기다리던 질문이 쥔 자리 · 예약 때문에 '모두 썼어요'로 읽혔을 수 있다 — 그 질문이 끝나면 이용 상태를 한 번 더 읽는다 */
  const usedUp = Boolean(data && !data.ai.ready && !drops);
  const waited = useRef(asking);
  useEffect(() => {
    if (waited.current && !asking && usedUp) void load();
    waited.current = asking;
  }, [asking, usedUp, load]);

  const inside = s.target !== null || s.lines.length > 0 || s.stopped;
  usePitchInner(active && inside, clear);
  const scroll = useRef<ScrollViewInstance>(null);
  const top = (animated: boolean) => scroll.current?.scrollTo({ y: 0, animated });

  /* 드릴 상세는 지금 볼 수 있는 드릴만 — 잠기거나 자격이 바뀐 드릴은 닫고, 다시 열리지 않는다 */
  const allowed = useMemo(() => openableDrills(view, practice), [view, practice]);
  if (open && view && !allowed.has(open)) setOpen(null);
  const drill = open && allowed.has(open) ? (data?.drills.find((d) => d.id === open) ?? null) : null;
  useRetapTop(() => (drill ? close() : lecture ? closeLecture() : courseOpen ? closeCourse() : top(true)));
  /* 새 답은 맨 위에서 보이고 화면 읽기에도 한 번 알린다 — 이 화면이 보일 때만. 가려진 동안 온 답은 굴리거나 말하지 않고, 돌아오면 그대로 놓여 있다 */
  const focused = useIsFocused();
  const visible = active && focused && !drill && !courseOpen && !lecture;
  /* 멈춤 · 레슨 밖 · 되묻기 · 강의 안내의 한 줄은 방을 못 읽었어도 남는다(보이는 글 · 화면 읽기). 드릴 목록을 기다리는 답이면 그 까닭을 말한다 */
  const said = view ? view.said : bare ? (bare.said ?? roomWait(bare, s, roomFailed)) : null;
  const options = view ? view.options : (bare?.options ?? []);
  const count = view?.picks.length ?? 0;
  const turns = s.lines.length;
  const seen = useRef(turns);
  useEffect(() => {
    if (turns === seen.current) return;
    const answered = turns > seen.current && !asking;
    seen.current = turns;
    if (!visible) return;
    scroll.current?.scrollTo({ y: 0, animated: true });
    /* 말할 것이 없으면 빈 글을 읽히지 않는다 */
    const heard = [said, count ? `추천 드릴 ${count}개` : null].filter(Boolean).join(' ');
    if (answered && heard) AccessibilityInfo.announceForAccessibility(heard);
  }, [turns, asking, said, count, visible]);
  const pick = (target: LessonTarget) => {
    lessonRoom.dispatch({ type: 'pick', target });
    top(false);
  };
  /* 강의 보기 — 지금 질문을 여는 강의면 돌아갈 질문으로 기억한다(이 세션의 메모리에만) */
  const play = (key: LectureKey) => {
    const back = returnIntentOf(s, key, course);
    if (back) setReturnIntent(back);
    setLecture(key);
  };
  const openCourse = () => {
    setCourseOpen(true);
    void courseStore.ensure();
  };
  /* 드릴 목록 · 몸 상태와 강의 진도를 함께 다시 읽는다 — 어느 쪽을 못 읽었든 같은 단추로 */
  const reload = () => {
    void courseStore.ensure();
    void load();
  };
  /* 같은 질문 · 조건 · 고르는 방법 그대로 — 다시 보내지 않는다. 쓰던 글도 그대로 */
  const backToQuestion = () => {
    /* 강의가 이 질문을 연 것이면 답의 맨 위부터 보인다. 이미 열린 질문에서 강의를 다시 본 것이면 굴린 자리를 지킨다 */
    const opens = intent?.opens !== false;
    setLecture(null);
    setCourseOpen(false);
    setReturnIntent(null);
    if (opens) top(false);
    AccessibilityInfo.announceForAccessibility(['질문으로 돌아왔어요.', said, count ? `추천 드릴 ${count}개` : null].filter(Boolean).join(' '));
  };
  /* 다음 추천은 진도를 읽었을 때만 — 못 읽었는데 이미 본 강의를 권하지 않는다 */
  const nextLecture = lecture && course.ready ? recommendedNext((k) => k === lecture || course.done(k)) : null;
  /* 돌아갈 질문의 이름 — 고민 글 · 동작 이름. 드릴만 물었으면 없다 */
  const asked = s.target?.kind === 'issue' ? (lessonIssue(s.target.id)?.text ?? null) : s.target?.kind === 'element' ? (elementOf(s.target.key)?.name ?? null) : null;
  /* 강의 판정은 방을 못 읽었어도 선다 — 드릴만 물은 질문의 강의 안내 · 진도 확인도 방을 기다리지 않는다 */
  const gateNow = view ? view.gate : (bare?.gate ?? null);
  const teaser = gateNow?.kind === 'locked' ? gateNow : null;
  /* 고민 없이 드릴만 물은 답 — 그 드릴 한 칸(이름 · 설명 · 영상 보기)으로 보인다. 잠김 · 진도 확인 · 멈춤이면 view 가 드릴을 넘기지 않는다 */
  const named = !s.target && view?.drill ? view.drill : null;
  /* 되묻기 · 레슨 밖 · 멈춤 · 사라진 드릴의 한 줄 — 짚은 드릴의 설명은 그 드릴 칸 안에 있다 */
  const loose = view ? (named && drillNote(view) !== null ? null : view.note) : (bare?.note ?? null);
  /* 고른 질문의 결과 칸 안에서 말할 한 줄(강의 안내 · 진도 확인 · 드릴을 기다리는 자리 위) — 되물음의 보기가 있으면 그 물음은 보기 위에서 이미 말했다 */
  const aside = options.length ? null : view ? view.note : (bare?.note ?? null);

  const field = data && !(!data.ai.ready && data.ai.why === 'locked') ? data.ai : null;
  const [fieldH, setFieldH] = useState<number>(LESSON_DOCK.field);
  /* 본문은 질문 칸 위에서 끝난다 — 잰 질문 칸 높이 · 하단바가 덮는 높이로 비울 자리를 정하고, 자판이 민 높이는 질문 칸과 같은 장면에 따라간다 */
  const space = lessonSpace(bottom, field ? fieldH : null);
  const reserve = space.reserve;
  const edge = useAnimatedStyle(() => ({ marginBottom: lessonEdge(reserve, active ? sinkerLessonLift.value : 0) }), [reserve, active]);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Animated.View testID="lesson-viewport" style={[st.viewport, edge]}>
        <ScrollView
          ref={scroll}
          testID="lesson-scroll"
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            data ? (
              <RefreshControl
                refreshing={state.refreshing}
                onRefresh={() => {
                  void courseStore.ensure();
                  void state.refresh();
                }}
              />
            ) : undefined
          }
          contentContainerStyle={[{ paddingTop: 12, paddingHorizontal: paneSide(width), paddingBottom: space.pad, gap: 12 }, READABLE]}
        >
          {/* 제목 줄 오른쪽 — 처음에는 강의(이어 볼 강의 · N/21), 질문 안에서는 다시 선택. 강의는 곁에 두되 질문과 다투지 않는다 */}
          <PaneTitle title="레슨">
            {inside ? (
              <Press testID="lesson-clear" accessibilityRole="button" onPress={clear} style={st.textBtn}>
                <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 선택</Text>
              </Press>
            ) : (
              <CourseLine view={courseView} onOpen={openCourse} c={c} />
            )}
          </PaneTitle>
          {/* 질문이 먼저 — 이 화면의 첫 줄. 누르면 아래 같은 질문 칸에 커서를 둔다(보내지 않는다, 들어올 때 자판을 띄우지 않는다) */}
          {!inside && field?.ready ? <Invite c={c} /> : null}
          {inside ? <Talk s={s} shown={(l) => lineShown(l, course, painHeld(s, room))} c={c} /> : null}
          {s.problem ? <Problem problem={s.problem} say={visible} onTab={onTab} c={c} /> : null}
          {/* 되묻기 · 레슨 밖 · 멈춤의 한 줄 — 고른 고민이 있으면 결과 안에서 말한다 */}
          {loose && !asking && (options.length || (inside && !s.target)) ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
              {loose}
            </Text>
          ) : null}
          {options.length ? <Options ids={options} onPick={pick} c={c} /> : null}
          {/* 고민 없이 드릴만 물었을 때 — 강의를 봤으면 그 드릴, 아직이면 그 드릴을 다루는 강의 하나, 진도를 못 읽었으면 다시 불러오기 */}
          {named && view && !asking ? <AskedDrill drill={named} text={drillNote(view)} onOpen={show} c={c} /> : null}
          {/* 강의는 봤는데 드릴 목록(방)을 아직 못 읽었다 — 기다리는 줄, 못 읽었으면 다시 불러오기 */}
          {!s.target && bare?.needsRoom && !asking ? <ProgressFace face={roomFace(roomFailed)} onRetry={reload} c={c} /> : null}
          {!s.target && teaser ? (
            <LectureTeaser lecture={teaser.lecture} why={teaser.why} status={lectureStatus(courseView.items[teaser.lecture.key])} conditions={conditionLabels(s.conditions)} onPlay={() => play(teaser.lecture.key)} c={c} />
          ) : null}
          {!s.target && gateNow?.kind === 'waiting' ? <ProgressFace face={waitingFace(course)} onRetry={reload} c={c} /> : null}
          {s.target ? (
            <Result
              s={s}
              view={view}
              aside={aside}
              data={data}
              failed={state.failed}
              course={course}
              courseView={courseView}
              onReload={reload}
              focusId={open ? null : opened}
              onOpen={show}
              onDrills={onDrills}
              onPlay={play}
              c={c}
            />
          ) : (
            <Picker s={s} course={course} onPick={pick} c={c} />
          )}
          {inside ? (
            <View style={st.courseEnd}>
              <CourseLine view={courseView} onOpen={openCourse} c={c} />
            </View>
          ) : null}
        </ScrollView>
        {space.fade ? <EdgeFade id="lesson-edge" height={space.fade} color={c.page} /> : null}
      </Animated.View>
      {field ? (
        <LessonField on={active && !drill && !courseOpen && !lecture} bottom={bottom} ai={field} busy={asking} onHeight={(h) => setFieldH((was) => lessonFieldHeight(was, h))} onSend={lessonRoom.send} onTab={onTab} />
      ) : null}
      {/* 덮는 차례 = 뒤로 닫는 차례의 반대: 강의 목록 · 강의 · 드릴 상세 */}
      {courseOpen ? <CourseList view={courseView} bottom={bottom} onPlay={play} onRetry={() => void courseStore.ensure()} onRewrite={() => void courseStore.rewrite()} onClose={closeCourse} /> : null}
      {lecture && practice ? (
        <LecturePlayer
          key={lecture}
          lectureKey={lecture}
          bottom={bottom}
          practice={practice}
          drills={data?.drills ?? []}
          next={nextLecture}
          onNext={play}
          onReturn={returnFits(intent, s) && intent?.lecture === lecture ? backToQuestion : null}
          returnView={returnOf(view, asked)}
          onOpenDrill={show}
          onReload={reload}
          onClose={closeLecture}
        />
      ) : null}
      {drill ? <DrillPanel drill={drill} bottom={bottom} onClose={close} /> : null}
    </View>
  );
}

/**
 * 처음 화면의 첫 줄 — 직접 묻는 것이 이 화면의 주인공이다. 카드 없이 제목 크기의 물음 한 줄과 예시 하나. 누르면 아래 질문 칸(하나뿐)에 커서를 둔다.
 * 예시는 보여 주기만 하고 보내지 않는다.
 */
const EXAMPLE = '다리를 들 때 중심이 뒤로 빠져요';
function Invite({ c }: { c: Palette }) {
  return (
    <Press
      testID="lesson-invite"
      accessibilityRole="button"
      accessibilityLabel={`투구할 때 어떤 점이 궁금하세요? 예를 들면 ${EXAMPLE}`}
      accessibilityHint="아래 질문 칸에 써요"
      onPress={requestLessonFocus}
      style={st.invite}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.section, { color: c.ink }]}>
          투구할 때 어떤 점이 궁금하세요?
        </Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>{`예: “${EXAMPLE}”`}</Text>
      </View>
      <View style={[st.inviteGo, { backgroundColor: c.skyTint }]}>
        <Icon name="arrow-down" size={18} color={c.link} />
      </View>
    </Press>
  );
}

/* ----------------------------- 고르기 ----------------------------- */

/** 먼저 볼 강의 한 줄 — 봤으면 없다 */
function needLine(target: LessonTarget, course: CourseGateInput): string | null {
  const need = presetNeed(target, course);
  return need && !need.done ? `먼저 볼 강의 · ${lectureLabel(need.lecture)}` : null;
}

function Picker({ s, course, onPick, c }: { s: LessonState; course: CourseGateInput; onPick: (t: LessonTarget) => void; c: Palette }) {
  const issues = LESSON_ISSUES.filter((x) => x.common || s.more);
  return (
    <>
      <Segmented
        label="레슨 고르는 방법"
        options={[
          { value: 'issue', label: '고민별' },
          { value: 'element', label: '동작별' },
        ]}
        value={s.mode}
        onChange={(mode) => lessonRoom.dispatch({ type: 'mode', mode })}
        size="md"
      />
      <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
        {s.mode === 'issue'
          ? issues.map((x, i) => {
              const target: LessonTarget = { kind: 'issue', id: x.id };
              return <Row key={x.id} id={x.id} title={x.text} need={needLine(target, course)} first={i === 0} onPress={() => onPick(target)} c={c} />;
            })
          : MECHANICS_ELEMENTS.map((e, i) => {
              const target: LessonTarget = { kind: 'element', key: e.key as never };
              return <Row key={e.key} id={e.key} title={e.name} line={e.line} need={needLine(target, course)} first={i === 0} onPress={() => onPick(target)} c={c} />;
            })}
        {s.mode === 'issue' ? (
          <Press
            testID="lesson-more"
            accessibilityRole="button"
            accessibilityState={{ expanded: s.more }}
            onPress={() => lessonRoom.dispatch({ type: 'more', on: !s.more })}
            style={[st.more, { borderTopColor: c.line }]}
          >
            <Text style={[TYPE.buttonCompact, { color: c.link }]}>{s.more ? '고민 접기' : '고민 더보기'}</Text>
            <Icon name={s.more ? 'chevron-up' : 'chevron-down'} size={16} color={c.link} />
          </Press>
        ) : null}
      </View>
    </>
  );
}

function Row({ id, title, line, need, first, onPress, c }: { id: string; title: string; line?: string; need: string | null; first: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      testID={`lesson-${id}`}
      accessibilityRole="button"
      accessibilityLabel={[title, line, need].filter(Boolean).join(', ')}
      onPress={onPress}
      style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>
          {title}
        </Text>
        {line ? (
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
            {line}
          </Text>
        ) : null}
        {need ? (
          <View style={st.need}>
            <Icon name="clapperboard" size={13} color={c.muted} />
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { flex: 1, color: c.muted }]}>
              {need}
            </Text>
          </View>
        ) : null}
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

function Options({ ids, onPick, c }: { ids: readonly LessonIssueId[]; onPick: (t: LessonTarget) => void; c: Palette }) {
  return (
    <View style={st.wrap}>
      {ids.map((id) => (
        <EmptyAction key={id} label={lessonIssue(id)?.text ?? ''} onPress={() => onPick({ kind: 'issue', id })} c={c} />
      ))}
    </View>
  );
}

/* ----------------------------- 주고받은 말 ----------------------------- */

/** 마지막 질문만 보이고, 앞의 말은 같은 줄에 접어 둔다 — 아직 마치지 않은 강의 뒤의 코치 말은 펼쳐도 보이지 않는다 */
function Talk({ s, shown, c }: { s: LessonState; shown: (l: LessonTalkLine) => boolean; c: Palette }) {
  const [all, setAll] = useState(false);
  const { question, earlier } = lessonTalk(s);
  if (!question && !earlier && !s.pending) return null;
  const at = s.lines.findLastIndex((l) => l.role === 'user');
  return (
    <View style={{ gap: 8 }}>
      {all && earlier
        ? s.lines.slice(0, question ? at : at + 1).map((l, i) =>
            l.role === 'user' ? (
              <Bubble key={i} text={l.text} c={c} />
            ) : shown(l) ? (
              <Text key={i} lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
                {l.text}
              </Text>
            ) : null
          )
        : null}
      <View style={st.asked}>
        {earlier ? (
          <Press accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)} style={st.past}>
            <Text style={[TYPE.sub, { color: c.muted }]}>{all ? '지난 질문 접기' : `지난 질문 ${earlier}개`}</Text>
            <Icon name={all ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
          </Press>
        ) : null}
        {question ? <Bubble text={question} c={c} /> : null}
      </View>
      {s.pending ? (
        <View accessible accessibilityLiveRegion="polite" style={st.wait}>
          <ActivityIndicator size="small" color={c.link} />
          <Text style={[TYPE.sub, { color: c.muted }]}>질문을 읽고 있어요</Text>
        </View>
      ) : null}
    </View>
  );
}
function Bubble({ text, c }: { text: string; c: Palette }) {
  return (
    <View accessible accessibilityLabel={`내 질문, ${text}`} style={[st.bubble, { backgroundColor: c.skyTint }]}>
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
        {text}
      </Text>
    </View>
  );
}

function Problem({ problem, say, onTab, c }: { problem: NonNullable<LessonState['problem']>; /** 이 화면이 보일 때만 말한다 */ say: boolean; onTab: (href: string) => void; c: Palette }) {
  const { text, retry, to } = problem;
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!say || told.current === text) return;
    told.current = text;
    AccessibilityInfo.announceForAccessibility(text);
  }, [say, text]);
  return (
    <View style={[st.problem, { backgroundColor: c.chip }]}>
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
        {text}
      </Text>
      {retry ? (
        <Text lineBreakStrategyIOS="hangul-word" numberOfLines={3} style={[TYPE.sub, { color: c.muted }]}>
          {retry}
        </Text>
      ) : null}
      {retry ? (
        <Press testID="lesson-retry" accessibilityRole="button" accessibilityLabel={`다시 보내기, ${retry}`} onPress={lessonRoom.retry} style={st.link}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 보내기</Text>
        </Press>
      ) : to ? (
        <Press accessibilityRole="button" onPress={() => (to === '/coach' ? onTab(to) : pushOpen(to as Href))} style={st.link}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>확인하기</Text>
        </Press>
      ) : null}
    </View>
  );
}

/* ----------------------------- 결과 ----------------------------- */

function Result({ s, view, aside, data, failed, course, courseView, focusId, onReload, onOpen, onDrills, onPlay, c }: {
  s: LessonState;
  view: GatedScreenView | null;
  /** 레슨 밖이라는 한 줄처럼 강의 안내 · 진도 확인 · 기다리는 자리 위에 둘 말 — 없으면 null */
  aside: string | null;
  data: Data | null;
  failed: string | null;
  course: CourseGateInput;
  courseView: CourseView;
  focusId: string | null;
  onReload: () => void;
  onOpen: (id: string) => void;
  onDrills: () => void;
  onPlay: (key: LectureKey) => void;
  c: Palette;
}) {
  const release = useRelease();
  const reduce = useTabReduceMotion();
  const issue = s.target?.kind === 'issue' ? lessonIssue(s.target.id) : null;
  const element = elementOf(issue?.element ?? (s.target?.kind === 'element' ? s.target.key : null));
  const guide = element ? `/training-mechanics?tab=elements&el=${element.key}` : null;
  /*
   * 강의 판정은 방(view) · 통증과 따로 선다(gate.ts resultFace). quiet: 이 질문의 강의를 마치기 전 — 질문과 강의 안내만 보인다. 동작 자세히 · 이유 · 추천 ·
   * 조건 · 둘러보기는 강의를 본 뒤에. 방을 못 읽었어도, 통증인 날에도 같다. 멈춘 날(held)에는 강의 안내 대신 멈춤을 보인다.
   */
  const { held, quiet, gate, note } = resultFace(s, view, course);
  return (
    <Animated.View key={issue?.id ?? element?.key} entering={reduce ? undefined : FadeInDown.duration(220)} style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.section, { color: c.ink }]}>
          {issue?.text ?? element?.name}
        </Text>
        {/* 동작 설명 · 흔한 문제 · 큐는 이미 있는 요소 상세에서 — 동작 이름이 그 문이다(누르는 자리는 위아래로 44pt) */}
        {!quiet && element && guide && canOpen('/training-mechanics', release) ? (
          <Press accessibilityRole="button" accessibilityLabel={`${element.name}, 동작 자세히`} hitSlop={{ top: 11, bottom: 11, left: 8, right: 16 }} onPress={() => pushOpen(guide as Href)} style={st.element}>
            <Text style={[TYPE.card, { color: c.link }]}>{issue ? element.name : '동작 자세히'}</Text>
            <Icon name="chevron-right" size={15} color={c.link} />
          </Press>
        ) : issue && element ? (
          <Text style={[TYPE.card, { color: quiet ? c.muted : c.link }]}>{element.name}</Text>
        ) : null}
        {quiet ? null : (
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
            {issue?.reason ?? element?.line}
          </Text>
        )}
      </View>
      {gate?.kind === 'locked' ? (
        <View style={{ gap: 12 }}>
          {/* 레슨 밖이라는 한 줄 — 되물음의 보기 단추가 있으면 그 물음은 위(보기 단추 위)에서 이미 말했다 */}
          {aside ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
              {aside}
            </Text>
          ) : null}
          <LectureTeaser
            lecture={gate.lecture}
            why={gate.why}
            status={lectureStatus(courseView.items[gate.lecture.key])}
            conditions={conditionLabels(s.conditions)}
            onPlay={() => onPlay(gate.lecture.key)}
            c={c}
          />
        </View>
      ) : gate?.kind === 'waiting' ? (
        <View style={{ gap: 12 }}>
          {/* 진도를 기다리는 동안에도 레슨 밖이라는 답은 보인다 */}
          {aside ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
              {aside}
            </Text>
          ) : null}
          <ProgressFace face={waitingFace(course)} onRetry={onReload} c={c} />
        </View>
      ) : held ? (
        <View style={[st.problem, { backgroundColor: c.chip }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
            {note}
          </Text>
          {/* 체크인 단추는 오늘 읽은 몸 상태일 때만(어제 받아 둔 값으로 권하지 않는다) */}
          {view && data?.hold === 'painUnknown' && canOpen('/checkin', release) ? (
            <Press accessibilityRole="button" onPress={() => pushOpen('/checkin' as Href)} style={st.link}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>오늘 체크인하기</Text>
            </Press>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {view?.drill ? <AskedDrill drill={view.drill} text={drillNote(view)} onOpen={onOpen} c={c} /> : null}
          <Text accessibilityRole="header" style={[TYPE.section, { color: c.ink }]}>
            추천 드릴
          </Text>
          <Conditions now={s.conditions} c={c} />
          {/* 방을 못 읽은 동안의 레슨 밖이라는 한 줄 — 방을 읽으면 아래 까닭 한 줄 자리에 그대로 보인다 */}
          {!view && aside ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.muted }]}>
              {aside}
            </Text>
          ) : null}
          {!view ? (
            failed ? (
              <View style={{ gap: 4 }}>
                <Text style={[TYPE.body, { color: c.muted }]}>{PICKS_UNREAD_TEXT}</Text>
                <Press accessibilityRole="button" onPress={onReload} style={st.link}>
                  <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
                </Press>
              </View>
            ) : (
              <View accessible accessibilityLabel={PICKS_LOADING_TEXT} style={st.wait}>
                <ActivityIndicator color={c.link} />
              </View>
            )
          ) : (
            <>
              {/* 비었거나 줄인 까닭 · 레슨 밖이라는 한 줄 — 짚은 드릴의 설명은 그 드릴 칸이 보인다 */}
              {view.note && view.note !== drillNote(view) && !view.options.length ? (
                <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.muted }]}>
                  {view.note}
                </Text>
              ) : null}
              <View>
                {view.picks.map((p, i) => {
                  const d = data?.drills.find((x) => x.id === p.id);
                  return d ? <DrillRow key={p.id} drill={d} title={p.title} line={pickLine(p)} first={i === 0} dense focus={focusId === p.id} onOpen={onOpen} c={c} /> : null;
                })}
              </View>
              {view.picks.length === 0 ? (
                <View style={st.wrap}>
                  {view.result?.empty?.relax.map((key) => (
                    <EmptyAction key={key} label={`${conditionLabel(key, s.conditions)} 조건 끄기`} onPress={() => lessonRoom.dispatch({ type: 'relax', keys: [key] })} c={c} />
                  ))}
                  <EmptyAction label="드릴 영상 둘러보기" onPress={onDrills} c={c} />
                </View>
              ) : null}
            </>
          )}
        </View>
      )}
    </Animated.View>
  );
}

/** 대화가 짚은 드릴 한 칸 — 이름 · 설명 · 영상 보기. 고른 질문의 결과 안에서도, 고민 없이 드릴만 물은 답에서도 같은 모양이다 */
function AskedDrill({ drill, text, onOpen, c }: { drill: { id: string; title: string }; text: string | null; onOpen: (id: string) => void; c: Palette }) {
  return (
    <View testID="lesson-asked-drill" style={{ gap: 4, paddingBottom: 8 }}>
      <Text style={[TYPE.card, { color: c.ink }]}>{drill.title}</Text>
      {text ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
          {text}
        </Text>
      ) : null}
      <Press accessibilityRole="button" accessibilityLabel={`${drill.title} 영상 보기`} onPress={() => onOpen(drill.id)} style={st.link}>
        <Text style={[TYPE.buttonCompact, { color: c.link }]}>영상 보기</Text>
        <Icon name="chevron-right" size={14} color={c.link} />
      </Press>
    </View>
  );
}

/** 조건 — 누르면 바로 다시 고른다. 대화로 고른 '밴드만' · 난이도는 켜졌을 때만 칩이 생긴다 */
function Conditions({ now, c }: { now: LessonConditions; c: Palette }) {
  const tools = now.tools?.length ? conditionLabel('tools', now) : null;
  const chips = [...CHIPS.map((x) => (x.key === 'tools' && tools ? { ...x, label: tools } : x)), ...(now.level != null ? [{ key: 'level' as const, label: conditionLabel('level', now) }] : [])];
  return (
    <View style={st.chips}>
      {chips.map(({ key, label }) => {
        const on = now[key] !== EMPTY_CONDITIONS[key];
        return (
          <Press
            key={key}
            select
            selected={false}
            hitSlop={{ top: 4, bottom: 4 }}
            testID={`lesson-chip-${key}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            onPress={() => lessonRoom.dispatch({ type: 'toggle', key })}
            style={[st.chip, { backgroundColor: on ? c.skyTint : c.chip, borderColor: on ? c.link : 'transparent' }]}
          >
            {on ? <Icon name="check" size={14} color={c.link} /> : null}
            <Text style={[TYPE.buttonCompact, { color: on ? c.link : c.ink }]}>{label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  /* 굴리는 본문 — 질문 칸이 쓰는 자리만큼 아래를 비운다(marginBottom 은 그릴 때 정한다) */
  viewport: { flex: 1 },
  textBtn: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  invite: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 },
  inviteGo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  courseEnd: { flexDirection: 'row', paddingTop: 4 },
  need: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  list: { borderRadius: RADIUS.card, paddingHorizontal: 20 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  more: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /* 보이는 높이 36 + 위아래 누르는 자리 4 = 44. 네 개가 폰 한 줄에 들어간다 */
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 10, paddingVertical: 4 },
  chip: { minHeight: 36, borderRadius: RADIUS.pill, borderWidth: 1, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 3 },
  element: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2 },
  asked: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  past: { minHeight: 44, flexDirection: 'row', alignItems: 'center', flexGrow: 1, gap: 4 },
  bubble: { alignSelf: 'flex-end', maxWidth: '86%', borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 8 },
  wait: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  problem: { borderRadius: RADIUS.inset, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, gap: 4 },
  link: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3 },
});
