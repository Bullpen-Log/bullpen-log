// Run with node scripts/native-pitch-dock-selftest.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../native/src/' + file, import.meta.url), 'utf8');
const defaults = read('shell/tab-bar.tsx').split('export const DEFAULT_TABS: ShellTab[] = [')[1].split('];')[0];
assert.deepEqual([...defaults.matchAll(/href: '([^']+)'/g)].slice(0, 2).map(m => m[1]), ['/videos', '/today'], 'Pitch must precede Home on cold start');
const { orderSinkerTabs, pitchTabs, pitchPane, pitchSwapFrame, pitchEntry, stalePitchView } = await import('../native/src/pitch/navigation.ts');
const { createWebRoute, locOf } = await import('../native/src/shell/web-route.ts');
const { canUseSystemTabs, userTabIndex } = await import('../native/src/shell/system-tab-model.ts');
const main = [{href:'/today',icon:'home'}, {href:'/videos',icon:'baseball'}, {href:'/training?view=home',icon:'dumbbell'}, {href:'/records',icon:'records'}];
const ordered = orderSinkerTabs(main);
assert.deepEqual(ordered, [main[1],main[0],main[2],main[3]]);
assert.equal(main[0].href, '/today');
const setup = { ...main[1], href:'/videos/setup', locked:true, lockReason:'setup' };
assert.equal(orderSinkerTabs([main[0],setup])[0],setup);
assert.equal(pitchEntry([main[0],setup]),setup);
assert.ok(pitchEntry([{...setup,href:'/videos/setup?step=2'}]).locked);
assert.equal(pitchEntry(main), main[1]);
const shell = read('app/index.tsx');
assert.match(shell, /const pitchTab = pitchEntry\(tabs\)/);
assert.match(shell, /pitchSetup && locOf\(href\).path === '\/videos'\) return openNative\('\/setup\/pitch'\)/);
const exitPitchHandler = shell.split('const exitPitch = useCallback(() => {')[1].split('}, [')[0];
assert.match(exitPitchHandler, /Keyboard\.dismiss\(\)/);
assert.match(exitPitchHandler, /navTo\.current\('\/today'\)/, 'Pitch exit always navigates to Home');
assert.match(shell, /BackHandler\.addEventListener\('hardwareBackPress', \(\) => \{\s*exitPitch\(\)/);
assert.match(shell, /<PitchExit onExit=\{exitPitch\}/);
assert.match(shell, /if \(t.href === COACH_PATH\) \{\s*nativeDestination.current = COACH_PATH/);
assert.match(shell, /nativeDestination.current === COACH_PATH/);
assert.deepEqual(orderSinkerTabs([main[0],main[2]]),[main[0],main[2]]);
const railStyle = read('shell/pitch-rail.tsx').split('const rail = useAnimatedStyle')[1].split('const face = useAnimatedStyle')[0];
assert.doesNotMatch(railStyle, /\b(left|right|top|bottom|width|translateX|translateY)\s*:/);
const tabs = pitchTabs(true);
assert.deepEqual(tabs.map(t=>t.label),['투구 홈','가이드','교정','투구 영상']);
assert.equal(tabs[3].href,'/videos?view=videos');
// A web pager can restore its last video subview even after a fresh native entry.
const bridge = createWebRoute();
bridge.send('/videos');
const restored = locOf(tabs[3].href);
assert.equal(bridge.arrive(restored),'apply');
assert.ok(stalePitchView('/videos',restored));
assert.ok(stalePitchView(tabs[3].href,locOf('/videos')));
assert.ok(!stalePitchView(tabs[3].href,restored));
assert.ok(!stalePitchView('/videos',locOf('/videos?view=log')));
assert.ok(!stalePitchView('/videos',locOf('/today')));
assert.ok(!stalePitchView(null,restored));
assert.match(shell, /stalePitchView\(nativeDestination.current, loc\)/);
assert.deepEqual(tabs.map(t=>pitchPane(t.href)), ['home','guide','fix','videos']);
assert.equal(pitchPane('/unrelated'),null);
const env={ios:true,phone:true,portrait:true,glass:true,width:283,tabs,active:tabs[1].href};
assert.ok(canUseSystemTabs(env));
assert.equal(canUseSystemTabs({...env,tabs:pitchTabs(false)}),false);
assert.equal(pitchTabs(false)[3].lockReason,'beta');
assert.equal(userTabIndex(tabs,{actionOrigin:'user',provenance:4,selectedScreenKey:'/records'},1),-1);
assert.equal(userTabIndex(tabs,{actionOrigin:'user',provenance:4,selectedScreenKey:tabs[2].href},1),2);
const { PITCH_SWAP_MS } = await import('../native/src/pitch/navigation.ts');
assert.doesNotMatch(read('pitch/tab.tsx'), /GlassPress/);
const exit = read('pitch/tab.tsx').split('export function PitchExit')[1].split('</Pressable>')[0];
assert.match(exit, /onTouchStart=.*stopPropagation/, 'the exit tap must not trigger the parent content shrink');
const { pitchClockStep } = await import('../native/src/pitch/navigation.ts');
assert.equal(pitchClockStep(0, null, 500), 0);
assert.equal(pitchClockStep(0, 16, 500), 16);
assert.ok(pitchClockStep(0, 90, 500) <= 23);
assert.equal(pitchClockStep(490, 16, 500), 500);
assert.equal(pitchClockStep(70, 800, 500), 500);
assert.ok(!shell.includes('returnCompact'), 'Exiting Pitch must never restore an earlier compact state');
assert.ok(shell.split('const goTab =')[1].split('const navTo')[0].includes("if (locOf(href).path === '/videos') setBarCompact(false)"), 'Home video links must expand the dock too');
assert.ok(read('shell/pitch-rail.tsx').includes('stage.compact || (stage.pitching && stage.expanding)'), 'Leaving a compact-origin Pitch visit must not fold the expanded rail again');
assert.match(exitPitchHandler, /setBarCompact\(false\)/);
assert.ok(read('shell/pitch-rail.tsx').includes('sinkerBarCompact.value'), 'Use the same live expansion as the underlying bar');
for (const entering of [true, false]) {
  for (let t = 0; t <= PITCH_SWAP_MS; t++) {
    assert.equal(pitchSwapFrame(t, 0, entering, true).right, 0, 'Compact entry must not refold the glass');
  }
}
let frames = 0, peakTravel = 0, peakOpacity = 0;
for (const entering of [true, false]) {
  const frame = (ms, i) => pitchSwapFrame(ms, i, entering);
  assert.ok(frame(260,1).next > frame(260,3).next, 'reveal from the anchored ball out');
  assert.ok(frame(65,3).old < frame(65,1).old, 'fold outermost first');
  assert.ok(frame(200,0).ball > 1);
  for (let i = 0; i < 4; i++) {
    assert.equal(frame(0,i).old,1);
    assert.equal(frame(0,i).right,0);
    const end = frame(PITCH_SWAP_MS,i);
    assert.equal(end.next,1);
    assert.equal(end.lens,1);
    assert.equal(end.settle,0);
    assert.equal(end.ball,1);
    assert.equal(end.right,0);
    for (let t = 0; t <= PITCH_SWAP_MS; t++) {
      const f = frame(t,i), later = frame(t + 1000 / 30,i);
      const reverse = pitchSwapFrame(PITCH_SWAP_MS - t, i, !entering);
      assert.equal(f.right,reverse.right);
      assert.equal(f.ball,reverse.ball);
      assert.ok(f.old * f.next === 0 && f.next >= 0 && f.next <= 1 && f.ball >= 1 && f.ball <= 1.13);
      assert.ok(f.right >= 0 && f.right <= 0.21);
      peakTravel = Math.max(peakTravel, Math.abs(later.right - f.right));
      peakOpacity = Math.max(peakOpacity, Math.abs(later.next - f.next), Math.abs(later.old - f.old));
      frames++;
    }
  }
}
// Bound the largest change across a full 30 Hz video frame in both directions.
assert.ok(peakTravel <= 0.034, 'glass edge jumped in one frame');
assert.ok(peakOpacity <= 0.28, 'icon flashed in one frame');
assert.ok(pitchSwapFrame(245,0,true).right >= 0.16);
assert.doesNotMatch(read('pitch/tab.tsx'), /<Segmented<Pane>|styles\.switchRow|투구로 돌아가기/);

// The recorded iPhone 16 native row paints a 283pt rail starting at x=20.
const { pitchSwapGeometry, pitchSwapBlend, iconBarLayout, systemTabLayout } = await import('../native/src/shell/tab-bar-motion.ts');
const { pitchHandoffCompact } = await import('../native/src/shell/tab-bar-motion.ts');
const heldWidth = pitchSwapGeometry(283, 4, true, pitchHandoffCompact(1, true, true), false).scaleX * 283;
assert.ok(Math.abs(heldWidth - 257) < 1, 'Match the pressed UIKit rail at handoff');
for (const k of [0, 0.2, 0.5, 1]) {
  assert.equal(pitchHandoffCompact(k, false, true), k);
  assert.equal(pitchHandoffCompact(k, true, false), k);
}
assert.equal(pitchHandoffCompact(0, true, true), 0);
assert.ok(read('shell/pitch-rail.tsx').includes('target.length, system, sinkerBarCompact.value, isDevice'), 'Use live target geometry even if the clock finishes before the spring');
const nativeRest = pitchSwapGeometry(283, 4, true, 0, true);
const pitchCenter = 20 + nativeRest.pad + (283 - 2 * nativeRest.pad) / 8;
assert.ok(Math.abs(pitchCenter - 61.74) < 0.5, 'native icon and transition icon must share the first cell center');
const simRest = pitchSwapGeometry(283, 4, true, 0, false);
assert.ok(Math.abs(20 + simRest.pad + (283 - 2 * simRest.pad) / 8 - 66.59) < 0.5,
  'simulator overlay must meet the simulator UIKit center');
for (const [width, count, system] of [[283,4,true], [220,4,true], [195,4,false], [275,5,false]]) {
  const resting = system ? systemTabLayout : iconBarLayout;
  for (const k of [0, 0.25, 0.5, 1]) {
    const swap = pitchSwapGeometry(width, count, system, k, true);
    const live = resting(width, count, false, k);
    assert.equal(swap.scaleX, live.scaleX);
    assert.equal(swap.scaleY, live.scaleY);
    assert.equal(swap.glyphSize, live.glyph * 26);
    if (!system) assert.equal(swap.pad * swap.scaleX, live.pad);
  }
}

const custom = pitchSwapGeometry(283, 4, false, 0, true);
assert.equal(pitchSwapBlend(custom, nativeRest, 0).lensInset, 0);
assert.equal(pitchSwapBlend(custom, nativeRest, 0.5).lensInset, -5);
assert.equal(pitchSwapBlend(custom, nativeRest, 1).lensInset, -10);
assert.deepEqual(pitchSwapBlend(nativeRest, custom, 0), nativeRest);
assert.deepEqual(pitchSwapBlend(nativeRest, custom, 1), custom);
assert.equal(pitchSwapBlend(nativeRest, custom, 0.5).pad, (nativeRest.pad + custom.pad) / 2);
console.log('Pitch dock order, routing, guards and motion passed.', {frames,peakTravel,peakOpacity});
