import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Switch, Text, View } from 'react-native';
import { coachName } from '@/lib/coach/names';
import { COACH_IDS, coachSwitchCopy, speechLabel, strongCopy, stylePreview, toughWarningCopy, type StylePatch } from '@/lib/coach/style';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { coachCopy } from './i18n';
import {
  draftFrom,
  isDirty,
  isLegacyFirm,
  previewStrength,
  saveKind,
  shownStrong,
  stepDraft,
  warningSpeech,
  type DraftEvent,
  type StyleSave,
  type StyleView,
} from './style-draft';

/**
 * 코치 설정 › 내 코치(2026-12-09 → 2026-12-11 COACH-FINAL-DEC11) — 고르기 · 미리보기는 이 화면 안에서만. 규칙은 style-draft.ts(순수, 시험 있음).
 * 코치를 바꾸면 확인을 먼저 묻고(lib/coach/style.ts coachSwitchCopy), 말투만 바꾸면 [저장]. 김강단 강한 표현 스위치는 누를 때 저장 — 켤 때는
 * 거친 코칭 경고(toughWarningCopy — 지금 언어 · 고른 말투의 실제 미리보기)를 확인해야 켜진다. 취소 · 닫기면 이전 설정 그대로.
 * 예전 판의 단호한 말투 계정은 켜진 채 안내 한 줄과 같은 경고를 여는 단추. 이름은 화면 언어(lib/coach/names.ts), 글은 i18n.ts.
 * 저장하는 동안 단추를 막고(한 번에 하나), 서버가 돌려준 값을 그린다. 실패하면 마지막으로 저장된 코치를 그대로 보이고 [다시 시도].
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
  saved: StyleView;
  busy: boolean;
  onSave: (patch: StylePatch, coachChanged: boolean, kind: ReturnType<typeof saveKind>) => Promise<StyleSaveResult>;
}) {
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const [draft, setDraft] = useState(() => draftFrom(saved));
  const [error, setError] = useState<string | null>(null);
  /* 실패한 저장 — [다시 시도]가 같은 바꾸기를 다시 보낸다 */
  const [failed, setFailed] = useState<StyleSave | null>(null);
  const overlayTitle = useRef<ComponentRef<typeof View>>(null);

  /* 경고 · 확인 창이 뜨면 화면 읽기 초점을 그 제목으로 */
  useEffect(() => {
    if (draft.overlay === 'none') return;
    const timer = setTimeout(() => {
      if (overlayTitle.current) AccessibilityInfo.sendAccessibilityEvent?.(overlayTitle.current, 'focus');
    }, 120);
    return () => clearTimeout(timer);
  }, [draft.overlay]);

  async function run(save: StyleSave) {
    setError(null);
    const r = await onSave(save.patch, save.coachChanged, saveKind(save));
    setDraft((cur) => stepDraft(cur, saved, { type: 'settled', ok: r.ok }).state);
    if (r.ok) {
      setFailed(null);
      return;
    }
    setFailed(save);
    setError(r.error);
  }
  function dispatch(e: DraftEvent) {
    const r = stepDraft(draft, saved, e);
    setDraft(r.state);
    if (r.save) void run(r.save);
  }

  const savedName = coachName(saved.coach, locale);
  const draftName = coachName(draft.coach, locale);
  const strong = shownStrong(draft, saved);
  const sc = strongCopy(locale);

  if (draft.overlay === 'warning') {
    const w = toughWarningCopy(locale, warningSpeech(draft));
    return (
      <View style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]} accessibilityViewIsModal onAccessibilityEscape={() => dispatch({ type: 'warningCancel' })}>
        <View ref={overlayTitle} accessible accessibilityRole="header" accessibilityLabel={w.title}>
          <Text style={[TYPE.card, { color: c.ink }]}>{w.title}</Text>
        </View>
        <Text style={[TYPE.body, { color: c.ink }]}>{w.body}</Text>
        <View style={[st.preview, { borderColor: c.line, backgroundColor: c.card }]} accessible accessibilityLabel={t.pickerPreviewA11y(w.preview)}>
          <Text style={[TYPE.sub, { color: c.muted }]}>{w.previewLabel}</Text>
          <Text style={[TYPE.body, { color: c.ink }]}>{w.preview}</Text>
        </View>
        <View style={st.actions}>
          <ActionButton compact tone="secondary" label={w.cancel} disabled={busy} onPress={() => dispatch({ type: 'warningCancel' })} />
          <ActionButton compact label={w.confirm} busy={busy} disabled={busy} onPress={() => dispatch({ type: 'warningConfirm' })} />
        </View>
      </View>
    );
  }

  if (draft.overlay === 'switch') {
    const copy = coachSwitchCopy(draft.coach, locale);
    return (
      <View style={[st.confirm, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]} accessibilityViewIsModal onAccessibilityEscape={() => dispatch({ type: 'switchCancel' })}>
        <View ref={overlayTitle} accessible accessibilityRole="header" accessibilityLabel={copy.title}>
          <Text style={[TYPE.card, { color: c.ink }]}>{copy.title}</Text>
        </View>
        <Text style={[TYPE.body, { color: c.ink }]}>{copy.body}</Text>
        <View style={st.actions}>
          <ActionButton compact tone="secondary" label={copy.cancel} disabled={busy} onPress={() => dispatch({ type: 'switchCancel' })} />
          <ActionButton compact label={copy.confirm} busy={busy} disabled={busy} onPress={() => dispatch({ type: 'switchConfirm' })} />
        </View>
      </View>
    );
  }

  const coachChanged = draft.coach !== saved.coach;
  const preview = stylePreview(draft.coach, draft.speech[draft.coach], previewStrength(draft, saved), locale);
  return (
    <View style={st.wrap}>
      <View
        style={[st.current, { backgroundColor: c.skyTint }]}
        accessible
        accessibilityLabel={t.pickerCurrentA11y(savedName.a11y, speechLabel(saved.speech[saved.coach], locale))}
      >
        <Icon name="user-round" size={19} color={c.link} />
        <Text style={[TYPE.body, st.grow, { color: c.ink, fontWeight: '700' }]}>{t.pickerCurrent(savedName.full)}</Text>
      </View>

      <Text style={[TYPE.card, { color: c.muted }]}>{t.pickerChoose}</Text>
      <View accessibilityRole="radiogroup" style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
        {COACH_IDS.map((id, i) => {
          const on = id === draft.coach;
          const n = coachName(id, locale);
          return (
            <Press
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={`${n.a11y}${id === saved.coach ? t.pickerCurrentMark : ''}`}
              accessibilityHint={n.blurb}
              disabled={busy}
              onPress={() => dispatch({ type: 'pickCoach', coach: id })}
              style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
            >
              <Icon name={on ? 'circle-dot' : 'circle'} size={20} color={on ? c.action : c.muted} />
              <View style={st.grow}>
                <Text style={[TYPE.body, { color: c.ink, fontWeight: on ? '700' : '500' }]}>{n.full}</Text>
                {n.reading ? <Text style={[TYPE.sub, { color: c.muted }]}>{n.reading}</Text> : null}
                <Text style={[TYPE.sub, { color: c.muted }]}>{n.blurb}</Text>
              </View>
            </Press>
          );
        })}
      </View>

      <Text style={[TYPE.card, { color: c.muted }]}>{t.pickerSpeechHeading(draftName.full)}</Text>
      <View accessibilityRole="radiogroup" style={st.segments}>
        {(['polite', 'casual'] as const).map((v) => {
          const on = draft.speech[draft.coach] === v;
          const label = speechLabel(v, locale);
          return (
            <Press
              key={v}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={t.pickerSpeechA11y(draftName.a11y, label)}
              disabled={busy}
              onPress={() => dispatch({ type: 'pickSpeech', value: v })}
              style={[st.segment, { borderColor: on ? c.action : c.line, backgroundColor: on ? withAlpha(c.action, 0.12) : c.card }]}
            >
              <Text style={[TYPE.body, { color: on ? c.action : c.ink, fontWeight: on ? '700' : '500', textAlign: 'center' }]}>{label}</Text>
            </Press>
          );
        })}
      </View>

      {draft.coach === 'kang' && (
        <View style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
          <View style={st.row}>
            <View style={st.grow}>
              <Text style={[TYPE.body, { color: c.ink }]}>{sc.label}</Text>
              <Text style={[TYPE.sub, { color: c.muted }]}>{sc.sub}</Text>
            </View>
            <Switch
              disabled={busy}
              accessibilityLabel={sc.label}
              accessibilityHint={strong.on ? undefined : t.pickerToughHint}
              value={strong.on}
              onValueChange={(on) => dispatch({ type: 'toggleStrong', on })}
              trackColor={{ true: c.action }}
            />
          </View>
          {isLegacyFirm(draft, saved) && (
            <View style={[st.legacy, { borderTopColor: c.line }]}>
              <Text style={[TYPE.sub, { color: c.ink }]}>{sc.legacyNote}</Text>
              <ActionButton compact tone="secondary" label={sc.legacyAction} disabled={busy} onPress={() => dispatch({ type: 'legacyAction' })} />
            </View>
          )}
        </View>
      )}

      <View style={[st.preview, { borderColor: c.line }]} accessible accessibilityLabel={t.pickerPreviewA11y(preview)}>
        <Text style={[TYPE.sub, { color: c.muted }]}>{t.pickerPreview}</Text>
        <Text style={[TYPE.body, { color: c.ink }]}>{preview}</Text>
      </View>

      {!!error && (
        <View style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]} accessibilityLiveRegion="polite">
          <Text style={[TYPE.body, { color: c.ink }]}>{error}</Text>
          <Text style={[TYPE.sub, { color: c.muted }]}>{t.pickerStillCurrent(savedName.full)}</Text>
          {failed && (
            <ActionButton compact tone="secondary" label={t.retry} busy={busy} disabled={busy} onPress={() => dispatch({ type: 'resend', save: failed })} />
          )}
        </View>
      )}

      <ActionButton
        label={coachChanged ? t.pickerSwitch : t.save}
        busy={busy && draft.inFlight !== null && saveKind(draft.inFlight) === 'style'}
        disabled={busy || !isDirty(draft, saved)}
        onPress={() => dispatch({ type: 'save' })}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 12 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 16 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, overflow: 'hidden', borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12 },
  legacy: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 12, gap: 10, alignItems: 'flex-start' },
  grow: { flex: 1, gap: 4 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, paddingHorizontal: 8 },
  preview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 6 },
  confirm: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
