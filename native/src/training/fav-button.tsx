import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFav } from './favorites';
import { CONTROL, RADIUS, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { Icon, type IconName } from '~/shell/icon';

/** 큰 제목 오른쪽 둥근 그림 단추(44) — 글 없이 그림만(2026-12-09 암케어 시안) */
export function HeadIconButton({ icon, label, onPress, c, color, filled = false }: { icon: IconName; label: string; onPress: () => void; c: Palette; color?: string; filled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [st.round, { backgroundColor: c.chip }, pressed && { opacity: 0.6 }]}
    >
      <Icon name={icon} size={19} color={color ?? c.muted} filled={filled} />
    </Pressable>
  );
}

/** 큰 제목 오른쪽 즐겨찾기 — 암케어 · 메카닉의 즐겨찾기 모음 창을 연다(2026-10-20 김민, 2026-12-09 둥근 단추로) */
export function FavButton({ onPress, c }: { onPress: () => void; c: Palette }) {
  return <HeadIconButton icon="star" label="즐겨찾기 모음" onPress={onPress} c={c} color="#ff9500" filled />;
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
  round: { width: CONTROL.icon, height: CONTROL.icon, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});
