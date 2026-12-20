import { type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MECHANICS_ELEMENTS, type MechanicsElement } from '@/lib/mechanics/elements';
import { MECHANICS_LEVELS } from '@/lib/mechanics/levels';
import type { AppMechanicsElementsTab, AppMechanicsProgramTab } from '@/lib/mechanics/home-load';
import { RADIUS, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { LockCover, LockedBlock } from '~/shell/locked';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { useOnTabActive } from '~/shell/tab-pager';
import { useScreenData } from '~/training/screen';
import { CompareMark, PitcherMark } from './dock-art';
import type { HomeProgram } from './today-card';

/**
 * 투구 탭(= 투구 레슨)의 화면 조각(2026-12-20 김민 확정 시안 15 · 16) — 홈의 도구 둘 · 스로잉 프로그램 · 드릴 영상, 가이드, 교정.
 * 글자는 다섯 단계(28 · 20 · 17 · 15 · 13)만. 프로그램 · 요소 상세 · 드릴은 이미 있는 화면(/training-mechanics · /library/mechanics)을 그대로 연다.
 */
const LESSON = '/training-mechanics';
const elementHref = (key: string) => `${LESSON}?tab=elements&el=${key}` as Href;

/**
 * 진행 중인 스로잉 프로그램(투구 레슨 화면과 같은 자료 · 같은 받아 둔 값 key) — 수준을 골랐고 12회가 안 끝났을 때만 값이 있다.
 * 잠긴 계정은 서버에 묻지 않는다(children 에 null).
 */
export function WithLessonProgram({ children }: { children: (program: HomeProgram | null) => React.ReactNode }) {
  const release = useRelease();
  return canOpen(LESSON, release) ? <Loaded>{children}</Loaded> : <>{children(null)}</>;
}
function Loaded({ children }: { children: (program: HomeProgram | null) => React.ReactNode }) {
  const state = useScreenData<AppMechanicsProgramTab | AppMechanicsElementsTab>('app-training-parts.loadAppMechanics', 'program', 'training-mechanics:program');
  const { load } = state;
  useOnTabActive(() => void load());
  const p = state.data && state.data.tab === 'program' ? (state.data as AppMechanicsProgramTab).program : null;
  const level = p?.level ? MECHANICS_LEVELS.find((l) => l.key === p.level) : null;
  const program = p && level && p.week != null ? { title: `${level.name} ${p.index + 1}회차`, done: p.index, total: p.total } : null;
  return <>{children(program)}</>;
}

/** 3D 동작 분석 · 영상 비교 — 같은 크기 두 단추. 잠긴 기능은 같은 자리에 잠긴 블럭(누르면 안내만) */
export function LessonTools({ compact = false }: { compact?: boolean }) {
  const c = usePalette();
  const release = useRelease();
  const h = compact ? 104 : 124;
  return (
    <View style={styles.pair}>
      <Press card accessibilityRole="button" accessibilityLabel="3D 동작 분석" onPress={() => pushOpen('/lab' as Href)} style={[styles.tool, { minHeight: h, backgroundColor: c.card, boxShadow: c.float }]}>
        <HomeCardLight c={c} radius={RADIUS.card} />
        <View style={styles.art}>
          <PitcherMark size={compact ? 64 : 76} />
        </View>
        <ToolLabel title="3D 동작 분석" c={c} />
      </Press>
      {canOpen('/pitch/compare', release) ? (
        <Press
          card
          accessibilityRole="button"
          accessibilityLabel="영상 비교"
          accessibilityHint="두 투구 영상을 같은 동작에 맞춰 함께 봐요"
          onPress={() => pushOpen({ pathname: '/pitch/compare' as Href as never, params: { new: '1', src: 'pitch' } })}
          style={[styles.tool, { minHeight: h, backgroundColor: c.card, boxShadow: c.float }]}
        >
          <HomeCardLight c={c} radius={RADIUS.card} />
          <View style={[styles.art, { top: 16, right: 16 }]}>
            <CompareMark size={compact ? 50 : 58} c={c} />
          </View>
          <ToolLabel title="영상 비교" c={c} />
        </Press>
      ) : (
        <LockedBlock icon="film" size={46} label="영상 비교" style={{ flex: 1, minHeight: h }} />
      )}
    </View>
  );
}
function ToolLabel({ title, c }: { title: string; c: Palette }) {
  return (
    <View style={styles.toolLabel}>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.h17, { color: c.ink, flexShrink: 1 }]}>
        {title}
      </Text>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </View>
  );
}

/** 스로잉 프로그램 — 수준 넷을 옆으로 넘기는 카드. 누르면 투구 레슨 화면(수준 고르기 · 오늘 훈련). 진행 중인 수준에는 '진행 중' */
export function ProgramRail({ active, compact = false }: { active: string | null; compact?: boolean }) {
  const c = usePalette();
  const release = useRelease();
  const locked = !canOpen(LESSON, release);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.head}>
        <Text style={[styles.h20, { color: c.ink }]}>스로잉 프로그램</Text>
        <Press accessibilityRole="button" accessibilityLabel="스로잉 프로그램 전체 보기" onPress={() => pushOpen(LESSON as Href)} style={styles.more}>
          <Text style={[styles.t15, { color: c.link }]}>{`전체 ${MECHANICS_LEVELS.length}`}</Text>
          <Icon name="chevron-right" size={14} color={c.link} />
        </Press>
      </View>
      <LockCover locked={locked} label="스로잉 프로그램" radius={RADIUS.card}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
          {MECHANICS_LEVELS.map((l) => (
            <Press
              key={l.key}
              card
              accessibilityRole="button"
              accessibilityLabel={`${l.name} 프로그램, ${l.line}${active === l.name ? ', 진행 중' : ''}`}
              onPress={() => pushOpen(LESSON as Href)}
              style={[styles.program, { minHeight: compact ? 124 : 148, backgroundColor: c.card, boxShadow: c.float }]}
            >
              <HomeCardLight c={c} radius={RADIUS.card} />
              {active === l.name ? (
                <View style={[styles.badge, { backgroundColor: withAlpha(c.link, 0.14) }]}>
                  <Text style={[styles.t13, { color: c.link }]}>진행 중</Text>
                </View>
              ) : null}
              <View style={{ gap: 4 }}>
                <Text style={[styles.h20, { color: c.ink }]}>{l.name}</Text>
                <Text lineBreakStrategyIOS="hangul-word" numberOfLines={2} style={[styles.t15, { color: c.muted }]}>
                  {l.line}
                </Text>
              </View>
            </Press>
          ))}
        </ScrollView>
      </LockCover>
    </View>
  );
}

/** 드릴 영상 — 트레이닝 탭에서 옮겨 온 줄(/library/mechanics) */
export function DrillRow() {
  const c = usePalette();
  const release = useRelease();
  return (
    <View style={[styles.rowCard, { backgroundColor: c.card, boxShadow: c.float }]}>
      <LockCover locked={!canOpen('/library/mechanics', release)} label="드릴 영상" radius={RADIUS.card}>
        <Press accessibilityRole="button" accessibilityLabel="드릴 영상" onPress={() => pushOpen('/library/mechanics' as Href)} style={styles.row}>
          <View style={[styles.rowIcon, { backgroundColor: withAlpha(c.link, 0.12) }]}>
            <Icon name="target" size={18} color={c.link} />
          </View>
          <Text style={[styles.h17, { color: c.ink, flex: 1 }]}>드릴 영상</Text>
          <Icon name="chevron-right" size={16} color={c.muted} />
        </Press>
      </LockCover>
    </View>
  );
}

/**
 * 가이드 — 투구를 여섯 단계로(lib/mechanics/elements.ts 차례 그대로). 줄을 누르면 그 단계가 펴지고, 설명 · 문제 · 드릴은 요소 상세 화면에서.
 * 단계별 가이드 영상은 아직 없다(만드는 중) — 영상이 생기면 맨 위에 재생 칸을 둔다.
 */
export function GuidePanel({ onProblems }: { onProblems: (key: string) => void }) {
  const c = usePalette();
  const [open, setOpen] = useState<string | null>(MECHANICS_ELEMENTS[0]?.key ?? null);
  return (
    <View style={[styles.list, { backgroundColor: c.card, boxShadow: c.float }]}>
      {MECHANICS_ELEMENTS.map((e, i) => {
        const on = open === e.key;
        return (
          <View key={e.key} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
            <Press
              accessibilityRole="button"
              accessibilityState={{ expanded: on }}
              accessibilityLabel={`${e.order}단계 ${e.name}`}
              onPress={() => setOpen(on ? null : e.key)}
              style={styles.step}
            >
              <View style={[styles.num, { backgroundColor: on ? c.link : withAlpha(c.ink, 0.07) }]}>
                <Text style={[styles.t15, { color: on ? c.page : c.muted, fontWeight: '600' }]}>{e.order}</Text>
              </View>
              <Text style={[on ? styles.h17 : styles.t17, { color: c.ink, flex: 1 }]}>{e.name}</Text>
              <Icon name={on ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
            </Press>
            {on ? (
              <View style={styles.stepBody}>
                <Text lineBreakStrategyIOS="hangul-word" style={[styles.t15, { color: c.muted }]}>
                  {e.line}
                </Text>
                <View style={styles.links}>
                  <Chip label={`문제 ${Math.min(3, e.faults.length)}`} onPress={() => onProblems(e.key)} c={c} />
                  <Chip label="자세히 · 드릴" onPress={() => pushOpen(elementHref(e.key))} c={c} />
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** 요소마다 흔한 문제 셋(칩에 쓰는 앞의 셋 · 첫 마침표까지 — elements.ts faults 주석) */
const faultsOf = (e: MechanicsElement) => e.faults.slice(0, 3).map((f) => f.split('.')[0].trim());

/**
 * 교정 — 내 문제를 고르면 그 단계의 해결 드릴 · 큐로(요소 상세 화면). 단계 칩으로 좁힌다(가이드의 '문제'에서 오면 그 단계가 골라져 있다).
 */
export function FixPanel({ step, onStep }: { step: string | null; onStep: (key: string | null) => void }) {
  const c = usePalette();
  /* 같은 문제가 두 단계에 걸쳐 있으면(투구판에서 펄쩍 뛰어나가요 — 드리프트 · 드롭) '전체'에는 앞 단계 것 한 줄만 */
  const rows = MECHANICS_ELEMENTS.filter((e) => !step || e.key === step)
    .flatMap((e) => faultsOf(e).map((text) => ({ e, text })))
    .filter((r, i, all) => all.findIndex((x) => x.text === r.text) === i);
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips}>
        <Chip label="전체" selected={!step} onPress={() => onStep(null)} c={c} />
        {MECHANICS_ELEMENTS.map((e) => (
          <Chip key={e.key} label={`${e.order} ${e.name}`} selected={step === e.key} onPress={() => onStep(step === e.key ? null : e.key)} c={c} />
        ))}
      </ScrollView>
      <View style={[styles.list, { backgroundColor: c.card, boxShadow: c.float }]}>
        {rows.map(({ e, text }, i) => (
          <Press
            key={`${e.key}:${text}`}
            accessibilityRole="button"
            accessibilityLabel={`${text}, ${e.order}단계 ${e.name}`}
            onPress={() => pushOpen(elementHref(e.key))}
            style={[styles.fix, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text lineBreakStrategyIOS="hangul-word" style={[styles.h17, { color: c.ink }]}>
                {text}
              </Text>
              <Text style={[styles.t13, { color: c.muted }]}>{`${e.order}단계 · ${e.name}`}</Text>
            </View>
            <Icon name="chevron-right" size={16} color={c.muted} />
          </Press>
        ))}
      </View>
    </View>
  );
}

function Chip({ label, selected = false, onPress, c }: { label: string; selected?: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? c.raised : c.chip }]}
    >
      <Text style={[styles.t15, { color: selected ? c.ink : c.muted, fontWeight: selected ? '600' : '400' }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  h20: { fontSize: 20, lineHeight: 25, fontWeight: '600', letterSpacing: -0.4 },
  h17: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  t17: { fontSize: 17, lineHeight: 22, fontWeight: '400', letterSpacing: -0.2 },
  t15: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  t13: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  pair: { flexDirection: 'row', gap: 12 },
  tool: { flex: 1, borderRadius: RADIUS.card, justifyContent: 'flex-end', overflow: 'hidden' },
  art: { position: 'absolute', top: 8, right: 10 },
  toolLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingLeft: 16, paddingRight: 12, paddingBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 44, paddingLeft: 12 },
  bleed: { marginHorizontal: -16 },
  rail: { paddingHorizontal: 16, gap: 12 },
  program: { width: 200, borderRadius: RADIUS.card, padding: 16, justifyContent: 'flex-end' },
  badge: { position: 'absolute', top: 14, left: 14, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 },
  rowCard: { borderRadius: RADIUS.card },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  rowIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  list: { borderRadius: RADIUS.card, paddingHorizontal: 16 },
  step: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepBody: { paddingLeft: 40, paddingBottom: 16, gap: 12 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  fix: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
});
