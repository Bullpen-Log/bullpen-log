/** 실제 안내 카드 선택과 공용 재생기를 가짜 DOM에서 확인한다. 운동 소개 영상은 카드에 넣지 않는다.
 * node --import ./scripts/guide-card-render/player-hooks.mjs scripts/guide-card-render/player.mts
 */
import assert from 'node:assert/strict';
import { installFakeDom, find } from './fake-dom.mjs';

const doc = installFakeDom();
const REPO = process.env.REPO!;
type Press = { onPress?: () => void; accessibilityLabel?: string };
type FakePlayer = { status: string; plays: number; emit: (n: string, p: unknown) => void };
const G = globalThis as unknown as {
  __R: typeof import('react');
  __presses: Press[];
  __reduce: boolean;
  __leaves: (() => void)[];
  __anim: { done: (value: { finished: boolean }) => void; duration: number; useNativeDriver: boolean; stopped: boolean } | null;
  __players: FakePlayer[];
  __web: { onMessage: (e: unknown) => void; source: { html: string } } | null;
  __ctl: { playing: boolean; status?: string | null } | null;
  __call: (path: string, init?: unknown) => Promise<unknown>;
};
const React = G.__R;
const { createRoot } = await import('react-dom/client');
const { GuideCard } = await import(REPO + '/native/src/workout/guide/guide-card.tsx');
const { ExerciseVideo } = await import(REPO + '/native/src/workout/parts.tsx');
const { ExerciseVideoFullscreen } = await import(REPO + '/native/src/workout/exercise-video-fullscreen.tsx');
const { ExerciseVideoOptionsContext, DEFAULT_EXERCISE_VIDEO_COPY } = await import(REPO + '/native/src/workout/exercise-video-copy.ts');
const { buildGuidePlan } = await import(REPO + '/lib/workout/guide/plan.ts');
const { GUIDE_PLAYER_COPY, guideYoutubeErrorText } = await import(REPO + '/lib/workout/guide/copy.ts');
const { youtubeErrorText } = await import(REPO + '/lib/exercise-video-state.ts');

const OWNED = { key: { kind: 'drill', id: 'fixture-owned' }, title: '픽스처 드릴', category: '무브먼트', equipment: [], focusPoints: ['드리프트', '몸통 회전', '브레이크'], media: { kind: 'owned', path: 'library/fixture-owned.mp4', aspectRatio: 0.5625 } };
const REF = { ...OWNED, key: { kind: 'drill', id: 'fixture-ref' }, media: { kind: 'reference', referenceVideoId: 'AAAAAAAAAAA', aspectRatio: null } };
const tick = () => new Promise((r) => setTimeout(r, 0));

async function mount(el: unknown) {
  G.__presses = []; G.__leaves=[];
  G.__anim = null;
  G.__players = [];
  G.__web = null;
  G.__ctl = null;
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const root = createRoot(host as never);
  await React.act(async () => {
    root.render(el as never);
  });
  for (let i = 0; i < 4; i++)
    await React.act(async () => {
      await tick();
    });
  return {
    text: () => host.textContent as string,
    act: (fn: () => void) =>
      React.act(async () => {
        fn();
        await tick();
      }),
    press: (label: string) => {
      const p = [...G.__presses].reverse().find((x) => x.accessibilityLabel === label);
      assert.ok(p?.onPress, `누를 것: ${label}`);
      return p.onPress!;
    },
    labels: () => find(host, (n: { attributes: Record<string, string> }) => !!n.attributes['aria-label']).map((n: { attributes: Record<string, string> }) => n.attributes['aria-label']),
    unmount: () => React.act(async () => root.unmount()),
  };
}
const card = (item: unknown, onStart?: () => void) =>
  React.createElement(GuideCard, { visible: true, plan: buildGuidePlan(item as never, null), mode: 'auto', canStart: !!onStart, canHide: false, onClose() {}, onStart, onHide() {} } as never);
const okUrl = (path: string) => async () => ({ urls: { [path]: 'https://example.test/v.mp4' } });
const ytMsg = (o: Record<string, unknown>) => {
  const pid = /"pid":"(yt-\d+)"/.exec(G.__web!.source.html)?.[1];
  assert.ok(pid);
  G.__web!.onMessage({ nativeEvent: { data: JSON.stringify({ ...o, pid, gen: 0 }) } });
};

let passed = 0;
const kase = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log('✓', name);
};

/* ------------------------------------------ 가이드 안 ------------------------------------------ */

await kase('소유 영상 · 유튜브 모두 목적 카드에서 운동 소개 재생기를 만들지 않는다', async () => {
  for (const item of [OWNED, REF]) {
    const v = await mount(card(item));
    assert.equal(G.__players.length, 0);
    assert.ok(G.__web);
    assert.ok(G.__web.source.html.includes('07Zzfa5kZAA'));
    assert.ok(!G.__web?.source.html.includes(REF.media.referenceVideoId));
    assert.ok(G.__web.source.html.includes('controls:0'));
    assert.ok(v.text().includes('재생'));
    const stage=G.__web;
    await v.act(()=>stage.onMessage({nativeEvent:{data:'error'}}));
    assert.ok(v.text().includes('YouTube에서 보기'));
    assert.ok(v.text().includes('확인'));
    assert.match(v.text(), /이 운동을 하는 이유/);
    assert.doesNotMatch(v.text(), /어떤 운동|강도 선택|다음|3순위/);
    await v.unmount();
  }
});

await kase('1순위 → 2순위 → 1순위 전환은 시작하지 않는다. 어느 쪽에서나 한 번만 시작한다', async () => {
  for (const startFromSecond of [true, false]) {
    let starts = 0;
    const plan = buildGuidePlan(OWNED as never);
    const v = await mount(card(OWNED, () => { starts++; }));
    assert.ok(v.text().includes(plan.steps[0].text) && !v.text().includes(plan.steps[1].text));
    await v.act(v.press('2순위 · 로테이션'));
    assert.ok(!v.text().includes(plan.steps[0].text) && v.text().includes(plan.steps[1].text));
    if (!startFromSecond) {
      await v.act(v.press('1순위 · 드리프트'));
      assert.ok(v.text().includes(plan.steps[0].text) && !v.text().includes(plan.steps[1].text));
    }
    assert.equal(starts, 0);
    const start = v.press('운동 시작');
    await v.act(() => { start(); start(); });
    assert.equal(starts, 0, '가이드가 이동하는 동안은 시작하지 않는다');
    assert.ok(G.__anim?.useNativeDriver && G.__anim.duration === 180);
    await v.act(v.press('닫기'));
    const end = G.__anim.done;
    await v.act(() => { end({ finished: true }); end({ finished: true }); });
    assert.equal(starts, 1);
    await v.unmount();
  }
});

await kase('화면 이탈로 전환이 취소되면 뒤늦은 시작도 무시한다', async () => {
  let starts = 0;
  const v = await mount(card(OWNED, () => starts++));
  await v.act(v.press('운동 시작'));
  const out = G.__anim!;
  await v.unmount();
  assert.equal(out.stopped, true);
  out.done({ finished: true });
  assert.equal(starts, 0);
});

await kase('화면을 벗어나면 이동을 취소하고 복귀한 뒤 다시 시작할 수 있다', async () => {
  let starts = 0;
  const v = await mount(card(OWNED, () => starts++));
  await v.act(v.press('운동 시작'));
  const out = G.__anim!;
  await v.act(() => G.__leaves.forEach((fn) => fn()));
  out.done({ finished:true });
  assert.equal(starts,0);
  await v.act(v.press('운동 시작'));
  await v.act(() => G.__anim!.done({finished:true}));
  assert.equal(starts,1);
  await v.unmount();
});

await kase('동작 줄이기에서는 즉시 한 번만 시작한다', async () => {
  G.__reduce = true;
  let starts = 0;
  const v = await mount(card(OWNED, () => starts++));
  const start = v.press('운동 시작');
  await v.act(() => { start(); start(); });
  assert.equal(starts, 1);
  assert.equal(G.__anim, null);
  await v.unmount();
  G.__reduce = false;
});

await kase('공용 크게 보기 오류 글은 전달한 문구와 기본 문구를 각각 유지', async () => {
  const props = { player: { status: 'error' }, aspectRatio: 0.5625, onClose() {}, onStageTap() {}, status: 'error', isPlaying: false, retry: null, controls: null };
  const inGuide = await mount(
    React.createElement(ExerciseVideoOptionsContext.Provider, {
      value: { copy: { ...GUIDE_PLAYER_COPY, youtubeError: guideYoutubeErrorText }, autoPlay: true },
      children: React.createElement(ExerciseVideoFullscreen, props as never),
    } as never)
  );
  assert.ok(inGuide.text().includes(GUIDE_PLAYER_COPY.playFailed), inGuide.text());
  await inGuide.unmount();
  const outside = await mount(React.createElement(ExerciseVideoFullscreen, props as never));
  assert.ok(outside.text().includes(DEFAULT_EXERCISE_VIDEO_COPY.playFailed));
  await outside.unmount();
});

/* ------------------------------------------ 가이드 밖(기본값 그대로) ------------------------------------------ */

await kase('가이드 밖 · 기본값 그대로: 지금 글 · 저절로 재생 · 유튜브 오류 글', async () => {
  G.__reduce = true; // 가이드 밖은 동작 줄이기와 상관없이 지금처럼(바꾸지 않는다)
  G.__call = () => Promise.reject(new Error('offline'));
  const a = await mount(React.createElement(ExerciseVideo, { path: OWNED.media.path, referenceVideoId: null, aspectRatio: 0.5625 }));
  assert.ok(a.text().includes(DEFAULT_EXERCISE_VIDEO_COPY.loadFailed), a.text());
  await a.unmount();
  G.__call = okUrl(OWNED.media.path);
  const b = await mount(React.createElement(ExerciseVideo, { path: OWNED.media.path, referenceVideoId: null, aspectRatio: 0.5625 }));
  assert.equal(G.__players[0].plays, 1, '누른 뒤 마운트라 저절로 재생');
  await b.act(() => G.__players[0].emit('statusChange', { status: 'error' }));
  assert.ok(b.text().includes(DEFAULT_EXERCISE_VIDEO_COPY.playFailed));
  await b.unmount();
  const c = await mount(React.createElement(ExerciseVideo, { path: null, referenceVideoId: 'AAAAAAAAAAA', aspectRatio: null }));
  assert.equal(G.__ctl?.playing, true, '유튜브도 처음 의도는 재생');
  await c.act(() => ytMsg({ t: 'error', code: 150 }));
  assert.ok(c.text().includes(youtubeErrorText(150)));
  await c.unmount();
  G.__reduce = false;
});

console.log(`guide-player-render: ${passed}개 통과 (가짜 DOM · 가짜 재생기 — 실제 기기 · 영상 · 유튜브 확인 아님)`);
