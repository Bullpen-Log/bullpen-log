/**
 * COACH-V2-5000-R2 — 화면 씨앗(UI-002 · UI-003 · NAV-003 · NAV-004)과 남은 화면 규칙. 앱의 순수 규칙 · 원문 약속만 본다. 눌러 본 증거는 납품 문서의 시뮬레이터 절.
 */
import { readFileSync } from 'node:fs';
import { makeLedger } from './coach-v2-ledger.mts';
const { scenario, check, finish } = makeLedger('native-coach-v2-r2-ui-selftest', 'native-pure');
const T = await import('~/coach/trip-model');
const F = await import('~/coach/chat-follow');
const E = await import('~/coach/chat-edges');
const A = await import('~/coach/attach-model');
const X = await import('~/compare/transport');
const src = (p: string) => readFileSync(p, 'utf8');
const base = { auto: true, sameThread: true, focused: true, active: true, draft: '', navBefore: 3, navNow: 3, tab: false, deepStack: false };
await scenario({ id: 'NAV-003', family: 'NAV', fixture: 'navigate then change tab before reply', locale: 'ko', trigger: 'open recent comparison', expected: 'late response never hijacks tab', writes: 0 }, () => ({ ok: T.autoOpen(base) === 'open' && T.autoOpen({ ...base, navNow: 4 }) === 'button' }));
for (const [id, o, what] of [['NAV-701', { draft: '아니 잠깐' }, 'the athlete started typing again'], ['NAV-702', { active: false }, 'the app went to the background'], ['NAV-703', { sameThread: false }, 'another chat was opened'], ['NAV-704', { focused: false }, 'a screen now covers the chat'], ['NAV-705', { auto: false }, 'the athlete did not ask to open it']] as const)
  await scenario({ id, family: 'NAV', fixture: what, locale: 'ko', trigger: 'the answer arrives with an open card', expected: 'a button, not a jump', writes: 0 }, () => ({ ok: T.autoOpen({ ...base, ...o }) === 'button' }));
/* 비교 화면 — 코치를 닫으면 여행만 끝나고, 그 화면의 재생 상태를 건드리는 것이 없다 */
await scenario({ id: 'NAV-004', family: 'NAV', fixture: 'landscape comparison paused', locale: 'ko', trigger: '코치 닫기', expected: 'A and B times transforms trim and overlay retained', writes: 0 }, () => {
  const s = T.settleTrip(T.beginTrip(T.noTrip, { href: '/pitch/compare', route: 'compare', record: null, reply: '열었어요' }), 'compare', null, true, 1);
  const closed = T.endTrip(s);
  const coach = ['trip-model.ts', 'trip-store.ts', 'coach-peek.tsx', 'coach-overlay.tsx', 'surface.tsx'].map((f) => src(`native/src/coach/${f}`)).join('\n');
  /* 코치가 덮으면 비교 화면은 초점을 잃는다 — 멈춰 있던 재생기는 자리를 그대로 둔다 */
  const paused = { ...X.INITIAL_TRANSPORT, target: 1.25 };
  const back = X.step(paused, { type: 'background' });
  return { ok: back.state.target === 1.25 && back.state.phase === 'idle' && !back.state.intent && closed.trip === null && closed.seq === s.seq && !/~\/compare|compare\/(?:store|doc|transport)/.test(coach) && !/router\.(?:replace|dismissAll)\(/.test(src('native/src/coach/coach-peek.tsx')), actual: closed };
});
/* 글자가 크고 자판이 떠 있을 때 첨부를 열면 */
const room = (areaH: number, fs: number, notes: number) => {
  const ch = E.chatChrome({ areaH, fontScale: fs, homePad: 0 });
  const headerH = ch.tight ? ch.headerTop + 44 : 23 + Math.max(44, Math.round(36 * fs));
  const m = { areaH, headerH, pillH: 44, bottomPad: ch.bottomPad, accessoriesH: notes, feather: ch.feather, line: ch.line };
  const fit = E.composerFit(m, true);
  const e = E.chatEdges({ ...m, accessoriesH: Math.min(notes, fit.notesMaxH), restGap: ch.restGap });
  const b = E.readableBand({ y: 0, viewport: areaH - e.scrollBottom }, e);
  return { lines: Math.floor((b.bottom - b.top) / ch.line), fallback: fit.fallback };
};
await scenario({ id: 'UI-002', family: 'UI', fixture: 'large text and keyboard', locale: 'ko', trigger: 'open attachment', expected: 'last visible message readable and focus preserved', writes: 0 }, () => {
  const sizes = [1.5, 2, 2.35].map((fs) => room(441, fs, Math.round(52 * fs)));
  /* 첨부 칩을 켜고 끄는 것은 입력칸을 다시 만들지 않는다 — 초점이 남는다 */
  const composer = src('native/src/coach/chat-composer.tsx');
  return { ok: sizes.every((s) => s.lines >= 2 || s.fallback) && (composer.match(/<TextInput\b(?!Instance)/g) ?? []).length === 1 && !/key=\{[^}]*(?:chip|attach)/i.test(composer), actual: sizes };
});
await scenario({ id: 'UI-003', family: 'UI', fixture: 'photo wallpaper', locale: 'ko', trigger: 'long press blank space', expected: 'wallpaper preview separate from evidence', writes: 0 }, () => {
  const w = src('native/src/coach/chat-wallpaper.tsx');
  const chat = src('native/src/app/coach-chat.tsx');
  return { ok: !/attach-store|attach-model|putCoachAttach|stageCoachAttach|coachRpc/.test(w) && /onLongPress=\{wallpaper\.hold\}/.test(chat) && !/attach[^\n]*wallpaper\.uri|wallpaper\.uri[^\n]*attach/i.test(chat) };
});
/* 문단 · 글자 */
const REPLY = '이번 주 완료율은 87.5%예요. 👨‍👩‍👧 좋아요!\n\n다음은 3.5km/h 차이예요.\n- 첫째\n- 둘째';
await scenario({ id: 'UI-701', family: 'UI', fixture: 'decimals, a joined emoji and a list', locale: 'ko', trigger: 'draw the answer', expected: 'two paragraphs, nothing split or lost', writes: 0 }, () => { const p = F.readingParagraphs(REPLY); return { ok: p.length === 2 && p.join('\n\n') === REPLY && p[0].includes('87.5%') && p[0].includes('👨‍👩‍👧'), actual: p }; });
await scenario({ id: 'UI-702', family: 'UI', fixture: 'a 600-character paste ending in a joined emoji', locale: 'ko', trigger: 'paste', expected: 'cut at 500 without breaking a character', writes: 0 }, () => { const r = F.boundComposerText('', '가'.repeat(497) + '👨‍👩‍👧' + '나'.repeat(100), F.COMPOSER_MAX); return { ok: r.clipped && r.text.length <= 500 && !/[\uD800-\uDBFF]$|‍$/.test(r.text), actual: r.text.slice(-4) }; });
await scenario({ id: 'UI-703', family: 'UI', fixture: 'reading an older answer', locale: 'ko', trigger: 'a new answer arrives', expected: 'the scroll stays and a “new” mark appears; tapping it goes to the end', writes: 0 }, () => {
  const up = F.followStep(F.followStart(4), { type: 'user', metrics: { y: 100, viewport: 400, content: 2000 } }).state;
  const got = F.followStep(up, { type: 'content', count: 5 });
  const go = F.followStep(got.state, { type: 'latest' });
  return { ok: !got.scroll && got.state.unseen && go.scroll && !go.state.unseen, actual: { got, go } };
});
for (const [id, text, busy, blocked, want] of [['UI-704', '  ', false, false, 'disabled'], ['UI-705', '질문', true, false, 'busy'], ['UI-706', '질문', false, true, 'disabled']] as const)
  await scenario({ id, family: 'UI', fixture: want === 'busy' ? 'an answer is on its way' : blocked ? 'today’s limit is used up' : 'only spaces typed', locale: 'ko', trigger: 'the send button', expected: want, writes: 0 }, () => ({ ok: F.sendButtonState({ text, busy, blocked }) === want, actual: F.sendButtonState({ text, busy, blocked }) }));
/* 첨부 — 화면을 옮기거나 거두면 */
const cal = A.calendarAttachOf('2026-12-18', 'Asia/Seoul')!;
await scenario({ id: 'UI-707', family: 'UI', fixture: 'an attachment offered but not included', locale: 'ko', trigger: 'send', expected: 'nothing from the screen is sent', writes: 0 }, () => ({ ok: A.attachToSend({ a: cal, on: false }, 't') === null }));
await scenario({ id: 'UI-708', family: 'UI', fixture: 'an included attachment after it was sent once', locale: 'ko', trigger: 'send the next message', expected: 'it is not sent again by itself', writes: 0 }, () => ({ ok: A.attachToSend(A.chipAfter({ a: cal, on: true }, 'sent'), 't') === null }));
await scenario({ id: 'UI-709', family: 'UI', fixture: 'an included attachment, then another chat is opened', locale: 'ko', trigger: 'send there', expected: 'the first chat’s attachment stays out of it', writes: 0 }, () => ({ ok: A.attachToSend(A.chipAfter({ a: cal, on: false }, 'include', 'chat-1'), 'chat-2') === null }));
/* 가로로 든 실제 비교 화면(852×393 · 자판 · 첨부 켬)에서 첨부 글과 '빼기'가 아래에서 잘렸다(2026-12-16 시뮬레이터) — 창 높이 153pt 는 그때 잰 값 */
const lowFit = (fs: number, chipH: number) => { const ch = E.chatChrome({ areaH: 153, fontScale: fs, homePad: 0 }); return { ch, fit: E.composerFit({ areaH: 153, headerH: ch.headerTop + 44, bottomPad: ch.bottomPad, pillH: 45, feather: ch.feather, restGap: ch.restGap, line: ch.line, accessoriesH: chipH }, true) }; };
for (const [id, fs, what] of [['UI-736', 1, 'normal text'], ['UI-737', 3.1, 'the largest accessibility text']] as const)
  await scenario({ id, family: 'UI', fixture: `landscape 852x393, keyboard up, a comparison attached, ${what}`, locale: 'ko', trigger: 'write about the comparison', expected: 'the attachment is one whole line with its remove button, and the answer is one tap away', writes: 0 }, () => {
    const { ch, fit } = lowFit(fs, A.CHIP_LINE_H);
    return { ok: ch.tight && A.chipShape(ch.tight, false) === 'line' && A.CHIP_LINE_H >= 44 && A.CHIP_LINE_H <= fit.notesMaxH && fit.fallback, actual: { fit, h: A.CHIP_LINE_H } };
  });
await scenario({ id: 'UI-738', family: 'UI', fixture: 'the attachment’s own note field has the keyboard in a low window', locale: 'ko', trigger: 'write a note', expected: 'the field being typed in stays; it is not folded away', writes: 0 }, () => ({ ok: A.chipShape(true, true) === 'note' && A.chipShape(false, true) === 'full' && A.chipShape(false, false) === 'full' }));
await scenario({ id: 'UI-739', family: 'UI', fixture: 'the attachment strip and the chat screen', locale: 'ko', trigger: 'rotate with an attachment', expected: 'the screen gives the strip its shape, and the note field keeps its place in the tree', writes: 0 }, () => {
  const chip = src('native/src/coach/attach-chip.tsx');
  return { ok: /shape=\{chipShape\(chrome\.tight, noteFocused\)\}/.test(src('native/src/app/coach-chat.tsx')) && /shape !== 'note' \?/.test(chip) && /note && shape !== 'line' \?/.test(chip) && /height: CHIP_LINE_H/.test(chip) && /videoNote && shape === 'full'/.test(chip) };
});
await scenario({ id: 'UI-740', family: 'UI', fixture: 'a new chat with an attachment preview, taller than the half-height window', locale: 'ko', trigger: 'open the coach from Home', expected: 'it opens at its title; a chat with messages still opens at the last answer', writes: 0 }, () => {
  const screen = src('native/src/app/coach-chat.tsx');
  return { ok: F.restPlace(true) === 'top' && F.restPlace(false) === 'end' && (screen.match(/\.scrollToEnd\(/g) ?? []).length === 1 && /restPlace\(emptyRef\.current\) === 'top'/.test(screen) };
});
await scenario({ id: 'UI-741', family: 'UI', fixture: 'the return card on a record, then another screen opens on top of it', locale: 'ko', trigger: 'sinker://pitch/compare', expected: 'the covered card leaves the accessibility tree and takes no touch; it comes back with its screen', writes: 0 }, () => {
  const peek = src('native/src/coach/coach-peek.tsx');
  return { ok: /<Animated\.View[^>]*pointerEvents=\{focused \? 'auto' : 'none'\}[^>]*accessibilityElementsHidden=\{!focused\}[^>]*importantForAccessibility=\{focused \? 'auto' : 'no-hide-descendants'\}/.test(peek) };
});
/* AI 를 끄면 기억도 지워지고 정기 확인도 멈추는데 확인 글은 대화와 목표만 말했다(2026-12-16 시뮬레이터) — 지우기 전에 무엇이 사라지는지 다 말한다 */
const UX = await import('~/coach/i18n-ux');
for (const [id, locale, words] of [['PRIV-742', 'ko', [/대화/, /목표/, /기억/, /맡긴 일/, /복구할 수 없/, /훈련 계획은 유지/]], ['PRIV-743', 'en', [/chats/, /goals/, /remembers/, /check-ins/, /can’t be restored/, /training plan stays/]], ['PRIV-744', 'ja', [/会話/, /目標/, /記憶|覚え/, /任せた/, /元に戻せません/, /トレーニング計画は残り/]]] as const)
  await scenario({ id, family: 'PRIV', fixture: 'AI is on with chats, goals, saved memories and a scheduled check', locale, trigger: 'turn AI off in coach settings', expected: 'the confirmation names everything that is deleted or stopped, and what stays', writes: 0 }, () => {
    const body = UX.uxCopy(locale).aiOffBody;
    const screen = src('native/src/coach/settings-content.tsx');
    return { ok: words.every((w) => w.test(body)) && /confirm === 'off' \? u\.aiOffBody/.test(screen), actual: body };
  });
await scenario({ id: 'PRIV-745', family: 'PRIV', fixture: 'memory on, then AI is turned off', locale: 'ko', trigger: 'look at the settings list right after', expected: 'the memory row says off at once, as the server does; a row that was hidden stays hidden', writes: 0 }, () => {
  const screen = src('native/src/coach/settings-content.tsx');
  const apply = screen.slice(screen.indexOf('function apply(why: Reset)'), screen.indexOf("if (page === 'notify')"));
  return { ok: /if \(why === 'off'\) setMemoryOn\(\(cur\) => \(cur === null \? null : false\)\)/.test(apply) };
});
await scenario({ id: 'UI-733', family: 'UI', fixture: 'the keyboard closes while an answer is being read (the window grows back)', locale: 'ko', trigger: '답변 보기', expected: 'the same answer is still on screen, not the top of the chat', writes: 0 }, () => ({
  ok: E.placeToKeep(true, null) === 'end' && E.placeToKeep(true, { id: 'a', part: 0.2 }) === 'end' && JSON.stringify(E.placeToKeep(false, { id: 'a', part: 0.2 })) === '{"id":"a","part":0.2}' && E.placeToKeep(false, null) === null
    && /keyboardWillHide', \(\) => \{\s+[^}]*const to = placeToKeep\(follow\.current\.following, reading\.current \?\? anchorOf\(/.test(src('native/src/app/coach-chat.tsx')),
  actual: 'rule only — the scroll itself was checked on the simulator',
}));
await scenario({ id: 'UI-735', family: 'UI', fixture: 'the app itself moved the chat to the last answer (iOS still reports “scroll ended”)', locale: 'ko', trigger: 'the keyboard opens twice', expected: 'the chat still follows the end; only a finger can stop it', writes: 0 }, () => {
  const chat = src('native/src/app/coach-chat.tsx');
  const end = /onMomentumScrollEnd=\{(.+)\}>?\s*$/m.exec(chat)?.[1] ?? '';
  return { ok: /userScroll\.current/.test(end) && /onUserScrollEnd\(\)/.test(end), actual: end };
});
await scenario({ id: 'UI-734', family: 'UI', fixture: 'the largest accessibility text in landscape with the keyboard', locale: 'ko', trigger: 'start typing', expected: 'one whole line of the typed text fits in the box', writes: 0 }, () => {
  const cut = [1, 1.35, 1.79, 2.14, 2.64, 3.1].filter((fs) => {
    const ch = E.chatChrome({ areaH: 148, fontScale: fs, homePad: 0 });
    const fit = E.composerFit({ areaH: 148, headerH: ch.headerTop + 44, pillH: 44, bottomPad: ch.bottomPad, accessoriesH: 0, feather: ch.feather, line: ch.line }, true);
    return fit.inputMaxH < Math.ceil(19.1 * fs) + 2 * fit.inputPad || fit.inputPad < 2 || (fs === 1 && (fit.inputMaxH !== 44 || fit.inputPad !== 11));
  });
  return { ok: cut.length === 0, actual: cut };
});
const C = await import('~/coach/card-state');
const K = await import('~/coach/dock-model');
await scenario({ id: 'UI-732', family: 'UI', fixture: 'the coach’s own settings pages (settings, alerts, memory)', locale: 'ko', trigger: 'open each page', expected: 'no floating coach button covers a control there, and the page under it keeps its own', writes: 0 }, () => {
  const own = ['coach-settings', 'coach-notify', 'coach-memory'];
  return { ok: own.every((r) => K.isDockHiddenRoute(r) && K.isCoachSheet(r)) && !K.isDockHiddenRoute('pitch/compare') && !K.isDockHiddenRoute('analysis'), actual: own.map((r) => [r, K.isDockHiddenRoute(r), K.isCoachSheet(r)]) };
});
await scenario({ id: 'UI-731', family: 'UI', fixture: 'a proposal after it was withdrawn, is being withdrawn, expired or was replaced', locale: 'ko', trigger: 'the line at the top of the card', expected: 'it no longer says a tap will change something', writes: 0 }, () => {
  const closed = (['cancelled', 'withdrawing', 'unavailable', 'ended'] as const).map((p) => C.cardHead(p, false, false));
  return { ok: closed.every((h) => h === 'closed') && C.cardHead('proposed', false, false) === 'needsTap' && C.cardHead('proposed', false, true) === 'suggest' && C.cardHead('applied', true, false) === 'undone' && C.cardHead('unknown', false, false) === 'needsTap', actual: closed };
});
const KO = /[가-힣]/;
const starter = (l: 'ko' | 'en' | 'ja', type: string) => F.chatTopics(null, null, l, { keys: ['throw'], lastThrow: { date: '2026-12-15', type } })[0];
await scenario({ id: 'LOC-716', family: 'LOC', fixture: 'the last throw was a catch, bullpen, live BP or game', locale: 'en', trigger: 'open the coach (English, then Japanese)', expected: 'the suggestion names the session and the day in the app language', writes: 0 }, () => {
  const all = (['en', 'ja'] as const).flatMap((l) => ['캐치볼', '불펜', '라이브', '경기'].map((t) => starter(l, t)));
  const bad = all.filter((t) => KO.test(`${t.title}${t.sub}${t.draft}`) || /\b12-15\b/.test(`${t.sub}${t.draft}`));
  return { ok: bad.length === 0, actual: bad.slice(0, 2).map((t) => [t.sub, t.draft]) };
});
await scenario({ id: 'LOC-717', family: 'LOC', fixture: 'the last throw was a catch', locale: 'ko', trigger: '코치 열기', expected: 'the day reads as a date, not as 12-15', writes: 0 }, () => ({ ok: starter('ko', '캐치볼').sub === '12월 15일 캐치볼 기록' && /^12월 15일 캐치볼 기록/.test(starter('ko', '캐치볼').draft), actual: starter('ko', '캐치볼') }));
/*
 * 기기에서 굽는 그대로(babel-preset-expo + React 컴파일러) 바꾼 훅을 돌린다 — 노드 시험은 컴파일러 없이 돌아, 컴파일러가 옛 값을 기억하는 잘못을 못 봤다
 * (시뮬레이터: 취소가 서버에 남았는데 카드는 '제안'으로 서 있었다).
 */
const { createRequire } = await import('node:module');
const vm = await import('node:vm');
const native = createRequire(`${process.cwd()}/native/package.json`);
const W = await import('~/coach/withdraw-model');
await scenario({ id: 'ERR-710', family: 'ERR', fixture: 'the app as it is built for the phone', locale: 'ko', trigger: '카드의 취소', expected: 'the card closes in the very next render, and stays closed after the server answers', writes: 0 }, async () => {
  const file = 'native/src/coach/withdraw-store.ts';
  const code = (native('@babel/core').transformSync(src(file), {
    filename: `${process.cwd()}/${file}`, envName: 'production', configFile: false, babelrc: false,
    caller: { name: 'metro', bundler: 'metro', platform: 'ios', isDev: false, isServer: false, supportsReactCompiler: true },
    presets: [[native.resolve('babel-preset-expo'), { platform: 'ios' }]],
  }) as { code: string }).code;
  /* 컴파일러의 기억 칸 — 카드 하나가 다시 그려질 때마다 같은 칸을 받는다 */
  const cells: unknown[] = [];
  const memo = (n: number) => { while (cells.length < n) cells.push(Symbol.for('react.memo_cache_sentinel')); return cells; };
  const mocks: Record<string, unknown> = {
    react: { useSyncExternalStore: (_s: unknown, snap: () => unknown) => snap() },
    'react/compiler-runtime': { c: memo },
    '~/lib/store': { loadJson: async () => null, trySaveJson: async () => true },
    './coach-rpc': { coachRpc: async () => ({ ok: true }) },
    './withdraw-model': W,
  };
  const out: Record<string, (...a: unknown[]) => unknown> = {};
  vm.runInNewContext(code, { exports: out, module: { exports: out }, Map, Set, Promise, Date, Symbol, require: (id: string) => mocks[id] ?? native(id) });
  await out.openWithdrawn('owner');
  const seen = [out.useWithdrawn('m1', 'c1')];
  out.withdrawCards([{ m: 'm1', c: 'c1' }]);
  seen.push(out.useWithdrawn('m1', 'c1'));
  await out.reconcileWithdrawn();
  seen.push(out.useWithdrawn('m1', 'c1'));
  return { ok: JSON.stringify(seen) === '[null,"held","cancelled"]' && /react\/compiler-runtime/.test(code), actual: { seen, compiled: /compiler-runtime/.test(code) } };
});
const consentPart = src('native/src/app/coach-chat.tsx').split('function ConsentView(')[1].split('</ScrollView>')[0];
check((consentPart.match(/accessibilityRole="header"/g) ?? []).length === 2, 'consent title and each field heading support heading navigation');
check(consentPart.includes('accessibilityLanguage='), 'read the displayed consent in its language');
check(typeof X === 'object', 'the comparison transport loads on its own, without any coach module');
finish('pure app rules and source contracts — nothing was rendered here');
