import { Image } from 'expo-image';
import { ProgramGrid, ProgramTile } from '~/pitch/program-tile';
import * as WebBrowser from 'expo-web-browser';
import { type Href, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MECHANICS_LEVELS } from '@/lib/mechanics/levels';
import {
  THROWING_COMMON,
  THROWING_CONFIRM_TEXT,
  THROWING_PATH,
  THROWING_CATEGORIES,
  THROWING_PROGRAM_GROUPS,
  exactVariant,
  stepsOf,
  throwingVariant,
  type ThrowingConfirm,
  type ThrowingProgram,
  type ThrowingSource,
} from '@/lib/mechanics/throwing-catalog';
import {
  addDays,
  ageGate,
  type ThrowingActiveView,
  type ThrowingNamedEntry,
  type ThrowingPlanView,
  type ThrowingStepView,
} from '@/lib/mechanics/throwing';
import { RpcError, markWrite, rpc } from '~/lib/rpc';
import { usePalette, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { showAppAlert, showAppMenu } from '~/shell/app-dialog';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { canOpen, pushOpen, useRelease } from '~/shell/release';
import { Screen, SectionHead, s, useScreenData } from '~/training/screen';
import { ProgramPreview } from '~/pitch/program-detail';
import { levelPreviewHref, programPlanHref, programPreviewHref, programRoute, type ProgramRoute } from '~/pitch/program-preview';

/**
 * 투구 프로그램 전체 · 미리보기 · 실행(2026-12-22 R1, R2 실행, R4 미리보기) — 투구 탭 '투구 프로그램' 줄의 '전체'와 카드가 연다.
 *   /training-mechanics/programs                    전체: 진행 중인 프로그램(한 번에 이어 하기) · 수준 넷 · 목적별 프로그램 일곱
 *   /training-mechanics/programs?id=…               미리보기(~/pitch/program-detail — 읽기만). 바닥 단추가 아래 실행 화면을 연다
 *   /training-mechanics/programs?id=…&view=plan     실행: 시작 · 오늘 세션 시작 · 완료 기록 · 일정 · 지난 기록
 *   /training-mechanics/programs?level=…            수준 미리보기 — 바닥 단추는 투구 레슨(/training-mechanics)의 수준 고르기(수준을 바꾸지 않는다).
 *                                                   서버를 부르지 않는다(실행 자료 없이 그린다). 모르는 id · level 은 전체(~/pitch/program-preview programRoute)
 * 상태와 날짜는 서버가 정한다(mechanics.loadThrowingPlan — lib/mechanics/throwing.ts). 이 화면은 그린 것을 누르게 할 뿐 날짜를 셈하지 않는다
 * (지난 등판일 고르기만 오늘에서 며칠 전을 보낸다 — 서버가 다시 확인한다). 주소가 /training-mechanics 아래라 베타 잠금은 투구 레슨과 같다.
 * 쓰기는 같은 id 를 다시 보내도 한 번만 남는다(응답을 잃은 재시도) — 그래서 시작 · 세션 id 는 누른 칸마다 기억해 두고 성공한 뒤에만 지운다.
 */
const LESSON = '/training-mechanics';
const KEY = 'throwing-plan';

type Plan = { ok: true } & ThrowingPlanView;
type WriteResult = { ok: true; token?: string } | { error: string; code?: string };

/** 서버 isThrowingId 모양(UUID v4) — 앱에는 crypto.randomUUID 가 없다(~/armcare/routine-draft 와 같은 방법) */
const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    return (ch === 'x' ? r : (r & 3) | 8).toString(16);
  });

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
/** 'YYYY-MM-DD' → '12월 22일(월)' */
const dayLabel = (key: string, weekday = false) => {
  const [y, m, d] = key.split('-').map(Number);
  const w = weekday ? `(${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})` : '';
  return `${m}월 ${d}일${w}`;
};

export default function ThrowingProgramsScreen() {
  const release = useRelease();
  const params = useLocalSearchParams<{ id?: string; level?: string; view?: string; from?: string }>();
  const route = programRoute(params);
  const allowed = canOpen(THROWING_PATH, release);
  /* 전체에서 들어온 화면만 '투구 프로그램'으로 돌아간다고 적는다 */
  const fromAll = params.from === 'all';
  /* 잠긴 계정 · 정책을 모르는 동안은 그리지 않는다 — 정해지면 _layout 의 지킴이가 닫는다(딥링크 포함) */
  if (!allowed) return <Waiting />;
  if (route.kind === 'level')
    return (
      <ProgramPreview
        key={route.level.key}
        programKey={route.level.key}
        backLabel={fromAll ? '투구 프로그램' : '투구 레슨'}
        cta={{ label: '투구 레슨 열기', a11y: `${route.level.name} 수준을 고르는 투구 레슨 열기`, onPress: () => pushOpen(LESSON as Href) }}
      />
    );
  return <WithPlan route={route} fromAll={fromAll} />;
}

function Waiting() {
  const c = usePalette();
  return (
    <View style={[s.fill, { backgroundColor: c.page, alignItems: 'center', justifyContent: 'center' }]}>
      <ActivityIndicator />
    </View>
  );
}

/** 공개 프로그램 미리보기 · 실행 · 전체 — 진행 상태(mechanics.loadThrowingPlan)를 읽는다. 미리보기는 그 값을 기다리지 않는다(단추 글만 바뀐다) */
function WithPlan({ route, fromAll }: { route: Exclude<ProgramRoute, { kind: 'level' }>; fromAll: boolean }) {
  const c = usePalette();
  const plan = useScreenData<Plan>('mechanics.loadThrowingPlan', '', KEY);
  const data = plan.data as Plan | null;
  const write = useWrite(plan.load);
  if (route.kind === 'program' && route.view === 'preview') {
    const p = route.program;
    const mine = data?.active?.programId === p.id;
    const again = !mine && !!data?.runs.some((r) => r.programId === p.id && r.reason === 'finished');
    const label = mine ? '이어 하기' : again ? '다시 시작' : '프로그램 시작';
    return (
      <ProgramPreview
        key={p.id}
        programKey={p.id}
        activeVariant={mine ? data?.active?.variant : null}
        backLabel={fromAll ? '투구 프로그램' : '투구 레슨'}
        cta={{ label, a11y: `${p.name} ${label}`, onPress: () => pushOpen(programPlanHref(p.id) as Href) }}
      />
    );
  }
  const program = route.kind === 'program' ? route.program : null;
  const backLabel = program ? (fromAll ? '투구 프로그램' : '프로그램 개요') : '투구 레슨';
  return (
    <Screen title={program ? program.name : '투구 프로그램'} backLabel={backLabel} state={plan}>
      {data ? (
        program ? (
          <Detail key={program.id} program={program} plan={data} fresh={plan.fresh} write={write} c={c} />
        ) : (
          <Overview plan={data} c={c} />
        )
      ) : null}
    </Screen>
  );
}

/* --------------------------------------------- 쓰기 --------------------------------------------- */

type Write = ReturnType<typeof useWrite>;

/** 쓰기 하나씩 — 누르는 동안 다른 단추를 막고, 끝나면 다시 읽는다. 실패는 그 자리 한 줄로(성공한 척하지 않는다) */
function useWrite(reload: () => Promise<void> | void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  async function run(name: string, action: string, input: Record<string, unknown>): Promise<WriteResult | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(name);
    setError(null);
    try {
      const r = await rpc<WriteResult>(action, input);
      if ('error' in r) {
        setError(r.error);
        if (r.code === 'stale') await reload();
        return r;
      }
      markWrite();
      await reload();
      return r;
    } catch (e) {
      setError(e instanceof RpcError && e.code === 'update' ? '앱을 업데이트한 뒤 다시 시도해 주십시오.' : '연결을 확인한 뒤 다시 시도해 주십시오.\n같은 기록은 한 번만 남습니다.');
      return null;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }
  return { busy, error, run, clearError: () => setError(null) };
}

/* --------------------------------------------- 전체 --------------------------------------------- */

function Overview({ plan, c }: { plan: Plan; c: Palette }) {
  const active = plan.active;
  const release = useRelease();
  return (
    <View style={{ gap: 20 }}>
      {active ? (
        <View style={{ gap: 10 }}>
          <SectionHead title="진행 중" c={c} />
          <Press
            card
            accessibilityRole="button"
            accessibilityLabel={`진행 중인 ${active.name}, ${todayLine(active)}, 이어 하기`}
            onPress={() => pushOpen(programPlanHref(active.programId, 'all') as Href)}
            style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}
          >
            <View style={st.titleLine}>
              <Badge label="진행 중" tone="link" c={c} />
              {active.variantLabel ? <Text style={[s.small, { color: c.muted }]}>{active.variantLabel}</Text> : null}
            </View>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
              {active.name}
            </Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
              {todayLine(active)}
            </Text>
            <View style={st.moreLine}>
              <Text style={[s.smallBold, { color: c.link }]}>이어 하기</Text>
              <Icon name="chevron-right" size={14} color={c.link} />
            </View>
          </Press>
        </View>
      ) : null}
      <View style={{ gap: 10 }}>
        <SectionHead title="수준별 투구 레슨" c={c} />
        <ProgramGrid>
          {MECHANICS_LEVELS.map(l => (
            <ProgramTile key={l.key} id={l.key} onPress={() => pushOpen(levelPreviewHref(l.key, 'all') as Href)} />
          ))}
        </ProgramGrid>
      </View>
      {THROWING_PROGRAM_GROUPS.map(({ id, label, programs }) => (
        <View key={id} style={{ gap: 12 }}>
          <SectionHead title={label} c={c} />
          <ProgramGrid>
            {programs.map(p => (
              <ProgramTile key={p.id} id={p.id} active={active?.programId === p.id} onPress={() => pushOpen(programPreviewHref(p.id, 'all') as Href)} />
            ))}
          </ProgramGrid>
        </View>
      ))}
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingTop: 24, gap: 20 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>싱커에서 훈련 목적에 맞는 프로그램을 선택하고 진행 상황을 확인할 수 있습니다.</Text>
        <ProgramGrid>
          {(['target', 'calendar-days', 'layers', 'list'] as const).map((icon, i) => (
            <View key={icon} style={{ flex: 1, gap: 8 }}>
              <Icon name={icon} size={20} color={c.link} />
              <Text style={[s.small, { color: c.muted }]}>{['목적별 훈련 선택', '일정 미리보기', '단계별 진행', '완료 기록 확인'][i]}</Text>
            </View>
          ))}
        </ProgramGrid>
      </View>
      {canOpen('/library/mechanics', release) ? (
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingTop: 24, gap: 14 }}>
          <SectionHead title="투구 드릴 영상" c={c} />
          <Press card accessibilityRole="button" accessibilityLabel="투구 드릴 영상 목록 열기"
            onPress={() => pushOpen('/library/mechanics' as Href)}
            style={{ aspectRatio: 1.32, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#081C3A' }}>
            <Image source={require('../../../assets/home-highlights/mechanics.webp')} contentFit="cover"
              contentPosition={{ left: '64%', top: '40%' }} style={StyleSheet.absoluteFill} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 32, paddingVertical: 12, paddingHorizontal: 18 }}>
              <Icon name="film" size={18} color="#061630" />
              <Text style={[s.smallBold, { color: '#061630' }]}>영상 목록 보기</Text>
            </View>
          </Press>
          <Text style={[s.body, { color: c.muted }]}>훈련 목적과 보유 장비에 맞는 드릴을 찾고 영상으로 동작을 확인할 수 있습니다.</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 진행 중 카드 한 줄 — 오늘 할 것 */
function todayLine(a: ThrowingActiveView) {
  if (a.open) return `세션 진행 중 · ${a.open.title}`;
  if (a.doneToday) return `오늘 기록 완료 · ${a.doneToday.title}`;
  if (a.mode === 'daily') return '오늘 상황에 맞는 루틴을 선택합니다.';
  if (a.today) return `오늘 · ${a.today.title}`;
  return a.note ?? '오늘 예정된 훈련이 없습니다.';
}

function Badge({ label, tone = 'muted', c }: { label: string; tone?: 'muted' | 'link' | 'danger'; c: Palette }) {
  const color = tone === 'link' ? c.link : tone === 'danger' ? c.danger : c.muted;
  return (
    <View style={[st.tag, { borderColor: tone === 'muted' ? c.line : withAlpha(color, 0.5) }]}>
      <Text style={[s.tiny, { color }]}>{label}</Text>
    </View>
  );
}

/* --------------------------------------------- 상세 --------------------------------------------- */

function Detail({ program: p, plan, fresh, write, c }: { program: ThrowingProgram; plan: Plan; fresh: boolean; write: Write; c: Palette }) {
  const active = plan.active?.programId === p.id ? plan.active : null;
  const mine = plan.history.filter((e) => e.programId === p.id);
  return (
    <View style={{ gap: 20 }}>
      <View style={st.titleLine}>
        <Badge label={THROWING_CATEGORIES[p.category]} c={c} />
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, flexShrink: 1 }]}>
          {p.org}
        </Text>
      </View>

      {write.error ? (
        <View accessibilityLiveRegion="polite" style={[s.notice, { backgroundColor: c.danger + '14' }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.danger, flex: 1 }]}>
            {write.error}
          </Text>
        </View>
      ) : null}

      {active ? (
        <RunPanel program={p} run={active} plan={plan} fresh={fresh} write={write} c={c} />
      ) : (
        <StartPanel program={p} plan={plan} fresh={fresh} write={write} c={c} />
      )}

      {/* 기간 · 대상 · 목표 · 장비 · 개요는 미리보기에 있다(R4) — 여기는 시작 · 진행 · 기록 · 확인 · 출처만 */}
      {mine.length ? <History entries={mine} c={c} /> : null}

      <View style={{ gap: 10 }}>
        <SectionHead title="시작 전 확인" c={c} />
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          {[...p.readiness, p.load, THROWING_COMMON.painStop].map((line) => (
            <View key={line} style={st.bullet}>
              <Text style={[s.body, { color: c.muted }]}>·</Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>
                {line}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <SectionHead title="출처" c={c} />
        <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
          {p.sources.map((src, i) => (
            <SourceRow key={src.url} src={src} first={i === 0} c={c} />
          ))}
        </View>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>
          {`${THROWING_COMMON.notice}\n${THROWING_COMMON.record}`}
        </Text>
      </View>
    </View>
  );
}

/* ---------- 시작 전 ---------- */

/** 지난 등판일로 고를 수 있는 날 — 오늘부터 7일 전까지(서버는 13일 전까지 받는다) */
const ANCHOR_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7];

function StartPanel({ program: p, plan, fresh, write, c }: { program: ThrowingProgram; plan: Plan; fresh: boolean; write: Write; c: Palette }) {
  const [variant, setVariant] = useState<string | null>(null);
  const [back, setBack] = useState(0);
  const [confirmed, setConfirmed] = useState<ThrowingConfirm[]>([]);
  /* 같은 시작을 다시 보낼 때 같은 id — 성공한 뒤 지운다 */
  const pendingRun = useRef<string | null>(null);
  const preview = throwingVariant(p, variant);
  const steps = p.variants?.length ? (variant ? stepsOf(p, variant) : (preview?.steps ?? p.steps)) : p.steps;
  const gate = ageGate(p, variant, plan.age);
  const needVariant = !!p.variants?.length && !exactVariant(p, variant);
  const needConfirm = p.gate.confirm.some((k) => !confirmed.includes(k));
  const finishedBefore = plan.runs.some((r) => r.programId === p.id && r.reason === 'finished');
  const other = plan.active;
  const disabled = !fresh || !!gate || needVariant || needConfirm || !!write.busy;

  async function start() {
    const runId = (pendingRun.current ??= newId());
    const r = await write.run('start', 'mechanics.startThrowingPlan', {
      runId,
      programId: p.id,
      variant,
      anchor: p.mode === 'starter' ? addDays(plan.today, -back) : null,
      confirmations: confirmed,
      expectedRunId: other?.runId ?? null,
    });
    if (r && 'ok' in r) pendingRun.current = null;
  }
  function onStart() {
    if (!other) return void start();
    showAppAlert('프로그램 바꾸기', `진행 중인 ${other.name} 프로그램을 종료하고 새 프로그램을 시작합니다.\n완료 기록은 유지됩니다.\n프로그램을 바꿀까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '바꾸기', style: 'destructive', onPress: () => void start() },
    ]);
  }

  return (
    <View style={{ gap: 16 }}>
      {other ? (
        <View style={[s.notice, { backgroundColor: withAlpha(c.link, 0.1) }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink, flex: 1 }]}>
            {`진행 중인 프로그램 · ${other.name}\n새 프로그램을 시작하기 전에 변경 여부를 확인합니다.`}
          </Text>
        </View>
      ) : null}

      {p.variants?.length ? (
        <View style={{ gap: 8 }}>
          <Text style={[s.smallBold, { color: c.muted, paddingHorizontal: 4 }]}>{`${p.variantLabel} · 필수 선택`}</Text>
          <View style={s.wrap}>
            {p.variants.map((v) => {
              const on = v.key === variant;
              return (
                <Press
                  key={v.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${p.variantLabel} ${v.label}`}
                  onPress={() => {
                    write.clearError();
                    setVariant(v.key);
                  }}
                  style={[s.chip, { backgroundColor: on ? c.raised : c.chip }]}
                >
                  <Text style={[s.body, { color: on ? c.ink : c.muted, fontWeight: on ? '600' : '400' }]}>{v.label}</Text>
                </Press>
              );
            })}
          </View>
        </View>
      ) : null}

      {p.mode === 'starter' ? (
        <View style={{ gap: 8 }}>
          <Text style={[s.smallBold, { color: c.muted, paddingHorizontal: 4 }]}>지난 등판일</Text>
          <View style={s.wrap}>
            {ANCHOR_CHOICES.map((n) => {
              const on = n === back;
              const date = addDays(plan.today, -n);
              const label = n === 0 ? '지난 등판일을 오늘로 설정' : `${n}일 전 · ${dayLabel(date)}`;
              return (
                <Press
                  key={n}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={n === 0 ? `${label}, ${dayLabel(date)}` : label}
                  onPress={() => setBack(n)}
                  style={[s.chip, { backgroundColor: on ? c.raised : c.chip }]}
                >
                  <Text style={[s.body, { color: on ? c.ink : c.muted, fontWeight: on ? '600' : '400' }]}>{label}</Text>
                </Press>
              );
            })}
          </View>
        </View>
      ) : null}

      {p.gate.confirm.length ? (
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[s.smallBold, { color: c.muted }]}>시작 전 직접 확인</Text>
          {p.gate.confirm.map((k) => {
            const on = confirmed.includes(k);
            return (
              <Press
                key={k}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={THROWING_CONFIRM_TEXT[k]}
                onPress={() => setConfirmed((cur) => (on ? cur.filter((x) => x !== k) : [...cur, k]))}
                style={st.check}
              >
                <View style={[st.box, { borderColor: on ? c.link : c.line, backgroundColor: on ? c.link : 'transparent' }]}>
                  {on ? <Text style={[s.smallBold, { color: c.onAction }]}>✓</Text> : null}
                </View>
                <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>
                  {THROWING_CONFIRM_TEXT[k]}
                </Text>
              </Press>
            );
          })}
        </View>
      ) : null}

      {gate ? <Reason text={gate} c={c} /> : null}
      <ActionButton
        label={finishedBefore ? '다시 시작' : '시작'}
        a11yLabel={`${p.name} ${finishedBefore ? '다시 시작' : '시작'}`}
        onPress={onStart}
        disabled={disabled}
        busy={write.busy === 'start'}
      />
      {needVariant || needConfirm ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>
          {needVariant ? (p.mode === 'starter' ? '등판 간격을 고르면 시작할 수 있습니다.' : '연령대를 선택하면 시작할 수 있습니다.') : '확인 항목을 모두 고르면 시작할 수 있습니다.'}
        </Text>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionHead title="일정" desc={p.mode === 'starter' ? '지난 등판일을 기준으로 일정이 정해집니다.' : p.mode === 'daily' ? '오늘 상황에 맞는 항목 하나를 선택합니다.' : undefined} c={c} />
        <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
          {steps.map((step, i) => (
            <View key={step.key} style={[st.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <When text={step.when} c={c} />
              <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
                {step.title}
              </Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
                {step.body}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/* ---------- 진행 중 ---------- */

function RunPanel({
  program: p,
  run,
  plan,
  fresh,
  write,
  c,
}: {
  program: ThrowingProgram;
  run: ThrowingActiveView;
  plan: Plan;
  fresh: boolean;
  write: Write;
  c: Palette;
}) {
  /* 칸마다 세션 id — 같은 칸을 다시 누르면(응답을 잃었을 때) 같은 id 로 보낸다 */
  const pending = useRef(new Map<string, string>());
  const off = !fresh || !!write.busy;

  async function openStep(stepKey: string) {
    const token = pending.current.get(stepKey) ?? newId();
    pending.current.set(stepKey, token);
    const r = await write.run(`open:${stepKey}`, 'mechanics.startThrowingSession', { runId: run.runId, stepKey, token });
    if (r && 'ok' in r) pending.current.delete(stepKey);
  }
  const complete = (token: string) => void write.run('complete', 'mechanics.completeThrowingSession', { runId: run.runId, token });
  function finishPhase() {
    const ph = run.phase!;
    const title = ph.isLast ? '프로그램 마치기' : '이 단계 끝내기';
    const body = ph.isLast
      ? `${run.schedule[ph.index].title} 단계를 끝내고 프로그램을 마칩니다.\n지난 기록은 유지됩니다.\n마칠까요?`
      : `${run.schedule[ph.index].title} 단계를 끝내고 ${run.schedule[ph.index + 1].title} 단계로 넘어갑니다.\n되돌릴 수 없습니다.\n넘어갈까요?`;
    showAppAlert(title, body, [
      { text: '취소', style: 'cancel' },
      { text: ph.isLast ? '마치기' : '넘어가기', onPress: () => void write.run('phase', 'mechanics.advanceThrowingPhase', { runId: run.runId, phase: ph.index }) },
    ]);
  }
  function changeAnchor() {
    const options = ANCHOR_CHOICES.map((n) => (n === 0 ? `오늘 · ${dayLabel(plan.today)}` : `${n}일 전 · ${dayLabel(addDays(plan.today, -n))}`));
    showAppMenu({ title: '지난 등판일 바꾸기', message: '실제 등판일을 선택하면 해당 날짜에 맞춰 일정이 변경됩니다.', options: [...options, '취소'], cancelButtonIndex: options.length }, (i) => {
      if (i < 0 || i >= options.length) return;
      void write.run('anchor', 'mechanics.setThrowingAnchor', { runId: run.runId, anchor: addDays(plan.today, -ANCHOR_CHOICES[i]) });
    });
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <View style={st.titleLine}>
          <Badge label="진행 중" tone="link" c={c} />
          {run.variantLabel ? <Text style={[s.small, { color: c.muted }]}>{`${p.variantLabel} ${run.variantLabel}`}</Text> : null}
        </View>
        <Fact label="시작한 날" value={dayLabel(run.startedOn, true)} c={c} />
        {run.anchor ? <Fact label="지난 등판일" value={dayLabel(run.anchor, true)} c={c} /> : null}
        {run.expected ? (
          <Fact
            label="예상 마치는 때"
            value={run.expected.from === run.expected.to ? `${dayLabel(run.expected.from)}쯤 · 원문 예시 기간 기준` : `${dayLabel(run.expected.from)}~${dayLabel(run.expected.to)}쯤 · 원문 예시 기간 기준`}
            c={c}
          />
        ) : null}
        {run.anchor ? <ActionButton label="지난 등판일 바꾸기" tone="secondary" compact onPress={changeAnchor} disabled={off || !!run.open} busy={write.busy === 'anchor'} /> : null}
      </View>

      <View style={{ gap: 10 }}>
        <SectionHead title="오늘" desc={dayLabel(plan.today, true)} c={c} />
        <TodayCard run={run} off={off} write={write} onOpen={openStep} onComplete={complete} c={c} />
        {run.phase ? (
          <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
            <Text style={[s.smallBold, { color: c.muted }]}>{`${run.phase.index + 1}/${run.phase.total} 단계 · ${run.schedule[run.phase.index].title}`}</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
              {run.phase.sessions ? `이 단계에서 세션을 ${run.phase.sessions}회 완료했습니다.` : '이 단계의 세션을 하나 이상 기록한 뒤 끝낼 수 있습니다.'}
            </Text>
            <ActionButton
              label={run.phase.isLast ? '프로그램 마치기' : '이 단계 끝내기'}
              tone="secondary"
              compact
              onPress={finishPhase}
              disabled={off || !run.phase.canFinish}
              busy={write.busy === 'phase'}
            />
          </View>
        ) : null}
      </View>

      <Schedule run={run} today={plan.today} c={c} />
    </View>
  );
}

function TodayCard({
  run,
  off,
  write,
  onOpen,
  onComplete,
  c,
}: {
  run: ThrowingActiveView;
  off: boolean;
  write: Write;
  onOpen: (stepKey: string) => void;
  onComplete: (token: string) => void;
  c: Palette;
}) {
  const card = [s.card, { backgroundColor: c.card, boxShadow: c.float }];
  if (run.open) {
    const o = run.open;
    return (
      <View style={card} accessibilityLabel={`진행 중인 세션 ${o.title}`}>
        <Badge label="세션 진행 중" tone="link" c={c} />
        <When text={o.when} c={c} />
        <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
          {o.title}
        </Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
          {o.body}
        </Text>
        <Instructions items={o.instructions} c={c} />
        {o.annotation ? <Reason text="오늘은 추가 투구 없이 기록만 남깁니다." c={c} /> : null}
        <ActionButton label="완료 기록" a11yLabel={`${o.title} 완료 기록`} onPress={() => onComplete(o.token)} disabled={off} busy={write.busy === 'complete'} />
      </View>
    );
  }
  if (run.doneToday) {
    return (
      <View style={card}>
        <Badge label="오늘 기록 완료" c={c} />
        <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
          {run.doneToday.title}
        </Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
          {run.doneToday.annotation ? '투구 없이 기록만 남겼습니다.\n내일 다시 이어갑니다.' : '내일 다시 이어갑니다.'}
        </Text>
      </View>
    );
  }
  if (run.mode === 'daily') {
    return (
      <View style={{ gap: 10 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, paddingHorizontal: 4 }]}>
          {'오늘은 어떤 상황인가요?\n해당하는 항목 하나를 선택합니다.'}
        </Text>
        {run.note ? <Reason text={run.note} c={c} /> : null}
        <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
          {run.situations.map((x, i) => (
            <View key={x.key} style={[st.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <When text={x.when} c={c} />
              <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
                {x.title}
              </Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
                {x.body}
              </Text>
              {x.blocked ? <Reason text={x.blocked} c={c} /> : null}
              <ActionButton
                label="이 상황으로 시작"
                a11yLabel={`${x.when}, ${x.title} 시작`}
                tone="secondary"
                compact
                onPress={() => onOpen(x.key)}
                disabled={off || !!x.blocked}
                busy={write.busy === `open:${x.key}`}
              />
            </View>
          ))}
        </View>
      </View>
    );
  }
  if (!run.today) {
    return (
      <View style={card}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
          {run.note ?? '오늘 예정된 훈련이 없습니다.'}
        </Text>
      </View>
    );
  }
  const step = run.today;
  return (
    <View style={card}>
      <When text={step.when} c={c} />
      <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
        {step.title}
      </Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
        {step.body}
      </Text>
      <Instructions items={step.instructions} c={c} />
      {run.blocked ? <Reason text={run.blocked} c={c} lock /> : null}
      {run.note ? <Reason text={run.note} c={c} /> : null}
      <ActionButton
        label="시작"
        a11yLabel={`${step.title} 세션 시작`}
        onPress={() => onOpen(step.stepKey)}
        disabled={off || !!run.blocked}
        busy={write.busy === `open:${step.stepKey}`}
      />
    </View>
  );
}

function Instructions({ items, c }: { items: { when: string; title: string; body: string }[]; c: Palette }) {
  if (!items.length) return null;
  return (
    <View style={{ gap: 10 }}>
      {items.map((it, i) => (
        <View key={`${i}:${it.title}`} style={st.check}>
          <Text style={[s.smallBold, { color: c.link, minWidth: 18 }]}>{i + 1}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>{`${it.when} · ${it.title}`}</Text>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
              {it.body}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const STATUS_TEXT: Record<ThrowingStepView['status'], string> = {
  done: '완료',
  today: '오늘',
  missed: '지나감',
  upcoming: '예정',
  current: '진행 중',
  finished: '끝냄',
  option: '고르는 상황',
};

function Schedule({ run, today, c }: { run: ThrowingActiveView; today: string; c: Palette }) {
  const desc = run.mode === 'starter' ? '지난 등판일 기준 날짜' : run.mode === 'phases' ? '현재 단계를 완료하면 다음 단계로 넘어갑니다.' : undefined;
  return (
    <View style={{ gap: 10 }}>
      <SectionHead title="일정" desc={desc} c={c} />
      <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
        {run.schedule.map((x, i) => {
          const dated = x.date ? dayLabel(x.date, true) : x.range ? `${dayLabel(x.range.from)}~${dayLabel(x.range.to)} 예상` : null;
          const done = x.doneDates.length ? `기록 ${x.doneDates.length}번 · 최근 ${dayLabel(x.doneDates[x.doneDates.length - 1])}` : null;
          const tone = x.status === 'today' || x.status === 'current' ? 'link' : x.status === 'missed' ? 'danger' : 'muted';
          return (
            <View
              key={x.key}
              accessibilityLabel={`${x.when} ${x.title}, ${STATUS_TEXT[x.status]}${dated ? `, ${dated}` : ''}${done ? `, ${done}` : ''}`}
              style={[st.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <View style={st.titleLine}>
                <When text={x.when} c={c} />
                <Badge label={STATUS_TEXT[x.status]} tone={tone} c={c} />
              </View>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
                {x.title}
              </Text>
              {dated ? <Text style={[s.small, { color: x.date === today ? c.link : c.muted }]}>{dated}</Text> : null}
              <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
                {x.body}
              </Text>
              {done && run.mode !== 'starter' ? <Text style={[s.small, { color: c.muted }]}>{done}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function History({ entries, c }: { entries: ThrowingNamedEntry[]; c: Palette }) {
  return (
    <View style={{ gap: 10 }}>
      <SectionHead title="지난 기록" desc="직접 남긴 완료 기록" c={c} />
      <View style={[st.list, { backgroundColor: c.card, boxShadow: c.float }]}>
        {entries.map((e, i) => (
          <View key={e.id} style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
                {e.title}
              </Text>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {[dayLabel(e.on, true), e.variantLabel, e.annotation ? '투구 없이 기록만' : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function When({ text, c }: { text: string; c: Palette }) {
  return (
    <View style={[st.when, { backgroundColor: withAlpha(c.link, 0.12) }]}>
      <Text style={[s.smallBold, { color: c.link }]}>{text}</Text>
    </View>
  );
}

function Reason({ text, c, lock = false }: { text: string; c: Palette; lock?: boolean }) {
  return (
    <View style={[st.reason, { backgroundColor: withAlpha(c.muted, 0.1) }]}>
      {lock ? <Icon name="lock" size={14} color={c.muted} /> : null}
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink, flex: 1 }]}>
        {text}
      </Text>
    </View>
  );
}

function Fact({ label, value, c }: { label: string; value: string; c: Palette }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[s.smallBold, { color: c.muted }]}>{label}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
        {value}
      </Text>
    </View>
  );
}

/** 원문 보기 — 앱 안 브라우저로. 열지 못하면(주소가 막힘 · 브라우저 없음) 안내만 */
const openSource = (url: string) =>
  void WebBrowser.openBrowserAsync(url).catch(() => showAppAlert('원문을 열 수 없습니다', '인터넷 연결을 확인한 뒤 다시 시도해 주십시오.'));

function SourceRow({ src, first, c }: { src: ThrowingSource; first: boolean; c: Palette }) {
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={`원문 보기, ${src.label}`}
      accessibilityHint="출처 웹 페이지 열기"
      onPress={() => openSource(src.url)}
      style={[st.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
          {src.label}
        </Text>
        <Text style={[s.small, { color: c.link }]}>{src.edition ? `원문 보기 · ${src.edition}` : '원문 보기'}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}

const st = StyleSheet.create({
  list: { borderRadius: 20, paddingHorizontal: 16 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  titleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  moreLine: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  tag: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  step: { paddingVertical: 14, gap: 6 },
  when: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  bullet: { flexDirection: 'row', gap: 8 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
});
