import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { CoachMark } from './coach-mark';

/**
 * 코치 창 머리(2026-12-08 대화 화면 다시 그리기) — [≡ 대화 목록] [S 제목] [⋯ 더보기] [✕ 닫기]. 단추는 모두 44pt.
 * 제목은 글(단추 아님): 초안은 'AI 코치', 저장된 대화는 그 제목. 두 줄까지 보이고, 화면 읽기는 제목 전체를 읽는다.
 * 새 대화 · 코치 설정 · 이름 바꾸기 · 지우기는 [⋯] 안(부르는 쪽 overflowMenu). 낮은 창이면 '크게 보기' 동작을 함께 읽어 준다.
 */
export function ThreadHeader({
  c,
  title,
  isDraft,
  expanded,
  onExpand,
  onList,
  onMore,
  onClose,
  listRef,
  titleRef,
}: {
  c: Palette;
  title: string;
  isDraft: boolean;
  expanded: boolean;
  onExpand: () => void;
  onList: () => void;
  onMore: () => void;
  onClose: () => void;
  /** 목록 단추 — 서랍을 닫으면 화면 읽기 초점이 여기로 돌아온다 */
  listRef?: Ref<ComponentRef<typeof Pressable>>;
  /** 대화 제목 — 목록에서 다른 대화를 고르면 화면 읽기 초점이 여기로 */
  titleRef?: Ref<ComponentRef<typeof Text>>;
}) {
  return (
    <View
      style={st.row}
      accessibilityActions={expanded ? undefined : [{ name: 'expand', label: '크게 보기' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'expand') onExpand();
      }}
    >
      <HeadButton c={c} icon="menu" label="대화 목록" onPress={onList} pressRef={listRef} />
      <View style={st.title}>
        <CoachMark size={22} />
        <Text
          ref={titleRef}
          accessibilityRole="header"
          accessibilityLabel={isDraft ? `${title}, 새 대화` : title}
          numberOfLines={2}
          ellipsizeMode="tail"
          style={[st.titleText, { color: c.ink }]}
        >
          {title}
        </Text>
      </View>
      <HeadButton c={c} icon="ellipsis" label="더보기" hint={isDraft ? '새 대화 · 코치 설정' : '새 대화 · 이름 바꾸기 · 이 대화 지우기 · 코치 설정'} onPress={onMore} />
      <HeadButton c={c} icon="x" label="닫기" onPress={onClose} tint />
    </View>
  );
}

function HeadButton({ c, icon, label, hint, onPress, tint, pressRef }: { c: Palette; icon: IconName; label: string; hint?: string; onPress: () => void; tint?: boolean; pressRef?: Ref<ComponentRef<typeof Pressable>> }) {
  /* 초점을 돌려받을 단추(목록) — Press 는 ref 를 넘기지 않아 같은 누름 표시(0.55)의 Pressable 로 */
  if (pressRef)
    return (
      <Pressable ref={pressRef} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [st.button, { opacity: pressed ? 0.55 : 1 }]}>
        <Icon name={icon} size={20} color={c.ink} />
      </Pressable>
    );
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={[st.button, tint ? { backgroundColor: c.chip } : null]}>
      <Icon name={icon} size={tint ? 18 : 20} color={tint ? c.muted : c.ink} />
    </Press>
  );
}

/**
 * 기록 연결 줄(설계 5-4) — 서버가 그 기록을 다시 확인해 준 이름표만 머리 바로 밑에 한 줄로. 확인이 안 되면(지워짐 · 남의 기록 · 다시 분석됨)
 * 주의 색 판에 '이 기록을 확인할 수 없어요' [기록 없이 계속] [닫기] — 그동안 보내기는 막힌다(부르는 쪽).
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
      <View style={[st.band, st.bandRow, { backgroundColor: c.skyTint }]} accessible accessibilityLabel={`질문할 기록, ${record.label}`}>
        <Text style={[TYPE.sub, { color: c.skyStrong, fontWeight: '700' }]}>기록</Text>
        <Text style={[TYPE.sub, { color: c.ink, flexShrink: 1 }]} numberOfLines={2}>
          {record.label}
        </Text>
      </View>
    );
  return (
    <View style={[st.band, { backgroundColor: c.warnBg, borderColor: c.warnLine, borderWidth: StyleSheet.hairlineWidth, gap: 8 }]}>
      <Text accessibilityRole="header" style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>이 기록을 확인할 수 없어요</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
  title: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  titleText: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.4 },
  band: { marginHorizontal: 16, marginTop: 4, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bandButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
