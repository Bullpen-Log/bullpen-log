import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Switch, Text, View } from 'react-native';
import type { CoachStyleView } from '@/app/actions/coach-chat';
import { COACH_BLURBS, COACH_IDS, COACH_NAMES, SPEECH_LABELS, coachSwitchCopy, stylePreview, type CoachId, type Speech, type StylePatch } from '@/lib/coach/style';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 코치 설정 › 내 코치(2026-12-09, docs/work-orders/coach-account-style-2026-12-09.md 2절) — 고르기 · 미리보기는 이 화면 안에서만(저장 안 함).
 * 코치를 바꾸면 확인을 먼저 묻고, [코치 바꾸기]에서 한 번만 저장한다(코치 · 그 코치의 말투 · 강한 표현을 한 번에). 말투 · 강한 표현만 바꾸면 [저장].
 * 저장하는 동안 단추를 막고, 서버가 돌려준 값을 그린다. 실패하면 마지막으로 저장된 코치를 그대로 보이고 [다시 시도].
 * 강한 표현은 김강단 코치만 보이고 기본은 꺼짐.
 */
export type StyleSaveResult = { ok: true } | { ok: false; error: string };

export function CoachStylePicker({
  c,
  saved,
  busy,
  onSave,
}: {
  c: Palette;
  /** 마지막으로 저장된(서버가 확인한) 값 */
  saved: CoachStyleView;
  busy: boolean;
  onSave: (patch: StylePatch, coachChanged: boolean) => Promise<StyleSaveResult>;
}) {
  const [coach, setCoach] = useState<CoachId>(saved.coach);
  const [speech, setSpeech] = useState<Record<CoachId, Speech>>(saved.speech);
  const [strong, setStrong] = useState(saved.kangStrong);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* 실패한 저장 — [다시 시도]가 같은 바꾸기를 다시 보낸다 */
  const [retry, setRetry] = useState<{ patch: StylePatch; coachChanged: boolean } | null>(null);
  const confirmTitle = useRef<ComponentRef<typeof View>>(null);

  /* 확인 창이 뜨면 화면 읽기 초점을 그 제목으로 */
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => {
      if (confirmTitle.current) AccessibilityInfo.sendAccessibilityEvent?.(confirmTitle.current, 'focus');
    }, 120);
    return () => clearTimeout(t);
  }, [confirming]);

  const coachChanged = coach !== saved.coach;
  const patch: StylePatch = {
    ...(coachChanged ? { coach } : {}),
    ...(speech[coach] !== saved.speech[coach] ? { speech: { coach, value: speech[coach] } } : {}),
    ...(coach === 'kang' && strong !== saved.kangStrong ? { kangStrong: strong } : {}),
  };
  const dirty = Object.keys(patch).length > 0;
  const showStrong = coach === 'kang';

  async function submit(p: StylePatch, changed: boolean) {
    setError(null);
    const r = await onSave(p, changed);
    setConfirming(false);
    if (r.ok) {
      setRetry(null);
      return;
    }
    setRetry({ patch: p, coachChanged: changed });
    setError(r.error);
  }

  if (confirming) {
    const copy = coachSwitchCopy(coach);
    return (
      <View style={[st.confirm, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
        <View ref={confirmTitle} accessible accessibilityRole="header" accessibilityLabel={copy.title}>
          <Text style={[TYPE.card, { color: c.ink }]}>{copy.title}</Text>
        </View>
        <Text style={[TYPE.body, { color: c.ink }]}>{copy.body}</Text>
        <View style={st.actions}>
          <ActionButton compact tone="secondary" label={copy.cancel} disabled={busy} onPress={() => setConfirming(false)} />
          <ActionButton compact label={copy.confirm} busy={busy} disabled={busy} onPress={() => void submit(patch, true)} />
        </View>
      </View>
    );
  }

  return (
    <View style={st.wrap}>
      <View style={[st.current, { backgroundColor: c.skyTint }]} accessible accessibilityLabel={`지금 코치, ${saved.name}, ${SPEECH_LABELS[saved.speech[saved.coach]]}`}>
        <Icon name="user-round" size={19} color={c.link} />
        <Text style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>지금 코치 · {saved.name}</Text>
      </View>

      <Text style={[TYPE.card, { color: c.muted }]}>코치 고르기</Text>
      <View accessibilityRole="radiogroup" style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
        {COACH_IDS.map((id, i) => {
          const on = id === coach;
          return (
            <Press
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={`${COACH_NAMES[id]}${id === saved.coach ? ', 지금 코치' : ''}`}
              accessibilityHint={COACH_BLURBS[id]}
              disabled={busy}
              onPress={() => setCoach(id)}
              style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
            >
              <Icon name={on ? 'circle-dot' : 'circle'} size={20} color={on ? c.action : c.muted} />
              <View style={st.grow}>
                <Text style={[TYPE.body, { color: c.ink, fontWeight: on ? '700' : '500' }]}>{COACH_NAMES[id]}</Text>
                <Text style={[TYPE.sub, { color: c.muted }]}>{COACH_BLURBS[id]}</Text>
              </View>
            </Press>
          );
        })}
      </View>

      <Text style={[TYPE.card, { color: c.muted }]}>{COACH_NAMES[coach]} 말투</Text>
      <View accessibilityRole="radiogroup" style={st.segments}>
        {(['polite', 'casual'] as const).map((v) => {
          const on = speech[coach] === v;
          return (
            <Press
              key={v}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={`${COACH_NAMES[coach]} ${SPEECH_LABELS[v]}`}
              disabled={busy}
              onPress={() => setSpeech((cur) => ({ ...cur, [coach]: v }))}
              style={[st.segment, { borderColor: on ? c.action : c.line, backgroundColor: on ? withAlpha(c.action, 0.12) : c.card }]}
            >
              <Text style={[TYPE.body, { color: on ? c.action : c.ink, fontWeight: on ? '700' : '500' }]}>{SPEECH_LABELS[v]}</Text>
            </Press>
          );
        })}
      </View>

      {showStrong && (
        <View style={[st.group, st.row, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
          <View style={st.grow}>
            <Text style={[TYPE.body, { color: c.ink }]}>강한 표현</Text>
            <Text style={[TYPE.sub, { color: c.muted }]}>단호한 말로 바로 하자고 해요. 쉬어야 하는 날에는 밀지 않아요.</Text>
          </View>
          <Switch disabled={busy} accessibilityLabel="강한 표현" value={strong} onValueChange={setStrong} trackColor={{ true: c.action }} />
        </View>
      )}

      <View style={[st.preview, { borderColor: c.line }]} accessible accessibilityLabel={`미리보기, ${stylePreview(coach, speech[coach], showStrong && strong)}`}>
        <Text style={[TYPE.sub, { color: c.muted }]}>미리보기</Text>
        <Text style={[TYPE.body, { color: c.ink }]}>{stylePreview(coach, speech[coach], showStrong && strong)}</Text>
      </View>

      {!!error && (
        <View style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]} accessibilityLiveRegion="polite">
          <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
          <Text style={[TYPE.sub, { color: c.muted }]}>지금 코치는 {saved.name}예요.</Text>
          {retry && <ActionButton compact tone="secondary" label="다시 시도" busy={busy} disabled={busy} onPress={() => void submit(retry.patch, retry.coachChanged)} />}
        </View>
      )}

      <ActionButton
        label={coachChanged ? '이 코치로 바꾸기' : '저장'}
        busy={busy && !confirming}
        disabled={busy || !dirty}
        onPress={() => (coachChanged ? setConfirming(true) : void submit(patch, false))}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 12 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 16 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12 },
  grow: { flex: 1, gap: 4 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1 },
  preview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 6 },
  confirm: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
