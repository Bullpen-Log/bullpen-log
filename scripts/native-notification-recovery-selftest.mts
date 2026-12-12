/** Exercise the real outboxes with local storage and mocked app state, senders and center. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
const calls: { owner: string; command: { source: string; requestId: string } }[] = [];
const state = { currentState: 'active' };
Object.assign(globalThis, { recoveryCalls: calls, recoveryState: state });
const stubs = {
  '~/shell/release': 'export const canOpen=()=>true;',
  'react-native': 'export const AppState=globalThis.recoveryState;',
  react:
    'export function useState(){};export function useEffect(){};export function useSyncExternalStore(){}',
  '~/lib/rpc':
    "export class RpcError extends Error{}; export async function rpc(){return {ok:false,retry:false,error:'secret fault'}}",
  '~/notifications/client':
    'export async function center(command,owner){globalThis.recoveryCalls.push({command,owner});return {ok:true}}',
  './store': 'export function refreshMyVideos(){}',
};
register(
  'data:text/javascript,' +
    encodeURIComponent(`const stubs=${JSON.stringify(stubs)};
export async function resolve(specifier,context,next){
  if(Object.hasOwn(stubs,specifier))return {url:'data:text/javascript,'+encodeURIComponent(stubs[specifier]),shortCircuit:true};
  if(specifier==='./queue-core')return next('~/videos/queue-core',context);
  return next(specifier,context);
}`)
);
const { outbox, setOutboxOwner, drainOutbox } = await import('~/workout/outbox');
const video = await import('~/videos/outbox');
const flush = () => new Promise((resolve) => setTimeout(resolve, 80));
await outbox.ready();
setOutboxOwner('a');
const set = {
  sessionId: 'secret session',
  exerciseId: 'secret exercise',
  setNo: 1,
  reps: 5,
  weightKg: null,
  holdSeconds: null,
  recordedAt: new Date().toISOString(),
};
const fail = () =>
  drainOutbox(
    async () => ({ error: 'secret fault' }),
    () => {}
  );
outbox.add(set);
await fail();
await flush();
assert.equal(calls.length, 0);
state.currentState = 'background';
outbox.add({ ...set, setNo: 2 });
await drainOutbox(
  async () => {
    throw { code: 'offline' };
  },
  () => {}
);
await flush();
assert.equal(calls.length, 0);
await fail();
await fail();
await flush();
assert.equal(calls.length, 1);
assert.equal(calls[0].command.source, 'workout');
assert.equal(calls[0].owner, 'a');
assert.equal(outbox.snapshot().length, 2);
const input = {
  clientId: 'secret-id',
  path: 'secret path',
  feelNote: 'secret note',
} as Parameters<typeof video.enqueueVideo>[1];
await video.enqueueVideo('a', input);
await video.drainVideos();
await video.drainVideos();
await flush();
assert.equal(calls.length, 2);
assert.equal(calls[1].command.source, 'video');
assert.equal(calls[1].owner, 'a');
assert.equal(video.videoStatusOf(input.clientId), 'failed');
assert.ok(!JSON.stringify(calls).includes('secret'));
setOutboxOwner('b');
outbox.add({ ...set, setNo: 3 });
await drainOutbox(
  async () => {
    setOutboxOwner('a');
    return { error: 'reject' };
  },
  () => {}
);
await flush();
assert.equal(calls.length, 2);
console.log(
  'Background sync tests passed for workout, videos, offline, repeated drains, foreground, retention, account switch and payload privacy'
);
