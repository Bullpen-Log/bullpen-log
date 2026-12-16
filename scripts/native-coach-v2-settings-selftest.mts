/** COACH-V2-5000-R2 12번 — 앱의 맡기기 · 기억 화면이 쓰는 순수 규칙과 세 언어 글. 화면 모양 · 누르기는 시뮬레이터에서 따로 본다. */
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('native-coach-v2-settings-selftest', 'native-pure');
const N = await import('../native/src/coach/notify-model.ts');
const M = await import('../native/src/coach/memory-model.ts');
const { coachCopy, notifyErrorText } = await import('../native/src/coach/i18n.ts');
const { readNotifyPatch } = await import('@/lib/coach/notify-prefs');
const { nudgeBody } = await import('@/lib/coach/proactive-copy');
const base = { nudges: true, on: true, tz: 'Asia/Seoul', quiet: { start: 1320, end: 480 }, weekly: { day: 0, minute: 1080 }, coach: 'ai', start: [], kinds: ['weekly'], today: '2026-12-16' };
let n = 500;
const S = (trigger: string, expected: string, ok: boolean, actual?: unknown, family: 'PRIV' | 'LOC' | 'UI' | 'ERR' = 'UI', locale: 'ko' | 'en' | 'ja' = 'ko') =>
  scenario({ id: `${family}-${++n}`, family, fixture: 'server view', locale, trigger, expected, writes: 0 }, async () => ({ ok, actual }));

await S('rules missing from an older server', 'the section is not drawn', N.notifyViewOf(base)?.rules === undefined);
const v = N.notifyViewOf({ ...base, rules: [{ id: 'game', on: 'yes' }, { id: 'delete_everything', on: true }, { id: 'bullpen', on: true, stale: true, since: 3 }], ruleLog: [{ id: 'a', rule: 'game', on: '2026-12-15', result: 'weird' }, { id: 1, rule: 'game' }] });
await S('a damaged rule list', 'unclear means off; unknown rules are dropped', JSON.stringify(v?.rules) === JSON.stringify([{ id: 'game', on: false, stale: false, since: null }, { id: 'bullpen', on: true, stale: true, since: null }]), v?.rules, 'ERR');
await S('an unknown result code', 'shown as not sent, never as sent', v?.ruleLog?.length === 1 && v.ruleLog[0].result === 'stopped', v?.ruleLog, 'ERR');
for (const id of ['weekly', 'game', 'bullpen'] as const)
  for (const on of [true, false]) await S(`${id} ${on ? 'on' : 'off'}`, 'the app sends exactly what the server accepts', !!readNotifyPatch(N.rulePatch(id, on)), N.rulePatch(id, on));
for (const raw of [null, {}, { ready: false, on: true, items: [] }, { ready: 'true' }]) await S(`memory view ${JSON.stringify(raw)}`, 'no memory screen', M.memoryViewOf(raw) === null, undefined, 'PRIV');
const m = M.memoryViewOf({ ready: true, on: 1, items: [{ id: 'a', text: 'x', revision: 1, confirmedAt: '2026-12-16T00:00:00Z' }, { id: 'b', text: '', revision: 1 }, { text: 'no id', revision: 1 }], log: [{ id: 'l', op: 'hack', at: 'x' }, { id: 'l2', op: 'add', at: '2026-12-16T00:00:00Z' }] });
await S('damaged memory rows', 'only complete rows; unclear means off', m?.on === false && m.items.length === 1 && m.log.length === 1, m, 'ERR');
await S('unchanged or empty edit', 'Save stays disabled', !M.canSaveEdit('a', 'a') && !M.canSaveEdit('a', '  ') && !M.canSaveEdit('a', ' a ') && M.canSaveEdit('a', 'b'));
await S('a broken date', 'no date shown', M.localDay('nope') === '' && /^\d{4}-\d{2}-\d{2}$/.test(M.localDay('2026-12-16T12:00:00Z')));
for (const l of ['ko', 'en', 'ja'] as const) {
  const t = coachCopy(l);
  const view = N.notifyViewOf({ ...base, locale: l })!;
  for (const id of ['weekly', 'game', 'bullpen'] as const) {
    const k = N.ruleKind(id);
    const text = [t.notifyKindName[k], N.kindWhen(t, view, k), nudgeBody(k, l).body].join('|');
    await S(`${id} name, when, lock-screen text`, 'in the app language, with no record numbers on the lock screen', text.split('|').every(Boolean) && (l === 'ko' ? /[가-힣]/.test(text) : !/[가-힣]/.test(text)) && !/\d/.test(nudgeBody(k, l).body.replace('1週間', '')), text, 'LOC', l);
  }
  const errs = ['needs-on', 'needs-ai'].map((e) => notifyErrorText(t, e, 'x'));
  await S('needs-on / needs-ai', 'each has its own next step', new Set([...errs, t.notifySaveFailed]).size === 3, errs, 'LOC', l);
  const all = Object.entries(t).filter(([key]) => /^memory|^notifyRule|^notifyNeeds/.test(key)).map(([, x]) => (typeof x === 'function' ? String((x as (...a: unknown[]) => unknown)('A', 'B', 'C')) : typeof x === 'object' ? Object.values(x as object).join('|') : String(x)));
  await S('every new sentence', l === 'ko' ? 'formal Korean, no casual endings' : 'no Korean left', l === 'ko' ? !all.some((x) => /(?<!까)요[.?!]?$/.test(x)) : !all.some((x) => /[가-힣]/.test(x)), all.filter((x) => (l === 'ko' ? /(?<!까)요[.?!]?$/.test(x) : /[가-힣]/.test(x))), 'LOC', l);
}
check(n - 500 >= 30, 'at least thirty cases ran');
finish('pure app code — no screen was rendered');
