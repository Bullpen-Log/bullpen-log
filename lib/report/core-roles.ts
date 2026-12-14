import { HOLD } from '@/lib/report/isometric';
/** 일일 운동의 코어 조합. 근력 운동의 movementPattern 및 중량 비교 기준과 분리한다. */
type CoreRole =
  '항신전' | '항회전' | '항측굴' | '회전' | '대각선' | '굴곡' | '측굴' | '복합 안정화';
type Profile = {
  role: CoreRole;
  family: string;
  support?: boolean;
  armLoad?: boolean;
  action?: '밀기' | '당기기';
};
// prettier-ignore
export const coreProfiles = new Map<string, Profile>([
  [HOLD.pallof, { role: '항회전', family: '팔로프' }],
  [HOLD.side, { role: '항측굴', family: '사이드 플랭크', support: true }],
  [HOLD.suitcase, { role: '항측굴', family: '한 손 운반', armLoad: true }],
  ['402d7bab-a25f-40cf-be66-46999ea41b9f', { role: '항신전', family: '데드버그' }], // 데드버그
  ['8f82104d-90d5-4c29-bb1d-8b4cfaf286f3', { role: '항신전', family: '데드버그' }], // 짐볼 데드버그
  ['8644c10e-25d6-4fdb-9a33-823cb2156da9', { role: '항신전', family: '할로우 홀드' }], // 할로우 바디 홀드
  ['ecaad6f1-4b78-4ba0-b227-7bcc4e32c6c2', { role: '항신전', family: '짐볼 플랭크', support: true }], // 짐볼 플랭크
  ['93b96209-ce6a-4da5-8172-25d253693a60', { role: '항신전', family: '짐볼 플랭크', support: true }], // 짐볼 스터 더 팟
  ['afba1b8d-6eaf-43a9-a2e1-ccb213c2cad8', { role: '항신전', family: '누워 다리 지지' }], // 수파인 짐볼 레그 홀드
  ['47cae9ff-ba38-43a5-8881-4dc612a281e8', { role: '항신전', family: '데드버그' }], // 밴드 저항 데드버그
  ['fc48ffc5-75f2-470d-833d-36f9ed95df9e', { role: '항신전', family: '누워 다리 지지' }], // 밴드 저항 레그 드롭
  ['47178d3f-15ad-40d6-b008-7aafaa4cbfbd', { role: '항신전', family: '플랭크 전후 이동', support: true }], // 슬라이더 바디 소
  ['0232144b-af60-4465-9280-2c5b3ad5263f', { role: '항신전', family: '폴아웃', support: true }], // 닐링 TRX 폴아웃
  ['7c6c8872-8e17-4a08-a5d9-bfbcc9e7644e', { role: '항회전', family: '교차 지지', support: true }], // 베어 플랭크 숄더 탭
  ['321fafe4-e14e-41fe-b552-9fc5c0ab1e57', { role: '항회전', family: '팔로프' }], // 스탠딩 밴드 팔로프 프레스
  ['953f9d01-3669-485d-a607-259365c82f46', { role: '항회전', family: '팔로프' }], // 하프닐링 밴드 팔로프 프레스
  ['0fd78ce1-2c05-4792-b3a9-ddadd6d07f9f', { role: '항회전', family: '교차 지지', support: true }], // 플랭크 리치
  ['02b824b8-a0f8-4e3f-b1b9-61af56dd3afb', { role: '항회전', family: '박스 워크', support: true }], // 푸시업 포지션 박스 워크
  ['ba5c7451-33e5-4919-90d2-d159309bb5e5', { role: '항회전', family: '박스 워크', support: true, armLoad: true, action: '밀기' }], // 레터럴 박스 워크 + 푸시업
  ['4aefadde-f3f1-4bc8-a16d-083b2b214ead', { role: '항회전', family: '교차 지지', support: true }], // 베어 플랭크 원판 드래그
  ['269c7ca3-75ea-4739-9b05-60e60a1eeb5f', { role: '항회전', family: '네발 이동', support: true }], // 레터럴 베어크롤
  ['defb0222-1610-4012-82d5-6188c3c3695c', { role: '항회전', family: '교차 지지', support: true }], // 버드독
  ['fe4a2898-801a-45d6-b86d-37bbc834e3d4', { role: '항회전', family: '피겨 8', armLoad: true }], // 와이드 스탠스 케틀벨 피겨 8
  ['f1cf62e6-7815-44aa-a708-da1f2d8aa2c5', { role: '항회전', family: '팔로프' }], // 케이블 안티 로테이션 홀드
  ['1c178fe4-47c5-46e4-93a9-394bb74dbdee', { role: '항회전', family: '플랭크 로우', support: true, armLoad: true, action: '당기기' }], // 벤치 플랭크 싱글암 덤벨 로우
  ['63e89cd8-0465-4778-9826-81cd677c71cb', { role: '항회전', family: '플랭크 로우', support: true, armLoad: true, action: '당기기' }], // 플랭크 케이블 로우
  ['c875882f-fae9-4a20-9bb3-5ba8ba1ccc5f', { role: '항측굴', family: '사이드 플랭크', support: true }], // 고관절 외전 사이드 플랭크
  ['510db540-932d-4f2d-9db8-11a1bf16f6ef', { role: '항측굴', family: '한 손 운반', armLoad: true }], // 싱글암 파머스 캐리
  ['d620bd11-35e5-43b0-90e1-ad5f2c3bda54', { role: '항측굴', family: '사이드 플랭크', support: true }], // 밴드 사이드 플랭크
  ['967b69ac-e686-4f14-98f1-a7d8cf2c0e43', { role: '항측굴', family: '한 손 운반', armLoad: true }], // 수트케이스 캐리 마치
  ['2aaa0b30-eac7-45ac-bb7c-bbd83ca30688', { role: '항측굴', family: '한 손 운반', armLoad: true }], // 웨이터 캐리 마치
  ['9e7dad6e-d00d-4df8-b0d3-f6fda3bb6372', { role: '회전', family: '앉은 회전' }], // 메디신볼 러시안 트위스트
  ['3749cf55-0c72-4f9c-9ce7-22b6ca650b8e', { role: '회전', family: '선 회전', armLoad: true }], // 랜드마인 로테이션
  ['4d3da8de-425c-4ed5-bc53-523a55bd14c0', { role: '회전', family: '선 회전' }], // 케이블 와이드 스탠스 로테이션
  ['cd0cf6df-e3b5-4b6c-876e-5b56fabe21b0', { role: '회전', family: '선 회전' }], // TRX 로테이션
  ['e60efa7c-68ea-4083-9bca-2e992b13c6fe', { role: '대각선', family: '찹' }], // 케이블 찹
  ['4d9548c9-7ed0-4ddd-892c-00e1b301fa91', { role: '대각선', family: '리프트' }], // 케이블 리프트
  ['5a0d7683-6881-4060-896c-c67fe45afd52', { role: '대각선', family: '찹' }], // 하프닐링 케이블 찹
  ['571f18d2-a6ad-4781-b4fc-b9b61d0a1a2b', { role: '대각선', family: '리프트' }], // 스플릿 스탠스 케이블 리프트
  ['c382c1a9-30ce-4e09-9b43-ecdbb130ebc0', { role: '대각선', family: '리프트' }], // 싱글렉 케이블 리프트
  ['d07ee6f6-e726-472c-ab0a-21787614fb5e', { role: '대각선', family: '리프트' }], // 하프닐링 케이블 리프트
  ['2738872b-df7a-4092-85d7-a241338b054b', { role: '대각선', family: '찹' }], // 스플릿 스탠스 워터볼 찹
  ['4f0c9140-6247-4856-a8c6-9d3ccec7ef04', { role: '대각선', family: '찹' }], // 하프닐링 워터볼 찹
  ['5cb28bf9-6279-4f54-8438-1fb065551631', { role: '대각선', family: '찹' }], // 하프닐링 덤벨 찹
  ['e800e236-16f7-4552-aa69-cf6d26fe0521', { role: '복합 안정화', family: '겟업', support: true, armLoad: true }], // 터키쉬 겟업
  ['05494a2c-ca36-476f-b852-de745fa6148b', { role: '복합 안정화', family: '양손 운반', armLoad: true }], // 덤벨 파머스 캐리
  ['a2a91190-bcac-4132-a8e9-c66b662a0287', { role: '굴곡', family: '골반 말기', armLoad: true }], // 행잉 니 레이즈
  ['6f90c4fc-29d2-4d02-9062-51b99cc0bb3d', { role: '측굴', family: '몸통 기울이기' }], // 하프닐링 덤벨 래터럴 틸트
]);

type Move = { id: string; category: string; movementPattern?: string | null };
export type CoreDose = 'normal' | 'extra' | 'protect';

/** 두 세션에서 모두 근력 수행이 확인되고 코어 기록이 없을 때만 추가를 검토한다. */
export function missedCore(
  library: readonly Move[],
  ago?: ReadonlyMap<string, number>
): boolean {
  if (!ago) return false;
  const days = new Set<number>();
  for (const ex of library) {
    const n = ago.get(ex.id);
    if (n !== 0 && n !== 1) continue;
    if (ex.category === '코어') return false;
    if (ex.category.endsWith('스트렝스') && ex.movementPattern !== '보강') days.add(n);
  }
  return days.size === 2;
}

const staticRoles = new Set<CoreRole>(['항회전', '항신전', '항측굴']);
const rotates = (r: CoreRole) => r === '회전' || r === '대각선';

/** 이미 장비·경력·안전 검사를 통과한 후보 안에서만 선택. 이름으로 새 운동을 추정하지 않는다. */
export function coreAllowed(
  ex: Move,
  prior: readonly Move[],
  main: readonly Move[],
  focus?: string | null
) {
  const p = coreProfiles.get(ex.id);
  if (!p) return prior.length === 0;
  if (p.action && (focus === 'upperPull' || focus === 'upperPush')) return false;
  if (
    rotates(p.role) &&
    main.some((x) => x.category === '파워' && x.movementPattern === '회전')
  )
    return false;
  if (prior.length >= 2 && (!staticRoles.has(p.role) || p.armLoad)) return false;
  return prior.every((x) => {
    const q = coreProfiles.get(x.id);
    if (!q || q.role === p.role || q.family === p.family) return false;
    if (rotates(p.role) && rotates(q.role)) return false;
    if ((p.support || p.armLoad) && (q.support || q.armLoad)) return false;
    return true;
  });
}

export function corePriority(ex: Move): number {
  const p = coreProfiles.get(ex.id);
  if (!p) return 5;
  // 손이나 팔에 실리는 부하가 작은 안정화 운동부터 검토한다.
  if (staticRoles.has(p.role)) return p.armLoad ? 3 : p.support ? 1 : 0;
  return rotates(p.role) ? 2 : 4;
}

export function coreAllowedPower(core: readonly Move[]): boolean {
  return core.every((x) => {
    const p = coreProfiles.get(x.id);
    return p != null && !rotates(p.role);
  });
}
