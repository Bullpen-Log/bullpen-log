import { Image } from 'expo-image';
import { type Href } from 'expo-router';
import { useRef } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { READABLE_WIDE } from '~/lib/layout';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { recordsHref } from '~/records/intent';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { LockCover } from '~/shell/locked';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useOnTabActive, useRetapTop } from '~/shell/tab-pager';
import { useScreenData } from '~/training/screen';
import { homeTraining, TRAINING_ALL, type HomeTraining, type LevelSource, type PlanSource, type TrainingCard } from './home-training';
import { useLastTraining } from './last-training';
import { LessonTools } from './lesson-panels';
import { PaneTitle, paneSide } from './pane';
import { PitchSeg } from './seg';
import { monthOf, useMonth } from './store';
import { PitchHomeCard, usePitchTodayState } from './today-card';

/**
 * 투구 홈(PITCH-FOUR-02-R1 2절) — 오늘 상태와 기록 → 투구 프로그램(진행 중인 훈련을 바로 이어 하기) → 3D 동작 분석 · 영상 비교.
 * 구속 측정 · ABS 는 싱커 홈에 있다. 기록 단추의 뜻 · 경고 · 오류 복구는 오늘 카드(today-card.tsx)의 것 그대로다.
 */
const TRAINING = '/training-mechanics';
const PHOTO = {
  mechanics: require('../../assets/home-highlights/mechanics.webp'),
  pitch: require('../../assets/home-actions/pitch.webp'),
};

export function PitchHomePane({ today, bottom, recordsTab, onWeb, onTab }: { today: string; bottom: number; recordsTab: boolean; onWeb: (href: string) => void; onTab: (href: string) => void }) {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const release = useRelease();
  const state = usePitchTodayState(today);
  const { logs, reload } = useMonth(monthOf(today));
  useOnTabActive(() => void reload());
  const scroll = useRef<ScrollViewInstance>(null);
  useRetapTop(() => scroll.current?.scrollTo({ y: 0, animated: true }));
  return (
    <ScrollView
      ref={scroll}
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[{ paddingTop: 12, paddingBottom: bottom + 24, paddingHorizontal: paneSide(width), gap: SPACE.gap }, READABLE_WIDE]}
    >
      <PaneTitle title="투구" />
      {recordsTab ? null : <PitchSeg value="/videos" onTab={onTab} />}
      <PitchHomeCard today={today} logs={logs} state={state} onRecords={() => onWeb(recordsHref({ date: today, category: 'pitch' }))} />
      {/* 잠긴 계정은 서버에 묻지 않는다 */}
      {canOpen(TRAINING, release) ? <Training today={today} c={c} /> : <TrainingView view={{ state: 'locked' }} onOpen={() => undefined} onRetry={() => undefined} c={c} />}
      <LessonTools />
    </ScrollView>
  );
}

function Training({ today, c }: { today: string; c: Palette }) {
  const level = useScreenData<LevelSource>('app-training-parts.loadAppMechanics', 'program', 'training-mechanics:program');
  const plan = useScreenData<PlanSource>('mechanics.loadThrowingPlan', '', 'throwing-plan');
  const last = useLastTraining();
  const load = () => {
    void level.load();
    void plan.load();
  };
  useOnTabActive(load);
  const view = homeTraining({
    locked: false,
    today,
    level: { data: level.data, failed: level.failed != null, fresh: level.fresh },
    plan: { data: plan.data, failed: plan.failed != null, fresh: plan.fresh },
    last,
  });
  /* 마지막에 연 훈련은 열린 화면이 스스로 적는다(last-training.ts) */
  const open = (card: TrainingCard) => pushOpen(card.href as Href);
  return <TrainingView view={view} onOpen={open} onRetry={load} c={c} />;
}

function TrainingView({ view, onOpen, onRetry, c }: { view: HomeTraining; onOpen: (card: TrainingCard) => void; onRetry: () => void; c: Palette }) {
  const all = () => pushOpen(TRAINING_ALL as Href);
  const hero = view.state === 'active' && (view.cards.length === 1 || view.lead) ? view.cards[0] : null;
  const rows = view.state === 'active' ? view.cards.filter((x) => x !== hero) : [];
  return (
    <View style={{ gap: 12, marginTop: SPACE.section - SPACE.gap }}>
      <View style={st.head}>
        <Text accessibilityRole="header" style={[TYPE.section, { flex: 1, color: c.ink }]}>
          투구 프로그램
        </Text>
        <Press accessibilityRole="button" accessibilityLabel="투구 프로그램 전체 보기" onPress={all} style={st.all}>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>전체</Text>
          <Icon name="chevron-right" size={14} color={c.link} />
        </Press>
      </View>
      {hero ? <Hero card={hero} onPress={() => onOpen(hero)} /> : null}
      {rows.map((card) => (
        <Press
          key={card.key}
          accessibilityRole="button"
          accessibilityLabel={`${card.title}, ${card.line}, 이어하기`}
          onPress={() => onOpen(card)}
          style={[st.row, { backgroundColor: c.card, boxShadow: c.float }]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>
              {card.title}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
              {card.line}
            </Text>
          </View>
          <Text style={[TYPE.buttonCompact, { color: c.link }]}>이어하기</Text>
        </Press>
      ))}
      {view.state === 'active' && view.partial ? <Retry text="진행 상태를 새로 불러오지 못했어요." onPress={onRetry} c={c} /> : null}
      {view.state === 'failed' ? <Retry text="진행 중인 훈련을 불러오지 못했어요." onPress={onRetry} c={c} /> : null}
      {view.state === 'loading' ? <View accessible accessibilityLabel="진행 중인 훈련을 확인하는 중" style={[st.hero, { backgroundColor: c.chip }]} /> : null}
      {view.state === 'none' ? (
        <View style={[st.none, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>
            {view.finished ? `${view.finished} 완료` : '진행 중인 프로그램이 없어요'}
          </Text>
          <ActionButton label={view.finished ? '다음 프로그램 고르기' : '프로그램 고르기'} tone="secondary" onPress={all} />
        </View>
      ) : null}
      {view.state === 'locked' ? (
        <LockCover locked label="투구 프로그램" radius={RADIUS.card}>
          <View style={[st.hero, { backgroundColor: c.card }]} />
        </LockCover>
      ) : null}
    </View>
  );
}

/** 사진 카드 한 장 — 싱커 홈 하이라이트와 같은 사진 · 어두운 바탕(라이트에서도 사진 위 글은 흰색) */
function Hero({ card, onPress }: { card: TrainingCard; onPress: () => void }) {
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= 1.35;
  return (
    <Press card testID="pitch-training" accessibilityRole="button" accessibilityLabel={`진행 중, ${card.title}, ${card.line}, 이어하기`} onPress={onPress} style={[st.hero, st.photo]}>
      {large ? null : <Image source={PHOTO[card.photo]} contentFit="cover" contentPosition="right" style={StyleSheet.absoluteFill} accessible={false} />}
      <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="pitch-hero" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#030908" stopOpacity={0.94} />
            <Stop offset="0.45" stopColor="#030908" stopOpacity={0.72} />
            <Stop offset="0.8" stopColor="#030908" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#pitch-hero)" />
      </Svg>
      <View style={[st.words, !large && { maxWidth: '62%' }]}>
        <Text style={[TYPE.sub, st.sub]}>진행 중</Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.section, st.white]}>
          {card.title}
        </Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, st.sub]}>
          {card.line}
        </Text>
        <View style={st.go}>
          <Text style={[TYPE.button, st.accent]}>이어하기</Text>
          <Icon name="chevron-right" size={16} color="#a9e3ff" />
        </View>
      </View>
    </Press>
  );
}

function Retry({ text, onPress, c }: { text: string; onPress: () => void; c: Palette }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${text} 다시 불러오기`} onPress={onPress} style={[st.row, { backgroundColor: c.chip }]}>
      <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { flex: 1, color: c.ink }]}>
        {text}
      </Text>
      <Text style={[TYPE.buttonCompact, { color: c.link }]}>다시 불러오기</Text>
    </Press>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', minHeight: CONTROL.compact },
  all: { minHeight: CONTROL.compact, flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 16 },
  hero: { minHeight: 176, borderRadius: RADIUS.card, overflow: 'hidden', justifyContent: 'center' },
  photo: { backgroundColor: '#030908' },
  words: { padding: 20, gap: 6 },
  white: { color: '#f4f9ff' },
  sub: { color: '#c5d2de' },
  accent: { color: '#a9e3ff' },
  go: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 },
  row: { minHeight: 64, borderRadius: RADIUS.card, paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  none: { borderRadius: RADIUS.card, padding: 20, gap: 14 },
});
