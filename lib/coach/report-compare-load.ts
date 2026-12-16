import 'server-only';
import { captureDayOf } from '@/lib/coach/lookback';
import { listOwnLabAnalyses, loadLabMetaRaw } from '@/lib/pitch-lab';
import { loadPreviousComparison } from '@/lib/pitch-lab-compare';
import type { PreviousComparison } from '@/lib/pitch-3d/v2/compare-view';

/** 내 가장 최근 분석과 바로 앞 분석(COACH-V2-5000-R2) — 리포트 화면과 같은 읽기(소유권 · 원본 지문 확인)를 쓰고, 찍은 날만 더 읽는다 */
export async function compareLatestReports(user: { id: string; role: string | null | undefined; birthDate?: Date | null; heightCm?: number | null }): Promise<{ latest: { reportId: string; capturedOn: string | null } | null; previous: string | null; comparison: PreviousComparison | null }> {
  const [top] = await listOwnLabAnalyses(user.id);
  if (!top) return { latest: null, previous: null, comparison: null };
  const comparison = await loadPreviousComparison({ id: user.id, role: user.role ?? 'USER', birthDate: user.birthDate, heightCm: user.heightCm }, top.reportId);
  const day = async (id: string) => captureDayOf(await loadLabMetaRaw(user.id, id));
  return { latest: { reportId: top.reportId, capturedOn: await day(top.reportId) }, previous: comparison ? await day(comparison.reportId) : null, comparison };
}
