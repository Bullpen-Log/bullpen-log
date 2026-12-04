import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WHY_SHORT, type ReportItem } from '@/lib/pitch-3d/v2/report';
import { itemGood, itemSay, itemSub, sceneLabel, showsGauge } from '@/lib/pitch-3d/v2/report-view';
import { focusLabel } from '@/lib/exercise-meta';
import { mechanicsElement, sideText } from '@/lib/mechanics/elements';
import { TYPE, type Palette } from '~/lib/ui';
import { pushOpen } from '~/shell/release';
import { Sheet } from '~/workout/sheets';
import { Gauge, StatusTag, toneOf } from './report';

/**
 * 동작 타일을 누르면 뜨는 창 — 처음엔 이번 투구 결과(내 값 · 좋아요 기준 · 기준 띠 · 한 줄 · 장면 · 드릴)만.
 * 그 동작이 무엇인지 · 왜 중요한지 · 느낌 신호는 제목 옆 'ⓘ 동작 설명' 알약을 누를 때(2026-12-04 김민: "설명은 정보 아이콘 안으로, 눈에 띄게").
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
  /* ⓘ 설명을 연 동작 — 다른 동작을 열거나 창을 닫으면 결과부터 */
  const [infoFor, setInfoFor] = useState<string | null>(null);
  const info = it != null && infoFor === it.element;
  const el = it ? mechanicsElement(it.element) : undefined;
  const side = hand === 'L' ? '좌투' : '우투';
  const close = () => {
    setInfoFor(null);
    onClose();
  };
  const infoButton = it ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${focusLabel(it.element)} 동작 설명`}
      accessibilityState={{ selected: info }}
      hitSlop={8}
      onPress={() => {
        void Haptics.selectionAsync();
        setInfoFor(info ? null : it.element);
      }}
      style={({ pressed }) => [s.pill, { backgroundColor: info ? c.link : c.skyTint, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[s.info, { borderColor: info ? c.card : c.link }]}>
        <Text style={[s.infoI, { color: info ? c.card : c.link }]}>i</Text>
      </View>
      <Text style={[TYPE.sub, { color: info ? c.card : c.link, fontWeight: '600' }]}>동작 설명</Text>
    </Pressable>
  ) : null;
  return (
    <Sheet fit open={item != null} onClose={close} title={it ? focusLabel(it.element) : ''} titleAccessory={infoButton} c={c}>
      {it && info ? (
        <Info
          c={c}
          what={el ? sideText(el.what, side) : null}
          why={el ? sideText(el.why, side) : WHY_SHORT[it.element]}
          cues={el?.cues.map((q) => sideText(q, side)) ?? []}
          onBack={() => setInfoFor(null)}
        />
      ) : null}
      {it && !info ? (
        <Result
          c={c}
          item={it}
          hasRx={hasRx}
          onScene={() => {
            onScene(it);
            close();
          }}
          onDrill={() => {
            if (hasRx) {
              onDrill(it.element);
              close();
            } else pushOpen({ pathname: '/library/mechanics', params: { from: 'analysis', result: resultId, el: it.element } });
          }}
        />
      ) : null}
    </Sheet>
  );
}

/** 이번 투구 결과 — 상태 · 내 값 · 좋아요 기준 · 기준 띠 · 한 줄 · 장면 · 드릴 */
function Result({ c, item: it, hasRx, onScene, onDrill }: { c: Palette; item: ReportItem; hasRx: boolean; onScene: () => void; onDrill: () => void }) {
  const good = itemGood(it);
  return (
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
      <View style={s.buttons}>
        {it.frame != null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sceneLabel(it)}
            onPress={() => {
              void Haptics.selectionAsync();
              onScene();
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
            onDrill();
          }}
          style={({ pressed }) => [s.btn, { backgroundColor: hasRx ? c.action : c.chip, opacity: pressed ? 0.8 : 1 }]}
        >
          <Text style={[TYPE.buttonCompact, { color: hasRx ? c.onAction : c.link }]} numberOfLines={1}>
            {hasRx ? '처방 드릴 보기' : '관련 드릴 찾기'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** ⓘ 설명 — 어떤 동작인지 · 왜 중요한지 · 느낌 신호 */
function Info({ c, what, why, cues, onBack }: { c: Palette; what: string | null; why: string; cues: string[]; onBack: () => void }) {
  return (
    <View style={{ gap: 18 }}>
      {what ? (
        <View style={s.block}>
          <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>어떤 동작인가요</Text>
          <Text style={[TYPE.body, { color: c.ink, lineHeight: 23 }]}>{what}</Text>
        </View>
      ) : null}
      <View style={s.block}>
        <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>왜 중요해요</Text>
        <Text style={[TYPE.body, { color: c.ink, lineHeight: 23 }]}>{why}</Text>
      </View>
      {cues.length ? (
        <View style={s.block}>
          <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>이렇게 느껴 보세요</Text>
          {cues.map((q) => (
            <View key={q} style={[s.cue, { backgroundColor: c.chip }]}>
              <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>“{q}”</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void Haptics.selectionAsync();
          onBack();
        }}
        style={({ pressed }) => [s.btn, { backgroundColor: c.chip, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={[TYPE.buttonCompact, { color: c.ink }]}>이번 투구 결과 보기</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingLeft: 8, paddingRight: 11, borderRadius: 15 },
  info: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  infoI: { fontSize: 10, lineHeight: 12, fontWeight: '800', fontStyle: 'italic' },
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  block: { gap: 6 },
  cue: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  buttons: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
