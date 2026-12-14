/** 실제로 삽입하는 구간 플레이어의 시간 경계와 반복을 가짜 YouTube 시계로 확인한다. */
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { FOCUS_POINTS } from '@/lib/exercise-meta';
import { guideRegisterViolations } from '@/lib/workout/guide/copy';
import { referenceFor, segmentHtml } from '@/lib/workout/guide/reference';
import { buildGuidePlan } from '@/lib/workout/guide/plan';

const drill = { key: { kind: 'drill' as const, id: 'example' }, title: '예시', equipment: [], focusPoints: ['드리프트', '스로잉'] };
const first = buildGuidePlan(drill as never).steps[0];
assert.ok(first.reference);
assert.equal(referenceFor('zzz'), undefined);
assert.equal(referenceFor('constructor'), undefined);
assert.equal(buildGuidePlan({ ...drill, key: { kind: 'exercise', id: 'exercise' } } as never).steps[0].reference, undefined);
assert.equal(buildGuidePlan({ ...drill, focusPoints: ['?', '스로잉'] } as never).steps[0].reference, undefined);
const clip = {
  mediaId: 'own',
  key: drill.key,
  purpose: '드리프트',
  phase: '검수',
  start: 0,
  end: 2,
  observation: '확인합니다.',
  rights: 'first-party',
  source: { kind: 'owned', path: 'library/demo.mp4' },
  reviewedOn: '2026-12-12',
  reviewer: 'qa',
};
const exact = buildGuidePlan(drill as never, null, { clips: [clip as never] });
assert.equal(exact.steps[0].clip?.mediaId, 'own');
assert.equal(exact.steps[0].reference, undefined);
assert.equal(exact.steps[1]?.reference?.purpose, '스로잉');

for (const point of FOCUS_POINTS) {
  const ref = referenceFor(point)!;
  assert.equal(ref.purpose, point);
  assert.deepEqual(guideRegisterViolations(ref.observation, 'exercise'), [], point);
  assert.ok(ref.start >= 0 && ref.end > ref.start && ref.end <= 40);
  const markup = segmentHtml(ref, 'https://example.com');
  const script = markup.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  let now = ref.start;
  let state = 5;
  let tick = () => {};
  let plays = 0;
  let speed = 1;
  const seeks: number[] = [];
  const player = {
    mute() {},
    loadVideoById(options: { startSeconds: number }) {
      now = options.startSeconds;
      player.playVideo();
    },
    playVideo() {
      plays++;
      state = 1;
    },
    pauseVideo() {
      state = 2;
    },
    getCurrentTime() {
      return now;
    },
    getPlayerState() {
      return state;
    },
    getAvailablePlaybackRates() {
      return [0.5, 1];
    },
    getPlaybackRate() {
      return speed;
    },
    setPlaybackRate(rate: number) {
      speed = rate;
    },
    cueVideoById(options: { startSeconds: number }) {
      now = options.startSeconds;
    },
    seekTo(t: number) {
      seeks.push(t);
      now = t;
    },
  };
  type Events = { onReady: () => void; onStateChange: (e: { data: number }) => void };
  let events!: Events;
  const messages: string[] = [];
  const win = {
    ReactNativeWebView: {
      postMessage(s: string) {
        messages.push(s);
      },
    },
    onYouTubeIframeAPIReady() {},
    playSegment() {},
    pauseSegment() {},
  };
  const context = {
    window: win,
    document: { hidden: false, addEventListener() {} },
    YT: {
      Player: function (_id: string, opts: { events: Events }) {
        events = opts.events;
        return player;
      },
    },
    setInterval(fn: () => void) {
      tick = fn;
    },
    clearInterval() {},
  };
  runInNewContext(script, context, { timeout: 200 });
  win.onYouTubeIframeAPIReady();
  events.onReady();
  assert.ok(!messages.includes('ready'), '구간 준비가 끝나기 전 재생 요청 금지');
  events.onStateChange({ data: 5 });
  assert.ok(messages.includes('ready'));
  assert.equal(plays, 0, '활성 화면 확인 전에 재생하지 않는다');
  win.playSegment();
  events.onStateChange({ data: 1 });
  const actual: number[] = [];
  for (let count = 0; count < 5; count++) {
    now = ref.start + 0.1;
    tick();
    actual.push(speed);
    now = ref.end + 0.01;
    tick();
    tick();
    assert.equal(now, ref.start);
  }
  assert.deepEqual(actual, [1, 1, 1, 0.5, 1]);
  assert.ok(seeks.every((t) => t === ref.start));
  const before = seeks.length;
  win.pauseSegment();
  now = ref.end + 0.2;
  tick();
  assert.equal(seeks.length, before);
  assert.equal(state, 2);
  state = 1;
  events.onStateChange({ data: 1 });
  tick();
  assert.equal(state, 2, '화면 이탈 후 늦은 재생 응답을 막는다');
  assert.equal(seeks.length, before);
  win.playSegment();
  events.onStateChange({ data: 1 });
  if (point === '드리프트') {
    player.getAvailablePlaybackRates = () => [1];
    for (let i = 0; i < 3; i++) {
      now = ref.start + 0.2;
      tick();
      now = ref.end + 0.1;
      tick();
    }
  } else if (point === '드롭') {
    player.getPlaybackRate = () => 0.5;
    now = ref.start + 0.2;
  } else {
    player.seekTo = () => {};
    now = ref.start + 0.1;
    tick();
    now = ref.end + 0.6;
  }
  for (let i = 0; i < 120; i++) tick();
  assert.ok(messages.includes('error'), point + ' 구간 이탈 또는 속도 오류');
  assert.equal(state, 2);
}
console.log('목적별 구간 6개, 일반 운동 제외, 촬영본 우선, 반복과 일시정지 통과');
