import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, SlideInRight, SlideOutRight } from 'react-native-reanimated';
import { READABLE } from '~/lib/layout';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import type { Drill } from '~/library/parts';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useTabActive } from '~/shell/tab-pager';
import { useTabReduceMotion } from '~/shell/tab-motion-preference';
import { ScrubLabels, Scrubber, playerCall, secText } from '~/videos/player-parts';
import { activeExerciseVideo, nextVideoId } from '~/workout/exercise-video-active';
import { useExerciseVideoLifecycle } from '~/workout/exercise-video-visibility';
import { DrillRow } from '../drills/drill-row';
import { drillLine } from '../drills/rows';
import { paneSide } from '../pane';
import { usePitchInner } from '../pitch-back';
import { chapterOf, lectureLabel, lectureOf, type Lecture, type LectureKey } from './course';
import { OverlayBar, ProgressFace } from './course-list';
import { courseStore, useCourse } from './course-store';
import { EdgeFade } from './edge';
import { LESSON_REFUSED_TEXT, UNWRITTEN_FACE, completionLine, completionSay, practiceText, toldAt, unsavedLine, waitingFace, type LessonFace, type Practice, type ReturnView } from './gate';
import { lectureSource } from './media';
import { createSaver } from './progress';
import { LESSON_FOOT, lessonFootHeight, playerEnd } from './space';
import { startWatch, watchGap, watchReduce, watchSaved, watchShare, type WatchEvent, type WatchSaved, type WatchState } from './watch';

/**
 * 강의 보기(PITCH-LESSON-01 R1) — 재생기는 한 번에 하나(강의를 바꾸면 새로 붙인다). 어느 강의든 처음부터 볼 수 있고, 다시 보기 · 이어 보기 ·
 * 둘러보기가 된다. 저절로 다음 강의로 넘어가지 않고 드릴을 하라고 막지도 않는다.
 *
 * - 본 구간은 watch.ts 가 센다(끌어 옮긴 거리 · 멈춤 · 받는 중 · 화면 이탈 · 앱이 뒤로 간 동안은 빼고). 5초마다 · 멈출 때 · 끝날 때 · 화면을 떠날 때
 *   이 폰에 남긴다(course-store.ts). 다시 보아도 마친 것은 거두지 않는다. 시청은 운동 기록 · 질문 한도 · 투구 기록을 만들지 않는다.
 * - 마치면 이 강의와 함께 해 볼 드릴(레슨과 같은 자격으로 다시 고른 것)과, 원하면 다음 추천 강의. 질문에서 왔으면 같은 질문으로 돌아간다.
 * - 지금은 시험 영상 — '테스트 영상'이라고 밝히고 실제 강의 제목은 영상 밖에 둔다.
 * - R2: 닫기는 굴려도 늘 위 막대에 있다. 마치면 무엇이 열렸는지 한 줄로 말하고(gate.ts completionLine), 질문에서 왔으면 '질문으로 돌아가기'가
 *   하단바 위에 고정돼 굴리지 않아도 보인다(하단바 · 안전 영역 뒤로 숨지 않는다). 크게 축하하는 연출은 두지 않는다.
 * - R2 검토: 돌아가기는 진도에 남은 뒤에만 권한다(끝까지 봤지만 진도를 못 읽어 남기지 못했으면 그 까닭과 다시 불러오기 — gate.ts unsavedLine).
 *   남지 않은 저장은 다음에 다시 쓴다(progress.ts createSaver) — 폰에 쓰기만 실패했으면 이 세션에서는 마친 것으로 열리고, 다음 저장 때 다시 쓴다.
 *   그동안은 앱을 끄면 사라질 수 있다고 말하고 다시 저장하게 한다(progress.ts unwritten · rewrite).
 *   열린 것 한 줄은 돌아갈 질문이 실제로 보여 줄 것으로 말하고(gate.ts completionLine), 이 재생이 강의를 새로 마친 때만 보인다 — 이미 마친 강의를
 *   다시 본 것은 아니고, 진도를 읽기 전에 연 재생이 앞서 본 몫과 합쳐 마친 것은 그렇다(had).
 *   저장은 이 재생이 시작된 계정에만 남는다 — 로그아웃 · 계정이 바뀐 뒤에 늦게 끝난 저장이 다음 사람의 진도를 열지 않는다(progress.ts writer).
 *   누구의 재생인지 모르는 채 로그인 세대가 바뀌어 남길 수 없으면 그렇게 말하고 다시 봐 달라고 한다(LESSON_REFUSED_TEXT).
 *   진도 · 드릴 목록을 못 읽었으면 드릴 칸에서도 다시 불러올 수 있다 — 오늘은 맞는 드릴이 없는 강의에서도 보던 몫은 남아야 한다.
 */
type StageView = { share: number; complete: boolean; ended: boolean; gap: number | null };
const viewOf = (w: WatchState): StageView => ({ share: watchShare(w), complete: w.complete, ended: w.ended, gap: w.ended && !w.complete ? watchGap(w) : null });
const sameView = (a: StageView, b: StageView) =>
  Math.round(a.share * 100) === Math.round(b.share * 100) &&
  a.complete === b.complete &&
  a.ended === b.ended &&
  (a.gap == null) === (b.gap == null) &&
  Math.round((a.gap ?? 0) * 10) === Math.round((b.gap ?? 0) * 10);
const SAVE_MS = 5000;
type Cut = Extract<WatchEvent, { type: 'break' }>['reason'];

/** 재생기 알림 → 본 구간. React 밖의 객체라 렌더와 상관없이 같은 셈을 쥔다(~/workout/guide/guide-clip.tsx 와 같은 꼴) */
class LectureDriver {
  private readonly publish: (v: StageView) => void;
  private w: WatchState;
  private player: VideoPlayer | null = null;
  private shown: StageView;
  /** 같은 값은 거듭 쓰지 않고, 남지 않은 값은 다음에 다시 쓴다 */
  private readonly keep: (s: WatchSaved) => void;
  private readonly key: LectureKey;
  /** 이 재생의 몫을 남기기 전에 이미 마친 강의였나 — 진도를 읽기 전에는 모른다(null). 읽힌 진도에 처음 쓰기 직전에 본다 */
  private had: boolean | null;
  private readonly tellHad: (had: boolean) => void;
  /** 끝까지 봤는데 읽힌 진도가 이 재생을 받지 않았나 — 쓰기 바로 뒤에 본다(진도는 쓰는 순간 바뀐다) */
  private readonly tellRefused: (refused: boolean) => void;

  constructor(
    key: LectureKey,
    source: string,
    seed: WatchSaved | undefined,
    tell: { shown: (v: StageView) => void; had: (had: boolean) => void; refused: (refused: boolean) => void }
  ) {
    this.publish = tell.shown;
    this.key = key;
    this.tellHad = tell.had;
    this.tellRefused = tell.refused;
    this.had = courseStore.ready() ? seed?.complete === true : null;
    this.w = startWatch(source, seed);
    this.shown = viewOf(this.w);
    this.keep = createSaver(courseStore.writer(key), watchSaved(this.w));
  }
  bind(p: VideoPlayer) {
    this.player = p;
  }
  unbind(p: VideoPlayer) {
    if (this.player === p) this.player = null;
  }
  /** 이어 볼 자리 — 마쳤거나 끝 가까이면 처음부터 */
  resumeAt(): number {
    const d = this.w.duration;
    if (this.w.complete || !d) return 0;
    return this.w.position < d - 1 ? this.w.position : 0;
  }
  atEnd(): boolean {
    const d = this.w.duration;
    return d != null && this.w.position >= d - 0.1;
  }
  tick(playing?: boolean) {
    const p = this.player;
    if (!p) return;
    let t = 0;
    let on = false;
    let rate = 1;
    try {
      t = p.currentTime;
      on = playing ?? p.playing;
      rate = p.playbackRate;
    } catch {
      return;
    }
    this.apply({ type: 'tick', source: this.w.source, t, at: Date.now(), playing: on, rate });
  }
  cut(reason: Cut) {
    this.apply({ type: 'break', source: this.w.source, reason });
  }
  end() {
    this.apply({ type: 'end', source: this.w.source, at: Date.now() });
  }
  duration(d: number) {
    if (Number.isFinite(d) && d > 0) this.apply({ type: 'duration', source: this.w.source, duration: d });
  }
  /** 이 폰에 남긴다 — 바뀐 것이 없으면 쓰지 않는다. 남지 않았으면(진도를 읽기 전 · 못 읽음) 다음에 부를 때 다시 쓴다 */
  save() {
    if (this.had === null && courseStore.ready()) {
      this.had = courseStore.done(this.key);
      this.tellHad(this.had);
    }
    this.keep(watchSaved(this.w));
    if (courseStore.ready()) this.tellRefused(this.w.complete && !courseStore.done(this.key));
  }
  private apply(e: WatchEvent) {
    const before = this.w.complete;
    this.w = watchReduce(this.w, e);
    const v = viewOf(this.w);
    if (!sameView(v, this.shown)) {
      this.shown = v;
      this.publish(v);
    }
    /* 마친 순간은 바로 남긴다 */
    if (!before && this.w.complete) this.save();
  }
}

export function LecturePlayer({ lectureKey, bottom, practice, drills, next, onNext, onReturn, returnView, onOpenDrill, onReload, onClose }: {
  lectureKey: LectureKey;
  bottom: number;
  /** 강의 뒤 연습 칸(gate.ts practiceOf — 지금 자격으로 다시 고른 것) */
  practice: Practice;
  drills: readonly Drill[];
  /** 아직 안 본 다음 추천 강의(지금 강의 빼고) */
  next: Lecture | null;
  onNext: (key: LectureKey) => void;
  /** 이 강의를 먼저 보라던 질문으로 — 없으면 null */
  onReturn: (() => void) | null;
  /** 그 질문이 지금 보여 줄 것(gate.ts returnOf) — 이름 · 추천 수 · 짚은 드릴 */
  returnView: ReturnView;
  onOpenDrill: (id: string) => void;
  /** 강의 진도 · 드릴 목록을 다시 읽는다(레슨 칸의 다시 불러오기와 같은 것) */
  onReload: () => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const active = useTabActive();
  const reduce = useTabReduceMotion();
  usePitchInner(active, onClose, 1);
  const lecture = lectureOf(lectureKey);
  const chapter = chapterOf(lecture.chapter);
  const source = lectureSource(lectureKey);
  const course = useCourse();
  const stored = course.items[lectureKey];
  const [shown, setShown] = useState<StageView>(() => viewOf(startWatch('', stored)));
  /* 이 재생 전에 이미 마친 강의였나 — 진도를 읽은 채 열었으면 지금 알고, 아니면 드라이버가 읽힌 진도에 처음 쓰기 직전에 알려 준다 */
  const [had, setHad] = useState<boolean | null>(course.status === 'ready' ? stored?.complete === true : null);
  const [refused, setRefused] = useState(false);
  const [driver] = useState(
    () => new LectureDriver(lectureKey, `${lectureKey}@${source.revision}#${nextVideoId('lesson-lecture')}`, stored, { shown: setShown, had: setHad, refused: setRefused })
  );
  const [attempt, setAttempt] = useState(0);
  /* kept — 진도에 남았다(질문 · 드릴이 열린다). 끝까지 봤지만 아직 못 남겼으면 그 까닭을 말하고, 돌아가기는 남은 뒤에 권한다 */
  const kept = stored?.complete === true;
  const complete = shown.complete || kept;
  const unsaved = unsavedLine(shown.complete, kept, course.status);
  /* 마쳤지만 폰에 아직 못 썼다 — 질문은 열려 있어도 앱을 끄면 사라진다. 다 보기 전에는 끼어들지 않는다(강의 목록이 말한다) */
  const unwritten = kept && course.unwritten ? UNWRITTEN_FACE : null;
  const refusedLine = refused && !kept && course.status === 'ready' ? LESSON_REFUSED_TEXT : null;
  /* 진도를 다시 읽었으면(계정 확인) 남기지 못한 시청을 바로 남긴다 — 값이 그대로면 쓰지 않는다 */
  useEffect(() => {
    if (course.status === 'ready') driver.save();
  }, [course.status, driver]);
  /* 마치면 무엇이 열렸는지 한 줄 — 돌아갈 질문이 실제로 보여 줄 추천 · 물어본 드릴, 아니면 함께 해 볼 드릴 수. 멈춘 날 · 맞는 드릴이 없으면 말하지 않는다 */
  const back = kept && onReturn ? onReturn : null;
  /*
   * 이 재생이 강의를 새로 마쳤나(finished) — 이미 마친 강의를 다시 본 것(had)은 아니다. 진도를 읽기 전에 연 재생은 제 몫만으로는 마치지 못해도
   * 앞서 본 몫과 합쳐 마칠 수 있다(진도에 남은 뒤에 안다). '이제 …' 한 줄은 새로 마쳐 진도에 남은 때만.
   */
  const fresh = had === false && kept;
  const finished = had === true ? false : shown.complete || fresh;
  const opened = fresh ? completionLine(practice, back ? returnView : null) : null;
  /* 드릴 칸의 한 줄 — 못 읽은 것(진도 · 드릴 목록)이면 다시 불러오기를 붙인다. 못 남긴 시청의 다시 불러오기가 위에 있으면 되풀이하지 않는다 */
  const practiceLine = practiceText(practice, unsaved !== null);
  const practiceRetry = unsaved ? null : (practice.retry ?? null);
  /*
   * 마친 순간을 화면 읽기에 — 이 재생이 강의를 새로 마친 때(finished) 한 번. 열린 것 · 못 남긴 까닭이 늦게 오면 그 줄만 한 번 더 말한다
   * (gate.ts completionSay). 이미 마친 강의를 다시 열었거나 다시 끝까지 본 것, 진도를 늦게 읽어 '마침'으로 바뀐 것은 말하지 않는다.
   * 가려진 칸에서는 말하지 않는다.
   */
  const told = useRef(toldAt(shown.complete));
  const lost = unsaved?.retry ? unsaved.text : (unwritten?.text ?? refusedLine);
  useEffect(() => {
    if (!active) return;
    const r = completionSay(told.current, lecture.title, { complete: finished, opened, unsaved: lost });
    told.current = r.told;
    if (r.say) AccessibilityInfo.announceForAccessibility(r.say);
  }, [active, finished, lecture.title, opened, lost]);
  /* 고정된 돌아가기 단추의 잰 높이 — 굴리는 내용의 끝이 그 위에서 끝난다(재기 전에는 아는 높이로) */
  const [footH, setFootH] = useState(0);
  const end = playerEnd(bottom, footH, back !== null);

  return (
    <Animated.View
      testID="lesson-player"
      accessibilityViewIsModal
      entering={reduce ? undefined : SlideInRight.duration(240)}
      exiting={reduce ? undefined : SlideOutRight.duration(200)}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]}
    >
      <OverlayBar title={`${lecture.order}강 · ${chapter.no}장 ${chapter.title}`} closeLabel="강의 닫기" closeId="lesson-player-close" onClose={onClose} c={c} />
      <ScrollView testID="lesson-player-scroll" contentContainerStyle={[{ paddingBottom: end, paddingHorizontal: paneSide(width), gap: 14 }, READABLE]}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.hero, { color: c.ink }]}>
          {lecture.title}
        </Text>
        <Stage
          key={attempt}
          driver={driver}
          asset={source.asset}
          title={lecture.title}
          active={active}
          autoplay={!reduce}
          shown={shown}
          complete={complete}
          opened={opened}
          unsaved={unsaved ?? unwritten}
          refused={refusedLine}
          onKeep={() => void (unwritten ? courseStore.rewrite() : courseStore.ensure().then(() => driver.save()))}
          onRetry={() => setAttempt((n) => n + 1)}
          c={c}
        />
        {source.label ? (
          <View style={st.labelRow}>
            <View style={[st.pill, { backgroundColor: c.chip }]}>
              <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>{source.label}</Text>
            </View>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { flex: 1, color: c.muted }]}>
              실제 강의 영상은 준비 중이에요.
            </Text>
          </View>
        ) : null}
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={[TYPE.section, { color: c.ink }]}>
            이 강의와 함께 해 볼 드릴
          </Text>
          {practice.status === 'ok' ? (
            <View>
              {practice.ids.map((id, i) => {
                const d = drills.find((x) => x.id === id);
                return d ? <DrillRow key={id} drill={d} line={drillLine(id, d.focusPoints)} first={i === 0} dense onOpen={onOpenDrill} c={c} /> : null;
              })}
            </View>
          ) : practiceLine && practiceRetry ? (
            <ProgressFace face={{ text: practiceLine, retry: practiceRetry }} onRetry={onReload} c={c} />
          ) : (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.muted }]}>
              {practiceLine}
            </Text>
          )}
          {/* 진도를 못 읽었는데 드릴 칸이 다른 까닭을 말하는 중이면(오늘은 쉼 · 고르는 중 · 멈춤) 진도 한 줄과 단추를 그 밑에 */}
          {course.status === 'failed' && !unsaved && !practiceRetry ? <ProgressFace face={waitingFace({ failed: true })} onRetry={onReload} c={c} /> : null}
          {practice.status === 'ok' && practice.note ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
              {practice.note}
            </Text>
          ) : null}
        </View>
        {complete && next ? (
          <Press testID="lesson-player-next" accessibilityRole="button" accessibilityLabel={`다음 추천 강의, ${lectureLabel(next)}`} onPress={() => onNext(next.key)} style={st.link}>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.buttonCompact, { color: c.link }]}>
              {`다음 추천 강의 · ${lectureLabel(next)}`}
            </Text>
            <Icon name="chevron-right" size={14} color={c.link} />
          </Press>
        ) : null}
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
          강의를 본 기록은 이 폰에만 남고 운동 기록에는 들어가지 않아요.
        </Text>
      </ScrollView>
      {/* 질문에서 온 강의를 마쳤다 — 돌아가기는 하단바 위에 고정. 굴리는 내용은 그 위에서 끝나고, 끝자락은 바탕색으로 스며든다 */}
      {back ? (
        <Animated.View
          testID="lesson-player-foot"
          entering={reduce ? undefined : FadeInDown.duration(220)}
          onLayout={(e) => setFootH(Math.ceil(e.nativeEvent.layout.height))}
          style={[st.foot, { paddingTop: LESSON_FOOT.top, paddingBottom: bottom + LESSON_FOOT.gap, paddingHorizontal: paneSide(width), backgroundColor: c.page }]}
        >
          <EdgeFade id="lesson-player-edge" height={LESSON_FOOT.fade} color={c.page} lift={lessonFootHeight(bottom, footH)} />
          <View style={READABLE}>
            <Press testID="lesson-player-return" accessibilityRole="button" accessibilityLabel="질문으로 돌아가기" onPress={back} style={[st.primary, { backgroundColor: c.action }]}>
              <Text style={[TYPE.button, { color: c.onAction }]}>질문으로 돌아가기</Text>
            </Press>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const setupPlayer = (p: VideoPlayer) => {
  p.muted = true;
  p.loop = false;
  p.timeUpdateEventInterval = 0.25;
  playerCall.pause(p);
};

function Stage({ driver, asset, title, active, autoplay, shown, complete, opened, unsaved, refused, onKeep, onRetry, c }: {
  driver: LectureDriver;
  asset: number;
  title: string;
  active: boolean;
  autoplay: boolean;
  shown: StageView;
  complete: boolean;
  /** 마치면서 열린 것 한 줄 — 없으면 null */
  opened: string | null;
  /** 끝까지 봤지만 진도에 · 이 폰에 아직 못 남겼다 — 그 한 줄과 다시 해 볼 단추 */
  unsaved: LessonFace | null;
  /** 이 재생은 남길 수 없다 — 그 한 줄(gate.ts LESSON_REFUSED_TEXT) */
  refused: string | null;
  onKeep: () => void;
  onRetry: () => void;
  c: Palette;
}) {
  const player = useVideoPlayer(asset, setupPlayer);
  const [id] = useState(() => nextVideoId('lesson-play'));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const started = useRef(false);
  const resumeAfterDrag = useRef(false);

  const play = () => {
    activeExerciseVideo.activate(id, () => playerCall.pause(player));
    if (driver.atEnd()) {
      driver.cut('seek');
      playerCall.seek(player, 0);
    }
    playerCall.play(player);
  };
  const seekTo = (t: number) => {
    driver.cut('seek');
    playerCall.seek(player, t);
    setTime(t);
  };
  const seekAndPlay = (t: number) => {
    seekTo(t);
    play();
  };
  const leave = (reason: Cut) => {
    playerCall.pause(player);
    driver.cut(reason);
    driver.save();
  };

  /* 붙일 때 재생기를 잇고, 뗄 때(닫기 · 다른 강의 · 다시 불러오기) 멈추고 남긴다 */
  useEffect(() => {
    driver.bind(player);
    return () => {
      playerCall.pause(player);
      driver.cut('close');
      driver.save();
      driver.unbind(player);
      activeExerciseVideo.release(id);
    };
  }, [driver, player, id]);

  useEventListener(player, 'statusChange', ({ status: s }) => {
    if (s === 'readyToPlay') {
      setStatus('ready');
      const d = player.duration;
      if (d > 0) {
        setDuration(d);
        driver.duration(d);
      }
      if (started.current) return;
      started.current = true;
      const at = driver.resumeAt();
      if (at > 0) seekTo(at);
      /* 동작 줄이기면 멈춘 채 재생 단추를 기다린다 */
      if (autoplay && active) play();
    } else if (s === 'loading') {
      setStatus('loading');
      driver.cut('buffer');
    } else if (s === 'error') {
      setStatus('error');
      leave('error');
    }
  });
  useEventListener(player, 'sourceLoad', ({ duration: d }) => {
    if (d > 0) {
      setDuration(d);
      driver.duration(d);
    }
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    setTime(currentTime);
    driver.tick();
  });
  useEventListener(player, 'playingChange', ({ isPlaying: on }) => {
    driver.tick(on);
    if (!on) driver.save();
  });
  useEventListener(player, 'playToEnd', () => {
    driver.end();
    driver.save();
  });

  /* 화면 이탈 · 앱이 뒤로 · 다른 투구 칸 — 멈추고 남긴다. 돌아와도 저절로 다시 틀지 않는다 */
  useExerciseVideoLifecycle((reason) => leave(reason));
  useEffect(() => {
    if (active) return;
    playerCall.pause(player);
    driver.cut('blur');
    driver.save();
  }, [active, player, driver]);
  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => driver.save(), SAVE_MS);
    return () => clearInterval(t);
  }, [isPlaying, driver]);

  const ready = status === 'ready';
  const pct = Math.round(shown.share * 100);
  return (
    <View style={{ gap: 4 }}>
      <View style={st.stage}>
        <View accessible accessibilityRole="image" accessibilityLabel={`${title} 강의 영상, ${isPlaying ? '재생 중' : '멈춤'}`} style={StyleSheet.absoluteFill}>
          <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} fullscreenOptions={{ enable: false }} allowsPictureInPicture={false} contentFit={fit} pointerEvents="none" />
        </View>
        {status === 'loading' ? (
          <View pointerEvents="none" accessible accessibilityLabel="영상을 불러오는 중" style={[StyleSheet.absoluteFill, st.center]}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
        {status === 'error' ? (
          <View style={[StyleSheet.absoluteFill, st.center, st.error]}>
            <Text style={[TYPE.body, { color: '#fff', textAlign: 'center' }]}>영상을 불러오지 못했어요.</Text>
            <Press testID="lesson-player-retry" accessibilityRole="button" onPress={onRetry} style={st.retry}>
              <Text style={[TYPE.buttonCompact, { color: '#fff' }]}>다시 불러오기</Text>
            </Press>
          </View>
        ) : null}
        {ready && !isPlaying ? (
          <Press testID="lesson-player-big-play" accessibilityRole="button" accessibilityLabel="재생" onPress={play} style={st.bigPlay}>
            <Icon name="play" size={26} color="#fff" />
          </Press>
        ) : null}
      </View>
      <Scrubber
        value={time}
        max={duration ?? 30}
        step={5}
        label="재생 위치"
        valueText={`${secText(time)} / ${secText(duration)}`}
        disabled={!ready}
        onStart={() => {
          resumeAfterDrag.current = isPlaying;
          driver.cut('seek');
          playerCall.pause(player);
        }}
        onSeek={seekTo}
        onEnd={() => {
          if (!resumeAfterDrag.current) return;
          resumeAfterDrag.current = false;
          play();
        }}
      />
      <ScrubLabels left={secText(time)} right={secText(duration)} />
      <View style={st.controls}>
        <Press
          testID="lesson-player-toggle"
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? '일시정지' : '재생'}
          disabled={!ready}
          onPress={() => (isPlaying ? playerCall.pause(player) : play())}
          style={[st.control, { backgroundColor: c.chip }]}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={20} color={c.ink} />
        </Press>
        <Press testID="lesson-player-replay" accessibilityRole="button" accessibilityLabel="처음부터 다시 보기" disabled={!ready} onPress={() => seekAndPlay(0)} style={[st.control, { backgroundColor: c.chip }]}>
          <Icon name="rotate-ccw" size={20} color={c.ink} />
        </Press>
        <Press
          testID="lesson-player-fit"
          accessibilityRole="button"
          accessibilityLabel={fit === 'contain' ? '화면 채우기' : '영상 전체 보기'}
          onPress={() => setFit(fit === 'contain' ? 'cover' : 'contain')}
          style={[st.control, { backgroundColor: c.chip }]}
        >
          <Icon name="focus" size={20} color={c.ink} />
        </Press>
      </View>
      {complete ? (
        <>
          <View testID="lesson-player-done" accessible accessibilityLabel={['강의를 끝까지 봤어요.', opened].filter(Boolean).join(' ')} style={st.seen}>
            <View style={st.seenHead}>
              <Icon name="circle-check" size={18} color={c.link} />
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>강의를 끝까지 봤어요</Text>
            </View>
            {opened ? (
              <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
                {opened}
              </Text>
            ) : null}
          </View>
          {/* 진도에 못 남겼으면 바로 밑에서 그렇게 말한다 — 단추는 묶은 칸 밖에 둬야 화면 읽기가 닿는다 */}
          {unsaved ? <ProgressFace face={unsaved} onRetry={onKeep} c={c} /> : null}
          {refused ? (
            <Text testID="lesson-player-refused" lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
              {refused}
            </Text>
          ) : null}
        </>
      ) : (
        <View style={{ gap: 4, paddingTop: 4 }}>
          <Text accessibilityLabel={`본 부분 ${pct}퍼센트`} style={[TYPE.buttonCompact, { color: c.ink }]}>
            {`본 부분 ${pct}%`}
          </Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
            {shown.gap != null ? '끝까지 봤지만 놓친 부분이 있어요. 놓친 곳부터 이어서 보면 마쳐요.' : '건너뛰지 않고 끝까지 보면 강의를 마쳐요.'}
          </Text>
          {shown.gap != null && ready ? (
            <Press testID="lesson-player-gap" accessibilityRole="button" onPress={() => seekAndPlay(shown.gap!)} style={st.link}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>{`놓친 부분 보기 · ${secText(shown.gap)}부터`}</Text>
            </Press>
          ) : null}
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  stage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  error: { gap: 8, padding: 16 },
  bigPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -30,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  retry: { minHeight: 44, borderRadius: RADIUS.pill, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  controls: { flexDirection: 'row', gap: 10 },
  control: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: { borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 3 },
  seen: { gap: 2, paddingTop: 6 },
  seenHead: { minHeight: 26, flexDirection: 'row', alignItems: 'center', gap: 6 },
  /* 하단바 위에 고정 — 아래 여백(하단바가 덮는 높이 + 틈)은 그릴 때 정한다 */
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  primary: { minHeight: LESSON_FOOT.button, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  link: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3 },
});
