/**
 * 비시즌 구속 훈련 16주 일정의 진행 상태와 전이(VELO-16W-01, 2026-12-23) — progress.throwing.run.velo 한 칸(DB 구조 그대로).
 * 새 앱이 새 일정으로 시작한 run 만 이 칸을 가진다. 예전 run · 다른 프로그램 · 예전 앱은 lib/mechanics/throwing.ts 의 R6 그대로.
 *
 * 순수 파일이다 — prisma · 시계 없음. 오늘 · 지금 · 나이 관문 · 접기 판정은 부르는 쪽(app/actions/mechanics.ts)이 넘긴다.
 * 받은 상태를 바꾸지 않고 새 상태를 돌려준다. throwing.ts 와 타입만 주고받는다(값 import 없음 — 순환을 만들지 않는다).
 *
 * 규칙(승인된 설계 '사용 흐름' · '제한' · '저장')
 *   - 하루 단위: 오늘의 일차만 연다. 지난날 · 미래는 미리보기만, 순서를 건너뛰어 완료할 수 없다.
 *   - 동작은 순서대로, 세트도 순서대로(처음 적는 세트는 앞 세트를 다 적은 뒤에만 — 이미 적은 세트는 고칠 수 있다).
 *     다음 동작은 지금 동작의 세트를 모두 적어야 넘어간다. 다 못 했으면 까닭을 골라 건너뛴다(그날은 완료로 세지 않는다).
 *   - 같은 요청 id(rid)는 한 번만 — 다시 보내면 지금 상태 그대로. 화면이 본 판(rev)이 다르면 다시 읽게 한다(두 기기 동시 진행).
 *   - 매 쓰기마다 지금 자격을 다시 본다: 나이 관문 · 접기 · 연속 투구 보류 · 15주 역할 재확인 · 구속 단계 보류.
 *   - 제한(접기 — 통증 · 등판 · 많이 던진 날)이 생기면 던지는 동작을 막고 다음 동작으로 넘어가지 않는다. 이미 한 수행은 남기고 '멈춤'으로
 *     기록한다. 통증은 건너뛰기 까닭이 아니라 멈춤 까닭이다.
 *   - 연속 투구: 어제 팔을 쓴 기록이 있으면 기존 전날 제한을 우선해 던지는 동작을 막는다. 오늘 코치가 직접 확인한 경우에만 연다(날마다).
 *   - 적응 기간(1~4주)에 지나간 날을 다 마치지 못했으면 5주부터 고강도(A · W · P · M)를 보류 — 코치가 그 날들을 보고 남은 일정을
 *     다시 승인해야 연다(미래 일정만). 승인 뒤 적응 기간에 또 빠진 날이 생기면 승인은 다시 필요하다. 건너뛴 날은 마친 날이 아니다.
 *   - 15~16주 재확인: 역할 · 실제 경기일은 재확인한 날부터 바뀌고(연 날 · 지난날은 그대로), 옮긴 경기 다음 날은 코치가 회복 계획을
 *     정할 때까지 시작하지 않는다.
 *   - 자정이 지나도 안 마친 날은 부분 기록으로 닫는다(다음 쓰기 때). 지나간 고강도를 오늘에 합치지 않는다.
 *   - 투구 기록(PitchLog)은 하루에 한 줄(결정된 id) — 닫힌 날에 실제 투구 수로. 강도는 사람이 고른 값만 쓴다(멈출 때 묻고,
 *     자정에 닫힌 날에 강도가 없으면 다음에 묻는다). 강도를 남기지 않은 날이 있으면 프로그램을 바꾸거나 마치지 않는다.
 *     사용자가 고른 기존 기록은 같은 세션 종류 · 같거나 많은 투구 수일 때만 잇고, 다시 더하지 않는다.
 *   - 휴식 · 경기 없음 · 경기 다음 날 조정은 시작 버튼이 없고 완료율 분모에서 뺀다. 멈춤 · 미등판 · 건너뛴 날은 완료로 세지 않는다.
 *   - 지난 기록(history)에는 이 일정의 최근 날만 남긴다(다른 프로그램 기록을 밀어내지 않게) — 긴 기록은 run.velo.days 가 갖는다.
 */
import type { ThrowingEntry, ThrowingFold, ThrowingState } from '@/lib/mechanics/throwing';
import { addDays, isDayKey, isThrowingId } from '@/lib/mechanics/throwing-days';
import {
  GAME_CODES,
  HIGH_CODES,
  VELO_ADAPT_LAST_DAY,
  VELO_CODES,
  VELO_DAYS,
  VELO_PROGRAM_ID,
  VELO_ROLE_CHECK_DAY,
  VELO_ROLE_CHECK_OPEN,
  VELO_WEEKDAYS,
  VELO_WEEKS,
  isVeloRole,
  veloCodeOf,
  veloDayNumber,
  veloHighCount,
  veloRoleLabel,
  veloStartError,
  veloWeekPage,
  type VeloCode,
  type VeloLoad,
  type VeloRole,
} from '@/lib/mechanics/throwing-calendar';
import {
  VELO_DRILLS,
  isVeloDrill,
  setInputs,
  veloDayPlan,
  veloItemsOf,
  type VeloDayPlan,
  type VeloDrill,
  type VeloForm,
  type VeloHybridB,
  type VeloInput,
  type VeloItemPlan,
  type VeloRollIn,
} from '@/lib/mechanics/throwing-velo-plan';
import {
  coachValueOk,
  isVeloSeason,
  isWeekdays,
  lockedStrengthRows,
  strengthDates,
  type VeloStrengthPlan,
} from '@/lib/mechanics/velocity-strength';

/* ------------------------------- 상태 ------------------------------- */

/** 멈춤 까닭(통증 포함) — 건너뛰기 까닭은 VELO_SKIP_REASONS(통증 없음) */
export type VeloStopReason = 'pain' | 'restricted' | 'equipment' | 'coach' | 'time';
export type VeloSkipReason = Exclude<VeloStopReason, 'pain'>;
export const VELO_STOP_LABEL: Readonly<Record<VeloStopReason, string>> = {
  pain: '통증 · 피로',
  restricted: '훈련 제한',
  equipment: '장비 없음',
  coach: '코치 지시',
  time: '시간 부족',
};
export const VELO_SKIP_REASONS: readonly VeloSkipReason[] = ['equipment', 'coach', 'time', 'restricted'];
export const isStopReason = (x: unknown): x is VeloStopReason => typeof x === 'string' && Object.prototype.hasOwnProperty.call(VELO_STOP_LABEL, x);
export const isSkipReason = (x: unknown): x is VeloSkipReason => typeof x === 'string' && (VELO_SKIP_REASONS as readonly string[]).includes(x);

/** 한 세트에서 적는 칸 */
export type VeloSetField = 'reps' | 'feet' | 'yards' | 'seconds' | 'effort' | 'speed' | 'ball' | 'note';
/** 화면이 보내는 값(검사 전) */
export type VeloSetInput = Partial<Record<VeloSetField, unknown>>;
/** 실제 수행 한 세트 — 적지 않은 칸은 없다(미측정). 저장 크기를 줄이려고 빈 칸을 쓰지 않는다 */
export type VeloSet = {
  /** `${동작 id}#${세트 key}` */
  k: string;
  reps?: number;
  feet?: number;
  yards?: number;
  seconds?: number;
  /** 체감 강도 % */
  effort?: number;
  /** 측정 구속 km/h — 목표 강도와 따로 */
  speed?: number;
  /** 실제로 쓴 공(색 · 무게) */
  ball?: string;
  note?: string;
  at: string;
};
export type VeloSkip = { item: string; why: VeloSkipReason };
export type VeloStatus = 'open' | 'done' | 'stopped' | 'partial';
export const VELO_END = '__end';
export const WB_CONFIG = 'main.wb-config';
export const WB_MOUND = 'main.wb-mound';

/** 닫힌 날 요약 — full: 세트를 모두 적은 동작 수 */
export type VeloDaySummary = { done: number; full: number; skipped: number; total: number; strengthSets: number };
export type VeloLog = { id: string; kind: 'own' | 'linked'; pitches: number | null };
export type VeloDayRecord = {
  n: number;
  on: string;
  /** 연 때의 코드(나중에 역할 · 경기일이 바뀌어도 그날 기록은 그대로) */
  code: VeloCode;
  token: string;
  startedAt: string;
  status: VeloStatus;
  /** 지금 동작 id(이어 하기) · 다 끝났으면 VELO_END */
  pos: string;
  sets: VeloSet[];
  skips: VeloSkip[];
  /** 동작마다 코치가 정한 내용 */
  coach: Record<string, string>;
  /** 어제 팔을 쓴 날 연속 투구를 코치가 오늘 확인한 시각 */
  consecutiveOk: string | null;
  /** 가중구 마운드 구성 */
  form: VeloForm | null;
  /** 경기 · 등판 */
  game: { appeared: boolean; logId: string | null; pitches: number | null } | null;
  closedAt: string | null;
  stop: VeloStopReason | null;
  /** 그날 이 화면에서 적은 실제 투구 수(플라이오볼 · 야구공 · 가중구) */
  throws: number;
  /** 그날 전체 체감 강도(마칠 · 멈출 때 고른 값) */
  effort: number | null;
  log: VeloLog | null;
  /** 닫힌 날 요약(오래된 세트를 줄인 뒤에도 남는다) */
  summary: VeloDaySummary | null;
};

/** 역할 · 경기일 재확인 — from 일차부터 적용(그 앞의 날 · 연 날은 그대로) */
export type VeloRoleCheck = { at: string; from: number; role: VeloRole; same: boolean; games: string[]; coachAt: string | null };
/** 코치의 남은 일정 재승인 — 그때 본 빠진 날(missed)과 승인한 첫 일차(from) */
export type VeloFutureOk = { at: string; from: number; missed: number[] };

export type VeloRun = {
  v: 1;
  /** 쓸 때마다 1 씩 — 화면이 본 판과 다르면 다시 읽게 한다 */
  rev: number;
  role: VeloRole;
  /** 1일차(월요일) */
  startOn: string;
  drills: [VeloDrill, VeloDrill];
  rollIn: VeloRollIn | null;
  hybridB: VeloHybridB | null;
  /** 시작 전 확인(코치 · 장비 · 투구 가능 상태 · 복귀 계획 · 개인 드릴) 시각 */
  confirmedAt: string;
  strength: VeloStrengthPlan | null;
  roleChecks: VeloRoleCheck[];
  futureOk: VeloFutureOk | null;
  days: VeloDayRecord[];
  rids: string[];
};

export const VELO_RIDS_KEEP = 200;
/** 세트 내용을 남기는 기간(일) — 그 전 날은 요약만 남긴다(설계 '저장' — 장기 기록 보존은 따로 검토) */
export const VELO_DETAIL_DAYS = 21;
/** 지난 기록(history)에 남기는 이 일정의 날 수 — 다른 프로그램의 전날 제한에 필요한 만큼 */
export const VELO_HISTORY_KEEP = 14;
const HISTORY_KEEP = 120;
export const VELO_EFFORT_STEP = 5;

type Err = { error: string; code?: 'replace' | 'stale' | 'fold' | 'gate' | 'order' | 'hold' };
const fail = (error: string, code?: Err['code']): Err => ({ error, ...(code ? { code } : {}) });

const STALE = '진행 중인 프로그램이 변경되었습니다.\n화면을 다시 열어 주십시오.';
const REV_STALE = '다른 기기에서 기록이 바뀌었습니다.\n화면을 다시 열어 주십시오.';
const PLAN_CHANGED = '일정이 바뀌었습니다.\n화면을 다시 열어 주십시오.';
const CONSECUTIVE =
  '어제 팔을 쓰는 훈련을 기록했습니다.\n기존 연속 투구 제한을 우선해 오늘 던지는 동작은 보류합니다.\n코치가 오늘 진행을 직접 확인한 경우에만 이어 갑니다.';
const FOLD_STOP = '오늘은 던지는 동작을 진행하지 않습니다.\n지금까지 한 수행을 남기고 멈춤으로 기록합니다.';
const ASK_EFFORT = '오늘 던진 공의 전체 체감 강도를 고릅니다.';
const PAIN_STOP = '통증 · 피로가 있으면 건너뛰지 않고 오늘 훈련을 멈춤으로 기록합니다.';
const AFTER_GAME = '옮긴 경기 다음 날입니다.\n경기 기록을 확인한 뒤 코치가 회복 계획을 정합니다.';
/** 하이브리드 날(B · C) — 원문 13쪽(70~80%)과 15쪽(60~70%)이 달라, 코치가 정한 강도를 남기기 전에는 던지지 않는다 */
export const HYBRID_CODES: ReadonlySet<VeloCode> = new Set<VeloCode>(['B', 'C']);
const HYBRID_HOLD = '하이브리드 날 강도가 정해지지 않았습니다.\n원문 13쪽(70~80%)과 15쪽(60~70%) 중 코치가 정한 강도를 먼저 남깁니다.';

/* ------------------------------- 읽기 ------------------------------- */

const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown) => (typeof x === 'string' ? x : null);
const numOrNull = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const isCode = (x: unknown): x is VeloCode => typeof x === 'string' && Object.prototype.hasOwnProperty.call(VELO_CODES, x);
const STATUSES: readonly VeloStatus[] = ['open', 'done', 'stopped', 'partial'];
const intList = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is number => Number.isInteger(v)) : []);
const intOr = (x: unknown, d: number) => (Number.isInteger(x) ? (x as number) : d);

function readSet(raw: unknown): VeloSet | null {
  const s = obj(raw);
  if (!s || typeof s.k !== 'string' || typeof s.at !== 'string') return null;
  const out: VeloSet = { k: s.k, at: s.at };
  for (const f of ['reps', 'feet', 'yards', 'seconds', 'effort', 'speed'] as const) {
    const v = numOrNull(s[f]);
    if (v != null) out[f] = v;
  }
  for (const f of ['ball', 'note'] as const) if (typeof s[f] === 'string' && s[f]) out[f] = s[f] as string;
  return out;
}

function readDay(raw: unknown): VeloDayRecord | null {
  const d = obj(raw);
  if (!d || !Number.isInteger(d.n) || (d.n as number) < 1 || (d.n as number) > VELO_DAYS) return null;
  if (!isDayKey(d.on) || !isCode(d.code) || !isThrowingId(d.token) || typeof d.startedAt !== 'string') return null;
  const status = STATUSES.includes(d.status as VeloStatus) ? (d.status as VeloStatus) : null;
  if (!status || typeof d.pos !== 'string') return null;
  const coach = obj(d.coach) ?? {};
  const game = obj(d.game);
  const log = obj(d.log);
  const summary = obj(d.summary);
  return {
    n: d.n as number,
    on: d.on,
    code: d.code,
    token: d.token,
    startedAt: d.startedAt,
    status,
    pos: d.pos,
    sets: Array.isArray(d.sets) ? d.sets.map(readSet).filter((x): x is VeloSet => !!x) : [],
    skips: Array.isArray(d.skips)
      ? d.skips
          .map(obj)
          .filter((x): x is Record<string, unknown> => !!x && typeof x.item === 'string' && isSkipReason(x.why))
          .map((x) => ({ item: x.item as string, why: x.why as VeloSkipReason }))
      : [],
    coach: Object.fromEntries(Object.entries(coach).filter((e): e is [string, string] => typeof e[1] === 'string')),
    consecutiveOk: str(d.consecutiveOk),
    form: d.form === 'short' || d.form === 'long' ? d.form : null,
    game: game && typeof game.appeared === 'boolean' ? { appeared: game.appeared, logId: str(game.logId), pitches: numOrNull(game.pitches) } : null,
    closedAt: str(d.closedAt),
    stop: isStopReason(d.stop) ? d.stop : null,
    throws: Number.isInteger(d.throws) && (d.throws as number) >= 0 ? (d.throws as number) : 0,
    effort: numOrNull(d.effort),
    log:
      log && typeof log.id === 'string' && log.id && (log.kind === 'own' || log.kind === 'linked')
        ? { id: log.id, kind: log.kind, pitches: numOrNull(log.pitches) }
        : null,
    summary:
      summary && Number.isInteger(summary.done) && Number.isInteger(summary.skipped) && Number.isInteger(summary.total)
        ? {
            done: summary.done as number,
            full: intOr(summary.full, 0),
            skipped: summary.skipped as number,
            total: summary.total as number,
            strengthSets: intOr(summary.strengthSets, 0),
          }
        : null,
  };
}

function readStrength(raw: unknown): VeloStrengthPlan | null {
  const s = obj(raw);
  if (!s || !isVeloSeason(s.season) || !isDayKey(s.startOn) || !isWeekdays(s.weekdays) || typeof s.confirmedAt !== 'string') return null;
  const values = obj(s.coachValues) ?? {};
  return {
    season: s.season,
    startOn: s.startOn,
    weekdays: [...s.weekdays] as [number, number, number],
    coachValues: Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => coachValueOk(e[1]))),
    confirmedAt: s.confirmedAt,
  };
}

function readRoleCheck(raw: unknown): VeloRoleCheck | null {
  const rc = obj(raw);
  if (!rc || typeof rc.at !== 'string' || !isVeloRole(rc.role) || typeof rc.same !== 'boolean' || !Number.isInteger(rc.from)) return null;
  return { at: rc.at, from: rc.from as number, role: rc.role, same: rc.same, games: Array.isArray(rc.games) ? rc.games.filter(isDayKey) : [], coachAt: str(rc.coachAt) };
}

/** run.velo(Json) → 상태. 바탕 칸이 모양이 아니면 null(그 run 은 예전 방식으로 읽힌다) */
export function readVeloRun(raw: unknown): VeloRun | null {
  const r = obj(raw);
  if (!r || r.v !== 1 || !isVeloRole(r.role) || !isDayKey(r.startOn) || typeof r.confirmedAt !== 'string') return null;
  const drills = Array.isArray(r.drills) ? r.drills : [];
  if (drills.length !== 2 || !isVeloDrill(drills[0]) || !isVeloDrill(drills[1]) || drills[0] === drills[1]) return null;
  const fo = obj(r.futureOk);
  const days = Array.isArray(r.days) ? r.days.map(readDay).filter((x): x is VeloDayRecord => !!x) : [];
  return {
    v: 1,
    rev: Number.isInteger(r.rev) && (r.rev as number) >= 0 ? (r.rev as number) : 0,
    role: r.role,
    startOn: r.startOn,
    drills: [drills[0], drills[1]],
    rollIn: r.rollIn === 'green-blue' || r.rollIn === 'blue-red' ? r.rollIn : null,
    hybridB: r.hybridB === '60-70' || r.hybridB === '70-80' ? r.hybridB : null,
    confirmedAt: r.confirmedAt,
    strength: readStrength(r.strength),
    roleChecks: (Array.isArray(r.roleChecks) ? r.roleChecks.map(readRoleCheck).filter((x): x is VeloRoleCheck => !!x) : []).slice(-20),
    futureOk: fo && typeof fo.at === 'string' && Number.isInteger(fo.from) ? { at: fo.at, from: fo.from as number, missed: intList(fo.missed) } : null,
    /* 같은 일차는 하나만 */
    days: days.filter((d, i) => days.findIndex((x) => x.n === d.n) === i).sort((a, b) => a.n - b.n),
    rids: Array.isArray(r.rids) ? r.rids.filter(isThrowingId).slice(-VELO_RIDS_KEEP) : [],
  };
}

/* ------------------------------- 일정 셈 ------------------------------- */

export type VeloEffective = {
  code: VeloCode;
  /** 등록 때 역할의 원래 코드 */
  original: VeloCode;
  /**
   * 재확인으로 바뀐 날 — game 실제 경기일 · noGame 예정 경기가 없어진 날 · afterGame 옮긴 경기 다음 날(코치가 회복 계획을 정할 때까지 시작 안 함) ·
   * role 역할이 바뀜
   */
  adjusted: 'game' | 'noGame' | 'afterGame' | 'role' | null;
};

/** n 일차에 적용할 재확인(그날보다 먼저 시작한 마지막 것) */
const roleCheckFor = (run: VeloRun, n: number) => [...run.roleChecks].reverse().find((rc) => rc.from <= n) ?? null;
/** 가장 최근 재확인 */
export const latestRoleCheck = (run: VeloRun) => run.roleChecks[run.roleChecks.length - 1] ?? null;

/** 그날 코드 — 연 날은 연 때의 코드, 15~16주의 안 연 날은 그날에 적용되는 재확인(역할 · 실제 경기일)을 반영한다 */
export function veloEffective(run: VeloRun, n: number): VeloEffective {
  const original = veloCodeOf(run.role, n);
  const rec = run.days.find((d) => d.n === n);
  if (rec) return { code: rec.code, original, adjusted: rec.code === original ? null : GAME_CODES.has(rec.code) ? 'game' : 'role' };
  const rc = n >= VELO_ROLE_CHECK_DAY ? roleCheckFor(run, n) : null;
  if (!rc) return { code: original, original, adjusted: null };
  const byRole = veloCodeOf(rc.role, n);
  if (rc.same) return { code: byRole, original, adjusted: byRole === original ? null : 'role' };
  const date = addDays(run.startOn, n - 1);
  const gameCode: VeloCode = rc.role === 'starter' ? 'G' : 'I';
  if (rc.games.includes(date)) return { code: gameCode, original, adjusted: original === gameCode ? null : 'game' };
  if (GAME_CODES.has(byRole)) return { code: byRole, original, adjusted: 'noGame' };
  if (rc.games.includes(addDays(date, -1)) && byRole !== 'N') return { code: byRole, original, adjusted: 'afterGame' };
  return { code: byRole, original, adjusted: byRole === original ? null : 'role' };
}

const loadOf = (code: VeloCode): VeloLoad => VELO_CODES[code].load;
/** 시작 버튼이 없는 날(완전 휴식 · 경기 없음 · 옮긴 경기 다음 날) */
const isOffDay = (e: VeloEffective) => loadOf(e.code) === 'rest' || e.adjusted === 'noGame' || e.adjusted === 'afterGame';
const offReason = (e: VeloEffective) =>
  e.adjusted === 'noGame'
    ? '예정된 경기가 없어진 날입니다.\n코치와 정한 일정으로 쉬고 기록하지 않습니다.'
    : e.adjusted === 'afterGame'
      ? AFTER_GAME
      : '오늘은 완전 휴식일입니다.\n시작 버튼 없이 다음 일정을 확인합니다.';
const throwsBall = (code: VeloCode) => !['rest', 'noThrow', 'game'].includes(loadOf(code));

/**
 * 제한(접는 날 — 통증 · 팔을 다 쓴 날 · 확인 전)에도 다음으로 넘기거나 건너뛸 수 있는 동작 — 던지지 않는 동작이고, 그날이 경기 · 무투구 회복
 * 날일 때만. 경기를 투구 기록에 남기면 팔을 다 쓴 날이 되어(lib/mechanics/fold.ts) 경기 날이 끝나지 않던 것, 무투구 날이 통증으로 멈추던 것을 푼다.
 * 던지는 날은 그대로 멈춤과 기록 보기만 남긴다. 던지는 동작의 기록은 어느 날이든 막는다(blockForItem). 화면도 이 함수로 단추를 보인다.
 */
export const foldAllows = (code: VeloCode, item: { throwing: boolean } | null | undefined) =>
  !!item && !item.throwing && (loadOf(code) === 'game' || loadOf(code) === 'noThrow');

/** 마친 날로 세는가 — 끝까지 · 모든 세트를 적고 건너뛴 동작이 없으며, 던지는 날이면 실제로 던졌다(멈춤 · 미등판 · 건너뛴 날은 아니다) */
export function isCompleted(d: VeloDayRecord): boolean {
  if (d.status !== 'done' || !d.summary || d.summary.skipped > 0 || d.summary.full !== d.summary.total) return false;
  const load = loadOf(d.code);
  if (load === 'game') return d.game?.appeared === true;
  if (load === 'noThrow') return true;
  return d.throws > 0;
}

/** 적응 기간(1~4주) 중 일차 before 앞에서 마치지 못한 날 — 아직 오지 않은 날은 세지 않는다 */
export function adaptationMissing(run: VeloRun, before: number): number[] {
  const out: number[] = [];
  for (let n = 1; n <= Math.min(VELO_ADAPT_LAST_DAY, before - 1); n++) {
    if (loadOf(veloCodeOf(run.role, n)) === 'rest') continue;
    const rec = run.days.find((d) => d.n === n);
    if (!rec || !isCompleted(rec)) out.push(n);
  }
  return out;
}

/** 그날 투구 수(화면 · 팔 사용) — 경기는 연결한 경기 기록, 기존 기록을 이은 날은 그 기록과 이 화면 중 많은 쪽 */
export const dayPitches = (d: VeloDayRecord) =>
  d.game?.appeared ? (d.game.pitches ?? 0) : d.log?.kind === 'linked' ? Math.max(d.throws, d.log.pitches ?? 0) : d.throws;

/** 어제 팔을 썼나 — 기존 기록(다른 프로그램 포함)과 이 일정의 기록 */
export function armUsedOn(state: ThrowingState, run: VeloRun, date: string): boolean {
  if (state.history.some((e) => e.on === date && e.load === 'arm')) return true;
  return run.days.some((d) => d.on === date && dayPitches(d) > 0);
}

/** 웨이트를 이날 진행했나 — 세트가 줄어든 뒤에도 요약에 남는다 */
export const strengthDoneOn = (d: VeloDayRecord) => d.sets.some((s) => s.k.startsWith('str.')) || (d.summary?.strengthSets ?? 0) > 0;

export type VeloHold = { reason: string; action: 'roleCheck' | 'future' | null; code: 'hold' | 'gate' };

/** 적응 기간에 빠진 날이 있고 코치 승인이 그 날들을 다 덮지 못하면 보류 */
function adaptationHold(run: VeloRun, n: number): number[] | null {
  const missing = adaptationMissing(run, n);
  if (!missing.length) return null;
  const ok = run.futureOk;
  if (ok && ok.from <= n && missing.every((d) => ok.missed.includes(d))) return null;
  return missing;
}

/** 오늘 이 일차를 열 수 없는 까닭(관문 · 재확인 · 보류) — 없으면 null */
function holdOf(run: VeloRun, n: number, gate: string | null): VeloHold | null {
  if (gate) return { reason: gate, action: null, code: 'gate' };
  if (n < 1) return { reason: `${run.startOn}에 1일차가 시작됩니다.\n시작 전까지 준비물과 첫 주 일정을 확인합니다.`, action: null, code: 'gate' };
  if (n > VELO_DAYS) return { reason: '16주 일정이 끝났습니다.\n프로그램 마치기를 선택합니다.', action: null, code: 'gate' };
  if (n >= VELO_ROLE_CHECK_DAY && !run.roleChecks.length)
    return { reason: '15주차 전에 선발 · 구원 역할과 실제 경기일을 다시 확인해야 합니다.', action: 'roleCheck', code: 'hold' };
  const eff = veloEffective(run, n);
  if (n > VELO_ADAPT_LAST_DAY && HIGH_CODES.has(eff.code)) {
    const missing = adaptationHold(run, n);
    if (missing)
      return {
        reason: `적응 기간(1~4주) 중 마치지 못한 날이 ${missing.length}일 있습니다.\n코치가 남은 일정을 다시 승인하기 전까지 구속 훈련을 보류합니다.`,
        action: 'future',
        code: 'hold',
      };
  }
  return null;
}

/* ------------------------------- 시작 ------------------------------- */

export const VELO_CONFIRMS = ['ready', 'rehab', 'drills'] as const;
export type VeloConfirm = (typeof VELO_CONFIRMS)[number];
export const VELO_CONFIRM_TEXT: Readonly<Record<VeloConfirm, string>> = {
  ready: '정기적으로 던질 수 있는 상태인지 코치와 확인했습니다(원문 3~5쪽 대상).',
  rehab: '복귀 훈련 중이면 전문가가 정한 복귀 계획을 우선합니다.',
  drills: '개인 드릴 2개는 코치가 최종 확정했습니다.',
};

export type VeloStartInput = {
  role: unknown;
  startOn: unknown;
  drills: unknown;
  rollIn: unknown;
  hybridB: unknown;
  confirms: unknown;
};

/** 새 일정 시작 값 검사 → VeloRun(아직 기록 없음). 다른 프로그램 바꾸기 · 확인 항목(코치 · 장비)은 throwing.ts startPlan 이 본다 */
export function newVeloRun(i: VeloStartInput, ctx: { today: string; now: string }): VeloRun | Err {
  if (!isVeloRole(i.role)) return fail('선발 또는 구원 역할을 선택합니다.');
  const sErr = veloStartError(i.startOn, ctx.today);
  if (sErr) return fail(sErr);
  const drills = Array.isArray(i.drills) ? i.drills : [];
  if (drills.length !== 2 || !isVeloDrill(drills[0]) || !isVeloDrill(drills[1]) || drills[0] === drills[1])
    return fail(`개인 드릴은 후보 ${VELO_DRILLS.length}개 중 서로 다른 2개를 선택합니다.`);
  const rollIn = i.rollIn === 'green-blue' || i.rollIn === 'blue-red' ? i.rollIn : null;
  if (drills.includes('roll-in') && !rollIn) return fail('롤인의 공 색 순서를 코치와 정해 선택합니다.');
  const hybridB = i.hybridB === '60-70' || i.hybridB === '70-80' ? i.hybridB : null;
  if (i.hybridB != null && !hybridB) return fail('하이브리드 B 강도 선택이 올바르지 않습니다.');
  const confirms = new Set(Array.isArray(i.confirms) ? i.confirms : []);
  if (!VELO_CONFIRMS.every((k) => confirms.has(k))) return fail('시작 전 확인 항목을 모두 선택합니다.', 'gate');
  return {
    v: 1,
    rev: 0,
    role: i.role,
    startOn: i.startOn as string,
    drills: [drills[0], drills[1]],
    rollIn: drills.includes('roll-in') ? rollIn : null,
    hybridB,
    confirmedAt: ctx.now,
    strength: null,
    roleChecks: [],
    futureOk: null,
    days: [],
    rids: [],
  };
}

/* ------------------------------- 하루 순서 ------------------------------- */

export type VeloHand = 'R' | 'L' | null;
export const handOf = (throwingHand: string | null | undefined): VeloHand => (throwingHand === '좌투' ? 'L' : throwingHand === '우투' ? 'R' : null);

export function veloPlanOf(run: VeloRun, n: number, hand: VeloHand, form?: VeloForm | null): VeloDayPlan {
  const eff = veloEffective(run, n);
  const rec = run.days.find((d) => d.n === n);
  return veloDayPlan(
    { role: run.role, startOn: run.startOn, drills: run.drills, rollIn: run.rollIn, hybridB: run.hybridB, strength: run.strength, hand },
    n,
    { form: form ?? rec?.form ?? null, code: eff.code }
  );
}

const setKeyOf = (item: string, set: string) => `${item}#${set}`;
const itemOfKey = (k: string) => k.slice(0, k.indexOf('#'));
/** 이 동작의 세트를 모두 적었나 */
const itemFull = (item: VeloItemPlan, sets: readonly VeloSet[]) => item.sets.length > 0 && item.sets.every((s) => sets.some((x) => x.k === setKeyOf(item.id, s.key)));

function throwsOf(plan: VeloDayPlan, sets: readonly VeloSet[]): number {
  const counted = new Set(veloItemsOf(plan).filter((it) => it.counts).map((it) => it.id));
  return sets.reduce((sum, s) => (counted.has(itemOfKey(s.k)) ? sum + (s.reps ?? 0) : sum), 0);
}

function summaryOf(plan: VeloDayPlan, rec: VeloDayRecord): VeloDaySummary {
  const items = veloItemsOf(plan);
  const has = (id: string) => rec.sets.some((s) => itemOfKey(s.k) === id);
  return {
    done: items.filter((it) => has(it.id)).length,
    full: items.filter((it) => itemFull(it, rec.sets)).length,
    skipped: items.filter((it) => rec.skips.some((s) => s.item === it.id)).length,
    total: items.length,
    strengthSets: rec.sets.filter((s) => s.k.startsWith('str.')).length,
  };
}

/* ------------------------------- 쓰기 ------------------------------- */

/** 투구 기록 한 줄을 남길 일(부르는 쪽이 id 로 upsert — 같은 run · 같은 일차는 늘 같은 id) */
export type VeloLogEffect = { id: string; n: number; on: string; code: VeloCode; title: string; throws: number; effort: number };

export type VeloCtx = {
  today: string;
  now: string;
  /** 나이 관문(성인) — 없으면 null */
  gate: string | null;
  fold: ThrowingFold;
  hand: VeloHand;
  /** 이 run · 일차의 투구 기록 id(서버가 회원 · run · 일차로 정한다). 없으면 투구 기록 할 일을 만들지 않는다 */
  logIdOf?: (n: number) => string;
};

/** 투구 기록의 세션 종류 — 마운드 과제는 불펜, 타자 상대는 라이브, 그 밖은 캐치볼 */
export const veloSessionType = (code: VeloCode) => (code === 'L' ? '라이브' : loadOf(code) === 'mound' || code === 'W' || code === 'M' ? '불펜' : '캐치볼');

/** 이을 수 있는 기존 기록(부르는 쪽이 이 회원의 오늘 기록인지 확인한 뒤 넘긴다) */
export type VeloLinkLog = { id: string; pitches: number; type: string };

export type VeloOp =
  | { op: 'open'; n: number; token: string }
  | { op: 'record'; token: string; item: string; set: string; values: VeloSetInput }
  | { op: 'advance'; token: string; from: string }
  | { op: 'skip'; token: string; item: string; why: VeloSkipReason }
  | { op: 'coach'; token: string; item: string; text: string }
  | { op: 'consecutive'; token: string }
  | { op: 'form'; token: string; form: VeloForm }
  | { op: 'game'; token: string; appeared: boolean; log: VeloLinkLog | null }
  | { op: 'stop'; token: string; why: VeloStopReason; effort: number | null }
  | { op: 'finish'; token: string; effort: number | null; link: VeloLinkLog | null }
  | { op: 'effort'; n: number; effort: number }
  | { op: 'roleCheck'; role: VeloRole; same: boolean; games: string[]; coach: boolean }
  | { op: 'future' }
  | { op: 'hybridB'; value: VeloHybridB; coach: boolean }
  | { op: 'strength'; plan: Omit<VeloStrengthPlan, 'confirmedAt'> | null; overlap: boolean };

export type VeloStepInput = { runId: string; rid: string; rev: number | null } & VeloOp;
export type VeloStepResult = { state: ThrowingState; already?: true; token?: string; logs: VeloLogEffect[] };

const cloneState = (s: ThrowingState): ThrowingState => structuredClone(s);
const isVeloEntry = (e: ThrowingEntry) => e.programId === VELO_PROGRAM_ID && e.stepKey.startsWith('velo-day-');

/** 닫힌 날 → 지난 기록 한 줄(다른 프로그램의 전날 제한도 이 줄을 본다) */
function entryOf(runId: string, rec: VeloDayRecord, now: string): ThrowingEntry {
  return {
    id: rec.token,
    runId,
    programId: VELO_PROGRAM_ID,
    variant: null,
    stepKey: `velo-day-${rec.n}`,
    title: `${rec.n}일차 ${VELO_CODES[rec.code].title}`,
    load: dayPitches(rec) > 0 ? 'arm' : 'none',
    on: rec.on,
    completedAt: now,
    annotation: !isCompleted(rec),
  };
}

/** 지난 기록에 한 줄 — 이 일정의 줄은 최근 VELO_HISTORY_KEEP 개만 남겨 다른 프로그램 기록을 밀어내지 않는다 */
function pushEntry(state: ThrowingState, entry: ThrowingEntry) {
  if (state.history.some((e) => e.id === entry.id)) return;
  const all = [...state.history, entry];
  const velo = all.map((e, i) => (isVeloEntry(e) ? i : -1)).filter((i) => i >= 0);
  const drop = new Set(velo.slice(0, Math.max(0, velo.length - VELO_HISTORY_KEEP)));
  state.history = all.filter((_, i) => !drop.has(i)).slice(-HISTORY_KEEP);
}

const maxSetEffort = (rec: VeloDayRecord) => rec.sets.reduce<number | null>((m, s) => (s.effort != null && (m == null || s.effort > m) ? s.effort : m), null);

/** 투구 기록을 남길 날인가(닫혔고 · 던졌고 · 사용자가 고른 기록이 없고 · 아직 남기지 않았다) */
const needsLog = (rec: VeloDayRecord) => rec.status !== 'open' && rec.throws > 0 && !rec.log;

function logFor(rec: VeloDayRecord, effort: number, ctx: Pick<VeloCtx, 'logIdOf'>, logs: VeloLogEffect[]): VeloDayRecord {
  if (!ctx.logIdOf) return rec;
  const id = ctx.logIdOf(rec.n);
  logs.push({ id, n: rec.n, on: rec.on, code: rec.code, title: VELO_CODES[rec.code].title, throws: rec.throws, effort });
  return { ...rec, effort, log: { id, kind: 'own', pitches: rec.throws } };
}

/** 하루를 닫는다(마침 · 멈춤 · 부분) — 지난 기록 한 줄과 투구 기록 할 일을 붙인다 */
function closeDay(
  state: ThrowingState,
  runId: string,
  run: VeloRun,
  rec: VeloDayRecord,
  status: Exclude<VeloStatus, 'open'>,
  ctx: Pick<VeloCtx, 'now' | 'hand' | 'logIdOf'>,
  logs: VeloLogEffect[],
  extra: Partial<VeloDayRecord> = {}
) {
  const plan = veloPlanOf(run, rec.n, ctx.hand, rec.form);
  let closed: VeloDayRecord = { ...rec, ...extra, status, closedAt: ctx.now };
  closed.summary = summaryOf(plan, closed);
  /* 강도는 사람이 고른 값만 — 닫을 때 고른 전체 강도, 없으면 세트에 적은 가장 높은 강도. 둘 다 없으면 다음에 묻는다(pendingEffort) */
  const effort = closed.effort ?? maxSetEffort(closed);
  if (needsLog(closed) && effort != null) closed = logFor(closed, effort, ctx, logs);
  run.days = run.days.map((d) => (d.n === rec.n ? closed : d));
  pushEntry(state, entryOf(runId, closed, ctx.now));
}

/** 지난날 열어 두고 안 마친 날을 부분 기록으로 닫는다 — 닫은 날 수 */
function settle(state: ThrowingState, runId: string, run: VeloRun, ctx: VeloCtx, logs: VeloLogEffect[]): number {
  let closed = 0;
  for (const rec of [...run.days])
    if (rec.status === 'open' && rec.on < ctx.today) {
      closeDay(state, runId, run, rec, 'partial', ctx, logs);
      closed++;
    }
  return closed;
}

/** 오래된 날은 요약만 남긴다 */
function compact(run: VeloRun, today: string) {
  const cut = addDays(today, -VELO_DETAIL_DAYS);
  run.days = run.days.map((d) => (d.status !== 'open' && d.on < cut && (d.sets.length || d.skips.length) ? { ...d, sets: [], skips: [], coach: {} } : d));
}

const isEffort = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 5 && (x as number) <= 100 && (x as number) % VELO_EFFORT_STEP === 0;

const INT_LIMITS = { reps: 200, feet: 400, yards: 200, seconds: 3600 } as const;
/** 한 세트의 값 — 이 세트가 받는 칸만, 모양이 아니면 거절, 빈 칸은 쓰지 않는다 */
function cleanValues(inputs: readonly VeloInput[], v: VeloSetInput): Omit<VeloSet, 'k' | 'at'> | Err {
  const allowed = new Set<string>([...inputs, 'ball']);
  const out: Omit<VeloSet, 'k' | 'at'> = {};
  const BAD = fail('입력한 값을 확인합니다.');
  for (const f of ['reps', 'feet', 'yards', 'seconds'] as const) {
    const x = v[f];
    if (x == null || !allowed.has(f)) continue;
    if (!Number.isInteger(x) || (x as number) < 0 || (x as number) > INT_LIMITS[f]) return BAD;
    out[f] = x as number;
  }
  if (v.effort != null && allowed.has('effort')) {
    if (!isEffort(v.effort)) return BAD;
    out.effort = v.effort;
  }
  if (v.speed != null && allowed.has('speed')) {
    if (typeof v.speed !== 'number' || !(v.speed >= 30 && v.speed <= 200)) return BAD;
    out.speed = Math.round(v.speed * 10) / 10;
  }
  if (v.ball != null) {
    if (typeof v.ball !== 'string' || v.ball.trim().length > 20) return BAD;
    if (v.ball.trim()) out.ball = v.ball.trim();
  }
  if (v.note != null && allowed.has('note')) {
    if (typeof v.note !== 'string' || v.note.length > 200) return BAD;
    if (v.note.trim()) out.note = v.note.trim();
  }
  if (inputs.includes('reps') && out.reps == null) return fail('실제 횟수를 입력합니다.');
  if (inputs.includes('yards') && out.yards == null) return fail('실제 거리(야드)를 입력합니다.');
  if (inputs.includes('seconds') && !inputs.includes('note') && out.seconds == null) return fail('실제 시간(초)을 입력합니다.');
  return out;
}

function blockForItem(state: ThrowingState, run: VeloRun, rec: VeloDayRecord, item: VeloItemPlan, ctx: VeloCtx): Err | null {
  if (ctx.gate) return fail(ctx.gate, 'gate');
  if (item.locked) return fail(item.locked, 'gate');
  if (item.throwing && ctx.fold) return fail(`${ctx.fold.reason}\n${FOLD_STOP}`, 'fold');
  if (item.throwing && armUsedOn(state, run, addDays(rec.on, -1)) && !rec.consecutiveOk) return fail(CONSECUTIVE, 'gate');
  if (item.throwing && HYBRID_CODES.has(rec.code) && !run.hybridB) return fail(HYBRID_HOLD, 'order');
  if (item.needsCoach && !rec.coach[item.id]) return fail(item.needsCoach, 'order');
  return null;
}

/** 다른 날에 이미 이은 기록인가(경기 · 마침 연결) */
const linkedElsewhere = (run: VeloRun, n: number, id: string) => run.days.some((d) => d.n !== n && (d.game?.logId === id || d.log?.id === id));

/**
 * 강도를 남겨야 투구 기록이 생기는 날 — 강도 없이 닫힌 날, 그리고 지난날 열어 두고 안 닫힌 날(다음 쓰기에서 부분 기록으로 닫히는데
 * 그 사이 쓰기가 없을 수 있다 — 휴식일 다음처럼). 화면이 바로 물을 수 있게 둘 다 센다. effort 동작은 먼저 지난날을 닫은 뒤 남긴다.
 */
const awaitingEffort = (d: VeloDayRecord, today: string) =>
  needsLog(d) || (d.status === 'open' && d.on < today && d.throws > 0 && !d.log && d.effort == null && maxSetEffort(d) == null);

/** 바꾸기 · 마치기 전에 남은 일 — 오늘 연 훈련, 강도를 아직 남기지 않은 투구(자정에 닫힐 날 포함). 없으면 null */
export function veloUnresolved(run: VeloRun, today: string): string | null {
  if (run.days.some((d) => d.status === 'open' && d.on === today)) return '진행 중인 오늘 훈련을 먼저 마치거나 멈춤으로 기록합니다.';
  const pending = run.days.filter((d) => awaitingEffort(d, today));
  if (pending.length) return `강도를 남기지 않은 투구가 ${pending.length}일 있습니다.\n먼저 체감 강도를 남겨 투구 기록을 정리합니다.`;
  return null;
}

/** 하나의 쓰기 — 다른 run · 오래된 화면 · 같은 요청은 throwing.ts 와 같은 방식으로 다룬다 */
export function veloStep(state: ThrowingState, i: VeloStepInput, ctx: VeloCtx): VeloStepResult | Err {
  const run0 = state.run;
  if (!run0 || run0.id !== i.runId || run0.programId !== VELO_PROGRAM_ID || !run0.velo) return fail(STALE, 'stale');
  if (!isThrowingId(i.rid)) return fail('앱을 업데이트한 뒤 다시 시작해 주십시오.');
  if (run0.velo.rids.includes(i.rid)) return { state, already: true, logs: [] };
  if (i.rev != null && i.rev !== run0.velo.rev) return fail(REV_STALE, 'stale');

  const next = cloneState(state);
  const run = next.run!.velo!;
  const runId = run0.id;
  const logs: VeloLogEffect[] = [];
  const settled = settle(next, runId, run, ctx, logs);
  const todayN = veloDayNumber(run.startOn, ctx.today);
  let token: string | undefined;

  const todayRec = () => run.days.find((d) => d.n === todayN && d.on === ctx.today) ?? null;
  const openRec = (tok: string): VeloDayRecord | Err => {
    const rec = run.days.find((d) => d.token === tok);
    if (!rec) return fail('시작한 훈련이 없습니다.\n화면을 다시 열어 주십시오.', 'stale');
    if (rec.on !== ctx.today)
      return fail(`${rec.on === addDays(ctx.today, -1) ? '어제' : '지난날'} 시작한 훈련은 부분 기록으로 남겼습니다.\n오늘 일정을 다시 엽니다.`, 'stale');
    if (rec.status !== 'open') return fail('이미 마친 훈련입니다.', 'stale');
    return rec;
  };
  const save = (rec: VeloDayRecord) => {
    run.days = run.days.map((d) => (d.n === rec.n ? rec : d));
  };
  const restricted = () => (ctx.fold ? fail(`${ctx.fold.reason}\n${FOLD_STOP}`, 'fold') : null);

  switch (i.op) {
    case 'open': {
      if (i.n !== todayN) return fail('오늘 일정만 시작할 수 있습니다.\n화면을 다시 열어 주십시오.', 'stale');
      const existing = todayRec();
      if (existing) {
        if (existing.status !== 'open') return fail('오늘 기록을 마쳤습니다.\n다음 일정을 확인합니다.', 'stale');
        /* 이미 연 훈련(다른 기기 · 응답을 잃은 재시도) — 그 토큰으로 이어 한다(바뀐 것이 없으면 쓰지 않는다) */
        token = existing.token;
        if (!settled) return { state, token, logs: [] };
        break;
      }
      if (!isThrowingId(i.token)) return fail('앱을 업데이트한 뒤 다시 시작해 주십시오.');
      if (run.days.some((d) => d.token === i.token)) return fail(PLAN_CHANGED, 'stale');
      const hold = holdOf(run, todayN, ctx.gate);
      if (hold) return fail(hold.reason, hold.code === 'hold' ? 'hold' : 'gate');
      const eff = veloEffective(run, todayN);
      if (isOffDay(eff)) return fail(offReason(eff), 'gate');
      const first = veloItemsOf(veloPlanOf(run, todayN, ctx.hand))[0];
      const rec: VeloDayRecord = {
        n: todayN,
        on: ctx.today,
        code: eff.code,
        token: i.token,
        startedAt: ctx.now,
        status: 'open',
        pos: first ? first.id : VELO_END,
        sets: [],
        skips: [],
        coach: {},
        consecutiveOk: null,
        form: null,
        game: null,
        closedAt: null,
        stop: null,
        throws: 0,
        effort: null,
        log: null,
        summary: null,
      };
      run.days = [...run.days, rec].sort((a, b) => a.n - b.n);
      token = rec.token;
      break;
    }
    case 'record': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (i.item === WB_CONFIG) return fail('가중 야구공 구성을 고르면 확인으로 남습니다.', 'order');
      if (i.item === WB_MOUND && !rec.form) return fail('가중 야구공 구성을 먼저 고릅니다.', 'order');
      const plan = veloPlanOf(run, rec.n, ctx.hand, rec.form);
      const items = veloItemsOf(plan);
      const idx = items.findIndex((it) => it.id === i.item);
      const posIdx = rec.pos === VELO_END ? items.length : items.findIndex((it) => it.id === rec.pos);
      if (idx < 0) return fail(PLAN_CHANGED, 'stale');
      if (idx > posIdx) return fail('지금 동작을 먼저 진행합니다.', 'order');
      const item = items[idx];
      const setIdx = item.sets.findIndex((s) => s.key === i.set);
      if (setIdx < 0) return fail(PLAN_CHANGED, 'stale');
      const setPlan = item.sets[setIdx];
      const k = setKeyOf(item.id, i.set);
      const correcting = rec.sets.some((s) => s.k === k);
      /* 처음 적는 세트는 앞 세트를 다 적은 뒤에만(가중구 3oz 를 첫 세트로 적는 일이 없게) */
      if (!correcting && item.sets.slice(0, setIdx).some((s) => !rec.sets.some((x) => x.k === setKeyOf(item.id, s.key))))
        return fail('앞 세트를 먼저 기록합니다.', 'order');
      const blocked = blockForItem(next, run, rec, item, ctx);
      if (blocked) return blocked;
      if (setPlan.locked) return fail(setPlan.locked, 'gate');
      const values = cleanValues(setInputs(item, setPlan), i.values);
      if ('error' in values) return values;
      const set: VeloSet = { k, ...values, at: ctx.now };
      const sets = [...rec.sets.filter((s) => s.k !== k), set];
      save({ ...rec, sets, throws: throwsOf(plan, sets) });
      break;
    }
    case 'advance': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (i.from !== rec.pos) return fail('진행 순서가 변경되었습니다.\n화면을 다시 열어 주십시오.', 'stale');
      if (rec.pos === VELO_END) return fail('남은 동작이 없습니다.', 'order');
      const items = veloItemsOf(veloPlanOf(run, rec.n, ctx.hand, rec.form));
      const idx = items.findIndex((it) => it.id === rec.pos);
      if (idx < 0) return fail(PLAN_CHANGED, 'stale');
      const cur = items[idx];
      if (!foldAllows(rec.code, cur)) {
        const r = restricted();
        if (r) return r;
      }
      if (!itemFull(cur, rec.sets) && !rec.skips.some((s) => s.item === cur.id))
        return fail('세트를 모두 기록하거나, 다 하지 못했으면 까닭을 골라 건너뜁니다.', 'order');
      save({ ...rec, pos: items[idx + 1]?.id ?? VELO_END });
      break;
    }
    case 'skip': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (!isSkipReason(i.why)) return fail(PAIN_STOP, 'order');
      if (i.item !== rec.pos) return fail('진행 순서가 변경되었습니다.\n화면을 다시 열어 주십시오.', 'stale');
      const items = veloItemsOf(veloPlanOf(run, rec.n, ctx.hand, rec.form));
      const idx = items.findIndex((it) => it.id === rec.pos);
      if (idx < 0) return fail(PLAN_CHANGED, 'stale');
      if (!foldAllows(rec.code, items[idx])) {
        const r = restricted();
        if (r) return r;
      }
      save({ ...rec, skips: [...rec.skips.filter((s) => s.item !== i.item), { item: i.item, why: i.why }], pos: items[idx + 1]?.id ?? VELO_END });
      break;
    }
    case 'coach': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      const item = veloItemsOf(veloPlanOf(run, rec.n, ctx.hand, rec.form)).find((it) => it.id === i.item);
      if (!item || !item.needsCoach || item.id === WB_MOUND) return fail('코치 지정 내용을 적는 동작이 아닙니다.');
      const text = typeof i.text === 'string' ? i.text.trim() : '';
      if (!text || text.length > 120) return fail('코치가 정한 내용을 120자 안으로 적습니다.');
      save({ ...rec, coach: { ...rec.coach, [item.id]: text } });
      break;
    }
    case 'consecutive': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      const r = restricted();
      if (r) return r;
      if (!armUsedOn(next, run, addDays(rec.on, -1))) return fail('오늘은 연속 투구 확인이 필요하지 않습니다.');
      if (!rec.consecutiveOk) save({ ...rec, consecutiveOk: ctx.now });
      break;
    }
    case 'form': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (rec.code !== 'W') return fail('가중구 마운드 날이 아닙니다.');
      /* 같은 칸 key(w1 …)가 구성마다 다른 무게라 — 던진 뒤에는 바꾸지 않는다 */
      if (rec.sets.some((s) => itemOfKey(s.k) === WB_MOUND)) return fail('이미 가중구 투구를 기록해 구성을 바꿀 수 없습니다.', 'order');
      const plan = veloPlanOf(run, rec.n, ctx.hand, i.form);
      const items = veloItemsOf(plan);
      if (items.findIndex((it) => it.id === WB_CONFIG) > (rec.pos === VELO_END ? items.length : items.findIndex((it) => it.id === rec.pos)))
        return fail('지금 동작을 먼저 진행합니다.', 'order');
      /* 구성을 고른 것이 '구성과 순서 확인' 칸의 기록이다 */
      const k = setKeyOf(WB_CONFIG, 's1');
      const sets = [...rec.sets.filter((s) => s.k !== k), { k, note: i.form === 'long' ? '전체 구성' : '짧은 구성', at: ctx.now }];
      save({ ...rec, form: i.form, sets, throws: throwsOf(plan, sets) });
      break;
    }
    case 'game': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (loadOf(rec.code) !== 'game') return fail('경기 · 등판 날이 아닙니다.');
      if (i.appeared) {
        const log = i.log;
        if (!log) return fail('투구 기록에서 이날 경기를 먼저 남긴 뒤 연결합니다.', 'order');
        if (log.type !== '경기') return fail('경기 종류로 남긴 투구 기록만 연결합니다.');
        if (linkedElsewhere(run, rec.n, log.id)) return fail('이미 다른 날에 연결한 기록입니다.');
        save({ ...rec, game: { appeared: true, logId: log.id, pitches: log.pitches }, log: { id: log.id, kind: 'linked', pitches: log.pitches } });
      } else save({ ...rec, game: { appeared: false, logId: null, pitches: null }, log: null });
      break;
    }
    case 'stop': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (!isStopReason(i.why)) return fail('멈춘 까닭을 고릅니다.');
      if (i.effort != null && !isEffort(i.effort)) return fail('체감 강도를 5% 단위로 고릅니다.');
      /* 던진 날 강도 없이 멈추면 고강도 날의 부하가 빠진다 — 세트에 적은 강도가 없으면 묻는다 */
      if (rec.throws > 0 && rec.log?.kind !== 'linked' && i.effort == null && maxSetEffort(rec) == null) return fail(ASK_EFFORT, 'order');
      closeDay(next, runId, run, rec, 'stopped', ctx, logs, { stop: i.why, effort: i.effort ?? rec.effort });
      break;
    }
    case 'finish': {
      const rec = openRec(i.token);
      if ('error' in rec) return rec;
      if (rec.pos !== VELO_END) return fail('남은 동작을 먼저 진행합니다.', 'order');
      if (loadOf(rec.code) === 'game' && !rec.game) return fail('실제 등판 여부를 먼저 기록합니다.', 'order');
      let extra: Partial<VeloDayRecord> = {};
      if (rec.throws > 0) {
        const link = i.link;
        if (link) {
          /* 같은 세션 종류 · 같거나 많은 투구 수일 때만 — 적은 기록에 이으면 이 화면의 투구가 사라진다 */
          if (link.type !== veloSessionType(rec.code)) return fail(`'${veloSessionType(rec.code)}' 종류로 남긴 기록만 연결합니다.`);
          if (link.pitches < rec.throws) return fail(`고른 기록의 투구 수(${link.pitches})가 오늘 적은 투구 수(${rec.throws})보다 적습니다.\n연결하지 않고 마칩니다.`);
          if (linkedElsewhere(run, rec.n, link.id)) return fail('이미 다른 날에 연결한 기록입니다.');
          extra = { log: { id: link.id, kind: 'linked', pitches: link.pitches } };
        } else if (!isEffort(i.effort)) return fail(ASK_EFFORT, 'order');
        else extra = { effort: i.effort };
      }
      closeDay(next, runId, run, rec, 'done', ctx, logs, extra);
      break;
    }
    case 'effort': {
      /* 자정에 닫힌 날 · 강도 없이 닫힌 날의 강도를 나중에 남긴다 */
      const rec = run.days.find((d) => d.n === i.n);
      if (!rec || !needsLog(rec)) return fail('강도를 남길 기록이 없습니다.', 'stale');
      if (!isEffort(i.effort)) return fail('체감 강도를 5% 단위로 고릅니다.');
      save(logFor(rec, i.effort, ctx, logs));
      break;
    }
    case 'roleCheck': {
      if (todayN < VELO_ROLE_CHECK_OPEN || todayN > VELO_DAYS) return fail(`역할 · 경기일 재확인은 ${VELO_ROLE_CHECK_OPEN}일차(13주)부터 합니다.`);
      if (!isVeloRole(i.role)) return fail('선발 또는 구원 역할을 선택합니다.');
      /* 재확인은 아직 열지 않은 날부터 — 연 날 · 지난날의 일정은 그대로 둔다 */
      const from = Math.max(VELO_ROLE_CHECK_DAY, todayRec() ? todayN + 1 : todayN);
      if (from > VELO_DAYS) return fail('바꿀 수 있는 남은 날이 없습니다.');
      const firstDate = addDays(run.startOn, from - 1),
        last = addDays(run.startOn, VELO_DAYS - 1);
      const games = [...new Set(i.games)].sort();
      if (!i.same) {
        if (!games.length || games.length > 8) return fail('실제 경기일을 1~8일 선택합니다.');
        if (games.some((g) => !isDayKey(g) || g < firstDate || g > last))
          return fail('실제 경기일은 15~16주 중 아직 시작하지 않은 날로 선택합니다.');
        if (!i.coach) return fail('바뀐 경기일로 조정한 남은 일정을 코치가 승인해야 합니다.', 'gate');
      }
      run.roleChecks = [...run.roleChecks, { at: ctx.now, from, role: i.role, same: i.same, games: i.same ? [] : games, coachAt: i.same ? null : ctx.now }].slice(-20);
      break;
    }
    case 'future': {
      if (todayN < 1 || todayN > VELO_DAYS) return fail('진행 중인 기간에만 승인할 수 있습니다.');
      const missing = adaptationMissing(run, todayN);
      if (!missing.length) return fail('다시 승인할 보류 일정이 없습니다.');
      run.futureOk = { at: ctx.now, from: todayN, missed: missing };
      break;
    }
    case 'hybridB': {
      /* 시작 때 정하지 않은 하이브리드 강도를 나중에 코치가 정한다 — 한 번만(정한 뒤 바꾸면 이미 던진 날과 기준이 달라진다) */
      if (run.hybridB) return fail('하이브리드 날 강도는 이미 정했습니다.', 'stale');
      if (i.value !== '60-70' && i.value !== '70-80') return fail('하이브리드 날 강도를 고릅니다.');
      if (!i.coach) return fail('코치가 정한 강도인지 확인합니다.', 'gate');
      run.hybridB = i.value;
      break;
    }
    case 'strength': {
      if (todayRec()?.status === 'open') return fail('진행 중인 훈련을 먼저 마칩니다.', 'order');
      if (run.days.some(strengthDoneOn)) return fail('이미 진행한 웨이트 기록이 있어 일정을 바꿀 수 없습니다.');
      if (i.plan == null) {
        run.strength = null;
        break;
      }
      const err = strengthError(run, i.plan, ctx.today, i.overlap);
      if (err) return fail(err, 'gate');
      /* 잠긴 줄의 코치 값만 남긴다(다른 열쇠 · 긴 글은 버린다) */
      const plan = i.plan;
      const coachValues = Object.fromEntries(lockedStrengthRows(plan.season).map((r) => [r.key, plan.coachValues[r.key].trim()]));
      run.strength = { season: plan.season, startOn: plan.startOn, weekdays: [...plan.weekdays] as [number, number, number], coachValues, confirmedAt: ctx.now };
      break;
    }
  }

  run.rev += 1;
  run.rids = [...run.rids, i.rid].slice(-VELO_RIDS_KEEP);
  compact(run, ctx.today);
  return { state: next, logs, ...(token ? { token } : {}) };
}

/** 별도 웨이트 일정 검사 — 6주 · 주 3일, 투구 일정의 회복 · 휴식 · 경기일과 겹치지 않게(설계 '근력 및 스프린트' · 원문 15쪽) */
export const STRENGTH_BLOCKED_LOADS: ReadonlySet<VeloLoad> = new Set<VeloLoad>(['rest', 'noThrow', 'recovery', 'game']);
export function strengthError(run: VeloRun, plan: Omit<VeloStrengthPlan, 'confirmedAt'>, today: string, overlap: boolean): string | null {
  if (!isVeloSeason(plan.season)) return '시즌 전 또는 시즌 중 예시를 선택합니다.';
  if (!isDayKey(plan.startOn) || new Date(`${plan.startOn}T00:00:00Z`).getUTCDay() !== 1) return '웨이트 시작일은 월요일로 선택합니다.';
  if (!isWeekdays(plan.weekdays)) return '훈련 요일 3개를 서로 다르게 선택합니다.';
  for (const row of lockedStrengthRows(plan.season))
    if (!coachValueOk(plan.coachValues?.[row.key])) return `${row.label}(${row.week}주)의 분량은 원문 단위 확인 전이라 코치가 정해 적어야 합니다.`;
  if (!overlap) return '운동 탭 계획과 같은 날 겹치면 코치가 먼저 검토했는지 확인합니다.';
  for (const d of strengthDates(plan)) {
    const n = veloDayNumber(run.startOn, d.date);
    if (d.date < today) return '웨이트 일정은 오늘 이후 날짜로 정합니다.';
    if (n < 1 || n > VELO_DAYS) return '웨이트 6주는 16주 투구 일정 안에 들어가야 합니다.';
    const eff = veloEffective(run, n);
    if (STRENGTH_BLOCKED_LOADS.has(loadOf(eff.code)) || isOffDay(eff))
      return `${d.date}(${VELO_WEEKDAYS[(n - 1) % 7]})은 ${VELO_CODES[eff.code].title} 날이라 웨이트를 둘 수 없습니다.\n회복 · 휴식 · 경기일과 겹치지 않는 요일을 고릅니다.`;
  }
  return null;
}

/** 프로그램 바꾸기 · 마치기 전에 열린 날을 부분 기록으로 닫는다(veloUnresolved 를 먼저 통과해야 한다) */
export function veloCloseOpen(state: ThrowingState, ctx: Pick<VeloCtx, 'now' | 'hand' | 'logIdOf'>): { state: ThrowingState; logs: VeloLogEffect[] } {
  const run0 = state.run;
  if (!run0?.velo || !run0.velo.days.some((d) => d.status === 'open')) return { state, logs: [] };
  const next = cloneState(state);
  const run = next.run!.velo!;
  const logs: VeloLogEffect[] = [];
  for (const rec of [...run.days]) if (rec.status === 'open') closeDay(next, run0.id, run, rec, 'partial', ctx, logs);
  return { state: next, logs };
}

/** 16주가 끝난 뒤 프로그램을 마칠 수 있나 */
export const veloCanFinishRun = (run: VeloRun, today: string) =>
  veloDayNumber(run.startOn, today) > VELO_DAYS || run.days.some((d) => d.n === VELO_DAYS && d.status !== 'open');

/** 이 run 의 닫힌 날 수(바꾸기 · 마치기 요약) */
export const veloSessions = (run: VeloRun) => run.days.filter((d) => d.status !== 'open').length;

/* ------------------------------- 화면 ------------------------------- */

/** incomplete — 끝까지 닫았지만 건너뛴 동작 · 덜 적은 세트가 있거나 던지지 않았거나 미등판(완료로 세지 않는다) */
export type VeloCalendarStatus = 'done' | 'incomplete' | 'stopped' | 'partial' | 'open' | 'missed' | 'today' | 'upcoming' | 'rest' | 'noGame' | 'afterGame';
export type VeloCalendarRow = {
  n: number;
  date: string;
  week: number;
  weekdayLabel: string;
  code: VeloCode;
  title: string;
  load: VeloLoad;
  /** 재확인으로 바뀐 날의 원래 코드 · 이름(조정 전 원본) */
  original: { code: VeloCode; title: string } | null;
  adjusted: VeloEffective['adjusted'];
  status: VeloCalendarStatus;
  strength: boolean;
  /** 그날 투구 수(경기 · 이은 기록 포함) — 안 연 날은 null */
  throws: number | null;
  /** 끝난 날에 실제로 한 것(지난 기록 보기) — 안 했거나 지금 진행 중이면 null */
  record: { full: number; total: number; skipped: number; effort: number | null; stop: VeloStopReason | null } | null;
};
export type VeloWeekRow = { week: number; page: number; high: number; done: number; due: number };
export type VeloDayView = {
  token: string;
  n: number;
  status: VeloStatus;
  plan: VeloDayPlan;
  pos: string;
  /** 지금 동작 순서(1부터) · 전체 */
  step: number;
  total: number;
  sets: VeloSet[];
  skips: VeloSkip[];
  coach: Record<string, string>;
  consecutiveOk: string | null;
  form: VeloForm | null;
  game: VeloDayRecord['game'];
  throws: number;
  effort: number | null;
  log: VeloLog | null;
  summary: VeloDaySummary | null;
  stop: VeloStopReason | null;
  /**
   * 던지는 동작 · 다음 동작을 막는 까닭 — fold 제한(던지는 날은 멈춤만, 경기 · 무투구 날의 던지지 않는 동작은 foldAllows) · 연속 투구 ·
   * 관문 · hybrid(하이브리드 날 강도를 코치가 정하기 전)
   */
  blocked: { fold: string | null; consecutive: string | null; gate: string | null; hybrid: string | null };
};
export type VeloTodayCard = {
  n: number;
  week: number;
  weekdayLabel: string;
  code: VeloCode | null;
  title: string;
  load: VeloLoad | null;
  equipment: string[];
  action: 'start' | 'resume' | 'done' | 'rest' | 'blocked' | 'before' | 'after';
  reason: string | null;
  /** 막힌 까닭을 풀 동작 */
  fix: VeloHold['action'];
  /** '오늘 2/5단계' */
  step: { at: number; total: number } | null;
};
export type VeloView = {
  runId: string;
  role: VeloRole;
  roleLabel: string;
  startOn: string;
  endOn: string;
  drills: { key: VeloDrill; label: string }[];
  rollIn: VeloRollIn | null;
  hybridB: VeloHybridB | null;
  hand: VeloHand;
  rev: number;
  today: string;
  /** 오늘 일차(시작 전 0 이하 · 끝난 뒤 113 이상) */
  n: number;
  /** '달력 37/112일' */
  calendarDay: number;
  /** 완료 · 지금까지 해야 했던 날(휴식 · 경기 없음 · 경기 다음 날 조정 제외) */
  progress: { done: number; due: number; incomplete: number; stopped: number; partial: number; missed: number };
  card: VeloTodayCard;
  calendar: VeloCalendarRow[];
  weeks: VeloWeekRow[];
  /** 오늘 연 날(이어 하기) 또는 오늘 마친 날 */
  day: VeloDayView | null;
  next: { n: number; date: string; title: string; code: VeloCode } | null;
  nextHigh: { n: number; date: string; title: string; code: VeloCode } | null;
  roleCheck: { latest: VeloRoleCheck | null; needed: boolean; open: boolean };
  adaptation: { missing: number[]; approved: VeloFutureOk | null; hold: boolean };
  /** 강도가 없어 투구 기록을 아직 남기지 못한 날(자정에 닫힌 날 등) */
  pendingEffort: { n: number; on: string; title: string; throws: number }[];
  /** 프로그램을 바꾸거나 마치기 전에 정리할 것 */
  unresolved: string | null;
  strength: (VeloStrengthPlan & { dates: { date: string; week: number; day: number; done: boolean }[] }) | null;
  canFinish: boolean;
};

const OFF_STATUSES: ReadonlySet<VeloCalendarStatus> = new Set<VeloCalendarStatus>(['rest', 'noGame', 'afterGame']);

function calendarStatus(rec: VeloDayRecord | null, eff: VeloEffective, date: string, today: string): VeloCalendarStatus {
  if (rec) {
    if (rec.status === 'open') return rec.on < today ? 'partial' : 'open';
    if (rec.status === 'done') return isCompleted(rec) ? 'done' : 'incomplete';
    return rec.status;
  }
  if (loadOf(eff.code) === 'rest') return 'rest';
  if (eff.adjusted === 'noGame') return 'noGame';
  if (eff.adjusted === 'afterGame') return 'afterGame';
  return date < today ? 'missed' : date === today ? 'today' : 'upcoming';
}

/** 끝난 날의 실제 수행 — 자정이 지났지만 아직 닫지 않은 날(요약 없음)은 그 자리에서 센다 */
function recordOf(run: VeloRun, rec: VeloDayRecord, hand: VeloHand): VeloCalendarRow['record'] {
  const { full, total, skipped } = rec.summary ?? summaryOf(veloPlanOf(run, rec.n, hand, rec.form), rec);
  return { full, total, skipped, effort: rec.effort, stop: rec.stop };
}

export function veloView(state: ThrowingState, ctx: VeloCtx): VeloView | null {
  const run0 = state.run;
  const run = run0?.velo;
  if (!run0 || !run) return null;
  const n = veloDayNumber(run.startOn, ctx.today);
  const calendar: VeloCalendarRow[] = [];
  const progress = { done: 0, due: 0, incomplete: 0, stopped: 0, partial: 0, missed: 0 };
  const strengthSet = new Set(run.strength ? strengthDates(run.strength).map((d) => d.date) : []);
  for (let d = 1; d <= VELO_DAYS; d++) {
    const eff = veloEffective(run, d);
    const date = addDays(run.startOn, d - 1);
    const rec = run.days.find((x) => x.n === d) ?? null;
    const status = calendarStatus(rec, eff, date, ctx.today);
    const off = OFF_STATUSES.has(status);
    if (!off && (date < ctx.today || rec)) {
      progress.due++;
      if (status === 'done' || status === 'incomplete' || status === 'stopped' || status === 'partial' || status === 'missed') progress[status]++;
    }
    calendar.push({
      n: d,
      date,
      week: Math.ceil(d / 7),
      weekdayLabel: VELO_WEEKDAYS[(d - 1) % 7],
      code: eff.code,
      title: VELO_CODES[eff.code].title,
      load: loadOf(eff.code),
      original: eff.adjusted ? { code: eff.original, title: VELO_CODES[eff.original].title } : null,
      adjusted: eff.adjusted,
      status,
      strength: strengthSet.has(date) && !off,
      throws: rec ? dayPitches(rec) : null,
      record: rec && status !== 'open' ? recordOf(run, rec, ctx.hand) : null,
    });
  }
  const weeks: VeloWeekRow[] = Array.from({ length: VELO_WEEKS }, (_, w) => {
    const rows = calendar.filter((c) => c.week === w + 1);
    return {
      week: w + 1,
      page: veloWeekPage(w + 1),
      high: veloHighCount(run.role, w + 1),
      done: rows.filter((c) => c.status === 'done').length,
      due: rows.filter((c) => !OFF_STATUSES.has(c.status)).length,
    };
  });

  const rec = n >= 1 && n <= VELO_DAYS ? (run.days.find((d) => d.n === n && d.on === ctx.today) ?? null) : null;
  const consecutiveNeeded = armUsedOn(state, run, addDays(ctx.today, -1));
  let day: VeloDayView | null = null;
  if (rec) {
    const plan = veloPlanOf(run, rec.n, ctx.hand, rec.form);
    const items = veloItemsOf(plan);
    const posIdx = rec.pos === VELO_END ? items.length : Math.max(0, items.findIndex((it) => it.id === rec.pos));
    day = {
      token: rec.token,
      n: rec.n,
      status: rec.status,
      plan,
      pos: rec.pos,
      step: Math.min(posIdx + 1, items.length),
      total: items.length,
      sets: rec.sets,
      skips: rec.skips,
      coach: rec.coach,
      consecutiveOk: rec.consecutiveOk,
      form: rec.form,
      game: rec.game,
      throws: rec.throws,
      effort: rec.effort,
      log: rec.log,
      summary: rec.summary,
      stop: rec.stop,
      blocked: {
        fold: ctx.fold ? `${ctx.fold.reason}\n${FOLD_STOP}` : null,
        consecutive: consecutiveNeeded && !rec.consecutiveOk && throwsBall(rec.code) ? CONSECUTIVE : null,
        gate: ctx.gate,
        hybrid: HYBRID_CODES.has(rec.code) && !run.hybridB ? HYBRID_HOLD : null,
      },
    };
  }

  const inRange = n >= 1 && n <= VELO_DAYS;
  const eff = inRange ? veloEffective(run, n) : null;
  const hold = inRange ? holdOf(run, n, ctx.gate) : null;
  let card: VeloTodayCard;
  if (n < 1) {
    const first = veloPlanOf(run, 1, ctx.hand);
    card = { n, week: 0, weekdayLabel: '', code: null, title: '시작 전', load: null, equipment: first.equipment, action: 'before', reason: `${run.startOn}(월)에 1일차가 시작됩니다.`, fix: null, step: null };
  } else if (n > VELO_DAYS) {
    card = { n, week: VELO_WEEKS, weekdayLabel: '', code: null, title: '16주 일정 종료', load: null, equipment: [], action: 'after', reason: '프로그램 마치기를 선택합니다.', fix: null, step: null };
  } else {
    const cal = calendar[n - 1];
    const plan = day?.plan ?? veloPlanOf(run, n, ctx.hand);
    const base = { n, week: cal.week, weekdayLabel: cal.weekdayLabel, code: eff!.code, title: VELO_CODES[eff!.code].title, load: loadOf(eff!.code), equipment: plan.equipment };
    if (rec && rec.status === 'open') card = { ...base, action: 'resume', reason: null, fix: null, step: { at: day!.step, total: day!.total } };
    else if (rec)
      card = {
        ...base,
        action: 'done',
        reason: isCompleted(rec) ? '오늘 기록을 마쳤습니다.' : rec.status === 'done' ? '오늘 기록을 남겼습니다.\n건너뛴 동작이 있어 완료로 세지 않습니다.' : '오늘 훈련을 멈춤으로 기록했습니다.',
        fix: null,
        step: null,
      };
    else if (isOffDay(eff!)) card = { ...base, action: 'rest', reason: offReason(eff!), fix: null, step: null };
    else if (hold) card = { ...base, action: 'blocked', reason: hold.reason, fix: hold.action, step: null };
    else card = { ...base, action: 'start', reason: null, fix: null, step: null };
  }

  const after = (pred: (c: VeloCalendarRow) => boolean) => {
    const c = calendar.find((x) => x.date > ctx.today && !OFF_STATUSES.has(x.status) && pred(x));
    return c ? { n: c.n, date: c.date, title: c.title, code: c.code } : null;
  };
  const roleOpen = n >= VELO_ROLE_CHECK_OPEN && n <= VELO_DAYS;
  return {
    runId: run0.id,
    role: run.role,
    roleLabel: veloRoleLabel(run.role),
    startOn: run.startOn,
    endOn: addDays(run.startOn, VELO_DAYS - 1),
    drills: run.drills.map((k) => ({ key: k, label: VELO_DRILLS.find((d) => d.key === k)!.label })),
    rollIn: run.rollIn,
    hybridB: run.hybridB,
    hand: ctx.hand,
    rev: run.rev,
    today: ctx.today,
    n,
    calendarDay: Math.min(Math.max(n, 0), VELO_DAYS),
    progress,
    card,
    calendar,
    weeks,
    day,
    next: after(() => true),
    nextHigh: after((c) => HIGH_CODES.has(c.code)),
    roleCheck: { latest: latestRoleCheck(run), needed: roleOpen && !run.roleChecks.length, open: roleOpen },
    adaptation: { missing: n > 1 ? adaptationMissing(run, n) : [], approved: run.futureOk, hold: n > 1 && adaptationHold(run, Math.min(n, VELO_DAYS)) != null },
    pendingEffort: run.days.filter((d) => awaitingEffort(d, ctx.today)).map((d) => ({ n: d.n, on: d.on, title: VELO_CODES[d.code].title, throws: d.throws })),
    unresolved: veloUnresolved(run, ctx.today),
    strength: run.strength
      ? {
          ...run.strength,
          dates: strengthDates(run.strength).map((d) => {
            const r = run.days.find((x) => x.on === d.date);
            return { ...d, done: !!r && strengthDoneOn(r) };
          }),
        }
      : null,
    canFinish: veloCanFinishRun(run, ctx.today),
  };
}

/** 미래 · 지난 일차의 순서 미리보기(시작 버튼 없음) */
export function veloPreview(run: VeloRun, n: number, hand: VeloHand): VeloDayPlan | null {
  if (!Number.isInteger(n) || n < 1 || n > VELO_DAYS) return null;
  return veloPlanOf(run, n, hand);
}
