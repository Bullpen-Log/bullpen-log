import { useIsFocused, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { MECHANICS_ELEMENTS } from '@/lib/mechanics/elements';
import { LESSON_ISSUES, lessonIssue, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import { EMPTY_CONDITIONS, type ConditionKey, type LessonConditions, type LessonHold, type LessonLevel, type LessonTarget } from '@/lib/mechanics/lesson-match';
import { conditionLabel } from '@/lib/mechanics/lesson-turn';
import { LESSON_DOCK } from '~/coach/dock-lesson';
import { READABLE } from '~/lib/layout';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { EmptyAction, type Drill } from '~/library/parts';
import { Segmented } from '~/shell/heading';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useOnTabActive, useRetapTop, useTabActive } from '~/shell/tab-pager';
import { useTabReduceMotion } from '~/shell/tab-motion-preference';
import { useScreenData } from '~/training/screen';
import { DrillPanel } from '../drills/drill-panel';
import { DrillRow } from '../drills/drill-row';
import { pickLine } from '../drills/rows';
import { PaneTitle, paneSide, useCloseOnLeave } from '../pane';
import { usePitchInner } from '../pitch-back';
import { LessonField, type LessonAiView } from './field';
import { lessonScreen, lessonTalk, type LessonState } from './state';
import { lessonRoom, useLesson, watchLessonBlock } from './store';

/**
 * 투구 › 레슨(PITCH-FOUR-02-R1 4 · 6절) — 고민(대표 다섯 + 더보기)이나 동작(여섯 단계)을 한 번 누르면 이 화면에서 집중할 동작 · 이유 한 줄 · 추천 드릴이
 * 나온다. 아래 질문 칸으로 말해도 같은 고민 · 조건이 바뀔 뿐이고, 추천은 늘 같은 규칙(lib/mechanics/lesson-match.ts)이 지금 볼 수 있는 드릴에서 고른다.
 * 몸 상태 · 수준 · 드릴 목록은 서버(pitch-lesson.loadPitchLesson)에서 받는다. 어제 받아 둔 몸 상태로는 추천하지 않는다.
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
  useOnTabActive(() => void load());
  useEffect(() => watchLessonBlock(() => void load()), [load]);
  const [open, setOpen] = useState<string | null>(null);
  /* 마지막에 연 줄 — 상세를 닫으면 화면 읽기의 자리를 거기로 */
  const [opened, setOpened] = useState<string | null>(null);
  const show = (id: string) => {
    setOpen(id);
    setOpened(id);
  };
  const close = useCallback(() => setOpen(null), []);
  useCloseOnLeave(visit, close);

  const library = useMemo(() => (data?.drills ?? []).map((d) => ({ id: d.id, playable: playable(d), stage: d.stage })), [data]);
  /* 몸 상태는 오늘 것만 믿는다 */
  const live = data && (state.fresh || data.today === today) ? data : null;
  const view = useMemo(() => (live ? lessonScreen(s, { library, hold: live.hold, cap: live.cap }) : null), [s, live, library]);

  /* 이용 조건이 바뀌면(동의를 거둠 · 한도) 기다리던 질문을 거둔다 — 늦게 온 답을 쓰지 않는다 */
  const ready = data?.ai.ready ?? false;
  const asking = s.pending !== null;
  useEffect(() => {
    if (data && !ready && asking) lessonRoom.dispatch({ type: 'cancel' });
  }, [data, ready, asking]);

  const inside = s.target !== null || s.lines.length > 0 || s.stopped;
  usePitchInner(active && inside, clear);
  const scroll = useRef<ScrollViewInstance>(null);
  const top = (animated: boolean) => scroll.current?.scrollTo({ y: 0, animated });
  useRetapTop(() => (open ? close() : top(true)));

  const drill = open ? (data?.drills.find((d) => d.id === open) ?? null) : null;
  /* 새 답은 맨 위에서 보이고 화면 읽기에도 한 번 알린다 — 이 화면이 보일 때만. 가려진 동안 온 답은 굴리거나 말하지 않고, 돌아오면 그대로 놓여 있다 */
  const focused = useIsFocused();
  const visible = active && focused && !drill;
  const said = view?.said ?? null;
  const count = view?.picks.length ?? 0;
  const turns = s.lines.length;
  const seen = useRef(turns);
  useEffect(() => {
    if (turns === seen.current) return;
    const answered = turns > seen.current && !asking;
    seen.current = turns;
    if (!visible) return;
    scroll.current?.scrollTo({ y: 0, animated: true });
    if (answered) AccessibilityInfo.announceForAccessibility([said, count ? `추천 드릴 ${count}개` : null].filter(Boolean).join(' '));
  }, [turns, asking, said, count, visible]);
  const pick = (target: LessonTarget) => {
    lessonRoom.dispatch({ type: 'pick', target });
    top(false);
  };

  const field = data && !(!data.ai.ready && data.ai.why === 'locked') ? data.ai : null;
  const [fieldH, setFieldH] = useState<number>(LESSON_DOCK.field);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView
        ref={scroll}
        testID="lesson-scroll"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={data ? <RefreshControl refreshing={state.refreshing} onRefresh={() => void state.refresh()} /> : undefined}
        contentContainerStyle={[
          { paddingTop: 12, paddingHorizontal: paneSide(width), paddingBottom: bottom + 24 + (field ? LESSON_DOCK.gap + fieldH : 0), gap: 12 },
          READABLE,
        ]}
      >
        <PaneTitle title="레슨">
          {inside ? (
            <Press testID="lesson-clear" accessibilityRole="button" onPress={clear} style={st.textBtn}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 선택</Text>
            </Press>
          ) : null}
        </PaneTitle>
        {inside ? <Talk s={s} c={c} /> : null}
        {s.problem ? <Problem problem={s.problem} say={visible} onTab={onTab} c={c} /> : null}
        {/* 되묻기 · 레슨 밖 · 멈춤의 한 줄 — 고른 고민이 있으면 결과 안에서 말한다 */}
        {view?.note && !asking && (view.options.length || (inside && !s.target)) ? (
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
            {view.note}
          </Text>
        ) : null}
        {view?.options.length ? <Options ids={view.options} onPick={pick} c={c} /> : null}
        {s.target ? (
          <Result s={s} view={view} data={data} failed={state.failed} onReload={() => void load()} focusId={open ? null : opened} onOpen={show} onDrills={onDrills} c={c} />
        ) : (
          <Picker s={s} onPick={pick} c={c} />
        )}
      </ScrollView>
      {field ? <LessonField on={active && !drill} bottom={bottom} ai={field} busy={asking} onHeight={setFieldH} onSend={lessonRoom.send} onTab={onTab} /> : null}
      {drill ? <DrillPanel drill={drill} bottom={bottom} onClose={close} /> : null}
    </View>
  );
}

/* ----------------------------- 고르기 ----------------------------- */

function Picker({ s, onPick, c }: { s: LessonState; onPick: (t: LessonTarget) => void; c: Palette }) {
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
          ? issues.map((x, i) => <Row key={x.id} id={x.id} title={x.text} first={i === 0} onPress={() => onPick({ kind: 'issue', id: x.id })} c={c} />)
          : MECHANICS_ELEMENTS.map((e, i) => <Row key={e.key} id={e.key} title={e.name} line={e.line} first={i === 0} onPress={() => onPick({ kind: 'element', key: e.key as never })} c={c} />)}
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

function Row({ id, title, line, first, onPress, c }: { id: string; title: string; line?: string; first: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      testID={`lesson-${id}`}
      accessibilityRole="button"
      accessibilityLabel={line ? `${title}, ${line}` : title}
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

/** 마지막 질문만 보이고, 앞의 말은 같은 줄에 접어 둔다 */
function Talk({ s, c }: { s: LessonState; c: Palette }) {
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
            ) : (
              <Text key={i} lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
                {l.text}
              </Text>
            )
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

function Result({ s, view, data, failed, focusId, onReload, onOpen, onDrills, c }: {
  s: LessonState;
  view: ReturnType<typeof lessonScreen> | null;
  data: Data | null;
  failed: string | null;
  focusId: string | null;
  onReload: () => void;
  onOpen: (id: string) => void;
  onDrills: () => void;
  c: Palette;
}) {
  const release = useRelease();
  const reduce = useTabReduceMotion();
  const issue = s.target?.kind === 'issue' ? lessonIssue(s.target.id) : null;
  const element = elementOf(issue?.element ?? (s.target?.kind === 'element' ? s.target.key : null));
  const guide = element ? `/training-mechanics?tab=elements&el=${element.key}` : null;
  const held = view?.result?.status === 'held' || s.stopped;
  return (
    <Animated.View key={issue?.id ?? element?.key} entering={reduce ? undefined : FadeInDown.duration(220)} style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.section, { color: c.ink }]}>
          {issue?.text ?? element?.name}
        </Text>
        {/* 동작 설명 · 흔한 문제 · 큐는 이미 있는 요소 상세에서 — 동작 이름이 그 문이다(누르는 자리는 위아래로 44pt) */}
        {element && guide && canOpen('/training-mechanics', release) ? (
          <Press accessibilityRole="button" accessibilityLabel={`${element.name}, 동작 자세히`} hitSlop={{ top: 11, bottom: 11, left: 8, right: 16 }} onPress={() => pushOpen(guide as Href)} style={st.element}>
            <Text style={[TYPE.card, { color: c.link }]}>{issue ? element.name : '동작 자세히'}</Text>
            <Icon name="chevron-right" size={15} color={c.link} />
          </Press>
        ) : issue && element ? (
          <Text style={[TYPE.card, { color: c.link }]}>{element.name}</Text>
        ) : null}
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
          {issue?.reason ?? element?.line}
        </Text>
      </View>
      {held && view ? (
        <View style={[st.problem, { backgroundColor: c.chip }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
            {view.note}
          </Text>
          {data?.hold === 'painUnknown' && canOpen('/checkin', release) ? (
            <Press accessibilityRole="button" onPress={() => pushOpen('/checkin' as Href)} style={st.link}>
              <Text style={[TYPE.buttonCompact, { color: c.link }]}>오늘 체크인하기</Text>
            </Press>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {view?.drill ? (
            <View style={{ gap: 4, paddingBottom: 8 }}>
              <Text style={[TYPE.card, { color: c.ink }]}>{view.drill.title}</Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { color: c.ink }]}>
                {view.note}
              </Text>
              <Press accessibilityRole="button" accessibilityLabel={`${view.drill.title} 영상 보기`} onPress={() => onOpen(view.drill!.id)} style={st.link}>
                <Text style={[TYPE.buttonCompact, { color: c.link }]}>영상 보기</Text>
                <Icon name="chevron-right" size={14} color={c.link} />
              </Press>
            </View>
          ) : null}
          <Text accessibilityRole="header" style={[TYPE.section, { color: c.ink }]}>
            추천 드릴
          </Text>
          <Conditions now={s.conditions} c={c} />
          {!view ? (
            failed ? (
              <View style={{ gap: 4 }}>
                <Text style={[TYPE.body, { color: c.muted }]}>추천 드릴을 불러오지 못했어요.</Text>
                <Press accessibilityRole="button" onPress={onReload} style={st.link}>
                  <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
                </Press>
              </View>
            ) : (
              <View accessible accessibilityLabel="추천 드릴을 불러오는 중" style={st.wait}>
                <ActivityIndicator color={c.link} />
              </View>
            )
          ) : (
            <>
              {view.note && !view.drill && !view.options.length ? (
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
  textBtn: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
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
