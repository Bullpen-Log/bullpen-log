import { isLessonElement, lessonIssue, type LessonElementKey, type LessonIssueId } from '@/lib/mechanics/lesson-issues';
import type { LessonTarget } from '@/lib/mechanics/lesson-match';

/**
 * 투구 강의 과정 R1(PITCH-LESSON-01) — 21강의 차례 · 장 · 안정 키, 질문(고민 번호 · 동작)마다 먼저 볼 강의 하나, 강의를 본 뒤 해 볼 드릴. 순수 파일.
 *
 * - 여는 열쇠는 안정 키뿐이다(LectureKey · LessonIssueId · LessonElementKey · 드릴 UUID). 화면 글 · 차례 번호 · 장 번호 · 영상 주소로 열지 않는다.
 * - 강의의 여섯 장은 기존 여섯 동작(드리프트 · 드롭 …)과 다른 묶음이다. area 는 찾아보기용이고 여는 데 쓰지 않는다.
 * - 고민 글과 추천 후보의 원본은 lib/mechanics/lesson-issues.ts 그대로다. 여기는 그 번호만 옮겨 적는다.
 * - 강의 뒤 연습은 검수된 드릴(lesson-issues.ts 의 후보) 가운데 그 강의 주제를 다루는 것만, 셋 이하. 맞는 것이 없으면 비워 두고
 *   PRACTICE_MISSING 에 까닭을 적는다(일반 드릴 · 보류된 드릴로 채우지 않는다). 모든 연결은 검토용 제안이고 등급(status)을 단다.
 * - 드릴만 물었을 때의 강의(lectureOfDrill)는 그 드릴을 주제 그대로 이은 강의다 — 곁 목적으로만 이은 강의가 그 앞을 막지 않는다.
 *   주제 그대로 이은 강의가 없는 드릴은 곁 목적으로 이은 가장 앞 강의로 연다.
 */
export type LectureKey =
  | 'drift'
  | 'coil'
  | 'hip-hinge'
  | 'drop'
  | 'drive'
  | 'hand-break'
  | 'downswing'
  | 'scap-retraction'
  | 'arm-at-contact'
  | 'front-foot-contact'
  | 'pelvis-rotation'
  | 'hip-shoulder-separation'
  | 'block'
  | 'trunk-rotation'
  | 'layback'
  | 'arm-spiral'
  | 'glove-side'
  | 'arm-acceleration'
  | 'arm-slot'
  | 'forward-tilt'
  | 'arm-deceleration';
export type ChapterNo = 1 | 2 | 3 | 4 | 5 | 6;
export type Chapter = { no: ChapterNo; title: string };
export type Lecture = { key: LectureKey; order: number; chapter: ChapterNo; title: string; /** 찾아보기용 기존 동작 — 여는 데 쓰지 않는다 */ area: LessonElementKey };

export const COURSE_CHAPTERS: readonly Chapter[] = [
  { no: 1, title: '이니셜 무브' },
  { no: 2, title: '로딩 · 드라이브' },
  { no: 3, title: '암 액션(착지 전)' },
  { no: 4, title: '랜딩 · 골반 회전' },
  { no: 5, title: '로테이션 · 엑셀러레이션' },
  { no: 6, title: '릴리스 · 피니시' },
];

/** 추천 차례 1~21 — 차례는 권하는 순서일 뿐, 어느 강의든 처음부터 볼 수 있다 */
export const COURSE: readonly Lecture[] = [
  { key: 'drift', order: 1, chapter: 1, title: '드리프트', area: 'drift' },
  { key: 'coil', order: 2, chapter: 1, title: '코일', area: 'separation' },
  { key: 'hip-hinge', order: 3, chapter: 2, title: '힙 힌지', area: 'drop' },
  { key: 'drop', order: 4, chapter: 2, title: '드롭', area: 'drop' },
  { key: 'drive', order: 5, chapter: 2, title: '드라이브', area: 'drift' },
  { key: 'hand-break', order: 6, chapter: 3, title: '핸드브레이크', area: 'throwing' },
  { key: 'downswing', order: 7, chapter: 3, title: '다운스윙', area: 'throwing' },
  { key: 'scap-retraction', order: 8, chapter: 3, title: '스캡 리트랙션', area: 'throwing' },
  { key: 'arm-at-contact', order: 9, chapter: 3, title: '착지 때 팔 위치', area: 'throwing' },
  { key: 'front-foot-contact', order: 10, chapter: 4, title: '앞발 착지', area: 'brake' },
  { key: 'pelvis-rotation', order: 11, chapter: 4, title: '골반 회전', area: 'separation' },
  { key: 'hip-shoulder-separation', order: 12, chapter: 4, title: '힙숄더 세퍼레이션', area: 'separation' },
  { key: 'block', order: 13, chapter: 4, title: '블록', area: 'brake' },
  { key: 'trunk-rotation', order: 14, chapter: 5, title: '몸통 회전', area: 'rotation' },
  { key: 'layback', order: 15, chapter: 5, title: '레이백', area: 'throwing' },
  { key: 'arm-spiral', order: 16, chapter: 5, title: '암 스파이럴', area: 'throwing' },
  { key: 'glove-side', order: 17, chapter: 5, title: '글러브 쪽 고정', area: 'brake' },
  { key: 'arm-acceleration', order: 18, chapter: 5, title: '팔 가속', area: 'throwing' },
  { key: 'arm-slot', order: 19, chapter: 6, title: '암 슬롯', area: 'throwing' },
  { key: 'forward-tilt', order: 20, chapter: 6, title: '몸통 전방 기울기', area: 'rotation' },
  { key: 'arm-deceleration', order: 21, chapter: 6, title: '팔의 감속 궤적', area: 'throwing' },
];
export const COURSE_SIZE = COURSE.length;

/** 고민 번호 → 먼저 볼 강의 하나(R1 제안 표). 같은 강의가 여러 질문을 열 수 있다 */
export const ISSUE_LECTURE: Readonly<Record<LessonIssueId, LectureKey>> = {
  'opens-early': 'hip-shoulder-separation',
  'stuck-at-leg-lift': 'drift',
  'front-knee-bends': 'block',
  'arm-late': 'arm-at-contact',
  'jumps-off-rubber': 'drop',
  'throws-with-arm': 'drift',
  'bends-at-waist': 'forward-tilt',
  'pushes-ball': 'arm-acceleration',
  'effort-not-speed': 'arm-acceleration',
  'velocity-stuck': 'drift',
};
/** 고민 번호 없이 동작만 고른 질문의 기본 강의 — 고민 번호가 있으면 늘 그쪽이 먼저다 */
export const ELEMENT_LECTURE: Readonly<Record<LessonElementKey, LectureKey>> = {
  drift: 'drift',
  drop: 'drop',
  separation: 'hip-shoulder-separation',
  brake: 'block',
  rotation: 'trunk-rotation',
  throwing: 'arm-at-contact',
};

/** 강의를 먼저 보는 까닭 한 줄(짧은 해요체) — 질문마다 */
const ISSUE_WHY: Readonly<Record<LessonIssueId, string>> = {
  'opens-early': '골반이 먼저 돌고 가슴이 따라 열리는 순서를 먼저 봐요.',
  'stuck-at-leg-lift': '다리를 든 뒤 몸이 앞으로 나가는 흐름을 먼저 봐요.',
  'front-knee-bends': '앞발이 닿은 뒤 앞다리가 버티는 모습을 먼저 봐요.',
  'arm-late': '앞발이 닿을 때 팔이 있어야 할 자리를 먼저 봐요.',
  'jumps-off-rubber': '투구판에서 낮게 나가는 드롭 동작을 먼저 봐요.',
  'throws-with-arm': '하체가 먼저 나가는 첫 움직임을 먼저 봐요.',
  'bends-at-waist': '공을 놓을 때 몸통이 앞으로 기우는 방식을 먼저 봐요.',
  'pushes-ball': '팔이 빠르게 지나가는 가속 구간을 먼저 봐요.',
  'effort-not-speed': '힘이 팔 속도로 이어지는 가속 구간을 먼저 봐요.',
  'velocity-stuck': '하체가 먼저 나가는 첫 움직임부터 먼저 봐요.',
};
const ELEMENT_WHY: Readonly<Record<LessonElementKey, string>> = {
  drift: '다리를 든 뒤 몸이 앞으로 나가는 흐름을 먼저 봐요.',
  drop: '투구판에서 낮게 나가는 드롭 동작을 먼저 봐요.',
  separation: '골반이 먼저 돌고 가슴이 따라 열리는 순서를 먼저 봐요.',
  brake: '앞발이 닿은 뒤 앞다리가 버티는 모습을 먼저 봐요.',
  rotation: '골반 다음에 몸통이 도는 순서를 먼저 봐요.',
  throwing: '앞발이 닿을 때 팔이 있어야 할 자리를 먼저 봐요.',
};
const DRILL_WHY = '이 드릴을 다루는 강의를 먼저 봐요.';

/* ----------------------------- 강의 뒤 연습(검토용 제안) ----------------------------- */

/**
 * 강의와 드릴의 연결 하나 — R2 에서 21강 전체를 드릴의 적힌 목적 · 방법과 견줘 다시 보았다(근거는 docs/work-orders/PITCH-LESSON-01.md R2 표).
 * status: supported = 드릴의 첫 목적이나 처방 표가 강의 주제 그대로, plausible = 곁 목적이거나 같은 구간을 다룸(까닭에 한계를 적는다).
 * 낱말만 닮은 연결은 두지 않는다. 등급은 드릴만 물었을 때의 강의도 정한다(아래 DRILL_LECTURE) — 등급을 바꾸면 그 강의가 바뀔 수 있다.
 * 의학 판단이 아니라 저장소에 적힌 드릴 글과의 대조다.
 */
export type PracticeLink = { /** 드릴 번호(MechanicsGuide id) */ id: string; status: 'supported' | 'plausible'; /** 왜 이 강의와 잇는가 — 검토용 */ why: string };
/** 검수된 드릴 번호(lesson-issues.ts) — 이름은 읽기용, 셈은 번호로만. 번호가 검수 표에 있는지는 시험이 본다 */
const DRILL = {
  legLiftDrift: 'e3b9cb28-87c7-4ab1-a00c-41a6b23c4fca', // 레그 리프트 드리프트
  legLiftHinge: '22160a0e-cf2e-4a3e-b6ea-e4b23e997678', // 레그 리프트 드리프트 → 힌지
  bandLateralPush: 'a6827145-44c3-4e39-88c2-93bc4a834709', // 밴드 저항 레터럴 푸시 투 베이스
  darvish: '5a6fbe5b-f00d-43e8-99e2-ff0b8aab50c9', // 다르빗슈 드릴
  legLiftCounter: '58320c75-b59b-449a-a4d5-3b699f0300b4', // 레그 리프트 드리프트 → 힌지 + 반대회전 → 내회전
  switchFootHinge: '2ad4ef83-9b0e-42bd-be4e-c85f595500f4', // 스위치 풋 드롭 힌지 스로우
  hookEm: '6eaa7985-9438-4931-bf96-67431faa5e9c', // 훅엠 드릴
  kikuchi: '9f402f8a-972d-4fc9-844f-4505e5e85ddd', // 기쿠치 드릴
  depthDrop: 'b930a979-8476-498a-8637-f2549d4717dc', // 뎁스 드롭 힌지 스로우
  stretchSmall: '50ca932a-93cb-407a-bf94-49a0c8d00cfe', // 스트레치 스로우 (작은 공)
  rollIn: '658495ed-3a25-488a-aee5-2d5196fb5383', // 롤인 스로우
  stepBack: '54acde57-f93a-4012-a632-46221b7f23b8', // 스텝백 스로우 드릴
  figure8: 'f3bac9d9-7c0a-4fec-8849-686a12bcfe1b', // 8자 리듬 로커
  lasso: '3e951a99-8257-43cf-bfef-d3bcaf7221f8', // 라소 드릴
  hover: '12b48a71-9297-4f7b-8f6d-c6c2afb3f98d', // 호버 드릴
  lateralStick: '9a3a9beb-a841-4343-b8bd-1ef59f79ee1d', // 레터럴 힌지 바운드 + 정지
  separationStopGo: 'ca0e843a-be21-59bd-92a5-01690f2c2d14', // Hip-Shoulder Separation V2 (Stop & go)
  hipSwivel: '8efbb10e-b587-43ad-80df-e9ef58c113da', // 힙 스위블
  hipInternal: '48f8ce53-0dde-49b5-bfed-f5430dc3714d', // 핸드홀드 고관절 내회전
  hipTurn: '77737210-282f-5d00-b1e8-aeaa9d57deb7', // Hip rotation + turn
  stickSplit: '6d466ef3-e4c6-4004-aace-842079e6de43', // 막대 스플릿 스탠스 분리 회전
  splitThrow: '017e18f4-158d-49e6-bba2-2421d858dda7', // 스플릿 스탠스 스로우
  heldTke: 'd7c63f0b-ece8-4762-aed9-a6b989e9bae1', // 지지 홀드 TKE
  gloveBandBlock: '226f718a-a0e0-462c-ba5f-2a999a7fa045', // 글러브손 밴드 앞발 블로킹
  trunkBandBlock: '32b69bb3-f226-4cfc-ba55-0d8bfb5e2fb1', // 몸통 밴드 앞발 블로킹 섀도피칭
  kneelingSlam: '96b2bcd4-9307-4330-b915-7d2defa9ef27', // 회전 무릎 슬램
  pivotPickoff: 'ee8c11a8-3600-49d0-b183-9d78bf2a58ef', // 피벗 픽오프
  hingeHopSmall: 'e0ad14f2-4545-4d17-9c44-6211951aced9', // 힌지 홉 스로우 (작은 메디신볼)
  kneelingShortArm: 'e37e2dd4-416f-4f81-bb34-4f61fe5c3fa6', // 무릎 꿇고 짧은 팔 스로우
  leadLegChop: '8ec0f1b3-dd87-48f0-8a8a-442208243b5f', // 앞다리 찹 스로우 (큰 공)
  splitSlam: '24650c35-468c-4151-b68c-9579458b5452', // 스플릿 스탠스 슬램 (큰 공)
} as const;
/** 강의 주제 그대로 */
const direct = (id: string, why: string): PracticeLink => ({ id, status: 'supported', why });
/** 곁 목적 · 같은 구간 — 까닭에 한계를 적는다 */
const near = (id: string, why: string): PracticeLink => ({ id, status: 'plausible', why });

export const LECTURE_PRACTICE: Readonly<Record<LectureKey, readonly PracticeLink[]>> = {
  drift: [
    direct(DRILL.legLiftDrift, '1순위 목적이 드리프트, 다리를 들고 앞으로 나가는 동작 그대로'),
    direct(DRILL.legLiftHinge, '드리프트에 힌지를 잇는 다음 단계'),
    direct(DRILL.bandLateralPush, '드리프트 동작별 처방 후보, 옆으로 체중을 옮기는 저항 드릴'),
  ],
  coil: [
    direct(DRILL.darvish, '다리를 들며 무릎과 골반을 던지는 반대쪽으로 감아 닫는 동작 그대로'),
    near(DRILL.legLiftCounter, '감는 쪽이 골반이 아니라 상체(상체 반대회전)인 네 단계 연결 드릴'),
  ],
  'hip-hinge': [
    direct(DRILL.legLiftHinge, '드리프트 뒤 뒷다리 힌지 자세를 만드는 드릴'),
    direct(DRILL.switchFootHinge, '힌지 자세에서 높이를 낮추며 던지는 드릴'),
  ],
  drop: [
    direct(DRILL.hookEm, '1순위 목적이 드롭, 뒷다리를 굽혀 높이를 낮추는 동작'),
    direct(DRILL.kikuchi, '1순위 목적이 드롭, 다리를 들고 낮게 나가는 동작'),
    direct(DRILL.depthDrop, '1순위 목적이 드롭, 내려서 착지하는 높이 변화'),
  ],
  drive: [
    near(DRILL.stretchSmall, '1순위 목적은 체중 이동이지만 적힌 방법은 하체를 거의 쓰지 않는 기초 단계'),
    direct(DRILL.rollIn, '1순위 목적이 체중 이동, 뒷다리에서 앞으로 미는 동작'),
    direct(DRILL.stepBack, '1순위 목적이 체중 이동, 뒤로 딛었다 앞으로 나가는 동작'),
  ],
  'hand-break': [near(DRILL.figure8, '8자가 손을 모으는 자리를 지나가지만 목적은 팔 타이밍(손 가르기 전용 드릴은 없음)')],
  downswing: [near(DRILL.figure8, '손을 모으는 자리에서 내려 만들고 싶은 팔의 길을 그림(다운스윙 전용 드릴은 없음)')],
  'scap-retraction': [near(DRILL.pivotPickoff, '팔꿈치를 뒤로 보내 견갑을 당겨 두는 자리를 익힘(발을 디딘 채라 착지 전 타이밍은 아님)')],
  'arm-at-contact': [
    direct(DRILL.hover, '착지 시점에 팔 타이밍을 맞추는 드릴'),
    direct(DRILL.lasso, '1순위 목적이 팔 타이밍, 늦은 팔 처방의 첫 드릴'),
    direct(DRILL.figure8, '1순위 목적이 팔 타이밍, 늦은 팔 처방의 둘째 드릴'),
  ],
  'front-foot-contact': [
    direct(DRILL.lateralStick, '착지 순간에 멈춰 착지 안정을 익히는 드릴'),
    near(DRILL.separationStopGo, '착지 자세에서 멈췄다 잇지만 1순위 목적은 세퍼레이션'),
  ],
  'pelvis-rotation': [
    direct(DRILL.hipSwivel, '골반 안쪽 회전을 한 구간씩 연습'),
    direct(DRILL.hipInternal, '1순위 목적이 고관절 내회전'),
    near(DRILL.hipTurn, '골반을 짧게 돌린 뒤 가슴 회전을 더하는 차례 드릴(1순위 목적은 로테이션)'),
  ],
  'hip-shoulder-separation': [
    direct(DRILL.stickSplit, '가슴을 닫고 골반 먼저, 1순위 목적이 세퍼레이션'),
    direct(DRILL.splitThrow, '가슴을 닫고 골반 먼저, 1순위 목적이 세퍼레이션'),
    direct(DRILL.separationStopGo, '착지에서 멈춘 뒤 분리를 잇는 드릴'),
  ],
  block: [
    direct(DRILL.heldTke, '앞무릎을 펴서 버티는 힘'),
    direct(DRILL.gloveBandBlock, '1순위 목적이 블록, 앞다리 지지'),
    direct(DRILL.trunkBandBlock, '1순위 목적이 블록, 몸통 저항 속 앞다리 지지'),
  ],
  'trunk-rotation': [
    near(DRILL.kneelingSlam, '몸통을 돌리며 뒷무릎이 따라 넘어오는 동작(적힌 목적은 뒷무릎 떨구기)'),
    direct(DRILL.pivotPickoff, '1순위 목적이 로테이션, 골반 먼저 돌고 몸통과 팔이 따라 나옴'),
    near(DRILL.hingeHopSmall, '목적이 로테이션 하나(드릴 글은 최근에 고쳐 확인 중)'),
  ],
  layback: [],
  'arm-spiral': [],
  'glove-side': [near(DRILL.gloveBandBlock, '글러브 팔이 밴드를 버티지만 1순위 목적은 블록(글러브 팔 전용 드릴은 없음)')],
  'arm-acceleration': [
    near(DRILL.kneelingShortArm, '두 고민의 검수 후보, 적힌 목적은 짧은 팔 경로와 타이밍'),
    near(DRILL.pivotPickoff, '공을 밀어 던져요의 검수 후보, 적힌 목적은 로테이션 다음으로 팔 경로와 타이밍'),
  ],
  'arm-slot': [],
  'forward-tilt': [
    direct(DRILL.leadLegChop, '공을 놓을 때 몸통이 서 있음 처방의 기초 드릴, 앞다리 위 대각선으로 내림'),
    near(DRILL.splitSlam, '같은 처방의 기초 드릴, 적힌 목적은 앞다리 버티기 위에서 힘 쏟기'),
  ],
  'arm-deceleration': [],
};
/**
 * 맞는 드릴이 없어 비워 둔 강의 — 화면은 막지 않고 '아직 고르는 중'이라고 말한다. 검토 · 제작 요청 목록(R2 납품서에 자세히).
 * 보류 목록(lib/mechanics/hold.ts)에 있는 드릴은 레슨이 고르지 않으니 잇지 않는다 — 보류를 풀지는 콘텐츠 담당이 정한다.
 */
export const PRACTICE_MISSING: readonly { key: LectureKey; why: string }[] = [
  { key: 'layback', why: '주제가 맞는 텐 토즈 스로우는 보류 목록에 있음, 그 밖에 레이백이 목적인 드릴이 없음' },
  { key: 'arm-spiral', why: '팔 회전(스파이럴)을 목적이나 방법으로 적은 드릴이 없음' },
  { key: 'arm-slot', why: '팔 각도가 목적인 드릴이 없음(워터백 쓰리쿼터 회전은 미촬영이고 몸통 회전면 드릴)' },
  { key: 'arm-deceleration', why: '주제가 맞는 스플릿 스탠스 피니시 스로우는 보류 목록에 있음' },
];

/* ----------------------------- 찾기 ----------------------------- */

const BY_KEY = new Map<string, Lecture>(COURSE.map((l) => [l.key, l]));
export const isLectureKey = (key: unknown): key is LectureKey => typeof key === 'string' && BY_KEY.has(key);
export const lectureOf = (key: LectureKey): Lecture => BY_KEY.get(key)!;
export const chapterOf = (no: ChapterNo): Chapter => COURSE_CHAPTERS.find((c) => c.no === no)!;
/** '12강 힙숄더 세퍼레이션' */
export const lectureLabel = (l: Lecture) => `${l.order}강 ${l.title}`;

/** 질문이 먼저 볼 강의 — 고민 번호가 늘 이긴다. 모르는 번호는 null */
export function lectureOfTarget(t: LessonTarget): LectureKey | null {
  if (t.kind === 'issue') {
    const id = lessonIssue(t.id)?.id;
    return id ? ISSUE_LECTURE[id] : null;
  }
  return isLessonElement(t.key) ? ELEMENT_LECTURE[t.key] : null;
}
/** 질문을 먼저 볼 까닭 한 줄 */
export function gateWhy(t: LessonTarget | null): string {
  if (t?.kind === 'issue') {
    const id = lessonIssue(t.id)?.id;
    if (id) return ISSUE_WHY[id];
  }
  if (t?.kind === 'element' && isLessonElement(t.key)) return ELEMENT_WHY[t.key];
  return DRILL_WHY;
}

const DRILL_LECTURE = new Map<string, LectureKey>();
/* 주제 그대로 이은 강의(supported)가 먼저, 그런 강의가 없을 때만 곁 목적으로 이은 강의(plausible). 같은 등급이면 앞 강의 */
for (const status of ['supported', 'plausible'] as const) for (const l of COURSE) for (const p of LECTURE_PRACTICE[l.key]) if (p.status === status && !DRILL_LECTURE.has(p.id)) DRILL_LECTURE.set(p.id, l.key);
/**
 * 고민 없이 드릴만 물었을 때의 강의 — 그 드릴을 주제 그대로 이은 가장 앞 강의, 없으면 곁 목적으로 이은 가장 앞 강의. 어디에도 없으면 null(먼저 되묻는다).
 * 강의의 연습 목록(LECTURE_PRACTICE)은 이 표와 따로다 — 곁으로 이은 강의를 본 사람도 그 강의 화면에서는 이 드릴을 볼 수 있다.
 */
export const lectureOfDrill = (id: string): LectureKey | null => DRILL_LECTURE.get(id) ?? null;

/** 추천 차례로 아직 안 본 가장 앞 강의 */
export const recommendedNext = (done: (key: LectureKey) => boolean): Lecture | null => COURSE.find((l) => !done(l.key)) ?? null;

/* ----------------------------- 영상 판 ----------------------------- */

/**
 * 강의 영상의 이름 · 판 — 진도는 이 둘로 나눠 남는다. R1 은 모든 강의가 시험 영상 하나(demo, 'demo-r1')를 쓴다.
 * 정식 영상이 오면 그 강의만 { namespace: 'media', revision: <판> } 로 바꾼다(시험 영상 진도는 세지 않는다).
 */
export type CourseMedia = { namespace: 'demo' | 'media'; revision: string; demo: boolean };
export const DEMO_MEDIA: CourseMedia = { namespace: 'demo', revision: 'demo-r1', demo: true };
const MEDIA: Partial<Record<LectureKey, CourseMedia>> = {};
export const courseMedia = (key: LectureKey): CourseMedia => MEDIA[key] ?? DEMO_MEDIA;
