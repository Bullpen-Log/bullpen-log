import { FOCUS_POINTS, focusLabel, focusPointLabel } from '@/lib/exercise-meta';
import { REPORT_ELEMENT_LABEL, type PitchReport } from '@/lib/pitch-3d/v2/report';
import { toDateKey } from '@/lib/pitch-stats';

export const termKey = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s·,.?!'"()]/g, '');

const terms = FOCUS_POINTS.map(key => ({
  key,
  report: focusLabel(key),
  mechanics: focusPointLabel(key),
  metric: REPORT_ELEMENT_LABEL[key],
}));

export function matchingMechanicsTerms(query: string, exact = false) {
  const q = termKey(query);
  return terms.filter(({ key, report, mechanics, metric }) =>
    [key, report, mechanics, metric].some(label => exact ? q === termKey(label) : q.includes(termKey(label)))
  );
}

export function coachReportLabel(key: string): string {
  const [term] = matchingMechanicsTerms(key, true);
  if (!term) return key;
  const { report, mechanics } = term;
  return report === mechanics ? report : `${mechanics}(3D 리포트: ${report})`;
}

export function selectedReportText(createdAt: string, items: PitchReport['items']): string {
  const captured = Number.isFinite(Date.parse(createdAt)) ? toDateKey(new Date(createdAt)) : '모름';
  const levels = { improve: '고칠 점', edge: '경계', fair: '보통', good: '좋아요' };
  const findings = items.flatMap(item =>
    item.status === 'note' || item.status === 'unsure' ? [] : [
      `${focusLabel(item.element)} · ${REPORT_ELEMENT_LABEL[item.element]} · ${levels[item.status]}`,
    ]
  );
  return [
    `선택한 3D 리포트(촬영일 ${captured}):`,
    ...(findings.length ? findings : ['판정한 요소 없음']),
    '이 리포트의 항목 이름과 판정을 그대로 사용한다. 판정 밖의 동작이나 수치는 추정하지 않는다.',
  ].join('\n');
}
