import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ProgramCardProps } from '@/lib/program/load';
import { formatWeight } from '@/lib/units';
import { ExerciseMedia, HowTo } from '~/armcare/parts';
import { Thumb } from '~/lib/thumb';
import { act } from '~/mechanics/parts';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';
import { Sheet, SwapSheet } from '~/workout/sheets';

/**
 * 진행 중 프로그램 카드 안의 오늘 운동 목록(2026-12-06 김민 — 따로 있던 '오늘 운동' 화면을 카드에 합침). 읽기만 한다: 판(세션)은 카드의
 * [운동 시작]에서 연다. 운동을 누르면 자세 영상 · 바꾸기 · 세트 표 · 하는 법. 바꾼 뒤에는 서버가 다시 만든 처방을 읽는다(reload).
 *   - 추천 무게는 추천일 뿐 — 첫 무게가 없으면 '첫 무게 미정'(0kg 이 아니다). 한 손 · 좌우 각각을 따로 적는다.
 *   - 세트마다 무게가 다른 날(% 방식)만 세트 표 — 무게가 없으면 같은 줄만 늘어서 표를 안 그린다.
 *   - 컨디션 조정(태그 · 뺀 운동)은 보이기만 하고 여기서 풀지 않는다.
 */
type Row = ProgramCardProps['rows'][number];

export function ProgramSessionList({ p, c, reload, editable }: { p: ProgramCardProps; c: Palette; reload: () => Promise<unknown>; editable: boolean }) {
  const unit = useWeightUnit();
  const { fontScale } = useWindowDimensions();
  const [detail, setDetail] = useState<Row | null>(null);
  /* 바꾸기 창 — keep 이면 앞으로 계속(program.keepProgramSwap), 아니면 오늘만 */
  const [swap, setSwap] = useState<{ row: Row; keep: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 바꾼 것을 되돌린다 — keep 이면 앞으로 계속 바꾼 것, 아니면 오늘만 바꾼 것 */
  const restore = async (r: Row, keep: boolean) => {
    setPending(true);
    setError(null);
    const res = keep
      ? await act<{ ok: true }>('program.keepProgramSwap', { variant: r.variant, fromId: r.keptFrom?.id ?? r.originId, exerciseId: null })
      : await act<{ ok: true }>('program.swapProgramToday', { variant: r.variant, exerciseId: null });
    setPending(false);
    if ('error' in res) return setError(res.error);
    setDetail(null);
    toast('원래 운동으로 되돌렸어요');
    await reload();
  };

  const amountOf = (r: Row) => `${r.amount}${r.perSide ? ' · 좌우 각각' : ''}`;

  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPE.card, { color: c.ink }]}>운동 {p.rows.length}개</Text>
      <View key={fontScale}>
        {p.rows.map((r, i) => (
          <Press
            key={`${r.id}-${i}`}
            accessibilityRole="button"
            accessibilityHint="자세 영상 · 바꾸기 · 세트 보기"
            onPress={() => setDetail(r)}
            style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <View style={[st.thumb, { backgroundColor: c.chip }]}>
              {r.thumbUrl ? <Thumb uri={r.thumbUrl} style={StyleSheet.absoluteFill} /> : null}
              {r.videoPath || r.referenceVideoId ? (
                <View style={st.play}>
                  <Icon name="play" size={11} color="#0b1220" fill="#0b1220" />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {r.optional ? <Text style={[st.tag, { color: c.muted, backgroundColor: c.chip }]}>선택</Text> : null}
                {r.swappedFrom ? <Text style={[st.tag, { color: c.link, backgroundColor: withAlpha(c.action, 0.1) }]}>오늘만 바꿈</Text> : null}
                {!r.swappedFrom && r.keptFrom ? <Text style={[st.tag, { color: c.link, backgroundColor: withAlpha(c.action, 0.1) }]}>바꿈</Text> : null}
                <Text numberOfLines={fontScale >= 1.3 ? undefined : 2} lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink, flexShrink: 1 }]}>
                  {r.title}
                </Text>
              </View>
              <Text style={[TYPE.sub, { color: c.muted }]}>{amountOf(r)}</Text>
              {r.contrast ? <Text style={[TYPE.sub, { color: c.muted }]}>{r.contrast}</Text> : null}
              {r.tag ? <Text style={[TYPE.sub, { color: c.warn }]}>{r.tag}</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end', maxWidth: 110 }}>
              {r.kg != null ? (
                <>
                  <Text style={[TYPE.card, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatWeight(r.kg, unit)}</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>추천{r.perHand ? ' · 한 손' : ''}</Text>
                </>
              ) : r.first ? (
                <Text style={[TYPE.sub, { color: c.muted, textAlign: 'right' }]}>첫 무게 미정</Text>
              ) : null}
            </View>
          </Press>
        ))}
      </View>

      {p.dropped.length > 0 ? (
        <View style={[st.box, { backgroundColor: c.chip }]}>
          <Text style={[TYPE.card, { color: c.ink }]}>오늘 몸 상태로 뺀 운동</Text>
          {p.dropped.map((d) => (
            <Text key={d.title} style={[TYPE.sub, { color: c.muted }]}>
              {d.title} · {d.reason}
            </Text>
          ))}
        </View>
      ) : null}
      {pending ? <ActivityIndicator /> : null}
      {error ? <Text style={[TYPE.sub, { color: c.danger }]}>{error}</Text> : null}

      <Sheet fit open={detail != null} onClose={() => setDetail(null)} title={detail?.title ?? ''} description={detail ? amountOf(detail) : undefined} c={c}>
        {detail ? (
          <View style={{ gap: 12 }}>
            <ExerciseMedia key={detail.id} path={detail.videoPath} referenceVideoId={detail.referenceVideoId} thumbUrl={detail.thumbUrl} aspectRatio={detail.aspectRatio} />
            {detail.substituteFor ? <Text style={[TYPE.body, { color: c.ink }]}>오늘은 {detail.substituteFor} 대신이에요.</Text> : null}
            {detail.reason ? <Text style={[TYPE.body, { color: c.ink }]}>{detail.reason}</Text> : null}
            {editable ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Press
                    accessibilityRole="button"
                    disabled={pending}
                    onPress={() => {
                      const r = detail;
                      setDetail(null);
                      setSwap({ row: r, keep: false });
                    }}
                    style={[st.action, { backgroundColor: c.chip }]}
                  >
                    <Text style={[TYPE.card, { color: c.ink }]}>오늘만 바꾸기</Text>
                  </Press>
                  {detail.originId ? (
                    <Press
                      accessibilityRole="button"
                      disabled={pending}
                      onPress={() => {
                        const r = detail;
                        setDetail(null);
                        setSwap({ row: r, keep: true });
                      }}
                      style={[st.action, { backgroundColor: c.chip }]}
                    >
                      <Text style={[TYPE.card, { color: c.ink }]}>앞으로 계속 바꾸기</Text>
                    </Press>
                  ) : null}
                </View>
                {detail.swappedFrom ? (
                  <Press accessibilityRole="button" disabled={pending} onPress={() => void restore(detail, false)} style={st.inline}>
                    <Text style={[TYPE.card, { color: c.link, textAlign: 'center' }]}>오늘만 바꾼 것 되돌리기 · {detail.swappedFrom.title}</Text>
                  </Press>
                ) : detail.keptFrom ? (
                  <Press accessibilityRole="button" disabled={pending} onPress={() => void restore(detail, true)} style={st.inline}>
                    <Text style={[TYPE.card, { color: c.link, textAlign: 'center' }]}>원래 운동으로 · {detail.keptFrom.title}</Text>
                  </Press>
                ) : null}
              </View>
            ) : null}
            <SetTable row={detail} unit={unit} c={c} />
            {detail.warmup ? <Text style={[TYPE.sub, { color: c.muted }]}>준비: {detail.warmup}</Text> : null}
            <HowTo key={`how-${detail.id}`} exerciseId={detail.id} method={null} inline c={c} />
          </View>
        ) : null}
      </Sheet>
      {swap ? (
        <SwapSheet
          open
          current={{ id: swap.row.id, title: swap.row.title }}
          mode="replace"
          inPlanIds={p.rows.map((r) => r.id)}
          program={{
            variant: swap.row.variant,
            swappedFromId: swap.row.swappedFrom?.id ?? null,
            keepFromId: swap.keep ? (swap.row.originId ?? undefined) : undefined,
            onSwapped: () => {
              const keep = swap.keep;
              setSwap(null);
              toast(keep ? '앞으로 이 운동으로 해요' : '오늘만 바꿨어요');
              void reload();
            },
          }}
          onClose={() => setSwap(null)}
          c={c}
        />
      ) : null}
    </View>
  );
}

/**
 * 세트별 목표 — 세트마다 무게가 있는 날(% 방식)만 세트 줄에 무게를 적는다. 무게가 하나뿐이면 추천 한 줄, 없으면 그리지 않는다
 * (같은 '5회' 줄만 늘어서던 것 — 2026-12-06 김민).
 */
function SetTable({ row, unit, c }: { row: Row; unit: 'kg' | 'lb'; c: Palette }) {
  if (!row.sets || row.sets.length === 0) return null;
  const perSet = row.sets.some((x) => x.kg != null);
  if (!perSet) {
    return row.kg != null ? (
      <Text style={[TYPE.body, { color: c.ink }]}>
        추천 무게 {formatWeight(row.kg, unit)}
        {row.perHand ? ' (한 손)' : ''}
      </Text>
    ) : null;
  }
  return (
    <View style={[st.box, { backgroundColor: c.chip, gap: 0 }]}>
      {row.sets.map((x, i) => (
        <View key={i} style={[st.setRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Text style={[TYPE.sub, { width: 52, color: c.muted }]}>{i + 1}세트</Text>
          <Text style={[TYPE.card, { flex: 1, color: c.ink }]}>
            {x.reps}회{x.plus ? '+' : ''}
          </Text>
          <Text style={[TYPE.body, { color: x.kg != null ? c.ink : c.muted, fontVariant: ['tabular-nums'] }]}>
            {x.kg != null ? `${formatWeight(x.kg, unit)}${row.perHand ? ' 한 손' : ''}` : '—'}
          </Text>
        </View>
      ))}
      {row.sets.some((x) => x.plus) ? <Text style={[TYPE.sub, { color: c.muted, paddingTop: 6 }]}>+ 는 할 수 있는 만큼 · 처방대로 몇 개 남기고</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 68 },
  thumb: { width: 64, height: 48, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  play: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  tag: { fontSize: 11, fontWeight: '600', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 },
  box: { borderRadius: 14, padding: 12, gap: 6 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  action: { flex: 1, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  inline: { minHeight: 44, justifyContent: 'center' },
});
