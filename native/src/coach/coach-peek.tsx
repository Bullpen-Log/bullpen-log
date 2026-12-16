import { useIsFocused, router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COACH_IDS, type CoachId } from '@/lib/coach/style';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useScreenSettled } from '~/shell/transition';
import { coachAvatar } from './chat-edges';
import { CoachAvatarView } from './chat-veil';
import { uxCopy } from './i18n-ux';
import { tripSeqOf } from './trip-model';
import { reportTrip, stopTrip, useTrip } from './trip-store';

/**
 * 코치가 연 화면 위의 작은 코치(COACH-V2-1216 3절) — 답 한 마디와 돌아가기. 화면이 실제로 그려진 뒤에만 보인다.
 * 돌아가기는 화면을 한 장 걷을 뿐이라 코치 대화 · 그 밑의 원래 화면(탭 · 기간 · 거르기 · 굴린 자리 · 쓰던 글)이 그대로 있다. 닫기는 이 화면에 머문다.
 */
const recordOf = (params: unknown): string | null => {
  const v = (params as { focusLog?: unknown } | undefined)?.focusLog;
  return typeof v === 'string' && v ? v : null;
};
export function CoachPeekHost({ route, params, children }: { route: string; params: unknown; children: ReactNode }) {
  const { trip } = useTrip();
  const record = recordOf(params);
  const seq = tripSeqOf((params as { trip?: unknown } | undefined)?.trip);
  const here = trip?.route === route && trip.record === record && trip.seq === seq;
  return (
    <View style={styles.fill}>
      {children}
      {here ? <Peek key={trip.seq} route={route} record={record} seq={trip.seq} /> : null}
    </View>
  );
}

function Peek({ route, record, seq }: { route: string; record: string | null; seq: number }) {
  const c = usePalette();
  const u = uxCopy(useAppCoachLocale());
  const locale = useAppCoachLocale();
  const inset = useSafeAreaInsets();
  const { trip } = useTrip();
  const focused = useIsFocused();
  const settled = useScreenSettled();
  /* 기록을 여는 화면은 그 화면이 기록을 찾은 뒤 스스로 알린다(pitch/[date].tsx). 화면만 여는 것은 다 그려지면 */
  useEffect(() => {
    if (record == null && focused && settled) reportTrip(route, null, true, seq);
  }, [record, focused, settled, route, seq]);
  const text = trip?.state === 'shown' ? trip.reply : trip?.state === 'missing' ? u.peekMissing : trip?.state === 'unsure' ? u.peekUnsure : null;
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  /* 이 화면을 떠나면 여행은 끝 — 다른 길로 다시 와도 지난 답이 뜨지 않게 */
  useEffect(() => () => stopTrip(seq), [seq]);
  if (!trip || !text) return null;
  const coach = (COACH_IDS as readonly string[]).includes(trip.coach ?? '') ? (trip.coach as CoachId) : null;
  return (
    /* 이 화면 위에 다른 화면이 얹히면 덮인 카드는 화면 읽기와 손가락에서 뺀다 — 걷히면 그대로 돌아온다 */
    <Animated.View pointerEvents={focused ? 'auto' : 'none'} accessibilityElementsHidden={!focused} importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'} entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)} style={[styles.card, { bottom: inset.bottom + 12, backgroundColor: c.card, borderColor: c.line, boxShadow: c.float }]}>
      <View style={styles.row}>
        <CoachAvatarView avatar={coachAvatar(coach, locale)} size={32} c={c} />
        <Text numberOfLines={6} style={[TYPE.body, styles.text, { color: c.ink }]}>{text}</Text>
        <Press accessibilityRole="button" accessibilityLabel={u.peekClose} hitSlop={6} onPress={() => stopTrip(seq)} style={styles.close}>
          <Icon name="x" size={18} color={c.muted} />
        </Press>
      </View>
      <ActionButton compact tone="secondary" label={u.peekReturn} onPress={() => router.back()} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { position: 'absolute', left: 12, right: 12, maxWidth: 560, alignSelf: 'center', borderRadius: 20, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  text: { flex: 1, minWidth: 0, paddingTop: 4 },
  close: { width: 44, height: 44, marginTop: -6, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
});
