import { StyleSheet, Text, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 코치 창 머리(2026-12-07 대화 여러 개, 설계 5-2 · 5-3) — [≡ 대화 목록] [제목 ▾] [✎ 새 대화] [⚙ 설정] [✕ 닫기]. 단추는 모두 44pt.
 * 제목은 한 줄, 넘치면 끝을 '…'로 자른다(큰 글씨에서도). 초안(저장 전)의 제목은 메뉴가 없다.
 */
export function ThreadHeader({
  c,
  title,
  isDraft,
  expanded,
  onExpand,
  onList,
  onTitle,
  onNew,
  onSettings,
  onClose,
}: {
  c: Palette;
  title: string;
  isDraft: boolean;
  expanded: boolean;
  onExpand: () => void;
  onList: () => void;
  onTitle: () => void;
  onNew: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  return (
    <View
      style={st.row}
      accessibilityActions={expanded ? undefined : [{ name: 'expand', label: '크게 보기' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'expand') onExpand();
      }}
    >
      <HeadButton c={c} icon="menu" label="대화 목록" onPress={onList} />
      <Press
        accessibilityRole="button"
        accessibilityLabel={isDraft ? `${title}, 아직 저장 전` : `${title}, 대화 메뉴`}
        accessibilityHint={isDraft ? undefined : '이름 바꾸기 · 이 대화 지우기'}
        accessibilityState={{ disabled: isDraft }}
        disabled={isDraft}
        onPress={onTitle}
        style={st.title}
      >
        <Text accessibilityRole="header" numberOfLines={1} ellipsizeMode="tail" style={[st.titleText, { color: c.ink }]}>
          {title}
        </Text>
        {isDraft ? null : <Icon name="chevron-down" size={16} color={c.muted} />}
      </Press>
      <HeadButton c={c} icon="pencil" label="새 대화" onPress={onNew} />
      <HeadButton c={c} icon="settings" label="코치 설정" onPress={onSettings} />
      <HeadButton c={c} icon="x" label="닫기" onPress={onClose} tint />
    </View>
  );
}

function HeadButton({ c, icon, label, onPress, tint }: { c: Palette; icon: IconName; label: string; onPress: () => void; tint?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[st.button, tint ? { backgroundColor: c.chip } : null]}>
      <Icon name={icon} size={tint ? 18 : 19} color={tint ? c.muted : c.ink} />
    </Press>
  );
}

/**
 * 기록 연결 띠(설계 5-4) — 서버가 그 기록을 다시 확인해 준 이름표. 확인이 안 되면(지워짐 · 남의 기록 · 다시 분석됨)
 * '이 기록을 확인할 수 없어요' [기록 없이 계속] [닫기].
 */
export function RecordBand({
  c,
  record,
  onContinue,
  onClose,
}: {
  c: Palette;
  record: { ok: true; label: string } | { ok: false };
  onContinue: () => void;
  onClose: () => void;
}) {
  if (record.ok)
    return (
      <View style={[st.band, { backgroundColor: c.skyTint }]} accessible accessibilityLabel={`질문할 기록, ${record.label}`}>
        <Text style={[TYPE.sub, { color: c.ink }]} numberOfLines={2}>
          기록 · {record.label}
        </Text>
      </View>
    );
  return (
    <View style={[st.band, { backgroundColor: c.skyTint, gap: 8 }]}>
      <Text style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>이 기록을 확인할 수 없어요</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Press accessibilityRole="button" onPress={onContinue} style={[st.bandButton, { backgroundColor: c.action }]}>
          <Text style={[TYPE.sub, { color: c.onAction, fontWeight: '700' }]}>기록 없이 계속</Text>
        </Press>
        <Press accessibilityRole="button" onPress={onClose} style={[st.bandButton, { backgroundColor: c.chip }]}>
          <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>닫기</Text>
        </Press>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  titleText: { flexShrink: 1, fontSize: 19, fontWeight: '700', letterSpacing: -0.6 },
  band: { marginHorizontal: 16, marginTop: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  bandButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
