/**
 * COACH-UX-135 R1 — 코치 화면 사용성(투수 10인 검토). 순수 규칙 · 이 기기 시험 코치(chat-fixture-local) · 실제 소스에서 떼어 낸 함수를 그대로 돌린다.
 * 화면 · 서버 · AI 없음 — 화면 배치(스크롤 없이 보이는지)는 시뮬레이터 확인으로 따로 남긴다.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-ux135-selftest.mts
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';

let passed = 0;
const failed: string[] = [];
const check = (ok: boolean, label: string) => (ok ? passed++ : failed.push(label));
const section = async (name: string, f: () => unknown | Promise<unknown>) => {
  try {
    await f();
  } catch (e) {
    failed.push(`${name}: threw ${(e as Error).stack ?? e}`);
  }
};

/* 시험 코치의 기다림(0.18 · 2.4초)을 바로 끝낸다 — 순서는 그대로 */
const realTimeout = globalThis.setTimeout;
(globalThis as { setTimeout: unknown }).setTimeout = ((fn: (...a: unknown[]) => void, _ms?: number, ...a: unknown[]) => realTimeout(fn, 0, ...a)) as typeof setTimeout;
(globalThis as { __DEV__?: boolean }).__DEV__ = true;

function sourceOf(path: string) {
  const text = readFileSync(path, 'utf8');
  return { text, file: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) };
}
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
/** 떼어 낸 식을 JS 로 옮겨 scope 의 이름으로 돌린다 — 모르는 이름은 부른 것만 기록하는 가짜(전역은 그대로) */
function runExpr(expr: ts.Node, file: ts.SourceFile, scope: Record<string, unknown>, calls: string[]) {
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
const fnNamed = (file: ts.SourceFile, name: string) =>
  find(file, (n) => (ts.isFunctionDeclaration(n) && n.name?.getText(file) === name) || (ts.isVariableDeclaration(n) && n.name.getText(file) === name)) as
    | ts.FunctionDeclaration
    | ts.VariableDeclaration
    | null;
/** 함수 선언 · 화살표 상수 → 돌릴 수 있는 식 */
function exprOf(file: ts.SourceFile, name: string): ts.Node | null {
  const d = fnNamed(file, name);
  if (!d) return null;
  if (ts.isVariableDeclaration(d)) return d.initializer ?? null;
  return d;
}
function runFn(file: ts.SourceFile, name: string, scope: Record<string, unknown>, calls: string[]) {
  const e = exprOf(file, name);
  if (!e) return null;
  if (ts.isFunctionDeclaration(e)) {
    const text = e.getText(file).replace(/^(export\s+)?(async\s+)?function\s+\w+/, (_m, _e, a) => `${a ?? ''}function`);
    const tmp = ts.createSourceFile('x.tsx', `(${text})`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    return runExpr((tmp.statements[0] as ts.ExpressionStatement).expression, tmp, scope, calls);
  }
  return runExpr(e, file, scope, calls);
}

/* ═════════════ 1. 코치 설정 — 저장 중 · 실패 · 적용을 위에서 바로, 다시 시도는 같은 바꾸기 ═════════════ */
const draftMod = await import('~/coach/style-draft');

const savedAi = draftMod.styleViewOf({ coach: 'ai', name: '', speech: { ai: 'polite', kang: 'polite', park: 'polite', choi: 'polite' }, kangStrong: false, locale: 'ko' }, 'ko')!;

await section('1a pickerStatus', () => {
  const m = draftMod as Record<string, unknown>;
  const settleSave = m.settleSave as ((save: unknown, r: unknown) => { outcome: unknown; reset: boolean }) | undefined;
  const pickerStatus = m.pickerStatus as ((s: unknown, saved: unknown, o: unknown) => { tone: string; retry?: unknown } | null) | undefined;
  const outcomeAfter = m.outcomeAfter as ((o: unknown, e: unknown) => unknown) | undefined;
  check(typeof settleSave === 'function' && typeof pickerStatus === 'function' && typeof outcomeAfter === 'function', '1a: style-draft exports settleSave · pickerStatus · outcomeAfter');
  if (!settleSave || !pickerStatus || !outcomeAfter) return;
  let s = draftMod.draftFrom(savedAi);
  check(pickerStatus(s, savedAi, null) === null, '1a: nothing picked → no status strip');
  /* 김강단 반말을 골라 [이 코치로 바꾸기] → 확인 */
  s = draftMod.stepDraft(s, savedAi, { type: 'pickCoach', coach: 'kang' }).state;
  s = draftMod.stepDraft(s, savedAi, { type: 'pickSpeech', value: 'casual' }).state;
  check(pickerStatus(s, savedAi, null)?.tone === 'unsaved', '1a: picked but not saved → "unsaved" (banner still shows the saved coach)');
  s = draftMod.stepDraft(s, savedAi, { type: 'save' }).state;
  check(s.overlay === 'switch', '1a: switching coach asks first');
  const sent = draftMod.stepDraft(s, savedAi, { type: 'switchConfirm' });
  s = sent.state;
  const save = sent.save!;
  check(JSON.stringify(save.patch) === JSON.stringify({ coach: 'kang', speech: { coach: 'kang', value: 'casual' } }), `1a: exact submitted patch ${JSON.stringify(save.patch)}`);
  check(pickerStatus(s, savedAi, null)?.tone === 'saving', '1a: in flight → "saving" status');
  /* 저장 실패 — 실패 글 · 다시 시도(같은 바꾸기) · 고른 줄은 그대로 */
  const fail = settleSave(save, { ok: false, error: '코치를 바꾸지 못했습니다.' });
  s = draftMod.stepDraft(s, savedAi, { type: 'settled', ok: false }).state;
  const st = pickerStatus(s, savedAi, fail.outcome);
  check(st?.tone === 'failed' && JSON.stringify(st.retry) === JSON.stringify(save), `1a: failed → retry carries the exact same save ${JSON.stringify(st)}`);
  check(!fail.reset && s.coach === 'kang' && s.speech.kang === 'casual', '1a: failure keeps the submitted draft rows');
  /* 실패 뒤 다른 것을 고르면 실패 표시는 걷히고 '저장 전'으로 */
  const picked = { type: 'pickSpeech', value: 'polite' } as const;
  check(outcomeAfter(fail.outcome, picked) === null, '1a: a new pick clears the failed outcome');
  check(outcomeAfter(fail.outcome, { type: 'resend', save }) === fail.outcome, '1a: retry keeps the outcome until it settles');
  /* 다시 시도 성공 → 적용 */
  const ok = settleSave(save, { ok: true });
  check((ok.outcome as { kind?: string })?.kind === 'applied', '1a: success → applied outcome');
  const savedKang = draftMod.styleViewOf({ coach: 'kang', name: '', speech: { ai: 'polite', kang: 'casual', park: 'polite', choi: 'polite' }, kangStrong: false, locale: 'ko' }, 'ko')!;
  check(pickerStatus(draftMod.draftFrom(savedKang), savedKang, ok.outcome)?.tone === 'applied', '1a: after success the strip says applied');
  /* 다른 계정으로 바뀐 뒤 끝난 저장 — 표시 없이 초안을 저장값으로 */
  const stale = settleSave(save, { ok: false, stale: true });
  check(stale.outcome === null && stale.reset === true, '1a: stale completion → no status and the draft resets');
});

await section('1b copy', async () => {
  const ux = (await import('~/coach/i18n-ux').catch(() => null)) as { uxCopy?: (l: string) => Record<string, unknown>; UX_COPY?: Record<string, Record<string, unknown>> } | null;
  check(!!ux?.uxCopy && !!ux.UX_COPY, '1b: i18n-ux exports uxCopy/UX_COPY');
  if (!ux?.UX_COPY) return;
  const keys = (o: object) => Object.keys(o).sort().join(',');
  check(keys(ux.UX_COPY.ko) === keys(ux.UX_COPY.en) && keys(ux.UX_COPY.ko) === keys(ux.UX_COPY.ja), '1b: ko/en/ja have the same keys');
  for (const l of ['ko', 'en', 'ja'] as const) {
    const t = ux.UX_COPY[l] as Record<string, (...a: string[]) => string>;
    const applied = t.pickerApplied();
    check(l === 'ko' ? /메인/.test(applied) && /주제/.test(applied) && /알림/.test(applied) && /이전/.test(applied) : l === 'en' ? /main/i.test(applied) && /topic/i.test(applied) && /notification/i.test(applied) && /earlier/i.test(applied) : /メイン/.test(applied) && /トピック/.test(applied) && /通知/.test(applied) && /これまで/.test(applied), `1b ${l}: applied copy names main/topic replies, notices and prior replies ${applied}`);
    const still = t.pickerKeeps('X');
    check(still.includes('X'), `1b ${l}: failure line names the coach that stays`);
  }
  /* 한국어 앱 문구는 격식체(묻는 말 아님) */
  const ko = ux.UX_COPY.ko as Record<string, (...a: string[]) => string>;
  for (const k of ['pickerSaving', 'pickerKeeps', 'pickerUnsaved', 'pickerApplied', 'pickerToughOffApplied']) {
    const v = ko[k]?.('김강단') ?? '';
    check(!/요[.!]?$/.test(v) && /(니다|십시오)\.?$/.test(v), `1b ko ${k}: formal ending ${v}`);
  }
});

await section('1c local-save-fail fixture', async () => {
  const fx = await import('~/coach/chat-fixture');
  const local = await import('~/coach/chat-fixture-local');
  fx.rememberCoachFixture('local-save-fail');
  await new Promise((r) => realTimeout(r, 5));
  const call = (a: string, ...args: unknown[]) => local.localCoachCall(`coach-chat.${a}`, args, 'ko');
  const { coachName } = await import('@/lib/coach/names');
  const aiName = coachName('ai', 'ko').full;
  const kangName = coachName('kang', 'ko').full;
  const before = (await call('loadCoachStyle')) as { style: { coach: string } };
  check(before.style.coach === 'ai', '1c: fixture starts with the default AI coach');
  /* 첫 저장은 실패(연결 끊김 흉내) */
  const patch = { coach: 'kang', speech: { coach: 'kang', value: 'casual' } };
  const first = await call('setCoachStyle', patch).then(() => 'ok', () => 'threw');
  check(first === 'threw', '1c: the first save fails');
  const after = (await call('loadCoachStyle')) as { style: { coach: string } };
  check(after.style.coach === 'ai', '1c: no change while failed — the account still has 기본 AI');
  const threads = (await call('loadCoachThreads')) as { mainId: string; threads: { id: string; main: boolean }[] };
  const topic = threads.threads.find((t) => !t.main)!.id;
  const sendIn = async (threadId: string, newThread: boolean) =>
    (await call('sendCoachMessage', '오늘 10분뿐이야', null, { threadId, requestId: `r-${threadId}-${Math.random()}`, newThread })) as { reply?: string };
  for (const [label, id, isNew] of [['main', threads.mainId, false], ['old topic', topic, false], ['new topic', 'fx-new-1', true]] as const) {
    const r = await sendIn(id, isNew);
    check(!!r.reply && r.reply.includes(aiName) && !r.reply.includes(kangName), `1c: after failed save, first send in ${label} still uses ${aiName} — ${r.reply?.slice(0, 40)}`);
  }
  /* 다시 시도 — 같은 바꾸기를 두 번 보내도 같은 결과(멱등) */
  const again = (await call('setCoachStyle', patch)) as { ok?: boolean; style: { coach: string; speech: Record<string, string> } };
  const twice = (await call('setCoachStyle', patch)) as { ok?: boolean; style: { coach: string; speech: Record<string, string> } };
  check(again.ok === true && JSON.stringify(again.style) === JSON.stringify(twice.style), '1c: retrying the same save is idempotent');
  for (const [label, id, isNew] of [['main', threads.mainId, false], ['old topic', topic, false], ['new topic', 'fx-new-2', true]] as const) {
    const r = await sendIn(id, isNew);
    check(!!r.reply && r.reply.includes(kangName) && r.reply.includes('반말'), `1c: after retry, first send in ${label} uses ${kangName} 반말 — ${r.reply?.slice(0, 40)}`);
  }
  /* 강한 표현은 따로 켜야 한다 — 코치 · 말투 저장만으로 켜지지 않는다 */
  const view = (await call('loadCoachStyle')) as { style: { kangStrong: boolean } };
  check(view.style.kangStrong === false, '1c: switching to 김강단 does not turn on strong expression');
});

await section('1d settings saveStyle stale', async () => {
  const { file } = sourceOf('native/src/coach/settings-content.tsx');
  const gateMod = await import('~/coach/owner-gate');
  for (const switchTo of ['B', 'A'] as const) {
    const shell = { owner: 'A' };
    let resolve!: (v: unknown) => void;
    const calls: string[] = [];
    const scope = {
      styleLock: { current: false },
      setSavingStyle: () => {},
      ownerGate: gateMod.ownerGate,
      shellOwner: () => shell.owner,
      coachRpc: () => new Promise((r) => (resolve = r)),
      styleViewOf: draftMod.styleViewOf,
      locale: 'ko',
      t: { pickerSaving: 'saving', pickerSwitchFailed: 'sf', pickerSaveFailed: 'f', pickerSaved: 'ok', pickerToughOn: 'on', pickerToughOff: 'off', pickerSavedSwitch: () => 'sw' },
      coachName: () => ({ full: 'X' }),
      coachOwnerKey: (o: string) => o,
      AccessibilityInfo: { announceForAccessibility: () => {} },
    };
    const fn = runFn(file, 'saveStyle', scope, calls) as ((p: unknown, c: boolean, k: string) => Promise<unknown>) | null;
    check(!!fn, '1d: saveStyle found');
    if (!fn) return;
    const p = fn({ coach: 'kang' }, true, 'switch');
    shell.owner = switchTo;
    resolve({ ok: true, style: { coach: 'kang', name: '', speech: {}, kangStrong: false, locale: 'ko' } });
    const r = (await p) as { ok: boolean; stale?: boolean };
    if (switchTo === 'B') check(r.ok === false && r.stale === true && !calls.some((c) => c.startsWith('setStyle(')), `1d A→B: stale save reported as stale, nothing drawn ${JSON.stringify(r)} ${calls.join(' ')}`);
    else check(r.ok === true && calls.some((c) => c.startsWith('setStyle(')), `1d A→A: save still drawn ${JSON.stringify(r)}`);
  }
});

await section('1e picker wiring', () => {
  const { text } = sourceOf('native/src/coach/coach-style-picker.tsx');
  const statusAt = text.indexOf('<PickerStatusStrip');
  const chooseAt = text.indexOf('{t.pickerChoose}');
  check(statusAt > 0 && chooseAt > 0 && statusAt < chooseAt, '1e: the status strip is drawn above the coach list (first visible part)');
  check(!/\{!!error && \(/.test(text), '1e: the old bottom-only error panel is gone');
  check(/settleSave\(/.test(text) && /pickerStatus\(/.test(text), '1e: picker uses settleSave/pickerStatus');
  check(/announceForAccessibility/.test(text) && /sendAccessibilityEvent/.test(text), '1e: failure is announced and focused');
  check(/pickerUnsavedMark|unsavedMark/.test(text), '1e: the picked-but-unsaved row carries an unsaved mark');
});

/* ═════════════ 2. 보내기 상태 — 남은 0 이면 보내기 전에 막고, 다시 쓸 때 · 까닭을 가른다 ═════════════ */
await section('2a composerGate', async () => {
  const m = (await import('~/coach/send-state').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  check(!!m?.composerGate && !!m.sendFailureOf && !!m.resetLabel && !!m.recheckDelay, '2a: send-state exports composerGate · sendFailureOf · resetLabel · recheckDelay');
  if (!m?.composerGate) return;
  const g = (o: object) => ({ consented: true, left: 3, block: null, resetAt: null, ...o });
  check((m.composerGate(g({}), null) as { kind: string }).kind === 'ready', '2a: quota left → ready');
  const q = m.composerGate(g({ left: 0, resetAt: '2026-12-11T15:00:00.000Z', blockWhy: 'daily', block: '오늘 대화를 모두 사용했습니다.' }), null) as { kind: string; resetAt?: string };
  check(q.kind === 'quota' && q.resetAt === '2026-12-11T15:00:00.000Z', '2a: 0 left with server reason daily → quota (send and retry blocked before RPC)');
  check((m.composerGate(g({ left: 0, resetAt: '2026-12-11T15:00:00.000Z', blockWhy: null }), null) as { kind: string }).kind === 'blocked', '2a: a reset time without a server reason is not guessed as daily quota');
  check((m.composerGate(g({ left: 0, block: '지금은 AI 대화를 쉬고 있습니다.' }), null) as { kind: string }).kind === 'blocked', '2a: 0 left without reset (paused/age/key) → blocked');
  check((m.composerGate(g({ consented: false, left: 0 }), null) as { kind: string }).kind === 'consent', '2a: not consented → consent (not a quota message)');
  check((m.composerGate(g({}), { ok: false }) as { kind: string }).kind === 'record', '2a: unconfirmed record → record');
});

await section('2b sendFailureOf', async () => {
  const m = (await import('~/coach/send-state').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  if (!m?.sendFailureOf) return;
  const f = (r: unknown) => m.sendFailureOf(r) as { kind: string; keepDraft: boolean; retryable: boolean; resetAt: string | null };
  check(f('network').kind === 'offline' && f('network').retryable, '2b: thrown request → offline, retryable row (not resent by itself)');
  check(f({ ok: true, blocked: 'x', why: 'outage' }).kind === 'outage', '2b: provider outage is distinct from offline');
  const d = f({ ok: true, blocked: 'x', why: 'daily', resetAt: '2026-12-11T15:00:00.000Z' });
  check(d.kind === 'daily' && d.keepDraft && d.resetAt === '2026-12-11T15:00:00.000Z', '2b: daily limit keeps the draft and carries the reset time');
  check(f({ ok: true, blocked: 'x', why: 'budget', resetAt: null }).kind === 'budget', '2b: monthly budget');
  check(f({ ok: true, blocked: 'x', why: 'consent' }).kind === 'consent', '2b: consent moved → consent required');
  check(f({ ok: true, blocked: 'x', why: 'gone', gone: true, mainId: 'm2' }).kind === 'replaced', '2b: gone with a new main id → replaced main');
  check(f({ ok: true, blocked: 'x', why: 'gone', gone: true }).kind === 'gone', '2b: gone without main → deleted topic');
  check(f({ error: 'x', why: 'source' }).kind === 'source', '2b: removed record → source');
  check(f({ ok: true, blocked: 'x', pending: true, why: 'busy' }).kind === 'busy' && f({ ok: true, blocked: 'x', pending: true }).retryable, '2b: still writing → same request id retry row');
  /* 옛 서버(까닭 없음) — 글만으로는 가르지 않는다 */
  check(f({ ok: true, blocked: '오늘 대화를 모두 사용했습니다.' }).kind === 'blocked', '2b: old server text without why → generic blocked');
});

await section('2c resetLabel/recheckDelay', async () => {
  const m = (await import('~/coach/send-state').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  if (!m?.resetLabel) return;
  const now = new Date('2026-12-11T14:30:00Z');
  const ko = m.resetLabel('ko', '2026-12-11T15:00:00.000Z', now, 'Asia/Seoul') as string;
  check(/내일/.test(ko) && /(0|12):00|자정|오전 12/.test(ko), `2c: ko Seoul — tomorrow midnight ${ko}`);
  const en = m.resetLabel('en', '2026-12-11T15:00:00.000Z', now, 'America/Los_Angeles') as string;
  check(/today/i.test(en) && /7:00/.test(en), `2c: en LA — the same instant in the device time zone ${en}`);
  const ja = m.resetLabel('ja', '2026-12-11T15:00:00.000Z', now, 'Asia/Tokyo') as string;
  check(/明日/.test(ja), `2c: ja Tokyo ${ja}`);
  check(m.resetLabel('ko', null, now, 'Asia/Seoul') === null && m.resetLabel('ko', 'bad', now, 'Asia/Seoul') === null, '2c: no/invalid reset time → null (fallback copy)');
  const delay = m.recheckDelay('2026-12-11T15:00:00.000Z', now) as number;
  check(delay >= 30 * 60_000 && delay <= 30 * 60_000 + 5_000, `2c: recheck shortly after the reset instant ${delay}`);
  check(m.recheckDelay('2026-12-11T14:00:00.000Z', now) === null && m.recheckDelay(null, now) === null, '2c: past/none → no timer');
  check((m.recheckDelay('2027-02-11T15:00:00.000Z', now) as number) <= 2_147_483_647, '2c: long waits are capped for setTimeout');
});

await section('2d copy', async () => {
  const ux = (await import('~/coach/i18n-ux')) as unknown as { UX_COPY: Record<string, Record<string, (...a: (string | null)[]) => string>> };
  for (const l of ['ko', 'en', 'ja']) {
    const t = ux.UX_COPY[l];
    const withTime = t.quotaBlocked?.('X') ?? '';
    const without = t.quotaBlocked?.(null) ?? '';
    check(withTime.includes('X') && without.length > 10 && !without.includes('null'), `2d ${l}: quota copy with and without an authoritative time`);
    for (const k of ['quotaBlocked', 'budgetBlocked', 'sendOffline', 'sendOutage', 'sendConsent', 'sendGoneTopic', 'sendSource']) check(typeof t[k] === 'function', `2d ${l}: ${k}`);
    check(/(질문|question|質問)/.test(withTime), `2d ${l}: quota copy says the written question is kept`);
  }
});

await section('2f gateText/failureText', async () => {
  const m = (await import('~/coach/send-state')) as Record<string, (...a: unknown[]) => unknown>;
  const now = new Date('2026-12-11T14:30:00Z');
  const q = m.gateText('ko', { kind: 'quota', why: 'daily', resetAt: '2026-12-11T15:00:00.000Z' }, 'server', now, 'Asia/Seoul') as string;
  check(/내일/.test(q) && /남아 있습니다/.test(q), `2f: daily quota text names the reset and the kept question ${q}`);
  const b = m.gateText('en', { kind: 'quota', why: 'budget', resetAt: null }, 'server', now, 'UTC') as string;
  check(/month/i.test(b) && !/null/.test(b), `2f: budget without a time does not invent one ${b}`);
  check(m.gateText('ko', { kind: 'blocked' }, '지금은 쉬고 있습니다.', now) === '지금은 쉬고 있습니다.', '2f: other blocks keep the server text');
  check(m.gateText('ko', { kind: 'ready' }, 'x', now) === null, '2f: ready → no notice');
  const off = m.failureText('ja', m.sendFailureOf('network'), 'fb', now) as string;
  check(/接続/.test(off), '2f: offline text (ja)');
  check(m.failureText('ko', m.sendFailureOf({ ok: true, blocked: '서버 글' }), '서버 글', now) === '서버 글', '2f: unknown block keeps server text');
});

/* 검토 02 — 마지막 마디를 쓴 성공 답 바로 뒤에 막힘 까닭 · 다시 쓸 수 있는 때가 보인다(다른 대화에 내린 답이어도) */
await section('2g generalAfterReply', async () => {
  const m = (await import('~/coach/send-state')) as Record<string, (...a: unknown[]) => unknown>;
  check(typeof m.generalAfterReply === 'function', '2g: send-state exports generalAfterReply');
  if (typeof m.generalAfterReply !== 'function') return;
  const now = new Date('2026-12-11T14:30:00Z');
  const before = { consented: true, left: 1, block: null, resetAt: null, blockWhy: null };
  const last = m.generalAfterReply(before, { left: 0, resetAt: '2026-12-11T15:00:00.000Z', blockWhy: 'daily' }) as { next: typeof before; refetch: boolean };
  const gate = m.composerGate(last.next, null) as { kind: string };
  const text = m.gateText('ko', gate, last.next.block, now, 'Asia/Seoul') as string | null;
  check(!last.refetch && gate.kind === 'quota' && !!text && /내일/.test(text) && /남아 있습니다/.test(text), `2g: final successful reply → quota notice with reset immediately ${text}`);
  const old = m.generalAfterReply(before, { left: 0 }) as { next: typeof before; refetch: boolean };
  const oldGate = m.composerGate(old.next, null) as { kind: string };
  const oldText = m.gateText('ko', oldGate, old.next.block, now) as string | null;
  check(old.refetch && oldGate.kind === 'blocked' && !!oldText && /확인하는 중/.test(oldText), `2g: no server metadata → fetch the reason, fallback copy meanwhile ${oldText}`);
  const budget = m.generalAfterReply(before, { left: 0, resetAt: null, blockWhy: 'budget' }) as { next: typeof before };
  check((m.composerGate(budget.next, null) as { kind: string; why?: string }).why === 'budget', '2g: monthly budget stays budget');
  const more = m.generalAfterReply({ ...before, left: 0, blockWhy: 'daily', resetAt: 'x', block: 'old' }, { left: 7 }) as { next: typeof before };
  check(more.next.left === 7 && more.next.blockWhy === null && more.next.block === null, '2g: allowance back → stale block cleared');
});

await section('2h deliver — final reply in another conversation', async () => {
  const { file } = sourceOf('native/src/app/coach-chat.tsx');
  const ss = (await import('~/coach/send-state')) as Record<string, unknown>;
  for (const meta of [true, false]) {
    const calls: string[] = [];
    let general: Record<string, unknown> | null = { consented: true, left: 1, block: null, resetAt: null, blockWhy: null, nudges: true, coach: null, locale: null };
    let rpcResolve!: (v: unknown) => void;
    const scope = {
      setNotice: () => {},
      store: {
        sourceOf: () => null,
        failSend: () => calls.push('failSend'),
        takeBack: () => {},
        finishSend: () => 't2',
        open: () => 't1',
      },
      coachCacheEpoch: () => 1,
      coachRpc: () => new Promise((r) => (rpcResolve = r)),
      sendFailureOf: ss.sendFailureOf,
      failureText: ss.failureText,
      generalAfterReply: ss.generalAfterReply,
      setGeneral: (f: (g: unknown) => unknown) => {
        general = f(general) as typeof general;
        calls.push('setGeneral');
      },
      refreshGeneral: async (k: unknown) => void calls.push(`refreshGeneral(${JSON.stringify(k)})`),
      setShown: () => calls.push('setShown'),
      dropCoachThread: (_o: unknown, k: unknown) => calls.push(`dropCoachThread(${k})`),
      mainId: { current: 'm1' },
      owner: 'A',
      t: { chatResend: 'resend' },
      locale: 'ko',
      titleFromText: (x: string) => x,
    };
    const deliver = runFn(file, 'deliver', scope, calls) as ((k: string, id: string, n: boolean, said: string) => Promise<void>) | null;
    check(!!deliver, '2h: deliver found');
    if (!deliver) return;
    const p = deliver('t2', 'r1', false, '오늘 10분뿐이야');
    rpcResolve({ ok: true, reply: '답', adjusts: [], goal: null, act: null, cards: [], messageId: 'c1', left: 0, threadId: 't2', ...(meta ? { resetAt: '2026-12-11T15:00:00.000Z', blockWhy: 'daily' } : {}) });
    await p;
    const gate = (ss.composerGate as (g: unknown, r: unknown) => { kind: string })(general, null);
    if (meta)
      check(gate.kind === 'quota' && calls.includes('dropCoachThread(t2)') && !calls.some((c) => c.startsWith('refreshGeneral')), `2h: reply landed in t2 while t1 is open — account-wide quota at once ${calls.join(' ')} ${JSON.stringify(general)}`);
    else check(gate.kind === 'blocked' && calls.includes('refreshGeneral(null)'), `2h: old server — reason fetched right away ${calls.join(' ')}`);
  }
});

await section('2i local-limit fixture final reply', async () => {
  const fx = await import('~/coach/chat-fixture');
  const local = await import('~/coach/chat-fixture-local');
  fx.rememberCoachFixture('local-limit');
  await new Promise((r) => realTimeout(r, 5));
  const call = (a: string, ...args: unknown[]) => local.localCoachCall(`coach-chat.${a}`, args, 'ko');
  const list = (await call('loadCoachThreads')) as { mainId: string; left: number };
  check(list.left === 1, '2i: fixture starts with one chat left');
  const r = (await call('sendCoachMessage', '오늘 10분뿐이야', null, { threadId: list.mainId, requestId: 'fx-last', newThread: false })) as { left: number; blockWhy?: string; resetAt?: string };
  check(r.left === 0 && r.blockWhy === 'daily' && typeof r.resetAt === 'string', `2i: the final reply carries the daily reason and reset ${JSON.stringify({ left: r.left, blockWhy: r.blockWhy, resetAt: r.resetAt })}`);
  const after = (await call('loadCoachThreads')) as { left: number; blockWhy?: string; resetAt?: string };
  check(after.left === 0 && after.blockWhy === 'daily' && !!after.resetAt, '2i: reload agrees');
});

/* 보내기 화면 연결 — 남은 0 이면 보내기 · 다시 보내기 모두 서버 부르기 전에 막고 쓴 글은 그대로 */
await section('2e chat wiring', async () => {
  const { text, file } = sourceOf('native/src/app/coach-chat.tsx');
  const ss = (await import('~/coach/send-state').catch(() => null)) as Record<string, unknown> | null;
  check(/composerGate\(/.test(text) && /sendFailureOf\(/.test(text), '2e: chat screen uses composerGate/sendFailureOf');
  if (!ss) return;
  for (const left of [0, 4]) {
    const calls: string[] = [];
    const scope = {
      shown: { key: 't1', record: null },
      general: { consented: true, left, block: left ? null : 'x', resetAt: '2026-12-11T15:00:00.000Z', blockWhy: left ? null : 'daily' },
      composerGate: ss.composerGate,
      gateNotice: (g: { kind: string }) => (g.kind === 'ready' ? null : `blocked:${g.kind}`),
      setNotice: (v: unknown) => calls.push(`setNotice(${JSON.stringify(v)})`),
      store: {
        /* R2 C04: 다시 보내기는 열린 대화를 넘겨 그 줄의 대화 · 글 · 얼린 자료를 받는다 */
        open: () => 't1',
        retry: () => (calls.push('store.retry'), { requestId: 'r2', key: 't1', text: 'q', newThread: false, attach: null }),
        startSend: () => (calls.push('store.startSend'), { requestId: 'r3', newThread: false }),
        setDraft: () => calls.push('store.setDraft'),
      },
      deliver: async () => void calls.push('deliver'),
      applyFollow: () => {},
      fixture: null,
    };
    const retryFn = runFn(file, 'retry', scope, calls) as ((id: string, said: string) => void) | null;
    const sendFn = runFn(file, 'send', scope, calls) as ((said: string) => void) | null;
    check(!!retryFn && !!sendFn, '2e: retry/send found');
    retryFn?.('r1', '질문');
    sendFn?.('새 질문');
    if (left === 0)
      check(!calls.some((c) => c === 'deliver' || c === 'store.retry' || c === 'store.startSend' || c === 'store.setDraft') && calls.some((c) => c.startsWith('setNotice("blocked:quota")')), `2e left 0: no RPC, no draft change, quota notice ${calls.join(' ')}`);
    else check(calls.filter((c) => c === 'deliver').length === 2, `2e left 4: retry and send both deliver ${calls.join(' ')}`);
  }
});

/* ═════════════ 3. 카드 상태 — 제안 · 초안 · 화면 열기 · 적용됨 · 지금 불가 ═════════════ */
await section('3a card phases', async () => {
  const m = (await import('~/coach/card-state').catch(() => null)) as Record<string, (...a: unknown[]) => unknown> | null;
  check(!!m?.initialCardPhase && !!m.afterApply && !!m.afterOpen && !!m.cardActionable, '3a: card-state exports');
  if (!m?.initialCardPhase) return;
  check(m.initialCardPhase({ open: null }) === 'proposed', '3a: write card starts as a proposal');
  check(m.initialCardPhase({ open: { kind: 'log' } }) === 'draft', '3a: pitch-log card is a draft');
  check(m.initialCardPhase({ open: { kind: 'screen' } }) === 'open', '3a: open-screen card says nothing changes');
  check(m.initialCardPhase({ open: null, done: true }) === 'applied', '3a: server-marked card is applied');
  check(m.afterOpen({ open: { kind: 'screen' } }) === 'opened' && m.afterOpen({ open: { kind: 'log' } }) === 'drafted', '3a: opening and drafting have distinct completion states');
  const a = (r: unknown) => m.afterApply(r) as { phase: string; retry: boolean; error: string | null };
  check(a({ ok: true }).phase === 'applied', '3a: ok → applied (same card tapped twice is still ok on the server)');
  check(a({ error: '지난 카드', code: 'stale' }).phase === 'unavailable' && !a({ error: 'x', code: 'stale' }).retry, '3a: yesterday card → unavailable, no retry');
  check(a({ error: 'x', code: 'consent' }).phase === 'unavailable' && a({ error: 'x', code: 'unavailable' }).phase === 'unavailable', '3a: consent/missing → unavailable');
  check(a({ error: 'x', code: 'retry' }).retry && a({ error: 'x' }).phase === 'proposed' && a(null).retry, '3a: transient/old server/network → stays proposed with retry');
  check(!m.cardActionable('applied') && !m.cardActionable('unavailable') && m.cardActionable('opened') === true, '3a: buttons only where tapping still means something');
});

await section('3b card view wiring', () => {
  const { text } = sourceOf('native/src/app/coach-chat.tsx');
  check(/initialCardPhase\(/.test(text) && /afterApply\(/.test(text) && /afterOpen\(/.test(text), '3b: CardView uses card-state');
  check(/cardUnavailable/.test(text) && /cardOpened/.test(text) && /cardDrafted/.test(text), '3b: CardView shows unavailable/opened/drafted copy');
});

/* ═════════════ 5. 이어서 쓰기 · 찾은 자리 — 계정 · 대화마다 ═════════════ */
await section('5a store drafts/jump', async () => {
  const TS = await import('~/coach/thread-store');
  const st = TS.threadStore('ux135-A') as unknown as Record<string, (...a: unknown[]) => unknown>;
  check(typeof st.latestDraft === 'function' && typeof st.setJump === 'function' && typeof st.takeJump === 'function', '5a: store has latestDraft · setJump · takeJump');
  if (typeof st.latestDraft !== 'function') return;
  st.setOpen('main');
  st.setDraft('topic-1', '3D 분석에서 물어볼 것');
  st.setDraft('main', '메인에 쓰던 말');
  check((st.latestDraft('main') as { key: string } | null)?.key === 'topic-1', '5a: latest draft excludes the conversation already open');
  st.setDraft('topic-2', '더 최근 초안');
  check((st.latestDraft('main') as { key: string } | null)?.key === 'topic-2', '5a: the most recently edited draft wins');
  st.setDraft('topic-2', '');
  check((st.latestDraft('main') as { key: string } | null)?.key === 'topic-1', '5a: clearing a draft removes it');
  /* 다른 계정 저장소에는 보이지 않는다 */
  const other = TS.threadStore('ux135-B') as unknown as Record<string, (...a: unknown[]) => unknown>;
  check(other.latestDraft(null) === null, '5a: drafts are per account');
  /* 지운 대화만 그 초안을 버린다 · 보낸 글은 초안이 아니다 */
  st.forget('topic-1');
  check(st.latestDraft('main') === null && st.draft('main') === '메인에 쓰던 말', '5a: deleting a topic clears only its draft');
  const k = st.newDraft(null) as string;
  st.setDraft(k, '새 대화 초안');
  st.setOpen('main');
  check((st.latestDraft('main') as { key: string; unsaved: boolean } | null)?.unsaved === true, '5a: an unsaved new-topic draft is offered too');
  st.startSend(k, '새 대화 초안');
  check(st.latestDraft('main') === null, '5a: sending is not a draft (no implicit send, nothing to resume)');
  st.setJump('t9', 'm9');
  check(st.takeJump('t9') === 'm9' && st.takeJump('t9') === null, '5a: jump target is taken once');
  TS.resetThreadStores('ux135-A');
  check((TS.threadStore('ux135-A') as unknown as Record<string, (...a: unknown[]) => unknown>).latestDraft(null) === null, '5a: AI off / reset clears drafts');
});

await section('5b list wiring', () => {
  const { text } = sourceOf('native/src/coach/thread-list.tsx');
  check(/searchCoachChats/.test(text) || /ThreadSearch/.test(text), '5b: drawer search goes to the server (no local title filter in search mode)');
  check(/latestDraft\(/.test(text) && /draftingTag|resumeDraft/.test(text), '5b: drawer offers resume-draft and per-thread drafting tag');
  const chat = sourceOf('native/src/app/coach-chat.tsx').text;
  check(/takeJump\?\.\(/.test(chat) && /around/.test(chat), '5b: opening a search hit loads around the message');
});

/* 검토 05 — 새 대화의 보내지 않은 초안은 메인 · 다른 대화 · 새 대화 · 기록 입구로 옮겨도 남는다. 메인이 기본, 지우기는 따로 */
await section('5d unsent new-chat draft survives navigation', async () => {
  const TS = await import('~/coach/thread-store');
  const st = TS.threadStore('ux135-D') as unknown as Record<string, (...a: unknown[]) => unknown>;
  st.setOpen('main');
  const k = st.newDraft() as string;
  st.setDraft(k, '불펜 다음 날 팔이 무거운데 롱토스 해도 돼?');
  /* 떠나기(다른 대화를 엶) — 저장소는 그 초안을 그대로 쥔다 */
  st.setOpen('main');
  const r = st.latestDraft('main') as { key: string; unsaved: boolean } | null;
  check(r?.key === k && r.unsaved === true && st.draft(k) === '불펜 다음 날 팔이 무거운데 롱토스 해도 돼?', '5d: after switching to Main the unsent new chat is the single resume entry with the exact text');
  /* 새 대화를 하나 더 열어도 앞 초안은 남는다 */
  const k2 = st.newDraft() as string;
  check(st.draft(k) === '불펜 다음 날 팔이 무거운데 롱토스 해도 돼?' && k2 !== k, '5d: opening another new chat keeps the earlier draft');
  st.setOpen(k);
  check(st.open() === k && st.isDraft(k) === true, '5d: resume reopens the same unsent draft (not marked saved, nothing sent)');
  check(typeof st.discardDraft === 'function', '5d: explicit discard exists');
  if (typeof st.discardDraft === 'function') {
    st.setOpen('main');
    st.discardDraft(k);
    check(st.draft(k) === '' && (st.latestDraft('main') as { key: string } | null)?.key !== k, '5d: explicit discard removes only that draft');
    st.setDraft('topic-9', '저장된 대화에 쓰던 말');
    st.discardDraft('topic-9');
    check(st.draft('topic-9') === '' && st.isDraft('topic-9') === false, '5d: discarding a saved thread draft clears text, keeps the thread');
  }
  /* 화면 연결 — 떠나기 · 새 대화 · 기록 입구가 더는 초안을 잊지 않고, S 로 다시 열면 메인이 기본 */
  const fs = await import('node:fs');
  const chat = fs.readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  const list = fs.readFileSync('native/src/coach/thread-list.tsx', 'utf8');
  check(!/keepLastViewed: busy/.test(chat), '5d: reopen does not prefer an unsent draft over Main');
  check(!/store\.forget\(last\)/.test(chat) && !/apply: \(\) => \{ store\.forget\(k\); store\.newDraft\(\); \}/.test(chat), '5d: record entry and new chat no longer forget the draft');
  check(!/apply: \(\) => \{ store\.forget\(cur\); then\(\); \}/.test(list), '5d: switching chats in the list no longer forgets the draft');
  check(/discardDraft\(/.test(list), '5d: the resume row offers an explicit discard');
});

/* ═════════════ 4. 지금 화면 자료 칩 — 앱이 만든 칸이 서버 확인을 통과 · 탭 · 계정 · 1분 · 칩 연결 ═════════════ */
await section('4b attach model + store', async () => {
  const M = await import('~/coach/attach-model');
  const S = await import('~/coach/attach-store');
  const server = await import('@/lib/coach/attach');
  const pick = { metric: 'frequency', scope: 'bullpen', band: 'all', frequency: 'days', workload: 'days', recovery: 'armcare' } as const;
  const stats = M.statsAttachOf(pick, { from: '2026-12-01', to: '2026-12-11' });
  check(stats.kind === 'stats' && stats.measure === 'pitch' && stats.unit === 'day' && stats.filter === 'bullpen', `4b: stats frequency by days keeps the day unit and filter ${JSON.stringify(stats)}`);
  check(M.statsAttachOf({ ...pick, frequency: 'sessions' }, { from: '2026-12-01', to: '2026-12-11' }).kind === 'stats' && (M.statsAttachOf({ ...pick, frequency: 'sessions' }, { from: '2026-12-01', to: '2026-12-11' }) as { unit: string }).unit === 'session', '4b: sessions stay sessions');
  check((M.statsAttachOf({ ...pick, metric: 'speed' }, { from: '2026-12-01', to: '2026-12-11' }) as { measure: string }).measure === 'velocity', '4b: speed → velocity');
  const view = { zoom: 2, panX: 0.1, panY: 0, mirror: true };
  const cmp = M.compareAttachOf({ date: '2026-12-01', t: 3.14159, view }, { date: null, t: 1, view: { zoom: 1, panX: 0, panY: 0, mirror: false } });
  check(!!cmp && cmp.kind === 'compare' && cmp.a.atSec === 3.1 && cmp.a.moved && cmp.a.flipped && cmp.a.label === 'A 2026-12-01' && cmp.b.label === 'B' && cmp.note === null, `4b: compare keeps positions/transforms, A/B + date only (no clip names), no prefilled note ${JSON.stringify(cmp)}`);
  check(M.compareAttachOf({ date: null, t: 0, view }, null) === null, '4b: single-video view attaches nothing');
  const wb = (await import('node:fs')).readFileSync('native/src/compare/ui/workbench.tsx', 'utf8');
  check(!/compareAttachOf\([\s\S]{0,200}label:/.test(wb), '4b: workbench never passes a source label (Photos filename) to the chip');
  const thr = M.throwAttachOf({ id: 'not-a-uuid', date: '2026-12-11', type: '불펜' });
  check(thr.kind === 'throw' && thr.logId === null && thr.draft === true, '4b: unsaved throw entry is an explicit draft');
  const thrSaved = M.throwAttachOf({ id: '0b3d6f0e-6f2b-4a3e-9a51-0a1b2c3d4e5f', date: '2026-12-11', type: null });
  check(thrSaved.kind === 'throw' && thrSaved.draft === false, '4b: saved throw entry carries its id');
  const cal = M.calendarAttachOf('2026-12-14', 'Asia/Tokyo');
  const work = M.workAttachOf('workout', ' 밴드 외회전 ', 'in_progress', ['밴드', '']);
  for (const a of [stats, cmp, thr, thrSaved, cal, work]) check(!!a && server.readAttach(a) !== null, `4b: server accepts what the app builds (${a?.kind})`);
  const cmpBad = cmp && cmp.kind === 'compare' ? { ...cmp, a: { ...cmp.a, label: 'ph://x/L0/001' } } : null;
  check(!!cmpBad && server.readAttach(cmpBad) === null, '4b: a Photos-style label is still refused by the server');
  const labels = (['ko', 'en', 'ja'] as const).map((l) => M.attachLabel(l, stats));
  check(labels[0].includes('투구') && labels[0].includes('날 수') && labels[1].includes('by days') && labels[2].includes('日数'), `4b: chip label says the unit in KO/EN/JA ${labels.join(' | ')}`);
  check(M.attachChipView('en', { a: cmp!, on: false }).videoNote !== null && M.attachChipView('en', { a: stats, on: false }).videoNote === null, '4b: only video compare says Coach cannot see the video');
  check(M.attachLabel('ko', cmp!).includes('3.1s') && M.attachLabel('ko', cmp!).includes('좌우 반전') && M.attachLabel('ko', cmp!).includes('옮김') && M.attachLabel('en', cmp!).includes('2× zoom'), `4b: preview text shows cursor times and transform flags ${M.attachLabel('ko', cmp!)}`);
  /* 수용 기준 — 처음엔 미리보기(안 붙음) · 붙이기 · 빼기 · 닫기 · 보낸 뒤 */
  const s0 = { a: stats, on: false };
  check(M.attachToSend(s0, 't') === null, '4b: default — a visible preview is NOT sent (default bypass)');
  const s1 = M.chipAfter(s0, 'include', 't');
  check(M.attachToSend(s1, 't')?.kind === 'stats', '4b: Include arms it — sent with the next message in that thread');
  check(M.attachToSend(M.chipAfter(s0, 'include'), 't') === null, '4b: Include without an open thread arms nothing (R2)');
  const s2 = M.chipAfter(s1, 'exclude');
  check(s2 !== null && M.attachToSend(s2, 't') === null, '4b: Remove disarms it — preview stays, nothing sent');
  check(M.chipAfter(s1, 'sent') === null && M.chipAfter(s0, 'sent') === s0, '4b: after a send with it attached the chip clears; an unincluded preview stays');
  check(M.chipAfter(s1, 'dismiss') === null && M.chipAfter(s1, 'gone') === null, '4b: close / server refusal removes the candidate');
  const v0 = M.attachChipView('ko', s0);
  const v1 = M.attachChipView('ko', s1 ?? s0);
  check(v0.state.includes('미리보기') && v0.toggle === '붙이기' && v1.toggle === '빼기' && v0.a11y.includes(v0.label), '4b: labelled Include / Remove and an accessible preview of the exact fields');
  /* 저장소 — 맨 위 화면 · 지금 탭만, 1분 · 같은 계정만 */
  S.putCoachAttach('route-1', 'a', '/records', JSON.stringify(stats));
  check(S.attachOfRoute('route-1', '/records')?.kind === 'stats' && S.attachOfRoute('route-1', '/') === null, '4b: a tab screen attaches only while its tab is shown');
  S.putCoachAttach('route-1', 'a', null, '');
  check(S.attachOfRoute('route-1', '/records') === null, '4b: unmounted screen leaves nothing');
  S.stageCoachAttach('owner-A', stats, 1_000);
  check(S.peekCoachAttach('owner-B', 2_000) === null && S.peekCoachAttach('owner-A', 2_000)?.kind === 'stats' && S.peekCoachAttach('owner-A', 70_000) === null, '4b: staged chip is per account and expires after a minute');
  S.clearStagedAttach();
  check(S.peekCoachAttach('owner-A', 2_000) === null, '4b: cleared after the chat opened');
  const fs = await import('node:fs');
  const chat = fs.readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  const dock = fs.readFileSync('native/src/coach/dock.tsx', 'utf8');
  /* R2: 누른 순간을 찍고(snapActivation) 기다린 뒤 다시 확인해 그 계정 것으로만 — 동작은 native-coach-send-attach-selftest F · G */
  check(/snapActivation\(\+\+activation\.current, owner, topKey, shell\.active\)/.test(dock) && /stageCoachAttach\(act\.owner, allowed && !fixture \? candidateOf\(act\) : null\)/.test(dock), '4b: the dock snapshots the top screen item at tap time and stages it only if still valid');
  /* R2: 보내기는 그 보내기 줄에 얼린 자료만(다시 보내기도) — 동작은 scripts/native-coach-send-attach-selftest.mts 가 실제 화면 코드로 본다 */
  check(/\.\.\.\(sent \? \{ attach: sent\.a \} : \{\}\)/.test(chat) && /sentAttachOf\(attach, shown\.key\)/.test(chat) && /again\.attach\)/.test(chat) && !/attachToSend\(attach\)/.test(chat) && /on: false/.test(chat), '4b: chat starts as preview; send freezes the included chip on the request; retry re-sends only that frozen payload');
  const adapters = ['native/src/records/stats.tsx', 'native/src/compare/ui/workbench.tsx', 'native/src/calendar/screen.tsx', 'native/src/app/pitch/edit.tsx', 'native/src/app/workout.tsx'];
  check(adapters.every((f) => /useCoachAttach\(/.test(fs.readFileSync(f, 'utf8'))), '4b: stats · compare · calendar · throw · workout screens publish their item');
});

await section('6b first-screen topics', async () => {
  const F = await import('~/coach/chat-follow');
  const st = { keys: ['pain', 'throw'], lastThrow: { date: '2026-12-10', type: '불펜' } };
  for (const l of ['ko', 'en', 'ja'] as const) {
    const t = F.chatTopics(null, null, l, st);
    check(t.length === 2 && t[1].draft.includes({ ko: '12월 10일 불펜', en: 'bullpen log from Dec 10', ja: '12月10日のブルペン' }[l]) && t[0].draft.length > 10, `6b: ${l} two cards, pain first, throw draft names the real date`);
  }
  const rec = F.chatTopics({ kind: 'velocity', id: 'v1' } as never, { ok: true, label: '12월 10일 구속' }, 'ko', st);
  check(rec.length === 2 && rec[0].sub === '12월 10일 구속', '6b: a record thread keeps its record question first, then one starter');
  check(F.chatTopics(null, null, 'ko', null).length === 1, '6b: older server (no starters) → the single original card');
  check(F.chatTopics(null, null, 'en', { keys: ['week', 'base'], lastThrow: null }).length === 2, '6b: week + generic');
  check(F.chatTopics(null, null, 'ko', { keys: ['throw'], lastThrow: null }).length === 1, '6b: a throw key without a confirmed record draws nothing invented');
  const fs = await import('node:fs');
  const chat = fs.readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check(/topics=\{topics\}/.test(chat) && /starterIntro/.test(chat), '6b: chat screen draws the starter cards and the first-use intro');
});

/* ═════════════ 7. 알림 설정 맨 위 '지금 상태' — 꺼짐 · 기록에 반응만 · 쉬는 중 · 다음 후보와 그 조건(계정 시간대) ═════════════ */
await section('7a notify status', async () => {
  const N = (await import('~/coach/notify-status').catch(() => null)) as typeof import('~/coach/notify-status') | null;
  check(!!N?.notifyStatusOf, '7a: notify-status exports notifyStatusOf');
  if (!N?.notifyStatusOf) return;
  const base = {
    nudges: true, on: true, tz: 'Asia/Seoul', hasPush: true, pausedUntil: null, today: '2026-12-11',
    quiet: { start: 22 * 60, end: 7 * 60 }, weekly: { day: 0, minute: 20 * 60 }, evening: 21 * 60,
    start: [null, 18 * 60, 18 * 60, 18 * 60, 18 * 60, 18 * 60, null] as (number | null)[],
    kinds: ['weekly', 'kang-start'] as const, todayReply: null,
  };
  /* 2026-12-11(금) 17:00 KST = 08:00Z */
  const now = new Date('2026-12-11T08:00:00Z');
  const s1 = N.notifyStatusOf({ ...base, kinds: [...base.kinds] }, now);
  const PRO = await import('@/lib/coach/proactive');
  check(PRO.KANG_AFTER_START === N.KANG_AFTER_START_MIN * 60_000, '7a: app uses the server Kang delay (start + 20 min)');
  check(s1.kind === 'next' && s1.nudge === 'kang-start' && s1.weekday === 5 && s1.minute === 18 * 60 + 20, `7a: Kang next = today 18:20 KST (account tz, start + 20) ${JSON.stringify(s1)}`);
  const s2 = N.notifyStatusOf({ ...base, kinds: [...base.kinds], todayReply: 'done' }, now);
  check(s2.kind === 'next' && s2.nudge === 'weekly' && s2.weekday === 0, `7a: today already done → Kang reminder stops, next is Sunday review ${JSON.stringify(s2)}`);
  const s3 = N.notifyStatusOf({ ...base, kinds: [...base.kinds], on: false }, now);
  check(s3.kind === 'recordsOnly', '7a: scheduled notices off → records-only');
  check(N.notifyStatusOf({ ...base, kinds: [...base.kinds], nudges: false }, now).kind === 'off', '7a: umbrella off');
  check(N.notifyStatusOf({ ...base, kinds: [...base.kinds], pausedUntil: '2026-12-13' }, now).kind === 'paused', '7a: paused');
  check(N.notifyStatusOf({ ...base, kinds: [...base.kinds], tz: null }, now).kind === 'noTz', '7a: no confirmed time zone → not scheduled');
  check(N.notifyStatusOf({ ...base, kinds: [...base.kinds], hasPush: false }, now).kind === 'noPush', '7a: no push device (permission denied) → says so');
  check(N.notifyStatusOf({ ...base, kinds: ['weekly'], weekly: { day: 0, minute: 23 * 60 } }, now).kind === 'none', '7a: only candidate inside quiet hours → No scheduled notice');
  /* 여행 — 같은 순간이라도 계정 시간대가 뉴욕이면 그곳의 시각으로 */
  const ny = N.notifyStatusOf({ ...base, kinds: [...base.kinds], tz: 'America/New_York' }, now);
  check(ny.kind === 'next' && ny.weekday === 5 && ny.minute === 18 * 60 + 20, `7a: travel — next slot computed in the account time zone (NY 03:00 → 18:20 same day) ${JSON.stringify(ny)}`);
  /* 자정 직후 · 서머타임 — 뉴욕 2027-03-14 02:00 없음, 18:00 은 그대로 */
  const dst = N.notifyStatusOf({ ...base, kinds: ['kang-start'], tz: 'America/New_York', start: [18 * 60, 18 * 60, 18 * 60, 18 * 60, 18 * 60, 18 * 60, 18 * 60], today: '2027-03-14' }, new Date('2027-03-14T05:30:00Z'));
  check(dst.kind === 'next' && dst.weekday === 0 && dst.minute === 18 * 60 + 20, `7a: DST day keeps 18:20 local ${JSON.stringify(dst)}`);
  const late = N.notifyStatusOf({ ...base, kinds: ['kang-start'], quiet: { start: 0, end: 0 }, start: [23 * 60 + 50, null, null, null, null, null, null] }, now);
  check(late.kind === 'none', `7a: midnight — 23:50 start + 20 crosses midnight → no Kang notice that day ${JSON.stringify(late)}`);
  const lines = (['ko', 'en', 'ja'] as const).map((l) => N.notifyStatusText(l, s1));
  check(lines[0].includes('18:20') && lines[0].includes('시작하지 않았') && lines[1].includes('18:20') && lines[2].includes('18:20'), `7a: status text names the time and the condition ${lines.join(' | ')}`);
  check(N.notifyStatusText('ko', s3).includes('기록'), '7a: records-only text explains Coach reacts to records');
  const fs = await import('node:fs');
  check(/notifyStatusOf\(/.test(fs.readFileSync('native/src/coach/notify-settings.tsx', 'utf8')), '7a: settings screen shows the status line');
});

await section('8a polish wiring', async () => {
  const fs = await import('node:fs');
  const comp = fs.readFileSync('native/src/coach/chat-composer.tsx', 'utf8');
  check(/announceForAccessibility\(notice\)/.test(comp), '8a: send notices are announced to VoiceOver (iOS ignores liveRegion)');
  const chip = fs.readFileSync('native/src/coach/attach-chip.tsx', 'utf8');
  check(/toggle: \{ minHeight: 44/.test(chip) && /x: \{ width: 44, minHeight: 44/.test(chip), '8a: chip Include and close targets are 44pt');
  const list = fs.readFileSync('native/src/coach/thread-list.tsx', 'utf8');
  check(/resumeX: \{ width: 44, minHeight: 48/.test(list), '8a: resume discard target is 44pt');
  check(/numberOfLines=\{3\}/.test(chip), '8a: long chip text wraps (3 lines) instead of overlapping the buttons');
});

/* 검토 06 — 앱 상태 줄과 서버 결정이 같은 시간 규칙: 가을(겹침) · 봄(빈 시각) · 평소 · 서울, 김강단 +20분 · 같은 현지 날짜 · 조용한 시간 */
await section('7b status matches server decisions', async () => {
  const N = await import('~/coach/notify-status');
  const PRO = await import('@/lib/coach/proactive');
  const NP = await import('@/lib/coach/notify-prefs');
  const prefsOf = (v: { tz: string; quiet: { start: number; end: number }; weekly: { day: number; minute: number }; start: (number | null)[]; evening: number }) =>
    ({ ...NP.DEFAULT_NOTIFY, on: true, tz: v.tz, quiet: v.quiet, weekly: v.weekly, start: v.start, evening: v.evening, pausedUntil: null }) as never;
  const viewOf = (o: Partial<{ tz: string; kinds: string[]; quiet: { start: number; end: number }; weekly: { day: number; minute: number }; start: (number | null)[]; evening: number; today: string; todayReply: 'done' | 'skip' | null }>) => ({
    nudges: true, on: true, hasPush: true, pausedUntil: null, todayReply: null, today: '',
    tz: 'America/New_York', quiet: { start: 0, end: 0 }, weekly: { day: 0, minute: 90 }, start: [null, null, null, null, null, null, null] as (number | null)[], evening: 21 * 60, kinds: ['weekly'],
    ...o,
  }) as never;
  /* 가을: 2026-11-01(일) 뉴욕 01:30 은 두 번 — 서버는 time-ambiguous. 앱은 그날을 건너뛰고 다음 주 일요일 01:30 */
  const fallNow = new Date('2026-11-01T04:30:00Z');
  const fv = viewOf({ today: '2026-11-01' });
  const fall = N.notifyStatusOf(fv, fallNow);
  const fallServer = PRO.weeklyDecision({ prefs: prefsOf({ tz: 'America/New_York', quiet: { start: 0, end: 0 }, weekly: { day: 0, minute: 90 }, start: [null, null, null, null, null, null, null], evening: 1260 }), coach: 'ai', dueDate: '2026-11-01', hasRecordsOrGoal: true, now: new Date('2026-11-01T04:00:00Z') });
  check(!fallServer.ok && (fallServer as { block: string }).block === 'time-ambiguous', '7b: server rejects the ambiguous fall-back 01:30 (pair)');
  check(fall.kind === 'next' && !(fall as { today: boolean }).today && (fall as { weekday: number }).weekday === 0, `7b: fall — app no longer shows "today 01:30"; next is the following Sunday ${JSON.stringify(fall)}`);
  /* 봄: 2027-03-14(일) 뉴욕 02:30 은 없다 — 서버 time-gap, 앱도 건너뜀 */
  const springNow = new Date('2027-03-14T05:00:00Z');
  const sp = N.notifyStatusOf(viewOf({ today: '2027-03-14', weekly: { day: 0, minute: 150 } }), springNow);
  const spServer = PRO.weeklyDecision({ prefs: prefsOf({ tz: 'America/New_York', quiet: { start: 0, end: 0 }, weekly: { day: 0, minute: 150 }, start: [null, null, null, null, null, null, null], evening: 1260 }), coach: 'ai', dueDate: '2027-03-14', hasRecordsOrGoal: true, now: new Date('2027-03-14T05:00:00Z') });
  check(!spServer.ok && (spServer as { block: string }).block === 'time-gap', '7b: server rejects the spring-forward gap 02:30 (pair)');
  check(sp.kind === 'next' && !(sp as { today: boolean }).today, `7b: spring — app skips the missing 02:30 ${JSON.stringify(sp)}`);
  /* 평소(뉴욕 화요일) — 김강단 18:00 시작 → 서버 due 18:20 과 같은 시각 */
  const normNow = new Date('2026-12-08T15:00:00Z');
  const start = [null, null, 18 * 60, null, null, null, null] as (number | null)[];
  const nv = N.notifyStatusOf(viewOf({ today: '2026-12-08', kinds: ['kang-start'], start }), normNow);
  const kServer = PRO.kangStartDecision({ prefs: prefsOf({ tz: 'America/New_York', quiet: { start: 0, end: 0 }, weekly: { day: 0, minute: 90 }, start, evening: 1260 }), coach: 'kang', localDate: '2026-12-08', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: normNow });
  const kDue = kServer.ok ? (kServer as { candidate: { dueAt: Date } }).candidate.dueAt : null;
  check(!!kDue && nv.kind === 'next' && (nv as { minute: number }).minute === 18 * 60 + 20 && (nv as { today: boolean }).today, `7b: normal day — app 18:20 equals server due ${kDue?.toISOString()} ${JSON.stringify(nv)}`);
  /* 서울 — 23:50 시작은 +20분이 자정을 넘어 서버 next-day, 앱도 없음. 21:30~08:00 조용한 시간의 저녁 22:00 은 서버 quiet, 앱도 없음 */
  const seoulNow = new Date('2026-12-11T05:00:00Z');
  const late = N.notifyStatusOf(viewOf({ tz: 'Asia/Seoul', today: '2026-12-11', kinds: ['kang-start'], start: [null, null, null, null, null, 23 * 60 + 50, null] }), seoulNow);
  const lateServer = PRO.kangStartDecision({ prefs: prefsOf({ tz: 'Asia/Seoul', quiet: { start: 0, end: 0 }, weekly: { day: 0, minute: 90 }, start: [null, null, null, null, null, 23 * 60 + 50, null], evening: 1260 }), coach: 'kang', localDate: '2026-12-11', planned: true, restSignal: false, started: false, replied: false, recentKang: [], now: seoulNow });
  check(!lateServer.ok && (lateServer as { block: string }).block === 'next-day' && late.kind === 'none', `7b: Seoul — 23:50 +20 crosses midnight on both sides ${JSON.stringify(late)}`);
  const quiet = { start: 21 * 60 + 30, end: 8 * 60 };
  const q = N.notifyStatusOf(viewOf({ tz: 'Asia/Seoul', today: '2026-12-11', kinds: ['choi-evening'], evening: 22 * 60, quiet }), seoulNow);
  const qServer = PRO.choiEveningDecision({ prefs: prefsOf({ tz: 'Asia/Seoul', quiet, weekly: { day: 0, minute: 90 }, start: [null, null, null, null, null, null, null], evening: 22 * 60 }), coach: 'choi', localDate: '2026-12-11', newToday: true, thisWeek: 2, lastWeek: 2, lastFingerprint: null, now: seoulNow });
  check(!qServer.ok && (qServer as { block: string }).block === 'quiet' && q.kind === 'none', `7b: Seoul quiet hours — both sides drop 22:00 ${JSON.stringify(q)}`);
  const ok = N.notifyStatusOf(viewOf({ tz: 'Asia/Seoul', today: '2026-12-11', kinds: ['choi-evening'], evening: 20 * 60, quiet }), seoulNow);
  const okServer = PRO.choiEveningDecision({ prefs: prefsOf({ tz: 'Asia/Seoul', quiet, weekly: { day: 0, minute: 90 }, start: [null, null, null, null, null, null, null], evening: 20 * 60 }), coach: 'choi', localDate: '2026-12-11', newToday: true, thisWeek: 2, lastWeek: 2, lastFingerprint: null, now: seoulNow });
  check(okServer.ok && ok.kind === 'next' && (ok as { minute: number }).minute === 20 * 60 && (ok as { today: boolean }).today, `7b: Seoul normal evening 20:00 on both sides ${JSON.stringify(ok)}`);
});

/* 검토 06 — 이번에 더한 한국어 앱 문구는 ~습니다 · ~합니다 · 짧은 이름(질문 · 선수가 보낼 초안은 예외). 영상 비교 안내는 실제로 붙는 칸만 */
await section('7c KO copy register + exact attach fields', async () => {
  const U = await import('~/coach/i18n-ux');
  const N = await import('~/coach/notify-status');
  const ko = U.uxCopy('ko') as Record<string, unknown>;
  const bad: string[] = [];
  for (const [k, v] of Object.entries(ko)) {
    if (/Draft$/.test(k) && k.startsWith('starter')) continue; /* 선수 말 */
    const out = typeof v === 'function' ? String((v as (...a: unknown[]) => unknown)('2026-12-11', '불펜', 3)) : typeof v === 'string' ? v : '';
    if (!out || /[?？]$/.test(out.trim())) continue;
    if (/요[.!]?$/.test(out.trim()) || /요\. /.test(out)) bad.push(`${k}: ${out}`);
  }
  check(bad.length === 0, `7c: no ~요 endings in new KO app copy ${bad.join(' | ')}`);
  const statuses = [{ kind: 'off' }, { kind: 'recordsOnly' }, { kind: 'noTz' }, { kind: 'noPush' }, { kind: 'none' }, { kind: 'paused', until: '2026-12-13' }, { kind: 'next', nudge: 'kang-start', weekday: 5, minute: 1100, today: true }] as const;
  const koStatus = statuses.map((x) => N.notifyStatusText('ko', x as never));
  check(koStatus.every((x) => !/요[.!]?$/.test(x.trim()) && !/요\. /.test(x)), `7c: KO notify status uses ~습니다/labels ${koStatus.join(' | ')}`);
  for (const l of ['ko', 'en', 'ja'] as const) {
    const note = U.uxCopy(l).attachNoVideo;
    /* R2(GPT 검토): 직접 써서 붙인 메모는 실제로 갈 수 있다 — 그것만 간다고 밝히고, 저장된 메모 · 영상은 안 간다고 적는다(옛 '메모라는 말 없음'을 바꿈) */
    check(/직접 써서 붙인 메모만|note you type here and include|入力して添付したメモだけ/.test(note) && /저장된 메모|Saved notes|保存済みのメモ/.test(note), `7c: ${l} compare note says only a typed, included note goes — ${note}`);
    check(/메모|notes|メモ/.test(U.uxCopy(l).attachHint), `7c: ${l} hint keeps the privacy line (memos never sent)`);
  }
});

await section('5e search stale fencing (client)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('native/src/coach/thread-search.tsx', 'utf8');
  check((src.match(/epoch !== coachCacheEpoch\(\)/g) ?? []).length >= 2, '5e: both search and load-more drop answers that span a local clear/revoke (cache epoch)');
  check(/r\.code === 'stale'/.test(src) && /status: 'error'/.test(src), '5e: a server stale answer clears shown results instead of keeping old hits');
  const chat = fs.readFileSync('native/src/app/coach-chat.tsx', 'utf8');
  check(/key=\{listRevision\}/.test(chat), '5e: drawer (and its search) remounts on reset/revoke transitions');
});

await section('4c compare note + home/armcare/3D adapters', async () => {
  const M = await import('~/coach/attach-model');
  const server = await import('@/lib/coach/attach');
  const view = { zoom: 1, panX: 0, panY: 0, mirror: false };
  const cmp = M.compareAttachOf({ date: '2026-12-01', t: 1, view }, { date: '2026-12-08', t: 2, view })!;
  const s0 = { a: cmp, on: false };
  check(M.attachToSend(s0, 't') === null && (s0 as { note?: string }).note === undefined, '4c: note starts empty (never prefilled) and nothing is sent before Include');
  const s1 = M.chipAfter(M.chipAfter(s0, 'include', 't'), { note: 'B에서 팔이 늦어 보임' });
  const sent1 = M.attachToSend(s1, 't');
  check(sent1?.kind === 'compare' && sent1.note === 'B에서 팔이 늦어 보임', '4c: typed note goes with positions after Include');
  const s2 = M.chipAfter(s1, 'noteOnly');
  const sent2 = M.attachToSend(s2, 't');
  check(sent2?.kind === 'compareNote' && sent2.note === 'B에서 팔이 늦어 보임' && !('a' in (sent2 as object)), '4c: Note only sends just the note');
  const v2 = M.attachChipView('ko', s2!);
  check(v2.label.includes('내가 쓴 메모') && !v2.label.includes('A 2026') && v2.videoNote !== null && v2.videoNote.includes('메모 글만'), `4c: preview shows exactly what is sent (note only, player-provided) ${v2.label}`);
  /* R2(GPT P0): 메모만인데 메모를 비우면 시점까지 넓혀 보내던 것을 뒤집었다 — 꺼 두고 다시 '붙이기'를 기다린다 */
  check(M.attachToSend(M.chipAfter(s2, { note: '  ' }), 't') === null && M.chipAfter(s2, { note: '  ' })?.on === false, '4c: clearing the note in note-only turns inclusion off (never widens to positions)');
  check(M.chipAfter({ a: M.homeAttachOf('2026-12-11', true), on: false }, { note: 'x' })?.note === undefined, '4c: only the compare chip has a note field');
  for (const a of [sent1, sent2, M.homeAttachOf('2026-12-11', null), M.reportAttachOf('lab_1', 'job_1'), ...['회복 루틴', '보통 루틴', '강화 루틴'].map(title => M.workAttachOf('armcare', title, 'planned', []))])
    check(!!a && server.readAttach(a) !== null, `4c: server accepts what the app builds (${a?.kind})`);
  check(M.reportAttachOf(null, 'job') === null && M.reportAttachOf('lab', null) === null, '4c: no 3D chip without both the report and the shown analysis');
  check(server.readAttach({ kind: 'report', id: 'lab_1', jobId: 'job_1', text: 'injected' }) !== null && (server.readAttach({ kind: 'report', id: 'lab_1', jobId: 'job_1', text: 'injected' }) as { text?: string }).text === undefined, '4c: app-supplied report text is dropped (server reads it)');
  const fs = await import('node:fs');
  const files = { home: 'native/src/home/tab.tsx', armcare: 'native/src/app/training-armcare.tsx', lab: 'native/src/app/lab/[id].tsx' };
  check(/useCoachAttach\(homeAttachOf\(today/.test(fs.readFileSync(files.home, 'utf8')), '4c: Home publishes date + check-in flag');
  check(/workAttachOf\('armcare'/.test(fs.readFileSync(files.armcare, 'utf8')) && /custom\.kind === 'routine' && custom\.routine && custom\.routine\.kind === custom\.decision\.kind && !custom\.off && !custom\.pain/.test(fs.readFileSync(files.armcare, 'utf8')), '4c: Armcare publishes only a built routine (no pain/rehab/rest)');
  check(/reportAttachOf\(data\.id, data\.shown/.test(fs.readFileSync(files.lab, 'utf8')), '4c: 3D result publishes the exact report + shown analysis');
});

/* C34 — 500자 한도를 보이게(450자부터 남은 양, 500자면 더 들어가지 않는다는 안내 · 화면 읽기). 입력칸의 maxLength 는 그대로 */
await section('8b composer length limit', async () => {
  const F = await import('~/coach/chat-follow');
  check(typeof F.composerLimitOf === 'function', '8b: composerLimitOf exists');
  if (typeof F.composerLimitOf !== 'function') return;
  check(F.composerLimitOf(0) === null && F.composerLimitOf(449) === null, '8b: quiet below 450 (compact typing unchanged)');
  check(F.composerLimitOf(450)?.kind === 'near' && F.composerLimitOf(499)?.kind === 'near', '8b: near from 450');
  check(F.composerLimitOf(500)?.kind === 'full' && F.composerLimitOf(530)?.kind === 'full', '8b: full at 500 (paste clipped by the input)');
  const U = await import('~/coach/i18n-ux');
  for (const l of ['ko', 'en', 'ja'] as const) {
    const u = U.uxCopy(l);
    check(u.composerNear(470).includes('470') && u.composerNear(470).includes('500') && u.composerFull.includes('500'), `8b: ${l} limit copy names the counts`);
  }
  const fs = await import('node:fs');
  const comp = fs.readFileSync('native/src/coach/chat-composer.tsx', 'utf8');
  /* C34 재확인 뒤: 한도는 네이티브 maxLength 대신 앱 코드(boundComposerText — 8c)가 같은 500 으로 지킨다 */
  check(/boundComposerText\(value, v, COMPOSER_MAX\)/.test(comp) && /composerLimitOf\(value\.length\)/.test(comp) && /announceForAccessibility\(full\)/.test(comp), '8b: composer keeps the 500 limit (JS-bounded), shows the counter and announces when full');
});

/* C34 재확인 — 네이티브 maxLength 의 잘라내기 길(붙인 글이 검게 보임)을 피하고, 앱이 같은 500 한도로 넣은 부분만 자른다 */
await section('8c bounded paste', async () => {
  const F = await import('~/coach/chat-follow');
  check(typeof F.boundComposerText === 'function', '8c: boundComposerText exists');
  if (typeof F.boundComposerText !== 'function') return;
  const b = F.boundComposerText;
  const a490 = '가'.repeat(490);
  check(b(a490, a490 + '나', 500).text === a490 + '나' && !b(a490, a490 + '나', 500).clipped, '8c: under the cap → untouched (typing/IME unaffected)');
  const p = b(a490, a490 + '다'.repeat(40), 500);
  check(p.text.length === 500 && p.text.endsWith('다'.repeat(10)) && p.clipped && p.cursor === 500, `8c: end paste clipped to exactly 500 units ${p.text.length}`);
  const mid = b('앞' + '뒤'.repeat(495), '앞' + 'ㅋ'.repeat(20) + '뒤'.repeat(495), 500);
  check(mid.text === '앞' + 'ㅋ'.repeat(4) + '뒤'.repeat(495) && mid.cursor === 5, `8c: middle insert keeps the suffix and puts the cursor after the inserted part ${JSON.stringify({ len: mid.text.length, cursor: mid.cursor })}`);
  const emoji = b('a'.repeat(498), 'a'.repeat(498) + '😀😀', 500);
  check(emoji.text === 'a'.repeat(498) + '😀' && emoji.text.length === 500, '8c: a surrogate pair is never split');
  const fam = b('a'.repeat(497), 'a'.repeat(497) + '👨‍👩‍👧x', 500);
  check(fam.text === 'a'.repeat(497) && fam.clipped, '8c: a ZWJ emoji cluster is dropped whole rather than cut');
  const hangul = b('a'.repeat(499), 'a'.repeat(499) + '\u1100\u1161\u11A8', 500);
  check(hangul.text === 'a'.repeat(499), '8c: a decomposed (conjoining jamo) syllable is not split');
  check(F.cutUnits('a'.repeat(497) + '👨‍👩‍👧', 500, false) === 'a'.repeat(497) && F.cutUnits('a'.repeat(499) + 'e\u0301', 500, false) === 'a'.repeat(499) && F.cutUnits('a'.repeat(498) + '😀😀', 500, false) === 'a'.repeat(498) + '😀', '8c: fallback without Intl.Segmenter keeps surrogates, ZWJ sequences and combining marks whole');
  /* GPT 기기 확인(9126fe74): Hermes 에는 Intl.Segmenter 가 없어 대체 길 — 498 + 🇰🇷 + Z 를 붙이면 🇰 하나만 남았다 */
  const KR = '\u{1F1F0}\u{1F1F7}';
  const US = '\u{1F1FA}\u{1F1F8}';
  const flag = b('a'.repeat(498), 'a'.repeat(498) + KR + 'Z', 500, false);
  check(flag.text === 'a'.repeat(498) && flag.clipped, `8c: fallback — 2-unit room keeps no half flag (device repro) ${JSON.stringify(flag.text.slice(498))}`);
  check(F.cutUnits('a'.repeat(496) + KR + 'Z', 500, false) === 'a'.repeat(496) + KR, '8c: fallback — 4-unit room keeps the whole flag pair');
  check(F.cutUnits('a'.repeat(494) + KR + US, 500, false) === 'a'.repeat(494) + KR, '8c: fallback — two flags, room for 1.5 keeps the complete first flag only');
  check(F.cutUnits(KR + US + KR, 12, false) === KR + US + KR && F.cutUnits(KR + US + KR, 10, false) === KR + US, '8c: fallback — consecutive flags pair 1-2, 3-4, 5-6 (not 2-3)');
  check(b('a'.repeat(498), 'a'.repeat(498) + KR + 'Z', 500).text === 'a'.repeat(498), '8c: same result with Intl.Segmenter');
  const full = b('a'.repeat(500), 'a'.repeat(500) + 'b', 500);
  check(full.text === 'a'.repeat(500) && full.clipped, '8c: already full → nothing added, clipped flag set');
  const replace = b('a'.repeat(500), 'a'.repeat(250) + 'b'.repeat(10) + 'a'.repeat(245), 500);
  check(replace.text === 'a'.repeat(250) + 'b'.repeat(5) + 'a'.repeat(245) && replace.clipped && replace.cursor === 255, '8c: replacing a selection keeps only what fits in the freed space');
  const swap = b('a'.repeat(500), 'a'.repeat(250) + 'b'.repeat(5) + 'a'.repeat(245), 500);
  check(swap.text === 'a'.repeat(250) + 'b'.repeat(5) + 'a'.repeat(245) && !swap.clipped, '8c: a same-length replacement at the cap is untouched');
  const del = b('a'.repeat(500), 'a'.repeat(499), 500);
  check(del.text === 'a'.repeat(499) && !del.clipped, '8c: deleting at the cap is untouched');
  check(F.sendButtonState({ text: 'a'.repeat(501), busy: false, blocked: false }) === 'disabled' && F.sendButtonState({ text: 'a'.repeat(500), busy: false, blocked: false }) === 'ready', '8c: send gating — over 500 units cannot be sent, exactly 500 can');
  const fs = await import('node:fs');
  const comp = fs.readFileSync('native/src/coach/chat-composer.tsx', 'utf8');
  check(!/maxLength=/.test(comp) && /boundComposerText\(value, v, COMPOSER_MAX\)/.test(comp), '8c: composer bounds in JS instead of the native truncation branch');
  check(/clipped/.test(comp) && /u\.composerFull/.test(comp), '8c: a clipped paste shows the localized "extra text was not added" notice even below 500');
});

await section('5c local fixture search', async () => {
  const fx = await import('~/coach/chat-fixture');
  const local = await import('~/coach/chat-fixture-local');
  fx.rememberCoachFixture('local');
  await new Promise((r) => realTimeout(r, 5));
  const call = (a: string, ...args: unknown[]) => local.localCoachCall(`coach-chat.${a}`, args, 'ko');
  const r = (await call('searchCoachChats', '최고와 평균')) as { ok: boolean; hits: { threadId: string; messageId: string }[] };
  check(r.ok && r.hits.length === 1, `5c: fixture body search finds the record question ${JSON.stringify(r).slice(0, 160)}`);
  if (r.ok && r.hits[0]) {
    const th = (await call('loadCoachThread', r.hits[0].threadId, { around: r.hits[0].messageId })) as { jump?: { found: boolean } };
    check(th.jump?.found === true, '5c: fixture opens at the hit');
  }
  const none = (await call('searchCoachChats', '없는낱말zz')) as { ok: boolean; hits: unknown[]; titles: unknown[] };
  check(none.ok && none.hits.length === 0 && none.titles.length === 0, '5c: no match → empty');
});

if (failed.length) {
  console.error(`native coach UX-135: ${failed.length} failed (${passed} passed)\n- ${failed.join('\n- ')}`);
  process.exit(1);
}
console.log(`native coach UX-135: ${passed} checks passed (pure rules · device fixture · extracted source — no UI/model)`);
