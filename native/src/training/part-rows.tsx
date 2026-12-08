import { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { TrainingCard } from '@/lib/report/training-home-data';
import { ROUND_ICONS } from '@/lib/round-icons';
import { RADIUS, usePalette, withAlpha } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { LockCover } from '~/shell/locked';
import { Press } from '~/shell/press';

/**
 * 트레이닝 탭 암케어 · 메커니즘 두 줄 카드(2026-12-08 김민 시안) — 줄마다 링(오늘 할 것의 칸 · 마친 수) 안에 그림과 이름, 하는 중 · 마침이면
 * 이름 밑에 짧은 글('2 / 6 진행 중' · '완료'). 서버 status 는 읽어 주는 글에만 쓴다.
 * 줄 · 단추 모두 늘 그 앱 화면으로(2026-12-08 김민) — 시작 · 이어하기 · 체크인 · 완료 확인은 그 화면 안에서 한다.
 */
type Kind = 'armcare' | 'mechanics';
const TONE: Record<Kind, { name: string; glyph: [string, string]; pill: [string, string] }> = {
  armcare: { name: '암케어', glyph: ['#ddd6fe', '#8b5cf6'], pill: ['#9578e9', '#754dca'] },
  mechanics: { name: '메커니즘', glyph: ['#c9e8c0', '#5ba354'], pill: ['#5ba354', '#397e33'] },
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

function Ring({ kind, total, done }: { kind: Kind; total: number; done: number }) {
  const c = usePalette();
  const id = `r${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [a, b] = TONE[kind].glyph;
  const off = withAlpha(c.ink, 0.1);
  const grad = `url(#${id})`;
  return (
    <Svg width={54} height={54} viewBox="0 0 54 54" accessible={false}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor={b} />
        </LinearGradient>
      </Defs>
      {total <= 1 ? (
        <Circle cx={C} cy={C} r={R} fill="none" stroke={done >= 1 ? grad : off} strokeWidth={5} />
      ) : (
        Array.from({ length: total }, (_, i) => (
          <Path key={i} d={arc(i, total)} fill="none" stroke={i < done ? grad : off} strokeWidth={5} strokeLinecap="round" />
        ))
      )}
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

/** 오른쪽 단추 — '시작하기' · 하는 중이면 '이어서하기' · 마쳤으면 '열기'. 누르면 늘 그 앱 화면(할 일은 그 화면이 고른다) */
function Pill({ kind, label, onPress }: { kind: Kind; label: string; onPress: () => void }) {
  const id = `p${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [top, bottom] = TONE[kind].pill;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${TONE[kind].name} ${label}`}
      onPress={onPress}
      hitSlop={4}
      style={[st.pill, { boxShadow: `inset 0 1px 0 rgba(255,255,255,0.25), 0 8px 18px -9px ${withAlpha(bottom, 0.8)}` }]}
    >
      <View style={[StyleSheet.absoluteFill, st.pillFill]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={top} />
              <Stop offset="1" stopColor={bottom} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </View>
      <Text style={st.pillText}>{label}</Text>
    </Press>
  );
}

function Row({ kind, card, first, onOpen }: { kind: Kind; card: TrainingCard; first: boolean; onOpen: () => void }) {
  const c = usePalette();
  const row = card.row ?? null;
  const done = card.tone === 'done';
  const going = !done && row != null && row.done > 0 && row.done < row.total;
  /* 이름 밑 짧은 글 — 하는 중 · 마침일 때만 */
  const note = done ? '완료' : going ? `${row.done} / ${row.total} 진행 중` : null;
  return (
    <View style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(c.ink, 0.1) }]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${TONE[kind].name}. ${card.status}${row ? `. ${row.total}개 중 ${row.done}개 마침` : ''}`}
        onPress={onOpen}
        style={st.body}
      >
        <Ring kind={kind} total={row?.total ?? 1} done={row ? row.done : done ? 1 : 0} />
        <View style={st.text}>
          <Text style={[st.name, { color: c.ink }]} numberOfLines={1}>
            {TONE[kind].name}
          </Text>
          {note ? (
            <Text style={[st.note, { color: done ? c.ok : TONE[kind].glyph[0] }]} numberOfLines={1}>
              {note}
            </Text>
          ) : null}
        </View>
      </Press>
      <Pill kind={kind} label={done ? '열기' : going ? '이어서하기' : '시작하기'} onPress={onOpen} />
    </View>
  );
}

export function PartRows({
  armcare,
  mechanics,
  lockArmcare,
  lockMechanics,
  onOpen,
}: {
  armcare: TrainingCard | null;
  mechanics: TrainingCard | null;
  lockArmcare: boolean;
  lockMechanics: boolean;
  onOpen: (kind: Kind) => void;
}) {
  const c = usePalette();
  const rows = (
    [
      ['armcare', armcare, lockArmcare],
      ['mechanics', mechanics, lockMechanics],
    ] as const
  ).filter((r): r is readonly [Kind, TrainingCard, boolean] => r[1] != null);
  return (
    <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
      <HomeCardLight c={c} radius={RADIUS.card} />
      {rows.map(([kind, card, locked], i) => (
        <LockCover key={kind} locked={locked} label={TONE[kind].name} radius={0}>
          <Row kind={kind} card={card} first={i === 0} onOpen={() => onOpen(kind)} />
        </LockCover>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingLeft: 12, paddingRight: 14 },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 13 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  note: { fontSize: 13, fontWeight: '600' },
  pill: { width: 96, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pillFill: { borderRadius: 20, overflow: 'hidden' },
  pillText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
});
