import { ARMCARE_GEAR, missingGear, selectable, toggleGear } from '@/lib/armcare/gear';
import type { ArmcareChoice, ArmcareKind } from '@/lib/armcare/routine';
import type { AppArmcareItem, AppArmcareTodayTab } from '@/lib/armcare/today-load';
import { toDateKey } from '@/lib/pitch-stats';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { checkOutbox, drainChecks, onCheckResult } from '~/armcare/outbox';
import { PainGuideButton } from '~/armcare/pain-guide-sheet';
import { sendCheck } from '~/armcare/send';
import { RADIUS, SPACE, SURFACE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { cacheEpoch } from '~/lib/store';
import { act, leave, offlineAs } from '~/mechanics/parts';
import { recordsHref } from '~/records/intent';
import { showAppAlert } from '~/shell/app-dialog';
import { HomeCardLight } from '~/shell/home-card-light';
import { Press } from '~/shell/press';
import { useOnTabActive } from '~/shell/tab-pager';
import { openCheckin } from '~/shell/web-nav';
import { Checklist, doneWith, openPlay, useCheckIntents } from './armcare-parts';
import { ARMCARE_TONE, ArmGlyph } from './part-rows';
import { Fold, s, useScreenData } from './screen';
import { armcareBadge, pressGate, previewOf } from './switch-state';
import { MoreButton, SkyButton } from './today-start';

/**
 * 암케어 오늘 루틴 카드(TRAINING-SWITCH-1218 — app/training-armcare.tsx 에서 옮겼다). 암케어 화면의 루틴 칸과 트레이닝 탭의 펼친 암케어 칸이
 * 같은 판정 · 같은 서버 동작(makeArmcareRoutine · cancelArmcareRoutine)과 같은 가드(ready · 대기열 · revision)를 쓴다.
 * inline: 트레이닝 탭 안 — 카드 테두리 · 팔 그림 칸(머리 줄에 있다) · 코치 첨부를 빼고, 구성은 셋까지 미리보기. 시작은 바로 따라 하기 화면.
 */
export type RoutineDraft = { scope: string; picked: ArmcareKind | null; gear: string[] | null };
export type DraftProps = { selection: RoutineDraft | null; onDraft: (value: RoutineDraft | null) => void };

/** 받아 둔 값의 까닭 — 오늘 카드 · 내 루틴이 같은 글로 막는다 */
export const staleText = (oldDay: boolean, failed: boolean) =>
  oldDay ? '이전 날짜의 루틴이에요. 새로 불러온 뒤 시작해요.' : failed ? '최신 상태를 확인하지 못했어요. 다시 불러온 뒤 시작해요.' : '최신 상태를 확인하는 중이에요.';

/** 오늘 루틴의 얼굴 — 바뀌면 오늘 루틴 카드를 새로 그린다(고른 단계 · 장비 · 고치는 중을 비움) */
export function routineKeyOf(custom: AppArmcareTodayTab['custom']) {
  if (custom.kind !== 'routine') return custom.kind;
  if (custom.off) return 'off';
  const r = custom.routine;
  return r ? `${r.kind}:${r.items.map((it) => it.exercise.id).join(',')}` : 'none';
}
/** 단계 고르는 칸(2026-12-12 김민) — 루틴 종류와 짝: strength 강화 · light 보통 · recovery 회복 */
const TIERS = [
  ['strength', '강화'],
  ['light', '보통'],
  ['recovery', '회복'],
] as const;
const TIER_LABEL: Record<string, string> = { strength: '강화 루틴', light: '보통 루틴', recovery: '회복 루틴' };
/**
 * 오늘 루틴 카드 — 상태마다 주 단추 하나:
 *   체크인 전 → 체크인하기 · 만들기 전 → 오늘 루틴 만들기(운동 수 · 시간 없음) · 준비 → 시작하기 · 일부 → 이어하기 · 모두 → 기록 확인 ·
 *   쉬는 날 → 시작 단추 없음 · 구성 바뀜 → 바뀐 구성 확인(구성을 펴서 다시 만들기 · 이대로 시작) · 다른 날 값 → 다시 불러오기.
 * 수행 수는 서버 값 + 폰 대기열의 의도(대기는 '전송 대기'로 가른다). 시작은 루틴 만들기 · 일반 운동 시작이 아니다(따라 하기 화면이 서버 조건을 다시 본다).
 */
export function TodayCard({
  selection,
  onDraft,
  data,
  ready,
  oldDay,
  failed,
  reload,
  inline = false,
  c,
}: DraftProps & {
  data: AppArmcareTodayTab;
  ready: boolean;
  oldDay: boolean;
  failed: boolean;
  reload: () => Promise<void>;
  /** 트레이닝 탭 펼친 칸 — 테두리 없이, 구성은 미리보기 */
  inline?: boolean;
  c: Palette;
}) {
  const custom = data.custom;
  const dateKey = data.dateKey;
  /* 코치 첨부(COACH-UX-135 4)는 암케어 화면(app/training-armcare.tsx TodayTab)이 붙인다 — 트레이닝 탭 안(inline)은 붙이지 않는다(숨은 칸이 탭의 첨부와 겹치지 않게) */
  const [making, setMaking] = useState(false);
  const updatingRoutine = useRef(false);
  /* 시작을 빨리 두 번 누르면 따라 하기 화면이 둘 쌓였다 */
  const startGate = useRef(pressGate(1000));
  const [error, setError] = useState<string | null>(null);
  const intents = useCheckIntents(dateKey);
  const scope = JSON.stringify([cacheEpoch(), dateKey, data.revision, routineKeyOf(custom)]);
  const current = selection?.scope === scope ? selection : null;
  const picked = current?.picked ?? null;
  const draft = current?.gear ?? null;
  const setPicked = (kind: ArmcareKind) => onDraft({ scope, picked: kind, gear: draft });
  const [editing, setEditing] = useState(false);
  /* 장비가 빠져 잠긴 단계를 눌렀다 — 장비 칸을 잠깐 밝혀 어디를 켤지 보인다 */
  const [nudged, setNudged] = useState(false);
  const gear = draft ?? data.equipment ?? [];
  const syncing = intents.size > 0;
  const updateRoutine = async (request: () => Promise<{ ok: true } | { error: string }>, failure: string) => {
    if (!ready || updatingRoutine.current) return;
    if (syncing) {
      setError('운동 기록을 저장하고 있어요. 저장한 뒤 다시 시도해 주세요.');
      return;
    }
    updatingRoutine.current = true;
    setMaking(true);
    setError(null);
    try {
      const res = await request();
      if ('error' in res) {
        if ('stale' in res && res.stale) {
          onDraft(null);
          setEditing(false);
          await reload();
        }
        setError(offlineAs(res.error, failure));
      } else {
        /* 고른 단계 · 장비는 새 루틴이 그려질 때 카드를 새로 그려 비운다(routineKeyOf) — 여기서 먼저 비우면 화면 로더가 새 값을 늦게 그리는 사이
           '단계를 선택해 주세요'가 잠깐 보였다 */
        await reload();
        onDraft(null);
        setEditing(false);
      }
    } finally {
      updatingRoutine.current = false;
      setMaking(false);
    }
  };
  const make = (choice: ArmcareChoice) =>
    updateRoutine(
      () => act<{ ok: true }>('armcare.makeArmcareRoutine', { choice, equipment: gear, dateKey, revision: data.revision }),
      '루틴을 만들지 못했어요.'
    );
  /* 루틴 취소(2026-12-01) — 만들기 전으로. 하나라도 수행했으면 서버가 막는다(그때는 다시 만들기) */
  const cancel = () => {
    if (!ready || updatingRoutine.current) return;
    showAppAlert('오늘 루틴을 취소할까요?', '오늘 만든 루틴이 사라져요. 다시 하려면 새로 만들어 주세요.', [
      { text: '그대로 두기', style: 'cancel' },
      {
        text: '루틴 취소',
        style: 'destructive',
        onPress: () => updateRoutine(() => act<{ ok: true }>('armcare.cancelArmcareRoutine', { dateKey, revision: data.revision }), '루틴을 취소하지 못했어요.'),
      },
    ]);
  };

  /* 카드 면 — 트레이닝 탭 오늘 카드와 같은 빛 · 그림자(2026-12-09 시안). 쉬는 날만 경고색 */
  const shell = (body: ReactNode, tone: 'hero' | 'warn' = 'hero') =>
    inline ? (
      <View style={[st.inline, tone === 'warn' && { backgroundColor: c.warnBg, borderRadius: 16, padding: 14 }]}>{body}</View>
    ) : (
    <View style={[st.today, tone === 'hero' ? { backgroundColor: c.card, boxShadow: c.floatHero } : { backgroundColor: c.warnBg }]}>
      {tone === 'hero' ? <HomeCardLight c={c} radius={RADIUS.card} bottomEdge={false} leftEdge={false} /> : null}
      {body}
    </View>
  );
  const title = (t: string) => (
    <Text style={[st.todayTitle, { color: c.ink }]} accessibilityRole="header">
      {t}
    </Text>
  );
  const sub = (t: string) => <Text style={[s.body, { color: c.muted }]}>{t}</Text>;
  /* 머리 — 왼쪽 상태 · 이름 · 한 줄, 오른쪽 팔 그림 칸(트레이닝 오늘 카드의 종류 칸과 같은 자리) */
  const head = (label: string, t: string, line?: string | null, live = false) => (
    <View style={st.heroHead}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* 트레이닝 탭 안에서는 상태 글이 칸 머리 줄에 있다 */}
        {inline ? null : (
          <View style={st.heroLabel}>
            {live ? <View style={[st.liveDot, { backgroundColor: ARMCARE_TONE.pill[0] }]} /> : null}
            <Text style={[st.heroLabelText, { color: c.muted }]}>{label}</Text>
          </View>
        )}
        <Text style={[st.heroTitle, inline && st.inlineTitle, { color: c.ink }]} accessibilityRole={inline ? undefined : 'header'}>
          {t}
        </Text>
        {line ? <Text style={[st.heroSub, { color: c.muted }]}>{line}</Text> : null}
      </View>
      {inline ? null : (
        <View style={[st.kindTile, { backgroundColor: withAlpha(ARMCARE_TONE.glyph[1], 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha(ARMCARE_TONE.glyph[1], 0.22)}` }]}>
          <ArmGlyph size={36} />
        </View>
      )}
    </View>
  );
  /* 받아 둔 값 — 새로 받기 전에는 시작 · 만들기를 막고 까닭을 한 줄 */
  const staleLine = !ready ? <Text style={[s.small, { color: c.muted }]}>{staleText(oldDay, failed)}</Text> : null;

  if (oldDay)
    return shell(
      <>
        {title('새로 불러와 주세요')}
        {staleLine}
        <ArmButton label="다시 불러오기" onPress={() => void reload()} busy={making} />
      </>
    );

  if (custom.kind === 'checkin')
    return shell(
      <>
        {head('오늘 암케어', '오늘 상태부터', '체크인을 남긴 뒤 단계와 장비를 골라 주세요.')}
        <ArmButton label="체크인하기" onPress={() => openCheckin()} busy={making} />
      </>
    );

  if (custom.kind === 'rest')
    return shell(
      <>
        <Text style={[st.todayTitle, { color: c.warn }]} accessibilityRole="header">
          오늘은 팔 쉬기
        </Text>
        <Text style={[s.body, { color: c.ink }]}>{custom.reason}</Text>
        {custom.pain ? (
          data.painView ? (
            <PainGuideButton pain={data.painView} tone="warn" c={c} />
          ) : (
            <Press onPress={() => leave('/training?view=armcare')} accessibilityRole="link" style={[s.chip, { backgroundColor: c.card, alignSelf: 'flex-start' }]}>
              <Text style={[s.smallBold, { color: c.warn }]}>통증 안내 보기 ›</Text>
            </Press>
          )
        ) : null}
        <Text style={[s.small, { color: c.muted }]}>오늘 시작할 수 있는 루틴은 없어요.</Text>
        <Press onPress={() => openCheckin()} accessibilityRole="button" style={[s.textBtn, { paddingHorizontal: 0, alignSelf: 'flex-start' }]}>
          <Text style={[s.smallBold, { color: c.link }]}>체크인 확인하기</Text>
        </Press>
      </>,
      'warn'
    );

  if (custom.kind !== 'routine') return null;
  const { decision, routine } = custom;
  const extras = (
    <>
      {custom.afterThrowing ? <Text style={[s.small, { color: c.ink }]}>{custom.afterThrowing}</Text> : null}
      {custom.pain && data.painView ? <PainGuideButton pain={data.painView} tone="sky" c={c} /> : null}
    </>
  );
  const errorLine = error ? <Text style={[s.small, st.errorBox, { color: c.danger, backgroundColor: c.dangerBg }]}>{error}</Text> : null;
  const limit = data.creation ?? custom.recommended ?? decision;
  const required = (k: ArmcareKind) => data.continuing && k === 'strength' ? 'light' : k;
  const allowed = (k: ArmcareKind) => selectable(k, limit.kind, ARMCARE_GEAR);
  const can = (k: ArmcareKind) => allowed(k) && !missingGear(required(k), gear).length;
  const chosen = limit.kind === 'recovery' ? 'recovery' : picked && allowed(picked) ? picked : null;
  const pick = chosen && can(chosen) ? chosen : null;
  const needGear = missingGear('light', gear);
  const gearFirst = needGear.length > 0;
  const extra = missingGear(required('strength'), gear);
  const hint = limit.kind === 'strength' && extra.length
    ? '보통·회복 가능 · 강화에는 ' + extra.join(' · ') + ' 장비가 필요해요.'
    : TIERS.filter(([k]) => can(k)).map(([, name]) => name).join(' · ') + ' 가능';
  const purpose = {
    strength: '어깨와 팔꿈치 주변 근력을 강화해요.',
    light: '어깨와 팔꿈치를 균형 있게 관리해요.',
    recovery: '가벼운 동작으로 어깨와 팔을 풀어줘요.',
  };
  const nudge = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNudged(true);
    setTimeout(() => setNudged(false), 1200);
  };
  const chooseGear = (g: string) => {
    const next = toggleGear(gear, g);
    onDraft({ scope, picked, gear: next });
    setError(null);
  };
  const tierSeg = (
    <View style={[st.len, { backgroundColor: withAlpha(c.ink, 0.05) }]} accessibilityRole="radiogroup">
      {TIERS.map(([kind, name]) => {
        const on = chosen === kind;
        const ok = can(kind);
        return (
          <Press
            key={kind}
            onPress={() => {
              if (!ok) {
                nudge();
                return showAppAlert(name + ' 단계 안내', !allowed(kind) ? limit.reason : missingGear(required(kind), gear).join(' · ') + ' 장비가 필요해요.');
              }
              setError(null);
              setNudged(false);
              setPicked(kind);
            }}
            disabled={!ready || making || (on && ok)}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: on, disabled: !ok }}
            style={[st.lenSeg, on && { backgroundColor: c.raised, boxShadow: c.float }]}
          >
            <Text style={[st.lenText, { color: on ? c.ink : ok ? c.muted : withAlpha(c.muted, 0.35) }]}>{name}</Text>
          </Press>
        );
      })}
    </View>
  );

  if (!routine || editing)
    return shell(
      <>
        {head('오늘 암케어', chosen ? TIER_LABEL[chosen] : gearFirst ? '장비를 먼저 선택해 주세요' : '단계를 선택해 주세요', limit.kind === 'strength' ? null : limit.reason)}
        {extras}
        {staleLine}
        {gearFirst ? <Text style={[s.smallBold, { color: c.warn }]}>필요한 장비 · {needGear.join(' · ')}</Text> : null}
        {tierSeg}
        {chosen ? sub(purpose[chosen]) : null}
        {data.advisory ? sub(data.advisory) : null}
        {syncing ? sub('운동 기록을 저장한 뒤 루틴을 만들 수 있어요.') : null}
        <View style={[st.gearBox, nudged && { backgroundColor: withAlpha(c.warn, 0.12) }]}>
          {['기본 장비', data.continuing ? '강화 장비 · 변경 가능' : '강화 추가 장비', '선택 장비'].map((group,i) => (
          <View key={group} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={[s.smallBold, { width: i === 2 ? '100%' : 108, color: c.ink }]}>{group}</Text>
            {ARMCARE_GEAR.slice(i*2, i === 2 ? undefined : i*2+2).map((g) => {
              const on = gear.includes(g);
              return (
                <Press key={g} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  accessibilityLabel={g} disabled={making || !ready} onPress={() => chooseGear(g)}
                  style={[s.chip, { minHeight: 44, justifyContent: 'center', backgroundColor: on ? withAlpha(c.link, 0.12) : c.card }]}>
                  <Text style={[s.smallBold, { color: on ? c.link : c.muted }]}>{on ? '✓ ' : ''}{g}</Text>
                </Press>
              );
            })}
          </View>))}
          {hint && !gearFirst ? <Text style={[s.small, { color: c.muted }]}>{hint}</Text> : null}
        </View>
        <ArmButton label={making ? '만드는 중…' : routine ? '선택한 단계로 다시 만들기' : '오늘 루틴 만들기'}
          onPress={() => { if (pick) void make(pick); }} busy={making} disabled={!ready || !pick || syncing} />
        {routine ? (
          <QuietLinks links={[{ label: '변경 취소', onPress: () => { setEditing(false); onDraft(null); setError(null); } }]} disabled={making} c={c} />
        ) : custom.off ? <Text style={[s.small, { color: c.muted }]}>오늘은 쉬는 날이에요. 다시 만들면 쉬기가 해제돼요.</Text>
          : ready ? <QuietLinks links={[{ label: '오늘은 쉬기', onPress: () => void make('off') }]} disabled={making} c={c} /> : null}
        {errorLine}
      </>
    );

  const n = routine.items.length;
  const done = routine.items.filter((it) => doneWith(it, intents)).length;
  const counts = routine.items.map(it => {
    const pending = checkOutbox.visible().find(p => p.dateKey === dateKey && p.exerciseId === it.exercise.id);
    return doneWith(it, intents) ? it.sets ?? 1 : pending?.undo ? 0 : pending?.setsDone ?? it.setsDone ?? 0;
  });
  const setCount = counts.reduce((a,b) => a+b,0);
  const totalSets = routine.items.reduce((sum,it) => sum+(it.sets ?? 1),0);
  const needed = [...new Set(routine.items.filter(it => !doneWith(it,intents)).flatMap(it => it.exercise.equipment).filter(g => g !== '맨몸'))];
  const allDone = n > 0 && done === n;
  const unsafeCount = routine.items.filter((it) => it.unsafe && !doneWith(it, intents)).length;
  const needsTier = !allDone && routine.kind !== decision.kind;
  const changed = needsTier || (!allDone && unsafeCount > 0);
  const startQuery = `d=${dateKey}`;
  const start = () => {
    if (!ready || needsTier || updatingRoutine.current || !startGate.current('play')) return;
    openPlay('today', startQuery);
  };
  const label = allDone ? '오늘 완료' : setCount > 0 ? '하는 중' : '오늘 암케어';
  /* 고치기를 열면 지금 루틴의 단계를 골라 둔다 — 장비만 바꿀 때 단계를 다시 고르지 않게(지금 고를 수 없는 단계면 pick 이 비운다) */
  const startEdit = () => {
    onDraft({ scope, picked: routine.kind, gear: null });
    setEditing(true);
  };
  const madeLinks: QuietLink[] =
    !ready || allDone
      ? []
      : [
          ...(changed && !needsTier ? [{ label: '이대로 시작', onPress: start }] : []),
          ...(!changed && can(routine.kind) ? [{ label: '다시 만들기', onPress: () => void make(routine.kind) }] : []),
          ...(setCount === 0 ? [{ label: '루틴 취소', onPress: cancel, danger: true }] : []),
        ];

  return (
    <View style={{ gap: 10 }}>
      {shell(
        <>
          {head(label, routine.label, `운동 ${n}개 · 약 ${routine.estimatedMinutes}분`, setCount > 0 && !allDone)}
          {changed ? sub(routine.kind !== decision.kind ? `오늘 상태가 바뀌었어요. ${decision.reason}` : `몸 상태가 바뀌어 지금은 권하지 않는 운동이 ${unsafeCount}개 있어요.`) : null}
          {extras}
          {!allDone && ready && !changed ? (
            <Press accessibilityRole="button" onPress={startEdit} disabled={making} style={[s.between, { minHeight: 44 }]}>
              <Text numberOfLines={2} style={[s.small, { flex: 1, color: c.muted }]}>{needed.length ? '필요 장비 · ' + needed.join(' · ') : '맨몸'}</Text>
              <Text style={[s.smallBold, { color: c.link }]}>단계 · 장비 변경 ›</Text>
            </Press>
          ) : null}
          <View style={{ gap: 8 }} accessible accessibilityLabel={`${totalSets}세트 중 ${setCount}세트 완료`}>
            <View style={s.between}>
              <Text style={[s.smallBold, { color: c.ink }]}>
                {`${setCount} / ${totalSets}세트 완료`}
              </Text>
              <Text style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>
                {Math.round(100 * setCount / Math.max(totalSets, 1))}%
              </Text>
            </View>
            <View style={st.bars}>
              {Array.from({ length: totalSets }, (_,i) => (
                <View key={i} style={[st.barSeg, { backgroundColor: i < setCount ? ARMCARE_TONE.pill[0] : withAlpha(c.ink, 0.1) }]} />
              ))}
            </View>
          </View>
          {inline && (!needsTier || setCount > 0) ? (
            <InlinePreview items={needsTier ? routine.items.filter((it) => doneWith(it, intents)) : routine.items} done={(it) => doneWith(it, intents)} c={c} />
          ) : null}
          {staleLine}
          {allDone ? (
            <ArmButton label="기록 확인" onPress={() => leave(recordsHref({ date: dateKey, category: 'training', recordId: `armcare:${dateKey}` }))} busy={making} disabled={!ready} />
          ) : changed ? (
            <ArmButton label="단계 · 장비 다시 선택" onPress={startEdit} busy={making} disabled={!ready} />
          ) : (
            <View style={st.mainRow}>
              <View style={{ flex: 1 }}>
                <ArmButton label={setCount > 0 ? '이어하기' : '시작하기'} onPress={start} play busy={making} disabled={!ready} />
              </View>
              <MoreButton label="다시 만들기 · 취소" items={madeLinks} disabled={making} />
            </View>
          )}
          {changed ? <Text style={[s.small, { color: c.muted }]}>{setCount > 0 ? `완료한 ${setCount}세트는 그대로 남아요. ` : ''}{needsTier ? '지금 가능한 단계로 다시 만들어 주세요.' : '이대로 시작하면 지금 권하지 않는 운동은 빼고 열어요.'}</Text> : null}
          {/* 구성이 바뀐 날만 글 단추로 — '이대로 시작'이 주 단추와 나란한 선택이라 숨기지 않는다 */}
          {changed ? <QuietLinks links={madeLinks} disabled={making} c={c} /> : null}
          {errorLine}
        </>
      )}
      {!inline && (!needsTier || setCount > 0) ? (
        <Composition items={needsTier ? routine.items.filter((it) => doneWith(it, intents)) : routine.items}
          notes={needsTier ? [] : routine.notes} completedOnly={needsTier} dateKey={dateKey} ready={ready || (failed && !oldDay)} reload={reload} c={c} />
      ) : null}
    </View>
  );
}

/** 오늘 카드의 주 단추 — 트레이닝 탭 암케어 '시작하기'와 같은 보라 */
function ArmButton({ label, onPress, play = false, busy = false, disabled = false }: { label: string; onPress: () => void; play?: boolean; busy?: boolean; disabled?: boolean }) {
  /* 단추는 운동 단추와 같은 하늘(2026-12-12 — 보라 단추가 트레이닝 채도를 키웠다). 암케어 색은 팔 그림 칸 · 진행 칸에만 */
  return <SkyButton label={label} play={play} busy={busy} disabled={disabled} onPress={onPress} />;
}

type QuietLink = { label: string; onPress: () => void; danger?: boolean };
/** 단추 밑 작은 글 단추 줄 — '다른 걸 할까요?' 칩 · 다시 만들기 칩을 대신한다(2026-12-09 시안) */
function QuietLinks({ links, disabled, c }: { links: QuietLink[]; disabled: boolean; c: Palette }) {
  if (links.length === 0) return null;
  return (
    <View style={st.quiet}>
      {links.map((l, i) => (
        <Fragment key={l.label}>
          {i > 0 ? <Text style={[st.quietDot, { color: c.line }]}>·</Text> : null}
          <Press accessibilityRole="button" onPress={l.onPress} disabled={disabled} style={[st.quietBtn, disabled && { opacity: 0.5 }]}>
            <Text style={[st.quietText, { color: l.danger ? c.danger : c.muted }]}>{l.label}</Text>
          </Press>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * 운동 구성 — 펴진 채 시작(2026-12-09 시안), 운동 이름 · 처방 · 수동 체크 · 자세 · 영상. 머리를 누르면 접는다.
 * 구성이 바뀐 날의 다시 만들기 · 이대로 시작은 위 오늘 카드가 맡는다.
 */
function Composition({
  completedOnly,
  items,
  notes,
  dateKey,
  ready,
  reload,
  c,
}: {
  completedOnly: boolean;
  items: AppArmcareItem[];
  notes: string[];
  dateKey: string;
  ready: boolean;
  reload: () => Promise<void>;
  c: Palette;
}) {
  const [open, setOpen] = useState(true);
  return (
    <View style={[st.compo, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Press onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={st.compoHead}>
        <Text style={[s.bodyBold, { color: c.ink, flex: 1 }]}>{completedOnly ? '이미 완료한 운동' : '오늘 운동'}</Text>
        <Text style={[s.small, { color: c.muted }]}>{items.length}개</Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
      </Press>
      {open ? (
        <View style={{ gap: 12, paddingBottom: 14 }}>
          {notes.length > 0 ? (
            <Fold label={`안내 ${notes.length}개`} c={c}>
              {notes.map((t) => (
                <Text key={t} style={[s.small, { color: c.muted }]}>
                  {t}
                </Text>
              ))}
            </Fold>
          ) : null}
          <Checklist items={items} dateKey={dateKey} fresh={ready} doneLabel={completedOnly ? '기록 유지' : undefined} compact onChanged={() => void reload()} c={c} />
        </View>
      ) : null}
    </View>
  );
}

/** 구성 미리보기(트레이닝 탭) — 셋까지, 남은 수는 눌러서 모두. 체크 · 자세 · 영상은 암케어 화면에서 */
function InlinePreview({ items, done, c }: { items: AppArmcareItem[]; done: (it: AppArmcareItem) => boolean; c: Palette }) {
  const [all, setAll] = useState(false);
  const { shown, rest } = previewOf(items, all ? items.length : 3);
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 2 }}>
      {shown.map((it, i) => {
        const ok = done(it);
        return (
          <View key={it.exercise.id} style={st.previewRow} accessible accessibilityLabel={`${i + 1}. ${it.exercise.title}${ok ? ', 완료' : ''}`}>
            <View style={[st.previewNum, { backgroundColor: ok ? ARMCARE_TONE.pill[0] : withAlpha(c.ink, 0.06) }]}>
              {ok ? <SymbolView name="checkmark" size={10} weight="bold" tintColor="#ffffff" /> : <Text style={[s.smallBold, { color: c.muted }]}>{i + 1}</Text>}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.bodyBold, { color: c.ink }]}>{it.exercise.title}</Text>
              {it.exercise.prescription ? <Text style={[s.small, { color: c.muted }]}>{it.exercise.prescription}</Text> : null}
            </View>
          </View>
        );
      })}
      {rest > 0 || all ? (
        <Press accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll((v) => !v)} style={[s.textBtn, { paddingHorizontal: 0, alignSelf: 'flex-start', minHeight: 44 }]}>
          <Text style={[s.smallBold, { color: c.link }]}>{all ? '접기' : `외 ${rest}개 모두 보기`}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 전송 대기 줄 — 폰에 남은 체크를 다시 보내고 목록을 새로 받는다(암케어 화면 · 트레이닝 탭) */
export function WaitingRow({ waiting, failure, reload, c }: { waiting: number; failure: string | null; reload: () => Promise<void>; c: Palette }) {
  const [retrying, setRetrying] = useState(false);
  const [retryNote, setRetryNote] = useState<string | null>(null);
  if (waiting <= 0) return null;
  const retry = async () => {
    setRetrying(true);
    setRetryNote(null);
    try {
      const result = await drainChecks(sendCheck, () => undefined);
      if (result === 'offline') setRetryNote('연결을 확인하고 다시 보내 주세요.');
      if (result === 'auth') setRetryNote('다시 로그인해 주세요.');
      if (result === 'done') await reload();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <View style={[s.box, { backgroundColor: c.chip }]}>
      <View style={s.between}>
        <Text style={[s.small, { flex: 1, color: c.muted }]}>{waiting}개 전송 대기{failure ? ' · ' + failure : ''}</Text>
        <Press accessibilityRole="button" disabled={retrying} onPress={() => void retry()} style={[s.textBtn, { minHeight: 44 }]}>
          <Text style={[s.smallBold, { color: c.link }]}>{retrying ? '보내는 중' : '다시 보내기'}</Text>
        </Press>
      </View>
      {retryNote ? <Text style={[s.small, { color: c.muted }]}>{retryNote}</Text> : null}
    </View>
  );
}

/**
 * 트레이닝 탭 펼친 암케어 칸 — 암케어 화면의 루틴 칸과 같은 자료(app-training-parts.loadAppArmcare 'today', 같은 받아 둔 값 key)와 같은 오늘 카드.
 * 폰에 남은 체크는 화면과 같이 이어 보내고(보낸 뒤 한 번 새로 받음), 탭으로 돌아오면 다시 받는다. 처음 펼칠 때 붙고 접어도 남아 고른 단계 · 장비가 남는다.
 */
export function ArmcareInline({
  day,
  onChanged,
  onStatus,
}: {
  day: string;
  /** 만들기 · 취소 뒤 — 트레이닝 탭 머리 줄 상태도 새로 받는다 */
  onChanged?: () => void;
  /** 머리 줄 상태(실제 판정 — 만든 뒤 '아직 안 만든' 글이 남지 않게). null 이면 탭 카드 값 */
  onStatus?: (status: string | null) => void;
}) {
  const c = usePalette();
  const state = useScreenData<AppArmcareTodayTab | { tab: 'guide' }>('app-training-parts.loadAppArmcare', 'today', 'training-armcare:today');
  const { load } = state;
  const [selection, onDraft] = useState<RoutineDraft | null>(null);
  const pendingReload = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const off = onCheckResult((_p, r) => {
      if (r && typeof r === 'object' && 'error' in r) return;
      clearTimeout(pendingReload.current);
      pendingReload.current = setTimeout(() => void load(), 400);
    });
    return () => {
      off();
      clearTimeout(pendingReload.current);
    };
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void drainChecks(sendCheck, () => undefined);
    }, [])
  );
  const reload = useCallback(() => {
    clearTimeout(pendingReload.current);
    return load();
  }, [load]);
  /* 다른 탭에서 돌아오면 — 그사이 따라 하기 · 체크가 바뀌었을 수 있다 */
  useOnTabActive(() => void reload());
  /* 트레이닝 탭의 날짜가 바뀌면(자정) 새로 받는다 */
  const seenDay = useRef(day);
  useEffect(() => {
    if (seenDay.current === day) return;
    seenDay.current = day;
    void reload();
  }, [day, reload]);
  const data = state.data && state.data.tab === 'today' ? (state.data as AppArmcareTodayTab) : null;
  const intents = useCheckIntents(data?.dateKey ?? '');
  const waiting = intents.size;

  /* 머리 줄 상태 — 오늘 카드와 같은 판정(수행은 서버 값 + 폰 대기열 의도, 구성 바뀜은 단계 · 권하지 않는 운동) */
  const statusRef = useRef(onStatus);
  useEffect(() => {
    statusRef.current = onStatus;
  });
  let badge: string | null = null;
  if (data) {
    const custom = data.custom;
    const routine = custom.kind === 'routine' ? custom.routine : null;
    const items = routine?.items ?? [];
    const allDone = items.length > 0 && items.every((it) => doneWith(it, intents));
    badge = armcareBadge({
      oldDay: data.dateKey !== toDateKey(new Date()),
      kind: custom.kind,
      off: custom.kind === 'routine' && !!custom.off,
      made: !!routine,
      allDone,
      started: items.some((it) => doneWith(it, intents) || (it.setsDone ?? 0) > 0),
      changed:
        !allDone &&
        custom.kind === 'routine' &&
        !!routine &&
        (routine.kind !== custom.decision.kind || items.some((it) => it.unsafe && !doneWith(it, intents))),
    });
  }
  useEffect(() => {
    statusRef.current?.(badge);
  }, [badge]);
  useEffect(() => () => statusRef.current?.(null), []);

  if (!data)
    return state.failed ? (
      <View style={{ gap: 10, alignItems: 'flex-start' }}>
        <Text style={[s.small, { color: c.danger }]}>{state.failed}</Text>
        <SkyButton label="다시 불러오기" onPress={() => void reload()} />
      </View>
    ) : (
      <View style={[st.loading, { backgroundColor: withAlpha(c.ink, 0.05) }]} accessibilityLabel="암케어 불러오는 중" />
    );
  const oldDay = data.dateKey !== toDateKey(new Date());
  const ready = state.fresh && !oldDay;
  return (
    <View style={{ gap: 12 }}>
      <WaitingRow waiting={waiting} failure={state.failed} reload={reload} c={c} />
      <TodayCard
        key={`${data.dateKey}|${routineKeyOf(data.custom)}`}
        inline
        selection={selection}
        onDraft={onDraft}
        data={data}
        ready={ready}
        oldDay={oldDay}
        failed={state.failed != null}
        reload={async () => {
          await reload();
          onChanged?.();
        }}
        c={c}
      />
    </View>
  );
}

const st = StyleSheet.create({
  inline: { gap: SPACE.gap },
  inlineTitle: { fontSize: 20, letterSpacing: -0.4, marginTop: 0 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 4 },
  previewNum: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  loading: { height: 160, borderRadius: 16 },
  /* overflow hidden — 카드 빛(HomeCardLight)이 둥근 모서리 밖으로 안 나가게. 바깥 그림자는 그대로 */
  today: { ...SURFACE.card, gap: SPACE.gap, overflow: 'hidden' },
  todayTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6 },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabelText: { fontSize: 13, fontWeight: '700' },
  heroTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 3 },
  heroSub: { fontSize: 14, marginTop: 3 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  kindTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  len: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  lenSeg: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  /* 밝힐 때 자리가 안 움직이게 — 바깥 여백을 당기고 같은 만큼 안쪽에 둔다 */
  gearBox: { gap: 8, margin: -8, padding: 8, borderRadius: 12 },
  lenText: { fontSize: 14, fontWeight: '600' },
  mainRow: { flexDirection: 'row', gap: 8 },
  quiet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', marginTop: -6 },
  quietBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  quietText: { fontSize: 14, fontWeight: '600' },
  quietDot: { fontSize: 14 },
  bars: { flexDirection: 'row', gap: 4 },
  barSeg: { flex: 1, height: 6, borderRadius: 3 },
  errorBox: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  compo: { borderRadius: RADIUS.card, paddingHorizontal: SPACE.side },
  compoHead: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
