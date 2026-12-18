import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { RecordItem } from '@/lib/records/day-records';
import { sleepQualityWord } from '@/lib/checkin';
import type { SpeedUnit } from '@/lib/units';
import { RADIUS, SPACE, TYPE, withAlpha, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { SEGMENT_COLOR, TONE, Well, type GlyphName, type Tone } from './dash/parts';
import { tileLabel, tileView, type FeedDay, type FeedRecord, type Meter, type RowIcon } from './feed-model';

/**
 * 기록 탭 달력 아래 '그날'(2026-12-19 김민 확정 시안 9) — 컨디션 · 수면 띠와 기록마다 타일 하나.
 * 타일 = 그림 + 이름, 큰 숫자 하나, 한 줄, 게이지 하나. 두 칸 격자, 기록이 홀수면 마지막 타일이 가로로 길다. 누르면 상세 화면.
 * 숫자는 본문과 같은 글꼴(둥근 숫자 글꼴을 쓰지 않는다).
 */
const REST_TONE: Tone = ['#b6c2d2', '#7f8da3'];
export const KIND_ICON: Record<RowIcon, { name: GlyphName; tone: Tone; color: string }> = {
  pitch: { name: 'baseball', tone: TONE.sky, color: SEGMENT_COLOR.pitch },
  workout: { name: 'training', tone: TONE.white, color: SEGMENT_COLOR.workout },
  armcare: { name: 'arm', tone: TONE.care, color: SEGMENT_COLOR.armcare },
  drill: { name: 'pitcher', tone: TONE.green, color: '#7fc77a' },
  rest: { name: 'moon', tone: REST_TONE, color: '#8a97ab' },
};

type Checkin = Extract<RecordItem, { kind: 'checkin' }>;

export function DayPanel({ day, speedOf, flashId, onOpen, c }: {
  day: FeedDay;
  speedOf: (r: FeedRecord) => SpeedUnit | null;
  flashId: string | null;
  onOpen: (r: FeedRecord) => void;
  c: Palette;
}) {
  const rows = day.rows;
  const pairs: FeedRecord[][] = [];
  for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
  return (
    <View style={styles.panel}>
      {day.checkin ? <CheckinStrip checkin={day.checkin} c={c} /> : null}
      {rows.length === 0 && !day.checkin ? (
        <View style={[styles.card, styles.empty, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[TYPE.body, { color: c.muted }]}>기록 없음</Text>
        </View>
      ) : null}
      {pairs.map((pair) => (
        <View key={pair[0].id} style={styles.pair}>
          {pair.map((r) => <Tile key={r.id} record={r} speed={speedOf(r)} wide={pair.length === 1} flash={flashId === r.id} onPress={() => onOpen(r)} c={c} />)}
        </View>
      ))}
    </View>
  );
}

/** 컨디션 · 수면 띠 — 메모가 있으면 누르면 펼친다 */
function CheckinStrip({ checkin, c }: { checkin: Checkin; c: Palette }) {
  const [open, setOpen] = useState(false);
  const sleep = sleepQualityWord(checkin.sleepQuality);
  const condition = checkin.condition;
  const label = [condition != null ? `컨디션 ${condition}` : null, sleep ? `수면 ${sleep}` : null, checkin.note].filter(Boolean).join(', ');
  const body = (
    <View style={styles.strip}>
      {condition != null ? (
        <View style={styles.stripCell}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[TYPE.body, { color: c.muted }]}>컨디션</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.stripValue, { color: c.ink }]}>{condition}</Text>
          <View style={[styles.bar, styles.grow, { backgroundColor: withAlpha(c.ink, 0.1) }]}>
            <View style={[styles.barFill, { width: `${Math.max(0, Math.min(10, condition)) * 10}%`, backgroundColor: SEGMENT_COLOR.pitch }]} />
          </View>
        </View>
      ) : null}
      {sleep && checkin.sleepQuality != null ? (
        <View style={[styles.stripCell, condition != null && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[TYPE.body, { color: c.muted }]}>수면</Text>
          <Pips n={checkin.sleepQuality} of={5} color={SEGMENT_COLOR.armcare} c={c} />
        </View>
      ) : null}
    </View>
  );
  return (
    <View style={[styles.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      {checkin.note ? (
        <Press accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={label} onPress={() => setOpen(!open)}>{body}</Press>
      ) : (
        <View accessible accessibilityLabel={label}>{body}</View>
      )}
      {open && checkin.note ? (
        <Text style={[TYPE.body, styles.note, { color: c.ink, borderTopColor: c.line }]}>{checkin.note}</Text>
      ) : null}
    </View>
  );
}

export function Pips({ n, of, color, size = 9, c }: { n: number; of: number; color: string; size?: number; c: Palette }) {
  return (
    <View accessible={false} style={styles.pips}>
      {Array.from({ length: of }, (_, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: i < n ? color : withAlpha(c.ink, 0.12) }} />
      ))}
    </View>
  );
}

function MeterLine({ meter, color, c }: { meter: Meter; color: string; c: Palette }) {
  return (
    <View style={styles.meter}>
      <View style={styles.meterCap}>
        <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, styles.grow, { color: c.muted }]}>{meter.label}</Text>
        <Text maxFontSizeMultiplier={1.3} style={[TYPE.sub, styles.strong, styles.tabular, { color: c.ink }]}>{meter.text}</Text>
      </View>
      {meter.steps ? (
        <View style={styles.segs}>
          {Array.from({ length: meter.steps }, (_, i) => (
            <View key={i} style={[styles.bar, styles.grow, { backgroundColor: i < Math.round(meter.fill * meter.steps!) ? color : withAlpha(c.ink, 0.1) }]} />
          ))}
        </View>
      ) : (
        <View style={[styles.bar, { backgroundColor: withAlpha(c.ink, 0.1) }]}>
          <View style={[styles.barFill, { width: `${meter.fill * 100}%`, backgroundColor: color }]} />
        </View>
      )}
    </View>
  );
}

function Tile({ record, speed, wide, flash, onPress, c }: { record: FeedRecord; speed: SpeedUnit | null; wide: boolean; flash: boolean; onPress: () => void; c: Palette }) {
  const v = tileView(record, speed);
  const icon = KIND_ICON[v.icon];
  const frame = [styles.card, { backgroundColor: c.card, boxShadow: flash ? `inset 0 0 0 1.5px ${c.link}` : c.float }];
  if (v.icon === 'rest') {
    return (
      <View accessible accessibilityLabel="휴식" style={[frame, styles.rest]}>
        <Well name={icon.name} tone={icon.tone} size={28} c={c} />
        <Text maxFontSizeMultiplier={1.4} style={[TYPE.card, { color: c.muted }]}>휴식</Text>
      </View>
    );
  }
  const main = (
    <>
      <View style={styles.head}>
        <Well name={icon.name} tone={icon.tone} size={28} c={c} />
        <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={[TYPE.body, styles.strong, styles.grow, styles.tileTitle, { color: c.ink }]}>{v.title}</Text>
      </View>
      {v.hero ? (
        <View style={styles.hero}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.heroNum, { color: c.ink }]}>{v.hero.n}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[TYPE.body, styles.unit, { color: c.muted }]}>{v.hero.unit}</Text>
        </View>
      ) : null}
      {v.sub ? <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[TYPE.body, styles.sub, { color: c.muted }]}>{v.sub}</Text> : null}
      {v.lines.map((line) => <Text key={line} maxFontSizeMultiplier={1.4} numberOfLines={1} style={[TYPE.body, styles.sub, { color: c.muted }]}>{line}</Text>)}
    </>
  );
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${tileLabel(v)}, 자세히 보기`} onPress={onPress} style={[frame, styles.tile, wide && styles.wide]}>
      {wide ? (
        <>
          <View style={styles.grow}>{main}</View>
          {v.meter ? <View style={styles.grow}><MeterLine meter={v.meter} color={icon.color} c={c} /></View> : null}
        </>
      ) : (
        <>
          {main}
          {v.meter ? <View style={styles.push}><MeterLine meter={v.meter} color={icon.color} c={c} /></View> : null}
        </>
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  panel: { gap: 10 },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  empty: { minHeight: 56, justifyContent: 'center', paddingHorizontal: SPACE.pad },
  strip: { minHeight: 56, flexDirection: 'row' },
  stripCell: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  stripValue: { fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  note: { lineHeight: 22, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  pips: { flexDirection: 'row', gap: 5, marginLeft: 'auto' },
  bar: { height: 5, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  segs: { flexDirection: 'row', gap: 3 },
  meter: { gap: 7 },
  meterCap: { flexDirection: 'row', alignItems: 'center' },
  pair: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, minWidth: 0, minHeight: 168, padding: 16 },
  wide: { minHeight: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 24 },
  push: { marginTop: 'auto', paddingTop: 14 },
  rest: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  head: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 9 },
  tileTitle: { lineHeight: 19 },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 12 },
  heroNum: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  unit: { fontWeight: '500' },
  sub: { lineHeight: 21, marginTop: 2, fontVariant: ['tabular-nums'] },
});
