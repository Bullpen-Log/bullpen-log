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
 * 머리 줄 왼쪽(그림 · 이름 · ›)은 늘 그 상세 화면, 접힌 칸은 남은 오른쪽(상태 글 · ⌄) 전체가 그 자리에서 펼치기만 한다(2026-12-19 — 따로 뜬
 * '펼치기' 알약을 걷었다). 펼친 칸은 오른쪽에 상태 글.
 * 처음 펼친 칸은 접어도 붙은 채 숨긴다(display none — 누를 수도 읽을 수도 없다) — 고른 단계 · 장비 · 만들기 전 선택이 남는다. 펼치기만으로는 서버에 쓰지 않는다.
 */
/** count — 링의 실제 마친 수(읽어 주는 글에만, 링 그림은 꾸밈) */
export type SwitchHead = { name: string; status: string; sub: string; icon: ReactNode; count?: string };

export function TrainingSwitch({
  day,
  parts = SWITCH_ORDER,
  heads,
  locks,
  panels,
  onDetail,
}: {
  day: string;
  /** 그릴 칸 — 트레이닝 탭은 오늘 운동 · 암케어만(2026-12-20 투구 레슨은 투구 탭으로 갔다). 안 그리는 칸은 locks 를 true 로 */
  parts?: readonly SwitchPart[];
  heads: Partial<Record<SwitchPart, SwitchHead>>;
  locks: SwitchLocks;
  /** 칸의 몸 — 처음 펼칠 때 그린다 */
  panels: Partial<Record<SwitchPart, () => ReactNode>>;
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
      {parts.map((part) => {
        const h = heads[part];
        if (!h) return null;
        const open = isShown(shownState, part);
        const mounted = shownState.mounted.includes(part);
        const count = h.count ? `. ${h.count}` : '';
        return (
          <LockCover key={part} locked={locks[part]} label={h.name} radius={RADIUS.card}>
            <Animated.View layout={layout} style={[st_.panel, { backgroundColor: c.card, boxShadow: open ? c.floatHero : c.float }]}>
              <HomeCardLight c={c} radius={RADIUS.card} bottomEdge={false} leftEdge={false} />
              <View style={st_.head}>
                {/* 그림 · 이름 · › — 늘 상세 화면(펼침과 따로 누르는 자리) */}
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={`${h.name} 상세 열기. ${h.status}${count}`}
                  accessibilityHint="상세 화면으로 이동해요"
                  onPress={() => detail(part)}
                  style={st_.title}
                >
                  <View style={st_.mark}>{h.icon}</View>
                  <View style={st_.nameRow}>
                    <Text style={[st_.name, { color: c.ink }]}>{h.name}</Text>
                    <Icon name="chevron-right" size={15} color={c.muted} strokeWidth={2.6} />
                  </View>
                </Press>
                {open ? (
                  <View style={st_.trail}>
                    <Text
                      accessibilityLiveRegion="polite"
                      accessibilityLabel={`${h.name} 펼쳐짐. ${h.status}${count}`}
                      style={[st_.state, { color: c.link, backgroundColor: withAlpha(c.link, 0.1) }]}
                    >
                      {h.status}
                    </Text>
                  </View>
                ) : (
                  /* 운동하기 · 오른쪽 끝 ⌄ 까지 남은 머리 줄 전체가 펼치기 — 글이 길거나 크면 줄을 바꾸고, 자리가 모자라면 이름 밑 한 줄로 내려간다 */
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={`${h.name} 운동하기. ${h.sub}${count}`}
                    accessibilityHint="이 자리에서 내용을 펼쳐요"
                    accessibilityState={{ expanded: false }}
                    onPress={() => setSt((s) => expandPart(s, part, locks))}
                    style={st_.trail}
                  >
                    <Text lineBreakStrategyIOS="hangul-word" style={[st_.sub, { color: c.link }]}>운동하기</Text>
                    <Icon name="chevron-down" size={18} color={c.link} strokeWidth={2.6} />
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
                  {panels[part]?.()}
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
  /* 이름 쪽은 제 폭만, 오른쪽(상태 · ⌄)이 남은 폭을 채운다. 둘이 한 줄에 안 들면(긴 글 · 큰 글씨) 오른쪽이 밑 줄 전체로 */
  head: { flexDirection: 'row', alignItems: 'stretch', columnGap: 10, flexWrap: 'wrap' },
  title: { flexShrink: 1, maxWidth: '100%', minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 2 },
  name: { flexShrink: 1, fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  trail: { flexGrow: 1, flexBasis: 150, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  sub: { flexShrink: 1, fontSize: 13, fontWeight: '500', textAlign: 'right' },
  state: { flexShrink: 1, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, overflow: 'hidden' },
  body: { paddingTop: 8, paddingBottom: 8 },
  hidden: { display: 'none' },
});
