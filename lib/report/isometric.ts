// 운영 ExerciseVideo의 고정 ID. 같은 이름의 반복형, 순간적인 힘 발휘형과 구분한다.
export const HOLD = {
  wall: '8a5c937f-521d-4d55-a763-871ff062602a', // 싱글렉 월 프레스 아이소 홀드
  heel: 'dd3be8b8-a49e-42a4-9bbc-d869fc100da7', // 수파인 힐 프레스 아이소 홀드
  calf: '38217762-2f30-4106-bacc-18ab3ec40759', // 벤트니 카프 레이즈 아이소 홀드
  lat: '24c07360-a577-4038-9118-fffcc9976d24', // 밴드 스트레이트암 풀다운 아이소 홀드
  pallof: 'bd28e110-d312-4390-b10f-4da25dce22a5', // 스플릿 스탠스 밴드 팔로프 아이소 홀드
  push: 'b3711023-d5cc-4f9f-a084-e8c8feecf03d', // 푸시업 아이소 홀드
  split: 'dbb00ad5-1ebd-408f-8ed5-ff5ceb55acc7', // 스플릿 스쿼트 아이소 홀드
  lateral: '0bba0610-59d8-4472-b728-11616cc77ec4', // 레터럴 런지 아이소 홀드
  bridge: '414eefe6-627a-4b28-b9d0-3d87b9c533f5', // 롱 레버 햄스트링 브리지 아이소 홀드
  fly: 'b3e87cc4-d3f0-4da2-9d25-177255910338', // 밴드 체스트 플라이 아이소 홀드
  side: '92d6e589-7cbd-4b68-b236-ba485f65a5bf', // 사이드 플랭크
  suitcase: '149e66dc-cb1e-4406-a387-6610a20f0ae6', // 덤벨 수트케이스 아이소 홀드
} as const;

const all = new Set<string>(Object.values(HOLD));
export const isHold = (id: string) => all.has(id);
export const directOnly = (id: string) => id === HOLD.push || id === HOLD.fly;

// 직접 고른 운동의 준비물 안내에만 쓴다. 오늘 장비의 선택지와 자동 추천에서는 제외한다.
export const WALL = '벽';
export const HIGH_ANCHOR = '높은 밴드 고정점';
export const CHEST_ANCHOR = '가슴 높이 밴드 고정점';
