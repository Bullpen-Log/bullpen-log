import assert from 'node:assert/strict';
import { orderedFocus, focusPriority } from '../lib/mechanics/focus-priority.ts';
import { drillPicksFor, drillPurposeViews, groupDrills, type MechanicsDrillView } from '../lib/mechanics/drills.ts';
import type { CachedGuide } from '../lib/library-cache.ts';
import { assessMechanicsSession, buildLevelSession, buildProgramSession, focusView, freshState, type ProgramDrill } from '../lib/mechanics/program.ts';
import * as summaryModule from '../lib/mechanics/recommendation-summary.ts';
import { PHASE_TEXT, SUMMARY_DRILLS, nextSkillStep, recommendationSummary, sessionPhase } from '../lib/mechanics/recommendation-summary.ts';
import { REVIEWED_ALTERNATIVES, type ReviewedAlternative } from '../lib/mechanics/reviewed-alternatives.ts';
import { resolveDrillPick, variantPicksFor } from '../lib/mechanics/drills.ts';
import { foldSession, slotDone, type ProgramFocus } from '../lib/mechanics/program.ts';
import { SKILL_PAIN_REASON, type SkillEvidence, type SkillProgression } from '../lib/mechanics/progression.ts';
import { readFileSync } from 'node:fs';
import { newProgression } from '../lib/mechanics/progression.ts';
import { reportDrillsOf, type ElementRx } from '../lib/pitch-3d/v2/report.ts';
import { REPORT_CRITERIA } from '../lib/pitch-3d/v2/report-policy.ts';
import { levelSession, mechanicsLevel } from '../lib/mechanics/levels.ts';
import { focusPointLabel } from '../lib/exercise-meta.ts';
import { josa } from '../lib/korean.ts';
const allowed = ['드리프트', '드롭', '상하체 분리', '브레이크', '몸통 회전', '스로잉'];
assert.deepEqual(orderedFocus(['몸통 회전', '드롭', '드리프트', '상하체 분리', '브레이크', '스로잉'], allowed), ['몸통 회전', '드롭', '드리프트', '상하체 분리', '브레이크', '스로잉']);
assert.deepEqual(orderedFocus(['드롭', 'unknown', '드롭', '스로잉'], allowed), ['드롭', '스로잉']);
assert.deepEqual(orderedFocus([], allowed), []);
assert.equal(focusPriority(['드롭', '몸통 회전', '드리프트'], ['드리프트']), 2);
assert.equal(focusPriority(['드롭'], ['스로잉']), Infinity);
assert.equal(focusPriority(['드롭', '몸통 회전'], ['몸통 회전', '드롭']), 0);
const fixture = (title: string, focusPoints: string[], stage = '기초'): MechanicsDrillView => ({ title, focusPoints, stage, variants: [] });
const picks = drillPicksFor([
  fixture('third', ['드롭', '몸통 회전', '드리프트']),
  fixture('second', ['드롭', '드리프트']),
  fixture('first', ['드리프트']),
  fixture('unrelated', ['스로잉']),
], '드리프트');
assert.deepEqual(picks.items.map((item) => item.title), ['first', 'second', 'third']);
assert.equal(picks.count, 3);
assert.deepEqual(drillPicksFor([fixture('advanced', ['드리프트'], '통합'), fixture('basic', ['드롭', '드리프트'])], '드리프트').items.map((item) => item.title), ['basic', 'advanced']);
assert.deepEqual(drillPicksFor([fixture('no-arm-purpose', ['몸통 회전', '드리프트'])], '스로잉'), { count: 0, items: [] });
const sessionTitles = levelSession('intro', 0)!.titles;
const sessionPurposes = ['스로잉', '브레이크', '드리프트'];
const sessionDrills: ProgramDrill[] = sessionTitles.map((title, index) => ({
  title, focusPoints: [sessionPurposes[index]], stage: '기초',
  variants: [{ id: `seam-${index}`, category: '무브먼트 패턴 드릴', tool: '맨몸', equipment: ['맨몸'] }],
}));
const built = buildLevelSession({ drills: sessionDrills, level: 'intro', index: 0, owned: null });
const assessed = assessMechanicsSession({ drills: sessionDrills, state: freshState('intro'), owned: null });
assert.deepEqual(assessed.items.map((item) => item.guideId), built.map((item) => item.guideId));
assert.deepEqual(assessed.items.map((item) => item.element), ['드리프트', '브레이크', '스로잉']);
assert.deepEqual(assessed.missing, []);
assert.ok(assessed.items.every((item) => item.required));
const unavailable = sessionDrills.map((drill, index) => index === 1 ? { ...drill, variants: [{ ...drill.variants[0], equipment: ['메디신볼'] }] } : drill);
const limited = assessMechanicsSession({ drills: unavailable, state: freshState('intro'), owned: new Set(['맨몸']) });
assert.deepEqual(limited.items.map((item) => item.element), ['드리프트', '스로잉']);
assert.ok(limited.missing.some((item) => item.title === sessionTitles[1] && item.reason === 'gear'));
const absent = assessMechanicsSession({ drills: sessionDrills.slice(1), state: freshState('intro'), owned: null });
assert.ok(absent.missing.some((item) => item.title === sessionTitles[0] && item.reason === 'library'));
const guide = (id: string, title: string): CachedGuide => ({
  id, title, category: '메디신볼 드릴', description: '', videoPath: null, thumbPath: null,
  source: 'REFERENCE', referenceVideoId: null, aspectRatio: null, focusPoints: ['드롭', '몸통 회전'],
  equipment: ['메디신볼'], stage: '통합', sortOrder: 0, createdAt: '', hiddenAt: null,
});
const families = groupDrills([
  guide('large', '힌지 드라이브 스로우 (큰 메디신볼)'),
  guide('small', '힌지 드라이브 스로우 (작은 메디신볼)'),
]);
assert.equal(families.length, 1);
assert.deepEqual(families[0].variants.map((variant) => [variant.id, variant.tool]), [['small', '작은 메디신볼'], ['large', '큰 메디신볼']]);
assert.deepEqual(groupDrills([guide('legacy', '힌지 드라이브 스로우 (큰 공)')])[0].variants.map((variant) => variant.tool), ['큰 메디신볼']);
// The reviewed small/large videos differ. Neither input order may leak the large video's purpose to the small one.
const small = { ...guide('small', '힌지 드라이브 스로우 (작은 메디신볼)'), equipment: ['작은 메디신볼'] };
const large = { ...guide('large', '힌지 드라이브 스로우 (큰 메디신볼)'), equipment: ['큰 메디신볼'], focusPoints: ['드롭', '몸통 회전', '상하체 분리'] };
const title = '힌지 드라이브 스로우';
const rx: ElementRx = { element: '상하체 분리', key: 'sep', fault: 'sep.openAtPlant', level: 'improve', slots: 1, cue: 'fixture', target: null,
  weeks: [{ week: 1, label: '1주', stage: '통합', drills: [{ title, thumbUrl: null, dose: '' }] }] };
const focus = { jobId: null, startedOn: '2026-11-17', reportId: 'fixture', done: 0, rx: [rx], criteria: REPORT_CRITERIA };
for (const rows of [[small, large], [large, small]]) {
  const grouped = groupDrills(rows);
  assert.deepEqual(grouped[0].focusPoints, small.focusPoints); // deterministic default, never union
  assert.deepEqual(grouped[0].variants.map((v) => [v.id, v.focusPoints, v.stage]), [
    ['small', small.focusPoints, '통합'], ['large', large.focusPoints, '통합'],
  ]);
  assert.equal(drillPicksFor(grouped, '상하체 분리').count, 1);
  const exact = drillPurposeViews(grouped).filter((d) => d.focusPoints.includes('상하체 분리'));
  assert.deepEqual(exact.flatMap((d) => d.variants.map((v) => v.id)), ['large']);
  assert.deepEqual(reportDrillsOf(grouped).map((d) => d.focusPoints), [small.focusPoints, large.focusPoints]);
  const state = { ...freshState('intro'), focus };
  const all = buildProgramSession({ drills: grouped, state, owned: null }).filter((i) => i.rx);
  assert.deepEqual(all.map((i) => [i.guideId, i.rx?.element, i.stage]), [['large', '상하체 분리', '통합']]);
  assert.deepEqual(buildProgramSession({ drills: grouped, state, owned: new Set(['작은 메디신볼']) }).filter((i) => i.rx), []);
  assert.deepEqual(buildProgramSession({ drills: grouped, state, owned: new Set(['큰 메디신볼']) }).filter((i) => i.rx).map((i) => i.guideId), ['large']);
  const skill = { ...state, focus: { ...focus, progression: newProgression('fixture', [rx], () => '통합') } };
  const blocked = assessMechanicsSession({ drills: grouped, state: skill, owned: new Set(['작은 메디신볼']) });
  assert.deepEqual(blocked.items.filter((i) => i.rx), []);
  assert.ok(blocked.missing.some((m) => m.title === title && m.reason === 'gear' && m.need.includes('큰 메디신볼')));
  const ready = assessMechanicsSession({ drills: grouped, state: skill, owned: new Set(['큰 메디신볼']) });
  assert.deepEqual(ready.items.filter((i) => i.rx).map((i) => [i.guideId, i.stage]), [['large', '통합']]);
  assert.deepEqual(ready.missing, []);
  // Same purpose, different priorities: preserve each order and pick the most specific owned video.
  const ranked = groupDrills([{ ...small, focusPoints: ['상하체 분리', '드롭'] }, large]);
  assert.deepEqual(buildProgramSession({ drills: ranked, state, owned: null }).filter((i) => i.rx).map((i) => i.guideId), ['small']);
  assert.deepEqual(buildProgramSession({ drills: ranked, state, owned: new Set(['큰 메디신볼']) }).filter((i) => i.rx).map((i) => i.guideId), ['large']);
  // An easy variant must not lend its stage to a harder one, even with identical purposes.
  const stages = groupDrills([{ ...small, stage: '기초', focusPoints: large.focusPoints }, large]);
  const basicRx: ElementRx = { ...rx, weeks: [{ ...rx.weeks[0], stage: '기초' }] };
  const basicState = { ...state, focus: { ...focus, rx: [basicRx] } };
  assert.deepEqual(buildProgramSession({ drills: stages, state: basicState, owned: new Set(['큰 메디신볼']) }).filter((i) => i.rx), []);
  assert.deepEqual(buildProgramSession({ drills: stages, state: basicState, owned: new Set(['작은 메디신볼']) }).filter((i) => i.rx).map((i) => [i.guideId, i.stage]), [['small', '기초']]);
  assert.equal(drillPicksFor(stages, '상하체 분리').items[0].stage, '기초');
  const noRecipe: ElementRx = { ...rx, weeks: [{ ...rx.weeks[0], drills: [] }] };
  const combined = groupDrills([{ ...small, focusPoints: ['드롭'] }, large]);
  const combinedState = { ...state, focus: { ...focus, criteria: null, rx: [{ ...noRecipe, element: '드롭' as const }, noRecipe] } };
  assert.deepEqual(buildProgramSession({ drills: combined, state: combinedState, owned: null }).filter((i) => i.rx).map((i) => i.guideId), ['large']);
  assert.deepEqual(buildProgramSession({ drills: combined, state: combinedState, owned: new Set(['작은 메디신볼']) }).filter((i) => i.rx), []);
}
// Fixed-level sessions must enforce level stages independently from prescription tags.
const introTitle = sessionTitles[0];
const hardSmall = { ...small, id: 'small-hard', title: `${introTitle} (작은 메디신볼)`, stage: '통합', focusPoints: ['드리프트'] };
const basicLarge = { ...large, id: 'large-basic', title: `${introTitle} (큰 메디신볼)`, stage: '기초', focusPoints: ['드리프트'] };
for (const rows of [[hardSmall, basicLarge], [basicLarge, hardSmall]]) {
  const intro = [...groupDrills(rows), ...sessionDrills.slice(1)];
  for (const owned of [null, new Set(['큰 메디신볼']), new Set(['작은 메디신볼', '큰 메디신볼'])]) {
    const built = buildLevelSession({ drills: intro, level: 'intro', index: 0, owned });
    const checked = assessMechanicsSession({ drills: intro, state: freshState('intro'), owned });
    assert.equal(built.find((i) => i.title === introTitle)?.guideId, 'large-basic');
    assert.ok(checked.items.every((i) => i.stage === '기초'));
    assert.deepEqual(checked.items.map((i) => i.guideId), built.map((i) => i.guideId));
    assert.deepEqual(checked.missing, []);
  }
  const owned = new Set(['작은 메디신볼']);
  const blockedBuild = buildLevelSession({ drills: intro, level: 'intro', index: 0, owned });
  const blocked = assessMechanicsSession({ drills: intro, state: freshState('intro'), owned });
  assert.ok(!blockedBuild.some((i) => i.title === introTitle));
  assert.ok(!blocked.items.some((i) => i.title === introTitle));
  assert.deepEqual(blocked.missing, [{ title: introTitle, reason: 'gear', need: ['큰 메디신볼'] }]);
  assert.deepEqual(blocked.items.map((i) => i.guideId), blockedBuild.map((i) => i.guideId));
}
const wrongStageOnly = [...groupDrills([hardSmall]), ...sessionDrills.slice(1)];
const noEligible = assessMechanicsSession({ drills: wrongStageOnly, state: freshState('intro'), owned: null });
assert.ok(!noEligible.items.some((i) => i.title === introTitle));
assert.deepEqual(noEligible.missing, [{ title: introTitle, reason: 'recipe', need: [] }]);
const unknownStage = [...groupDrills([{ ...hardSmall, stage: null }]), ...sessionDrills.slice(1)];
assert.deepEqual(assessMechanicsSession({ drills: unknownStage, state: freshState('intro'), owned: null }).missing, [{ title: introTitle, reason: 'recipe', need: [] }]);

// ------------------------------------------------------------------------------------------------
// MECHANICS-REC-CHRISTMAS r2 — summary linkage, reviewed alternatives, variant identity, next step.
// ------------------------------------------------------------------------------------------------
const TODAY = '2026-12-09';
const L = (e: string) => focusPointLabel(e);
const ROT = '몸통 회전';
const rotRx: ElementRx = { element: ROT, key: 'rot', fault: 'trunk.upright', level: 'edge', slots: 1, cue: 'fixture', target: null,
  weeks: [{ week: 1, label: '1주', stage: '기초', drills: [{ title: 'Rotation Drill', thumbUrl: null, dose: '' }] }] };
const withMedia = (g: CachedGuide, path = `library/${g.id}.mp4`): CachedGuide => ({ ...g, videoPath: path, source: 'OWN' });
const rotLarge = withMedia({ ...guide('rot-large', 'Rotation Drill (큰 메디신볼)'), focusPoints: [ROT], stage: '기초', equipment: ['큰 메디신볼'] });
const rotFocus = (progression?: SkillProgression, extra: Partial<ProgramFocus> = {}): ProgramFocus =>
  ({ jobId: null, startedOn: '2026-12-01', reportId: 'fixture', done: 0, rx: [rotRx], criteria: REPORT_CRITERIA, ...(progression ? { progression } : {}), ...extra });
const rotState = (extra: Partial<ProgramFocus> = {}) => ({ ...freshState('intro'), focus: rotFocus(newProgression('rot', [rotRx], () => '기초'), extra) });

// 1. Summary linkage — the r1 independent-review reproduction (gear-blocked rotation slot, three unweighted optional drills).
{
  const drills = [...groupDrills([rotLarge]), ...sessionDrills];
  const state = rotState();
  const fv = focusView(state.focus, TODAY);
  const blocked = assessMechanicsSession({ drills, state, owned: new Set() });
  assert.equal(blocked.items.length, 3, 'three optional intro drills stay in the session');
  assert.ok(blocked.items.every((i) => i.required === false && !i.skill));
  assert.deepEqual(blocked.missing, [{ title: 'Rotation Drill', need: ['큰 메디신볼'], reason: 'gear', element: ROT, fault: 'trunk.upright', stage: '기초', alternative: null }]);
  const s = recommendationSummary({ focus: fv, level: 'intro', items: blocked.items, omissions: blocked.missing, phase: 'current' })!;
  assert.equal(s.kind, 'general', 'optional drills are not presented as the rotation prescription');
  assert.equal(s.focusLabel, '일반 드릴');
  assert.equal(s.reason, `큰 메디신볼이 없어 오늘은 ${L(ROT)} 드릴을 건너뛰어요.`);
  assert.equal(s.reason, '큰 메디신볼이 없어 오늘은 로테이션 드릴을 건너뛰어요.', 'approved copy');
  assert.ok(!s.reason.includes('3D 분석'), 'no 3D claim over general drills');
  assert.deepEqual(s.drills.map((d) => d.guideId), blocked.items.slice(0, 3).map((i) => i.guideId));
  assert.equal(s.more, 0);
  // Same fixture with the equipment owned: the focus drill is linked through its prescription fault, not by element name.
  const ready = assessMechanicsSession({ drills, state, owned: new Set(['큰 메디신볼']) });
  const linked = recommendationSummary({ focus: fv, level: 'intro', items: ready.items, omissions: ready.missing, phase: 'current' })!;
  assert.equal(linked.kind, 'focus');
  assert.equal(linked.focusLabel, L(ROT));
  assert.equal(linked.reason, `3D 분석에서 ${L(ROT)}${josa(L(ROT), '이/가')} 경계로 나왔어요.`);
  assert.deepEqual(linked.drills.map((d) => d.guideId), ['rot-large']);
  assert.equal(linked.more, ready.items.length - 1, 'remainder counts every other session drill shown below');
  // An unrelated drill whose element happens to be the same is not proof of the prescription link.
  const nameOnly = [{ guideId: 'x', title: 'Other rotation drill', element: ROT }];
  assert.equal(recommendationSummary({ focus: fv, level: 'intro', items: nameOnly, phase: 'current' })!.kind, 'general');
  // Health fold: the linked drill is folded; the open drills are explicitly general.
  const folded = recommendationSummary({ focus: fv, level: 'intro', items: blocked.items, folded: ready.items.filter((i) => i.skill), phase: 'current' })!;
  assert.equal(folded.kind, 'general');
  assert.equal(folded.reason, `오늘은 몸 상태에 맞춰 ${L(ROT)} 드릴을 접어 두었어요.`);
  // Legacy prescription: rx slot tags link; untagged items (ambiguous legacy data) stay general training.
  const legacy = focusView(rotFocus(undefined, { criteria: null }), TODAY);
  const tagged = [{ guideId: 't', title: 'Tagged', element: ROT, rx: { element: ROT } }, { guideId: 'u', title: 'Untagged', element: '드리프트', rx: null }];
  const legacyLinked = recommendationSummary({ focus: legacy, level: 'intro', items: tagged, phase: 'current' })!;
  assert.deepEqual([legacyLinked.kind, legacyLinked.drills.map((d) => d.guideId), legacyLinked.more], ['focus', ['t'], 1]);
  const ambiguous = recommendationSummary({ focus: legacy, level: 'intro', items: tagged.slice(1), phase: 'current' })!;
  assert.deepEqual([ambiguous.kind, ambiguous.focusLabel, ambiguous.reason], ['general', '일반 드릴', mechanicsLevel('intro').line]);
  // Zero / one / more than three and the level path.
  const item = (n: number, element: string) => ({ guideId: `g${n}`, title: `drill ${n}`, element });
  assert.equal(recommendationSummary({ focus: null, level: 'intro', items: [], phase: 'current' }), null);
  assert.equal(recommendationSummary({ focus: null, level: null, items: [item(1, '드리프트')], phase: 'current' }), null);
  const one = recommendationSummary({ focus: null, level: 'intro', items: [item(1, '드리프트')], phase: 'current' })!;
  assert.deepEqual([one.kind, one.eyebrow, one.focusLabel, one.reason, one.more], ['general', '오늘 훈련', L('드리프트'), mechanicsLevel('intro').line, 0]);
  const five = ['브레이크', '드리프트', '브레이크', '드롭', '스로잉'].map((e, i) => item(i + 1, e));
  const capped = recommendationSummary({ focus: null, level: 'beginner', items: five, phase: 'next' })!;
  assert.equal(SUMMARY_DRILLS, 3);
  assert.deepEqual(capped.drills.map((d) => d.guideId), ['g1', 'g2', 'g3']);
  assert.equal(capped.more, 2);
  assert.equal(capped.eyebrow, PHASE_TEXT.next);
  assert.equal(capped.focusLabel, [L('브레이크'), L('드리프트')].join(' · '));
  assert.equal(recommendationSummary({ focus: null, level: 'intro', items: five.slice(0, 3), phase: 'current' })!.more, 0);
  // Current vs upcoming: a session awaiting completion confirmation or already opened is current.
  assert.equal(sessionPhase({ finishedToday: false, canFinalize: false, activeAttempt: false }), 'current');
  assert.equal(sessionPhase({ finishedToday: true, canFinalize: false, activeAttempt: false }), 'next');
  assert.equal(sessionPhase({ finishedToday: true, canFinalize: true, activeAttempt: true }), 'current');
  assert.equal(sessionPhase({ finishedToday: true, canFinalize: false, activeAttempt: true }), 'current');
  // Research/citation UI is gone from the feature and both normal entry points.
  for (const k of ['APPROVED_PUBLIC_EVIDENCE', 'EVIDENCE_UNCONFIRMED', 'validEvidence']) assert.ok(!(k in summaryModule), `${k} removed`);
  assert.ok(!('evidence' in capped));
  for (const file of ['../app/(app)/training/mechanics-program.tsx', '../native/src/training/mechanics-home.tsx']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.ok(!/근거 미확인|근거 ·|EVIDENCE|summary\.evidence|Linking\.openURL/.test(src), `${file} has no research UI`);
  }
}

// 3. Reviewed alternatives — only an explicitly reviewed, equivalent, playable pair, offered and used on explicit choice.
{
  const band = withMedia({ ...guide('rot-band', 'Band Rotation'), category: '무브먼트 패턴 드릴', focusPoints: [ROT], stage: '기초', equipment: ['밴드'] });
  const pair: ReviewedAlternative = { id: 'pair-rot', fault: 'trunk.upright', purpose: ROT, stage: '기초', sourceVariantIds: ['rot-large'], alternativeVariantId: 'rot-band', reviewedOn: '2026-12-09', reviewer: 'fixture' };
  const state = rotState();
  const drillsWith = (...extra: CachedGuide[]) => [...groupDrills([rotLarge, ...extra]), ...sessionDrills];
  const owned = new Set(['밴드']);
  assert.equal(REVIEWED_ALTERNATIVES.length, 0, 'no live mapping ships without content review');
  // Production registry: no offer.
  assert.equal(assessMechanicsSession({ drills: drillsWith(band), state, owned }).missing[0].alternative, null);
  // Offered, not applied, until chosen.
  const offered = assessMechanicsSession({ drills: drillsWith(band), state, owned, reviewed: [pair] });
  assert.deepEqual(offered.missing[0].alternative, { pairId: 'pair-rot', guideId: 'rot-band', title: 'Band Rotation', tool: '밴드' });
  assert.ok(!offered.items.some((i) => i.guideId === 'rot-band'), 'no automatic substitution');
  // Chosen: the slot is filled by the reviewed variant and keeps the original requirement.
  const chosen = assessMechanicsSession({ drills: drillsWith(band), state, owned, reviewed: [pair], accepted: new Set(['pair-rot']) });
  assert.deepEqual(chosen.missing, []);
  const alt = chosen.items.find((i) => i.guideId === 'rot-band')!;
  assert.deepEqual([alt.required, alt.skill?.fault, alt.skill?.stage, alt.alternativeFor], [true, 'trunk.upright', '기초', { title: 'Rotation Drill', pairId: 'pair-rot' }]);
  assert.equal(chosen.items.filter((i) => i.required !== false).length, 1, 'one required slot, no double slot');
  const fvChosen = focusView(state.focus, TODAY);
  assert.equal(recommendationSummary({ focus: fvChosen, level: 'intro', items: chosen.items, phase: 'current' })!.kind, 'focus');
  // Resume: re-deriving accepted ids from the opened attempt's items gives the same assignment.
  const resumed = assessMechanicsSession({ drills: drillsWith(band), state, owned, reviewed: [pair], accepted: new Set(chosen.items.flatMap((i) => (i.alternativeFor ? [i.alternativeFor.pairId] : []))) });
  assert.deepEqual(resumed.items.map((i) => i.guideId), chosen.items.map((i) => i.guideId));
  // Completion credit: only the selected eligible variant satisfies the slot; the unowned original is not reinterpreted.
  const byVariant = new Map(drillPurposeViews(drillsWith(band)).flatMap((d) => d.variants.map((v) => [v.id, d] as const)));
  const slot = { alternatives: [{ variants: byVariant.get(alt.guideId)!.variants }] };
  assert.equal(slotDone(slot, ['rot-band']), true);
  assert.equal(slotDone(slot, ['rot-large']), false);
  // A fabricated or unrelated choice id changes nothing.
  assert.equal(assessMechanicsSession({ drills: drillsWith(band), state, owned, reviewed: [pair], accepted: new Set(['other']) }).missing[0].alternative?.pairId, 'pair-rot');
  // Rejections: each criterion on its own.
  const noOffer = (label: string, rows: CachedGuide[], p: ReviewedAlternative, have = owned) =>
    assert.equal(assessMechanicsSession({ drills: drillsWith(...rows), state, owned: have, reviewed: [p] }).missing[0]?.alternative ?? null, null, label);
  noOffer('secondary purpose only', [{ ...band, focusPoints: ['드리프트', ROT] }], pair);
  noOffer('different stage', [{ ...band, stage: '연결' }], pair);
  noOffer('no playable media', [{ ...band, videoPath: null, referenceVideoId: null }], pair);
  noOffer('equipment not owned', [band], pair, new Set());
  noOffer('different objective', [band], { ...pair, fault: 'arm.late' });
  noOffer('different stated purpose', [band], { ...pair, purpose: '드리프트' });
  noOffer('pair names another source', [band], { ...pair, sourceVariantIds: ['someone-else'] });
  noOffer('alternative missing from library', [], pair);
  // Same primary purpose, same stage and owned, playable equipment are not enough without a reviewed pair.
  const unreviewed = assessMechanicsSession({ drills: drillsWith(band), state, owned });
  assert.ok(!unreviewed.items.some((i) => i.required !== false), 'no unreviewed drill fills the required slot');
  assert.ok(!unreviewed.items.some((i) => i.guideId === 'rot-band'), 'and it is not added as a general drill for that slot either');
  // Health fold still applies to a chosen alternative that loads the arm.
  const loaded = withMedia({ ...band, category: '메디신볼 드릴' });
  const armChoice = assessMechanicsSession({ drills: drillsWith(loaded), state, owned, reviewed: [pair], accepted: new Set(['pair-rot']) });
  const fold = { joints: ['shoulder' as const], label: '어깨', reason: 'r', because: 'pain' as const, canUnfold: true, cause: 'c' };
  assert.ok(foldSession(armChoice.items, fold).folded.some((i) => i.guideId === 'rot-band'));
}

// 2. Variant identity — small and large medicine-ball variants with different purpose orders stay distinct.
{
  const smallMb = withMedia({ ...guide('mb-small', 'P1 Hinge (작은 메디신볼)'), focusPoints: ['드롭', '브레이크'], stage: '기초', equipment: ['메디신볼'] });
  const largeMb = withMedia({ ...guide('mb-large', 'P1 Hinge (큰 메디신볼)'), focusPoints: ['브레이크', '드롭'], stage: '기초', equipment: ['메디신볼'] });
  for (const rows of [[smallMb, largeMb], [largeMb, smallMb]]) {
    const drills = groupDrills(rows);
    assert.equal(drills.length, 1, 'one family');
    const brake = variantPicksFor(drills, '브레이크');
    assert.deepEqual(brake.items.map((p) => [p.guideId, p.tool, p.focusPoints]), [
      ['mb-large', '큰 메디신볼', ['브레이크', '드롭']],
      ['mb-small', '작은 메디신볼', ['드롭', '브레이크']],
    ]);
    assert.equal(variantPicksFor(drills, '드롭').items[0].guideId, 'mb-small');
    assert.equal(drillPicksFor(drills, '브레이크').count, 1, 'the report payload helper is unchanged (title-collapsed)');
    // By id: exactly that video; never a sibling.
    const exact = resolveDrillPick(drills, { title: 'Hinge', guideId: 'mb-small' });
    assert.ok(exact.status === 'exact' && exact.variant.id === 'mb-small' && exact.variant.tool === '작은 메디신볼');
    assert.deepEqual(resolveDrillPick(drills, { title: 'Hinge', guideId: 'gone' }), { status: 'unavailable', reason: 'missing' });
    const noMedia = groupDrills([smallMb, { ...largeMb, videoPath: null }]);
    assert.deepEqual(resolveDrillPick(noMedia, { title: 'Hinge', guideId: 'mb-large' }), { status: 'unavailable', reason: 'no-media' });
    // Legacy title-only payloads: two same-title videos → explicit choices; never the first one on a guess.
    const legacy = resolveDrillPick(drills, { title: 'P1 Hinge (큰 메디신볼)', stage: '기초' });
    assert.equal(legacy.status, 'choices');
    if (legacy.status === 'choices') assert.deepEqual(legacy.options.map((o) => o.variant.id).sort(), ['mb-large', 'mb-small']);
    const single = resolveDrillPick(noMedia, { title: 'Hinge' });
    assert.ok(single.status === 'exact' && single.variant.id === 'mb-small', 'only one playable video: that one');
    assert.deepEqual(resolveDrillPick(drills, { title: 'Hinge', stage: '통합' }), { status: 'unavailable', reason: 'missing' });
    assert.deepEqual(resolveDrillPick(groupDrills([{ ...smallMb, videoPath: null }]), { title: 'Hinge' }), { status: 'unavailable', reason: 'no-media' });
  }
}

// 4. One actionable next step from the existing readiness result, with safety and completion first.
{
  const ev = (over: Partial<SkillEvidence>): SkillEvidence => ({ id: 'e1', fault: 'trunk.upright', stage: '기초', on: '2026-12-07', quality: 'yes', transferred: 'yes', during: 'clear', nextDay: 'clear', responseOn: '2026-12-08', source: 'self', ...over });
  const fvWith = (evidence: SkillEvidence[], stage: '기초' | '연결' = '기초', extra: Partial<ProgramFocus> = {}) =>
    focusView(rotFocus({ ...newProgression('rot', [rotRx], () => stage), evidence }, extra), TODAY);
  const step = (fv: ReturnType<typeof focusView>, opts: { canFinalize?: boolean; safety?: string | null } = {}) =>
    nextSkillStep({ focus: fv, canFinalize: opts.canFinalize ?? false, safetyReason: opts.safety ?? null });
  assert.equal(step(focusView(rotFocus(undefined, { criteria: null }), TODAY)), null, 'no skill progression data → none');
  assert.deepEqual(step(fvWith([])), { kind: 'practice', text: '현재 단계의 필수 드릴을 먼저 수행해 주세요.', label: L(ROT) });
  assert.equal(step(fvWith([], '기초', { done: 6 }))!.kind, 'practice', 'attendance alone is not mastery');
  assert.deepEqual(step(fvWith([ev({ on: '2026-12-08', nextDay: 'unknown', responseOn: null })])), { kind: 'respond', text: '다음 날 반응을 남겨 주세요.', label: L(ROT) });
  assert.deepEqual(step(fvWith([ev({ on: TODAY, nextDay: 'unknown', responseOn: null })])), { kind: 'practice', text: '다음 날 반응 확인을 기다리고 있어요.', label: L(ROT) });
  assert.deepEqual(step(fvWith([ev({})])), { kind: 'advance', text: '다음 단계로 갈지 확인해 주세요.', label: L(ROT) });
  assert.deepEqual(step(fvWith([ev({ stage: '연결', transferred: 'no' })], '연결')), { kind: 'practice', text: '같은 동작 신호를 실제 캐치볼에서도 유지했는지 확인해 주세요.', label: L(ROT) });
  assert.equal(step(fvWith([ev({ quality: 'no' })]))!.text, '동작 목표를 유지했는지 확인하며 현재 단계를 연습해 주세요.');
  assert.deepEqual(step(fvWith([ev({ during: 'pain' })])), { kind: 'safety', text: SKILL_PAIN_REASON, label: L(ROT) });
  // Precedence: safety, then completion confirmation, then an open session, then readiness.
  const respond = fvWith([ev({ on: '2026-12-08', nextDay: 'unknown', responseOn: null })]);
  assert.deepEqual(step(respond, { safety: '오늘은 던지기 드릴을 쉬어요.' }), { kind: 'safety', text: '오늘은 던지기 드릴을 쉬어요.', label: null });
  assert.equal(step(respond, { canFinalize: true })!.kind, 'finalize');
  const open = { ...respond, skill: { ...respond.skill!, blockedReason: '진행 중인 세션을 먼저 마쳐 주세요.' } };
  assert.deepEqual(step(open), { kind: 'session', text: '진행 중인 세션을 먼저 마쳐 주세요.', label: null });
  const finished = focusView(rotFocus({ ...newProgression('rot', [rotRx], () => '통합'), elements: [{ fault: 'trunk.upright', stage: '통합', finished: true }] }), TODAY);
  assert.deepEqual(step(finished), { kind: 'finished', text: '통합 단계의 자가 확인을 마쳤어요.', label: null });
}
console.log('mechanics focus priority: all ordering, variant purpose, equipment, prescription and ordinary-level stage assertions passed');
console.log('mechanics recommendation r2: linkage, omission copy, phases, reviewed alternatives, variant identity and next-step assertions passed');
