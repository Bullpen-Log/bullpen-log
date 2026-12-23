import { LimitPeriod, selectedEnds } from '~/coach/limit-period';
import { CoachAccessActions } from '~/coach/access-actions';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { agreeHealthConsent, loadCoachStart, previewCoachWeek, saveCoachAnswer, startCoach } from '@/app/actions/coach';
import {
  COACH_LIMITS,
  COACH_MINUTES,
  COACH_PRIORITY_CHOICES,
  COACH_ROLES,
  coachMinutes,
  type CoachSaved,
  type CoachStep,
} from '@/lib/coach/answers';
import type { Weekday } from '@/lib/coach/week';
import { useAppCoachLocale } from '~/lib/app-language';
import { RpcError, rpc } from '~/lib/rpc';
import { coachCopy, type CoachCopy } from '~/coach/i18n';
import { RADIUS, CONTROL, SURFACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { ChoiceChips, StepFrame, SummaryRows } from '~/setup/frame';
import { toast } from '~/shell/toast';
import { ActionButton } from '~/shell/action-button';

/**
 * 코치 시작(앱 화면, docs/designs/ai-coach.md 10-4) — 소개 → 내 정보 확인 → (건강정보 동의) → 목표 · 등판 · 팀 훈련 · 가능 요일 · 제한 →
 * 설정 확인 → 시작. 질문은 화면마다 저장(CoachProfile 'draft' — 다시 열면 고른 값이 채워져 있다). 서버 app/actions/coach.ts.
 * 앱에 이미 있는 정보(나이 · 키 · 장비 · 수준 · 하루 시간)는 다시 묻지 않고 확인만(U4) — 다르면 설정에서 고친다.
 */
type Start = Awaited<ReturnType<typeof loadCoachStart>>;
type Preview = Awaited<ReturnType<typeof previewCoachWeek>>;
type Page = 'intro' | 'info' | 'consent' | CoachStep | 'preview';

/** 선택지 이름은 앱 언어로 — 값(서버에 보내는 것)은 그대로, 모르는 값은 원래 글 */
const labelled = <T extends string>(options: readonly { value: T; label: string }[], names: Record<string, string>) =>
  options.map((o) => ({ value: o.value, label: names[o.value] ?? o.label }));
/** 서버 · 신호 오류 글 — 신호 끊김(rpc 의 RpcError)은 앱 언어의 글로, 서버가 준 막힘 글은 그대로 */
const problemOf = (error: unknown, fallback: string) => (error instanceof Error && !(error instanceof RpcError) ? error.message : fallback);

export default function CoachStartScreen() {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [start, setStart] = useState<Start | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState<Page>('intro');
  const [a, setA] = useState<CoachSaved>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Extract<Preview, { ok: true }> | null>(null);
  const [withProgram, setWithProgram] = useState(true);

  const loadStart = useCallback(() => {
    rpc<Start>('coach.loadCoachStart').then(
      (r) => {
        setStart(r);
        setA(r.answers);
      },
      () => setFailed(true)
    );
  }, []);
  useEffect(() => {
    loadStart();
  }, [loadStart]);

  if (!start) {
    return (
      <View style={[st.center, { backgroundColor: c.page }]}>
        {failed ? <View style={{ padding: 20, gap: 12, alignItems: 'center' }}><Text style={{ color: c.ink, fontSize: 15 }}>{t.startLoadFailed}</Text><ActionButton label={t.recheck} compact onPress={() => { setFailed(false); loadStart(); }} /></View> : <ActivityIndicator />}
      </View>
    );
  }

  const order: Page[] = ['intro', 'info', ...(start.gate === 'consent' ? (['consent'] as const) : []), 'goal', 'outing', 'fixed', 'availability', 'limits', 'preview'];
  const at = order.indexOf(page);
  const go = (p: Page) => {
    setProblem(null);
    setPage(p);
  };
  const back = () => (at <= 0 ? router.back() : go(order[at - 1]));
  const next = () => go(order[at + 1]);

  const save = async (step: CoachStep, value: object) => {
    setBusy(true);
    try {
      const r = await rpc<Awaited<ReturnType<typeof saveCoachAnswer>>>('coach.saveCoachAnswer', step, value);
      if ('error' in r) return setProblem(r.error);
      setA(r.answers);
      setStart({ ...start, answers: r.answers });
      if (order[at + 1] === 'preview') await loadPreview();
      next();
    } catch (error) {
      setProblem(problemOf(error, t.startSaveFailed));
    } finally {
      setBusy(false);
    }
  };
  const loadPreview = async () => {
    const r = await rpc<Preview>('coach.previewCoachWeek');
    if ('error' in r) throw new Error(r.error);
    setPreview(r);
  };
  const agree = async () => {
    setBusy(true);
    try {
      const r = await rpc<Awaited<ReturnType<typeof agreeHealthConsent>>>('coach.agreeHealthConsent', start.health.version);
      if ('error' in r) return setProblem(r.error);
      next();
    } catch {
      setProblem(t.startSaveFailed);
    } finally {
      setBusy(false);
    }
  };
  const begin = async () => {
    setBusy(true);
    try {
      const r = await rpc<Awaited<ReturnType<typeof startCoach>>>('coach.startCoach', { program: !!preview?.suggested && withProgram });
      if ('error' in r) return setProblem(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast(t.startStarted);
      router.back();
    } catch {
      setProblem(t.startBeginFailed);
    } finally {
      setBusy(false);
    }
  };

  const frame = (title: string, desc: string | undefined, nextBtn: { label: string; onPress: () => void; disabled?: boolean }, body: React.ReactNode) => (
    <StepFrame
      step={at}
      progress={(at + 1) / order.length}
      counter={`${at + 1}/${order.length}`}
      title={title}
      desc={desc}
      problem={problem}
      back={{ label: at === 0 ? t.close : t.startPrev, onPress: back, disabled: busy }}
      next={{ ...nextBtn, disabled: busy || nextBtn.disabled }}
      c={c}
    >
      {body}
    </StepFrame>
  );

  /* 권한 없는 계정은 관리자 승인 문의 · 재확인으로. 나이 제한은 그대로. */
  if (start.gate === 'free' || start.gate === 'age')
    return frame(t.startCoachTitle, start.gate === 'free' ? t.startFreeDesc : t.startAgeDesc, { label: t.close, onPress: () => router.back() }, <><Points t={t} />{start.gate === 'free' ? <CoachAccessActions onGranted={loadStart} /> : null}</>);

  const i = start.info;
  switch (page) {
    case 'intro':
      return frame(t.startIntroTitle, t.startIntroDesc, { label: t.startBegin, onPress: next }, <Points t={t} />);
    case 'info':
      return frame(
        t.startInfoTitle,
        t.startInfoDesc,
        { label: t.startInfoConfirm, onPress: next },
        <SummaryRows
          c={c}
          rows={[
            { label: t.startAge, value: i.age == null ? t.unknown : t.startAgeValue(i.age) },
            { label: t.startBody, value: t.startBodyValue(String(i.heightCm ?? '-'), String(i.weightKg ?? '-')) },
            /* 던지는 손 · 경력 · 프로그램 이름은 서버가 준 글 그대로 */
            { label: t.startHand, value: i.hand ?? t.unknown },
            { label: t.startLevel, value: i.level ?? t.unknown },
            { label: t.startMinutes, value: i.minutes ? t.startMinutesValue(i.minutes) : t.unknown },
            { label: t.startEquipment, value: i.equipment.length ? t.startEquipmentValue(i.equipment.length) : t.none },
            { label: t.startProgram, value: i.program ? t.startProgramValue(i.program.name, i.program.perWeek) : t.none },
          ]}
        />
      );
    case 'consent':
      return frame(
        start.health.title,
        t.startConsentDesc,
        { label: t.startConsentAgree, onPress: () => void agree() },
        <SummaryRows
          c={c}
          rows={[
            { label: t.startConsentItems, value: start.health.items },
            { label: t.startConsentPurpose, value: start.health.purpose },
            { label: t.startConsentRetention, value: start.health.retention },
            { label: t.startConsentRefusal, value: start.health.refusal },
          ]}
        />
      );
    case 'goal':
      return frame(t.startGoalTitle, undefined, { label: t.next, onPress: () => void save('goal', { priority: a.priority }), disabled: !a.priority }, (
        <ChoiceChips c={c} options={labelled(COACH_PRIORITY_CHOICES, t.startPriority)} value={a.priority ?? null} onChange={(v) => setA({ ...a, priority: v as CoachSaved['priority'] })} />
      ));
    case 'outing': {
      const starter = a.role === 'starter' || a.role === 'both';
      return frame(t.startOutingTitle, starter ? t.startOutingDesc : undefined, {
        label: t.next,
        onPress: () => void save('outing', { role: a.role, outingDays: starter ? (a.outingDays ?? []) : [], outingEvery: starter ? (a.outingEvery ?? null) : null }),
        disabled: !a.role,
      }, (
        <View style={{ gap: 20 }}>
          <ChoiceChips c={c} legend={t.startRoleLegend} options={labelled(COACH_ROLES, t.startRole)} value={a.role ?? null} onChange={(v) => setA({ ...a, role: v as CoachSaved['role'] })} />
          {starter ? (
            <>
              <DayChips c={c} t={t} legend={t.startOutingDays} value={a.outingDays ?? []} onChange={(d) => setA({ ...a, outingDays: d, outingEvery: null })} />
              <ChoiceChips
                c={c}
                legend={t.startOutingEvery}
                options={[5, 6, 7].map((n) => ({ value: String(n), label: t.startEveryValue(n) }))}
                value={a.outingEvery ? String(a.outingEvery) : null}
                onChange={(v) => setA({ ...a, outingEvery: Number(v), outingDays: [] })}
              />
            </>
          ) : null}
        </View>
      ));
    }
    case 'fixed':
      return frame(t.startFixedTitle, t.startFixedDesc, { label: t.next, onPress: () => void save('fixed', { teamDays: a.teamDays ?? [] }) }, (
        <DayChips c={c} t={t} value={a.teamDays ?? []} onChange={(d) => setA({ ...a, teamDays: d })} />
      ));
    case 'availability':
      return frame(t.startAvailTitle, undefined, {
        label: t.next,
        onPress: () => void save('availability', { days: a.days ?? [], minutes: a.minutes }),
        disabled: !a.days?.length || !a.minutes,
      }, (
        <View style={{ gap: 20 }}>
          <DayChips c={c} t={t} legend={t.startDaysLegend} value={a.days ?? []} onChange={(d) => setA({ ...a, days: d })} />
          <ChoiceChips c={c} legend={t.startMinutesLegend} options={COACH_MINUTES.map((m) => ({ value: String(m), label: t.startMinutesValue(m) }))} value={a.minutes ? String(coachMinutes(a.minutes)) : null} onChange={(v) => setA({ ...a, minutes: Number(v) })} />
        </View>
      ));
    case 'limits':
      return frame(t.startLimitsTitle, t.startLimitsDesc, { label: t.confirm, onPress: () => void save('limits', {
        limits: a.limits ?? [],
        ...(start.periodDay ? {
          periodDay: start.periodDay, previousSelection: start.answers.limits ?? [],
          previousLimitUntil: start.answers.limitUntil ?? {}, limitUntil: selectedEnds(a.limits ?? [], a.limitUntil),
        } : {}),
      }) }, (
        <View style={{ gap: 14 }}>
          <MultiChips c={c} options={labelled(COACH_LIMITS, t.startLimit)} value={a.limits ?? []} onChange={(v) => setA({ ...a, limits: v as CoachSaved['limits'] })} />
          {start.periodDay && a.limits?.map(key => (
            <LimitPeriod key={key} day={start.periodDay} label={t.startLimit[key]} value={a.limitUntil?.[key]} disabled={busy}
              change={end => setA({ ...a, limitUntil: { ...a.limitUntil, [key]: end } })} />
          ))}
        </View>
      ));
    case 'preview': {
      const ready = preview != null;
      return frame(t.startReadyTitle, t.startReadyDesc, { label: t.tabStartButton, onPress: () => void begin(), disabled: !ready }, (
        <View style={{ gap: 16 }}>
          {preview?.suggested ? (
            <View style={{ gap: 8 }}>
              <ChoiceChips
                c={c}
                legend={t.startProgramLegend(preview.suggested.name)}
                hint={preview.suggested.why ?? undefined}
                options={[
                  { value: 'yes', label: t.startProgramYes(preview.suggested.perWeek) },
                  { value: 'no', label: t.startProgramNo },
                ]}
                value={withProgram ? 'yes' : 'no'}
                onChange={(v) => setWithProgram(v === 'yes')}
              />
            </View>
          ) : null}
        </View>
      ));
    }
  }
}

function Points({ t }: { t: CoachCopy }) {
  const c = usePalette();
  return (
    <View style={[SURFACE.card, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <Text style={[TYPE.sub, { color: c.link }]}>PERSONAL COACH</Text>
      <Text style={[TYPE.hero, { color: c.ink }]}>{t.startPointsTitle}</Text>
      <Text style={[TYPE.body, { color: c.muted }]}>{t.startPointsBody}</Text>
    </View>
  );
}

/** 여럿 고르는 칩(요일 · 제한) — 다시 누르면 뺀다 */
function MultiChips<T extends string | number>({
  legend,
  options,
  value,
  onChange,
  c,
}: {
  legend?: string;
  options: readonly { value: T; label: string }[];
  value: readonly T[];
  onChange: (v: T[]) => void;
  c: Palette;
}) {
  return (
    <View style={{ gap: 8 }}>
      {legend ? <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>{legend}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value].sort((x, y) => (x < y ? -1 : 1)));
              }}
              style={[st.chip, { backgroundColor: on ? c.action : c.card, borderColor: on ? c.sky : c.line }]}
            >
              <Text style={{ color: on ? c.onAction : c.ink, fontSize: 17, fontWeight: '600' }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 요일 칩 — 월요일부터 0(lib/coach/answers.ts WEEKDAY_LABELS 와 같은 차례), 이름만 앱 언어 */
function DayChips({ t, ...p }: { t: CoachCopy; legend?: string; value: readonly Weekday[]; onChange: (v: Weekday[]) => void; c: Palette }) {
  return <MultiChips {...p} options={t.weekdaysMonFirst.map((label, i) => ({ value: i as Weekday, label }))} />;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: CONTROL.compact, paddingHorizontal: 16, borderRadius: RADIUS.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
