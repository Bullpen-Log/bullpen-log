/**
 * 첫 운동 가이드 — 진짜 공용 재생기(ExerciseVideo)를 진짜 가이드 카드 안 · 밖에서 그려 본다(FIRST-EXERCISE-GUIDE r2, AC3).
 * 실행: node --import ./scripts/guide-card-render/player-hooks.mjs scripts/guide-card-render/player.mts
 *
 * 본다: 가이드 안의 불러오기 · 재생 오류 글(자체 영상 · 유튜브 · 크게 보기) · 동작 줄이기면 멈춘 채 시작 → 재생 단추로 튼다 ·
 * 가이드 밖(다른 화면)은 지금까지의 글 · 저절로 재생 그대로. 가짜 DOM · 가짜 재생기 위 — 실제 기기 · 영상 · 유튜브 확인이 아니다.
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
const { GUIDE_MESSAGES, GUIDE_PLAYER_COPY, guideYoutubeErrorText } = await import(REPO + '/lib/workout/guide/copy.ts');
const { youtubeErrorText } = await import(REPO + '/lib/exercise-video-state.ts');

const OWNED = { key: { kind: 'drill', id: 'fixture-owned' }, title: '픽스처 드릴', category: '무브먼트', equipment: [], focusPoints: ['드리프트'], media: { kind: 'owned', path: 'library/fixture-owned.mp4', aspectRatio: 0.5625 } };
const REF = { ...OWNED, key: { kind: 'drill', id: 'fixture-ref' }, media: { kind: 'reference', referenceVideoId: 'AAAAAAAAAAA', aspectRatio: null } };
const tick = () => new Promise((r) => setTimeout(r, 0));

async function mount(el: unknown) {
  G.__presses = [];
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
const card = (item: unknown) =>
  React.createElement(GuideCard, { visible: true, plan: buildGuidePlan(item as never, null), mode: 'auto', canStart: false, canHide: false, onClose() {}, onStart() {}, onHide() {} } as never);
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

await kase('가이드 안 · 자체 영상 주소를 못 받음: 평서문 "영상을 불러올 수 없다." (공용 글이 아님)', async () => {
  G.__reduce = false;
  G.__call = () => Promise.reject(new Error('offline'));
  const v = await mount(card(OWNED));
  assert.ok(v.text().includes(GUIDE_PLAYER_COPY.loadFailed), v.text());
  assert.ok(!v.text().includes(DEFAULT_EXERCISE_VIDEO_COPY.loadFailed));
  assert.ok(v.labels().includes('다시 불러오기') || v.text().includes('다시 불러오기'), '다시 불러오기 이름표는 그대로');
  await v.unmount();
});

await kase('가이드 안 · 자체 영상 재생 오류: 평서문 "영상을 재생할 수 없다."', async () => {
  G.__reduce = false;
  G.__call = okUrl(OWNED.media.path);
  const v = await mount(card(OWNED));
  assert.equal(G.__players.length, 1, '진짜 ClipPlayer 가 재생기를 만들었다');
  await v.act(() => G.__players[0].emit('statusChange', { status: 'error' }));
  assert.ok(v.text().includes(GUIDE_PLAYER_COPY.playFailed), v.text());
  assert.ok(!v.text().includes(DEFAULT_EXERCISE_VIDEO_COPY.playFailed));
  await v.unmount();
});

await kase('가이드 안 · 동작 줄이기 꺼짐: 붙을 때 저절로 재생(지금과 같음)', async () => {
  G.__reduce = false;
  G.__call = okUrl(OWNED.media.path);
  const v = await mount(card(OWNED));
  assert.equal(G.__players[0].plays, 1);
  assert.equal(G.__ctl?.playing, true);
  assert.ok(!v.text().includes(GUIDE_MESSAGES.reduceMotion));
  await v.unmount();
});

await kase('가이드 안 · 동작 줄이기 켜짐: 멈춘 채 시작 + 안내, 재생 단추를 눌러야 튼다', async () => {
  G.__reduce = true;
  G.__call = okUrl(OWNED.media.path);
  const v = await mount(card(OWNED));
  assert.equal(G.__players.length, 1);
  assert.equal(G.__players[0].plays, 0, '저절로 틀지 않는다');
  assert.equal(G.__ctl?.playing, false);
  assert.ok(v.text().includes(GUIDE_MESSAGES.reduceMotion));
  await v.act(() => v.press('영상 재생')());
  assert.equal(G.__players[0].plays, 1, '사람이 누른 재생은 튼다');
  assert.equal(G.__ctl?.playing, true);
  await v.unmount();
  G.__reduce = false;
});

await kase('가이드 안 · 유튜브 오류: 평서문 오류 글 · 유튜브에서 보기 · 유튜브 재생기 안은 유튜브의 것이라는 안내', async () => {
  G.__reduce = false;
  const v = await mount(card(REF));
  assert.ok(G.__web, '진짜 유튜브 재생기가 WebView 를 붙였다');
  assert.ok(v.text().includes(GUIDE_MESSAGES.thirdPartyPlayer));
  await v.act(() => ytMsg({ t: 'error', code: 150 }));
  assert.ok(v.text().includes(guideYoutubeErrorText(150)), v.text());
  assert.ok(!v.text().includes(youtubeErrorText(150)));
  assert.ok(v.text().includes('유튜브에서 보기'));
  await v.unmount();
  const w = await mount(card(REF));
  await w.act(() => ytMsg({ t: 'error', code: 0 }));
  assert.ok(w.text().includes(GUIDE_PLAYER_COPY.youtubeLoadFailed), w.text());
  await w.unmount();
});

await kase('가이드 안 · 유튜브도 동작 줄이기면 멈춘 채 시작(재생 의도 없음)', async () => {
  G.__reduce = true;
  const v = await mount(card(REF));
  assert.equal(G.__ctl?.playing, false);
  await v.unmount();
  G.__reduce = false;
});

await kase('크게 보기 오류 글: 가이드 안은 평서문, 밖은 지금 글', async () => {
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
