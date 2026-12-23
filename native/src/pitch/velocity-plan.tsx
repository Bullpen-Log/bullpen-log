import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { THROWING_CONFIRM_TEXT, type ThrowingProgram } from '@/lib/mechanics/throwing-catalog';
import { withJosa } from '@/lib/korean';
import { addDays } from '@/lib/mechanics/throwing';
import { VELO_CODES, VELO_DAYS, VELO_ROLE_CHECK_DAY, VELO_WEEKDAYS, veloCalendar, type VeloRole } from '@/lib/mechanics/throwing-calendar';
import { VELO_STOP_LABEL, type VeloCalendarRow, type VeloCalendarStatus, type VeloDayView } from '@/lib/mechanics/throwing-velo';
import { VELO_BLOCK_TITLE, veloDayPlan, type VeloDayPlan, type VeloDrill, type VeloHybridB, type VeloItemPlan, type VeloRollIn } from '@/lib/mechanics/throwing-velo-plan';
import type { VeloMediaView } from '@/lib/mechanics/velocity-media';
import { strengthDates, type VeloSeason } from '@/lib/mechanics/velocity-strength';
import { rpc } from '~/lib/rpc';
import type { Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { showAppAlert } from '~/shell/app-dialog';
import { Press } from '~/shell/press';
import { SectionHead, s } from '~/training/screen';
import { HybridBox, ItemFacts, VeloRoutineDay, chooseEffort, mediaKeysOf, type VeloReasons, type VeloScreenView } from './velocity-routine';
import { Badge, Check, Chip, ErrorLine, Field, Reason, dayLabel, newId, u, type VeloWrite } from './velocity-ui';

/**
 * 비시즌 구속 훈련 16주 일정(VELO-16W-01) — 투구 탭 → 프로그램 → 비시즌 구속 훈련의 실행 화면.
 *   시작 전: 역할 · 시작 월요일 · 개인 드릴 2개(①②) · 롤인 색 순서 · 하이브리드 B 강도(선택) · 시작 전 확인 · 첫 주 미리보기와 준비물
 *   진행 중: 오늘 카드('달력 n/112일' · '오늘 x/y단계') · 강도 미기록 정리 · 15주 재확인 · 적응 기간 재승인 · 오늘 훈련 · 16주 달력(날마다 미리보기) ·
 *            웨이트 · 스프린트 등록(선택, 코치 확인) · 프로그램 마치기
 * 날짜 · 순서 · 자격은 서버가 정한다(mechanics.loadVelocityPlan · velocityStep). 쓰기는 요청 id(rid)와 화면이 본 판(rev)을 함께 보낸다.
 */

export type VeloStartInfo = {
  today: string;
  schedule: string;
  starts: string[];
  roles: { key: string; label: string }[];
  drills: { key: string; label: string; colors: string[][] }[];
  confirms: { key: string; text: string }[];
  hybridB: { key: '60-70' | '70-80'; label: string }[];
  seasons: { key: string; label: string; pages: string; locked: { key: string; label: string; week: number; amount: string; page: number }[] }[];
  skipReasons: { key: string; label: string }[];
  stopReasons: { key: string; label: string }[];
  gate: string | null;
};
export type VeloLoaded = { ok: true; velo: VeloScreenView | null; start: VeloStartInfo };
/** 시작하면 종료할 지금 진행 — 이름 · 시작일 · 마지막 완료 기록(전환 전에 보인다) */
export type VeloOther = { runId: string; name: string; startedOn: string; lastOn: string | null };
type PreviewResult = { ok: true; plan: VeloDayPlan; media: Record<string, VeloMediaView> } | { error: string };

const ROLL_IN_KEYS: readonly VeloRollIn[] = ['green-blue', 'blue-red'];
const CIRCLED = ['①', '②'];
const otherDates = (o: VeloOther) => `${dayLabel(o.startedOn)} 시작 · ${o.lastOn ? `마지막 기록 ${dayLabel(o.lastOn)}` : '완료 기록 없음'}`;

export function VelocityPlan({
  program,
  loaded,
  other,
  fresh,
  write,
  toTop,
  c,
}: {
  program: ThrowingProgram;
  loaded: VeloLoaded;
  /** 진행 중인 다른 run(예전 단계 방식의 이 프로그램 포함) — 시작하면 바꾼다 */
  other: VeloOther | null;
  fresh: boolean;
  write: VeloWrite;
  toTop: () => void;
  c: Palette;
}) {
  const reasons: VeloReasons = { skip: loaded.start.skipReasons, stop: loaded.start.stopReasons };
  return loaded.velo ? (
    <Run velo={loaded.velo} start={loaded.start} reasons={reasons} fresh={fresh} write={write} toTop={toTop} c={c} />
  ) : (
    <Signup program={program} start={loaded.start} other={other} fresh={fresh} write={write} toTop={toTop} c={c} />
  );
}

/* ------------------------------- 시작 전 ------------------------------- */

export function Signup({
  program: p,
  start,
  other,
  fresh,
  write,
  toTop,
  c,
}: {
  program: ThrowingProgram;
  start: VeloStartInfo;
  other: VeloOther | null;
  fresh: boolean;
  write: VeloWrite;
  toTop: () => void;
  c: Palette;
}) {
  const [role, setRole] = useState<VeloRole | null>(null);
  const [startOn, setStartOn] = useState<string | null>(null);
  const [drills, setDrills] = useState<VeloDrill[]>([]);
  const [rollIn, setRollIn] = useState<VeloRollIn | null>(null);
  const [hybridB, setHybridB] = useState<VeloHybridB | null>(null);
  const [gateOk, setGateOk] = useState<string[]>([]);
  const [confirms, setConfirms] = useState<string[]>([]);
  const [preview, setPreview] = useState<number | null>(null);
  /* 같은 시작을 다시 보낼 때 같은 id — 성공한 뒤 지운다 */
  const pendingRun = useRef<string | null>(null);

  const needRollIn = drills.includes('roll-in');
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  const missing = [
    !role ? '역할' : null,
    !startOn ? '시작 월요일' : null,
    drills.length !== 2 ? '개인 드릴 2개' : null,
    needRollIn && !rollIn ? '롤인 공 색 순서' : null,
    p.gate.confirm.some((k) => !gateOk.includes(k)) || start.confirms.some((k) => !confirms.includes(k.key)) ? '시작 전 확인' : null,
  ].filter((x): x is string => !!x);
  const ready = !missing.length && !start.gate;
  const draft = role && startOn && drills.length === 2 ? { role, startOn, drills: [drills[0], drills[1]] as [VeloDrill, VeloDrill], rollIn: needRollIn ? rollIn : null, hybridB } : null;
  /* 첫 주 순서와 준비물 — 서버와 같은 순수 함수로 그 자리에서 셈한다(시작하면 서버가 다시 만든다) */
  const week = draft ? Array.from({ length: 7 }, (_, k) => veloDayPlan({ ...draft, strength: null, hand: null }, k + 1)) : null;
  const firstWeek = role && startOn ? veloCalendar(role, startOn).slice(0, 7) : null;
  const equipment = week ? [...new Set(week.flatMap((d) => d.equipment))] : [];

  async function begin() {
    if (!draft) return;
    const runId = (pendingRun.current ??= newId());
    const r = await write.run('start', 'mechanics.startVelocityPlan', {
      runId,
      schedule: start.schedule,
      expectedRunId: other?.runId ?? null,
      confirmations: gateOk,
      confirms,
      ...draft,
    });
    if (r && 'ok' in r) {
      pendingRun.current = null;
      toTop();
    }
  }
  function onStart() {
    if (!other) return void begin();
    showAppAlert('프로그램 바꾸기', `진행 중인 ${other.name} 프로그램을 종료하고 16주 일정을 시작합니다.\n${otherDates(other)}\n완료 기록은 유지됩니다.\n바꿀까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '바꾸기', style: 'destructive', onPress: () => void begin() },
    ]);
  }

  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 4 }}>
        <SectionHead title="16주 일정 시작" desc="월요일부터 112일 동안 날마다 정해진 투구 순서를 따릅니다." c={c} />
      </View>
      {other ? <Reason text={`진행 중인 프로그램 · ${other.name}\n${otherDates(other)}\n시작하면 지금 프로그램을 종료하고 16주 일정으로 바꿉니다.`} tone="link" c={c} /> : null}
      <ErrorLine text={write.error} c={c} />

      <Pick title="역할 · 필수" c={c}>
        {start.roles.map((r) => (
          <Chip key={r.key} label={r.label} on={role === r.key} onPress={() => setRole(r.key as VeloRole)} c={c} />
        ))}
      </Pick>
      <Pick title="시작 월요일 · 필수" desc="오늘 이후 월요일만 고를 수 있습니다." c={c}>
        {start.starts.map((d) => (
          <Chip key={d} label={dayLabel(d)} a11y={`시작 ${dayLabel(d)}`} on={startOn === d} onPress={() => setStartOn(d)} c={c} />
        ))}
      </Pick>
      <Pick title="개인 드릴 2개 · 필수" desc="코치와 정한 서로 다른 드릴 두 개를 순서대로 고릅니다(원문 11쪽)." c={c}>
        {start.drills.map((d) => {
          const at = drills.indexOf(d.key as VeloDrill);
          return (
            <Chip
              key={d.key}
              label={at >= 0 ? `${CIRCLED[at]} ${d.label}` : d.label}
              on={at >= 0}
              disabled={at < 0 && drills.length >= 2}
              onPress={() => setDrills((cur) => (at >= 0 ? cur.filter((x) => x !== d.key) : cur.length < 2 ? [...cur, d.key as VeloDrill] : cur))}
              c={c}
            />
          );
        })}
      </Pick>
      {needRollIn ? (
        <Pick title="롤인 공 색 순서 · 필수" c={c}>
          {(start.drills.find((d) => d.key === 'roll-in')?.colors ?? []).map((colors, i) => (
            <Chip key={ROLL_IN_KEYS[i]} label={colors.join(' → ')} on={rollIn === ROLL_IN_KEYS[i]} onPress={() => setRollIn(ROLL_IN_KEYS[i])} c={c} />
          ))}
        </Pick>
      ) : null}
      <Pick title="하이브리드 B 강도 · 선택" desc="원문 13쪽(70~80%)과 15쪽(60~70%)이 달라 자동으로 고르지 않습니다. 코치가 정한 경우만 고릅니다." c={c}>
        <Chip label="정하지 않음(미확정)" on={hybridB == null} onPress={() => setHybridB(null)} c={c} />
        {start.hybridB.map((h) => (
          <Chip key={h.key} label={h.label} on={hybridB === h.key} onPress={() => setHybridB(h.key)} c={c} />
        ))}
      </Pick>

      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <Text style={[s.smallBold, { color: c.muted }]}>시작 전 직접 확인</Text>
        {p.gate.confirm.map((k) => (
          <Check key={k} label={THROWING_CONFIRM_TEXT[k]} on={gateOk.includes(k)} onPress={() => setGateOk((cur) => toggle(cur, k))} c={c} />
        ))}
        {start.confirms.map((k) => (
          <Check key={k.key} label={k.text} on={confirms.includes(k.key)} onPress={() => setConfirms((cur) => toggle(cur, k.key))} c={c} />
        ))}
      </View>

      {firstWeek ? (
        <View style={{ gap: 10 }}>
          <SectionHead title="첫 주 미리보기" desc={draft ? '날을 누르면 그날 순서를 봅니다.' : '개인 드릴 2개를 고르면 그날 순서를 볼 수 있습니다.'} c={c} />
          <View style={[u.list, { backgroundColor: c.card, boxShadow: c.float }]}>
            {firstWeek.map((d, i) => (
              <View key={d.n} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
                <Press
                  accessibilityRole="button"
                  accessibilityState={{ expanded: preview === d.n, disabled: !draft }}
                  disabled={!draft}
                  onPress={() => setPreview((cur) => (cur === d.n ? null : d.n))}
                  style={u.row}
                >
                  <Text style={[s.small, { color: c.muted, width: 92 }]}>{dayLabel(d.date)}</Text>
                  <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>
                    {VELO_CODES[d.code].title}
                  </Text>
                </Press>
                {preview === d.n && draft ? <DayPreview body={{ n: d.n, draft: true, ...draft }} c={c} /> : null}
              </View>
            ))}
          </View>
          {equipment.length ? <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>{`첫 주 준비물 · ${equipment.join(', ')}`}</Text> : null}
        </View>
      ) : null}

      {start.gate ? <Reason text={start.gate} tone="danger" c={c} /> : null}
      <ActionButton label="16주 일정 시작" a11yLabel={`${p.name} 16주 일정 시작`} onPress={onStart} disabled={!fresh || !ready || !!write.busy} busy={write.busy === 'start'} />
      {missing.length ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>
          {`${withJosa(missing.join(' · '), '을/를')} 고르면 시작할 수 있습니다.`}
        </Text>
      ) : null}
    </View>
  );
}

function Pick({ title, desc, children, c }: { title: string; desc?: string; children: ReactNode; c: Palette }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[s.smallBold, { color: c.muted, paddingHorizontal: 4 }]}>{title}</Text>
      {desc ? <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>{desc}</Text> : null}
      <View accessibilityRole="radiogroup" style={s.wrap}>
        {children}
      </View>
    </View>
  );
}

/** 한 날의 순서 미리보기(읽기만 — 시작 단추 없음). 동작을 누르면 처방 · 시범을 편다 */
function DayPreview({ body, c }: { body: Record<string, unknown>; c: Palette }) {
  const json = JSON.stringify(body);
  const [res, setRes] = useState<PreviewResult | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    rpc<PreviewResult>('mechanics.loadVelocityPreview', JSON.parse(json)).then(
      (r) => alive && setRes(r),
      () => alive && setRes({ error: '불러오지 못했습니다.\n연결을 확인한 뒤 다시 엽니다.' })
    );
    return () => {
      alive = false;
    };
  }, [json]);
  if (!res) return <Text style={[s.small, { color: c.muted, paddingVertical: 10 }]}>순서를 불러오는 중입니다.</Text>;
  if ('error' in res) return <Reason text={res.error} tone="danger" c={c} />;
  const plan = res.plan;
  return (
    <View style={{ gap: 10, paddingBottom: 12 }}>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
        {[`${plan.week}주 ${plan.weekdayLabel} · ${plan.title} · 원문 ${plan.page}쪽`, plan.sequence, plan.handNote].filter(Boolean).join('\n')}
      </Text>
      {plan.blocks.length ? (
        plan.blocks.map((b) => (
          <View key={b.key} style={{ gap: 4 }}>
            <Text style={[s.smallBold, { color: c.ink }]}>{VELO_BLOCK_TITLE[b.key]}</Text>
            {b.items.map((it) => (
              <PreviewItem key={it.id} item={it} media={res.media} open={open === it.id} onToggle={() => setOpen((cur) => (cur === it.id ? null : it.id))} c={c} />
            ))}
          </View>
        ))
      ) : (
        <Text style={[s.small, { color: c.muted }]}>이날은 훈련 순서가 없습니다.</Text>
      )}
    </View>
  );
}

function PreviewItem({ item, media, open, onToggle, c }: { item: VeloItemPlan; media: Record<string, VeloMediaView>; open: boolean; onToggle: () => void; c: Palette }) {
  const demos = mediaKeysOf(item).map((k) => media[k]?.status);
  return (
    <View style={{ gap: 6 }}>
      <Press accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={[u.line, { minHeight: 40 }]}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink, flex: 1 }]}>
          {`${item.label} · ${item.sets.length}세트`}
        </Text>
        {demos.includes('pending') ? <Badge label="시범 확인 필요" tone="danger" c={c} /> : demos.includes('ready') ? <Badge label="시범 있음" c={c} /> : null}
      </Press>
      {open ? <ItemFacts item={item} media={media} allMedia c={c} /> : null}
    </View>
  );
}

/* ------------------------------- 진행 중 ------------------------------- */

const STATUS_LABEL: Record<VeloCalendarStatus, string> = {
  done: '완료',
  incomplete: '기록 · 미완료',
  stopped: '멈춤',
  partial: '부분 기록',
  open: '진행 중',
  missed: '하지 못함',
  today: '오늘',
  upcoming: '예정',
  rest: '휴식',
  noGame: '경기 없음',
  afterGame: '경기 다음 날 조정',
};
const STATUS_TONE: Partial<Record<VeloCalendarStatus, 'link' | 'danger'>> = { done: 'link', open: 'link', today: 'link', stopped: 'danger', missed: 'danger' };

function Run({
  velo,
  start,
  reasons,
  fresh,
  write,
  toTop,
  c,
}: {
  velo: VeloScreenView;
  start: VeloStartInfo;
  reasons: VeloReasons;
  fresh: boolean;
  write: VeloWrite;
  toTop: () => void;
  c: Palette;
}) {
  const off = !fresh || !!write.busy;
  const step = (key: string, op: string, extra: Record<string, unknown> = {}) => write.run(key, 'mechanics.velocityStep', { runId: velo.runId, rev: velo.rev, op, ...extra });
  /* 오늘 여는 토큰 — 응답을 잃고 다시 누르면 같은 토큰(서버가 연 날을 그대로 돌려준다) */
  const pendingOpen = useRef<string | null>(null);
  async function open() {
    const token = (pendingOpen.current ??= newId());
    const r = await step('open', 'open', { n: velo.card.n, token });
    if (r && 'ok' in r) pendingOpen.current = null;
  }
  const dayOpen = velo.day?.status === 'open';

  async function finishNow() {
    const r = await write.run('finishRun', 'mechanics.finishVelocityRun', { runId: velo.runId });
    if (r && 'ok' in r) toTop();
  }
  function finishRun() {
    showAppAlert('프로그램 마치기', '16주 일정을 마칩니다.\n지난 기록과 투구 기록은 유지됩니다.\n마칠까요?', [
      { text: '취소', style: 'cancel' },
      { text: '마치기', onPress: () => void finishNow() },
    ]);
  }

  return (
    <View style={{ gap: 20 }}>
      {!dayOpen ? <ErrorLine text={write.error} c={c} /> : null}
      <TodayCard velo={velo} off={off} onOpen={open} busy={write.busy === 'open'} c={c} />

      {velo.pendingEffort.length ? <PendingEffort velo={velo} off={off} step={step} c={c} /> : null}
      {velo.roleCheck.open ? <RoleCheck velo={velo} start={start} off={off} step={step} c={c} /> : null}
      {velo.adaptation.hold || velo.card.fix === 'future' ? <FutureApproval velo={velo} off={off} step={step} c={c} /> : null}
      {!velo.hybridB && !dayOpen ? (
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
          <Text style={[s.smallBold, { color: c.muted }]}>하이브리드 날 강도 · 코치 지정 전</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
            하이브리드 날에는 코치가 강도를 정하기 전까지 던지는 동작을 진행하지 않습니다.
          </Text>
          <HybridBox velo={velo} reason={null} off={off} write={write} c={c} />
        </View>
      ) : null}

      {dayOpen ? <VeloRoutineDay velo={velo} reasons={reasons} write={write} fresh={fresh} c={c} /> : velo.day ? <DaySummary day={velo.day} c={c} /> : null}

      <Overview velo={velo} c={c} />
      <Calendar velo={velo} c={c} />
      <Strength velo={velo} start={start} off={off} step={step} c={c} />

      {velo.canFinish ? (
        <View style={{ gap: 8 }}>
          {velo.unresolved ? <Reason text={velo.unresolved} tone="link" c={c} /> : null}
          <ActionButton label="프로그램 마치기" tone="secondary" onPress={finishRun} disabled={off || !!velo.unresolved} busy={write.busy === 'finishRun'} />
        </View>
      ) : null}
    </View>
  );
}

type Step = (key: string, op: string, extra?: Record<string, unknown>) => Promise<unknown>;
const okOf = (r: unknown) => !!r && typeof r === 'object' && 'ok' in r;

function TodayCard({ velo, off, onOpen, busy, c }: { velo: VeloScreenView; off: boolean; onOpen: () => void; busy: boolean; c: Palette }) {
  const card = velo.card;
  const head = card.action === 'before' ? '시작 전' : card.action === 'after' ? '16주 일정 종료' : `${card.week}주 ${card.weekdayLabel} · ${card.title}`;
  return (
    <View style={{ gap: 10 }}>
      <SectionHead title="오늘" desc={`${dayLabel(velo.today)} · 달력 ${velo.calendarDay}/${VELO_DAYS}일`} c={c} />
      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <View style={u.line}>
          <Badge label="16주 일정" tone="link" c={c} />
          {card.step ? <Badge label={`오늘 ${card.step.at}/${card.step.total}단계`} tone="link" c={c} /> : null}
        </View>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
          {head}
        </Text>
        {card.reason ? (
          <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
            {card.reason}
          </Text>
        ) : null}
        {card.fix === 'roleCheck' ? <Reason text="아래 '역할 · 경기일 재확인'을 먼저 남깁니다." tone="link" c={c} /> : null}
        {card.fix === 'future' ? <Reason text="아래 '남은 일정 재승인'을 먼저 남깁니다." tone="link" c={c} /> : null}
        {card.equipment.length && (card.action === 'start' || card.action === 'resume' || card.action === 'before') ? (
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>{`준비물 · ${card.equipment.join(', ')}`}</Text>
        ) : null}
        {card.action === 'start' ? <ActionButton label="오늘 훈련 시작" a11yLabel={`${card.title} 훈련 시작`} onPress={onOpen} disabled={off} busy={busy} /> : null}
        {velo.next ? (
          <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
            {[`다음 · ${dayLabel(velo.next.date)} ${velo.next.title}`, velo.nextHigh && velo.nextHigh.n !== velo.next.n ? `다음 고강도 · ${dayLabel(velo.nextHigh.date)} ${velo.nextHigh.title}` : null]
              .filter(Boolean)
              .join('\n')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** 자정에 닫혔거나 강도 없이 닫힌 날 — 강도를 남겨야 투구 기록이 생긴다 */
function PendingEffort({ velo, off, step, c }: { velo: VeloScreenView; off: boolean; step: Step; c: Palette }) {
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.smallBold, { color: c.muted }]}>체감 강도를 남기지 않은 투구</Text>
      {velo.pendingEffort.map((d) => (
        <View key={d.n} style={[u.line, { justifyContent: 'space-between' }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink, flex: 1 }]}>{`${dayLabel(d.on)} · ${d.n}일차 ${d.title} · ${d.throws}구`}</Text>
          <ActionButton
            label="강도 남기기"
            tone="secondary"
            compact
            disabled={off}
            onPress={() => chooseEffort('체감 강도', `${d.n}일차에 던진 ${d.throws}구의 체감 강도를 고릅니다.`, (effort) => void step(`effort:${d.n}`, 'effort', { n: d.n, effort }))}
          />
        </View>
      ))}
    </View>
  );
}

/** 13주부터 — 선발 · 구원 역할과 실제 경기일을 다시 확인한다(15~16주 일정이 이에 맞춰 바뀐다) */
function RoleCheck({ velo, start, off, step, c }: { velo: VeloScreenView; start: VeloStartInfo; off: boolean; step: Step; c: Palette }) {
  const latest = velo.roleCheck.latest;
  const [role, setRole] = useState<VeloRole>(latest?.role ?? velo.role);
  const [same, setSame] = useState<boolean | null>(null);
  const [games, setGames] = useState<string[]>([]);
  const [coach, setCoach] = useState(false);
  const [edit, setEdit] = useState(velo.roleCheck.needed);
  /* 재확인은 아직 열지 않은 날부터 — 오늘 이미 연 날은 그대로(서버와 같은 셈) */
  const from = Math.max(VELO_ROLE_CHECK_DAY, velo.day ? velo.n + 1 : velo.n);
  const dates = from <= VELO_DAYS ? Array.from({ length: VELO_DAYS - from + 1 }, (_, k) => addDays(velo.startOn, from - 1 + k)) : [];
  const ok = same === true || (same === false && games.length > 0 && games.length <= 8 && coach);
  const roleLabel = (r: string) => start.roles.find((x) => x.key === r)?.label ?? r;
  async function save() {
    const r = await step('roleCheck', 'roleCheck', { role, same: same === true, games: same ? [] : games, coach });
    if (okOf(r)) setEdit(false);
  }
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.smallBold, { color: c.muted }]}>역할 · 경기일 재확인</Text>
      {velo.roleCheck.needed ? <Reason text="15주차 전에 선발 · 구원 역할과 실제 경기일을 다시 확인해야 합니다." tone="link" c={c} /> : null}
      {latest ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink }]}>
          {`최근 재확인 · ${roleLabel(latest.role)} · ${latest.same ? '원래 경기일 그대로' : `경기일 ${latest.games.map((g) => dayLabel(g)).join(', ')}`} · ${latest.from}일차부터 적용`}
        </Text>
      ) : null}
      {!edit ? (
        <ActionButton label="다시 확인하기" tone="secondary" compact onPress={() => setEdit(true)} disabled={off || !dates.length} />
      ) : (
        <View style={{ gap: 10 }}>
          <Pick title="역할" c={c}>
            {start.roles.map((r) => (
              <Chip key={r.key} label={r.label} on={role === r.key} onPress={() => setRole(r.key as VeloRole)} c={c} />
            ))}
          </Pick>
          <Pick title="경기일" c={c}>
            <Chip label="원래 일정 그대로" on={same === true} onPress={() => setSame(true)} c={c} />
            <Chip label="경기일이 바뀌었습니다" on={same === false} onPress={() => setSame(false)} c={c} />
          </Pick>
          {same === false ? (
            <View style={{ gap: 8 }}>
              <Pick title={`실제 경기일 · 1~8일(${from}일차 이후)`} c={c}>
                {dates.map((d) => (
                  <Chip
                    key={d}
                    label={dayLabel(d)}
                    on={games.includes(d)}
                    disabled={!games.includes(d) && games.length >= 8}
                    onPress={() => setGames((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))}
                    c={c}
                  />
                ))}
              </Pick>
              <Check label="바뀐 경기일로 조정한 남은 일정을 코치가 승인했습니다." on={coach} onPress={() => setCoach((v) => !v)} c={c} />
            </View>
          ) : null}
          <ActionButton
            label="재확인 남기기"
            compact
            disabled={off || !ok}
            onPress={() => void save()}
          />
        </View>
      )}
    </View>
  );
}

/** 적응 기간(1~4주)에 마치지 못한 날 — 코치가 남은 일정을 다시 승인해야 고강도 날을 연다 */
function FutureApproval({ velo, off, step, c }: { velo: VeloScreenView; off: boolean; step: Step; c: Palette }) {
  const [coach, setCoach] = useState(false);
  const missing = velo.adaptation.missing;
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.smallBold, { color: c.muted }]}>남은 일정 재승인</Text>
      <Reason text={`적응 기간(1~4주) 중 마치지 못한 날 · ${missing.map((n) => `${n}일차`).join(', ') || '없음'}`} tone="link" c={c} />
      {velo.adaptation.approved ? (
        <Text style={[s.small, { color: c.muted }]}>{`지난 재승인 · ${velo.adaptation.approved.from}일차 · 그때 빠진 날 ${velo.adaptation.approved.missed.length}일`}</Text>
      ) : null}
      <Check label="빠진 날을 확인하고 남은 일정을 코치가 다시 승인했습니다." on={coach} onPress={() => setCoach((v) => !v)} c={c} />
      <ActionButton label="재승인 남기기" compact disabled={off || !coach || !missing.length} onPress={() => void step('future', 'future')} />
    </View>
  );
}

/** 오늘 마친 날의 요약 */
function DaySummary({ day, c }: { day: VeloDayView; c: Palette }) {
  const sum = day.summary;
  const status = day.status === 'done' ? '오늘 기록을 마쳤습니다' : day.status === 'stopped' ? '오늘 훈련을 멈췄습니다' : '오늘 기록을 부분 기록으로 남겼습니다';
  const lines = [
    sum ? `동작 ${sum.full}/${sum.total} 완료${sum.skipped ? ` · 건너뜀 ${sum.skipped}` : ''}` : null,
    day.throws ? `투구 ${day.throws}구` : null,
    day.effort != null ? `체감 강도 ${day.effort}%` : null,
    day.log ? (day.log.kind === 'linked' ? '기존 투구 기록과 연결' : '투구 기록에 남김') : null,
    day.stop ? `멈춘 까닭 · ${VELO_STOP_LABEL[day.stop]}` : null,
  ].filter(Boolean);
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.bodyBold, { color: c.ink }]}>{status}</Text>
      {lines.length ? <Text style={[s.body, { color: c.muted }]}>{lines.join('\n')}</Text> : null}
    </View>
  );
}

function Overview({ velo, c }: { velo: VeloScreenView; c: Palette }) {
  const pr = velo.progress;
  const extra = [pr.incomplete ? `미완료 ${pr.incomplete}` : null, pr.stopped ? `멈춤 ${pr.stopped}` : null, pr.partial ? `부분 ${pr.partial}` : null, pr.missed ? `못 함 ${pr.missed}` : null].filter(Boolean);
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={u.line}>
        <Badge label={velo.roleLabel} tone="link" c={c} />
        <Text style={[s.small, { color: c.muted }]}>{`${dayLabel(velo.startOn)}~${dayLabel(velo.endOn)}`}</Text>
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
        {`개인 드릴 · ${velo.drills.map((d, i) => `${CIRCLED[i]} ${d.label}`).join('  ')}`}
      </Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
        {[`완료 ${pr.done}일 · 지금까지 해야 했던 날 ${pr.due}일`, extra.length ? extra.join(' · ') : null, velo.hybridB ? `하이브리드 B 강도 · 코치 지정 ${velo.hybridB}%` : '하이브리드 B 강도 · 미확정']
          .filter(Boolean)
          .join('\n')}
      </Text>
    </View>
  );
}

/** 지난날에 실제로 한 것 한 줄 — 적지 않은 값은 쓰지 않는다 */
const recordLine = (r: NonNullable<VeloCalendarRow['record']>, throws: number | null) =>
  [
    `실제 기록 · 동작 ${r.full}/${r.total}`,
    r.skipped ? `건너뜀 ${r.skipped}` : null,
    throws ? `투구 ${throws}구` : null,
    r.effort != null ? `체감 강도 ${r.effort}%` : null,
    r.stop ? `멈춘 까닭 ${VELO_STOP_LABEL[r.stop]}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** 16주 달력 — 이번 주를 펴 두고, 날을 누르면 그날 순서를 미리 본다. 끝난 날은 실제 기록도 함께 */
function Calendar({ velo, c }: { velo: VeloScreenView; c: Palette }) {
  const thisWeek = Math.min(16, Math.max(1, Math.ceil(Math.max(velo.n, 1) / 7)));
  const [week, setWeek] = useState<number | null>(thisWeek);
  const [preview, setPreview] = useState<number | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <SectionHead title="16주 일정" desc="주를 누르면 날마다의 훈련을 봅니다." c={c} />
      <View style={[u.list, { backgroundColor: c.card, boxShadow: c.float }]}>
        {velo.weeks.map((w, i) => (
          <View key={w.week} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
            <Press accessibilityRole="button" accessibilityState={{ expanded: week === w.week }} onPress={() => setWeek((cur) => (cur === w.week ? null : w.week))} style={u.row}>
              <Text style={[s.bodyBold, { color: w.week === thisWeek ? c.link : c.ink, width: 52 }]}>{`${w.week}주`}</Text>
              <Text style={[s.small, { color: c.muted, flex: 1 }]}>{`완료 ${w.done}/${w.due} · 고강도 ${w.high}일 · 원문 ${w.page}쪽`}</Text>
            </Press>
            {week === w.week
              ? velo.calendar
                  .filter((d) => d.week === w.week)
                  .map((d) => (
                    <View key={d.n}>
                      <DayRow row={d} open={preview === d.n} onPress={() => setPreview((cur) => (cur === d.n ? null : d.n))} c={c} />
                      {preview === d.n ? (
                        <>
                          {d.record ? <Reason text={recordLine(d.record, d.throws)} c={c} /> : null}
                          <DayPreview body={{ n: d.n }} c={c} />
                        </>
                      ) : null}
                    </View>
                  ))
              : null}
          </View>
        ))}
      </View>
    </View>
  );
}

function DayRow({ row, open, onPress, c }: { row: VeloCalendarRow; open: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${dayLabel(row.date)} ${row.n}일차 ${row.title}, ${STATUS_LABEL[row.status]}`}
      onPress={onPress}
      style={[u.row, { paddingLeft: 8 }]}
    >
      <Text style={[s.small, { color: c.muted, width: 92 }]}>{dayLabel(row.date)}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
          {row.title}
        </Text>
        {row.original ? <Text style={[s.tiny, { color: c.muted }]}>{`원래 · ${row.original.title}`}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Badge label={STATUS_LABEL[row.status]} tone={STATUS_TONE[row.status] ?? 'muted'} c={c} />
        {row.strength ? <Badge label="웨이트" c={c} /> : null}
        {row.throws ? <Text style={[s.tiny, { color: c.muted }]}>{`${row.throws}구`}</Text> : null}
      </View>
    </Press>
  );
}

/** 웨이트 · 스프린트 6주(선택) — 코치가 확인한 경우만 등록. 원문 단위 확인 전인 줄은 코치가 정한 분량을 적어야 한다 */
function Strength({ velo, start, off, step, c }: { velo: VeloScreenView; start: VeloStartInfo; off: boolean; step: Step; c: Palette }) {
  const plan = velo.strength;
  const [edit, setEdit] = useState(false);
  const [season, setSeason] = useState<VeloSeason | null>(null);
  const [monday, setMonday] = useState<string | null>(null);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [overlap, setOverlap] = useState(false);
  const seasonInfo = start.seasons.find((x) => x.key === season) ?? null;
  /* 6주가 16주 안에 들어가는 오늘 이후 월요일 */
  const mondays = Array.from({ length: 11 }, (_, k) => addDays(velo.startOn, k * 7)).filter((d) => d >= velo.today);
  const wd = [...weekdays].sort((a, b) => a - b);
  const ready = !!season && !!monday && wd.length === 3 && overlap && (seasonInfo?.locked ?? []).every((r) => (values[r.key] ?? '').trim().length > 0);
  const anyDone = !!plan?.dates.some((d) => d.done);
  const seasonLabel = (k: string) => start.seasons.find((x) => x.key === k)?.label ?? k;
  async function register() {
    const coachValues = Object.fromEntries((seasonInfo?.locked ?? []).map((r) => [r.key, (values[r.key] ?? '').trim()]));
    const r = await step('strength:set', 'strength', { plan: { season, startOn: monday, weekdays: wd, coachValues }, overlap });
    if (okOf(r)) setEdit(false);
  }
  return (
    <View style={{ gap: 10 }}>
      <SectionHead title="웨이트 · 스프린트(선택)" desc="원문 29~36쪽 6주 예시입니다. 코치가 확인한 경우만 등록합니다." c={c} />
      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        {plan ? (
          <View style={{ gap: 8 }}>
            <Text style={[s.bodyBold, { color: c.ink }]}>{`${seasonLabel(plan.season)} 예시 · ${plan.weekdays.map((d) => VELO_WEEKDAYS[d]).join(' · ')}`}</Text>
            <Text style={[s.small, { color: c.muted }]}>{`${dayLabel(plan.dates[0].date)}~${dayLabel(plan.dates[plan.dates.length - 1].date)} · 완료 ${plan.dates.filter((d) => d.done).length}/${plan.dates.length}일`}</Text>
            {Object.keys(plan.coachValues).length ? (
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {Object.entries(plan.coachValues)
                  .map(([k, v]) => `${(start.seasons.flatMap((x) => x.locked).find((r) => r.key === k)?.label ?? k)} · 코치 지정 ${v}`)
                  .join('\n')}
              </Text>
            ) : null}
            <ActionButton
              label="웨이트 일정 지우기"
              tone="secondary"
              compact
              disabled={off || anyDone}
              onPress={() =>
                showAppAlert('웨이트 일정 지우기', '등록한 웨이트 · 스프린트 일정을 지웁니다.\n투구 일정은 그대로입니다.', [
                  { text: '취소', style: 'cancel' },
                  { text: '지우기', style: 'destructive', onPress: () => void step('strength:clear', 'strength', { plan: null, overlap: false }) },
                ])
              }
            />
            {anyDone ? <Text style={[s.small, { color: c.muted }]}>이미 진행한 웨이트 기록이 있어 일정을 바꿀 수 없습니다.</Text> : null}
          </View>
        ) : !edit ? (
          <ActionButton label="웨이트 일정 등록" tone="secondary" compact onPress={() => setEdit(true)} disabled={off || !mondays.length} />
        ) : (
          <View style={{ gap: 12 }}>
            <Pick title="예시" c={c}>
              {start.seasons.map((x) => (
                <Chip key={x.key} label={`${x.label}(원문 ${x.pages}쪽)`} on={season === x.key} onPress={() => setSeason(x.key as VeloSeason)} c={c} />
              ))}
            </Pick>
            <Pick title="시작 월요일" c={c}>
              {mondays.map((d) => (
                <Chip key={d} label={dayLabel(d)} on={monday === d} onPress={() => setMonday(d)} c={c} />
              ))}
            </Pick>
            <Pick title="훈련 요일 3개" desc="회복 · 휴식 · 경기일과 겹치지 않는 요일을 고릅니다." c={c}>
              {VELO_WEEKDAYS.map((label, i) => (
                <Chip
                  key={label}
                  label={label}
                  on={weekdays.includes(i)}
                  disabled={!weekdays.includes(i) && weekdays.length >= 3}
                  onPress={() => setWeekdays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))}
                  c={c}
                />
              ))}
            </Pick>
            {seasonInfo?.locked.length ? (
              <View style={{ gap: 8 }}>
                <Reason text="아래 줄은 원문 단위를 확인하기 전이라 코치가 정한 분량을 적어야 진행할 수 있습니다." tone="link" c={c} />
                {seasonInfo.locked.map((r) => (
                  <Field
                    key={r.key}
                    label={`${r.week}주 · ${r.label} · 원문 ${r.amount}(${r.page}쪽)`}
                    value={values[r.key] ?? ''}
                    onChange={(v) => setValues((cur) => ({ ...cur, [r.key]: v }))}
                    numeric={false}
                    placeholder="코치가 정한 분량(40자 안)"
                    c={c}
                  />
                ))}
              </View>
            ) : null}
            {season && monday && wd.length === 3 ? (
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {`${strengthDates({ startOn: monday, weekdays: wd as [number, number, number] }).length}일 · ${dayLabel(monday)}부터 6주`}
              </Text>
            ) : null}
            <Check label="운동 탭 계획과 같은 날 겹치면 코치가 먼저 검토했습니다." on={overlap} onPress={() => setOverlap((v) => !v)} c={c} />
            <ActionButton
              label="웨이트 일정 등록"
              compact
              disabled={off || !ready}
              onPress={() => void register()}
            />
          </View>
        )}
      </View>
    </View>
  );
}
