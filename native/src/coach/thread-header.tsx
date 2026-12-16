import type { ComponentRef, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { coachName } from '@/lib/coach/names';
import type { CoachId } from '@/lib/coach/style';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, type Palette } from '~/lib/ui';
import { Press } from '~/shell/press';
import { CoachGlassButton } from './coach-glass';
import { DM, headerLines } from './chat-edges';
import { CoachAvatarView } from './chat-veil';
import { coachCopy } from './i18n';
import { uxCopy } from './i18n-ux';

/**
 * 코치 창 머리(2026-12-08 대화 화면 다시 그리기) — [≡ 대화 목록] [S 제목] [⋯ 더보기] [✕ 닫기]. 단추는 모두 44pt.
 * 제목은 글(단추 아님): 초안은 지금 코치 이름, 저장된 대화는 그 제목. 두 줄까지 보이고, 화면 읽기는 제목 전체를 읽는다.
 * 새 대화 · 코치 설정 · 이름 바꾸기 · 지우기는 [⋯] 안(부르는 쪽 overflowMenu). 낮은 창이면 '크게 보기' 동작을 함께 읽어 준다.
 * 2026-12-11: 저장된 대화는 제목 밑에 지금 코치 이름(낮은 창은 짧은 이름) — 화면 읽기는 제목과 함께 전체 이름을 한 번 읽는다. 코치를 모르면 그리지 않는다.
 * COACH-DM-1212: DM 처럼 지금 코치가 첫 줄(둥근 프로필 사진 32pt), 메인 · 주제 제목은 밑줄. 초안의 제목이 곧 코치 이름이면 다시 쓰지 않는다.
 * 코치를 바꾸면 바로 그 코치로(부르는 쪽이 지금 코치를 넘긴다). 코치를 모르면 중립 얼굴에 제목만. 화면 읽기 이름 · 단추 · 손잡이는 그대로.
 */
export function ThreadHeader({
  c,
  title,
  isDraft,
  expanded,
  onExpand,
  onList,
  onMore,
  moreRef,
  onClose,
  listRef,
  titleRef,
  coach = null,
  kangStrong = false,
  main = false,
  tight = false,
  onAnswer,
}: {
  c: Palette;
  title: string;
  isDraft: boolean;
  /** 지금 코치(서버가 확인한 번호) — 모르면 null */
  coach?: CoachId | null;
  kangStrong?: boolean;
  /** 메인 대화 — [⋯] 안 내용이 다르다(이름 바꾸기 대신 비우기) */
  main?: boolean;
  /** 가로 자판처럼 낮은 창 — 한 줄만(COACH-V2-5000-R2) */
  tight?: boolean;
  /** 자판을 접고 앞 답 보기 — 있으면 [⋯] 자리에 둔다(쓰던 글은 그대로) */
  onAnswer?: () => void;
  expanded: boolean;
  onExpand: () => void;
  onList: () => void;
  onMore: () => void;
  moreRef?: Ref<ComponentRef<typeof Pressable>>;
  onClose: () => void;
  /** 목록 단추 — 서랍을 닫으면 화면 읽기 초점이 여기로 돌아온다 */
  listRef?: Ref<ComponentRef<typeof Pressable>>;
  /** 대화 제목 — 목록에서 다른 대화를 고르면 화면 읽기 초점이 여기로 */
  titleRef?: Ref<ComponentRef<typeof Text>>;
}) {
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const name = coach ? coachName(coach, locale) : null;
  const lines = headerLines({ coach, title, isDraft, main, locale, kangStrong });
  const label = isDraft ? `${name && title === name.full ? name.a11y : title}${t.headerNewChatMark}` : name ? t.headerTitleA11y(title, name.a11y) : title;
  return (
    <View
      style={st.row}
      accessibilityActions={expanded ? undefined : [{ name: 'expand', label: t.headerExpand }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'expand') onExpand();
      }}
    >
      <CoachGlassButton c={c} icon="menu" label={t.headerList} onPress={onList} pressRef={listRef} />
      <View style={st.title}>
        <CoachAvatarView avatar={lines.avatar} size={tight ? DM.inlineAvatar : DM.headerAvatar} c={c} />
        <View style={st.titleStack}>
          <Text
            ref={titleRef}
            accessibilityRole="header"
            accessibilityLabel={label}
            numberOfLines={tight || lines.secondary ? 1 : 2}
            lineBreakStrategyIOS="hangul-word"
            ellipsizeMode="tail"
            style={[st.titleText, { color: c.ink }]}
          >
            {lines.primary}
          </Text>
          {lines.secondary && !tight ? (
            <Text accessibilityElementsHidden importantForAccessibility="no" numberOfLines={1} style={[st.coachText, { color: c.muted }]}>
              {lines.secondary}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={st.actions}>
{onAnswer ? (
          <CoachGlassButton c={c} icon="chevron-down" label={uxCopy(locale).showAnswer} onPress={onAnswer} />
        ) : (
          <CoachGlassButton c={c} icon="ellipsis" label={t.headerMore} hint={isDraft ? t.headerMoreHintDraft : main ? t.headerMoreHintMain : t.headerMoreHintSaved} onPress={onMore} pressRef={moreRef} />
        )}
        <CoachGlassButton c={c} icon="x" label={t.close} onPress={onClose} />
      </View>
    </View>
  );
}

/**
 * 기록 연결 줄(설계 5-4) — 서버가 그 기록을 다시 확인해 준 이름표만 머리 바로 밑에 한 줄로. 확인이 안 되면(지워짐 · 남의 기록 · 다시 분석됨)
 * 주의 색 판에 '이 기록을 확인할 수 없습니다' [기록 없이 계속] [닫기] — 그동안 보내기는 막힌다(부르는 쪽).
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
  const t = coachCopy(useAppCoachLocale());
  if (record.ok)
    return (
      <View style={[st.band, st.bandRow, { backgroundColor: c.skyTint }]} accessible accessibilityLabel={t.recordA11y(record.label)}>
        <Text style={[TYPE.sub, { color: c.skyStrong, fontWeight: '700' }]}>{t.recordTag}</Text>
        <Text style={[TYPE.sub, { color: c.ink, flexShrink: 1 }]} numberOfLines={2}>
          {record.label}
        </Text>
      </View>
    );
  return (
    <View style={[st.band, { backgroundColor: c.warnBg, borderColor: c.warnLine, borderWidth: StyleSheet.hairlineWidth, gap: 8 }]}>
      <Text accessibilityRole="header" style={[TYPE.body, { color: c.ink, fontWeight: '600' }]}>{t.recordMissing}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Press accessibilityRole="button" onPress={onContinue} style={[st.bandButton, { backgroundColor: c.action }]}>
          <Text style={[TYPE.sub, { color: c.onAction, fontWeight: '700' }]}>{t.recordContinue}</Text>
        </Press>
        <Press accessibilityRole="button" onPress={onClose} style={[st.bandButton, { backgroundColor: c.chip }]}>
          <Text style={[TYPE.sub, { color: c.ink, fontWeight: '600' }]}>{t.close}</Text>
        </Press>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  actions: { flexDirection: 'row', gap: 12 },
  title: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 4 },
  titleStack: { flexShrink: 1, minWidth: 0 },
  titleText: { flexShrink: 1, fontSize: 16, lineHeight: 20, fontWeight: '600', letterSpacing: -0.2 },
  coachText: { fontSize: 12, lineHeight: 16 },
  band: { marginHorizontal: 16, marginTop: 4, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bandButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
