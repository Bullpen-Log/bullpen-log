import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Text } from 'react-native';
import { rpc } from '~/lib/rpc';
import type { CoachLocale } from '@/lib/coach/locale';
import { useAppCoachLocale } from '~/lib/app-language';
import { CONTROL, TYPE, usePalette } from '~/lib/ui';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { Press } from '~/shell/press';

export function useRecordCoach(enabled: boolean) {
  const allowed = canOpen('/coach-chat', useRelease());
  const [active, setActive] = useState(false);
  useFocusEffect(useCallback(() => {
    let live = true;
    setActive(false);
    if (enabled && allowed) void rpc<{ active: boolean }>('coach-chat.loadCoachInboxStatus')
      .then(status => { if (live) setActive(status.active); }).catch(() => {});
    return () => { live = false; };
  }, [allowed, enabled]));
  return active && enabled && allowed;
}

/** 기록 → 코치 단추 글(2026-12-11 감사 26 — 예전에는 영어 · 일본어 앱에서도 한국어). 순수 */
export const RECORD_COACH_TITLE: Readonly<Record<CoachLocale, Record<'velocity' | 'report' | 'week', string>>> = {
  ko: { velocity: '이 구속 기록 코치에게 묻기', report: '이 리포트 코치에게 묻기', week: '이번 주 계획 코치에게 묻기' },
  en: { velocity: 'Ask your coach about this velocity record', report: 'Ask your coach about this report', week: 'Ask your coach about this week’s plan' },
  ja: { velocity: 'この球速記録をコーチに聞く', report: 'このレポートをコーチに聞く', week: '今週の計画をコーチに聞く' },
};

export function RecordCoachLink({ kind, id, label, jobId }: { kind: 'velocity' | 'report' | 'week'; id: string; label: string; jobId?: string }) {
  const c = usePalette();
  const title = RECORD_COACH_TITLE[useAppCoachLocale()][kind];
  return <Press accessibilityRole="button" onPress={() => pushOpen({ pathname: '/coach-chat', params: { kind, id, label, ...(jobId ? { jobId } : {}) } })}
    style={{ minHeight: CONTROL.compact, justifyContent: 'center', paddingHorizontal: 12 }}>
    <Text style={{ ...TYPE.buttonCompact, color: c.link }}>{title}</Text>
  </Press>;
}
