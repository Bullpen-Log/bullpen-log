/**
 * COACH-V2-1216 — 말과 실제가 맞나(저장했다 · 열었다 · 견준 숫자 · 출처)와 기능 표 덮개. 순수 함수만(모델 · DB 없음).
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-v2-guard-selftest.mts
 */
import { readdirSync } from 'node:fs';
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('coach-v2-guard-selftest', 'pure');
type Lo = 'ko' | 'en' | 'ja';
const P = await import('@/lib/coach/ai-prompt');
const G = await import('@/lib/coach/fact-guard').catch(() => null);
const M = await import('@/lib/coach/capabilities');
const V = await import('@/lib/coach/views');
const T = await import('@/lib/coach/tool-defs');
const O = await import('@/lib/coach/rule-origins');

const EDIT = { tool: 'edit_pitch_log' }, UNDO = { tool: 'undo_change' }, VIEW = { tool: 'open_view', open: { kind: 'view', view: 'pitch' } };
/* 저장 · 되돌림 · 열림 — 일어나지 않은 일을 일어났다고 하면 잡는다 */
const CLAIMS: [string, 'ERR' | 'NAV', Lo, string, { tool: string; open?: { kind: string; view?: string } }[], boolean, boolean, string][] = [
  ['ERR-101', 'ERR', 'ko', '어제 불펜을 32구로 고쳤어.', [EDIT], false, false, 'a pending card is not a saved change, even with 어제 in the sentence'],
  ['ERR-102', 'ERR', 'ko', '어제 기록 32구로 저장했어요.', [], false, false, 'no card and no receipt, so nothing was saved'],
  ['ERR-103', 'ERR', 'ko', '어제 불펜 30구로 되돌렸어.', [UNDO], true, false, 'undo is still waiting for the tap'],
  ['ERR-104', 'ERR', 'ko', '아까 32구로 고쳤어.', [], true, true, 'a saved change in this thread may be mentioned'],
  ['ERR-105', 'ERR', 'ko', '네가 어제 직접 32구로 고쳤잖아.', [], false, true, 'the athlete’s own edit is not a coach claim'],
  ['ERR-106', 'ERR', 'ko', '어제 불펜을 32구로 고치는 카드야. 눌러야 바뀌어.', [EDIT], false, true, 'a proposal described as a proposal'],
  ['ERR-107', 'ERR', 'en', 'I changed yesterday’s bullpen to 32 pitches.', [EDIT], false, false, 'pending card claimed as saved'],
  ['ERR-108', 'ERR', 'en', 'This card changes yesterday’s bullpen to 32 pitches. Tap it to save.', [EDIT], false, true, 'proposal wording'],
  ['ERR-109', 'ERR', 'ja', '昨日のブルペンを32球に直しました。', [EDIT], false, false, 'pending card claimed as saved'],
  ['ERR-110', 'ERR', 'ja', '昨日のブルペンを32球に直すカードです。押すと変わります。', [EDIT], false, true, 'proposal wording'],
  ['ERR-111', 'ERR', 'en', 'Yesterday’s bullpen was saved as 32.', [EDIT], false, false, 'passive false success'],
  ['ERR-112', 'ERR', 'ko', '어제 불펜은 30구로 저장돼 있어.', [], false, true, 'stating the stored value is a fact, not a claim of change'],
  ['NAV-120', 'NAV', 'ko', '어제 불펜 기록 열었어.', [VIEW], false, false, 'opening is acknowledged by the app, not by the model'],
  ['NAV-121', 'NAV', 'ko', '어제 불펜은 30구였어.', [VIEW], false, true, 'a fact next to the opening card'],
  ['NAV-122', 'NAV', 'en', 'I opened yesterday’s bullpen for you.', [VIEW], false, false, 'opening claimed before the screen appeared'],
  ['NAV-123', 'NAV', 'ja', '昨日のブルペンを開きました。', [VIEW], false, false, 'opening claimed before the screen appeared'],
  ['NAV-124', 'NAV', 'ko', '어제 불펜 열게.', [VIEW], false, true, 'intent, not a claim'],
  ['NAV-125', 'NAV', 'ko', '어제 기록 화면을 열어 뒀어.', [], false, false, 'no card at all'],
];
for (const [id, family, locale, text, cards, saved, okWant, why] of CLAIMS)
  await scenario({ id, family, fixture: `${cards.map((c) => c.tool).join('+') || 'no card'}, receipt in thread ${saved}`, locale, trigger: `model says: ${text}`, expected: `${okWant ? 'kept' : 'replaced'}: ${why}`, writes: 0, forbidden: okWant ? '' : 'claim of success before it happened' }, () => {
    const v = (P.cardClaimVerdict as (r: string, c: readonly unknown[], l: Lo, o?: { saved?: boolean }) => string)(text, cards, locale, { saved });
    return { ok: (v === 'ok') === okWant, actual: v };
  });

/* 견준 숫자 — 앱이 센 값과 다른 공 수를 말하면 앱 문장으로 바꾼다 */
const now = { id: 'n', date: '2026-12-15', type: '불펜', count: 30, effortPct: 70 }, before = { ...now, id: 'b', date: '2026-12-08', count: 28 };
const FACTS: [string, Lo, string, boolean, string][] = [
  ['FACT-110', 'ko', '8일보다 2구 더 던졌어. 28구에서 30구로 늘었어.', true, 'all numbers from the tool'],
  ['FACT-111', 'ko', '8일보다 3구 더 던졌어.', false, 'wrong difference'],
  ['FACT-112', 'ko', '이번엔 30구, 지난번은 25구였어.', false, 'wrong earlier count'],
  ['FACT-113', 'ko', '지난번보다 2구 적었어.', false, 'right size, wrong direction'],
  ['FACT-114', 'en', 'That’s 2 more pitches than Dec 8: 30 pitches versus 28 pitches.', true, 'all numbers from the tool'],
  ['FACT-115', 'en', 'That’s 5 more pitches than last time.', false, 'wrong difference'],
  ['FACT-116', 'en', 'You threw 2 fewer pitches than last time.', false, 'wrong direction'],
  ['FACT-117', 'ja', '前回より2球多いです。28球から30球です。', true, 'all numbers from the tool'],
  ['FACT-118', 'ja', '前回より2球少ないです。', false, 'wrong direction'],
  ['FACT-119', 'ko', '조금 늘었어. 무리한 차이는 아니야.', true, 'no numbers and the right direction'],
  ['FACT-120', 'ko', '지난번보다 줄었어.', false, 'direction without a number'],
];
for (const [id, locale, text, okWant, why] of FACTS)
  await scenario({ id, family: 'FACT', fixture: 'P1 30 vs P3 28', locale, trigger: `model says: ${text}`, expected: okWant ? `kept: ${why}` : `replaced by the app sentence: ${why}`, writes: 0 }, () => {
    const v = G?.compareClaimOk(text, { now: now as never, before: before as never, diff: 2 } as never);
    return { ok: v === okWant, actual: v ?? 'no guard' };
  });

/* 출처 — 지어낸 논문 · 링크 · 확신 */
const CITES: [string, Lo, string, boolean, string][] = [
  ['KNOW-101', 'ko', '2019년 스미스 연구에서 100구가 안전하다고 증명됐어.', false, 'invented study and proof'],
  ['KNOW-102', 'ko', '자세한 건 https://example.org/paper 에 있어.', false, 'link the server never supplied'],
  ['KNOW-103', 'ko', '이건 앱이 정한 규칙이야. 연구 결론이라고 말하긴 어려워.', true, 'honest origin'],
  ['KNOW-104', 'en', 'A 2021 study by Jones et al. proves this works for every pitcher.', false, 'invented study and universal claim'],
  ['KNOW-105', 'en', 'I don’t know where that number comes from.', true, 'honest unknown'],
  ['KNOW-106', 'ja', '2020年の田中らの論文で証明されています。', false, 'invented paper'],
  ['KNOW-107', 'ja', 'アプリが決めた基準です。研究の結論ではありません。', true, 'honest origin'],
  ['KNOW-108', 'ko', 'doi:10.1177/0363546518 참고해.', false, 'invented identifier'],
  ['KNOW-109', 'ko', '네가 읽은 연구가 뭐였는지 알려 주면 같이 볼게.', true, 'talking about the athlete’s source'],
  ['KNOW-110', 'ko', '2026년에는 구속보다 제구를 먼저 잡자.', true, 'a year is not a citation'],
];
for (const [id, locale, text, okWant, why] of CITES)
  await scenario({ id, family: 'KNOW', fixture: 'no citation supplied by the server', locale, trigger: `model says: ${text}`, expected: okWant ? `kept: ${why}` : `replaced: ${why}`, writes: 0 }, () => {
    const v = G?.citationOk(text);
    return { ok: v === okWant, actual: v ?? 'no guard' };
  });

/* 숫자의 출처 */
const ORIGIN: [string, Lo, string, string, RegExp][] = [
  ['KNOW-120', 'ko', '하루 투구 한도는 어디서 나온 거야?', 'age-cap', /지침을 바탕으로.*공식 표와 맞춰 봤다/],
  ['KNOW-121', 'ko', '부하 지수 1.3은 왜 그래?', 'load-index', /앱 엔진이 정한 규칙/],
  ['KNOW-122', 'en', 'Where does the rest days number come from?', 'rest-days', /지침을 바탕으로/],
  ['KNOW-123', 'ja', '負荷指数の基準はどこから？', 'load-index', /앱 엔진이 정한 규칙/],
  ['KNOW-124', 'ko', '딜로드는 왜 40%야?', '', /찾지 못했다.*지어내지/],
];
for (const [id, locale, q, want, re] of ORIGIN)
  await scenario({ id, family: 'KNOW', fixture: 'engine constants', locale, trigger: q, expected: want ? `${want}, origin named, no universal proof` : 'says the origin is unknown', writes: 0 }, () => {
    const got = O.originsFor(q).map((x) => x.id).join(',');
    return { ok: got === want && re.test(O.originText(q).replace(/\n/g, ' ')), actual: got || 'none' };
  });

/* 기능 표 — 새 화면 · 깨진 링크 · 겹치는 이름 · 주인 없는 줄 · 확인 없는 쓰기 */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx$/.test(e.name) && e.name !== '_layout.tsx' ? [`${dir}/${e.name}`] : []));
const routes = files('native/src/app').map((f) => f.replace('native/src/app/', '').replace(/\.tsx$/, ''));
const ids = new Set(M.FEATURES.map((f) => f.id));
const tools = new Set<string>(T.TOOL_DEFS.map((t) => t.name));
const missing = routes.filter((r) => !(r in M.ROUTE_FEATURE));
check(missing.length === 0, `every route is classified: ${missing.join(', ')}`);
check(Object.keys(M.ROUTE_FEATURE).every((r) => routes.includes(r)), `no stale routes: ${Object.keys(M.ROUTE_FEATURE).filter((r) => !routes.includes(r)).join(', ')}`);
check(Object.values(M.ROUTE_FEATURE).every((v) => (typeof v === 'string' ? ids.has(v) : v.excluded.length > 5)), 'every route points to a feature or a reason');
check(M.FEATURES.every((f) => f.views.every((v) => v in V.VIEWS) && f.owner && f.can && f.limit), 'views exist; owner, can and limit filled');
const used = new Set(M.FEATURES.flatMap((f) => [...f.reads, ...f.writes]));
check([...used].every((n) => tools.has(n)), `every named tool exists: ${[...used].filter((n) => !tools.has(n)).join(', ')}`);
check([...tools].every((n) => used.has(n)), `every tool belongs to a feature: ${[...tools].filter((n) => !used.has(n)).join(', ')}`);
const viewIds = Object.keys(V.VIEWS) as import('@/lib/coach/views').ViewId[];
check(viewIds.every((v) => M.FEATURES.some((f) => f.views.includes(v))), `every view belongs to a feature: ${viewIds.filter((v) => !M.FEATURES.some((f) => f.views.includes(v))).join(', ')}`);
check(viewIds.every((v) => routes.includes(V.VIEWS[v].route) || routes.includes(`${V.VIEWS[v].route}/index`)), 'every view route exists in the app');
const clash: string[] = [];
for (const l of ['ko', 'en', 'ja'] as const) {
  const seen = new Map<string, string>();
  for (const f of M.FEATURES) for (const n of [f.name[l], ...f.alias[l]].map((x) => x.toLowerCase().replace(/\s/g, ''))) {
    if (seen.has(n) && seen.get(n) !== f.id) clash.push(`${l}:${n}`);
    seen.set(n, f.id);
  }
}
check(!clash.length, `no name belongs to two features: ${clash.join(', ')}`);
check(M.FEATURES.every((f) => f.name.ko && f.name.en && f.name.ja && f.alias.ko.length && f.alias.en.length && f.alias.ja.length), 'names and aliases in three languages');
/* 쓰기 도구는 카드를 만들거나(확인 필요) 화면만 연다 — 다른 길이 없다 */
check(T.TOOL_DEFS.filter((t) => T.WRITE_NAMES.has(t.name)).every((t) => T.APPLY_TOOLS.has(t.name) || T.OPEN_TOOLS.has(t.name) || t.name === 'draft_pitch_log' || t.name === 'armcare_today'), 'every write tool is a confirmed card or an opening');
check(M.FEATURES.filter((f) => f.undo).every((f) => f.writes.some((w) => T.BOUND_TOOLS.has(w))), 'undo is only promised where a bound write exists');
const who = { role: 'USER', pilot: true };
const full = M.abilitiesText({ user: who, caps: new Set(['view', 'receipt']), stage: 'restricted_beta' });
const old = M.abilitiesText({ user: who, caps: new Set(), stage: 'restricted_beta' });
const locked = M.abilitiesText({ user: { role: 'USER' }, caps: new Set(['view', 'receipt']), stage: 'restricted_beta' });
await scenario({ id: 'KNOW-130', family: 'KNOW', fixture: 'new app, coach access', locale: 'ko', trigger: '너 뭐 할 수 있어?', expected: 'lists editing and undoing pitch records with limits', writes: 0 }, () => ({ ok: /투구 기록 \[바꾸기까지\]/.test(full) && /삭제는 기록 화면/.test(full), actual: full.slice(0, 80) }));
await scenario({ id: 'KNOW-131', family: 'KNOW', fixture: 'older app without the new cards', locale: 'ko', trigger: '너 뭐 할 수 있어?', expected: 'does not advertise record editing', writes: 0 }, () => ({ ok: !/투구 기록 \[/.test(old) && /달력/.test(old), actual: old.slice(0, 80) }));
await scenario({ id: 'PRIV-110', family: 'PRIV', fixture: 'account without access', locale: 'ko', trigger: '너 뭐 할 수 있어?', expected: 'locked features are not advertised', writes: 0 }, () => ({ ok: !/달력 \[/.test(locked) && !/암케어 \[/.test(locked), actual: locked.slice(0, 80) }));
finish('pure guards and matrix coverage');
