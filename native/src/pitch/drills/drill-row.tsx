import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { ELEMENT_ICON, type Drill } from '~/library/parts';
import { Thumb } from '~/lib/thumb';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useFav } from '~/training/favorites';

/**
 * 드릴 한 줄(드릴 영상 · 레슨 공용) — 미리보기 · 이름 · 핵심 목적과 준비물 · 별. 길이는 서버가 아직 주지 않아 적지 않는다.
 * 별은 따로 누른다(상세로 가지 않는다). 저장을 못 했으면 그 줄에서 다시 시도한다.
 */
export function DrillRow({ drill, title: approved, line, first = false, dense = false, focus = false, onOpen, c }: {
  drill: Drill;
  /** 승인된 이름 — 없으면 등록된 이름 */
  title?: string;
  line: string;
  first?: boolean;
  /** 레슨 추천 — 세 줄이 질문 칸 위에 다 보이게 위아래를 좁힌다 */
  dense?: boolean;
  /** 이 줄에서 연 상세를 막 닫았다 — 화면 읽기의 자리를 이 줄로 돌려놓는다 */
  focus?: boolean;
  onOpen: (id: string) => void;
  c: Palette;
}) {
  const title = approved ?? drill.title;
  const star = useFav('drill', drill.id, drill.favorite);
  const main = drill.focusPoints[0];
  const row = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!focus) return;
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (alive && on && row.current) AccessibilityInfo.sendAccessibilityEvent(row.current, 'focus');
    });
    return () => {
      alive = false;
    };
  }, [focus]);
  return (
    <View style={[!first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <View ref={row} collapsable={false} style={st.row}>
        <Press accessibilityRole="button" accessibilityLabel={`${title}, ${line}, 드릴 보기`} onPress={() => onOpen(drill.id)} style={[st.open, dense && st.dense]}>
          <View style={[st.thumb, { backgroundColor: c.chip }]}>
            {drill.thumbUrl ? <Thumb uri={drill.thumbUrl} style={StyleSheet.absoluteFill} /> : <Icon name={(main && ELEMENT_ICON[main]) || 'film'} size={22} color={c.link} />}
            <View style={st.play}>
              <Icon name="play" size={10} color="#fff" fill="#fff" />
            </View>
          </View>
          <View style={st.text}>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.card, { color: c.ink }]}>
              {title}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.sub, { color: c.muted }]}>
              {line}
            </Text>
          </View>
        </Press>
        <Press
          onPress={star.toggle}
          accessibilityRole="button"
          accessibilityLabel={star.on ? `${title} 즐겨찾기 해제` : `${title} 즐겨찾기 추가`}
          accessibilityState={{ selected: star.on, busy: star.busy }}
          style={st.star}
        >
          <Icon name="star" size={22} color={star.on ? c.link : c.muted} fill={star.on ? c.link : 'none'} />
        </Press>
      </View>
      {star.error ? (
        <Press onPress={star.retry} accessibilityRole="button" accessibilityLabel={`${title} 즐겨찾기 다시 저장`} style={st.retry}>
          <Text style={[TYPE.sub, { color: c.danger }]}>{star.lost ? '즐겨찾기가 저장됐는지 확인하지 못했어요.' : '즐겨찾기를 저장하지 못했어요.'} </Text>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>다시 시도</Text>
        </Press>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, minHeight: 88 },
  dense: { paddingVertical: 8, minHeight: 80 },
  thumb: { width: 92, height: 64, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  play: { position: 'absolute', left: 6, bottom: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', paddingLeft: 1 },
  text: { flex: 1, minWidth: 0, gap: 3 },
  star: { width: 44, height: 44, marginRight: -11, alignItems: 'center', justifyContent: 'center' },
  retry: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', minHeight: 44 },
});
