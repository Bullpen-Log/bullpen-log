/**
 * COACH-AUDIT-FIX-DEC11 14 — 코치 화면이 기다리는 동안 계정이 바뀌면(A → B) A 의 답을 B 의 것으로 쓰지 않는다.
 * COACH-AUDIT-FIX-DEC11 19 — 열린 대화를 다시 확인했는데 서버가 거절하면(없는 대화가 아님) 앞서 보이던 글 · 동의 화면을 걷는다(고른 대화 · 쓰던 글은 그대로).
 * 실제 소스(native/src/app/coach-chat.tsx · native/src/coach/settings-content.tsx)의 네 곳을 TypeScript 로 떼어 그대로 돌린다 —
 * 서버 부르기는 손으로 끝내는 약속, 계정은 바꿀 수 있는 가짜 셸, 나머지는 기록만 하는 가짜. 화면 · 서버 없음.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-wiring-selftest.mts
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';

let passed = 0;
const failed: string[] = [];
const check = (ok: boolean, label: string) => (ok ? passed++ : failed.push(label));

const gateMod = await import('~/coach/owner-gate').catch(() => null);

function sourceOf(path: string) {
  const text = readFileSync(path, 'utf8');
  return { text, file: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) };
}
/** 조건에 맞는 첫 마디 */
function find(file: ts.SourceFile, test: (n: ts.Node) => boolean): ts.Node | null {
  let hit: ts.Node | null = null;
  const walk = (n: ts.Node) => {
    if (hit) return;
    if (test(n)) hit = n;
    else n.forEachChild(walk);
  };
  walk(file);
  return hit;
}
/*
 * 떼어 낸 함수를 JS 로 옮겨 그 함수가 쓰는 이름을 scope 에서 찾게 한다 — 준 이름은 그 값, 모르는 이름은 기록만 하는 가짜.
 * 전역(Promise · JSON …)은 그대로.
 */
function run(expr: ts.Node, file: ts.SourceFile, scope: Record<string, unknown>, calls: string[]) {
  const js = ts.transpileModule(`__out = (${expr.getText(file)});`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const fake = (name: string) => (...a: unknown[]) => {
    calls.push(`${name}(${a.map((x) => (typeof x === 'function' ? 'fn' : JSON.stringify(x))).join(',')})`);
    return undefined;
  };
  const proxy = new Proxy(scope, {
    has: (_t, k) => typeof k === 'string' && k !== '__out' && k !== 'holder' && k !== 'scope' && !(k in globalThis),
    get: (t, k) => (typeof k === 'string' && k in t ? t[k] : typeof k === 'string' ? fake(k) : undefined),
  });
  const holder: { __out?: unknown } = {};
  new Function('scope', 'holder', `with (scope) { ${js.replace('__out =', 'holder.__out =')} }`)(proxy, holder);
  return holder.__out;
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const tick = () => new Promise<void>((r) => setImmediate(r));

/** 바꿀 수 있는 셸 계정 + 서버가 알려 준 언어를 받는 곳(계정 이름과 함께 기록) */
function world() {
  const shell = { owner: 'A' as string | null };
  const remembered: [string, string | null][] = [];
  const calls: string[] = [];
  const base = {
    dockShellNow: () => ({ owner: shell.owner }),
    rememberServerCoachLocale: (locale: string, owner: string | null) => remembered.push([locale, owner]),
    ownerGate: gateMod?.ownerGate,
    shellOwner: () => shell.owner,
  };
  return { shell, remembered, calls, base };
}

/* ─── 1. coach-chat openInitial — 대화 목록을 기다리는 동안 B 로 ─── */
{
  const { text, file } = sourceOf('native/src/app/coach-chat.tsx');
  const decl = find(file, (n) => ts.isVariableDeclaration(n) && n.name.getText(file) === 'openInitial') as ts.VariableDeclaration | null;
  const fn = decl?.initializer && ts.isCallExpression(decl.initializer) ? decl.initializer.arguments[0] : null;
  check(!!fn, 'openInitial: found in coach-chat.tsx');
  for (const switchTo of ['B', 'A'] as const) {
    const w = world();
    const rpc = deferred<unknown>();
    const scope = {
      ...w.base,
      coachRpc: () => rpc.promise,
      entry: null,
      live: { current: true },
      owner: 'A',
      generalOf: (l: { style: { locale: string; coach: string } }) => ({ coach: l.style.coach, locale: l.style.locale, consented: true }),
      store: { lastViewed: () => null, isBusyDraft: () => false, newDraft: () => 'd1', setOpen: () => {} },
      mainId: { current: null },
      labels: { current: new Map() },
      pickOpenThread: () => ({ kind: 'thread', id: 't1' }),
    };
    const f = fn ? (run(fn, file, scope, w.calls) as () => Promise<void>) : null;
    const p = f?.();
    w.shell.owner = switchTo;
    rpc.resolve({ ok: true, style: { locale: 'ja', coach: 'park' }, threads: [], mainId: 't1', block: null });
    await p;
    await tick();
    if (switchTo === 'B') {
      check(!w.remembered.some(([, o]) => o === 'B'), `openInitial A→B: A's server locale is never tagged with B ${JSON.stringify(w.remembered)}`);
      check(!w.calls.some((c) => c.startsWith('setGeneral(') || c.startsWith('rememberCoachId(')), `openInitial A→B: no stale coach/consent UI stored ${JSON.stringify(w.calls)}`);
    } else {
      check(JSON.stringify(w.remembered) === JSON.stringify([['ja', 'A']]), `openInitial A→A: locale remembered for A ${JSON.stringify(w.remembered)}`);
      check(w.calls.some((c) => c.startsWith('setGeneral(')), `openInitial A→A: UI still updated ${JSON.stringify(w.calls)}`);
    }
  }
  check(!/rememberServerCoachLocale\([^)]*dockShellNow\(\)\.owner\)/.test(text), 'coach-chat: no call passes the live shell owner after an await');
}

/* ─── 2. coach-chat agree — 동의 저장 · 목록 읽기를 기다리는 동안 B 로 ─── */
{
  const { file } = sourceOf('native/src/app/coach-chat.tsx');
  const decl = find(file, (n) => ts.isVariableDeclaration(n) && n.name.getText(file) === 'agree') as ts.VariableDeclaration | null;
  check(!!decl?.initializer, 'agree: found in coach-chat.tsx');
  for (const at of ['agree', 'list'] as const) {
    for (const switchTo of ['B', 'A'] as const) {
      const w = world();
      const first = deferred<unknown>();
      const second = deferred<unknown>();
      let n = 0;
      const scope = {
        ...w.base,
        coachRpc: () => (n++ === 0 ? first.promise : second.promise),
        general: { coach: 'ai', locale: 'en', consent: { version: 'v1' }, consented: false },
        locale: 'en',
        owner: 'A',
        t: { weakTap: 'weak', tryAgain: 'again' },
        store: { open: () => null, isDraft: () => false },
        generalOf: (l: { style: { locale: string; coach: string } }) => ({ coach: l.style.coach, locale: l.style.locale, consented: true }),
      };
      const f = decl?.initializer ? (run(decl.initializer, file, scope, w.calls) as () => Promise<void>) : null;
      const p = f?.();
      if (at === 'agree') w.shell.owner = switchTo;
      first.resolve({ ok: true });
      await tick();
      if (at === 'list') w.shell.owner = switchTo;
      second.resolve({ ok: true, style: { locale: 'ja', coach: 'park' }, threads: [], block: null });
      await p;
      await tick();
      if (switchTo === 'B') {
        check(!w.remembered.some(([, o]) => o === 'B'), `agree (switch during ${at}) A→B: locale not tagged with B ${JSON.stringify(w.remembered)}`);
        check(!w.calls.some((c) => c.startsWith('setGeneral(') || c.startsWith('rememberCoachId(')), `agree (switch during ${at}) A→B: no stale UI stored ${JSON.stringify(w.calls)}`);
      } else {
        check(JSON.stringify(w.remembered) === JSON.stringify([['ja', 'A']]), `agree (during ${at}) A→A: locale remembered for A ${JSON.stringify(w.remembered)}`);
      }
    }
  }
}

/* ─── 3. coach-chat 설정의 onStyle — 설정 화면이 알려 준 값은 그 값을 읽은 계정이 지금 계정일 때만 ─── */
{
  const { file } = sourceOf('native/src/app/coach-chat.tsx');
  const attr = find(file, (n) => ts.isJsxAttribute(n) && n.name.getText(file) === 'onStyle') as ts.JsxAttribute | null;
  const expr = attr?.initializer && ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : null;
  check(!!expr, 'onStyle handler: found in coach-chat.tsx');
  for (const live of ['B', 'A'] as const) {
    const w = world();
    w.shell.owner = live;
    const scope = { ...w.base, owner: 'A' };
    const f = expr ? (run(expr, file, scope, w.calls) as (s: unknown, from?: string | null) => void) : null;
    f?.({ coach: 'park', locale: 'ja' }, 'A');
    if (live === 'B') {
      check(!w.remembered.some(([, o]) => o === 'B'), `onStyle from A while B is signed in: locale not tagged with B ${JSON.stringify(w.remembered)}`);
      check(!w.calls.some((c) => c.startsWith('setGeneral(') || c.startsWith('rememberCoachId(')), `onStyle from A while B is signed in: no stale UI ${JSON.stringify(w.calls)}`);
    } else check(JSON.stringify(w.remembered) === JSON.stringify([['ja', 'A']]) && w.calls.some((c) => c.startsWith('setGeneral(')), `onStyle A→A: applied ${JSON.stringify(w.remembered)}`);
  }
}

/* ─── 4. settings-content 읽기 효과 — 셋을 기다리는 동안 B 로 ─── */
{
  const { text, file } = sourceOf('native/src/coach/settings-content.tsx');
  const effect = find(
    file,
    (n) => ts.isCallExpression(n) && n.expression.getText(file) === 'useEffect' && n.arguments[0]?.getText(file).includes("'coach-chat.loadCoachStyle'")
  ) as ts.CallExpression | null;
  const settleDecl = find(file, (n) => ts.isVariableDeclaration(n) && n.name.getText(file) === 'settle') as ts.VariableDeclaration | null;
  const settleFn = settleDecl?.initializer && ts.isCallExpression(settleDecl.initializer) ? settleDecl.initializer.arguments[0] : null;
  check(!!effect && !!settleFn, 'settings load effect and settle: found in settings-content.tsx');
  for (const switchTo of ['B', 'A'] as const) {
    const w = world();
    const all = deferred<unknown[]>();
    const styled: unknown[] = [];
    const scope: Record<string, unknown> = {
      ...w.base,
      focused: true,
      page: 'main',
      locale: 'en',
      t: { settingsLoadFailed: 'x' },
      styleViewOf: (s: { coach: string; locale: string }) => ({ coach: s.coach, locale: s.locale }),
      isCoachLocale: (x: unknown) => x === 'ko' || x === 'en' || x === 'ja',
      onStyle: (...a: unknown[]) => styled.push(a),
    };
    const coachRpc = () => new Promise(() => {});
    scope.coachRpc = coachRpc;
    scope.settle = settleFn ? run(settleFn, file, scope, w.calls) : null;
    /* Promise.all 은 진짜 — 셋을 한 약속으로 바꿔 손으로 끝낸다 */
    const realAll = Promise.all.bind(Promise);
    (Promise as unknown as { all: unknown }).all = () => all.promise;
    try {
      const body = effect ? (run(effect.arguments[0], file, scope, w.calls) as () => unknown) : null;
      body?.();
      w.shell.owner = switchTo;
      all.resolve([{ ok: true, style: { coach: 'park', locale: 'ja' }, threads: [] }, { ok: true, style: { coach: 'park', locale: 'ja' } }, { ok: true, view: { on: true } }]);
      await tick();
      await tick();
    } finally {
      (Promise as unknown as { all: unknown }).all = realAll;
    }
    if (switchTo === 'B') {
      check(!w.remembered.some(([, o]) => o === 'B'), `settings load A→B: locale not tagged with B ${JSON.stringify(w.remembered)}`);
      check(styled.length === 0 && !w.calls.some((c) => c.startsWith('setStyle(') || c.startsWith('setChat(')), `settings load A→B: no stale style/chat stored ${JSON.stringify(w.calls)}`);
    } else {
      check(JSON.stringify(w.remembered) === JSON.stringify([['ja', 'A']]), `settings load A→A: locale remembered for A ${JSON.stringify(w.remembered)}`);
      check(styled.length === 1 && w.calls.some((c) => c.startsWith('setStyle(')), 'settings load A→A: style shown and reported');
    }
  }
  check(!/rememberServerCoachLocale\([^)]*dockShellNow\(\)\.owner\)/.test(text), 'settings-content: no call passes the live shell owner after an await');
}

/* ─── 6. coach-chat loadThread — 같은 대화 다시 확인의 결과(감사 19) ─── */
{
  const { file } = sourceOf('native/src/app/coach-chat.tsx');
  const decl = find(file, (n) => ts.isVariableDeclaration(n) && n.name.getText(file) === 'loadThread') as ts.VariableDeclaration | null;
  const fn = decl?.initializer && ts.isCallExpression(decl.initializer) ? decl.initializer.arguments[0] : null;
  check(!!fn, 'loadThread: found in coach-chat.tsx');
  type Case = { label: string; reply: unknown; start?: { key: string } | null };
  const verified = { key: 't1', messages: ['earlier verified text'] };
  const runCase = async (c: Case) => {
    const calls: string[] = [];
    let shown: unknown = c.start === undefined ? verified : c.start;
    const store = {
      open: () => 't1',
      settle: (...a: unknown[]) => calls.push(`settle(${JSON.stringify(a)})`),
      markSaved: (k: string) => calls.push(`markSaved(${k})`),
      forget: (k: string) => calls.push(`forget(${k})`),
      moveDraft: (a: string, b: string) => calls.push(`moveDraft(${a},${b})`),
    };
    const scope = {
      store,
      owner: 'A',
      coachRpc: async () => c.reply,
      coachCacheEpoch: () => 1,
      setShown: (u: unknown) => {
        shown = typeof u === 'function' ? (u as (x: unknown) => unknown)(shown) : u;
      },
      shownOf: (k: string, r: { messages: unknown }) => ({ key: k, messages: r.messages }),
      generalOf: () => ({ consented: true }),
      cachedCoachId: () => null,
      positioned: { current: true },
      mainId: { current: 'main' },
      mainTries: { current: 0 },
      recoverMissing: () => ({ main: 'main', tries: 0 }),
      GONE_ERROR: 'gone',
    };
    const f = fn ? (run(fn, file, scope, calls) as (k: string) => Promise<void>) : null;
    await f?.('t1');
    return { shown, calls };
  };
  const ok = await runCase({ label: 'success', reply: { ok: true, messages: ['fresh'], savedRequests: [], block: null } });
  check(JSON.stringify(ok.shown) === JSON.stringify({ key: 't1', messages: ['fresh'] }) && ok.calls.includes('setFailed(null)'), `19 success: shows the verified thread ${JSON.stringify(ok)}`);
  const no = await runCase({ label: 'rejected', reply: { ok: false, missing: false, error: 'not started' } });
  check(no.shown === null, `19 authoritative rejection (missing:false): the earlier transcript and consent view are cleared ${JSON.stringify(no.shown)}`);
  check(no.calls.includes('setFailed("not started")'), `19 authoritative rejection: the server's reason is shown ${JSON.stringify(no.calls)}`);
  check(!no.calls.some((x) => x.startsWith('forget(') || x.startsWith('moveDraft(') || x.startsWith('dropCoachThread(')), `19 authoritative rejection: thread selection and draft are kept ${JSON.stringify(no.calls)}`);
  const other = await runCase({ label: 'rejected other', reply: { ok: false, missing: false, error: 'x' }, start: { key: 't2' } });
  check(other.shown === null, `19 opening t1 never keeps another thread's text (unchanged behaviour) ${JSON.stringify(other.shown)}`);
  const legacy = await runCase({ label: 'legacy rejected', reply: { ok: false, error: 'blocked' } });
  check(legacy.shown === null && !legacy.calls.some((x) => x.startsWith('forget(')), `19 old server rejection without the missing flag: cleared, thread kept ${JSON.stringify(legacy)}`);
  const gone = await runCase({ label: 'missing', reply: { ok: false, missing: true, error: 'gone' } });
  check(gone.calls.includes('dropCoachThread("A","t1")') && gone.calls.includes('forget(t1)'), `19 deleted thread: recovery unchanged (forget, drop cache) ${JSON.stringify(gone.calls)}`);
  const net = await runCase({ label: 'network', reply: null });
  check(net.shown === null && net.calls.some((x) => x.startsWith('setFailed(')), `19 network failure: cleared, retry shown ${JSON.stringify(net)}`);
}

/* ─── 5. ownerGate 자체 ─── */
if (gateMod) {
  let now: string | null = 'A';
  const g = gateMod.ownerGate(() => now);
  check(g.from === 'A' && g.still(), 'ownerGate: same owner is still current');
  now = 'B';
  check(!g.still(), 'ownerGate: a different owner is not current');
  now = null;
  check(!g.still(), 'ownerGate: signed out is not current');
  check(!gateMod.ownerGate(() => null).still(), 'ownerGate: an operation started signed out never applies');
} else check(false, 'ownerGate: module ~/coach/owner-gate exists');

if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f}`);
  console.log(`native coach wiring: ${passed} passed, ${failed.length} failed`);
  process.exit(1);
}
console.log(`native coach wiring: ${passed} checks passed`);
