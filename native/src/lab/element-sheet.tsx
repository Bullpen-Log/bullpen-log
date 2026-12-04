import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WHY_SHORT, type ReportItem } from '@/lib/pitch-3d/v2/report';
import { itemGood, itemSay, itemSub, sceneLabel, showsGauge } from '@/lib/pitch-3d/v2/report-view';
import { mechanicsElement, sideText } from '@/lib/mechanics/elements';
import { TYPE, type Palette } from '~/lib/ui';
import { pushOpen } from '~/shell/release';
import { Sheet } from '~/workout/sheets';
import { Gauge, StatusTag, toneOf } from './report';

/**
 * 동작 타일을 누르면 뜨는 창 — 무엇을 보는지 · 내 값과 좋아요 기준 · 기준 띠 · 이번 투구 한 줄 · 왜 중요한지 · 느낌 신호 · 장면 · 드릴.
 * 글은 모두 이미 있는 것: 판정 · 값은 리포트(report.ts), 설명 · 느낌 신호는 lib/mechanics/elements.ts.
 * 닫히는 동안에도 내용이 남게 마지막 동작을 붙들어 둔다(시트가 내려가는 0.2초 동안 빈 창이 보이지 않게).
 */
export function ElementSheet({
  c,
  item,
  hand,
  hasRx,
  resultId,
  onClose,
  onScene,
  onDrill,
}: {
  c: Palette;
  item: ReportItem | null;
  hand: 'R' | 'L';
  /** 이 동작에 처방 드릴이 있으면 '처방 드릴 보기'(드릴 칸), 없으면 투구 드릴 라이브러리에서 찾기 */
  hasRx: boolean;
  resultId: string;
  onClose: () => void;
  onScene: (item: ReportItem) => void;
  onDrill: (element: string) => void;
}) {
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  const it = item ?? shown;
  const el = it ? mechanicsElement(it.element) : undefined;
  const good = it ? itemGood(it) : null;
  const side = hand === 'L' ? '좌투' : '우투';
  const cue = el?.cues[0] ? sideText(el.cues[0], side) : null;
  return (
    <Sheet fit open={item != null} onClose={onClose} title={it?.element ?? ''} description={el ? sideText(el.line, side) : undefined} c={c}>
      {it ? (
        <View style={{ gap: 16 }}>
          <View style={s.valueRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <StatusTag c={c} status={it.status} />
              <Text style={[TYPE.num, { fontSize: 36, color: it.value == null ? c.lineStrong : it.status === 'note' ? c.ink : toneOf(c, it.status) }]}>{it.value ?? '–'}</Text>
              {it.valueLabel ? <Text style={[TYPE.sub, { color: c.muted }]}>{it.valueLabel}</Text> : null}
            </View>
            {good ? (
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={[TYPE.sub, { color: c.muted }]}>좋아요 기준</Text>
                <Text style={[TYPE.num, { fontSize: 19, color: c.ok }]}>{good}</Text>
              </View>
            ) : null}
          </View>
          {showsGauge(it) ? <Gauge c={c} g={it.gauge!} /> : null}
          <Text style={[TYPE.reading, { color: c.ink }]}>{itemSay(it)}</Text>
          {it.status === 'unsure' ? <Text style={[TYPE.sub, { color: c.muted }]}>{itemSub(it)}</Text> : null}
          {it.status === 'note' && it.foot ? <Text style={[TYPE.sub, { color: c.muted }]}>{it.foot}</Text> : null}
          {it.status !== 'unsure' ? (
            <View style={[s.why, { borderTopColor: c.line }]}>
              <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>왜 중요해요</Text>
              <Text style={[TYPE.body, { color: c.muted }]}>{WHY_SHORT[it.element]}</Text>
            </View>
          ) : null}
          {cue ? (
            <View style={[s.cue, { backgroundColor: c.chip }]}>
              <Text style={[TYPE.sub, { color: c.muted }]}>느낌</Text>
              <Text style={[TYPE.body, { color: c.ink, fontWeight: '600', flex: 1 }]}>{cue}</Text>
            </View>
          ) : null}
          <View style={s.buttons}>
            {it.frame != null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sceneLabel(it)}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onScene(it);
                  onClose();
                }}
                style={({ pressed }) => [s.btn, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={[TYPE.buttonCompact, { color: c.ink }]} numberOfLines={1}>
                  ▶ 장면 보기
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void Haptics.selectionAsync();
                if (hasRx) {
                  onDrill(it.element);
                  onClose();
                } else pushOpen({ pathname: '/library/mechanics', params: { from: 'analysis', result: resultId, el: it.element } });
              }}
              style={({ pressed }) => [s.btn, { backgroundColor: hasRx ? c.action : c.chip, opacity: pressed ? 0.8 : 1 }]}
            >
              <Text style={[TYPE.buttonCompact, { color: hasRx ? c.onAction : c.link }]} numberOfLines={1}>
                {hasRx ? '처방 드릴 보기' : '관련 드릴 찾기'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  why: { gap: 4, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  cue: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  buttons: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
