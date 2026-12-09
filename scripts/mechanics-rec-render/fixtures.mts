/** Shared fixtures for the r2 render checks — built with the real assessment, focus view and progression code. */
const REPO = process.env.REPO!;
const { assessMechanicsSession, focusView, freshState } = await import(REPO + '/lib/mechanics/program.ts');
const { groupDrills, drillPurposeViews } = await import(REPO + '/lib/mechanics/drills.ts');
const { newProgression } = await import(REPO + '/lib/mechanics/progression.ts');
const { REPORT_CRITERIA } = await import(REPO + '/lib/pitch-3d/v2/report-policy.ts');
const { levelSession } = await import(REPO + '/lib/mechanics/levels.ts');
const _d = new Date(); export const TODAY = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`;
const guide = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id, title, category: '무브먼트 패턴 드릴', description: '', videoPath: `library/${id}.mp4`, thumbPath: null, source: 'OWN', referenceVideoId: null,
  aspectRatio: null, focusPoints: ['드리프트'], equipment: ['맨몸'], stage: '기초', sortOrder: 0, createdAt: '', hiddenAt: null, ...over,
});
export const rotRx = { element: '몸통 회전', key: 'rot', fault: 'trunk.upright', level: 'edge', slots: 1, cue: '목표 신호', target: null,
  weeks: [{ week: 1, label: '1주', stage: '기초', drills: [{ title: 'Rotation Drill', thumbUrl: null, dose: '' }] }] };
const rotLarge = guide('rot-large', 'Rotation Drill (큰 메디신볼)', { category: '메디신볼 드릴', focusPoints: ['몸통 회전'], equipment: ['큰 메디신볼'] });
const band = guide('rot-band', 'Band Rotation', { focusPoints: ['몸통 회전'], equipment: ['밴드'] });
const base = levelSession('intro', 0)!.titles.map((t: string, i: number) => guide(`base-${i}`, t, { focusPoints: [['스로잉', '브레이크', '드리프트'][i]] }));
export const drills = groupDrills([rotLarge, band, ...base]);
export const pair = { id: 'pair-rot', fault: 'trunk.upright', purpose: '몸통 회전', stage: '기초', sourceVariantIds: ['rot-large'], alternativeVariantId: 'rot-band', reviewedOn: '2026-12-09', reviewer: 'fixture' };
export function focusWith(evidence: unknown[] = []) {
  return { jobId: null, startedOn: '2026-12-01', reportId: 'r', done: 0, rx: [rotRx], criteria: REPORT_CRITERIA, progression: { ...newProgression('rot', [rotRx], () => '기초'), evidence } };
}
const byVariant = new Map(drillPurposeViews(drills).flatMap((d: { variants: { id: string }[] }) => d.variants.map((v) => [v.id, d] as const)));
export function build({ owned, reviewed = [], accepted = [], level = 'intro', withFocus = true, evidence = [] as unknown[], program: over = {} as Record<string, unknown> }: {
  owned: string[]; reviewed?: unknown[]; accepted?: string[]; level?: string | null; withFocus?: boolean; evidence?: unknown[]; program?: Record<string, unknown>;
}) {
  const f = withFocus ? focusWith(evidence) : null;
  const state = { ...freshState(level), focus: f };
  const a = assessMechanicsSession({ drills, state, owned: new Set(owned), reviewed, accepted: new Set(accepted) });
  const session = a.items.map((i: { guideId: string }) => {
    const d = byVariant.get(i.guideId)!;
    const variant = (d as { variants: { id: string }[] }).variants.find((v) => v.id === i.guideId)!;
    return { ...i, variant, alternatives: [{ title: (d as { title: string }).title, guideId: i.guideId, variants: (d as { variants: object[] }).variants.map((v) => ({ ...v, owned: true })) }] };
  });
  const program = {
    history: [], blockers: a.missing.map((m: { title: string; reason: string; need: string[] }) => `${m.title}: ${m.reason === 'gear' ? '장비 확인 필요' + (m.need.length ? ' · ' + m.need.join(', ') : '') : '필수 드릴 확인 필요'}`),
    omissions: a.missing, canFinalize: false, equipment: owned, planKey: 'k', level, index: 0, week: 1, day: 1, total: 12, sessionsDone: 0, finishedToday: false,
    advice: null, films: [], focus: f ? focusView(f, TODAY) : null, lastFinish: null, activeAttempt: false, ...over,
  };
  return { program, session, missing: a.missing };
}
