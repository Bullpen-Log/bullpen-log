/**
 * 코치 대화 여러 개 — 앱 안 저장소(native/src/coach/thread-store.ts) 시험.
 * 쓰던 글은 대화마다 따로 · 늦게 온 답은 보낸 대화로만 · 다시 보내기는 같은 번호 · 처음 보낼 때만 새 대화 · 여는 대화 고르기.
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-thread-store-selftest.mts
 */
import assert from 'node:assert/strict';
import { MAIN_RECOVER_MAX, listRowsOf, pickOpenThread, recoverMissing, resetThreadStores, suggestionAction, threadStore } from '~/coach/thread-store';

let passed = 0;
const check = (v: unknown, label: string) => {
  assert.ok(v, label);
  passed++;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// late reply goes to its own thread
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft();
  check(UUID.test(A) && s.open() === A && s.isDraft(A), 'new draft: uuid key, opened, still a draft');
  const send = s.startSend(A, 'A 의 질문');
  check(UUID.test(send.requestId) && send.newThread, 'first send is a new thread');
  check(s.pending(A).length === 1 && s.pending(A)[0].state === 'sending' && s.draft(A) === '', 'sending: text moved out of the composer');
  const B = s.newDraft();
  check(s.open() === B, 'switched to B');
  s.setDraft(B, 'B 에 쓰던 글');
  const landed = s.finishSend(send.requestId, 'A 의 답');
  check(landed === A, 'late reply goes to its own thread');
  check(s.unread(A) && !s.unread(B), 'late reply: A marked unread, B unchanged');
  check(s.open() === B && s.draft(B) === 'B 에 쓰던 글', 'late reply: B still open with its draft');
  check(s.pending(A).length === 0 && !s.isDraft(A), 'late reply: A saved, nothing pending');
  s.setOpen(A);
  check(!s.unread(A), 'opening A clears its unread mark');
  check(s.finishSend('unknown-request', 'x') === null, 'unknown request id is ignored');
}

// drafts are independent
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft();
  s.setDraft(A, 'x');
  const B = s.newDraft();
  s.setDraft(B, 'y');
  s.setOpen(A);
  check(s.draft(A) === 'x' && s.draft(B) === 'y', 'drafts are independent');
  s.setOpen(B);
  check(s.draft(B) === 'y' && s.draft(A) === 'x', 'drafts survive switching back and forth');
}

// retry reuses requestId · first send is newThread until saved · take back
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft({ kind: 'velocity', id: 'v1' });
  check(s.sourceOf(A)?.id === 'v1', 'draft keeps its record source');
  const first = s.startSend(A, '처음');
  s.failSend(first.requestId);
  check(s.pending(A)[0].state === 'failed', 'failed send stays under its message');
  const again = s.retry(first.requestId);
  check(typeof again === 'object' && again?.requestId === first.requestId && again.newThread, 'retry reuses requestId, still a new thread until saved');
  check(s.retry(first.requestId) === null, 'retry only from the failed state');
  s.finishSend(first.requestId, '답');
  const second = s.startSend(A, '두번째');
  check(!second.newThread && second.requestId !== first.requestId, 'after saving: not a new thread, new request id');
  s.failSend(second.requestId);
  check(s.takeBack(second.requestId) === '두번째' && s.draft(A) === '두번째' && s.pending(A).length === 0, 'take back: text returns to the composer');
  s.markSaved(A);
  check(!s.isDraft(A), 'markSaved: thread known to the server');
}

// forget · subscribe · owners · reset clears everything
{
  resetThreadStores();
  const s = threadStore('u1');
  let calls = 0;
  const off = s.subscribe(() => calls++);
  const A = s.newDraft();
  s.setDraft(A, '글');
  check(calls >= 2, 'subscribe: notified on changes');
  const v0 = s.version();
  s.setDraft(A, '글!');
  check(s.version() > v0, 'version: grows on every change (screens re-render from it)');
  off();
  const before = calls;
  s.setDraft(A, '글2');
  check(calls === before, 'unsubscribe stops notifications');
  s.forget(A);
  check(s.open() === null && s.draft(A) === '' && s.pending(A).length === 0, 'forget: open cleared, draft and pending gone');
  const t = threadStore('u2');
  t.setDraft(t.newDraft(), '다른 계정');
  check(threadStore('u1') === s && threadStore('u2') !== s, 'one store per account');
  check(threadStore('u2').open() !== null && s.open() === null, 'accounts do not share open thread');
  resetThreadStores('u2');
  check(threadStore('u2').open() === null && threadStore('u1') === s, 'reset one owner leaves the other');
  s.setDraft(s.newDraft(), 'z');
  resetThreadStores();
  const fresh = threadStore('u1');
  check(fresh.open() === null && fresh.lastViewed() === null, 'reset clears everything');
}

// 설정에서 모두 지운 뒤 — 같은 계정의 열린 화면이 알 수 있게 저장소는 그대로 두고 비운다 · 기록 없이 계속
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft({ kind: 'report', id: 'x', jobId: 'j1' });
  s.setDraft(A, '쓰던 글');
  let told = 0;
  s.subscribe(() => told++);
  s.clearSource(A);
  check(s.sourceOf(A) === null && s.draft(A) === '쓰던 글', 'clearSource: draft keeps its text, loses the record');
  resetThreadStores('u1');
  check(threadStore('u1') === s && s.open() === null && s.draft(A) === '' && told >= 2, 'owner reset clears in place and notifies the open screen');
}

// 서버에 이미 저장된 보내기 — 다시 읽은 대화에 들어 있으면 '보내지 못했어요' 줄을 지운다(같은 말이 두 번 보이지 않게)
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft();
  const a = s.startSend(A, '저장됐는데 답을 못 받음');
  s.failSend(a.requestId);
  const b = s.startSend(A, '진짜 실패');
  s.failSend(b.requestId);
  s.settle(A, [a.requestId, 'other']);
  check(s.pending(A).length === 1 && s.pending(A)[0].requestId === b.requestId, 'settle drops sends the server already saved');
  check(!s.isDraft(A), 'settle: a thread with saved turns is not a draft');
  check(s.finishSend(a.requestId, 'x') === null, 'settle: a late reply for a settled send is ignored');
}

// lastViewed
{
  resetThreadStores();
  const s = threadStore('u1');
  s.setOpen('11111111-1111-4111-8111-111111111111');
  check(s.lastViewed() === '11111111-1111-4111-8111-111111111111', 'last viewed follows setOpen');
}

// pickOpenThread — 설계 6-3 순서
{
  const none = { sourceThread: null, source: null, unreadNudge: null, lastViewed: null, newest: null };
  const src = { kind: 'velocity' as const, id: 'v1' };
  const p1 = pickOpenThread({ ...none, source: src, sourceThread: 'T1', unreadNudge: 'N', lastViewed: 'L', newest: 'W' });
  check(p1.kind === 'thread' && p1.id === 'T1', 'pick: record entry → its thread');
  const p2 = pickOpenThread({ ...none, source: src, unreadNudge: 'N', lastViewed: 'L' });
  check(p2.kind === 'draft' && p2.source?.id === 'v1', 'pick: record entry without a thread → draft with the record');
  const p3 = pickOpenThread({ ...none, unreadNudge: 'N', lastViewed: 'L', newest: 'W' });
  check(p3.kind === 'thread' && p3.id === 'N', 'pick: unread nudge before last viewed');
  const p4 = pickOpenThread({ ...none, lastViewed: 'L', newest: 'W' });
  check(p4.kind === 'thread' && p4.id === 'L', 'pick: last viewed');
  const p5 = pickOpenThread({ ...none, newest: 'W' });
  check(p5.kind === 'thread' && p5.id === 'W', 'pick: newest after relaunch');
  const p6 = pickOpenThread(none);
  check(p6.kind === 'draft' && p6.source === null, 'pick: nothing → empty draft');
  // 2026-12-09 메인 대화 — 코치 단추로 열면 늘 메인(기록 입구 · 보내지 않은 새 대화는 그대로 지킨다)
  const m1 = pickOpenThread({ ...none, main: 'M', unreadNudge: 'N', lastViewed: 'L', newest: 'W' });
  check(m1.kind === 'thread' && m1.id === 'M', 'main: normal entry opens main over unread, last viewed and newest');
  const m2 = pickOpenThread({ ...none, main: 'M', source: src, sourceThread: 'T1' });
  check(m2.kind === 'thread' && m2.id === 'T1', 'main: record entry still opens its record conversation');
  const m3 = pickOpenThread({ ...none, main: 'M', source: src });
  check(m3.kind === 'draft' && m3.source?.id === 'v1', 'main: record entry without a thread is still a record draft');
  const m4 = pickOpenThread({ ...none, main: 'M', lastViewed: 'L', keepLastViewed: true });
  check(m4.kind === 'thread' && m4.id === 'L', 'main: an unsent new topic draft is kept (draft guard)');
}

// 보내지 않은 글이 있는 새 대화 — 말없이 떠나지 않는다(설계 2절 · 6-5)
{
  resetThreadStores();
  const s = threadStore('u1');
  const A = s.newDraft();
  check(!s.isBusyDraft(A), 'busy draft: empty draft is not busy');
  s.setDraft(A, '긴 질문');
  check(s.isBusyDraft(A), 'busy draft: unsent text');
  s.setDraft(A, '');
  const f = s.startSend(A, '실패한 첫 말');
  s.failSend(f.requestId);
  check(s.isBusyDraft(A), 'busy draft: failed first send');
  const fr = s.retry(f.requestId);
  s.finishSend(typeof fr === 'object' && fr ? fr.requestId : '', '답');
  check(!s.isBusyDraft(A), 'busy draft: saved thread is never a busy draft');
  const keep = pickOpenThread({ sourceThread: null, source: null, unreadNudge: 'N', lastViewed: 'L', newest: 'W', keepLastViewed: true });
  check(keep.kind === 'thread' && keep.id === 'L', 'pick: an unsent draft outranks an unread nudge');
  const rec = pickOpenThread({ sourceThread: 'T1', source: { kind: 'velocity', id: 'v1' }, unreadNudge: null, lastViewed: 'L', newest: null, keepLastViewed: true });
  check(rec.kind === 'thread' && rec.id === 'T1', 'pick: a record entry still opens its record (the screen asks first)');
}

// R2 — 지워진 메인(AI 끄기 · 다른 기기)에서 한 번에 새 메인으로, 끝없이 다시 고르지 않는다
{
  const topic = recoverMissing({ key: 'T', main: 'M1', serverMain: 'M1', tries: 0 });
  check(topic.main === 'M1' && topic.tries === 0, 'missing topic: main untouched (screen opens main)');
  const fresh = recoverMissing({ key: 'M1', main: 'M1', serverMain: 'M2', tries: 0 });
  check(fresh.main === 'M2' && fresh.tries === 1, 'missing main: switch to the main the server reports');
  check(recoverMissing({ key: 'M1', main: 'M1', serverMain: 'M1', tries: 0 }).main === null, 'missing main: server repeats the same id → stop (draft)');
  check(recoverMissing({ key: 'M1', main: 'M1', serverMain: null, tries: 0 }).main === null, 'missing main: server gives no main → stop (draft)');
  check(recoverMissing({ key: 'M3', main: 'M3', serverMain: 'M4', tries: MAIN_RECOVER_MAX }).main === null, 'missing main: at the retry cap → stop (draft)');
  // 화면 흐름 흉내: 열린 대화가 사라지면 forget → 열쇠가 비면 메인(없으면 초안)을 연다 · 불러오기마다 서버가 답한다
  const drive = (server: (id: string) => { missing: boolean; mainId: string | null }, start: string) => {
    let main: string | null = start;
    let tries = 0;
    let open: string | null = start;
    let loads = 0;
    while (open && loads < 50) {
      loads++;
      const r = server(open);
      if (!r.missing) break;
      const next = recoverMissing({ key: open, main, serverMain: r.mainId, tries });
      main = next.main;
      tries = next.tries;
      open = main;
    }
    return { loads, open };
  };
  const revoked = drive((id) => (id === 'M2' ? { missing: false, mainId: 'M2' } : { missing: true, mainId: 'M2' }), 'M1');
  check(revoked.open === 'M2' && revoked.loads === 2, 'AI off: stale main → one recovery load → new main');
  let n = 0;
  const churn = drive(() => ({ missing: true, mainId: `X${++n}` }), 'M1');
  check(churn.open === null && churn.loads <= 1 + MAIN_RECOVER_MAX, 'repeatedly vanishing main: bounded loads, then a draft');
  const legacyLoop = drive(() => ({ missing: true, mainId: 'M1' }), 'M1');
  check(legacyLoop.loads === 1 && legacyLoop.open === null, 'server keeps reporting the stale id: one load, no loop');
}

// R2 — 지워진 메인에 쓰던 글은 새 메인으로 옮긴다(말없이 사라지지 않게)
{
  resetThreadStores();
  const s = threadStore('u1');
  s.setOpen('M1');
  s.setDraft('M1', '쓰던 질문');
  s.moveDraft('M1', 'M2');
  check(s.draft('M2') === '쓰던 질문' && s.draft('M1') === '' && s.open() === null, 'stale main: draft moves to the new main, old key forgotten');
  s.setDraft('M3', '이미 쓴 글');
  s.setDraft('M2', '다른 글');
  s.moveDraft('M2', 'M3');
  check(s.draft('M3') === '이미 쓴 글', 'stale main: an existing draft on the new main is not overwritten');
}

// R2 — 목록 줄: 서버가 준 메인은 늘 맨 위, 주제 대화는 받은 차례 · 찾기는 주제만 거른다
{
  const topics = Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, title: `주제 ${i}`, main: false }));
  const list = [...topics.slice(0, 199), { id: 'M', title: '메인 대화', main: true }];
  const all = listRowsOf(list, '');
  check(all.main?.id === 'M' && all.rows[0].id === 'M' && all.rows.length === 200, '200 rows with an old main: main pinned first');
  check(all.rows.slice(1).map((r) => r.id).join() === topics.slice(0, 199).map((t) => t.id).join(), 'topics keep the server order');
  const hit = listRowsOf(list, '주제 42');
  check(hit.rows.map((r) => r.id).join() === 'M,t42' && !hit.noMatch, 'search filters topics, main stays pinned');
  const none = listRowsOf(list, '없는 글');
  check(none.rows.map((r) => r.id).join() === 'M' && none.noMatch, 'search with no topic match: main + no-result line');
  const noMain = listRowsOf(topics.slice(0, 3), '');
  check(noMain.main === null && noMain.rows.length === 3, 'no main in the list: topics only');
}

// suggestionAction
check(suggestionAction('') === 'insert' && suggestionAction('  \n ') === 'insert', 'suggestion: empty composer inserts');
check(suggestionAction('쓰던 글') === 'confirm', 'suggestion: a written draft asks first');

console.log(`coach thread store: ${passed} checks passed`);
