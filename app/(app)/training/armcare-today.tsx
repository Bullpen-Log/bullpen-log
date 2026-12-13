'use client';

import { useState, useTransition } from 'react';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { Check, ChevronRight, Play, RefreshCw } from '@/components/icon';
import { setExerciseDone } from '@/app/actions/exercise-log';
import { cancelArmcareRoutine, makeArmcareRoutine } from '@/app/actions/armcare';
import { ConfirmDialog } from '@/components/confirm-delete';
import { CHECK_CONNECTION } from '@/lib/offline';
import { ExerciseBadges } from '@/components/meta-badges';
import { findArmcareArea, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import {
  AFTER_THROWING_TEXT,
  ARMCARE_KIND_TEXT,
  ARMCARE_OFF_TEXT,
  routineFits,
  type ArmcareChoice,
  type ArmcareKind,
} from '@/lib/armcare/routine';
import { MuscleChips } from '@/components/muscle-chips';
import { ExerciseMedia, type ArmcareExerciseView } from './armcare-media';
import { ArmPainGuideButton, type ArmPainView } from './arm-pain-guide';
import { CheckRow } from './check-row';
import { buzz } from '@/lib/haptics';
import { ARMCARE_GEAR, gearHint, selectable, toggleGear } from '@/lib/armcare/gear';
import { Button, ButtonLink } from '@/components/ui';

export type ArmcareTodayItem = {
  area: ArmcareAreaKey;
  exercise: ArmcareExerciseView;
  done: boolean;
  /** 만든 뒤 몸 상태가 바뀌어 지금은 권하지 않는 운동인가 (아직 안 한 것만) */
  unsafe: boolean;
  /** 이름 옆 한마디 — 재활 운동의 '가볍게' · '아프지 않은 높이까지'(재활 2편). 없으면 안 그린다 */
  note?: string | null;
};

/**
 * 맞춤 루틴 — 오늘 몸 상태로 권하는 루틴, 만들기, 체크.
 *
 * 2026-09-26 이름을 '오늘의 암케어'에서 '맞춤 루틴'으로 바꿨다. 사용자가 직접 골라
 * 만드는 '내 루틴'(my-routines.tsx)이 같은 칸에 함께 서면서, 앱이 짜 준 것과 내가
 * 짠 것을 이름으로 가르기 위해서다.
 *
 * 체크만 한다. 세트·횟수를 적는 실시간 기록은 없다(사용자분과 정함). 체크는
 * 트레이닝 목록과 같은 운동 기록에 남아 달력과 운동별 기록에 보인다
 * (app/actions/exercise-log.ts 의 setExerciseDone).
 */
export function ArmcareToday({
  dateKey,
  decision,
  creation,
  revision,
  equipment,
  routine,
  painGuide = null,
}: {
  /** 이 화면이 보여 주는 날(YYYY-MM-DD) — 체크와 따라하기가 이 날에 남긴다 */
  dateKey: string;
  revision: string | null;
  creation: { kind: ArmcareKind | 'rest'; reason: string };
  equipment: string[];
  /** 지금 몸 상태로 권하는 루틴과 그 까닭 */
  decision: { kind: ArmcareKind; reason: string; afterThrowing?: true };
  /** 오늘 만들어 둔 루틴. 없으면 아직 안 만든 날 */
  routine: {
    kind: ArmcareKind;
    notes: string[];
    items: ArmcareTodayItem[];
    /** 직접 골라 만들었으면 그때 권한 종류(lib/armcare/routine.ts ArmcareRoutine.recommended) */
    recommended?: ArmcareKind;
    /** 쉬는 날로 고른 날 */
    off?: true;
  } | null;
  /**
   * 오늘 팔 통증(어깨 · 팔꿈치가 '통증'인 날) — 통증 루틴 카드에 [통증 안내 보기]를 붙인다. 없으면 null.
   * 쉬는 날의 카드는 이 화면이 아니라 armcare-section.tsx 가 그린다(거기에도 같은 단추).
   */
  painGuide?: ArmPainView | null;
}) {
  const router = useRouter();
  const [making, startMaking] = useTransition();
  const [error, setError] = useState<string>();
  /*
   * 통증 루틴 날 — 팔 통증 안내를 연다(참고 부상 · 위험 신호 · 오늘 할 일). [통증 루틴 하기]는
   * 내지 않는다 — 루틴이 바로 이 카드에 있다.
   */
  const guide =
    painGuide ? (
      <div>
        <ArmPainGuideButton pain={painGuide} className={PAIN_GUIDE_PILL}>
          통증 안내 보기
          <ChevronRight aria-hidden className="h-4 w-4" />
        </ArmPainGuideButton>
      </div>
    ) : null;

  /* 등판 날(아직 안 던짐) — 루틴은 그대로, 던진 뒤에 하라고 한 줄 */
  const afterThrowing = decision.afterThrowing ? (
    <p className="text-sm font-semibold break-keep text-ink">{AFTER_THROWING_TEXT}</p>
  ) : null;

  const fits = routine != null && routineFits(routine, decision.kind);
  const [picked, setPicked] = useState<ArmcareKind | null>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  const gear = draft ?? equipment;
  const can = (kind: ArmcareKind) => selectable(kind, creation.kind, gear);
  const pick = picked && can(picked) ? picked : null;
  const hint = gearHint(gear, creation.kind === 'strength');
  const reset = () => {
    setPicked(null);
    setEditing(false);
    setDraft(null);
    setError(undefined);
  };
  /* 루틴 취소(2026-12-01) — 만들기 전으로. 하나라도 체크했으면 서버가 막는다(그때는 다시 만들기) */
  const [asking, setAsking] = useState(false);
  const cancel = () => {
    setError(undefined);
    startMaking(async () => {
      try {
        const res = await cancelArmcareRoutine({ dateKey, revision });
        if ('error' in res) {
          if (res.stale) {
            reset();
            router.refresh();
          }
          setError(res.error);
        }
        setAsking(false);
      } catch (err) {
        unstable_rethrow(err);
        setAsking(false);
        setError(`루틴을 취소하지 못했어요. ${CHECK_CONNECTION}`);
      }
    });
  };

  const make = (choice: ArmcareChoice) => {
    setError(undefined);
    startMaking(async () => {
      /* 신호가 끊겨 못 보냈으면 알리기만 한다 — 오류가 화면 전체로 번지지 않게(2026-09-27 검토) */
      try {
        const res = await makeArmcareRoutine({ choice, equipment: gear, dateKey, revision });
        if ('error' in res) {
          if (res.stale) {
            reset();
            router.refresh();
          }
          setError(res.error);
        } else reset();
      } catch (err) {
        unstable_rethrow(err);
        setError(`루틴을 만들지 못했어요. ${CHECK_CONNECTION}`);
      }
    });
  };

  const gearRow = (
    <fieldset className="space-y-2" disabled={making}>
      <legend className="text-sm font-semibold text-ink">오늘 사용 가능한 장비</legend>
      <p className="text-xs text-muted">기본은 밴드와 덤벨, 강화는 케이블과 벤치도 필요해요.</p>
      <div className="flex flex-wrap gap-2">
        {ARMCARE_GEAR.map((g) => (
          <button type="button" key={g} aria-pressed={gear.includes(g)}
            className="min-h-10 rounded-full border border-line-strong px-3 text-sm text-ink aria-pressed:border-sky aria-pressed:bg-sky/10 aria-pressed:text-sky"
            onClick={() => {
              const next = toggleGear(gear, g);
              if (picked && !selectable(picked, creation.kind, next)) setPicked(null);
              setDraft(next);
              setError(undefined);
            }}>
            {gear.includes(g) && '✓ '}{g}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </fieldset>
  );
  const tierRow = (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="단계">
      <span className="text-xs font-semibold text-muted">단계</span>
      {(
        [
          ['strength', '강화'],
          ['light', '보통'],
          ['recovery', '회복'],
        ] as const
      ).map(([kind, name]) => (
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={pick === kind}
          disabled={making || !can(kind)}
          onClick={() => {
            if (pick === kind) return;
            setError(undefined);
            setPicked(kind);
          }}
          className={`inline-flex min-h-10 items-center rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-40 ${
            pick === kind ? 'border-sky bg-sky text-white' : 'border-line-strong text-ink hover:border-sky hover:text-sky'
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );

  if (!routine || routine.off || editing) {
    return (
      <div className="space-y-3">
        <section className="space-y-3 rounded-2xl border border-sky-soft/40 bg-gradient-to-br from-sky/[0.07] via-surface to-surface p-(--block-pad)">
          <p className="text-heading text-xl text-ink">
            {routine?.off ? ARMCARE_OFF_TEXT.label : '오늘 암케어 단계를 선택해 주세요'}
          </p>
          {afterThrowing}
          {guide}
          {creation.kind !== 'strength' && <p className="text-sm text-muted">{creation.reason}</p>}
          {tierRow}
          {gearRow}
          <Button
            type="button"
            onClick={() => { if (pick) make(pick); }}
            disabled={making || !pick}
          >
            {making ? '만드는 중…' : '선택한 단계로 만들기'}
          </Button>
          {editing ? (
            <button type="button" onClick={reset} disabled={making} className="p-2 text-sm text-muted">변경 취소</button>
          ) : !routine?.off && (
            <button type="button" onClick={() => make('off')} disabled={making} className="p-2 text-sm text-muted">오늘은 쉬기</button>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
        </section>
      </div>
    );
  }

  const label = ARMCARE_KIND_TEXT[routine.kind].label;
  /*
   * 만든 뒤에 몸 상태가 바뀌었는가 — 아침에 강화로 만들고 오후에 던졌다면 지금은
   * 회복이 맞다. 루틴 종류는 그대로여도 오후에 어깨가 뻐근해졌다면 몇 개는 이제
   * 권하지 않는다(unsafe). 말없이 바꾸지 않는다(한 것을 지우지 않으려고). 알리고,
   * 다시 만들지는 본인이 정한다.
   */
  const kindChanged = !fits;
  const unsafeCount = routine.items.filter((it) => it.unsafe).length;

  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-2xl border border-sky-soft/40 bg-gradient-to-br from-sky/[0.07] via-surface to-surface p-(--block-pad)">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-heading text-xl text-ink">오늘의 {label}</p>
          <p className="text-sm text-muted">
            <span className="text-numeric text-base text-ink">
              {routine.items.length}
            </span>
            개
          </p>
        </div>
        {afterThrowing}
        {guide}
        {/* 빠진 부위 같은 안내는 접어 둔다 — 늘 보일 만큼 급하지 않다 */}
        {routine.notes.length > 0 && (
          <details className="group text-xs text-muted">
            <summary className="cursor-pointer list-none font-semibold">
              안내 {routine.notes.length}개 <span className="group-open:hidden">▾</span>
            </summary>
            <ul className="mt-1.5 space-y-1">
              {routine.notes.map((note) => (
                <li key={note} className="leading-relaxed break-keep">
                  {note}
                </li>
              ))}
            </ul>
          </details>
        )}
        {/*
          종류가 바뀌었으면 지금의 까닭을 알려 다시 만들지 판단할 수 있게 한다.
        */}
        {(kindChanged || unsafeCount > 0) && (
          <p className="rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-xs leading-relaxed break-keep text-warn">
            {kindChanged
              ? `몸 상태가 바뀌었어요. ${decision.reason}.`
              : `몸 상태가 바뀌어 무리인 운동이 ${unsafeCount}개 있어요.`}{' '}
            {kindChanged ? '지금 가능한 단계로 다시 만들어 주세요. ' : ''}완료한 운동은 남아요.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-sky-soft/30 pt-3">
          {/* 한 운동씩 크게 따라 하기 — 목록을 읽지 않아도 된다 (armcare/play) */}
          {!kindChanged && (
            <ButtonLink href={`/armcare/play/today?d=${dateKey}`} size="sm">
              <Play aria-hidden className="h-4 w-4" />
              따라하기
            </ButtonLink>
          )}
          <button
            type="button"
            onClick={() => make(routine.kind)}
            disabled={making || !can(routine.kind) || routine.items.every((it) => it.done)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink transition-colors hover:border-sky hover:text-sky disabled:opacity-60"
          >
            <RefreshCw aria-hidden className="h-3.5 w-3.5" />
            {making ? '만드는 중…' : '다시 만들기'}
          </button>
          {!routine.items.some((it) => it.done) && (
            <button
              type="button"
              onClick={() => setAsking(true)}
              disabled={making}
              className="inline-flex min-h-10 items-center rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink transition-colors hover:border-sky hover:text-sky disabled:opacity-60"
            >
              루틴 취소
            </button>
          )}
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
        {!routine.items.every((it) => it.done) && (
          <button type="button" disabled={making} className="min-h-10 text-sm text-sky" onClick={() => setEditing(true)}>
            {equipment.join(' · ')}　단계 · 장비 변경 ›
          </button>
        )}
      </section>

      {kindChanged ? (
        routine.items.some((it) => it.done) && (
          <Checklist items={routine.items.filter((it) => it.done)} dateKey={dateKey} doneLabel="이미 완료한 운동" />
        )
      ) : (
        <Checklist items={routine.items} dateKey={dateKey} />
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={cancel}
        title="오늘 루틴을 취소할까요?"
        detail="만들기 전으로 돌아가요."
        confirmLabel="루틴 취소"
        pending={making}
        pendingLabel="취소하는 중…"
      />
    </div>
  );
}

/** [통증 안내 보기] — 휴대폰에서 누르는 자리 44px. 색은 이 카드의 강조색(sky) 하나 */
const PAIN_GUIDE_PILL =
  'inline-flex min-h-11 items-center gap-0.5 rounded-full border border-sky-soft bg-sky-tint px-4 text-sm font-semibold text-sky-strong transition-colors hover:bg-sky hover:text-white';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD' → '9월 26일' */
const monthDay = (key: string) => {
  const [, m, d] = key.split('-').map(Number);
  return `${m}월 ${d}일`;
};

/**
 * 이번 주 암케어 — 최근 7일(오늘 포함)을 점 7개로.
 *
 * 예전에는 '최근 7일 중 암케어를 한 날 N일'이라는 글 한 줄이었다. 매일 하는 것이
 * 목표라, 빈 날이 어디인지 눈으로 보이는 편이 낫다(2026-09-26, 글 대신 그림).
 * 맞춤 루틴이든 내 루틴이든 암케어 운동을 하나라도 체크한 날을 칠한다.
 */
export function WeekDots({ week }: { week: { key: string; done: boolean }[] }) {
  const days = week.filter((d) => d.done).length;
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3.5">
      <p className="flex items-baseline justify-between text-sm">
        <span className="font-semibold text-ink">이번 주 암케어</span>
        <span className="text-muted">
          <b className="text-numeric text-base text-ink tabular-nums">{days}</b>/7일
        </span>
      </p>
      <ol
        className="mt-3 grid grid-cols-7 gap-1 text-center"
        aria-label={`최근 7일 중 ${days}일`}
      >
        {week.map((d, i) => {
          const [y, m, dd] = d.key.split('-').map(Number);
          const isToday = i === week.length - 1;
          return (
            <li key={d.key} className="space-y-1">
              <span
                className={`mx-auto grid h-7 w-7 place-items-center rounded-full text-caption font-bold ${
                  d.done
                    ? 'bg-sky text-white'
                    : isToday
                      ? 'border-2 border-dashed border-sky-soft text-muted'
                      : 'bg-surface-2 text-muted'
                }`}
              >
                {d.done ? '✓' : ''}
              </span>
              <span
                className={`block text-caption ${isToday ? 'font-bold text-ink' : 'text-muted'}`}
              >
                {isToday ? '오늘' : WEEKDAYS[new Date(y, m - 1, dd).getDay()]}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * 체크 목록 — 맞춤 루틴과 내 루틴이 함께 쓴다.
 *
 * 맞춤 루틴은 부위 차례로 담겨 와서 부위별로 묶어 보여 준다. 내 루틴은 사람이 정한
 * 차례가 곧 하는 차례라 묶지 않는다(grouped={false}).
 */
export function Checklist({
  items: initial,
  dateKey,
  grouped = true,
  doneLabel = '오늘 암케어 끝',
}: {
  items: ArmcareTodayItem[];
  /**
   * 이 목록의 날(YYYY-MM-DD). 체크를 이 날에 남긴다 — 밤 11시 59분에 연 목록을 자정
   * 넘어 체크해도 목록이 보여 주던 날에 들어가게.
   */
  dateKey: string;
  grouped?: boolean;
  /** 다 체크했을 때 붙는 말 */
  doneLabel?: string;
}) {
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();

  /*
   * 부모가 새 목록을 주면(다시 만들기) 그것을 따른다.
   *
   * 단 날이 바뀐 목록이고 이 목록에서 체크를 했었으면 바로 바꾸지 않는다. 자정을 넘겨
   * 체크하면 체크는 목록의 날(어제)에 남는데, 체크 뒤 서버가 새날 목록으로 다시 그려서
   * 방금 누른 체크가 풀린 것처럼 보였고, 다시 누르면 같은 운동이 이틀에 남았다
   * (2026-09-27 검토). 날이 바뀌었다고 알리고, 오늘 목록으로 바꾸는 것은 본인이 누른다.
   */
  const [shownDate, setShownDate] = useState(dateKey);
  const [touched, setTouched] = useState(false);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    if (dateKey === shownDate || !touched) {
      setShownDate(dateKey);
      setItems(initial);
    }
  }
  const dayChanged = dateKey !== shownDate;
  const showToday = () => {
    setShownDate(dateKey);
    setItems(initial);
    setTouched(false);
    setError(undefined);
  };

  const toggle = (id: string) => {
    const target = items.find((it) => it.exercise.id === id);
    if (!target) return;
    const next = !target.done;
    /* 체크할 때 짧게 떨려 손에 '됐다'가 느껴지게 — 풀 때는 조용히(아이폰 앱은 가벼운 톡, lib/haptics.ts) */
    if (next) buzz(12);
    setItems((prev) =>
      prev.map((it) => (it.exercise.id === id ? { ...it, done: next } : it))
    );
    setTouched(true);
    setError(undefined);
    const undo = (message: string) => {
      setItems((prev) =>
        prev.map((it) => (it.exercise.id === id ? { ...it, done: !next } : it))
      );
      setError(message);
    };
    startTransition(async () => {
      /* 신호가 끊겨 못 보냈으면 되돌리고 알린다 — 오류가 화면 전체로 번지지 않게 */
      try {
        const res = await setExerciseDone(id, next, shownDate);
        if ('error' in res) undo(res.error);
      } catch (err) {
        unstable_rethrow(err);
        undo(`저장하지 못했어요. ${CHECK_CONNECTION}`);
      }
    });
  };

  const doneCount = items.filter((it) => it.done).length;
  const allDone = items.length > 0 && doneCount === items.length;

  /* 부위별로 묶는다 — 맞춤 루틴은 이미 부위 차례로 담겨 온다. 안 묶으면 한 덩이 */
  const groups: { area: ArmcareAreaKey | null; items: ArmcareTodayItem[] }[] = [];
  for (const it of items) {
    const last = groups.at(-1);
    if (!grouped) {
      if (last) last.items.push(it);
      else groups.push({ area: null, items: [it] });
    } else if (last && last.area === it.area) last.items.push(it);
    else groups.push({ area: it.area, items: [it] });
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface p-(--block-pad)">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-bold text-ink">
            <span className="text-numeric text-lg">{doneCount}</span>
            <span className="text-muted">/{items.length}</span> 완료
          </p>
          {allDone && (
            <span className="finish-pop inline-flex items-center gap-1 rounded-full bg-sky px-2.5 py-1 text-xs font-bold text-white">
              <Check aria-hidden className="h-3.5 w-3.5" />
              {doneLabel}
            </span>
          )}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-sky motion-safe:transition-[width] duration-300"
            style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%` }}
          />
        </div>
      </div>

      {dayChanged && (
        <p className="rounded-lg border border-warn-line bg-warn-bg px-4 py-3 text-sm leading-relaxed break-keep text-warn">
          날짜가 바뀌었어요. 이 목록의 체크는 {monthDay(shownDate)} 기록으로 남아요.{' '}
          <button type="button" onClick={showToday} className="-my-2 inline-flex min-h-10 items-center font-semibold text-sky-strong">
            오늘 목록 보기
          </button>
        </p>
      )}

      {error && (
        <p className="rounded-lg border border-danger-line bg-danger-bg px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {groups.map((group) => {
        const area = findArmcareArea(group.area);
        return (
          <section
            key={`${group.area ?? 'all'}-${group.items[0].exercise.id}`}
            className="space-y-2.5"
          >
            {area && (
              <div className="flex flex-wrap items-baseline gap-x-2 px-1">
                <h2 className="flex items-center gap-2 text-heading text-subhead text-ink">
                  {area.label}
                </h2>
              </div>
            )}
            <ul className="space-y-2.5">
              {group.items.map(({ exercise: ex, done, unsafe, note }) => (
                <li
                  key={ex.id}
                  className={`overflow-hidden rounded-2xl border transition-colors ${
                    done ? 'border-sky bg-sky-tint' : 'border-line bg-surface'
                  }`}
                >
                  {/* 근육 칩만 따로 눌려 그 근육의 3D 그림을 띄운다(2026-09-26 사용자분) */}
                  <CheckRow
                    done={done}
                    onToggle={() => toggle(ex.id)}
                    title={ex.title}
                    badges={
                      note && (
                        <span className="text-xs font-semibold text-sky-strong">{note}</span>
                      )
                    }
                    prescription={ex.prescription}
                    warning={
                      unsafe && !done ? '지금 몸 상태에는 권하지 않는 운동이에요' : null
                    }
                    thumbUrl={ex.thumbUrl}
                    thumbClassName="h-14 w-20 sm:h-16 sm:w-24"
                  >
                    <MuscleChips muscles={ex.targetMuscles} max={2} />
                    <ExerciseBadges
                      bodyParts={[]}
                      intensity={ex.intensity}
                      difficulty={ex.difficulty}
                      equipment={ex.equipment}
                    />
                  </CheckRow>
                  <ExerciseMedia exercise={ex} showMuscleButton />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
