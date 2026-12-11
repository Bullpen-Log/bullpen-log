import { useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { replyCoachNudge } from '@/app/actions/coach-notify';
import { coachName } from '@/lib/coach/names';
import { useAppCoachLocale } from '~/lib/app-language';
import { CONTROL, RADIUS, TYPE, usePalette } from '~/lib/ui';
import { toast } from '~/shell/toast';
import { coachRpc } from './coach-rpc';
import { coachCopy } from './i18n';

/**
 * 김강단 시작 알림을 눌러 온 화면의 띠(2026-12-11 COACH-AUDIT-FIX 10) — 알림이 연 곳(트레이닝)은 그대로 두고, 위에 '시작했습니다 · 오늘은 쉽니다'를 묻는다.
 * 답은 그 알림 줄(nudge) · 그날(date)에만 묶여 서버가 이 계정 것인지 · 오늘인지 다시 본다(coach-notify.replyCoachNudge). 운동 기록은 만들지 않는다.
 * 지난 알림 · 다른 계정 알림이면 아무것도 바꾸지 않고 그 언어의 안내만. 닫거나 로그아웃하면 사라진다.
 */
type Intent = { nudge: string; date: string | null; owner: string };
let current: Intent | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

const pad = (n: number) => String(n).padStart(2, '0');
/** 이 기기의 오늘(기기 시간대) */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/**
 * 알림이 연 화면이 실제로 열린 뒤에만(그 계정 · 그날) — 김강단 시작 알림(nudge 번호가 있는 것)만. 정책에 막혀 안 열렸으면 부르지 않는다(index.tsx).
 * 다른 날 알림이면 띠를 띄우지 않는다(누른 것은 화면만 연다 — 아무것도 바꾸지 않는다).
 */
export function setKangIntent(data: unknown, owner: string | null) {
  const d = data && typeof data === 'object' ? (data as { nudge?: unknown; date?: unknown }) : null;
  if (!owner || !d || typeof d.nudge !== 'string' || !/^[0-9a-f-]{36}$/i.test(d.nudge)) return;
  const date = typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : null;
  if (date && date !== localToday()) return;
  current = { nudge: d.nudge, date, owner };
  emit();
}
/** 계정이 바뀌면 그 계정 것이 아닌 띠는 걷는다 */
export function keepKangFor(owner: string | null) {
  if (current && current.owner !== owner) clearKangIntent();
}
export function clearKangIntent() {
  if (!current) return;
  current = null;
  emit();
}

type Reply = Awaited<ReturnType<typeof replyCoachNudge>>;

export function KangBanner() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const intent = useSyncExternalStore(subscribe, () => current);
  const [busy, setBusy] = useState(false);
  if (!intent) return null;
  const answer = async (kind: 'done' | 'skip') => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await coachRpc<Reply>('coach-notify.replyCoachNudge', { kind, nudge: intent.nudge, ...(intent.date ? { date: intent.date } : {}) });
      if (r.ok) {
        clearKangIntent();
        toast(t.notifyReplyDone);
        return;
      }
      if (r.code === 'expired' || r.code === 'not-found') {
        clearKangIntent();
        toast(t.kangBannerExpired, 'info');
        return;
      }
      toast(r.error || t.notifyReplyFailed, 'error');
    } catch {
      toast(t.notifyReplyFailed, 'error');
    } finally {
      setBusy(false);
    }
  };
  const title = t.kangBannerTitle(coachName('kang', locale).full);
  return (
    <View style={[styles.wrap, { top: inset.top + 8 }]} accessibilityRole="alert" onLayout={() => AccessibilityInfo.announceForAccessibility(title)}>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line, boxShadow: c.floatHero }]}>
        <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void answer('done')} style={[styles.btn, { backgroundColor: c.action }]}>
            <Text style={[styles.btnText, { color: c.onAction }]}>{t.kangBannerDone}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void answer('skip')} style={[styles.btn, { borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }]}>
            <Text style={[styles.btnText, { color: c.ink }]}>{t.kangBannerSkip}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t.kangBannerClose} onPress={clearKangIntent} style={styles.close}>
            <Text style={[styles.btnText, { color: c.muted }]}>{t.kangBannerClose}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 90 },
  card: { borderRadius: RADIUS.card, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  title: { ...TYPE.body },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  btn: { minHeight: CONTROL.compact, borderRadius: RADIUS.pill, paddingHorizontal: 14, justifyContent: 'center' },
  btnText: { ...TYPE.buttonCompact },
  close: { minHeight: CONTROL.compact, paddingHorizontal: 8, justifyContent: 'center', marginLeft: 'auto' },
});
