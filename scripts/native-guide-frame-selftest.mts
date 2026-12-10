/**
 * 첫 운동 가이드 카드 자리(FIRST-EXERCISE-GUIDE r1) — native/src/workout/guide/card-frame.ts.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-guide-frame-selftest.mts
 * 기기 화면 확인이 아니다 — 계산이 가운데 · 안전 영역 · 자판 · 좁은 폭 · 큰 글씨를 지키는지만 본다.
 */
import { guideCardFrame, GUIDE_CARD_MAX_WIDTH } from '../native/src/workout/guide/card-frame.ts';

let pass = 0;
let fail = 0;
const ok = (cond: boolean, name: string) => {
  if (cond) pass++;
  else {
    fail++;
    console.error('실패:', name);
  }
};
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/* 좁은 폰(iPhone SE 375×667, 안전 영역 20/0) — 가운데, 좁은 배치 */
{
  const f = guideCardFrame({ rootW: 375, rootH: 667, insetTop: 20, insetBottom: 0, keyboard: 0, cardH: 400, fontScale: 1 });
  ok(near(f.width, 351) && near(f.left, 12), '좁은 폰: 양옆 12');
  const top = 28;
  const bottom = 667 - 8;
  ok(near(f.top + 400 / 2, (top + bottom) / 2), '좁은 폰: 쓸 수 있는 높이의 가운데');
  ok(!f.roomy && f.narrow, '좁은 폰: 영상 위 · 글 아래, 좁은 탭');
}
/* 노치 폰(393×852, 59/34) — 위아래 안전 영역을 뺀 가운데 */
{
  const f = guideCardFrame({ rootW: 393, rootH: 852, insetTop: 59, insetBottom: 34, keyboard: 0, cardH: 500, fontScale: 1 });
  ok(near(f.top + 250, (67 + 818) / 2), '노치 폰: 안전 영역 가운데');
  ok(f.top >= 67 && f.top + 500 <= 818, '노치 폰: 안전 영역 안');
  /* 체크인 카드와 같은 규칙(~/shell/entry-card.tsx: 카드 폭 380 밑이면 좁은 탭) */
  ok(!f.roomy && f.narrow, '노치 폰: 체크인과 같은 좁은 탭(폭 369)');
}
/* 넓은 기기(아이패드 1024×768) — 넓은 배치, 최대 폭 */
{
  const f = guideCardFrame({ rootW: 1024, rootH: 768, insetTop: 24, insetBottom: 20, keyboard: 0, cardH: 420, fontScale: 1 });
  ok(near(f.width, GUIDE_CARD_MAX_WIDTH) && near(f.left, (1024 - GUIDE_CARD_MAX_WIDTH) / 2), '넓은 기기: 가운데 최대 폭');
  ok(f.roomy, '넓은 기기: 영상 왼쪽 · 글 오른쪽');
}
/* 넓은 기기 + 큰 글씨 — 쌓는 배치 */
{
  const f = guideCardFrame({ rootW: 1024, rootH: 768, insetTop: 24, insetBottom: 20, keyboard: 0, cardH: 420, fontScale: 1.6 });
  ok(!f.roomy, '큰 글씨: 영상 위 · 글 아래');
}
/* 카드가 쓸 수 있는 높이보다 크다(큰 글씨 · 낮은 화면) — 위에 붙고 높이를 넘지 않는다(박스만 굴러감, 단추 줄은 보임) */
{
  const f = guideCardFrame({ rootW: 375, rootH: 667, insetTop: 20, insetBottom: 0, keyboard: 0, cardH: 2000, fontScale: 2 });
  ok(near(f.top, 28) && near(f.maxHeight, 667 - 8 - 28), '넘치는 카드: 위에 붙고 높이 한도');
}
/* 자판 — 자판 위 공간의 위에 붙고, 높이는 자판 위까지 */
{
  const f = guideCardFrame({ rootW: 393, rootH: 852, insetTop: 59, insetBottom: 34, keyboard: 336, cardH: 600, fontScale: 1 });
  ok(near(f.top, 67), '자판: 위에 붙음');
  ok(near(f.top + f.maxHeight, 852 - 336 - 8), '자판: 자판 위에서 끝남');
}
/* 아직 안 잰 화면 · 잰 카드 높이 0 — 터지지 않는다 */
{
  const f = guideCardFrame({ rootW: 0, rootH: 0, insetTop: 0, insetBottom: 0, keyboard: 0, cardH: 0, fontScale: 1 });
  ok(f.width === 0 && f.maxHeight === 0 && !f.narrow && Number.isFinite(f.top), '빈 화면: 0 폭');
}
/* 가로 폰(852×393) — 넓지만 높이가 낮다: 가운데, 한도 안 */
{
  const f = guideCardFrame({ rootW: 852, rootH: 393, insetTop: 0, insetBottom: 21, keyboard: 0, cardH: 300, fontScale: 1 });
  ok(f.roomy && f.top >= 8 && f.top + Math.min(300, f.maxHeight) <= 393 - 21, '가로 폰: 넓은 배치, 안전 영역 안');
}

console.log(`가이드 카드 자리: ${pass} 통과 · ${fail} 실패`);
if (fail) process.exit(1);
