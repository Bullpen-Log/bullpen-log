import { useId, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import type { ProgramRowCard, TrainingCard } from '@/lib/report/training-home-data';
import { ROUND_ICONS } from '@/lib/round-icons';
import { RADIUS, usePalette, withAlpha } from '~/lib/ui';
import { GlassFill, GLASS_SHADOW, GLASS_TEXT, SKY } from '~/shell/glass-fill';
import { HomeCardLight } from '~/shell/home-card-light';
import { LockCover } from '~/shell/locked';
import { Press } from '~/shell/press';
import { ringDraw } from './switch-state';
import { GRAD, KindIcon, type KindKey } from './today-start';

/**
 * 트레이닝 탭 암케어 · 메커니즘 두 줄 카드(2026-12-08 김민 시안) — 줄마다 링(오늘 할 것의 칸 · 마친 수) 안에 그림과 이름, 하는 중 · 마침이면
 * 이름 밑에 짧은 글('2 / 6 진행 중' · '완료'). 서버 status 는 읽어 주는 글에만 쓴다.
 * 줄 · 단추 모두 늘 그 앱 화면으로(2026-12-08 김민) — 시작 · 이어하기 · 체크인 · 완료 확인은 그 화면 안에서 한다.
 */
type Kind = 'armcare' | 'mechanics';
const TONE: Record<Kind, { name: string; glyph: [string, string]; pill: [string, string] }> = {
  armcare: { name: '암케어', glyph: ['#ddd6fe', '#8b5cf6'], pill: ['#9578e9', '#754dca'] },
  mechanics: { name: '투구 레슨', glyph: ['#c9e8c0', '#5ba354'], pill: ['#5ba354', '#397e33'] },
};

/* 힘준 팔 — Twemoji 1f4aa(© Twitter, Inc and other contributors, CC BY 4.0 — lib/site-info.ts ICON_CREDITS). 색을 빼고 면 · 테두리로만 그린다 */
const ARM = [
  'M12.804 22.277c-.057-.349-.124-.679-.206-.973-.62-2.223-1.14-3.164-.918-5.494.29-1.584.273-4.763 4.483-4.268 1.112.131 2.843.927 3.834.91.567-.01.98-1.157 1.017-1.539.051-.526-.865-1.42-1.248-1.554-.383-.134-2.012-.631-2.681-.824-1.039-.301-.985-1.705-1.051-2.205-.031-.235.084-.467.294-.591.21-.124.375-.008.579.125l.885.648c.497.426-.874 1.24-.503 1.376 0 0 1.755.659 2.507.796.412.075 1.834-1.529 1.917-2.47.065-.74-3.398-4.083-5.867-5.381-.868-.456-1.377-.721-1.949-.694-.683.032-.898.302-1.748 1.03C8.302 4.46 4.568 11.577 4.02 13.152c-2.246 6.461-2.597 9.865-2.677 11.788-.049.59-.076 1.177-.076 1.758.065 0-1 5 0 6s5.326 1 5.326 1c10 3.989 28.57 2.948 28.57-7.233 0-12.172-18.813-10.557-22.359-4.188z',
  'M15.977 9.36h3.789c.114-.191.147-.439.058-.673l-3.846-4.705V9.36z',
];
const ARM_CREASE =
  'M20.63 32.078c-3.16-.332-5.628-1.881-5.767-1.97-.465-.297-.601-.913-.305-1.379s.913-.603 1.38-.308c.04.025 4.003 2.492 7.846 1.467 2.125-.566 3.867-2.115 5.177-4.601.258-.49.866-.676 1.351-.419.488.257.676.862.419 1.351-1.585 3.006-3.754 4.893-6.447 5.606-1.257.332-2.502.374-3.654.253z';
/** 암케어 색 — 그림 그라데이션(glyph) · 단추(pill). 암케어 화면도 같은 색을 쓴다 */
export const ARMCARE_TONE = TONE.armcare;

/** 힘준 팔 그림 하나(링 없이) — 암케어 화면의 오늘 카드 · 내 루틴 줄 */
export function ArmGlyph({ size = 36 }: { size?: number }) {
  const id = `a${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [a, b] = TONE.armcare.glyph;
  const grad = `url(#${id})`;
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36" accessible={false}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor={b} />
        </LinearGradient>
      </Defs>
      <G fill={grad} fillOpacity={0.28} stroke={grad} strokeWidth={2.5} strokeLinejoin="round">
        {ARM.map((d) => (
          <Path key={d} d={d} />
        ))}
      </G>
      <Path d={ARM_CREASE} fill={grad} />
    </Svg>
  );
}

/* 투수 — 둥근 아이콘의 pitcher 테두리형(메카닉 · 투구 드릴과 같은 그림) */
const PITCHER = ROUND_ICONS.pitcher.outline;
const PITCHER_PATH = /d="([^"]+)"/.exec(PITCHER)?.[1] ?? '';
const [PCX, PCY, PR] = ['cx', 'cy', 'r'].map((k) => Number(new RegExp(`${k}="([\\d.]+)"`).exec(PITCHER)?.[1] ?? 0));

const R = 22;
const C = 27;
/** 링 칸 — 칸마다 호 하나(사이 틈). 칸이 하나면 원 */
const arc = (i: number, total: number) => {
  const gap = total <= 8 ? 12 : 7;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a0 = -90 + (i * 360) / total + gap / 2;
  const a1 = -90 + ((i + 1) * 360) / total - gap / 2;
  const p = (a: number) => `${(C + R * Math.cos(rad(a))).toFixed(2)} ${(C + R * Math.sin(rad(a))).toFixed(2)}`;
  return `M${p(a0)} A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
};

/**
 * 링 칸 그림(오늘 운동 · 암케어 · 투구 레슨 같이) — 빈 링 · 칸 · 아주 많으면 비율대로 이어진 호(switch-state ringDraw 가 정한다).
 * 그림만이다(읽어 주는 글은 부르는 쪽이 실제 수로)
 */
function RingTrack({ total, done, complete, grad }: { total: number; done: number; complete?: boolean; grad: string }) {
  const c = usePalette();
  const off = withAlpha(c.ink, 0.1);
  const d = ringDraw(total, done, complete);
  if (d.kind === 'empty') return <Circle cx={C} cy={C} r={R} fill="none" stroke={off} strokeWidth={5} />;
  if (d.kind === 'arc') {
    return (
      <>
        <Circle cx={C} cy={C} r={R} fill="none" stroke={off} strokeWidth={5} />
        {d.fraction > 0 ? (
          <Circle cx={C} cy={C} r={R} fill="none" stroke={grad} strokeWidth={5} strokeLinecap={d.fraction < 1 ? 'round' : 'butt'}
            strokeDasharray={[2 * Math.PI * R * d.fraction, 2 * Math.PI * R]} transform={`rotate(-90 ${C} ${C})`} />
        ) : null}
      </>
    );
  }
  if (d.total === 1) return <Circle cx={C} cy={C} r={R} fill="none" stroke={d.done >= 1 ? grad : off} strokeWidth={5} />;
  return Array.from({ length: d.total }, (_, i) => (
    <Path key={i} d={arc(i, d.total)} fill="none" stroke={i < d.done ? grad : off} strokeWidth={5} strokeLinecap="round" />
  ));
}

/**
 * 오늘 운동 링(펼치기 판 머리 줄) — 암케어 · 투구 레슨과 같은 54 링 안에 오늘 종류 그림(아령 · 번개 · 잎)과 그 색.
 * 칸 · 마친 수는 switch-state todayRingOf(종목 수 — 세트 아님)
 */
export function TodayRing({ k, total, done, complete }: { k: KindKey; total: number; done: number; complete: boolean }) {
  const id = `t${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [a, b] = GRAD[k];
  return (
    <View style={st.ringBox}>
      <Svg width={54} height={54} viewBox="0 0 54 54" accessible={false} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={a} />
            <Stop offset="1" stopColor={b} />
          </LinearGradient>
        </Defs>
        <RingTrack total={total} done={done} complete={complete} grad={`url(#${id})`} />
      </Svg>
      <KindIcon k={k} size={26} />
    </View>
  );
}

/** 암케어 · 투구 레슨 링(트레이닝 탭 펼치기 판 머리 줄도 같은 그림) */
export function Ring({ kind, total, done }: { kind: Kind; total: number; done: number }) {
  const id = `r${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [a, b] = TONE[kind].glyph;
  const grad = `url(#${id})`;
  return (
    <Svg width={54} height={54} viewBox="0 0 54 54" accessible={false}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor={b} />
        </LinearGradient>
      </Defs>
      <RingTrack total={total} done={done} grad={grad} />
      {kind === 'armcare' ? (
        <G transform="translate(16 16) scale(0.6111)">
          <G fill={grad} fillOpacity={0.28} stroke={grad} strokeWidth={2.5} strokeLinejoin="round">
            {ARM.map((d) => (
              <Path key={d} d={d} />
            ))}
          </G>
          <Path d={ARM_CREASE} fill={grad} />
        </G>
      ) : (
        <G transform="translate(12.6 12.6) scale(0.45)" fill={grad} fillOpacity={0.28} stroke={grad} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round">
          <Path d={PITCHER_PATH} />
          <Circle cx={PCX} cy={PCY} r={PR} />
        </G>
      )}
    </Svg>
  );
}

/** 줄 상태 — 이름 밑 짧은 글(하는 중 · 마침일 때만)과 단추 글 '시작하기' · '이어서 하기' · '열기' */
export function rowState(card: TrainingCard) {
  const row = card.row ?? null;
  const done = card.tone === 'done';
  const going = !done && row != null && row.done > 0 && row.done < row.total;
  return {
    row,
    done,
    note: done ? '완료' : going ? `${row.done} / ${row.total}${card.app === 'armcare' ? '세트' : ''} 진행 중` : null,
    label: done ? '열기' : going ? '이어서 하기' : '시작하기',
  };
}

/*
 * 단추를 줄 밑으로 내리는가(TRAINING-UX-ACCESS-01 R1 — 큰 글씨에서 못 박은 96 × 40 단추 밖으로 '이어서하기'가 넘쳤다).
 * 트레이닝 탭과 같은 기준(창 폭 < 360 · 글씨 ≥ 1.3 — training/tab.tsx · today-start.tsx)에, 실제 잰 줄 폭이 나란히 둘 만큼 안 되면(좁은 칸 · 나뉜 창) 내린다.
 * 나란히 둘 폭 어림: 링 · 사이 · 글 최소 · 단추(글 폭 + 좌우 여백, 최소 96) · 줄 여백 — 글 폭은 한 글자 = 글씨 크기로 넉넉히 잡는다.
 */
const SIDE = { padLeft: 12, padRight: 14, ring: 54, bodyGap: 13, rowGap: 10, textMin: 96, pillMin: 96, pillPad: 10, pillFont: 14 } as const;
export function partRowStacked(windowWidth: number, fontScale: number, rowWidth: number | null, label: string): boolean {
  if (windowWidth < 360 || fontScale >= 1.3) return true;
  if (rowWidth == null || !(rowWidth > 0)) return false;
  const s = Math.max(1, fontScale);
  const pill = Math.max(SIDE.pillMin, label.length * SIDE.pillFont * s + SIDE.pillPad * 2);
  return rowWidth < SIDE.padLeft + SIDE.ring + SIDE.bodyGap + SIDE.textMin * s + SIDE.rowGap + pill + SIDE.padRight;
}

/**
 * 단추 — 누르면 늘 그 앱 화면(할 일은 그 화면이 고른다). 폭 · 높이를 못 박지 않고 글에 맞춰 자란다(최소 96 × 40 — 기본 글씨에서는 예전 모양).
 * 내린 줄(stacked)에서는 줄 왼쪽 끝에 맞춘 넓은 단추(높이 ≥ 44), 글이 길면 줄을 바꾼다.
 */
/* 단추는 운동 단추와 같은 하늘(2026-12-12 — 보라 · 초록 단추가 채도를 키웠다). 앱 색은 그림 칸에만 */
function Pill({ name, label, stacked, onPress }: { name: string; label: string; stacked: boolean; onPress: () => void }) {
  const { top, bottom } = SKY;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${name} ${label}`}
      onPress={onPress}
      hitSlop={4}
      style={[stacked ? st.pillStacked : st.pill, { boxShadow: GLASS_SHADOW }]}
    >
      <GlassFill top={top} bottom={bottom} radius={stacked ? 22 : 20} />
      <Text style={[st.pillText, GLASS_TEXT]}>{label}</Text>
    </Press>
  );
}

function Row({ kind, card, first, stacked, onOpen }: { kind: Kind; card: TrainingCard; first: boolean; stacked: boolean; onOpen: () => void }) {
  const c = usePalette();
  const { row, done, note, label } = rowState(card);
  /* 이름 · 짧은 글은 말줄임 없이 — 큰 글씨면 줄을 바꾼다 */
  return (
    <View style={[st.row, stacked && st.rowStacked, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(c.ink, 0.1) }]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${TONE[kind].name}. ${card.status}${row ? `. ${row.total}개 중 ${row.done}개 마침` : ''}`}
        onPress={onOpen}
        style={stacked ? st.bodyStacked : st.body}
      >
        <Ring kind={kind} total={row?.total ?? 1} done={row ? row.done : done ? 1 : 0} />
        <View style={st.text}>
          <Text style={[st.name, { color: c.ink }]}>{TONE[kind].name}</Text>
          {note ? <Text style={[st.note, { color: done ? c.ok : TONE[kind].glyph[0] }]}>{note}</Text> : null}
        </View>
      </Press>
      <Pill name={TONE[kind].name} label={label} stacked={stacked} onPress={onOpen} />
    </View>
  );
}

/*
 * 근력 프로그램 줄(2026-12-14 김민 — 프로그램을 오늘 카드에서 빼 이 카드에 한 줄로, 진행 중일 때만). 링 칸은 세션(마친 수), 그림은 아령.
 * 단추: 오늘 차례면 '시작하기'(프로그램 세션), 하는 중이면 '이어서 하기', 그 밖은 '열기'(프로그램 상세).
 */
const PROGRAM_RING: [string, string] = ['#7dd3fc', SKY.bottom];
export const programRowLabel = (p: ProgramRowCard) => (p.state === 'go' ? '시작하기' : p.state === 'active' ? '이어서 하기' : '열기');

function ProgramRing({ total, done }: { total: number; done: number }) {
  const c = usePalette();
  const id = `p${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={st.ringBox}>
      <Svg width={54} height={54} viewBox="0 0 54 54" accessible={false} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={PROGRAM_RING[0]} />
            <Stop offset="1" stopColor={PROGRAM_RING[1]} />
          </LinearGradient>
        </Defs>
        {total > 8 ? (
          <>
            <Circle cx={C} cy={C} r={R} fill="none" stroke={withAlpha(c.ink, 0.1)} strokeWidth={5} />
            {done > 0 ? (
              <Circle cx={C} cy={C} r={R} fill="none" stroke={`url(#${id})`} strokeWidth={5}
                strokeDasharray={[2 * Math.PI * R * Math.min(done / total, 1), 2 * Math.PI * R]}
                transform={`rotate(-90 ${C} ${C})`} />
            ) : null}
          </>
        ) : total <= 1 ? (
          <Circle cx={C} cy={C} r={R} fill="none" stroke={done >= 1 ? `url(#${id})` : withAlpha(c.ink, 0.1)} strokeWidth={5} />
        ) : (
          Array.from({ length: total }, (_, i) => (
            <Path key={i} d={arc(i, total)} fill="none" stroke={i < done ? `url(#${id})` : withAlpha(c.ink, 0.1)} strokeWidth={5} strokeLinecap="round" />
          ))
        )}
      </Svg>
      <KindIcon k="w" size={24} />
    </View>
  );
}

function ProgramRow({ program: p, stacked, onOpen, onStart }: { program: ProgramRowCard; onStart?: () => void; stacked: boolean; onOpen: () => void }) {
  const c = usePalette();
  const label = programRowLabel(p);
  const noteColor = p.state === 'done' ? c.ok : p.state === 'go' || p.state === 'active' ? c.link : c.muted;
  return (
    <View style={[st.row, stacked && st.rowStacked]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`근력 프로그램 ${p.name}. ${p.note}. ${p.total}세션 중 ${p.completed}세션 마침`}
        onPress={onOpen}
        style={stacked ? st.bodyStacked : st.body}
      >
        <ProgramRing total={p.total} done={p.completed} />
        <View style={st.text}>
          <Text style={[st.name, { color: c.ink }]}>근력 프로그램</Text>
          <Text style={[st.note, { color: noteColor }]}>
            {p.name} · {p.note}
          </Text>
        </View>
      </Press>
      {onStart ? <Pill name={`${p.name} 운동`} label={label} stacked={stacked} onPress={onStart} /> : null}
    </View>
  );
}

export function PartRows({
  armcare,
  mechanics,
  program = null,
  lockArmcare,
  lockMechanics,
  onOpen,
  onProgram,
  programInCard,
}: {
  armcare: TrainingCard | null;
  mechanics: TrainingCard | null;
  /** 근력 프로그램 줄 — 진행 중일 때만(서버가 없으면 null) */
  program?: ProgramRowCard | null;
  lockArmcare: boolean;
  lockMechanics: boolean;
  onOpen: (kind: Kind) => void;
  programInCard?: boolean;
  onProgram?: (program: ProgramRowCard, start: boolean) => void;
}) {
  const c = usePalette();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  /* 실제 받은 카드 폭 — 재기 전(첫 장면)은 창 기준만 */
  const [rowWidth, setRowWidth] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setRowWidth((p) => (p === w ? p : w));
  };
  const rows = (
    [
      ['armcare', armcare, lockArmcare],
      ['mechanics', mechanics, lockMechanics],
    ] as const
  ).filter((r): r is readonly [Kind, TrainingCard, boolean] => r[1] != null);
  /* 두 줄은 같은 배치로 — 가장 긴 단추 글로 잰다 */
  const longest = [...rows.map(([, card]) => rowState(card).label), ...(program ? [programRowLabel(program)] : [])].reduce((a, b) => (b.length > a.length ? b : a), '');
  const stacked = partRowStacked(windowWidth, fontScale, rowWidth, longest);
  return (
    <View onLayout={onLayout} style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
      <HomeCardLight c={c} radius={RADIUS.card} leftEdge={false} />
      {program ? (
        <ProgramRow
          program={program}
          stacked={stacked}
          onOpen={() => onProgram?.(program, false)}
          onStart={!programInCard && (program.state === 'go' || program.state === 'active') ? () => onProgram?.(program, true) : undefined}
        />
      ) : null}
      {rows.map(([kind, card, locked], i) => (
        <LockCover key={kind} locked={locked} label={TONE[kind].name} radius={0}>
          <Row kind={kind} card={card} first={i === 0 && !program} stacked={stacked} onOpen={() => onOpen(kind)} />
        </LockCover>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingLeft: 12, paddingRight: 14 },
  /* 단추를 밑으로 — 세로 줄에서는 몸이 제 높이를 갖게 flex 기준(0)을 두지 않는다 */
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 13 },
  bodyStacked: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  ringBox: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  note: { fontSize: 13, fontWeight: '600' },
  pill: { minWidth: 96, minHeight: 40, paddingHorizontal: 10, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pillStacked: { alignSelf: 'flex-start', maxWidth: '100%', minWidth: 96, minHeight: 44, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pillText: { color: '#ffffff', fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
