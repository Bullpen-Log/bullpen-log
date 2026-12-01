import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFav } from './favorites';
import { CONTROL, RADIUS, SPACE, TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { Icon } from '~/shell/icon';

/** 큰 제목 오른쪽 '즐겨찾기' 알약 — 암케어 · 메카닉의 즐겨찾기 모음 창을 연다(2026-10-20 김민) */
export function FavButton({ onPress, c }: { onPress: () => void; c: Palette }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="즐겨찾기 모음"
      onPress={onPress}
      style={({ pressed }) => [st.pill, { backgroundColor: c.chip }, pressed && { opacity: 0.6 }]}
    >
      <Icon name="star" size={17} color="#ff9500" filled />
      <Text style={[TYPE.buttonCompact, { color: c.link }]}>즐겨찾기</Text>
    </Pressable>
  );
}

/** 즐겨찾기 별 — 누르면 바로 바뀌고, 실패하면 되돌린 뒤 줄 밑에 알린다(~/training/favorites) */
export function Star({ kind, id, initial, title, c }: { kind: 'exercise' | 'drill'; id: string; initial: boolean; title: string; c: Palette }) {
  const f = useFav(kind, id, initial);
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Press
        onPress={() => void f.toggle()}
        disabled={f.busy}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={f.on ? `${title} 즐겨찾기 해제` : `${title} 즐겨찾기에 담기`}
        accessibilityState={{ selected: f.on }}
        style={st.star}
      >
        <SymbolView name={f.on ? 'star.fill' : 'star'} size={20} tintColor={f.on ? '#ff9500' : c.muted} />
      </Press>
      {f.error ? <Text style={[st.error, { color: c.danger }]}>{f.error}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  star: { width: 36, height: 44, marginTop: -10, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 11, lineHeight: 16, maxWidth: 120, textAlign: 'right' },
  pill: { minHeight: CONTROL.compact, borderRadius: RADIUS.pill, paddingHorizontal: SPACE.side, flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap },
});
