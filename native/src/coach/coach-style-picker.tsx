import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { coachName } from '@/lib/coach/names';
import { COACH_IDS, coachSwitchCopy, speechLabel, strongCopy, stylePreview, toughWarningCopy, type StylePatch } from '@/lib/coach/style';
import { useAppCoachLocale } from '~/lib/app-language';
import { TYPE, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { coachAvatar } from './chat-edges';
import { CoachAvatarView } from './chat-veil';
import { coachCopy } from './i18n';
import { uxCopy } from './i18n-ux';
import {
  draftFrom,
  isDirty,
  isLegacyFirm,
  outcomeAfter,
  pickerStatus,
  previewStrength,
  saveKind,
  settleSave,
  shownStrong,
  stepDraft,
  warningSpeech,
  type DraftEvent,
  type PickerStatus,
  type SaveOutcome,
  type StyleSave,
  type StyleSaveResult,
  type StyleView,
} from './style-draft';

/**
 * 코치 설정 › 내 코치(2026-12-09 → 2026-12-11 COACH-FINAL-DEC11) — 고르기 · 미리보기는 이 화면 안에서만. 규칙은 style-draft.ts(순수, 시험 있음).
 * 코치를 바꾸면 확인을 먼저 묻고(lib/coach/style.ts coachSwitchCopy), 말투만 바꾸면 [저장]. 김강단 강한 표현 스위치는 누를 때 저장 — 켤 때는
 * 거친 코칭 경고(toughWarningCopy — 지금 언어 · 고른 말투의 실제 미리보기)를 확인해야 켜진다. 취소 · 닫기면 이전 설정 그대로.
 * 예전 판의 단호한 말투 계정은 켜진 채 안내 한 줄과 같은 경고를 여는 단추. 이름은 화면 언어(lib/coach/names.ts), 글은 i18n.ts.
 * 저장하는 동안 단추를 막고(한 번에 하나), 서버가 돌려준 값을 그린다. 실패하면 마지막으로 저장된 코치를 그대로 보이고 [다시 시도].
 * COACH-UX-135 1: 저장 중 · 실패 · 저장 전 · 적용됨은 맨 위 띠 바로 밑 한 줄(PickerStatusStrip — 스크롤 없이 보인다). 실패하면 이유 · 지금 코치 유지 ·
 * [다시 시도](보낸 바꾸기 그대로)를 읽어 주고 초점을 옮긴다. 고른 코치 줄은 '저장 전' 표시. 다른 계정으로 바뀐 뒤 끝난 저장(stale)은 표시 없이 초안을 되돌린다.
 */
export type { StyleSaveResult } from './style-draft';

export function CoachStylePicker({
  c,
  saved,
  busy,
  onSave,
  onStatus,
}: {
  c: Palette;
  /** 마지막으로 저장된(서버가 확인한) 값 */
  saved: StyleView;
  busy: boolean;
  onSave: (patch: StylePatch, coachChanged: boolean, kind: ReturnType<typeof saveKind>) => Promise<StyleSaveResult>;
  /** 저장을 보냈거나 실패했다 — 부르는 쪽이 맨 위(상태 줄)로 올린다 */
  onStatus?: () => void;
}) {
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  const [draft, setDraft] = useState(() => draftFrom(saved));
  /* 마지막 저장의 끝 — 실패면 보낸 저장 그대로([다시 시도]가 같은 바꾸기를 다시 보낸다) */
  const [outcome, setOutcome] = useState<SaveOutcome>(null);
  const overlayTitle = useRef<ComponentRef<typeof View>>(null);
  const statusRef = useRef<ComponentRef<typeof View>>(null);

  /* 경고 · 확인 창이 뜨면 화면 읽기 초점을 그 제목으로 */
  useEffect(() => {
    if (draft.overlay === 'none') return;
    const timer = setTimeout(() => {
      if (overlayTitle.current) AccessibilityInfo.sendAccessibilityEvent?.(overlayTitle.current, 'focus');
    }, 120);
    return () => clearTimeout(timer);
  }, [draft.overlay]);

  async function run(save: StyleSave) {
    onStatus?.();
    const r = await onSave(save.patch, save.coachChanged, saveKind(save));
    const done = settleSave(save, r.ok || 'stale' in r || r.error ? r : { ok: false, error: save.coachChanged ? t.pickerSwitchFailed : t.pickerSaveFailed });
    setDraft((cur) => (done.reset ? draftFrom(saved) : stepDraft(cur, saved, { type: 'settled', ok: r.ok }).state));
    setOutcome(done.outcome);
    if (done.outcome?.kind !== 'failed') return;
    /* 실패 — 이유와 지금 코치 유지를 읽어 주고 상태 줄로 초점(다시 시도가 바로 옆) */
    onStatus?.();
    AccessibilityInfo.announceForAccessibility(`${done.outcome.error} ${u.pickerKeeps(coachName(saved.coach, locale).full)}`);
    setTimeout(() => {
      if (statusRef.current) AccessibilityInfo.sendAccessibilityEvent?.(statusRef.current, 'focus');
    }, 150);
  }
  function dispatch(e: DraftEvent) {
    const r = stepDraft(draft, saved, e);
    setDraft(r.state);
    setOutcome((o) => outcomeAfter(o, e));
    if (r.save) void run(r.save);
  }

  const status = pickerStatus(draft, saved, outcome);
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
        <CoachAvatarView avatar={coachAvatar(saved.coach, locale, saved.kangStrong)} size={30} c={c} />
        <Text style={[TYPE.body, st.grow, { color: c.ink, fontWeight: '700' }]}>{t.pickerCurrent(savedName.full)}</Text>
      </View>
      <PickerStatusStrip
        c={c}
        status={status}
        savedName={savedName.full}
        busy={busy}
        viewRef={statusRef}
        onRetry={(save) => dispatch({ type: 'resend', save })}
      />

      <Text style={[TYPE.card, { color: c.muted }]}>{t.pickerChoose}</Text>
      <View accessibilityRole="radiogroup" style={[st.group, { backgroundColor: c.card, borderColor: withAlpha(c.ink, 0.15) }]}>
        {COACH_IDS.map((id, i) => {
          const on = id === draft.coach;
          const n = coachName(id, locale);
          /* 골랐지만 아직 저장 안 한 코치 — 대화 · 위 띠는 저장된 코치 그대로라 줄에 따로 표시 */
          const unsaved = on && id !== saved.coach;
          return (
            <Press
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={`${n.a11y}${id === saved.coach ? t.pickerCurrentMark : ''}${unsaved ? u.pickerUnsavedMarkA11y : ''}`}
              accessibilityHint={n.blurb}
              disabled={busy}
              onPress={() => dispatch({ type: 'pickCoach', coach: id })}
              style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
            >
              <CoachAvatarView avatar={coachAvatar(id, locale, saved.kangStrong)} size={40} c={c} />
              <View style={st.grow}>
                <Text style={[TYPE.body, { color: c.ink, fontWeight: on ? '700' : '500' }]}>
                  {n.full}
                  {unsaved ? <Text style={[TYPE.sub, { color: c.warn, fontWeight: '600' }]}>{u.pickerUnsavedMark}</Text> : null}
                </Text>
                {n.reading ? <Text style={[TYPE.sub, { color: c.muted }]}>{n.reading}</Text> : null}
                <Text style={[TYPE.sub, { color: c.muted }]}>{n.blurb}</Text>
              </View>
              <Icon name={on ? 'circle-dot' : 'circle'} size={20} color={on ? c.action : c.muted} />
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

      <ActionButton
        label={coachChanged ? t.pickerSwitch : t.save}
        busy={busy && draft.inFlight !== null && saveKind(draft.inFlight) === 'style'}
        disabled={busy || !isDirty(draft, saved)}
        onPress={() => dispatch({ type: 'save' })}
      />
    </View>
  );
}

/**
 * 맨 위 상태 줄(COACH-UX-135 1) — 저장 중(돌개) · 실패(이유 · 지금 코치 유지 · [다시 시도]) · 저장 전 · 적용됨(메인 · 주제의 다음 답변과 알림부터, 이전 답변은 그대로).
 * 실패는 경고 색 상자, 나머지는 한 줄. 화면 읽기 기능은 바뀔 때 읽는다(liveRegion — iOS 는 부르는 쪽이 읽어 준다).
 */
function PickerStatusStrip({
  c,
  status,
  savedName,
  busy,
  viewRef,
  onRetry,
}: {
  c: Palette;
  status: PickerStatus;
  savedName: string;
  busy: boolean;
  viewRef: Ref<ComponentRef<typeof View>>;
  onRetry: (save: StyleSave) => void;
}) {
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const u = uxCopy(locale);
  if (!status) return null;
  if (status.tone === 'failed')
    return (
      <View ref={viewRef} style={[st.confirm, { backgroundColor: c.warnBg, borderColor: c.warnLine }]} accessibilityLiveRegion="assertive">
        <View accessible accessibilityRole="alert" accessibilityLabel={`${u.pickerFailedTitle}. ${status.error} ${u.pickerKeeps(savedName)}`}>
          <Text style={[TYPE.body, { color: c.ink, fontWeight: '700' }]}>{u.pickerFailedTitle}</Text>
          <Text style={[TYPE.body, { color: c.ink }]}>{status.error}</Text>
          <Text style={[TYPE.sub, { color: c.muted }]}>{u.pickerKeeps(savedName)}</Text>
        </View>
        <ActionButton compact tone="secondary" label={t.retry} busy={busy} disabled={busy} onPress={() => onRetry(status.retry)} />
      </View>
    );
  const text =
    status.tone === 'saving'
      ? u.pickerSaving(savedName)
      : status.tone === 'unsaved'
        ? u.pickerUnsaved(savedName)
        : status.what === 'tough-off'
          ? u.pickerToughOffApplied()
          : u.pickerApplied();
  return (
    <View ref={viewRef} style={st.status} accessible accessibilityLiveRegion="polite" accessibilityLabel={text}>
      {status.tone === 'saving' ? (
        <ActivityIndicator size="small" color={c.action} />
      ) : (
        <Icon name={status.tone === 'applied' ? 'check' : 'info'} size={16} color={status.tone === 'applied' ? c.link : c.muted} />
      )}
      <Text style={[TYPE.sub, st.grow, { color: status.tone === 'applied' ? c.ink : c.muted }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 4 },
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
