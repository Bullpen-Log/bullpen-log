/**
 * 첫 운동 가이드 전용 문구. 화면 안내와 접근성 힌트는 해요체, 운동 설명은 합니다체로 쓴다.
 * 버튼과 제목은 짧게 둔다. 원본 운동·드릴 설명과 다른 화면의 재생기 문구는 공유하지 않는다.
 */
import { focusPointLabel, type FOCUS_POINTS } from '@/lib/exercise-meta';
import { INTENSITY_FOOTNOTE } from '@/lib/workout/guide/contract';

export const GUIDE_LABELS = {
  stepWhat: '어떤 운동인가요?',
  stepWhy: '이 운동을 하는 이유',
  autoDisplay: '첫 운동 가이드 자동 표시',
  autoHint: '이 기기에서 처음 하는 운동과 드릴의 목적을 보여 줘요.',
  autoOffHint: '처음 하는 운동도 바로 시작해요. 가이드는 상세 화면에서 볼 수 있어요.',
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
  settingsHint: '숨긴 가이드를 보거나 한 번 더 자동으로 표시할 수 있어요.',
  settingsTitle: '가이드 다시 보기',
  settingsEmpty: '숨긴 가이드가 없어요.',
  settingsLoading: '불러오는 중',
  play: '영상 재생',
  pause: '영상 일시정지',
  rateNormal: '정상 속도',
  rateHalf: '절반 속도',
  observation: '확인할 장면',
  footnote: INTENSITY_FOOTNOTE,
  useWeight: '이 무게 사용',
  reference: '기준 무게',
  referenceHistory: '내 기록',
  referenceManual: '직접 입력',
  offeredWeights: '쓸 수 있는 무게',
  noOfferedWeight: '이 범위에서 사용할 수 있는 무게가 없어요.',
  kindExercise: '운동',
  kindDrill: '드릴',
  tabWhat: '운동',
  tabWhy: '목적',
  tabIntensity: '강도',
} as const;

export const GUIDE_MESSAGES = {
  hideSaved: '이 운동의 자동 가이드를 숨겼어요.',
  rearmSaved: '자동 표시가 켜져 있으면 한 번 더 보여 줘요.',
  /* 재전송한 숨김 · 다시 표시가 그 사이 다른 기기의 반대 설정에 졌다 — 저장됐다고 하지 않는다 */
  rearmedElsewhere: '다른 기기에서 이 가이드를 다시 자동으로 표시하도록 설정했어요.',
  hiddenElsewhere: '다른 기기에서 이 운동의 자동 가이드를 숨겼어요.',
  saveFailed: '가이드 설정을 저장하지 못했어요.',
  saveOffline: '인터넷에 연결되지 않아 가이드 설정을 저장하지 못했어요.',
  listFailed: '가이드 설정을 불러오지 못했어요.',
  storeUnavailable: '지금은 가이드 설정을 사용할 수 없어요.',
  mediaFailed: '영상을 불러오지 못했어요.',
  mediaMissing: '시범 영상이 없어요. 설명을 보면서 진행해 주세요.',
  clipMissing: '승인된 구간 영상이 없어요. 설명에 나온 장면은 시범 영상에서 확인해 주세요.',
  photoMissing: '장비 사진이 없어요.',
  reduceMotion: '동작 줄이기가 켜져 있어 영상을 일시정지했어요.',
  thirdPartyPlayer: '유튜브 재생기 안의 문구와 버튼은 유튜브에서 정해요.',
  invalidInput: '숫자를 다시 확인해 주세요.',
  staleReference: '오래된 기록이에요. 직접 확인해 주세요.',
  unitMismatch: '단위가 달라서 계산할 수 없어요.',
} as const;

export const GUIDE_A11Y = {
  card: (title: string) => `${title} 가이드`,
  rank: (order: number, purpose: string) => `${order}순위 · ${purpose}`,
  step: (index: number, total: number, title: string) => `${total}단계 중 ${index}단계, ${title}`,
  media: (title: string) => `${title} 시범 영상, 소리 없음`,
  clip: (label: string, rateText: string, rep: number) => `${label} 구간 영상, ${rateText}, ${rep}번째 반복`,
  clipPaused: (label: string) => `${label} 구간 영상, 멈춤`,
  closeHint: '가이드를 닫고 이전 화면으로 돌아가요.',
  startHint: '가이드를 닫고 운동을 시작해요.',
  hideHint: '이 운동의 가이드가 자동으로 표시되지 않아요.',
  rearmHint: '첫 운동 가이드 자동 표시가 켜져 있으면 이 가이드를 한 번 더 보여 줘요.',
  previewHint: '가이드만 열려요. 운동은 시작하지 않아요.',
  photo: (equipment: string) => `${equipment} 사진`,
} as const;

/* --------------------------------- 드릴: 훈련 목적별 --------------------------------- */

/**
 * 관리자용 FOCUS_POINT_DESC는 그대로 두고 첫 운동 가이드에만 정중한 설명을 쓴다.
 * 목적 이름은 저장된 열쇠 그대로 받고 화면에는 앱 이름표(focusPointLabel)로 보인다.
 */
const DRILL_PURPOSE: Record<(typeof FOCUS_POINTS)[number], { what: string; why: string; observation: string }> = {
  드리프트: {
    what: '다리를 들고 홈 쪽으로 나가는 힘을 만듭니다.',
    why: '다리를 든 뒤 몸을 홈 쪽으로 옮겨 공에 실을 힘을 만듭니다.',
    observation: '다리를 든 높이에서 엉덩이가 먼저 홈 쪽으로 나가는지 확인합니다.',
  },
  드롭: {
    what: '엉덩이를 접어 뒷다리에 힘을 싣습니다.',
    why: '몸의 중심을 낮추며 앞쪽으로 이동해 골반이 회전할 준비를 합니다.',
    observation: '내려갈 때 엉덩이가 뒤로 접히고 뒷무릎이 앞으로 쏠리지 않는지 확인합니다.',
  },
  '상하체 분리': {
    what: '골반이 먼저 돌고 상체는 늦게 따라옵니다.',
    why: '골반이 먼저 돌고 상체가 뒤따르면서 회전하는 힘을 키웁니다.',
    observation: '앞발이 닿을 때 골반은 돌고 가슴은 아직 옆을 보는지 확인합니다.',
  },
  브레이크: {
    what: '앞다리로 땅을 딛고 버티며 몸을 멈춥니다.',
    why: '앞발이 닿을 때 앞다리로 몸을 지탱해 앞으로 가던 힘을 회전으로 연결합니다.',
    observation: '앞발이 닿은 뒤 앞무릎이 더 굽지 않고 버티는지 확인합니다.',
  },
  '몸통 회전': {
    what: '몸을 멈출 때 생긴 힘을 몸통 회전으로 팔에 전달합니다.',
    why: '골반에 이어 몸통을 돌려 하체에서 만든 힘을 팔로 전달합니다.',
    observation: '앞다리가 버틴 뒤 몸통이 빠르게 돌아 나오는지 확인합니다.',
  },
  스로잉: {
    what: '앞발이 닿을 때 팔이 다 올라와 있도록 합니다.',
    why: '팔이 뒤늦게 따라오지 않도록 앞발이 닿을 때 팔이 이미 올라와 있도록 합니다.',
    observation: '앞발이 닿는 순간 공을 든 손이 머리 높이까지 올라와 있는지 확인합니다.',
  },
};

export function drillPurposeCopy(point: string | null | undefined): { label: string; what: string; why: string; observation: string } | null {
  if (!point || !Object.hasOwn(DRILL_PURPOSE, point)) return null;
  const key = point as keyof typeof DRILL_PURPOSE;
  return { label: focusPointLabel(key), ...DRILL_PURPOSE[key] };
}

/* ------------------------------- 운동: 동작 유형 · 분류별 ------------------------------- */

const MOVEMENT_COPY: Record<string, { what: string; why: string; observation: string }> = {
  힌지: {
    what: '고관절을 접었다 펴는 운동입니다.',
    why: '엉덩이와 허벅지 뒤쪽 힘을 키웁니다.',
    observation: '접을 때 허리가 둥글게 말리지 않는지 확인합니다.',
  },
  스쿼트: {
    what: '두 발을 딛고 무릎을 굽혔다 펴는 운동입니다.',
    why: '두 다리로 땅을 미는 힘을 키웁니다.',
    observation: '앉을 때 무릎이 발끝 방향을 따라가는지 확인합니다.',
  },
  런지: {
    what: '한 발에 무게를 싣고 무릎을 굽히는 운동입니다.',
    why: '한 다리로 버티고 미는 힘을 키웁니다.',
    observation: '앞무릎이 안쪽으로 무너지지 않는지 확인합니다.',
  },
  밀기: {
    what: '몸에서 밀어내는 운동입니다.',
    why: '가슴과 어깨, 팔 뒤쪽 힘을 키웁니다.',
    observation: '밀 때 어깨가 귀 쪽으로 솟지 않는지 확인합니다.',
  },
  당기기: {
    what: '몸 쪽으로 당기는 운동입니다.',
    why: '등과 팔 앞쪽 힘을 키웁니다.',
    observation: '당길 때 어깨뼈가 먼저 모이는지 확인합니다.',
  },
  회전: {
    what: '몸통을 돌리거나 돌아가지 않게 버티는 운동입니다.',
    why: '몸통으로 힘을 전달하고 버티는 능력을 키웁니다.',
    observation: '돌릴 때 골반과 몸통이 정한 순서로 움직이는지 확인합니다.',
  },
  운반: {
    what: '무게를 들고 버티거나 걷는 운동입니다.',
    why: '몸통과 손으로 버티는 힘을 키웁니다.',
    observation: '걸을 때 몸이 한쪽으로 기울지 않는지 확인합니다.',
  },
  카프: {
    what: '발목으로 밀어내는 운동입니다.',
    why: '종아리와 발목 힘을 키웁니다.',
    observation: '발뒤꿈치가 끝까지 올라가는지 확인합니다.',
  },
  고립: {
    what: '한 근육만 따로 쓰는 보조 운동입니다.',
    why: '한 근육의 힘을 따로 키웁니다.',
    observation: '다른 부위로 반동을 주지 않는지 확인합니다.',
  },
};

const CATEGORY_COPY: Record<string, { what: string; why: string; observation: string }> = {
  워밍업: { what: '몸을 데우는 준비 운동입니다.', why: '본운동 전에 관절과 근육을 깨웁니다.', observation: '동작 범위가 조금씩 커지는지 확인합니다.' },
  모빌리티: { what: '관절이 움직이는 범위를 넓히는 운동입니다.', why: '던지기와 운동에 필요한 움직임 범위를 만듭니다.', observation: '동작 범위 끝에서 통증 없이 멈추는지 확인합니다.' },
  파워: { what: '빠르게 힘을 내는 운동입니다.', why: '짧은 시간에 큰 힘을 내는 능력을 키웁니다.', observation: '매번 동작을 빠르고 정확하게 마치는지 확인합니다.' },
  코어: { what: '몸통을 버티는 운동입니다.', why: '몸통을 통해 팔과 다리의 힘을 연결합니다.', observation: '허리가 꺾이지 않고 자세를 지키는지 확인합니다.' },
  암케어: { what: '어깨와 팔을 관리하는 운동입니다.', why: '던지는 팔의 버티는 힘을 키웁니다.', observation: '가벼운 무게로 정확한 범위를 지키는지 확인합니다.' },
  '회복 및 보강': { what: '회복과 보강을 위한 운동입니다.', why: '부담을 줄이고 약한 부위를 보강합니다.', observation: '편안한 강도로 끝까지 하는지 확인합니다.' },
  '하체 스트렝스': { what: '하체 근력 운동입니다.', why: '다리와 엉덩이 힘을 키웁니다.', observation: '무릎과 발끝 방향이 맞는지 확인합니다.' },
  '상체 스트렝스': { what: '상체 근력 운동입니다.', why: '어깨와 등, 팔 힘을 키웁니다.', observation: '어깨가 앞으로 말리지 않는지 확인합니다.' },
};

const FALLBACK = { what: '시범 영상의 동작을 따라 하는 운동입니다.', why: '이 운동의 기본 동작을 익힙니다.', observation: '시범과 같은 자세로 시작하고 끝나는지 확인합니다.' };

/** 드릴이 아닌 운동 — 투구와 직접 잇는 기록이 없으면 그 운동 자체의 목적만 말한다(다른 투구 영상을 보이지 않는다) */
export function exercisePurposeCopy(movementPattern: string | null | undefined, category: string | null | undefined) {
  const own = <T,>(table: Record<string, T>, key: string | null | undefined) => (key && Object.hasOwn(table, key) ? table[key] : null);
  return own(MOVEMENT_COPY, movementPattern) ?? own(CATEGORY_COPY, category) ?? FALLBACK;
}

/* ------------------------------------ 강도 안내 ------------------------------------ */

export const INTENSITY_COPY = {
  effort: {
    text: '맨몸으로 하는 운동입니다. 마지막 몇 번이 힘들지만 자세가 무너지지 않는 정도로 합니다.',
    points: ['자세가 무너지면 그 세트를 멈춥니다.', '통증이 생기면 멈춥니다.'],
  },
  medicineBall: {
    text: '공을 빠르게 던질 수 있는 무게를 고릅니다. 공 크기만으로 무게를 정하지 않습니다.',
    points: ['던지는 속도가 눈에 띄게 느려지면 더 가벼운 공으로 바꿉니다.', '공에 적힌 무게를 확인합니다.'],
  },
  band: {
    text: '정한 횟수를 끝까지 같은 속도로 할 수 있는 밴드를 고릅니다.',
    points: ['마지막 몇 번이 힘들지만 자세가 무너지지 않는 정도로 합니다.', '밴드가 미끄러지지 않게 고정합니다.'],
  },
  freeWeight: {
    text: '자세를 유지하며 정한 횟수를 마칠 수 있는 무게로 시작합니다.',
    points: ['처음에는 가볍게 시작해 한 세트씩 무게를 올립니다.', '통증이 생기면 무게를 내리거나 멈춥니다.'],
  },
  machine: {
    text: '정한 횟수만큼 동작을 끝까지 조절할 수 있는 무게 칸에서 시작합니다.',
    points: ['처음에는 가볍게 시작해 한 세트씩 무게를 올립니다.', '통증이 생기면 무게를 내리거나 멈춥니다.'],
  },
  youthOrPain: '성장기이거나 통증이 있거나 재활 중이라면 무게를 숫자로 안내하지 않습니다. 코치와 정한 강도를 따릅니다.',
  numeric: '승인된 기준에 따라 계산한 시작 무게 범위입니다.',
} as const;

/* ------------------------------------ 말투 검사 ------------------------------------ */

/** 화면 안내는 해요체, 운동 설명은 합니다체. 여러 역할을 함께 읽는 음성 안내에는 이름표도 섞인다. */
export function guideRegisterViolations(text: string, role: 'ui' | 'exercise' | 'label' | 'mixed' = 'mixed'): string[] {
  // 소수점은 문장 경계가 아니다. 마침표 뒤 띄어쓰기가 빠져도 앞 문장을 검사한다.
  const parts = text.replace(/([!?！？。]|\.(?!\d))/gu, '$1\n').split('\n');
  return parts.map((part) => part.trim()).filter((part) => {
    if (!part) return false;
    const body = part.replace(/[.!?！？。…]+$/u, '');
    // '아니다'도 '니다'로 끝난다. '합니다·봅니다·있습니다'의 ㅂ 받침까지 확인한다.
    const formal = body.endsWith('니다') && (body.charCodeAt(body.length - 3) - 0xac00) % 28 === 17;
    const polite = body.endsWith('요') && !/(?:^|\s)(?:필요|중요|주요|개요|소요|불필요|요요)$/u.test(body);
    if (role === 'exercise') return !formal || !part.endsWith('.');
    if (role === 'ui') return !polite;
    if (role === 'label') return polite || body.endsWith('다') || /[.?!]$/u.test(part);
    return body.endsWith('다') && !formal;
  });
}

/*
 * 가이드 안의 운동 영상 재생기(공용 ExerciseVideo) 안내. 다른 화면의 재생기 글은 그대로다
 * (native/src/workout/exercise-video-copy.ts 의 기본값). 이름표(다시 불러오기 · 오류 · 불러오는 중)는 공용 그대로 쓴다.
 */
export const GUIDE_PLAYER_COPY = {
  loadFailed: '영상을 불러오지 못했어요.',
  playFailed: '영상을 재생할 수 없어요.',
  youtubeLoadFailed: '영상을 불러오지 못했어요.',
  youtubeNotReady: '영상을 불러오지 못했어요.',
  tapToPlay: '눌러서 재생',
  offscreenHint: '화면에 보인 뒤 눌러서 재생',
} as const;

/** 유튜브 오류 번호 → 가이드 안 안내. 공용 youtubeErrorText 와 같은 뜻 */
export function guideYoutubeErrorText(code: number): string {
  switch (code) {
    case 2:
      return '영상 정보를 읽을 수 없어요.';
    case 5:
      return '이 기기에서는 이 영상을 재생할 수 없어요.';
    case 100:
      return '영상이 삭제됐거나 비공개로 바뀌었어요.';
    case 101:
    case 150:
      return '이 영상은 다른 화면에서 재생할 수 없어요.';
    case 153:
      return '유튜브에서 재생기를 확인할 수 없어요. 다시 불러와 주세요.';
    default:
      return '영상을 재생할 수 없어요.';
  }
}
