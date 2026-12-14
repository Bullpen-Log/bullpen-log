'use client';

import { useState, useTransition } from 'react';
import { ChevronRight } from '@/components/icon';
import { Modal } from '@/components/modal';
import { Segmented } from '@/components/segmented';
import { DisclosureButton } from '@/components/disclosure';
import { ErrorLine } from '@/components/error-line';
import { OFFLINE_MESSAGE, orOffline } from '@/lib/action-offline';
import { equipmentName } from '@/lib/equipment-requirements';
import { startProgram } from '@/app/actions/program';
import {
  BASICS_MIN_AGE,
  GOAL_LABELS,
  PLUS_RESERVE,
  PROGRAM_MIN_AGE,
  PROGRAM_ADVANCE_NOTE,
  PROGRAM_EQUIPMENT_NOTE,
  TM_LOOKBACK_DAYS,
  profileBlock,
  type PerWeek,
  type ProgramBlock,
  type ProgramChoice,
  type ProgramGoal,
} from '@/lib/program/program';
import { haptic } from '@/lib/haptics';
import { Button } from '@/components/ui';

/**
 * 근력 · 파워 프로그램 입구 한 줄 + 고르기 · 시작 시트(설계 §13-12 · 18).
 *
 * 소개에서 장비를 안내하고, 필요한 경우 생년월일만 받아 고정 일정으로 시작한다.
 */

const GOALS: { value: ProgramGoal; label: string }[] = (
  ['base', 'strength', 'power'] as const
).map((g) => ({ value: g, label: GOAL_LABELS[g] }));

export type ProgramStartProps = {
  /** 고를 수 있는 프로그램(lib/program/program.ts 의 programChoiceList) — 성인 다섯 + 기본기 */
  programs: ProgramChoice[];
  /** 생년월일이 없는가(가입 때 받지만 옛 계정에는 없을 수 있다) */
  needBirth: boolean;
  /** 기본기 카드 노출에 쓰는 경력 */
  level: string | null;
  levels: { name: string; desc: string }[];
  /** 예전 화면과 공유하는 장비 정보. 등록할 때 변경하지 않는다 */
  owned: string[];
  equipment: string[];
  /** 프로필로 확인한 시작 제한 */
  blocked: ProgramBlock | null;
  /** 프로필로 이미 아는 기본기의 막힘(만 12세 이하) */
  basicsBlocked: ProgramBlock | null;
  /** 기본기 4주를 마친 적이 있는가 — 성인 입문이면 성인 프로그램이 열린다 */
  basicsDone: boolean;
};

/** 'YYYY-MM-DD' → 오늘 만 나이. 모양이 아니면 null */
/**
 * 기본기 4주를 보이나 — 웨이트 경력 입문, 또는 나이로 성인 프로그램이 막힌 사람(그때는 기본기가 고를 수 있는 유일한 프로그램이다 —
 * 막힘 글도 '기본기 4주로 자세부터 익혀요'라 가리면 갈 곳이 없다).
 */
function offersBasics(props: ProgramStartProps) {
  return props.level === '입문' || props.blocked != null;
}

/** '4주 · 주 2~3번' — 목록 · 소개가 같이 쓴다 */
function perWeekText(p: ProgramChoice) {
  const n =
    p.perWeek.length > 1 ? `${Math.min(...p.perWeek)}~${Math.max(...p.perWeek)}` : p.perWeek[0];
  return `${p.weeks.length}주 · 주 ${n}번`;
}

/**
 * 고르기 목록의 두 줄 — 무엇을(summary) · 이런 분께(fit). 2026-10-16 김민: "고를 때 이게 뭔지 알기 쉽지 않다 — 길게 말고
 * 핵심만, 뭘 왜 하는 건지". 처음엔 하루 짜임(how) · 왜(why)까지 네 줄이었는데 프로그램마다 200자 남짓이라 목록 한 장이 글 덩어리였다
 * (같은 날 UI 검토). 하루 짜임 · 왜는 줄을 누르면 나오는 소개(step 'intro')에 그대로 있다 — 지우지 않고 한 번 누른 뒤로 옮겼다.
 */
function ProgramGist({ p }: { p: ProgramChoice }) {
  return (
    <span className="mt-0.5 block space-y-0.5 text-xs break-keep">
      <span className="block text-ink/80">{p.summary}</span>
      {p.fit && <span className="block text-muted">이런 분께 · {p.fit}</span>}
    </span>
  );
}

function ageOf(birth: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const [by, bm, bd] = birth.split('-').map(Number);
  const now = new Date();
  const [ty, tm, td] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function ProgramStart({ props }: { props: ProgramStartProps }) {
  const [open, setOpen] = useState(false);
  /* 시트를 열 때마다 새로 — 카드로 열면 그 프로그램 소개부터, 입구 줄로 열면 목록부터 */
  const [opening, setOpening] = useState<{ n: number; with: ProgramChoice | null }>({
    n: 0,
    with: null,
  });
  const openWith = (c: ProgramChoice | null) => {
    setOpening((o) => ({ n: o.n + 1, with: c }));
    setOpen(true);
  };
  const basicsChoice = props.programs.find((p) => p.audience === 'basics') ?? null;
  /*
   * 만 12세 이하는 기본기도 못 한다 — 카드를 안 그린다(시트 목록에는 남아 누르면 까닭을 본다).
   * 기본기는 웨이트 경력이 입문인 사람에게만 권한다(2026-10-16 김민 — 10-12 의 '입문 · 초급'에서 줄임). 카드 · 시트 목록 둘 다.
   */
  const showBasics =
    basicsChoice != null && props.basicsBlocked == null && offersBasics(props);
  /* 성인 프로그램이 막힌 사람에게는 기본기가 먼저다 */
  const recommend = showBasics && props.blocked != null;

  const basicsCard = showBasics && (
    <button
      type="button"
      onClick={() => openWith(basicsChoice)}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-sky/40 bg-sky/8 px-(--block-pad) py-3 text-left motion-safe:animate-fade-in"
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-subhead font-semibold text-ink">{basicsChoice.name}</span>
          {recommend && (
            <span className="rounded-lg bg-sky px-1.5 py-0.5 text-caption font-semibold text-white">
              추천
            </span>
          )}
        </span>
        <span className="block text-xs text-muted break-keep">
          웨이트가 처음이면 · 주{' '}
          {basicsChoice.perWeek[basicsChoice.perWeek.length - 1]}번 약 35분
        </span>
      </span>
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
    </button>
  );

  return (
    <>
      {recommend && basicsCard}
      <button
        type="button"
        onClick={() => openWith(null)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface px-(--block-pad) text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-subhead font-semibold text-ink">
            근력 · 파워 프로그램
          </span>
          {props.blocked && (
            <span className="block text-xs text-muted break-keep">{props.blocked.reason}</span>
          )}
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
      </button>
      {!recommend && basicsCard}
      <StartSheet
        key={opening.n}
        open={open}
        onClose={() => setOpen(false)}
        props={props}
        startWith={opening.with}
      />
    </>
  );
}

type Step = 'list' | 'intro' | 'birth' | 'summary';


function StartSheet({
  open,
  onClose,
  props,
  startWith,
}: {
  open: boolean;
  onClose: () => void;
  props: ProgramStartProps;
  /** 이 프로그램 소개부터 연다(트레이닝 화면의 기본기 카드). 없으면 목록부터 */
  startWith: ProgramChoice | null;
}) {
  const steps: Step[] = [
    ...(props.needBirth ? (['birth'] as const) : []),
    'summary',
  ];
  const [step, setStep] = useState<Step>(startWith ? 'intro' : 'list');
  const [goal, setGoal] = useState<ProgramGoal>('strength');
  const [choice, setChoice] = useState<ProgramChoice | null>(startWith);
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [perWeekPick, setPerWeekPick] = useState<PerWeek | null>(null);
  const [birth, setBirth] = useState('');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const basics = choice?.audience === 'basics';
  const audience = choice?.audience ?? 'adult';

  const at = steps.indexOf(step);
  const go = (s: Step) => {
    setError(undefined);
    setStep(s);
  };
  const next = () => {
    const s = steps[at + 1];
    if (s) go(s);
  };
  const back = () => (at <= 0 ? go('intro') : go(steps[at - 1]));

  /* 주 3번이 기본(되는 프로그램만) — 고르면 그대로 */
  const perWeek: PerWeek = choice
    ? (perWeekPick ?? (choice.perWeek.includes(3) ? 3 : 2))
    : 3;

  const pick = (c: ProgramChoice) => {
    setChoice(c);
    setPerWeekPick(null);
    setWeeksOpen(false);
    go('intro');
  };

  const submit = () =>
    start(async () => {
      if (!choice) return;
      setError(undefined);
      const r = await orOffline(
        startProgram({
          programId: choice.id,
          perWeek,
          birthDate: props.needBirth ? birth : null,
        }),
        { error: OFFLINE_MESSAGE }
      );
      if ('error' in r) setError(r.error);
      else {
        haptic('success');
        onClose();
      }
    });

  /* 막힘 — 서버(checkEligibility)와 같은 함수로. */
  const choiceBlocked = choice
    ? ((basics ? props.basicsBlocked : props.blocked) ?? null)
    : null;
  const birthAge = ageOf(birth);
  const birthBlocked =
    birthAge == null ? null : profileBlock({ audience, age: birthAge, trainingLevel: null });
  const required = choice?.required ?? [];
  const canNext = step !== 'birth' || (birthAge != null && !birthBlocked);

  const basicsChoices = offersBasics(props)
    ? props.programs.filter((p) => p.audience === 'basics')
    : [];
  const shown = props.programs.filter((p) => p.audience === 'adult' && p.goal === goal);

  return (
    <Modal
      open={open}
      onClose={() => {
        setStep('list');
        onClose();
      }}
      title={
        step === 'list' || !choice
          ? '프로그램 고르기'
          : choice.name
      }
    >
      <div className="space-y-4">
        {step !== 'list' && step !== 'intro' && (
          <div className="flex gap-1" aria-label={`${at + 1} / ${steps.length}`}>
            {steps.map((s, i) => (
              <span
                key={s}
                className={`h-1 flex-1 rounded-full ${i <= at ? 'bg-sky' : 'bg-ink/10'}`}
              />
            ))}
          </div>
        )}

        {step === 'list' && (
          <div className="space-y-3">
            {/* 기본기 — 목표 칸과 상관없이 맨 위. 성인 프로그램이 막힌 사람에게는 '추천' */}
            {basicsChoices.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pick(p)}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-sky/40 bg-sky/8 px-3.5 py-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-subhead font-semibold text-ink">{p.name}</span>
                    {props.blocked && !props.basicsBlocked && (
                      <span className="rounded-lg bg-sky px-1.5 py-0.5 text-caption font-semibold text-white">
                        추천
                      </span>
                    )}
                  </span>
                  <ProgramGist p={p} />
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
              </button>
            ))}
            <Segmented
              label="목표"
              role="tablist"
              value={goal}
              onChange={setGoal}
              options={GOALS}
            />
            {props.blocked && (
              <p className="text-xs text-muted break-keep">
                {props.blocked.reason} {props.blocked.action}
              </p>
            )}
            <ul className="divide-y divide-line">
              {shown.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => pick(p)}
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-subhead font-semibold text-ink">{p.name}</span>
                        <span className="shrink-0 text-caption text-muted">{perWeekText(p)}</span>
                      </span>
                      <ProgramGist p={p} />
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 'intro' && choice && (
          <div className="space-y-3">
            <div className="space-y-1">
              {/* 겉은 무엇 · 이런 분께만, 하루 짜임(how) · 왜(why)는 '자세히 보기' 안으로(2026-10-16 — 설명이 4줄이었다) */}
              <p className="text-sm text-ink break-keep">{choice.summary}</p>
              {choice.fit && (
                <p className="text-sm text-muted break-keep">이런 분께 · {choice.fit}</p>
              )}
              <p className="text-xs text-muted">
                {perWeekText(choice)} · {choice.origin}
              </p>
            </div>
            <div className="-mx-1 rounded-xl bg-ink/4">
              <DisclosureButton
                open={weeksOpen}
                onClick={() => setWeeksOpen((v) => !v)}
                label="자세히 보기"
              />
              {weeksOpen && (
                <div className="space-y-2 px-3 pb-3 text-xs leading-relaxed break-keep">
                  {(choice.how || choice.why) && (
                    <div className="space-y-1 text-ink/85">
                      {choice.how && <p>{choice.how}</p>}
                      {choice.why && <p>{choice.why}</p>}
                    </div>
                  )}
                  <ul className="space-y-1 text-muted">
                    {choice.detail.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <ul className="space-y-1 text-ink">
                    {choice.weeks.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {required.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {required.map((e) => (
                  <span
                    key={e}
                    className="inline-flex min-h-10 items-center rounded-full border border-line-strong px-3 text-xs font-semibold text-ink"
                  >
                    {equipmentName(e)}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted break-keep">
                맨몸으로 할 수 있어요.
              </p>
            )}
            {choiceBlocked ? (
              <Blocked {...choiceBlocked} />
            ) : (
              <Button
                type="button"
                onClick={next}
                size="lg"
                className="w-full"
              >
                이걸로 할래요
              </Button>
            )}
            <button
              type="button"
              onClick={() => go('list')}
              className="min-h-11 w-full text-sm font-semibold text-sky-strong"
            >
              다른 프로그램 보기
            </button>
          </div>
        )}

        {step === 'birth' && (
          <div className="space-y-3">
            <p className="text-base font-semibold text-ink">생년월일을 알려 주세요</p>
            <input
              type="date"
              value={birth}
              onChange={(e) => setBirth(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 text-ink"
            />
            {birthBlocked ? (
              <Blocked {...birthBlocked} />
            ) : (
              <p className="text-xs text-muted">
                만 {basics ? BASICS_MIN_AGE : PROGRAM_MIN_AGE}세부터 할 수 있어요.
              </p>
            )}
          </div>
        )}

        {step === 'summary' && choice && (
          <div className="space-y-3 text-sm text-ink">
            <p className="text-base font-semibold">준비됐어요</p>
            {choice.perWeek.length > 1 && (
              <Segmented
                label="주당 횟수"
                value={String(perWeek)}
                onChange={(v) => setPerWeekPick(v === '2' ? 2 : 3)}
                options={choice.perWeek.map((n) => ({
                  value: String(n),
                  label: `주 ${n}번`,
                }))}
              />
            )}
            <p>
              {perWeek * choice.weeks.length}회 · {choice.weeks.length}주. 오늘부터 할 수 있어요.
            </p>
            <p className="text-muted break-keep">
              {basics
                ? '첫 주에는 가벼운 무게로 자세를 익혀요.'
                : choice.usesPct
                  ? `기준 무게는 시작 전 ${TM_LOOKBACK_DAYS / 7}주 기록으로 정해요. 기록이 없으면 첫날 ${PLUS_RESERVE}개 남는 무게로 정해요.`
                  : '기록이 없으면 처음엔 몇 개 남는 무게로 맞추고, 그 뒤부터 추천해요.'}
            </p>
            <p className="text-muted break-keep">사용하는 장비 · {required.map((e) => equipmentName(e)).join(' · ')}</p>
            {choice.goal === 'power' && <p className="text-muted">{PROGRAM_EQUIPMENT_NOTE}</p>}
            <p className="text-muted break-keep">{PROGRAM_ADVANCE_NOTE}</p>
          </div>
        )}

        {error && <ErrorLine>{error}</ErrorLine>}

        {step !== 'list' && step !== 'intro' && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={back}
              className="flex-1"
            >
              뒤로
            </Button>
            <Button
              type="button"
              disabled={!canNext || pending}
              onClick={step === 'summary' ? submit : next}
              size="lg"
              className="flex-[2]"
            >
              {step === 'summary' ? (pending ? '시작하는 중…' : '시작') : '다음'}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Blocked({ reason, action }: { reason: string; action: string }) {
  return (
    <div className="space-y-1 rounded-xl bg-ink/5 p-3 text-sm">
      <p className="text-ink">{reason}</p>
      <p className="text-muted">{action}</p>
    </div>
  );
}
