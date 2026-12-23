/**
 * COACH-UX-135 R2 — 붙인 자료(칩)를 그 보내기 · 그 대화 · 그 판(version)에 묶는다. 순수 함수가 아니라 실제 화면 코드를 잘라(vm) 돌린다:
 *  native/src/app/coach-chat.tsx 의 deliver · send · retry, native/src/coach/dock.tsx 의 open — 진짜 attach-model · thread-store · attach-store 와,
 *  흉내 낸 서버 답(성공 · 끊김 · 출처 없음 · 늦게 오는 답)으로. 모델 · 서버 · 네트워크는 부르지 않는다.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-send-attach-selftest.mts
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as M from '~/coach/attach-model';
import * as S from '~/coach/attach-store';
import { threadStore } from '~/coach/thread-store';
import * as SS from '~/coach/send-state';
import * as WM from '~/coach/withdraw-model';
import * as UX from '~/coach/i18n-ux';

let passed = 0;
const failed: string[] = [];
const check = (v: unknown, label: string) => {
  if (v) passed++;
  else {
    failed.push(label);
    console.error('  ✗ ' + label);
  }
};
const section = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
  } catch (e) {
    failed.push(`${name}: threw ${(e as Error).message}`);
    console.error(`  ✗ ${name}: threw`, e);
  }
};

const slice = (file: string, from: string, to: string, expose: string) => {
  const src = readFileSync(file, 'utf8');
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`slice not found in ${file}: ${from}`);
  return ts.transpileModule(src.slice(a, b) + `\n globalThis.__probe = ${expose};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
};
const withdrawn: unknown[] = [];
const CHAT = slice('native/src/app/coach-chat.tsx', '  const deliver = async', '  /* 첫 화면 추천', '{ deliver, send, retry }');

type Detail = { caps?: string[]; threadId: string; requestId: string; attach?: unknown; said?: string };
type Reply = unknown | Promise<unknown>;
const ok = { reply: 'ok', messageId: 'm', left: 4, adjusts: [], goal: null, act: null, cards: [] };

/** 코치 대화 화면의 보내기 길 — ctx.attach 는 화면의 칩 상태, ctx.shown.key 는 열린 대화 */
function chat(open: string, chip: M.ChipState, answers: Reply[]) {
  const store = threadStore(`owner-${Math.random()}`);
  store.setOpen(open);
  const calls: Detail[] = [];
  const ctx: Record<string, unknown> = {
    ...M,
    store,
    attach: chip,
    shown: { key: open, record: null, messages: [], saved: true },
    general: { consented: true, left: 5 },
    composerGate: SS.composerGate,
    gateNotice: () => null,
    fixture: null,
    applyFollow() {},
    setNotice() {},
    /* COACH-V2-1216 — 저절로 열기 · 제한된 답 · 앞 제안 거두기(규칙은 native-coach-v2-selftest 가 본다) */
    setLocalHit() {},
    navNow: () => 0,
    COACH_CAPS: ['view', 'receipt'],
    workoutView: () => undefined,
    intake: false,
    followGreeting: false,
    paused: false,
    retireCards: (m: unknown[]) => m,
    /* 거둔 단추(COACH-V2-5000-R2 P0) — 어느 카드를 닫을지는 진짜 규칙으로, 화면 저장소만 빈 것으로 */
    withdrawTargets: WM.withdrawTargets,
    reconcileWithdrawn: async () => {},
    withdrawCards(list: unknown[]) {
      withdrawn.push(...list);
    },
    coachCacheEpoch: () => 1,
    coachRpc: async (_n: string, said: string, _src: unknown, detail: Detail) => {
      calls.push({ ...JSON.parse(JSON.stringify(detail)), said });
      const next = answers.shift();
      if (next === 'network') throw new Error('offline');
      return await next;
    },
    mainId: { current: null },
    mainTries: { current: 0 },
    dropCoachThread() {},
    owner: 'owner-a',
    toast() {},
    t: { chatResend: 'resend', chatMainRestarted: 'restarted' },
    sendFailureOf: SS.sendFailureOf,
    setGeneral() {},
    refreshGeneral: async () => {},
    uxCopy: () => ({ attachGone: 'gone' }),
    ux: { attachUnavailable: 'attach-unavailable' },
    /* 서버가 목록에서 알린 기능(R2) — 기본은 새 서버 */
    serverFeatures: { current: { attach: true, search: true } },
    locale: 'ko',
    failureText: () => 'failed',
    generalAfterReply: SS.generalAfterReply,
    setShown() {},
    titleFromText: (s: string) => s,
  };
  ctx.setAttach = (fn: unknown) => {
    ctx.attach = typeof fn === 'function' ? (fn as (c: unknown) => unknown)(ctx.attach) : fn;
  };
  vm.runInNewContext(CHAT, ctx);
  const probe = (ctx as { __probe: { send: (s: string) => void; retry: (id: string, s: string) => void } }).__probe;
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return {
    ctx,
    store,
    calls,
    chip: () => ctx.attach as M.ChipState,
    setChip: (fn: (c: M.ChipState) => M.ChipState) => (ctx.setAttach as (f: unknown) => void)(fn),
    openThread(k: string) {
      store.setOpen(k);
      ctx.shown = { key: k, record: null, messages: [], saved: true };
    },
    async send(s: string) {
      probe.send(s);
      await flush();
    },
    async retry(id: string, s: string) {
      probe.retry(id, s);
      await flush();
    },
    flush,
  };
}

const side = { label: 'A', atSec: 3.1, moved: false, flipped: false, zoom: 1 };
const compare = { kind: 'compare' as const, a: side, b: { ...side, label: 'B' }, note: null };
const calendar = { kind: 'calendar' as const, date: '2026-12-11', timeZone: 'Asia/Seoul', eventId: null };
/** 화면이 하는 그대로: 미리보기 → (메모) → '붙이기'(그때 열린 대화에 묶음) */
const staged = (a: M.ChipState extends infer X ? (X extends { a: infer A } ? A : never) : never): M.ChipState => ({ a, on: false } as M.ChipState);
const include = (s: M.ChipState, thread: string) => (M.chipAfter as unknown as (s: M.ChipState, e: unknown, t?: string) => M.ChipState)(s, 'include', thread);
const event = (s: M.ChipState, e: unknown, t?: string) => (M.chipAfter as unknown as (s: M.ChipState, e: unknown, t?: string) => M.ChipState)(s, e, t);

await section('First consultation stays out of an attachment or a paused conversation', async () => {
  const h = chat('thread-a', include(staged(calendar), 'thread-a'), [ok, ok, ok]);
  h.ctx.intake = true;
  await h.send('record');
  check(h.calls[0]?.attach != null && !h.calls[0].caps?.includes('first-session'), 'record keeps its source');
  await h.send('제구가 흔들려요');
  check(h.calls[1]?.caps?.includes('first-session') === true, 'first chat opts in');
  h.ctx.paused = true;
  await h.send('일반 질문');
  check(h.calls[2]?.caps?.includes('first-session') === false, 'paused chat is ordinary');
});

await section('A success consumes the chosen chip once (success-probe)', async () => {
  for (const [name, start] of [
    ['calendar', staged(calendar)],
    ['compare', staged(compare)],
    ['compare+note', event(staged(compare), { note: 'my note' })],
    ['compare note-only', event(event(staged(compare), { note: 'my note' }), 'noteOnly')],
  ] as const) {
    const h = chat('thread-a', include(start, 'thread-a'), [ok, ok]);
    await h.send('first');
    await h.send('second without include');
    check(h.calls[0]?.attach != null, `A ${name}: first message carries the included chip`);
    check(h.calls[1] && h.calls[1].attach === undefined, `A ${name}: an unrelated second message carries nothing (${JSON.stringify(h.calls[1]?.attach ?? null)})`);
    check(h.chip() === null, `A ${name}: chip consumed after success`);
  }
});

await section('B failed send + edited note keeps the same payload under the same request ID (retry-probe)', async () => {
  const h = chat('thread-a', include(event(event(staged(compare), { note: 'user typed note' }), 'noteOnly'), 'thread-a'), ['network', ok]);
  await h.send('first');
  const first = h.calls[0];
  check(first?.attach && (first.attach as { kind: string }).kind === 'compareNote', 'B: first send was note-only');
  check(h.chip() === null, 'B: the chip left the composer with the failed message');
  /* 그새 사용자가 새 칩을 잡아 메모를 바꿔 붙였다 — 다시 보내기는 그 칩을 쓰지도 걷지도 않는다 */
  h.setChip(() => include(event(event(staged(compare), { note: 'replacement' }), 'noteOnly'), 'thread-a'));
  await h.retry(first.requestId, 'first');
  const again = h.calls[1];
  check(again?.requestId === first.requestId, 'B: retry uses the same request ID');
  check(JSON.stringify(again?.attach) === JSON.stringify(first.attach), `B: retry payload identical to the original (${JSON.stringify(again?.attach)})`);
  check(h.chip()?.on === true && h.chip()?.note === 'replacement', 'B: the newer chip is neither sent nor consumed by the retry');
  /* 지운 뒤 다시 보내도 처음 것 그대로 — 같은 번호에 다른 자료를 싣지 않는다 */
  const h2 = chat('thread-a', include(staged(calendar), 'thread-a'), ['network', ok]);
  await h2.send('q');
  h2.setChip((c) => event(c, 'dismiss'));
  await h2.retry(h2.calls[0].requestId, 'q');
  check(JSON.stringify(h2.calls[1]?.attach) === JSON.stringify(h2.calls[0]?.attach), 'B: retry after dismissing the chip still re-sends exactly the original payload (same request)');
  /* 실패 → 칩을 고쳐 붙인 새 글은 새 번호 · 새 칩 */
  const h3 = chat('thread-a', include(event(staged(compare), { note: 'old' }), 'thread-a'), ['network', ok, ok]);
  await h3.send('one');
  h3.setChip(() => include(event(staged(compare), { note: 'new' }), 'thread-a'));
  await h3.send('two');
  await h3.retry(h3.calls[0].requestId, 'one');
  const byReq = new Map(h3.calls.map((c) => [c.requestId, c]));
  check(h3.calls.length === 3 && (byReq.get(h3.calls[0].requestId)?.attach as { note?: string })?.note === 'old', 'B: the retried request keeps its own note');
  check((h3.calls[1].attach as { note?: string })?.note === 'new', 'B: the new message carries the edited note');
});

await section('C thread switch never carries or re-arms the chip', async () => {
  const h = chat('thread-a', include(event(staged(compare), { note: 'n' }), 'thread-a'), [ok, ok]);
  h.openThread('thread-b');
  await h.send('different subject');
  check(h.calls[0] && h.calls[0].attach === undefined, `C: message in another thread carries nothing (${JSON.stringify(h.calls[0]?.attach ?? null)})`);
  const back = event(h.chip(), { thread: 'thread-b' });
  check(back != null && !back.on, 'C: switching the open thread turns the chip back to preview');
  const returned = event(back, { thread: 'thread-a' });
  check(returned != null && !returned.on && M.attachToSend(returned, 'thread-a') === null, 'C: returning to the first thread does not re-arm it');
  const src = readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check(/if \(chipKey !== openKey\) \{[\s\S]{0,80}chipAfter\(cur, \{ thread: openKey \}\)/.test(src), 'C: screen disarms the chip when the open thread changes');
  check(/chipAfter\(cur, cur\?\.on \? 'exclude' : 'include', shown\?\.key \?\? null\)/.test(src), 'C: Include binds to the thread open at that tap');
});

await section('D emptying note-only never widens to A/B positions', async () => {
  const s = include(event(event(staged(compare), { note: 'only this' }), 'noteOnly'), 'thread-a');
  const emptied = event(s, { note: '' });
  check(emptied != null && !emptied.on, 'D: emptying the note in note-only turns inclusion off');
  check(M.attachToSend(emptied, 'thread-a') === null, `D: nothing is sent until a fresh Include (${JSON.stringify(M.attachToSend(emptied, 'thread-a'))})`);
  const h = chat('thread-a', emptied, [ok]);
  await h.send('without note');
  check(h.calls[0] && h.calls[0].attach === undefined, 'D: actual send carries no positions or timing');
  const widened = event(s, 'noteOnly');
  check(widened != null && !widened.on, 'D: switching note-only off (wider disclosure) also needs a fresh Include');
  const again = include(widened, 'thread-a');
  check(JSON.stringify(M.attachToSend(again, 'thread-a')) === JSON.stringify({ ...compare, note: 'only this' }), 'D: after a fresh Include the wider payload is sent as previewed');
});

await section('E the chip is spent by the send that took it; later answers never touch a newer chip', async () => {
  let resolve!: (v: unknown) => void;
  const h = chat('thread-a', include(staged(calendar), 'thread-a'), [new Promise((r) => (resolve = r)), ok]);
  await h.send('first');
  check(h.chip() === null, 'E: the included chip leaves the composer with the message (no silent second use while in flight)');
  await h.send('second while first in flight');
  check(h.calls[1] && h.calls[1].attach === undefined, 'E: a second message sent during the first one carries nothing');
  resolve(ok);
  await h.flush();
  const blocked = chat('thread-a', include(event(staged(compare), { note: 'mine' }), 'thread-a'), [{ blocked: 'no', why: 'consent' }, ok]);
  await blocked.send('first');
  const back = blocked.chip();
  check(back != null && !back.on && back.note === 'mine', 'E: a non-retryable refusal returns the text and the chip as preview only (needs a fresh Include)');
  await blocked.send('again');
  check(blocked.calls[1] && blocked.calls[1].attach === undefined, 'E: resending the returned text without Include carries nothing');
  let resolve2!: (v: unknown) => void;
  const h2 = chat('thread-a', include(event(staged(compare), { note: 'v1' }), 'thread-a'), [new Promise((r) => (resolve2 = r))]);
  await h2.send('first');
  h2.setChip(() => ({ a: calendar, on: false }) as M.ChipState);
  resolve2({ error: 'source gone', why: 'source' });
  await h2.flush();
  check(h2.chip()?.a.kind === 'calendar', 'E: a late "source gone" for the old message does not remove a newer chip');
  let resolve3!: (v: unknown) => void;
  const h3 = chat('thread-a', include(staged(calendar), 'thread-a'), [new Promise((r) => (resolve3 = r))]);
  await h3.send('first');
  h3.setChip(() => ({ a: calendar, on: false }) as M.ChipState);
  resolve3({ error: 'blocked', why: 'consent', blocked: 'x' });
  await h3.flush();
  check(h3.chip()?.on === false && h3.chip()?.a.kind === 'calendar', 'E: a late refusal does not overwrite a chip staged after the send');
});

await section('H a stale retry callback never sends A’s failed message or attachment to thread B', async () => {
  const h = chat('thread-a', include(event(staged(compare), { note: 'A note' }), 'thread-a'), ['network', ok]);
  await h.send('message for A');
  const failedA = h.calls[0];
  h.openThread('thread-b');
  h.setChip(() => include(event(staged(compare), { note: 'B only' }), 'thread-b'));
  /* A 의 실패 줄이 그린 '다시 보내기'가 늦게 불렸다(B 가 열린 뒤) — 넘긴 글도 엉뚱하다 */
  await h.retry(failedA.requestId, 'text from B composer');
  check(h.calls.length === 1, `H: a stale retry while another thread is open sends nothing (${h.calls.length} calls)`);
  check(h.store.pending('thread-a')[0]?.state === 'failed' && h.store.pending('thread-b').length === 0, 'H: A keeps its failed row; nothing appears in B');
  check(h.chip()?.thread === 'thread-b' && h.chip()?.note === 'B only', 'H: B’s own chip is untouched');
  h.openThread('thread-a');
  await h.retry(failedA.requestId, 'ignored callback text');
  const again = h.calls[1];
  check(again?.threadId === 'thread-a' && again.requestId === failedA.requestId && again.said === 'message for A' && JSON.stringify(again.attach) === JSON.stringify(failedA.attach), 'H: back in A, retry resends the stored text and frozen attachment under the same ID');
});

/* ───── C04: 보내는 중 쓴 초안 · 늦은 거절 · 지운 대화 ───── */
await section('I typed-ahead draft survives a late server refusal; the failed message stays recoverable', async () => {
  let reject!: (v: unknown) => void;
  const h = chat('thread-a', null, [new Promise((r) => (reject = r))]);
  await h.send('earlier message');
  h.store.setDraft('thread-a', 'new draft typed while busy');
  reject({ blocked: 'limit', why: 'daily', resetAt: '2026-12-12T15:00:00.000Z' });
  await h.flush();
  check(h.store.draft('thread-a') === 'new draft typed while busy', `I: the typed-ahead draft is kept as is (${JSON.stringify(h.store.draft('thread-a'))})`);
  const row = h.store.pending('thread-a')[0];
  check(row?.state === 'failed' && row.text === 'earlier message', 'I: the refused message stays as a failed row (not merged into the draft, not auto-retried)');
  check(h.calls.length === 1, 'I: nothing was resent automatically');
  check(h.store.takeBack(row.requestId) === null && h.store.draft('thread-a') === 'new draft typed while busy', 'I: “Edit” on that row does not overwrite the current draft');
  h.store.setDraft('thread-a', '');
  check(h.store.takeBack(row.requestId) === 'earlier message' && h.store.draft('thread-a') === 'earlier message', 'I: once the composer is empty, Edit brings the failed text back');
  const long = chat('thread-a', null, [{ blocked: 'limit', why: 'daily' }]);
  await long.send('x'.repeat(400));
  check(long.store.draft('thread-a') === 'x'.repeat(400), 'I: with an empty composer the refused text simply comes back (no 500-char merge)');
});

await section('J a late refusal restores the OFF chip only to its still-open original thread', async () => {
  for (const [name, after] of [
    ['another thread opened', (h: ReturnType<typeof chat>) => h.openThread('thread-b')],
    ['original thread deleted', (h: ReturnType<typeof chat>) => h.store.forget('thread-a')],
  ] as const) {
    let reject!: (v: unknown) => void;
    const h = chat('thread-a', include(event(staged(compare), { note: 'mine' }), 'thread-a'), [new Promise((r) => (reject = r)), ok]);
    await h.send('previous send');
    after(h);
    reject({ blocked: 'provider unavailable', why: 'outage' });
    await h.flush();
    check(h.chip() === null, `J: ${name} — the old chip is not put back into the composer (${JSON.stringify(h.chip())})`);
  }
  let reject!: (v: unknown) => void;
  const h = chat('thread-a', include(event(staged(compare), { note: 'mine' }), 'thread-a'), [new Promise((r) => (reject = r))]);
  await h.send('previous send');
  reject({ blocked: 'provider unavailable', why: 'outage' });
  await h.flush();
  check(h.chip()?.on === false && h.chip()?.note === 'mine', 'J: same thread still open — the chip comes back as preview only');
});

/* ───── 3절: 코치 단추(dock.tsx open) — 누른 순간을 찍고, 기다린 뒤에도 같은 누름 · 계정 · 화면 · 탭일 때만 연다 ───── */
const DOCK = slice('native/src/coach/dock.tsx', '  const open = async () => {', '  const press = (x:', 'open');
type Live = { owner: string | null; route: string | null; tab: string | null; shown: string; alive: boolean };
function dock(opts: { owner?: string | null; route?: string; tab?: string; mine?: { active: boolean } | null; canOpen?: boolean; deferred?: boolean; locale?: 'ko' | 'en' | 'ja'; interactive?: boolean }) {
  const owner = opts.owner === undefined ? 'owner-a' : opts.owner;
  const route = opts.route ?? 'calendar-a';
  const tab = opts.tab ?? '/today';
  const waiting: ((v: unknown) => void)[] = [];
  const failing: ((e: unknown) => void)[] = [];
  const toasts: string[] = [];
  const nav: string[] = [];
  const live: { current: Live } = { current: { owner, route, tab, shown: 'circle', alive: true } };
  const ctx: Record<string, unknown> = {
    ...S,
    owner,
    topKey: route,
    shell: { active: tab, openCoachTab: () => nav.push('coach-tab') },
    shown: 'circle',
    /* 가려진 화면의 동그라미는 눌리지 않는다(native/src/coach/dock.tsx dockAcceptsInput) */
    interactive: opts.interactive ?? true,
    /* S 가 하단바 옆 제자리에 서 있다(투구 레슨 질문 칸에 가 있거나 오가는 중이 아니다) */
    home: true,
    lastOpen: { current: 0 },
    activation: { current: 0 },
    dockNow: live,
    feedback: { stretch: false },
    pulse: { set() {} },
    glassTapPulse: () => 0,
    Haptics: { selectionAsync: async () => {} },
    devCoachFixture: () => null,
    mine: opts.mine === undefined ? null : opts.mine,
    rpc: () =>
      opts.deferred === false
        ? Promise.resolve({ active: true, unread: 0 })
        : new Promise((r, j) => {
            waiting.push(r);
            failing.push(j);
          }),
    toast: (t: string) => toasts.push(t),
    uxCopy: UX.uxCopy,
    appLocale: opts.locale ?? 'ko',
    canOpen: () => opts.canOpen ?? true,
    sourceRect: () => null,
    noteCoachLaunch() {},
    pushOpen: (p: string) => nav.push(p),
    Date,
  };
  vm.runInNewContext(DOCK, ctx);
  const open = (ctx as unknown as { __probe: () => Promise<void> }).__probe;
  const answer = { active: true, unread: 0 };
  /** 마지막(또는 i 번째) 상태 물음에 답한다 */
  return { ctx, nav, live, open, toasts, release: (i = waiting.length - 1, v: unknown = answer) => waiting[i]?.(v), fail: (i = failing.length - 1) => failing[i]?.(new Error('offline')) };
}
const cal = (date: string) => JSON.stringify({ kind: 'calendar', date, timeZone: 'Asia/Seoul', eventId: null });
const reset = () => {
  S.clearStagedAttach();
  for (const k of ['calendar-a', 'calendar-b']) S.putCoachAttach(k, 'id', null, '');
};

await section('F dock activation is snapshotted at tap and invalidated when it no longer applies', async () => {
  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  let d = dock({});
  let p = d.open();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-12'));
  d.release();
  await p;
  check(d.nav.join() === '/coach-chat', 'F: same account/screen/tab — chat still opens after the deferred status');
  check(S.peekCoachAttach('owner-a') === null, `F: a candidate that changed while waiting is not staged (${JSON.stringify(S.peekCoachAttach('owner-a'))})`);

  const cases: [string, (l: Live) => void][] = [
    ['account changed', (l) => (l.owner = 'owner-b')],
    ['route changed', (l) => (l.route = 'calendar-b')],
    ['tab changed', (l) => (l.tab = '/training')],
    ['dock hidden', (l) => (l.shown = 'hidden')],
    ['dock unmounted', (l) => (l.alive = false)],
  ];
  for (const [name, change] of cases) {
    reset();
    S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
    d = dock({});
    p = d.open();
    change(d.live.current);
    d.release();
    await p;
    check(d.nav.length === 0, `F: ${name} while waiting — no navigation (${d.nav.join()})`);
    check(S.peekCoachAttach('owner-a') === null && S.peekCoachAttach('owner-b') === null, `F: ${name} while waiting — nothing staged`);
  }

  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  d = dock({});
  const first = d.open();
  (d.ctx.lastOpen as { current: number }).current = 0;
  const second = d.open();
  d.release(1);
  await second;
  d.release(0);
  await first;
  check(d.nav.join() === '/coach-chat', `F: rapid taps — only the latest activation navigates (${d.nav.join()})`);

  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  d = dock({ owner: null });
  p = d.open();
  d.release();
  await p;
  check(S.peekCoachAttach(null) === null && S.peekCoachAttach('owner-b') === null, 'F: unknown owner at tap stages nothing anyone can read');

  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  d = dock({ canOpen: false });
  p = d.open();
  d.release();
  await p;
  check(S.peekCoachAttach('owner-a') === null, 'F: chat not allowed (locked) — nothing staged');

  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  d = dock({});
  p = d.open();
  S.putCoachAttach('calendar-a', 'id', null, '');
  d.release();
  await p;
  check(S.peekCoachAttach('owner-a') === null, 'F: source screen withdrew its item while waiting — stale candidate removed');

  reset();
  S.putCoachAttach('calendar-a', 'id', null, cal('2026-12-11'));
  d = dock({ mine: { active: true }, interactive: false });
  await d.open();
  check(d.nav.length === 0 && S.peekCoachAttach('owner-a') === null, 'F: a covered circle opens nothing and stages nothing');
  d = dock({ mine: { active: true } });
  await d.open();
  check(d.nav.join() === '/coach-chat' && (S.peekCoachAttach('owner-a') as { date?: string } | null)?.date === '2026-12-11', 'F: positive — status known, the tapped item is staged for the same owner and chat opens');
  check(S.peekCoachAttach('owner-b') === null && S.peekCoachAttach(null) === null, 'F: positive — another or unknown owner cannot read it');
  reset();
});

await section('G attach-store requires an exact known owner', () => {
  reset();
  S.stageCoachAttach('owner-a', { kind: 'calendar', date: '2026-12-11', timeZone: 'Asia/Seoul', eventId: null }, 1000);
  check(S.peekCoachAttach(null, 1001) === null, 'G: peek(null) cannot read an owner’s staged preview');
  check(S.peekCoachAttach('owner-b', 1001) === null && S.peekCoachAttach('owner-a', 1001) !== null, 'G: only the same owner reads it');
  S.stageCoachAttach(null, { kind: 'calendar', date: '2026-12-11', timeZone: 'Asia/Seoul', eventId: null }, 1000);
  check(S.peekCoachAttach(null, 1001) === null && S.peekCoachAttach('owner-b', 1001) === null, 'G: a null owner cannot stage');
  reset();
});

await section('K cold offline status lookup is not treated as “not started”', async () => {
  for (const locale of ['ko', 'en', 'ja'] as const) {
    reset();
    const d = dock({ locale });
    const p = d.open();
    d.fail();
    await p;
    check(d.nav.length === 0, `K ${locale}: an offline status lookup does not open onboarding or chat (${d.nav.join()})`);
    check(d.toasts.length === 1 && d.toasts[0] === UX.uxCopy(locale).dockOffline, `K ${locale}: a localized network retry message is shown (${JSON.stringify(d.toasts)})`);
  }
  reset();
  const n = dock({});
  const p = n.open();
  n.release(0, { active: false, unread: 0 });
  await p;
  check(n.nav.join() === '/coach-start' && n.toasts.length === 0, `K control: a real “not started” answer still opens the start screen (${n.nav.join()})`);
});

await section('L Edit on a failed row explains instead of silently doing nothing when the composer has text', async () => {
  const src = readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check(/onEdit=\{\(\) => \{\s*if \(store\.takeBack\(p\.requestId\) === null\) setNotice\(ux\.editKeepsDraft\);/.test(src), 'L: the screen shows editKeepsDraft when Edit cannot take the text back');
  for (const l of ['ko', 'en', 'ja'] as const) check(typeof (UX.uxCopy(l) as { editKeepsDraft?: unknown }).editKeepsDraft === 'string', `L: ${l} editKeepsDraft copy exists`);
});

await section('M goal follow card answers carry the displayed goal version and reload when it changed', async () => {
  const src = readFileSync('native/src/coach/goal-card.tsx', 'utf8');
  check(/setShown\(r\.ok \? \(r\.goal \?\? null\) : null\)/.test(src), 'M: the card keeps the version loadCoachGoal returned');
  check(/'coach-chat\.answerCoachGoal', shown \? \{ \.\.\.a, goal: shown \} : a\)/.test(src), 'M: every answer sends that version back');
  check(/r\.code === 'stale'[\s\S]{0,80}setTick/.test(src), 'M: a stale answer reloads the card instead of letting the old card be tapped again');
});

await section('N armcare chips only for safe routine names (never the pain routine)', async () => {
  for (const title of ['통증 루틴', '팔꿈치 통증 관리', '재활 루틴']) check(M.workAttachOf('armcare', title, 'planned', []) === null, `N: no armcare chip for "${title}"`);
  check(M.workAttachOf('armcare', '보통 루틴', 'planned', [])?.kind === 'armcare', 'N control: a safe routine name still makes a chip');
  check(M.workAttachOf('workout', '통증 없는 하체 날', 'planned', [])?.kind === 'workout', 'N control: workout chips are unaffected');
  const src = readFileSync('native/src/app/training-armcare.tsx', 'utf8');
  /* 2026-12-15 암케어 단계 선택 뒤: 통증 날은 custom.pain 하나로 막고, 고른 루틴이 지금 판정과 같을 때만 붙인다 */
  check(/useCoachAttach\(\s*custom\.kind === 'routine' && custom\.routine && custom\.routine\.kind === custom\.decision\.kind && !custom\.off && !custom\.pain\s*\?/.test(src), 'N: the armcare screen does not offer a chip on a pain day');
});

await section('O a known legacy server (no attach feature) keeps the draft and explains instead of spending a turn', async () => {
  for (const legacy of [{ attach: false, search: false }, null]) {
    const h = chat('thread-a', include(event(staged(compare), { note: 'n' }), 'thread-a'), [ok]);
    (h.ctx.serverFeatures as { current: unknown }).current = legacy;
    const notices: unknown[] = [];
    h.ctx.setNotice = (v: unknown) => notices.push(v);
    h.store.setDraft('thread-a', 'question with chip');
    await h.send('question with chip');
    check(h.calls.length === 0, `O ${JSON.stringify(legacy)}: nothing is sent to a server that would drop the attachment and charge a turn`);
    check(notices.includes('attach-unavailable'), `O ${JSON.stringify(legacy)}: the attachment-unavailable notice is shown`);
    check(h.store.draft('thread-a') === 'question with chip' && h.store.pending('thread-a').length === 0, `O ${JSON.stringify(legacy)}: the draft is kept and no pending row is made`);
    check(h.chip()?.on === true, `O ${JSON.stringify(legacy)}: the chip stays so the player can remove it and send plain`);
  }
  const plain = chat('thread-a', null, [ok]);
  (plain.ctx.serverFeatures as { current: unknown }).current = null;
  await plain.send('plain old chat');
  check(plain.calls.length === 1 && plain.calls[0].attach === undefined, 'O control: unadorned chat still works on an old server');
  const src = readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check((src.match(/serverFeatures\.current = featuresOf\(list\)/g) ?? []).length >= 3, 'O: every thread-list load records the server features');
});

await section('R a retry with a frozen attachment is gated when the server is later legacy or unknown', async () => {
  for (const legacy of [{ attach: false, search: false }, null]) {
    const h = chat('thread-a', include(event(staged(compare), { note: 'n' }), 'thread-a'), ['network', ok]);
    const notices: unknown[] = [];
    h.ctx.setNotice = (v: unknown) => notices.push(v);
    await h.send('with chip');
    const failed = h.calls[0];
    check(h.store.pending('thread-a')[0]?.state === 'failed', `R ${JSON.stringify(legacy)}: (setup) the first attempt failed offline`);
    (h.ctx.serverFeatures as { current: unknown }).current = legacy;
    await h.retry(failed.requestId, 'with chip');
    check(h.calls.length === 1, `R ${JSON.stringify(legacy)}: the frozen attachment is not resent to a legacy/unknown server (${h.calls.length} calls)`);
    check(notices.includes('attach-unavailable'), `R ${JSON.stringify(legacy)}: the attachment-unavailable notice is shown`);
    check(h.store.pending('thread-a')[0]?.state === 'failed', `R ${JSON.stringify(legacy)}: the failed row stays retryable`);
    (h.ctx.serverFeatures as { current: unknown }).current = { attach: true, search: true };
    await h.retry(failed.requestId, 'with chip');
    check(h.calls.length === 2 && h.calls[1].requestId === failed.requestId && JSON.stringify(h.calls[1].attach) === JSON.stringify(failed.attach), `R ${JSON.stringify(legacy)}: once the server supports it, the same row retries with the same ID and frozen payload`);
  }
  const plain = chat('thread-a', null, ['network', ok]);
  await plain.send('plain');
  (plain.ctx.serverFeatures as { current: unknown }).current = null;
  await plain.retry(plain.calls[0].requestId, 'plain');
  check(plain.calls.length === 2 && plain.calls[1].attach === undefined, 'R control: a plain retry still works on a legacy server');
});

await section('P thread search falls back to title-only filtering when the server has no search', async () => {
  const src = readFileSync('native/src/coach/thread-list.tsx', 'utf8');
  check(/setCanSearch\(featuresOf\(r\)\.search\)/.test(src), 'P: the list remembers whether the server can search');
  check(/const searching = q\.length > 0 && canSearch;/.test(src) && /listRowsOf\(list, canSearch \? '' : query\)/.test(src), 'P: without server search the list filters titles locally instead of calling searchCoachChats');
  check(JSON.stringify(SS.featuresOf({ ok: true })) === JSON.stringify({ attach: false, search: false }), 'P: a response without the flag means a legacy server');
  check(JSON.stringify(SS.featuresOf({ ok: true, features: { attach: true, search: true } })) === JSON.stringify({ attach: true, search: true }), 'P: the new server flag is read');
  check(JSON.stringify(SS.featuresOf(null)) === JSON.stringify({ attach: false, search: false }), 'P: a missing list means unknown (treated as legacy)');
});

await section('Q attach copy says only a typed, included note can be sent — never saved notes or media', async () => {
  const want = {
    ko: { hint: ['직접 쓰고 붙인 메모만', '저장된 메모'], video: ['직접 써서 붙인 메모만', '저장된 메모'] },
    en: { hint: ['note you type here and include', 'Saved notes'], video: ['note you type here and include', 'Saved notes'] },
    ja: { hint: ['入力して添付したメモだけ', '保存済みのメモ'], video: ['入力して添付したメモだけ', '保存済みのメモ'] },
  } as const;
  for (const l of ['ko', 'en', 'ja'] as const) {
    const u = UX.uxCopy(l) as Record<string, unknown>;
    check(want[l].hint.every((w) => String(u.attachHint).includes(w)), `Q ${l}: attachHint explains typed included notes only (${String(u.attachHint)})`);
    check(want[l].video.every((w) => String(u.attachNoVideo).includes(w)), `Q ${l}: attachNoVideo explains typed included notes only (${String(u.attachNoVideo)})`);
    check(typeof u.attachUnavailable === 'string' && !String(u.attachHint).includes('—') && !String(u.attachNoVideo).includes('—'), `Q ${l}: attachUnavailable copy exists, no em dashes`);
  }
});

if (failed.length) {
  console.error(`native coach send/attach: ${failed.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`native coach send/attach: ${passed} checks passed (real screen code slices · mocked server answers — no model/network)`);
