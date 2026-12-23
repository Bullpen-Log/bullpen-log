/**
 * 투구 프로그램 미리보기(R4, 2026-12-22)의 주소 · 자료 — 화면(native/src/pitch/program-detail.tsx)과 검사(scripts/throwing-detail-selftest.mts)가
 * 함께 쓴다. React Native 를 가져오지 않는 순수 파일.
 *
 * 열한 카드: 수준 넷(lib/mechanics/levels.ts — ?level=) · 공개 일곱(lib/mechanics/throwing-catalog.ts — ?id=).
 *   ?id=…            미리보기(읽기만, 서버에 쓰지 않는다)
 *   ?id=…&view=plan  시작 · 오늘 세션 · 완료 기록(기존 실행 화면 그대로)
 *   ?level=…         수준 미리보기 — 시작은 투구 레슨(/training-mechanics)의 수준 고르기
 * 모르는 id · level 은 전체 목록. 사실 · 일정은 실제 목록에서만 읽는다(지어낸 수치 없음).
 */
import { MECHANICS_LEVELS, SESSIONS_PER_LEVEL, isLevelKey, levelSession, mechanicsLevel, type LevelKey, type MechanicsLevel } from '@/lib/mechanics/levels';
import {
  THROWING_CATEGORIES,
  THROWING_PATH,
  THROWING_PROGRAMS,
  exactVariant,
  stepsOf,
  throwingProgram,
  type ThrowingMode,
  type ThrowingProgram,
} from '@/lib/mechanics/throwing-catalog';

export const PROGRAM_KEYS: readonly string[] = [...MECHANICS_LEVELS.map((l) => l.key), ...THROWING_PROGRAMS.map((p) => p.id)];

export type ProgramRoute =
  | { kind: 'overview' }
  | { kind: 'program'; program: ThrowingProgram; view: 'preview' | 'plan' }
  | { kind: 'level'; level: MechanicsLevel };

/** 주소 값을 믿지 않는다 — 공개 프로그램 id 가 먼저, 아니면 수준 key, 둘 다 아니면 전체 */
export function programRoute(params: { id?: unknown; level?: unknown; view?: unknown; from?: unknown }): ProgramRoute {
  const program = throwingProgram(params.id);
  if (program) return { kind: 'program', program, view: params.view === 'plan' ? 'plan' : 'preview' };
  if (isLevelKey(params.level)) return { kind: 'level', level: mechanicsLevel(params.level) };
  return { kind: 'overview' };
}

export const programPreviewHref = (id: string, from?: 'all') => `${THROWING_PATH}?id=${encodeURIComponent(id)}${from ? `&from=${from}` : ''}`;
export const programPlanHref = (id: string, from?: 'all') => `${THROWING_PATH}?id=${encodeURIComponent(id)}&view=plan${from ? `&from=${from}` : ''}`;
export const levelPreviewHref = (key: string, from?: 'all') => `${THROWING_PATH}?level=${encodeURIComponent(key)}${from ? `&from=${from}` : ''}`;

/**
 * 수준 카드의 선택을 투구 레슨(/training-mechanics)에 넘긴다(R6) — 그 화면이 기존 난이도 고르기 · 바꾸기 창을 그 수준으로 연다.
 * 넘기기만 하고 쓰지 않는다. 등록 · 바꾸기는 그 창의 단추를 직접 누를 때만.
 */
export const levelLessonHref = (key: string) => `/training-mechanics?level=${encodeURIComponent(key)}`;
/** 주소의 level 값을 믿지 않는다 — 수준 key 만 */
export const lessonLevelParam = (x: unknown): LevelKey | null => (isLevelKey(x) ? x : null);
/**
 * 고른 수준(want)과 지금 수준(current)으로 무엇을 보일지 — pick 처음 고르기 창(그 수준 선택된 채) · resume 같은 수준이라 지금 연습 그대로 ·
 * change 기존 난이도 변경 창(바꾸기 확인은 그 창이 한다). 진행 · 3D 처방을 저절로 바꾸지 않는다.
 */
export function levelHandoff(want: LevelKey | null, current: LevelKey | null): 'pick' | 'resume' | 'change' | null {
  if (!want) return null;
  if (!current) return 'pick';
  return want === current ? 'resume' : 'change';
}

const levelOf = (key: string) => (isLevelKey(key) ? mechanicsLevel(key) : null);

/** 미리보기 머리 사진 — 제구 훈련은 투구 장면, 나머지는 메커닉 투수 사진 */
export function heroOf(key: string): 'mechanics' | 'pitch' {
  return throwingProgram(key)?.category === 'command' ? 'pitch' : 'mechanics';
}

export function nameOf(key: string): string {
  const level = levelOf(key);
  return level ? `${level.name} 투구 레슨` : (throwingProgram(key)?.name ?? '');
}
/** 공유 · 머리에 쓰는 한 줄 — 수준은 목록의 '…익혀요' 줄(해요체) 대신 실제 구성으로 짧게 */
export function lineOf(key: string): string {
  const level = levelOf(key);
  if (level) return `연습 ${SESSIONS_PER_LEVEL}회 · 드릴 ${level.stages.join('·')} 단계`;
  return throwingProgram(key)?.line ?? '';
}

/** 갈래 칩 글 — 이름과 기간이 같으면(선발 '5일') 한 번만 */
export function variantCaption(v: { label: string; length: string }): string {
  return v.label === v.length ? v.label : `${v.label} · ${v.length}`;
}
export function categoryOf(key: string): string {
  const p = throwingProgram(key);
  return p ? THROWING_CATEGORIES[p.category] : '수준별 투구 레슨';
}

/** 공유는 이름과 한 줄만 — 진행 · 지난 기록은 넣지 않는다 */
export function programShareText(key: string): string {
  return `싱커 투구 프로그램 · ${nameOf(key)}\n${lineOf(key)}`;
}

export type PreviewIcon = 'clock-3' | 'layers' | 'target' | 'dumbbell' | 'list';
export type PreviewFact = { icon: PreviewIcon; label: string; value: string };

const MODE_TEXT: Record<ThrowingMode, string> = {
  starter: '지난 등판일 기준 순환',
  phases: '단계별 진행',
  daily: '그날 상황 하나 선택',
  single: '불펜 한 번',
};

/** 대상 한 칸 — 나이 관문이 있으면 그 나이, 없으면 원문 대상의 첫 문장 */
function targetOf(p: ThrowingProgram): string {
  if (p.gate.adult) return '만 18세 이상';
  if (p.gate.minAge != null) return `만 ${p.gate.minAge}세 이상`;
  const bands = (p.variants ?? []).filter((v) => v.ages);
  if (bands.length) return `${Math.min(...bands.map((v) => v.ages![0]))}~${Math.max(...bands.map((v) => v.ages![1]))}세`;
  return p.audience.split('.')[0].trim();
}

/** 사실 네 칸 — 기간 · 진행 방식 · 대상(수준) · 장비(구성) */
export function previewFacts(key: string): PreviewFact[] {
  const level = levelOf(key);
  if (level) {
    return [
      { icon: 'clock-3', label: '기간', value: `연습 ${SESSIONS_PER_LEVEL}회` },
      { icon: 'layers', label: '진행 방식', value: '연습 회차 순서' },
      { icon: 'target', label: '수준', value: `${level.name} · 드릴 ${level.stages.join('·')} 단계` },
      { icon: 'list', label: '구성', value: `회차마다 드릴 ${level.blocks[0][0].length}개` },
    ];
  }
  const p = throwingProgram(key);
  if (!p) return [];
  return [
    { icon: 'clock-3', label: '기간', value: p.length },
    { icon: 'layers', label: '진행 방식', value: MODE_TEXT[p.mode] },
    { icon: 'target', label: '대상', value: targetOf(p) },
    { icon: 'dumbbell', label: '장비', value: p.equipment.join(', ') },
  ];
}

export type PreviewRow = { key: string; when: string; title: string; body: string };
export type PreviewSchedule = {
  rows: PreviewRow[];
  /** 순서가 있는 일정인가(불펜의 다섯 상황은 순서가 없다) */
  ordered: boolean;
  note: string | null;
  /** 갈래를 안 골라 예시를 보일 때 · 수준의 드릴 예시 — 아니면 null */
  example: string | null;
};
/** 처음에 보이는 일정 줄 수 — 더 길면 '모두 보기' */
export const SCHEDULE_PREVIEW_ROWS = 3;

const NOTE: Record<ThrowingMode, string> = {
  starter: '지난 등판일을 기준으로 일정이 정해집니다.',
  phases: '현재 단계를 완료하면 다음 단계로 넘어갑니다.',
  daily: '오늘 상황에 맞는 항목 하나만 선택합니다.',
  single: '불펜 한 번에 위 순서대로 진행합니다.',
};

/** 공개 프로그램 일정 미리보기 — 갈래를 고르면 그 갈래의 실제 칸, 안 골랐으면 첫 갈래를 예시로(시작 때 따로 고른다) */
export function previewSchedule(p: ThrowingProgram, variant: string | null): PreviewSchedule {
  const picked = p.variants?.length ? exactVariant(p, variant) : null;
  const shown = p.variants?.length ? (picked ?? p.variants[0]) : null;
  const steps = shown ? stepsOf(p, shown.key) : p.steps;
  return {
    rows: steps.map((s) => ({ key: s.key, when: s.when, title: s.title, body: s.body })),
    ordered: p.mode !== 'daily',
    note: NOTE[p.mode],
    example: shown && !picked ? `${shown.label} 예시. 시작할 때 직접 선택합니다.` : null,
  };
}

/** 수준 미리보기 — 연습 12회 순서와 회차별 예시 드릴(주 몇 번 · 장비를 정하지 않는다) */
export function levelSchedule(level: MechanicsLevel): PreviewSchedule {
  return {
    rows: Array.from({ length: SESSIONS_PER_LEVEL }, (_, i) => ({
      key: `s${i + 1}`,
      when: `${i + 1}회차`,
      title: '예시 드릴',
      body: levelSession(level.key, i)!.titles.join(' · '),
    })),
    ordered: true,
    note: '주당 횟수는 정해져 있지 않습니다.',
    example: '아래 드릴은 예시입니다.\n장비와 추천 내용에 따라 달라질 수 있습니다.',
  };
}
