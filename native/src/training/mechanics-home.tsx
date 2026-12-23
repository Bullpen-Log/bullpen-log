import { showAppAlert } from '~/shell/app-dialog';
import { ActionButton } from '~/shell/action-button';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type Href, router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { focusPointLabel } from '@/lib/exercise-meta';
import { josa } from '@/lib/korean';
import { MECHANICS_LEVELS, SESSIONS_PER_LEVEL, mechanicsLevel, type LevelKey } from '@/lib/mechanics/levels';
import { MECHANICS_FOLD_BUTTONS, MECHANICS_FOLD_TEXT, foldSession, isArmLoaded, labelOf } from '@/lib/mechanics/program';
import { SKILL_STAGES } from '@/lib/mechanics/progression';
import { nextSkillStep, recommendationSummary, sessionPhase } from '@/lib/mechanics/recommendation-summary';
import type { MechanicsProgramView } from '@/lib/mechanics/load';
import type { AppMechanicsProgramTab, AppSessionDrill } from '@/lib/mechanics/home-load';
import { ExerciseMedia } from '~/armcare/parts';
import { MechanicsEquipment } from '~/mechanics/focus-progress';
import { FocusHistory } from '~/mechanics/focus-review';
import { act, Description } from '~/mechanics/parts';
import { RADIUS, SPACE, SURFACE, TYPE, type Palette } from '~/lib/ui';
import { fromApp, leaveTo } from '~/shell/web-nav';
import { recordsHref } from '~/records/intent';
import { Press } from '~/shell/press';
import { Sheet } from '~/workout/sheets';
import { Star } from './fav-button';
import { LevelPicker } from './mechanics-parts';
import { lessonEquipment, mechanicsStartHref, pressGate, previewOf } from './switch-state';
import { SkyButton } from './today-start';

/**
 * 메카닉 첫 화면의 '훈련' 칸(2026-10-31 확정 시안 01) — 오늘 훈련 카드(상태마다 주 행동 하나) → 오늘 장비 한 줄 → 훈련 구성 → 진도.
 * 이 화면은 읽기만 한다. 시작 · 이어하기는 실행 화면(/mechanics — 배정을 고정하거나 같은 세션을 이어 연다)이, 난이도 · 장비 · 처음부터는 각각
 * 그 단추의 서버 동작이 쓴다. 받아 둔 어제 값으로는 시작 · 관리 쓰기를 열지 않는다(fresh · today).
 */

type Reload = () => Promise<void>;

/** 처방 글에 횟수가 있으면 그대로, 없으면 목표 미지정 — reps 0 을 '0회'로 보이지 않는다(실행 화면과 같은 규칙) */
export const doseLabel = (dose: string) => (/\d+\s*회/.test(dose) ? dose : '목표 횟수 미지정');

const deviceDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayText = (key: string) => {
  const d = new Date(`${key}T12:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`;
};
/* 시작 · 이어하기를 빨리 두 번 누르면 실행 화면이 둘 쌓였다 — 1초 안의 두 번째는 버린다(TRAINING-SWITCH-1218) */
const goGate = pressGate(1000);
const go = (href: string) => {
  if (goGate(href)) router.push(fromApp(href) as Href);
};

/* ----------------------------- 오늘 훈련 카드 ----------------------------- */

type CardModel = {
  eyebrow: string;
  title: string;
  sub?: string | null;
  meta?: string | null;
  tone?: 'normal' | 'warn' | 'done';
  primary?: { label: string; onPress: () => void } | null;
  secondary?: { label: string; onPress: () => void } | null;
  body?: ReactNode;
};

/** 큰 오늘 카드 — 작은 연결 오브제 셋(장식, 수치가 아니다)은 누를 때만 0.4초 남짓 반응한다 */
function TodayCard({ m, c, inline = false, lockNote = null }: { m: CardModel; c: Palette; inline?: boolean; /** 펼친 장비 고르기를 저장하기 전 — 주 단추를 막고 까닭 한 줄 */ lockNote?: string | null }) {
  const [pulse, setPulse] = useState(0);
  const tap = (fn: () => void) => () => {
    setPulse((n) => n + 1);
    fn();
  };
  /* 트레이닝 탭 펼친 칸 — 테두리 · 장식 없이, 주 단추는 운동 단추와 같은 하늘(SkyButton) */
  if (inline)
    return (
      <View style={{ gap: 6 }}>
        <Text style={[st.eyebrow, { color: m.tone === 'warn' ? c.warn : m.tone === 'done' ? c.ok : c.link }]}>{m.eyebrow}</Text>
        <Text style={[st.inlineTitle, { color: c.ink }]}>{m.title}</Text>
        {m.sub ? <Text style={[st.body, { color: c.muted }]}>{m.sub}</Text> : null}
        {m.body}
        {m.meta ? <Text style={[st.metaText, { color: c.ink }]}>{m.meta}</Text> : null}
        {m.primary ? (
          <View style={{ marginTop: 6, gap: 4 }}>
            <SkyButton label={m.primary.label} play disabled={lockNote != null} onPress={m.primary.onPress} />
            {lockNote ? <Text style={[st.small, { color: c.muted }]}>{lockNote}</Text> : null}
          </View>
        ) : null}
        {m.secondary ? (
          <Press onPress={m.secondary.onPress} accessibilityRole="button" style={st.textBtn}>
            <Text style={[st.smallBold, { color: c.link }]}>{m.secondary.label}</Text>
          </Press>
        ) : null}
      </View>
    );
  return (
    <View style={[st.today, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <View style={st.todayTop}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[st.eyebrow, { color: m.tone === 'warn' ? c.warn : c.link }]}>{m.eyebrow}</Text>
          <Text accessibilityRole="header" style={[st.todayTitle, { color: c.ink }]}>
            {m.title}
          </Text>
          {m.sub ? <Text style={[st.body, { color: c.muted }]}>{m.sub}</Text> : null}
        </View>
        <LinkObject pulse={pulse} tone={m.tone ?? 'normal'} c={c} />
      </View>
      {m.body}
      {m.meta ? <Text style={[st.metaText, { color: c.ink }]}>{m.meta}</Text> : null}
      {m.primary ? (
        <ActionButton icon="play" label={m.primary.label} onPress={tap(m.primary.onPress)} />
      ) : null}
      {m.secondary ? (
        <Press onPress={tap(m.secondary.onPress)} accessibilityRole="button" style={st.textBtn}>
          <Text style={[st.smallBold, { color: c.link }]}>{m.secondary.label}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 소프트 솔리드 연결 오브제 — 장식. 사용자가 누를 때만 셋이 0.4초씩(시작 시간차 포함 0.52초) 들썩이고, 동작 줄이기면 가만히 있다 */
function LinkObject({ pulse, tone, c }: { pulse: number; tone: 'normal' | 'warn' | 'done'; c: Palette }) {
  const reduced = useReducedMotion();
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const d = useSharedValue(0);
  useEffect(() => {
    if (!pulse || reduced) return;
    const hop = (delay: number) => withDelay(delay, withSequence(withTiming(-5, { duration: 160 }), withTiming(0, { duration: 240 })));
    a.set(hop(0));
    b.set(hop(60));
    d.set(hop(120));
  }, [pulse, reduced, a, b, d]);
  const sa = useAnimatedStyle(() => ({ transform: [{ translateY: a.get() }] }));
  const sb = useAnimatedStyle(() => ({ transform: [{ translateY: b.get() }] }));
  const sd = useAnimatedStyle(() => ({ transform: [{ translateY: d.get() }] }));
  const base = tone === 'warn' ? ['#fde68a', '#fcd34d', '#f59e0b'] : tone === 'done' ? ['#bbf7d0', '#86efac', '#34d399'] : ['#bfe0fb', '#8cc5f4', '#4f9fe3'];
  const cube = (style: object, color: string, size: number) => (
    <Animated.View style={[{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: color, boxShadow: '0 6px 12px -6px rgba(10,60,120,0.35), inset 0 2px 0 rgba(255,255,255,0.55)' }, style]} />
  );
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={st.link}>
      {cube(sa, base[0], 26)}
      {cube(sb, base[1], 30)}
      {cube(sd, base[2], 34)}
    </View>
  );
}

/* ----------------------------- 훈련 칸 ----------------------------- */

export function MechanicsTraining({
  data,
  fresh,
  reload,
  openGear,
  inline = false,
  openDetail,
  gearEditor = null,
  c,
}: {
  data: AppMechanicsProgramTab;
  fresh: boolean;
  reload: Reload;
  openGear: () => void;
  /** 트레이닝 탭 펼친 칸 — 구성 · 추천은 셋까지, 진도 · 드릴 찾기는 상세 화면에서 */
  inline?: boolean;
  /** 트레이닝 탭에서 상세(투구 레슨) 화면 열기 — 12회를 마친 날의 다음 훈련 고르기 */
  openDetail?: () => void;
  /** 트레이닝 탭 — 장비 줄 밑에 펼친 장비 고르기(있으면 펼침). 시트 대신 칸 안 */
  gearEditor?: ReactNode;
  c: Palette;
}) {
  const { program, session, doneToday, painFold } = data;
  const [unfolded, setUnfolded] = useState(false);
  const [detail, setDetail] = useState<AppSessionDrill | null>(null);
  const [respondOpen, setRespondOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [allDrills, setAllDrills] = useState(false);
  if (!program) return null;
  /* 받아 둔 값이 다른 날 것이면 오늘 시작 · 기록을 열지 않는다 — 새로 받은 뒤에 연다 */
  const stale = !fresh && data.today !== deviceDay();
  const level = program.level ? mechanicsLevel(program.level) : null;
  const rx = program.focus && !program.focus.finished ? program.focus : null;
  const skill = rx?.skill ?? null;
  const done = new Set(doneToday);
  const folding = painFold != null && !(unfolded && painFold.canUnfold);
  const anyway = painFold != null && unfolded && painFold.canUnfold;
  const { open, folded } = foldSession(session, folding ? painFold : null);
  const savedNow = open.filter((d) => done.has(d.guideId)).length;
  const firstLeft = open.find((d) => !done.has(d.guideId)) ?? null;
  const { label } = labelOf(program.focus, program.level, program.index);
  const pending = skill?.elements.find((e) => e.evidenceId && e.canRespond && !e.finished && (e.response == null || e.response === 'unknown')) ?? null;
  const startHref = mechanicsStartHref(anyway);
  const completed12 = program.week == null && !rx;
  /* 지금 세션인가 · 오늘을 마친 뒤 열지 않은 다음 세션인가 — 웹과 같은 판정(완료 확인을 기다리는 세션 · 이미 연 세션은 지금 세션) */
  const phase = sessionPhase({ finishedToday: program.finishedToday, canFinalize: program.canFinalize, activeAttempt: program.activeAttempt });
  /*
   * 추천 요약(MECHANICS-REC-CHRISTMAS r1 → r2) — 3D 처방 칸으로 들어온 드릴만 그 처방의 드릴로, 빠졌으면 까닭과 함께 일반 드릴로.
   * 받아 둔 어제 값 · 12회 마침이면 안 그린다
   */
  const summary =
    stale || completed12
      ? null
      : recommendationSummary({ focus: program.focus, level: program.level, items: open, folded, omissions: program.omissions ?? [], phase });
  /* 단계 진행 처방의 다음 할 일 하나 — 안전 · 완료 확인이 먼저(진행 규칙 그대로) */
  const step = stale || completed12 ? null : nextSkillStep({ focus: program.focus, canFinalize: program.canFinalize, safetyReason: painFold?.reason ?? null, omissions: program.omissions ?? [] });
  /* 장비 때문에 빠진 칸이 모두 검토 대체 드릴로 채울 수 있을 때만 '대체 드릴로 하기'(하나라도 못 채우면 시작해도 막힌다) */
  const omissions = program.omissions ?? [];
  const offers = omissions.flatMap((o) => (o.alternative ? [{ ...o.alternative, forTitle: o.title }] : []));
  const canSwap = offers.length > 0 && offers.length === omissions.length;

  let m: CardModel;
  if (stale)
    m = {
      eyebrow: data.today ? `${dayText(data.today)} 기준` : '이전에 불러온 내용',
      title: '어제 불러온 내용이에요',
      sub: '오늘 훈련을 시작하기 전에 최신 상태를 확인해 주세요.',
      meta: `${label} · 오늘 장비 · 수행 · 훈련 가능 여부 확인 전`,
      tone: 'warn',
      primary: { label: '새로고침', onPress: () => void reload() },
    };
  else if (completed12)
    m =
      inline && openDetail
        ? { eyebrow: `${level?.name ?? ''} 연습`, title: `${SESSIONS_PER_LEVEL}회 연습을 마쳤어요`, tone: 'done', secondary: { label: '다음 훈련 고르기 ›', onPress: openDetail } }
        : { eyebrow: `${level?.name ?? ''} 연습`, title: `${SESSIONS_PER_LEVEL}회 연습을 마쳤어요`, sub: '다음 훈련은 아래에서 내용을 확인하고 직접 골라요.', tone: 'done' };
  else if (program.canFinalize)
    m = {
      eyebrow: '마무리 확인',
      title: '세션 완료를 확인해 주세요',
      sub: '수행 기록은 이미 남아 있어요. 다시 수행하지 않고 세션 마무리 상태만 확인해요.',
      meta: `필수 드릴 ${session.filter((d) => d.required !== false && done.has(d.guideId)).length}개 기록 저장됨`,
      tone: 'warn',
      primary: { label: '세션 완료 확인', onPress: () => go('/mechanics') },
    };
  else if (program.blockers.length > 0)
    m = {
      eyebrow: '구성 확인',
      title: '장비를 확인해 주세요',
      body: (
        <View style={{ gap: 4 }}>
          {program.blockers.map((b) => (
            <Text key={b} style={[st.body, { color: c.ink }]}>
              · {b}
            </Text>
          ))}
          {canSwap
            ? offers.map((o) => (
                <Text key={o.pairId} style={[st.small, { color: c.muted }]}>
                  같은 목표로 검토한 대체 · {o.forTitle} 대신 {o.title} · {o.tool}
                </Text>
              ))
            : null}
        </View>
      ),
      tone: 'warn',
      primary: { label: '장비 확인', onPress: openGear },
      secondary: canSwap
        ? { label: '대체 드릴로 하기', onPress: () => go(`/mechanics?alt=${encodeURIComponent(offers.map((o) => o.pairId).join(','))}`) }
        : null,
    };
  else if (painFold && folding)
    m =
      open.length === 0
        ? { eyebrow: '오늘 훈련', title: '오늘은 던지기 드릴을 쉬어요', sub: painFold.reason, tone: 'warn', primary: null }
        : open.every((d) => done.has(d.guideId))
          ? { eyebrow: '오늘 훈련', title: '할 수 있는 드릴은 마쳤어요', sub: MECHANICS_FOLD_TEXT.openDone, tone: 'done' }
          : {
              eyebrow: '오늘 훈련',
              title: '던지지 않는 드릴만 해요',
              sub: painFold.reason,
              meta: `가능한 드릴 ${open.length}개 · 던지기 제외`,
              tone: 'warn',
              primary: { label: savedNow > 0 ? '이어하기' : MECHANICS_FOLD_BUTTONS.openOnly, onPress: () => go('/mechanics') },
            };
  else if (pending && savedNow === 0)
    m = {
      eyebrow: '지난 훈련 확인',
      title: '다음 날 반응을 남겨 주세요',
      sub: `${focusPointLabel(pending.element)} · ${pending.stage} 단계`,
      primary: { label: '반응 확인', onPress: () => setRespondOpen(true) },
      secondary: { label: '오늘 훈련 시작하기', onPress: () => go(startHref) },
    };
  else if (phase === 'next')
    m = {
      eyebrow: dayText(program.lastFinish?.on ?? data.today),
      title: '오늘 훈련 끝',
      sub: program.lastFinish?.label ?? null,
      meta: program.lastFinish ? `${program.lastFinish.saved}개 드릴 수행 · 기록 저장됨` : '기록 저장됨',
      tone: 'done',
      primary: program.lastFinish
        ? {
            label: '수행 기록 보기',
            onPress: () => {
              const date = program.lastFinish!.on;
              leaveTo(recordsHref({ date, category: 'training', recordId: `drill:${date}` }));
            },
          }
        : null,
    };
  else if (savedNow > 0)
    m = {
      eyebrow: skill ? '3D 분석 기반 훈련' : '오늘 훈련',
      title: label,
      sub: firstLeft ? `다음 · ${firstLeft.title}` : null,
      meta: `${savedNow} / ${open.length}개 수행 · 진행 중`,
      primary: { label: '이어하기', onPress: () => go(startHref) },
    };
  else if (skill)
    m = {
      eyebrow: '3D 분석 기반 훈련',
      title: label.replace(/^3D 연계 · /, ''),
      sub: rx?.cue ? `동작 목표 · ${rx.cue}` : null,
      meta: `${open.length}개 드릴 · 동작 익히기`,
      primary: { label: '시작하기', onPress: () => go(startHref) },
    };
  else
    m = {
      eyebrow: rx ? '3D 리포트 처방' : '오늘 훈련',
      title: label,
      sub: level?.line ?? null,
      meta: `${open.length}개 드릴 · 준비`,
      primary: { label: anyway ? MECHANICS_FOLD_BUTTONS.anyway : '시작하기', onPress: () => go(startHref) },
    };

  const listTitle = phase === 'next' ? '다음 훈련' : '훈련 구성';
  /* 트레이닝 탭 안에서는 추천 · 구성을 셋까지(남은 수는 눌러 모두) — 실제 배정 순서 그대로, 다른 드릴로 바꾸지 않는다 */
  /*
   * 트레이닝 탭 안(inline) — 추천 드릴은 밑 구성 목록(셋까지)과 같은 드릴이라 한 번만, 제목 · 까닭도 위 카드와 같으면 한 번만(R2).
   * 실제 배정 순서 그대로 — 다른 드릴로 바꾸지 않는다. 다음 할 일 · 안전 · 막힘 · 알림은 그대로 둔다
   */
  const sumDrills = summary ? (inline ? { shown: [], rest: 0 } : { shown: summary.drills, rest: 0 }) : null;
  const shownDrills = inline && !allDrills ? previewOf(open, 3) : { shown: open, rest: 0 };
  const sumEyebrow = summary && !(inline && summary.eyebrow === m.eyebrow) ? summary.eyebrow : null;
  const sumFocus = summary && !(inline && (summary.focusLabel === m.title || m.title.includes(summary.focusLabel))) ? summary.focusLabel : null;
  const sumReason = summary && !(inline && summary.reason === m.sub) ? summary.reason : null;
  const sumShown = summary && (sumEyebrow || sumFocus || sumReason || !inline);
  /* 펼친 장비 고르기를 저장하기 전에는 시작하지 않는다(장비 확인 단추 자체는 그대로) */
  const lockNote = inline && gearEditor && m.primary && m.primary.onPress !== openGear ? '장비 저장 후 시작 가능' : null;
  return (
    <View style={{ gap: inline ? 12 : 14 }}>
      <TodayCard m={m} c={c} inline={inline} lockNote={lockNote} />

      {sumShown || step ? (
        <View style={[inline ? st.inlineBox : st.card, inline ? { backgroundColor: c.page } : { backgroundColor: c.card, boxShadow: c.float }, { gap: 6 }]}>
          {summary && sumShown ? (
            <>
              {sumEyebrow ? <Text style={[st.smallBold, { color: c.link }]}>{sumEyebrow}</Text> : null}
              {sumFocus ? (
                <Text accessibilityRole="header" style={[st.bodyBold, { color: c.ink }]}>
                  {sumFocus}
                </Text>
              ) : null}
              {sumReason ? <Text style={[st.body, { color: c.ink }]}>{sumReason}</Text> : null}
              <View style={{ gap: 2 }}>
                {(sumDrills?.shown ?? []).map((d, i) => (
                  <Press key={d.guideId} onPress={() => setDetail(d)} accessibilityRole="button" accessibilityHint="드릴 상세를 열어요" style={st.textBtn}>
                    <Text style={[st.smallBold, { color: c.ink }]}>
                      {i + 1}. {d.title}
                    </Text>
                  </Press>
                ))}
                {!inline && summary.more > 0 ? <Text style={[st.small, { color: c.muted }]}>그 밖 {summary.more}개는 아래 목록에 있어요</Text> : null}
              </View>
            </>
          ) : null}
          {step ? (
            <Text style={[st.smallBold, { color: step.kind === 'safety' ? c.warn : c.ink }]}>
              <Text style={{ color: c.link }}>다음 할 일 · </Text>
              {step.label ? `${step.label} · ` : ''}
              {step.text}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* 오늘 장비 한 줄 — 바꾸기는 시트에서(실제 저장은 그대로) */}
      <Press
        onPress={openGear}
        disabled={stale}
        accessibilityRole="button"
        accessibilityHint="오늘 사용할 장비를 바꿔요"
        accessibilityState={inline ? { expanded: gearEditor != null, disabled: stale } : undefined}
        style={st.gear}
      >
        <SymbolView name="slider.horizontal.3" size={16} tintColor={c.muted} />
        <View style={{ flex: 1 }}>
          <Text style={[st.small, { color: c.muted }]}>오늘 사용 장비</Text>
          <Text style={[st.smallBold, { color: c.ink }]}>{lessonEquipment(program.equipment).join(' · ')}</Text>
        </View>
        <Text style={[st.smallBold, { color: stale ? c.muted : c.link }]}>{inline && gearEditor ? '접기' : '변경'}</Text>
      </Press>
      {/* 트레이닝 탭 — 장비 고르기는 시트 대신 이 줄 밑에서 펼친다 */}
      {inline && gearEditor && !stale ? gearEditor : null}

      {inline ? null : <FindDrillsRow gear={program.equipment} level={program.level ?? null} c={c} />}

      {!completed12 && !stale && open.length + folded.length > 0 ? (
        <View style={{ gap: 8 }}>
          <View style={st.between}>
            <Text accessibilityRole="header" style={[st.section, { color: c.ink }]}>
              {listTitle}
            </Text>
            <Text style={[st.small, { color: c.muted }]}>{open.length}개</Text>
          </View>
          <View style={[st.list, inline ? { backgroundColor: c.page } : { backgroundColor: c.card, boxShadow: c.float }]}>
            {shownDrills.shown.map((d, i) => {
              const saved = done.has(d.guideId) && phase !== 'next';
              return (
                <Press
                  key={d.guideId}
                  onPress={() => setDetail(d)}
                  accessibilityRole="button"
                  accessibilityHint="드릴 상세를 열어요"
                  style={[st.drill, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
                >
                  <View style={[st.num, { backgroundColor: saved ? c.sky : c.skyTint }]}>
                    {saved ? <SymbolView name="checkmark" size={11} weight="bold" tintColor={c.onAction} /> : <Text style={[st.smallBold, { color: c.link }]}>{i + 1}</Text>}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[st.drillTitle, { color: c.ink }]}>{d.title}</Text>
                    <Text style={[st.small, { color: c.muted }]}>
                      {doseLabel(d.dose)}
                      {d.required === false ? ' · 선택' : ''}
                      {saved ? ' · 저장됨' : ''}
                      {anyway && isArmLoaded(d.category) ? ` · ${MECHANICS_FOLD_TEXT.loadedTag}` : ''}
                    </Text>
                  </View>
                  <SymbolView name="chevron.right" size={12} tintColor={c.muted} />
                </Press>
              );
            })}
          </View>
          {inline && (shownDrills.rest > 0 || allDrills) ? (
            <Press onPress={() => setAllDrills((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: allDrills }} style={st.textBtn}>
              <Text style={[st.smallBold, { color: c.link }]}>{allDrills ? '접기' : `외 ${shownDrills.rest}개 모두 보기`}</Text>
            </Press>
          ) : null}
          {folding && folded.length > 0 ? (
            <View style={[st.foldBox, { borderColor: c.line }]}>
              <Text style={[st.small, { color: c.muted, flex: 1 }]}>
                던지기 드릴 {folded.length}개는 구성에서 제외했어요 · {folded.map((f) => f.title).join(' · ')}
              </Text>
              {painFold?.canUnfold ? (
                <Press onPress={() => setUnfolded(true)} accessibilityRole="button" style={[st.chip, { backgroundColor: c.chip }]}>
                  <Text style={[st.smallBold, { color: c.ink }]}>{MECHANICS_FOLD_BUTTONS.unfold}</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {anyway && painFold ? (
            <View style={[st.foldBox, { borderColor: c.warnLine, backgroundColor: c.warnBg }]}>
              <Text style={[st.smallBold, { color: c.warn, flex: 1 }]}>{MECHANICS_FOLD_TEXT.anyway(painFold.label)}</Text>
              <Press onPress={() => setUnfolded(false)} accessibilityRole="button" style={st.textBtn}>
                <Text style={[st.smallBold, { color: c.warn }]}>{MECHANICS_FOLD_BUTTONS.refold}</Text>
              </Press>
            </View>
          ) : null}
          {listTitle === '다음 훈련' && open.length > 0 ? (
            <Press onPress={() => go(startHref)} accessibilityRole="button" style={st.textBtn}>
              <Text style={[st.smallBold, { color: c.link }]}>다음 훈련 시작하기</Text>
            </Press>
          ) : null}
        </View>
      ) : null}

      {/* 진도 — 3D 연계는 학습 단계(기초 · 연결 · 통합), 수준 연습은 12회 순서. 하나로 합치지 않는다 */}
      {inline ? null : skill ? (
        <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          {skill.elements.map((e) => (
            <View key={e.fault} style={{ gap: 8 }}>
              <Text style={[st.bodyBold, { color: c.ink }]}>{focusPointLabel(e.element)} 학습 단계</Text>
              <View style={st.stages} accessibilityLabel={`${focusPointLabel(e.element)} 지금 ${e.stage} 단계${e.finished ? ', 자가 확인 완료' : ''}`}>
                {SKILL_STAGES.map((sg) => {
                  const on = sg === e.stage;
                  return (
                    <View key={sg} style={[st.stage, { backgroundColor: on ? c.skyTint : c.chip, borderColor: on ? c.action : 'transparent' }]}>
                      <Text style={[st.smallBold, { color: on ? c.link : c.muted }]}>{sg}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
          <Text style={[st.small, { color: c.muted }]}>자가 확인 기준 · 3D 측정 결과와 구분해요.</Text>
        </View>
      ) : level && !rx ? (
        <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          <View style={st.between}>
            <Text style={[st.bodyBold, { color: c.ink }]}>{level.name} 연습 순서</Text>
            <Text style={[st.small, { color: c.muted }]} accessibilityLabel={`${program.total}회 중 ${program.index}회 완료`}>
              <Text style={{ color: c.ink, fontWeight: '700' }}>{program.index}</Text> / {program.total}회
            </Text>
          </View>
          <View style={st.segments}>
            {Array.from({ length: program.total }, (_, i) => (
              <View key={i} style={[st.segment, { backgroundColor: i < program.index ? c.sky : i === program.index ? c.sky + '55' : c.chip }]} />
            ))}
          </View>
          <View style={st.between}>
            <Text style={[st.small, { color: c.muted }]}>완료한 연습 횟수</Text>
            <Press onPress={() => setProgressOpen(true)} accessibilityRole="button" style={st.textBtn}>
              <Text style={[st.smallBold, { color: c.link }]}>진행 보기</Text>
            </Press>
          </View>
        </View>
      ) : null}

      {detail ? <DrillDetailSheet drill={detail} onClose={() => setDetail(null)} c={c} /> : null}
      {respondOpen && pending && skill ? (
        <RespondSheet runId={skill.id} element={pending} reload={reload} onClose={() => setRespondOpen(false)} c={c} />
      ) : null}
      {progressOpen && level ? (
        <Sheet fit open onClose={() => setProgressOpen(false)} title={`${level.name} 연습 순서`} c={c}>
          <View style={{ gap: 10 }}>
            <Text style={[st.body, { color: c.ink }]}>12회 연습 순서예요. 주간 의무 횟수나 실력 점수가 아니에요.</Text>
            <Text style={[st.body, { color: c.muted }]}>{level.what}</Text>
            <Text style={[st.bodyBold, { color: c.ink }]}>
              {program.index}회 완료 · {Math.min(program.index + 1, program.total)}번째 훈련 차례
            </Text>
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

/** 드릴 상세 — 목표량 · 분류 · 장비 · 동작 목표 · 시범 영상(누를 때 하나만) · 자세 설명 · 즐겨찾기. 목표량은 실제 기록과 구분한다 */
function DrillDetailSheet({ drill: d, onClose, c }: { drill: AppSessionDrill; onClose: () => void; c: Palette }) {
  return (
    <Sheet fit open onClose={onClose} title={d.title} c={c}>
      <View style={{ gap: 12 }}>
        <View style={[st.between, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1, gap: 0 }}>
            {(
              [
                ['목표 수행량', doseLabel(d.dose)],
                ['분류', `${focusPointLabel(d.element)} · ${d.stage} · ${d.required === false ? '선택' : '필수'}`],
                ['장비', d.tool],
              ] as const
            ).map(([k, v]) => (
              <View key={k} style={[st.kv, { borderBottomColor: c.line }]}>
                <Text style={[st.body, { color: c.muted, flex: 1 }]}>{k}</Text>
                <Text style={[st.bodyBold, { color: c.ink, flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
              </View>
            ))}
          </View>
          <Star kind="drill" id={d.video.id} initial={d.video.favorite} title={d.title} c={c} />
        </View>
        {d.gearNote?.replaced ? (
          <Text style={[st.small, { color: c.muted }]}>
            ‘{d.gearNote.replaced}’에는 {d.gearNote.need}
            {josa(d.gearNote.need, '이/가')} 있어야 해서 같은 단계의 이 드릴로 바꿨어요.
          </Text>
        ) : null}
        {d.cue ? (
          <View style={[st.goal, { backgroundColor: c.skyTint }]}>
            <Text style={[st.smallBold, { color: c.link }]}>동작 목표</Text>
            <Text style={[st.bodyBold, { color: c.ink }]}>{d.cue}</Text>
          </View>
        ) : null}
        <ExerciseMedia compact path={d.video.videoPath} referenceVideoId={d.video.referenceVideoId} thumbUrl={d.video.thumbUrl} aspectRatio={d.video.aspectRatio} c={c} />
        <Description guideId={d.guideId} c={c} />
        <Text style={[st.small, { color: c.muted }]}>목표량은 안내예요. 실제 수행량은 드릴을 마친 뒤 직접 적어요.</Text>
      </View>
    </Sheet>
  );
}

/** 다음 날 반응 — 저장만 한다. 이것으로 학습 단계 · 난이도 · 훈련 횟수가 바뀌지 않는다(단계 전환은 3D 처방 카드의 따로 된 단추) */
function RespondSheet({
  runId,
  element,
  reload,
  onClose,
  c,
}: {
  runId: string;
  element: { evidenceId: string | null; element: string; stage: string; practiceOn: string | null };
  reload: Reload;
  onClose: () => void;
  c: Palette;
}) {
  const [pick, setPick] = useState<'clear' | 'pain' | 'unknown' | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!pick || pending || !element.evidenceId) return;
    setPending(true);
    setError(null);
    const r = await act<{ ok: true }>('mechanics.recordMechanicsNextDay', { runId, evidenceId: element.evidenceId, response: pick });
    setPending(false);
    if ('error' in r) return setError(r.error);
    void Haptics.selectionAsync();
    await reload();
    onClose();
  };
  return (
    <Sheet
      fit
      open
      onClose={onClose}
      title="다음 날 반응"
      description={`${element.practiceOn ? `${Number(element.practiceOn.slice(5, 7))}월 ${Number(element.practiceOn.slice(8, 10))}일 · ` : ''}${focusPointLabel(element.element)}`}
      c={c}
    >
      <View style={{ gap: 10 }}>
        <Text style={[st.body, { color: c.ink }]}>훈련 다음 날 반응을 남겨요.</Text>
        {(
          [
            { v: 'clear', label: '통증 없었어요' },
            { v: 'pain', label: '통증 있었어요' },
            { v: 'unknown', label: '아직 확인하지 못했어요' },
          ] as const
        ).map((x) => (
          <Press
            key={x.v}
            onPress={() => setPick(x.v)}
            accessibilityRole="radio"
            accessibilityState={{ checked: pick === x.v }}
            style={[st.option, { borderColor: pick === x.v ? c.action : c.line, backgroundColor: pick === x.v ? c.skyTint : c.card }]}
          >
            <Text style={[st.bodyBold, { color: pick === x.v ? c.link : c.ink }]}>{x.label}</Text>
          </Press>
        ))}
        <ActionButton label={pending ? '저장하는 중…' : '반응 저장'} onPress={() => void save()} disabled={!pick || pending} />
        <Text style={[st.small, { color: c.muted }]}>저장해도 다음 단계로 자동 전환되지 않아요.</Text>
        {error ? <Text style={[st.small, { color: c.danger }]}>{error}</Text> : null}
      </View>
    </Sheet>
  );
}

/* ----------------------------- 미시작 · 난이도 ----------------------------- */

/** 미시작 — 난이도는 고르고 확인해야 등록된다(저절로 고르거나 등록하지 않는다) */
export function MechanicsStart({
  reload,
  fresh,
  inline = false,
  onStarted,
  initialPick = null,
  onPickClosed,
  c,
}: {
  reload: Reload;
  fresh: boolean;
  /** 트레이닝 탭 펼친 칸 — 드릴 찾기 줄은 상세 화면에서 */
  inline?: boolean;
  /** 난이도를 고르고 등록한 뒤(트레이닝 탭은 이어서 오늘 장비를 고른다) */
  onStarted?: () => void;
  /** 수준 카드에서 고른 수준(R6) — 고르기 창을 그 수준이 선택된 채 연다(등록은 단추를 눌러야) */
  initialPick?: LevelKey | null;
  /** 고르기 창이 닫혔다(등록했든 아니든) */
  onPickClosed?: () => void;
  c: Palette;
}) {
  const [open, setOpen] = useState(!!initialPick);
  return (
    <>
      <TodayCard
        inline={inline}
        m={{
          eyebrow: '처음 시작',
          title: '어디서 시작할까요?',
          sub: '나에게 맞는 난이도를 골라요. 오늘 던지는 양과 세기는 투구 계획을 따라요.',
          primary: fresh && !(open && inline) ? { label: '난이도 고르기', onPress: () => setOpen(true) } : null,
          meta: fresh ? null : '최신 상태를 확인한 뒤 고를 수 있어요.',
        }}
        c={c}
      />
      {inline ? null : <FindDrillsRow gear={null} level={null} c={c} />}
      {/* 트레이닝 탭 안에서는 시트 없이 칸 안에서 고른다(이어지는 장비 고르기도 칸 안 — 창 둘이 겹치지 않게) */}
      {open && inline && fresh ? <InlineLevelPick reload={reload} onStarted={onStarted} onCancel={() => setOpen(false)} c={c} /> : null}
      {open && !inline ? (
        <LevelPickSheet
          reload={reload}
          initialPick={initialPick ?? null}
          onClose={() => {
            setOpen(false);
            onPickClosed?.();
          }}
          c={c}
        />
      ) : null}
    </>
  );
}

/**
 * 목적 · 장비로 드릴 찾기(MECH 6ce496fc59) — 투구 드릴 목록의 찾기 보기를 연다. 오늘 장비 · 난이도는 처음 값으로만 넘긴다
 * (훈련 배정 · 필수 드릴 · 진도는 바꾸지 않는다).
 */
function FindDrillsRow({ gear, level, c }: { gear: readonly string[] | null; level: string | null; c: Palette }) {
  const open = () =>
    router.push({ pathname: '/library/mechanics', params: { view: 'pick', ...(gear ? { gear: gear.join(',') } : {}), ...(level ? { lv: level } : {}) } } as Href);
  return (
    <Press onPress={open} accessibilityRole="button" accessibilityHint="투구 드릴 목록 · 목적과 장비로 찾기" style={st.gear}>
      <SymbolView name="scope" size={16} tintColor={c.muted} />
      <View style={{ flex: 1 }}>
        <Text style={[st.small, { color: c.muted }]}>드릴 라이브러리</Text>
        <Text style={[st.smallBold, { color: c.ink }]}>목적·장비로 드릴 찾기</Text>
      </View>
      <Text style={[st.smallBold, { color: c.link }]}>열기</Text>
    </Press>
  );
}

/** 난이도 고르기 상태 · 등록(startMechanicsProgram — 난이도가 없을 때 처음 등록만) — 시트(상세 화면)와 펼친 칸(트레이닝 탭)이 같이 쓴다 */
function useLevelPick(reload: Reload, after: () => void, initial: LevelKey | null = null) {
  const [pick, setPick] = useState<LevelKey | null>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = pick ? mechanicsLevel(pick) : null;
  const start = async () => {
    if (!pick || pending) return;
    setPending(true);
    setError(null);
    const r = await act<{ ok: true }>('mechanics.startMechanicsProgram', pick);
    if ('error' in r) {
      setPending(false);
      return setError(r.error);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    after();
    await reload();
    setPending(false);
  };
  const label = pending ? '시작하는 중…' : chosen ? `${chosen.name}${josa(chosen.name, '으로/로')} 시작하기` : '난이도를 골라 주세요';
  return { pick, setPick, pending, error, start, label };
}

function LevelPickSheet({ reload, onClose, initialPick = null, c }: { reload: Reload; onClose: () => void; initialPick?: LevelKey | null; c: Palette }) {
  /* 상세 화면은 예전 차례 그대로 — 다시 받은 뒤 닫는다 */
  const p = useLevelPick(
    async () => {
      await reload();
      onClose();
    },
    () => undefined,
    initialPick
  );
  const { pick, setPick, pending, error } = p;
  return (
    <Sheet
      fit
      open
      onClose={onClose}
      title="난이도 고르기"
      description="학습 난이도를 골라요. 오늘 던지는 양 · 세기는 투구 계획을 따라요."
      c={c}
      footer={<ActionButton label={p.label} onPress={() => void p.start()} disabled={!pick || pending} />}
    >
      <LevelOptions pick={pick} setPick={setPick} error={error} c={c} />
    </Sheet>
  );
}

/**
 * 트레이닝 탭 펼친 칸의 난이도 고르기 — 시트 없이 칸 안에서(시트를 닫자마자 장비 시트를 띄우면 iOS 가 둘째 창을 못 띄우고 시작 단추까지 막혔다).
 * 등록하면 칸이 오늘 처방으로 바뀌고 이어서 오늘 장비 고르기가 펴진다(onStarted)
 */
function InlineLevelPick({ reload, onStarted, onCancel, c }: { reload: Reload; onStarted?: () => void; onCancel: () => void; c: Palette }) {
  const p = useLevelPick(reload, () => onStarted?.());
  return (
    <View style={{ gap: 10 }}>
      <LevelOptions pick={p.pick} setPick={p.setPick} error={p.error} c={c} />
      <SkyButton label={p.label} onPress={() => void p.start()} disabled={!p.pick || p.pending} busy={p.pending} />
      <Press onPress={onCancel} disabled={p.pending} accessibilityRole="button" style={st.textBtn}>
        <Text style={[st.smallBold, { color: c.muted }]}>닫기</Text>
      </Press>
    </View>
  );
}

function LevelOptions({ pick, setPick, error, c }: { pick: LevelKey | null; setPick: (k: LevelKey) => void; error: string | null; c: Palette }) {
  return (
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {MECHANICS_LEVELS.map((lv) => {
          const on = pick === lv.key;
          return (
            <Press
              key={lv.key}
              onPress={() => setPick(lv.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[st.option, { borderColor: on ? c.action : c.line, backgroundColor: on ? c.skyTint : c.card, gap: 4 }]}
            >
              <Text style={[st.bodyBold, { color: on ? c.link : c.ink }]}>{lv.name}</Text>
              <Text style={[st.small, { color: c.muted }]}>{lv.line}</Text>
              {on ? (
                <>
                  <Text style={[st.small, { color: c.ink }]}>{lv.who}</Text>
                  <Text style={[st.small, { color: c.muted }]}>{lv.what}</Text>
                </>
              ) : null}
            </Press>
          );
        })}
        {error ? <Text style={[st.small, { color: c.danger }]}>{error}</Text> : null}
      </View>
  );
}

/* ----------------------------- 관리 · 장비 ----------------------------- */

/** 관리(…) — 난이도 변경 · 이전 3D 훈련 · 처음부터 다시 하기. 바꾸면 진행이 어떻게 되는지 먼저 알리고 묻는다(기록은 지우지 않는다) */
export function ManageSheet({
  program,
  fresh,
  reload,
  onClose,
  initialView = 'menu',
  suggest = null,
  c,
}: {
  program: MechanicsProgramView | null;
  fresh: boolean;
  reload: Reload;
  onClose: () => void;
  /** 수준 카드에서 다른 수준을 고르고 왔다(R6) — 난이도 변경부터 연다(바꾸기는 그 창의 확인 그대로) */
  initialView?: 'menu' | 'level' | 'history';
  suggest?: LevelKey | null;
  c: Palette;
}) {
  const [view, setView] = useState<'menu' | 'level' | 'history'>(initialView);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () =>
    showAppAlert('처음부터 다시 할까요?', '난이도 고르기로 돌아가요. 지금까지 한 드릴 기록 · 투구 기록 · 완료 기록은 남아요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '처음부터',
        style: 'destructive',
        onPress: async () => {
          setPending(true);
          setError(null);
          const res = await act<{ ok: true }>('mechanics.resetMechanicsProgram');
          setPending(false);
          if ('error' in res) return setError(res.error);
          await reload();
          onClose();
        },
      },
    ]);
  const row = (label: string, onPress: () => void, disabled = false, danger = false) => (
    <Press key={label} onPress={onPress} disabled={disabled} accessibilityRole="button" style={[st.menuRow, { borderBottomColor: c.line, opacity: disabled ? 0.5 : 1 }]}>
      <Text style={[st.bodyBold, { color: danger ? c.danger : c.ink, flex: 1 }]}>{label}</Text>
      <SymbolView name="chevron.right" size={12} tintColor={c.muted} />
    </Press>
  );
  return (
    <Sheet fit open onClose={onClose} title={view === 'level' ? '난이도 변경' : view === 'history' ? '이전 3D 훈련' : '훈련 관리'} c={c}>
      {view === 'menu' ? (
        <View>
          {!fresh ? <Text style={[st.small, { color: c.muted, paddingBottom: 8 }]}>최신 상태를 확인한 뒤 바꿀 수 있어요.</Text> : null}
          {program?.level ? row('난이도 변경', () => setView('level'), !fresh) : null}
          {row('이전 3D 훈련', () => setView('history'))}
          {program?.level ? row(pending ? '되돌리는 중…' : '처음부터 다시 하기', reset, !fresh || pending, true) : null}
          {error ? <Text style={[st.small, { color: c.danger, paddingTop: 8 }]}>{error}</Text> : null}
        </View>
      ) : view === 'level' && program?.level ? (
        <View style={{ gap: 10 }}>
          {suggest && suggest !== program.level ? (
            <Text style={[st.smallBold, { color: c.ink }]}>{`${mechanicsLevel(suggest).name} 수준으로 바꾸려면 아래에서 선택합니다.`}</Text>
          ) : null}
          <Text style={[st.small, { color: c.muted }]}>
            {program.index > 0 ? `바꾸면 그 난이도의 1번째 훈련부터 시작해요. 지금까지 한 드릴 기록과 완료 기록은 남아요.` : '아직 마친 훈련이 없어요.'}
          </Text>
          <LevelPicker current={program.level} index={program.index} reload={reload} c={c} />
        </View>
      ) : (
        <FocusHistory history={program?.history ?? []} reload={reload} c={c} />
      )}
    </Sheet>
  );
}

/** 오늘 장비 바꾸기 — 실제 저장은 그대로(saveMechanicsEquipment). 진행 중 세션의 배정 · 필수는 바뀌지 않는다고 알린다 */
export function GearSheet({ program, reload, onClose, c }: { program: MechanicsProgramView; reload: Reload; onClose: () => void; c: Palette }) {
  return (
    <Sheet fit open onClose={onClose} title="오늘 사용할 장비" description="맨몸 · 야구공은 기본이에요. 추가로 사용할 장비를 골라요." c={c}>
      <View style={{ gap: 10 }}>
        {program.activeAttempt ? (
          <Text style={[st.small, { color: c.muted }]}>진행 중인 훈련의 드릴 구성과 필수 드릴은 그대로예요. 바뀐 장비는 다음 훈련부터 반영돼요.</Text>
        ) : null}
        <MechanicsEquipment
          key={program.equipment.join(',')}
          equipment={lessonEquipment(program.equipment)}
          reload={async () => {
            await reload();
            onClose();
          }}
          c={c}
        />
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  today: SURFACE.card,
  todayTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  eyebrow: { fontSize: 13, fontWeight: '700' },
  todayTitle: TYPE.hero,
  inlineTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  inlineBox: { borderRadius: 16, padding: 14 },
  metaText: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  link: { width: 84, height: 70, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 2 },
  textBtn: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 4 },
  gear: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  section: TYPE.section,
  list: { borderRadius: RADIUS.card, paddingHorizontal: SPACE.side },
  drill: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  drillTitle: { fontSize: 17, fontWeight: '700', lineHeight: 23 },
  num: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  foldBox: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { minHeight: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: 'center' },
  card: SURFACE.card,
  segments: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  stages: { flexDirection: 'row', gap: 6 },
  stage: { flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  kv: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  goal: { borderRadius: 16, padding: 14, gap: 4 },
  option: { minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
  menuRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  small: TYPE.sub,
  smallBold: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  body: TYPE.body,
  bodyBold: TYPE.card,
});
