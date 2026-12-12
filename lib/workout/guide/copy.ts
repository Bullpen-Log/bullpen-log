/**
 * 첫 운동 가이드 문구 — 화면 · 설정 · 접근성 · 오류 글을 모두 여기 둔다(화면 파일에 글을 흩지 않는다. 번역을 붙일 때도 이곳 하나).
 *
 * 말투(FIRST-EXERCISE-GUIDE r1): 짧은 이름표 또는 '다'로 끝나는 평서문. '요'는 실제 질문에서만 쓴다(어떤 운동인가요? · 왜 하나요?).
 * 이에요 · 해요 · 하세요 · 입니다 · 합니다로 끝내지 않는다. guideRegisterViolations 가 시험에서 이 규칙을 본다.
 * 원문(운동 · 드릴 설명)은 고치지 않는다 — 가이드는 이 파일의 짧은 글만 쓴다.
 */
import { focusPointLabel, FOCUS_POINT_DESC } from '@/lib/exercise-meta';
import { INTENSITY_FOOTNOTE } from '@/lib/workout/guide/contract';

export const GUIDE_LABELS = {
  stepWhat: '어떤 운동인가요?',
  stepWhy: '이 운동을 하는 이유',
  autoDisplay: '첫 운동 가이드 자동 표시',
  autoHint: '이 기기에서 처음 하는 운동과 드릴의 목적을 보여준다.',
  autoOffHint: '처음 하는 운동도 바로 시작한다. 상세에서 가이드를 직접 볼 수 있다.',
  stepIntensity: '강도 선택',
  prev: '이전',
  next: '다음',
  close: '닫기',
  back: '돌아가기',
  confirm: '확인',
  start: '운동 시작',
  hide: '다시 보지 않기',
  open: '가이드 보기',
  rearm: '다시 자동 표시',
  retry: '다시 시도',
  settingsRow: '가이드 다시 보기',
  settingsHint: '숨긴 가이드를 다시 보거나 자동 표시를 되살린다.',
  settingsTitle: '가이드 다시 보기',
  settingsEmpty: '숨긴 가이드가 없다.',
  settingsLoading: '불러오는 중이다.',
  play: '영상 재생',
  pause: '영상 일시정지',
  rateNormal: '정상 속도',
  rateHalf: '절반 속도',
  observation: '이 장면을 본다',
  footnote: INTENSITY_FOOTNOTE,
  useWeight: '이 무게 사용',
  reference: '기준 무게',
  referenceHistory: '내 기록',
  referenceManual: '직접 입력',
  offeredWeights: '쓸 수 있는 무게',
  noOfferedWeight: '구간 안에 쓸 수 있는 무게가 없다.',
  kindExercise: '운동',
  kindDrill: '드릴',
  tabWhat: '운동',
  tabWhy: '목적',
  tabIntensity: '강도',
} as const;

export const GUIDE_MESSAGES = {
  hideSaved: '이 운동의 자동 가이드를 숨겼다.',
  rearmSaved: '자동 표시가 켜져 있을 때 한 번 다시 보여준다.',
  /* 재전송한 숨김 · 다시 표시가 그 사이 다른 기기의 반대 설정에 졌다 — 저장됐다고 하지 않는다 */
  rearmedElsewhere: '다른 기기에서 다시 자동으로 띄우게 바꿔 두었다.',
  hiddenElsewhere: '다른 기기에서 이 운동의 자동 가이드를 숨겨 두었다.',
  saveFailed: '가이드 설정을 저장할 수 없다.',
  saveOffline: '연결이 없어 가이드 설정을 저장할 수 없다.',
  listFailed: '가이드 설정을 불러올 수 없다.',
  storeUnavailable: '가이드 설정을 지금 쓸 수 없다.',
  mediaFailed: '영상을 불러올 수 없다.',
  mediaMissing: '시범 영상이 없다. 설명을 보고 진행한다.',
  clipMissing: '승인된 구간 영상이 없다. 설명의 장면을 시범 영상에서 확인한다.',
  photoMissing: '장비 사진이 없다.',
  reduceMotion: '동작 줄이기가 켜져 있어 영상을 멈춰 두었다.',
  thirdPartyPlayer: '유튜브 재생기 안의 글과 단추는 유튜브가 정한다.',
  invalidInput: '숫자를 다시 확인한다.',
  staleReference: '오래된 기록이라 직접 확인한다.',
  unitMismatch: '단위가 맞지 않아 계산하지 않는다.',
} as const;

export const GUIDE_A11Y = {
  card: (title: string) => `${title} 가이드`,
  rank: (order: number, purpose: string) => `${order}순위 · ${purpose}`,
  step: (index: number, total: number, title: string) => `${total}단계 중 ${index}단계, ${title}`,
  media: (title: string) => `${title} 시범 영상, 소리 없음`,
  clip: (label: string, rateText: string, rep: number) => `${label} 구간 영상, ${rateText}, ${rep}번째 반복`,
  clipPaused: (label: string) => `${label} 구간 영상, 멈춤`,
  closeHint: '가이드를 닫고 이전 화면으로 간다.',
  startHint: '가이드를 닫고 운동을 시작한다.',
  hideHint: '이 운동의 가이드를 자동으로 띄우지 않는다.',
  rearmHint: '첫 운동 가이드 자동 표시가 켜져 있을 때 한 번 다시 보여준다.',
  previewHint: '가이드를 본다. 운동은 시작하지 않는다.',
  photo: (equipment: string) => `${equipment} 사진`,
} as const;

/* --------------------------------- 드릴: 훈련 목적별 --------------------------------- */

/**
 * 드릴의 훈련 목적마다 — 무엇을 익히나(FOCUS_POINT_DESC, 앱에서 이미 쓰는 문구) · 왜 · 시범에서 볼 장면 하나.
 * 목적 이름은 저장된 열쇠 그대로 받고 화면에는 앱 이름표(focusPointLabel)로 보인다.
 */
const DRILL_PURPOSE: Record<keyof typeof FOCUS_POINT_DESC, { why: string; observation: string }> = {
  드리프트: {
    why: '다리를 든 뒤 몸을 홈 쪽으로 옮겨 공에 실을 힘을 만든다.',
    observation: '다리를 든 높이에서 엉덩이가 먼저 홈 쪽으로 나가는지 본다.',
  },
  드롭: {
    why: '몸의 중심을 낮추며 앞쪽으로 이동해 골반이 회전할 준비를 한다.',
    observation: '내려갈 때 엉덩이가 뒤로 접히고 뒷무릎이 앞으로 쏠리지 않는지 본다.',
  },
  '상하체 분리': {
    why: '골반이 먼저 돌고 상체가 늦게 따라와 회전 힘을 키운다.',
    observation: '앞발이 닿을 때 골반은 돌고 가슴은 아직 옆을 보는지 본다.',
  },
  브레이크: {
    why: '앞발이 닿을 때 앞다리로 몸을 지탱해 앞으로 가던 힘을 회전으로 연결한다.',
    observation: '앞발이 닿은 뒤 앞무릎이 더 굽지 않고 버티는지 본다.',
  },
  '몸통 회전': {
    why: '골반에 이어 몸통을 돌려 하체에서 만든 힘을 팔로 전달한다.',
    observation: '앞다리가 버틴 뒤 몸통이 빠르게 돌아 나오는지 본다.',
  },
  스로잉: {
    why: '앞발이 닿을 때 팔이 올라와 있어 팔이 늦게 따라오지 않는다.',
    observation: '앞발이 닿는 순간 공을 든 손이 머리 높이까지 올라와 있는지 본다.',
  },
};

export function drillPurposeCopy(point: string | null | undefined): { label: string; what: string; why: string; observation: string } | null {
  if (!point || !Object.hasOwn(DRILL_PURPOSE, point)) return null;
  const key = point as keyof typeof DRILL_PURPOSE;
  return { label: focusPointLabel(key), what: `${FOCUS_POINT_DESC[key]}.`, ...DRILL_PURPOSE[key] };
}

/* ------------------------------- 운동: 동작 유형 · 분류별 ------------------------------- */

const MOVEMENT_COPY: Record<string, { what: string; why: string; observation: string }> = {
  힌지: {
    what: '고관절을 접었다 펴는 운동이다.',
    why: '엉덩이와 허벅지 뒤쪽 힘을 키운다.',
    observation: '접을 때 허리가 둥글게 말리지 않는지 본다.',
  },
  스쿼트: {
    what: '두 발로 무릎을 굽혔다 펴는 운동이다.',
    why: '두 다리로 땅을 미는 힘을 키운다.',
    observation: '앉을 때 무릎이 발끝 방향을 따라가는지 본다.',
  },
  런지: {
    what: '한 발에 무게를 싣고 무릎을 굽히는 운동이다.',
    why: '한 다리로 버티고 미는 힘을 키운다.',
    observation: '앞무릎이 안쪽으로 무너지지 않는지 본다.',
  },
  밀기: {
    what: '몸에서 밀어내는 운동이다.',
    why: '가슴과 어깨, 팔 뒤쪽 힘을 키운다.',
    observation: '밀 때 어깨가 귀 쪽으로 솟지 않는지 본다.',
  },
  당기기: {
    what: '몸 쪽으로 당기는 운동이다.',
    why: '등과 팔 앞쪽 힘을 키운다.',
    observation: '당길 때 어깨뼈가 먼저 모이는지 본다.',
  },
  회전: {
    what: '몸통을 돌리거나 돌아가지 않게 버티는 운동이다.',
    why: '몸통이 힘을 넘기고 버티는 힘을 키운다.',
    observation: '돌릴 때 골반과 몸통이 정한 순서로 움직이는지 본다.',
  },
  운반: {
    what: '무게를 들고 버티거나 걷는 운동이다.',
    why: '몸통과 손으로 버티는 힘을 키운다.',
    observation: '걸을 때 몸이 한쪽으로 기울지 않는지 본다.',
  },
  카프: {
    what: '발목으로 밀어내는 운동이다.',
    why: '종아리와 발목 힘을 키운다.',
    observation: '발뒤꿈치가 끝까지 올라가는지 본다.',
  },
  고립: {
    what: '한 근육만 따로 쓰는 보조 운동이다.',
    why: '한 근육의 힘을 따로 키운다.',
    observation: '다른 부위로 반동을 주지 않는지 본다.',
  },
};

const CATEGORY_COPY: Record<string, { what: string; why: string; observation: string }> = {
  워밍업: { what: '몸을 데우는 준비 운동이다.', why: '본운동 전에 관절과 근육을 깨운다.', observation: '동작 범위가 조금씩 커지는지 본다.' },
  모빌리티: { what: '관절이 움직이는 범위를 넓히는 운동이다.', why: '던지기와 운동에 필요한 움직임 범위를 만든다.', observation: '끝 범위에서 통증 없이 멈추는지 본다.' },
  파워: { what: '빠르게 힘을 내는 운동이다.', why: '짧은 시간에 큰 힘을 내는 능력을 키운다.', observation: '한 번마다 빠르고 깔끔하게 끝내는지 본다.' },
  코어: { what: '몸통을 버티는 운동이다.', why: '팔과 다리의 힘을 몸통이 이어 준다.', observation: '허리가 꺾이지 않고 자세를 지키는지 본다.' },
  암케어: { what: '어깨와 팔을 관리하는 운동이다.', why: '던지는 팔의 버티는 힘을 키운다.', observation: '가벼운 무게로 정확한 범위를 지키는지 본다.' },
  '회복 및 보강': { what: '회복과 보강을 위한 운동이다.', why: '부담을 낮추고 약한 곳을 채운다.', observation: '편안한 강도로 끝까지 하는지 본다.' },
  '하체 스트렝스': { what: '하체 근력 운동이다.', why: '다리와 엉덩이 힘을 키운다.', observation: '무릎과 발끝 방향이 맞는지 본다.' },
  '상체 스트렝스': { what: '상체 근력 운동이다.', why: '어깨와 등, 팔 힘을 키운다.', observation: '어깨가 앞으로 말리지 않는지 본다.' },
};

const FALLBACK = { what: '시범 영상의 동작을 따라 하는 운동이다.', why: '이 운동의 기본 동작을 익힌다.', observation: '시범과 같은 자세로 시작하고 끝나는지 본다.' };

/** 드릴이 아닌 운동 — 투구와 직접 잇는 기록이 없으면 그 운동 자체의 목적만 말한다(다른 투구 영상을 보이지 않는다) */
export function exercisePurposeCopy(movementPattern: string | null | undefined, category: string | null | undefined) {
  const own = <T,>(table: Record<string, T>, key: string | null | undefined) => (key && Object.hasOwn(table, key) ? table[key] : null);
  return own(MOVEMENT_COPY, movementPattern) ?? own(CATEGORY_COPY, category) ?? FALLBACK;
}

/* ------------------------------------ 강도 안내 ------------------------------------ */

export const INTENSITY_COPY = {
  effort: {
    text: '맨몸으로 하는 운동이다. 마지막 몇 번이 힘들지만 자세가 무너지지 않는 정도로 한다.',
    points: ['자세가 무너지면 그 세트를 멈춘다.', '통증이 생기면 멈춘다.'],
  },
  medicineBall: {
    text: '공을 빠르게 던질 수 있는 무게를 고른다. 공 크기만으로 무게를 정하지 않는다.',
    points: ['던지는 속도가 눈에 띄게 느려지면 더 가벼운 공으로 바꾼다.', '공에 적힌 무게를 확인한다.'],
  },
  band: {
    text: '정한 횟수를 끝까지 같은 속도로 할 수 있는 밴드를 고른다.',
    points: ['마지막 몇 번이 힘들지만 자세가 무너지지 않는 정도로 한다.', '밴드가 미끄러지지 않게 고정한다.'],
  },
  freeWeight: {
    text: '정한 횟수를 자세를 지키며 끝낼 수 있는 무게로 시작한다.',
    points: ['처음에는 가볍게 시작해 한 세트씩 올린다.', '통증이 생기면 무게를 내리거나 멈춘다.'],
  },
  machine: {
    text: '정한 횟수를 끝까지 조절하며 할 수 있는 칸으로 시작한다.',
    points: ['처음에는 가볍게 시작해 한 세트씩 올린다.', '통증이 생기면 무게를 내리거나 멈춘다.'],
  },
  youthOrPain: '성장기이거나 통증 · 재활 중이면 무게 수치를 내지 않는다. 코치와 정한 강도를 따른다.',
  numeric: '승인된 기준으로 계산한 시작 무게 구간이다.',
} as const;

/* ------------------------------------ 말투 검사 ------------------------------------ */

/**
 * 해요 · 합쇼체로 끝나는 문장을 찾는다(시험용). 끝 글자가 '요'인 평서문은 모두 걸린다(봐요 · 돼요 · 어려워요 · 그렇고요 …) —
 * 낱말이 '요'로 끝나는 이름씨(필요 · 중요 · 주요 · 개요 …)와 '?'로 끝나는 진짜 질문만 허용한다. '니다'로 끝나는 합쇼체도 걸린다.
 * 문장은 . ! ? 줄바꿈으로 나눈다. 끝맺음 없는 이름표(운동 시작 · 다음)는 그대로 통과한다.
 */
const YO_NOUNS = ['필요', '중요', '주요', '개요', '요요', '수요', '강요', '소요', '동요', '불필요', '사요'];
const FORMAL_END = /니다$/;

export function guideRegisterViolations(text: string): string[] {
  const out: string[] = [];
  const parts = text.split(/(?<=[.!?\n])/);
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    if (s.endsWith('?')) continue;
    const body = s.replace(/[.!…\s)\]'"’”]+$/u, '');
    if (FORMAL_END.test(body)) {
      out.push(s);
      continue;
    }
    if (!body.endsWith('요')) continue;
    const word = body.split(/[\s·,(]+/).pop() ?? '';
    if (!YO_NOUNS.some((n) => word === n || word.endsWith(n))) out.push(s);
  }
  return out;
}

/*
 * 가이드 안의 운동 영상 재생기(공용 ExerciseVideo) 글 — 평서문 · 짧은 이름표(r2). 다른 화면의 재생기 글은 그대로다
 * (native/src/workout/exercise-video-copy.ts 의 기본값). 이름표(다시 불러오기 · 오류 · 불러오는 중)는 공용 그대로 쓴다.
 */
export const GUIDE_PLAYER_COPY = {
  loadFailed: '영상을 불러올 수 없다.',
  playFailed: '영상을 재생할 수 없다.',
  youtubeLoadFailed: '영상을 불러올 수 없다.',
  youtubeNotReady: '영상을 불러올 수 없다.',
  tapToPlay: '눌러서 재생',
  offscreenHint: '화면에 보인 뒤 눌러서 재생',
} as const;

/** 유튜브 오류 번호 → 가이드 안 글(평서문). 공용 youtubeErrorText 와 같은 뜻 */
export function guideYoutubeErrorText(code: number): string {
  switch (code) {
    case 2:
      return '영상 정보를 읽을 수 없다.';
    case 5:
      return '이 기기에서 재생할 수 없는 영상이다.';
    case 100:
      return '영상이 삭제됐거나 비공개로 바뀌었다.';
    case 101:
    case 150:
      return '이 영상은 다른 화면에서 재생할 수 없다.';
    case 153:
      return '유튜브가 재생기를 확인할 수 없다. 다시 불러온다.';
    default:
      return '영상을 재생할 수 없다.';
  }
}
