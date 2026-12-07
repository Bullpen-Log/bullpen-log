/**
 * 코치 대화 묶음(스레드)의 순수 규칙 시험 — 제목 · 기록 꼬리표 · 번호 검사.
 * 설계: docs/superpowers/specs/2026-12-07-coach-conversations-design.md 6-1.
 * 실행: npm run coach-thread:test
 */
import {
  AUTO_TITLE_LEN,
  THREAD_LIST_MAX,
  THREAD_LOAD,
  THREAD_TITLE_MAX,
  cleanTitle,
  isUuid,
  nudgeTitle,
  readSource,
  sourceKey,
  titleFromText,
} from '@/lib/coach/thread-rules';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, why = '') => (ok ? pass++ : fails.push(`${name}${why ? ` — ${why}` : ''}`));

// 상수 — 설계 값 그대로
check('title max 40', THREAD_TITLE_MAX === 40);
check('auto title 24', AUTO_TITLE_LEN === 24);
check('list max 200', THREAD_LIST_MAX === 200);
check('thread load 40', THREAD_LOAD === 40);

// 자동 제목: 첫 줄 · 빈칸 정리 · 24자 + …
check('title first line', titleFromText('  요즘\n나 어때?  ') === '요즘', titleFromText('  요즘\n나 어때?  '));
check('title collapses spaces', titleFromText('오늘   불펜   어땠어') === '오늘 불펜 어땠어');
const thirty = '가'.repeat(30);
check('title cut 24 + …', titleFromText(thirty) === `${'가'.repeat(24)}…`, titleFromText(thirty));
check('title exactly 24 no …', titleFromText('가'.repeat(24)) === '가'.repeat(24));
check('title empty → 새 대화', titleFromText('   \n  ') === '새 대화');
check('title skips blank first lines', titleFromText('\n\n  두번째 줄\n') === '두번째 줄');

// 사용자 제목: 1~40자, 문자열만, 제어 문자 안 됨
check('clean trims', cleanTitle('  a  ') === 'a');
check('clean empty null', cleanTitle('') === null && cleanTitle('   ') === null);
check('clean 40 ok', cleanTitle('나'.repeat(40)) === '나'.repeat(40));
check('clean 41 null', cleanTitle('나'.repeat(41)) === null);
check('clean non-string null', cleanTitle(5) === null && cleanTitle(null) === null && cleanTitle({}) === null);
check('clean control null', cleanTitle('a\u0000b') === null && cleanTitle('줄\n바꿈') === null);

// 기록 꼬리표
check('source report ok', JSON.stringify(readSource({ kind: 'report', id: 'x', jobId: 'j1' })) === JSON.stringify({ kind: 'report', id: 'x', jobId: 'j1' }));
check('source velocity ok', JSON.stringify(readSource({ kind: 'velocity', id: 's1' })) === JSON.stringify({ kind: 'velocity', id: 's1' }));
check('source bad kind', readSource({ kind: 'other', id: 'x' }) === null);
check('source missing id', readSource({ kind: 'week' }) === null && readSource({ kind: 'week', id: '' }) === null);
check('source long id', readSource({ kind: 'week', id: 'x'.repeat(101) }) === null);
check('source bad jobId', readSource({ kind: 'report', id: 'x', jobId: 5 }) === null && readSource({ kind: 'report', id: 'x', jobId: 'j'.repeat(101) }) === null);
check('source non-object', readSource(null) === null && readSource('report') === null);
check('source drops extra keys', JSON.stringify(readSource({ kind: 'week', id: 'w', label: '몰래' })) === JSON.stringify({ kind: 'week', id: 'w' }));

check('key differs by jobId', sourceKey({ kind: 'report', id: 'x', jobId: 'j1' }) !== sourceKey({ kind: 'report', id: 'x', jobId: 'j2' }));
check('key shape', sourceKey({ kind: 'velocity', id: 's1' }) === 'velocity:s1:');
check('key null', sourceKey(null) === null);

// 번호
check('uuid ok', isUuid('2f6c1c2e-8b9a-4d3e-9f10-1a2b3c4d5e6f'));
check('uuid not', !isUuid('not') && !isUuid(5) && !isUuid('2f6c1c2e-8b9a-4d3e-9f10-1a2b3c4d5e6'));

// 코치가 먼저 연 대화 제목
check('nudge title short', nudgeTitle('어깨 어때요?') === '코치가 먼저 · 어깨 어때요?', nudgeTitle('어깨 어때요?'));
check('nudge title cut 16', nudgeTitle('가'.repeat(20)) === `코치가 먼저 · ${'가'.repeat(16)}…`, nudgeTitle('가'.repeat(20)));
check('nudge title first line', nudgeTitle('첫 줄\n둘째') === '코치가 먼저 · 첫 줄');

if (fails.length) {
  console.error(`coach-thread: ${pass} passed, ${fails.length} failed`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`coach-thread: ${pass} passed`);
