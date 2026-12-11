import { ActionButton } from '~/shell/action-button';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useAppCoachLocale } from '~/lib/app-language';
import { cacheEpoch } from '~/lib/store';
import { TYPE, usePalette } from '~/lib/ui';
import { loadMe, resetMe } from '~/pitch/api';
import { Press } from '~/shell/press';
import { coachCopy } from './i18n';

/** Admin-granted access. Opening the inquiry never sends it or grants an entitlement. */
export function CoachAccessActions({ onGranted }: { onGranted?: () => void }) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const check = async () => {
    if (pending.current) return;
    pending.current = true;
    const epoch = cacheEpoch();
    const current = () => mounted.current && epoch === cacheEpoch();
    setBusy(true);
    setMessage(null);
    try {
      resetMe();
      const me = await loadMe();
      if (!current()) return;
      if (me.coachPaid) {
        if (onGranted) onGranted();
        else router.push('/coach-start' as Href);
      } else setMessage(t.accessNotYet);
    } catch {
      if (current())
        setMessage(t.accessCheckFailed);
    } finally {
      pending.current = false;
      if (current()) setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <Text style={[TYPE.body, { color: c.muted }]}>
        {t.accessBody}
      </Text>
      <ActionButton label={t.accessInquiry} onPress={() => router.push('/support/inquiries/new?topic=coach' as Href)} />
      <Press
        accessibilityRole="button"
        disabled={busy}
        accessibilityState={{ disabled: busy }}
        onPress={() => void check()}
        style={{ minHeight: 44, padding: 12 }}
      >
        <Text style={[TYPE.buttonCompact, { color: c.link, textAlign: 'center' }]}>
          {busy ? t.accessChecking : t.accessRecheck}
        </Text>
      </Press>
      <Press
        accessibilityRole="link"
        onPress={() => router.push('/support/inquiries' as Href)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Text style={[TYPE.sub, { color: c.link, textAlign: 'center' }]}>
          {t.accessMyInquiries}
        </Text>
      </Press>
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[TYPE.sub, { color: c.muted }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}
