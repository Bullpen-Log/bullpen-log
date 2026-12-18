import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { cacheEpoch } from '~/lib/store';
import { RADIUS, SPACE, usePalette, withAlpha } from '~/lib/ui';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { LockCover } from '~/shell/locked';
import { Press } from '~/shell/press';
import {
  SWITCH_ORDER,
  expandPart,
  initialSwitch,
  isShown,
  pressGate,
  reconcileSwitch,
  recallOpen,
  rememberOpen,
  switchScope,
  type SwitchLocks,
  type SwitchPart,
} from './switch-state';
import { CARD_MOVE } from './today-start';

/**
 * 트레이닝 탭 펼치기 판(TRAINING-SWITCH-1218 확정 시안) — 오늘 운동 · 암케어 · 투구 레슨 세 칸 중 하나만 펼친다(처음은 오늘 운동).
 * 머리 줄 왼쪽(그림 · 이름 · ›)은 늘 그 상세 화면, 오른쪽 '펼치기'는 그 자리에서 펼치기만 한다. 펼친 칸은 오른쪽에 상태 글.
 * 처음 펼친 칸은 접어도 붙은 채 숨긴다(display none — 누를 수도 읽을 수도 없다) — 고른 단계 · 장비 · 만들기 전 선택이 남는다. 펼치기만으로는 서버에 쓰지 않는다.
 */
export type SwitchHead = { name: string; status: string; sub: string; icon: ReactNode };

export function TrainingSwitch({
  day,
  heads,
  locks,
  panels,
  onDetail,
}: {
  day: string;
  heads: Record<SwitchPart, SwitchHead>;
  locks: SwitchLocks;
  /** 칸의 몸 — 처음 펼칠 때 그린다 */
  panels: Record<SwitchPart, () => ReactNode>;
  onDetail: (part: SwitchPart) => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const scope = switchScope(cacheEpoch(), day);
  const [st, setSt] = useState(() => reconcileSwitch(initialSwitch(scope, recallOpen(scope)), scope, locks));
  /* 날짜 · 계정이 바뀌거나 펼친 칸이 잠기면 그 자리에서 맞춘다(그리는 중 — 한 번 더 그려 어긋난 장면이 안 보인다) */
  const next = reconcileSwitch(st, scope, locks);
  if (next !== st) setSt(next);
  const shownState = next;
  useEffect(() => {
    rememberOpen(shownState.scope, shownState.open);
  }, [shownState.scope, shownState.open]);
  /* 상세로 가기를 빨리 두 번 누르면 화면이 둘 쌓였다 */
  const gate = useRef(pressGate(700));
  const detail = (part: SwitchPart) => {
    if (gate.current(`detail:${part}`)) onDetail(part);
  };
  const layout = reduced ? undefined : CARD_MOVE;

  return (
    <View style={{ gap: SPACE.gap }}>
      {SWITCH_ORDER.map((part) => {
        const h = heads[part];
        const open = isShown(shownState, part);
        const mounted = shownState.mounted.includes(part);
        return (
          <LockCover key={part} locked={locks[part]} label={h.name} radius={RADIUS.card}>
            <Animated.View layout={layout} style={[st_.panel, { backgroundColor: c.card, boxShadow: open ? c.floatHero : c.float }]}>
              <HomeCardLight c={c} radius={RADIUS.card} bottomEdge={false} leftEdge={false} />
              <View style={st_.head}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`${h.name} 상세 열기. ${h.status}${open ? '' : `. ${h.sub}`}`}
                  onPress={() => detail(part)}
                  style={st_.title}
                >
                  <View style={st_.mark}>{h.icon}</View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={st_.nameRow}>
                      <Text style={[st_.name, { color: c.ink }]}>{h.name}</Text>
                      <Icon name="chevron-right" size={15} color={c.muted} strokeWidth={2.6} />
                    </View>
                    {open ? null : <Text style={[st_.sub, { color: c.muted }]}>{h.sub}</Text>}
                  </View>
                </Press>
                {open ? (
                  <Text accessibilityLiveRegion="polite" style={[st_.state, { color: c.link, backgroundColor: withAlpha(c.link, 0.1) }]}>
                    {h.status}
                  </Text>
                ) : (
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`${h.name} 펼치기`}
                    accessibilityState={{ expanded: false }}
                    onPress={() => setSt((s) => expandPart(s, part, locks))}
                    style={[st_.expand, { backgroundColor: withAlpha(c.ink, 0.05) }]}
                  >
                    <Text style={[st_.expandText, { color: c.link }]}>펼치기</Text>
                    <Icon name="chevron-down" size={14} color={c.link} strokeWidth={2.6} />
                  </Press>
                )}
              </View>
              {mounted ? (
                /* 범위(날짜 · 계정)가 바뀌면 새로 그린다 — 어제 고른 값으로 오늘 것을 만들지 않게. 숨김 ↔ 보임은 같은 나무 그대로(고른 값 보존) */
                <View
                  key={shownState.scope}
                  style={open ? st_.body : st_.hidden}
                  accessibilityElementsHidden={!open}
                  importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
                  pointerEvents={open ? 'auto' : 'none'}
                >
                  {panels[part]()}
                </View>
              ) : null}
            </Animated.View>
          </LockCover>
        );
      })}
    </View>
  );
}

const st_ = StyleSheet.create({
  /* overflow hidden — 접을 때 줄어드는 칸이 테두리 밖(밑 칸 위)에 잔상으로 남지 않게. 바깥 그림자는 그대로 */
  panel: { borderRadius: RADIUS.card, paddingHorizontal: SPACE.side, paddingVertical: 10, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { flex: 1, minWidth: 180, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  name: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  sub: { fontSize: 13, fontWeight: '500', marginTop: 2 },
  state: { fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, overflow: 'hidden' },
  expand: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22 },
  expandText: { fontSize: 13, fontWeight: '700' },
  body: { paddingTop: 8, paddingBottom: 8 },
  hidden: { display: 'none' },
});
