import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { SlideInRight, SlideOutRight } from 'react-native-reanimated';
import { READABLE } from '~/lib/layout';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useTabActive } from '~/shell/tab-pager';
import { useTabReduceMotion } from '~/shell/tab-motion-preference';
import { paneSide } from '../pane';
import { usePitchInner } from '../pitch-back';
import { COURSE, COURSE_CHAPTERS, lectureLabel, type Lecture, type LectureKey } from './course';
import { UNWRITTEN_FACE, type LessonFace } from './gate';
import { courseEntry, courseLine, lectureStateText, lectureStatus, seenCount, type CourseView, type LectureStatus } from './progress';

/**
 * 강의 과정 화면 조각(PITCH-LESSON-01 R1) — 레슨 칸의 짧은 강의 줄, 눌러야 펴지는 여섯 장 목록, 잠긴 질문의 강의 안내.
 * 어느 강의든 바로 볼 수 있다(차례는 권하는 순서일 뿐). 강의 시청은 이 폰에만 남고 운동 기록이 아니다.
 * R2 — 강의 줄은 제목 줄 옆의 작은 알약(질문이 주인공), 덮는 화면의 닫기는 굴려도 늘 위에, 안 본 강의에 상태 글을 되풀이하지 않는다.
 */
export const playLabel = (st: LectureStatus) => (st.kind === 'started' ? '이어서 보기' : st.kind === 'done' ? '다시 보기' : '강의 보기');

/**
 * 레슨 칸의 강의 줄 — 작은 알약 하나(강의 또는 이어서 보기 · N/21). 누르면 여섯 장 목록. 질문과 다투지 않게 제목 줄 옆에 둔다.
 * 보이는 글은 짧게(강의 번호도 싣지 않는다 — 좁은 폰 · 큰 글씨에서 제목을 밀지 않게), 긴 제목과 진도는 화면 읽기와 목록 안에서(progress.ts courseEntry).
 */
export function CourseLine({ view, onOpen, c }: { view: CourseView; onOpen: () => void; c: Palette }) {
  const entry = courseEntry(view.items, view.status === 'failed', view.status === 'ready');
  return (
    <Press
      testID="lesson-course-line"
      accessibilityRole="button"
      accessibilityLabel={entry.spoken}
      accessibilityHint="여섯 장 강의 목록을 열어요"
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onOpen}
      style={[st.line, { backgroundColor: c.chip }]}
    >
      <Icon name="clapperboard" size={15} color={c.link} />
      <Text numberOfLines={1} style={[TYPE.buttonCompact, { flexShrink: 1, color: c.ink }]}>
        {entry.label}
      </Text>
      {/* 진도를 못 읽었으면 본 수를 지어내지 않는다 */}
      {entry.count ? <Text style={[TYPE.sub, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{entry.count}</Text> : null}
      <Icon name="chevron-right" size={14} color={c.muted} />
    </Press>
  );
}

/**
 * 덮는 화면(강의 목록 · 강의)의 위 막대 — 닫기는 굴려도 늘 같은 자리에 있다(R2). 왼쪽은 지금 어디인지 한 줄(없어도 된다).
 */
export function OverlayBar({ title, closeLabel, closeId, onClose, c }: { title?: string; closeLabel: string; closeId: string; onClose: () => void; c: Palette }) {
  const { width } = useWindowDimensions();
  return (
    <View style={[READABLE, st.bar, { paddingLeft: paneSide(width), paddingRight: paneSide(width) - 6 }]}>
      <Text numberOfLines={1} style={[TYPE.sub, { flex: 1, color: c.muted }]}>
        {title ?? ''}
      </Text>
      <Press onPress={onClose} testID={closeId} accessibilityRole="button" accessibilityLabel={closeLabel} style={st.icon}>
        <View style={[st.iconFace, { backgroundColor: c.chip }]}>
          <Icon name="x" size={18} color={c.ink} />
        </View>
      </Press>
    </View>
  );
}

/** 여섯 장 · 21강 — 눌러야 펴진다. 위 막대의 뒤로 · 닫기로 레슨 칸으로 */
export function CourseList({ view, bottom, onPlay, onRetry, onRewrite, onClose }: {
  view: CourseView;
  bottom: number;
  onPlay: (key: LectureKey) => void;
  onRetry: () => void;
  /** 폰에 못 쓴 진도를 다시 쓴다 */
  onRewrite: () => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const active = useTabActive();
  const reduce = useTabReduceMotion();
  usePitchInner(active, onClose, 1);
  const line = courseLine(view.items);
  /* 본 수 · 다음 추천은 진도를 읽었을 때만 말한다 — 읽는 중 · 못 읽었는데 0강을 봤다고 하지 않는다 */
  const known = view.status === 'ready';
  return (
    <Animated.View
      testID="lesson-course"
      accessibilityViewIsModal
      entering={reduce ? undefined : SlideInRight.duration(240)}
      exiting={reduce ? undefined : SlideOutRight.duration(200)}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]}
    >
      <OverlayBar closeLabel="강의 목록 닫기" closeId="lesson-course-close" onClose={onClose} c={c} />
      <ScrollView
        style={{ flex: 1, marginBottom: bottom }}
        contentContainerStyle={[{ paddingBottom: 24, paddingHorizontal: paneSide(width), gap: 16 }, READABLE]}
      >
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={[TYPE.hero, { color: c.ink }]}>
            강의
          </Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.muted }]}>
            {`${known ? `${line.total}강 가운데 ${line.done}강을 봤어요. ` : ''}차례대로 보면 좋지만 어느 강의든 바로 볼 수 있어요.`}
          </Text>
        </View>
        {view.status === 'loading' ? (
          <View accessible accessibilityLabel="강의 진도를 확인하는 중" style={st.wait}>
            <ActivityIndicator color={c.link} />
          </View>
        ) : view.status === 'failed' ? (
          <View style={[st.box, { backgroundColor: c.chip }]}>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
              강의 진도를 불러오지 못했어요. 영상은 볼 수 있지만 본 기록이 남지 않아요.
            </Text>
            <Press accessibilityRole="button" onPress={onRetry} style={st.link}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
            </Press>
          </View>
        ) : view.unwritten ? (
          <View style={[st.box, { backgroundColor: c.chip }]}>
            <ProgressFace face={UNWRITTEN_FACE} onRetry={onRewrite} c={c} />
          </View>
        ) : null}
        {COURSE_CHAPTERS.map((ch) => {
          const list = COURSE.filter((l) => l.chapter === ch.no);
          const seen = seenCount(list.filter((l) => view.items[l.key]?.complete).length, list.length, known);
          return (
            <View key={ch.no} style={{ gap: 6 }}>
              <View accessible accessibilityRole="header" accessibilityLabel={`${ch.no}장 ${ch.title}, ${seen.spoken}`} style={st.chapter}>
                <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { flex: 1, color: c.ink }]}>
                  {`${ch.no} ${ch.title}`}
                </Text>
                <Text style={[TYPE.sub, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{seen.text}</Text>
              </View>
              <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
                {list.map((l, i) => (
                  <LectureRow key={l.key} lecture={l} status={lectureStatus(view.items[l.key])} next={known && line.lecture?.key === l.key} first={i === 0} onPress={() => onPlay(l.key)} c={c} />
                ))}
              </View>
            </View>
          );
        })}
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
          지금은 모든 강의가 같은 테스트 영상으로 나와요. 강의를 본 기록은 이 폰에만 남고 운동 기록에는 들어가지 않아요.
        </Text>
      </ScrollView>
    </Animated.View>
  );
}

function LectureRow({ lecture, status, next, first, onPress, c }: { lecture: Lecture; status: LectureStatus; next: boolean; first: boolean; onPress: () => void; c: Palette }) {
  const state = lectureStateText(status, next);
  return (
    <Press
      testID={`lesson-lecture-${lecture.key}`}
      accessibilityRole="button"
      accessibilityLabel={[lectureLabel(lecture), state].filter(Boolean).join(', ')}
      onPress={onPress}
      style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <Text style={[TYPE.buttonCompact, st.no, { color: c.muted }]}>{lecture.order}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>
          {lecture.title}
        </Text>
        {state ? <Text style={[TYPE.sub, { color: status.kind === 'done' || next ? c.link : c.muted }]}>{state}</Text> : null}
      </View>
      {status.kind === 'done' ? <Icon name="circle-check" size={18} color={c.link} /> : <Icon name="chevron-right" size={16} color={c.muted} />}
    </Press>
  );
}

/**
 * 진도를 기다리는 자리(R2) — 한 줄(gate.ts waitingFace · unsavedLine)과, 다시 해 볼 수 있으면 그 단추. 기다리는 중이면 돌개.
 * 단추는 글과 따로 읽힌다(묶은 accessible 칸 안에 넣으면 화면 읽기가 단추에 닿지 못한다).
 */
export function ProgressFace({ face, onRetry, c }: { face: LessonFace; onRetry: () => void; c: Palette }) {
  return (
    <View testID="lesson-progress-face">
      <View accessible accessibilityLabel={face.text} style={st.face}>
        {face.retry ? null : <ActivityIndicator size="small" color={c.link} />}
        <Text lineBreakStrategyIOS="hangul-word" style={[face.retry ? TYPE.body : TYPE.sub, { flexShrink: 1, color: face.retry ? c.ink : c.muted }]}>
          {face.text}
        </Text>
      </View>
      {face.retry ? (
        <Press testID="lesson-progress-retry" accessibilityRole="button" accessibilityLabel={face.retry} onPress={onRetry} style={st.link}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>{face.retry}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 잠긴 질문 — 먼저 볼 강의 하나 · 까닭 한 줄 · 강의 보기. 대화로 켠 조건은 강의를 본 뒤 그대로 쓴다고만 알린다 */
export function LectureTeaser({ lecture, why, status, conditions, onPlay, c }: {
  lecture: Lecture;
  why: string;
  status: LectureStatus;
  /** 켠 조건 이름 */
  conditions: readonly string[];
  onPlay: () => void;
  c: Palette;
}) {
  return (
    <View testID="lesson-teaser" style={[st.teaser, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[TYPE.sub, { color: c.muted }]}>먼저 볼 강의</Text>
      <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.section, { color: c.ink }]}>
        {lectureLabel(lecture)}
      </Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
        {why}
      </Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
        {status.kind === 'started' ? `${Math.round(status.share * 100)}% 봤어요. 끝까지 보면 이 질문의 드릴을 볼 수 있어요.` : '끝까지 보면 이 질문의 드릴을 볼 수 있어요.'}
      </Text>
      {conditions.length ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
          {`${conditions.join(', ')} 조건은 강의를 본 뒤 그대로 써요.`}
        </Text>
      ) : null}
      <Press testID="lesson-teaser-play" accessibilityRole="button" accessibilityLabel={`${lectureLabel(lecture)} ${playLabel(status)}`} onPress={onPlay} style={[st.play, { backgroundColor: c.action }]}>
        <Icon name="play" size={16} color={c.onAction} />
        <Text style={[TYPE.button, { color: c.onAction }]}>{playLabel(status)}</Text>
      </Press>
    </View>
  );
}

const st = StyleSheet.create({
  /* 보이는 높이 36 + 위아래 누르는 자리 4 = 44 */
  line: { minHeight: 36, borderRadius: RADIUS.pill, paddingLeft: 12, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  bar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconFace: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wait: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  face: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { borderRadius: RADIUS.inset, padding: 16, gap: 4 },
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  chapter: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8 },
  list: { borderRadius: RADIUS.card, paddingHorizontal: 16 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  no: { minWidth: 22, textAlign: 'right', fontVariant: ['tabular-nums'] },
  teaser: { borderRadius: RADIUS.card, padding: 18, gap: 6 },
  play: { minHeight: 48, borderRadius: RADIUS.pill, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
});
