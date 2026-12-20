/**
 * 시험 전용(COACH-UX-135 R2 첨부) — scripts/coach-ux135-db-selftest.mts 만 쓴다. 운영 코드는 바꾸지 않는다.
 * 3D 리포트는 DB 가 아니라 저장소 파일이라 PGlite 시험에서 못 만든다. 저장소에 기대는 두 읽기만 감싸서 시험이 값을 줄 수 있게 한다:
 * - '@/lib/coach/selected-record' selectedRecord: globalThis.__labReports[id] 가 있으면 그 글(또는 'too-old'), 없으면 실제 함수
 * - '@/lib/coach/records' coachRecordsOf: globalThis.__latestLab 이 있으면 그 '최근 3D 리포트'를 lab 칸에, 없으면 실제 값 그대로
 * 감싼 모듈은 실제 파일을 file: 주소로 불러 나머지 이름을 그대로 내보낸다(전역 값이 없으면 실제와 같다).
 */
const real = (p) => new URL(`../${p}`, import.meta.url).href;
const WRAP = {
  '@/lib/coach/report-compare-load': `
import * as R from ${JSON.stringify(real('lib/coach/report-compare-load.ts'))};
export const compareLatestReports = async (u) => globalThis.__labCompare ?? R.compareLatestReports(u);
`,
  '@/lib/coach/selected-record': `
import * as R from ${JSON.stringify(real('lib/coach/selected-record.ts'))};
export * from ${JSON.stringify(real('lib/coach/selected-record.ts'))};
export async function selectedRecord(user, source, week, ...args) {
  const fake = globalThis.__labReports;
  if (fake && source && typeof source === 'object' && source.kind === 'report' && Object.hasOwn(fake, source.id)) return fake[source.id];
  return R.selectedRecord(user, source, week, ...args);
}
`,
  '@/lib/coach/records': `
import * as R from ${JSON.stringify(real('lib/coach/records.ts'))};
export * from ${JSON.stringify(real('lib/coach/records.ts'))};
export async function coachRecordsOf(...a) {
  const r = await R.coachRecordsOf(...a);
  return globalThis.__latestLab ? { ...r, lab: globalThis.__latestLab } : r;
}
`,
};
export async function resolve(specifier, context, next) {
  if (Object.hasOwn(WRAP, specifier) && !String(context.parentURL ?? '').startsWith('data:')) return { url: 'data:text/javascript,' + encodeURIComponent(WRAP[specifier]), shortCircuit: true };
  return next(specifier, context);
}
