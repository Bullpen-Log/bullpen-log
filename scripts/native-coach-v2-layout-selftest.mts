/**
 * COACH-V2-5000-R2 P1 — 낮은 가로 창 · 자판에서 앞 답이 읽히나, 코치가 연 화면 위로 다른 화면이 얹혀도 코치 입구가 하나 있나(순수 규칙).
 * 실제 화면은 시뮬레이터 증거로 따로.
 */
import { readFileSync } from 'node:fs';
import { makeLedger } from './coach-v2-ledger.mts';
const E = await import('~/coach/chat-edges');
const D = await import('~/coach/dock-model');
const { scenario, check, finish } = makeLedger('native-coach-v2-layout-selftest', 'native-pure');

/** 화면이 실제로 하는 셈 그대로 — 좁은지 정하고, 잰 머리 · 알약 · 덧붙임으로 보이는 줄 수 */
const see = (areaH: number, o: { fs?: number; draft?: number; notes?: number; home?: number; kb?: boolean } = {}) => {
  const fs = o.fs ?? 1;
  const ch = E.chatChrome({ areaH, fontScale: fs, homePad: o.kb === false ? (o.home ?? 13) : 0 });
  const headerH = ch.tight ? ch.headerTop + 44 : 23 + Math.max(44, Math.round(36 * fs));
  const fit0 = E.composerFit({ areaH, headerH, pillH: 44, bottomPad: ch.bottomPad, accessoriesH: o.notes ?? 0, feather: ch.feather, line: ch.line }, true);
  const pillH = Math.min(fit0.inputMaxH, Math.max(44, Math.round(22 * fs) * (o.draft ?? 1) + 22));
  const m = { areaH, headerH, pillH, bottomPad: ch.bottomPad, accessoriesH: o.notes ?? 0, feather: ch.feather, line: ch.line };
  const fit = E.composerFit(m, true);
  const e = E.chatEdges({ ...m, accessoriesH: Math.min(m.accessoriesH, fit.notesMaxH), restGap: ch.restGap });
  const band = E.readableBand({ y: 0, viewport: areaH - e.scrollBottom }, e);
  return { tight: ch.tight, fallback: fit.fallback, lines: Math.floor((band.bottom - band.top) / ch.line), pillH, headerH, e, band };
};
type S = Parameters<typeof see>[1];
const SIZES: [string, string, number, S, 'two' | 'button'][] = [
  ['UI-630', '852×393 landscape with the keyboard up (the reviewer’s capture)', 152, {}, 'two'],
  ['UI-631', '852×393 landscape, five-line draft', 152, { draft: 5 }, 'two'],
  ['UI-632', '852×393 landscape, keyboard down', 356, { kb: false }, 'two'],
  ['UI-633', '932×430 landscape with the keyboard up', 189, {}, 'two'],
  ['UI-634', '932×430 landscape, an attachment', 189, { notes: 52 }, 'button'],
  ['UI-635', '852×393 landscape, an attachment and a limit note', 152, { notes: 86 }, 'button'],
  ['UI-636', '852×393 landscape, text size 1.5', 152, { fs: 1.5 }, 'button'],
  ['UI-637', '667×375 landscape with the keyboard up', 142, {}, 'button'],
  ['UI-638', '568×320 landscape with the keyboard up', 104, {}, 'button'],
  ['UI-639', '393×852 portrait with the keyboard up', 441, {}, 'two'],
  ['UI-640', '393×852 portrait, keyboard, five-line draft and an attachment', 441, { draft: 5, notes: 52 }, 'two'],
  ['UI-641', '375×667 portrait, keyboard, text size 2', 383, { fs: 2 }, 'two'],
];
for (const [id, fixture, h, o, want] of SIZES)
  await scenario({ id, family: 'UI', fixture, locale: '-', trigger: 'type while reading the last answer', expected: want === 'two' ? 'at least two lines of the answer stay readable' : 'a button to fold the keyboard and read the answer is offered', forbidden: 'an answer hidden with no way back to it' }, () => {
    const r = see(h, o);
    return { ok: want === 'two' ? r.lines >= 2 && !r.fallback : r.fallback === true && r.tight, actual: { lines: r.lines, tight: r.tight, fallback: r.fallback, pill: r.pillH } };
  });
await scenario({ id: 'UI-642', family: 'UI', fixture: 'every height from 90 to 520pt, text 1 to 2, draft 1 to 5 lines, notes 0 to 118pt', locale: '-', trigger: 'sweep', expected: 'two lines or the button, always' }, () => {
  const bad: string[] = [];
  for (let h = 90; h <= 520; h += 2) for (const fs of [1, 1.25, 1.5, 2]) for (const draft of [1, 3, 5]) for (const notes of [0, 40, 64, 118]) { const r = see(h, { fs, draft, notes }); if (r.lines < 2 && !r.fallback) bad.push(`${h}/${fs}/${draft}/${notes}`); }
  return { ok: bad.length === 0, actual: bad.slice(0, 5) };
});
await scenario({ id: 'UI-643', family: 'UI', fixture: 'landscape, keyboard up', locale: '-', trigger: 'what counts as read', expected: 'a message hidden behind the header or the input is not read', forbidden: 'marking hidden text as read' }, () => {
  const r = see(152);
  return { ok: !E.boxReadable({ y: r.band.top - 40, height: 40 }, r.band) && E.boxReadable({ y: r.band.top, height: 46 }, r.band) && !E.boxReadable({ y: r.band.bottom - 4, height: 60 }, r.band), actual: r.band };
});
await scenario({ id: 'UI-644', family: 'UI', fixture: 'portrait without a keyboard', locale: '-', trigger: 'draw', expected: 'the header, margins and fade are as before' }, () => {
  const c = E.chatChrome({ areaH: 700, fontScale: 1, homePad: 26 });
  return { ok: !c.tight && c.headerTop === 23 && c.feather === E.DM.feather && c.bottomPad === 26 && c.restGap === E.DM.restGap, actual: c };
});
const boxes = new Map([['a', { y: 0, height: 100 }], ['b', { y: 112, height: 200 }], ['c', { y: 324, height: 80 }]]);
await scenario({ id: 'UI-645', family: 'UI', fixture: 'reading the middle of an older answer', locale: '-', trigger: 'turn the phone; lines reflow', expected: 'the same part of the same answer stays under the header', forbidden: 'jumping to another message' }, () => {
  const a = E.anchorOf(boxes, 150, 40);
  const after = new Map([['a', { y: 0, height: 60 }], ['b', { y: 72, height: 100 }], ['c', { y: 184, height: 50 }]]);
  const y = a && E.scrollForAnchor(after, a, 20);
  return { ok: a?.id === 'b' && Math.abs((y ?? 0) - (72 + 100 * ((190 - 112) / 200) - 20)) < 0.01, actual: { a, y } };
});
await scenario({ id: 'UI-646', family: 'UI', fixture: 'the message was removed while turning', locale: '-', trigger: 'restore the place', expected: 'leaves the scroll as it is' }, () => E.scrollForAnchor(new Map(), { id: 'b', part: 0.5 }, 20) === null);

await scenario({ id: 'UI-647', family: 'UI', fixture: 'the last answer carries a record link below its text; 52pt is readable', locale: '-', trigger: 'the keyboard opens in landscape', expected: 'the answer text starts right under the header', forbidden: 'only the link is visible' }, () => {
  const y = E.lastAnswerOffset({ y: 300, height: 92 }, { top: 0, height: 52, occTop: 56 });
  return { ok: y === 300 - 56 - 2 && E.lastAnswerOffset({ y: 300, height: 41 }, { top: 0, height: 52, occTop: 56 }) === null, actual: y };
});

/* ── 코치 입구 ── */
const shell = { ready: true, coach: true, barShown: true, inOrg: false, onCoachTab: false, shellHidden: false, keyboard: false };
const R = (...names: string[]) => names.map((n, i) => ({ name: n.replace(/\?.*/, ''), key: `${n}#${i}`, params: n.includes('?home') ? { fromHome: '1' } : undefined }));
const ROUTES: [string, string, string[], 'bar' | 'circle' | 'hidden', boolean][] = [
  ['NAV-601', 'home', ['index'], 'bar', false],
  ['NAV-602', 'comparison opened from the menu', ['index', 'pitch/compare'], 'circle', false],
  ['NAV-603', 'record opened by the coach, then sinker://pitch/compare', ['index', 'coach-chat', 'pitch/[date]', 'pitch/compare'], 'circle', true],
  ['NAV-604', 'same, and the coach opened again on top', ['index', 'coach-chat', 'pitch/[date]', 'pitch/compare', 'coach-chat'], 'hidden', true],
  ['NAV-605', 'a detail screen over a sheet', ['index', 'profile', 'lab/[id]'], 'circle', true],
  ['NAV-606', 'a screen the coach opened directly', ['index', 'coach-chat', 'calendar'], 'circle', true],
  ['NAV-607', 'the coach on the comparison', ['index', 'pitch/compare', 'coach-chat'], 'circle', false],
  ['NAV-608', 'settings over the same deep stack', ['index', 'coach-chat', 'pitch/[date]', 'pitch/compare', 'settings'], 'hidden', true],
  ['NAV-609', 'a camera screen over a sheet', ['index', 'profile', 'velocity'], 'hidden', false],
];
for (const [id, fixture, names, want, over] of ROUTES)
  await scenario({ id, family: 'NAV', fixture, locale: '-', trigger: 'look for the coach button', expected: `${want}${over && want !== 'hidden' ? ', drawn above the sheets' : ''}`, forbidden: 'no button, a covered button, or two' }, () => {
    const stack = R(...names);
    const got = D.dockPresentation({ ...shell, stack });
    const above = D.dockAbove(stack);
    return { ok: got === want && (want === 'hidden' || above === over), actual: { got, above } };
  });
await scenario({ id: 'NAV-610', family: 'NAV', fixture: 'deep stack', locale: '-', trigger: 'keyboard opens', expected: 'hidden' }, () => D.dockPresentation({ ...shell, keyboard: true, stack: R('index', 'coach-chat', 'pitch/[date]', 'pitch/compare') }) === 'hidden');
await scenario({ id: 'NAV-611', family: 'NAV', fixture: 'the coach under two other screens', locale: '-', trigger: 'VoiceOver swipes through the screen', expected: 'the covered coach is out of the accessibility tree and takes no input', forbidden: 'focus landing on a hidden message box' }, () => {
  const s = readFileSync('native/src/coach/surface.tsx', 'utf8');
  return { ok: /accessibilityElementsHidden=\{!onTop\}/.test(s) && /accessibilityViewIsModal=\{onTop\}/.test(s) && /importantForAccessibility=\{onTop \? 'auto' : 'no-hide-descendants'\}/.test(s), actual: 'source check' };
});
check(/unstable_accessibilityContainerViewIsModal=\{false\}/.test(readFileSync('native/src/coach/dock.tsx', 'utf8')), 'the raised button does not trap VoiceOver');
finish('layout and route rules only — screens are checked separately on the simulator');
