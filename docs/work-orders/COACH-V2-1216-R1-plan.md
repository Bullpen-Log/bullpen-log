# COACH-V2-1216 · R1 plan (response to COACH-V2-5000-R1)

Owner: Claude 01. Reviewer: GPT 01. Written 2026-12-16, before any R1 fix, against `b4d7cd8a` (first implementation `09adc340`, plus the simulator fixes).
Settings: Fable 5.2, High, Fast off, no Max. No live model, production, shared DB, push or deployment.

## What was reproduced first

| Check | Result at `b4d7cd8a` |
|---|---|
| Reviewer's runner, copied to a scratch folder and run in this worktree | `cases.csv` is byte-identical to the reviewer's: 3,652 match, 1,348 review |
| `scripts/native-coach-v2-r1-selftest.mts` (new, hand-written expectations, 175 cases) | 58 pass, **117 fail** |
| Separate probe, item 2 | `12월 15일 불펜을 32구로 수정해줘` accepts 12, 15 and 32 as the count |

The 1,348 flags are patterns times contexts, not defects. Grouped by cause they reduce to the rows below. The review folder is not edited. The reviewer's runner calls some functions without arguments that R1 adds (the list that was shown, the request number), so after the fixes it is run from an adapted copy and compared by ID. Every changed verdict is explained, never silenced.

## Triage

Status: **present** = reproduced in current code · **risk** = plausible, not reproduced · **held** = already safe, test added to keep it · **later** = outside this round, reason given.

| # | Finding | Status | Reproduction | Who actually uses it | Change | Test | Priority | Residual risk |
|---|---|---|---|---|---|---|---|---|
| 1 | Ordinal picks a different record after the list changes; focus ignores a conflicting type | present | REC-303…311 | `record-tools.ts` `openView`, `editLog`, `compare_pitches` through `resolvePitch` | Store the shown list (id + revision, at most 4) with the coach turn. An ordinal resolves only against that list. Changed, deleted, out of range, wrong type or wrong day asks again | pure REC-301…315, server turn with delete, insert and edit between the list and the choice | P0 | A list older than the previous coach turn is not honoured; the athlete is asked again |
| 2 | Any number in the sentence is accepted as the new value | present | REC-320…344 | `editLog`; `sanitizeAct` for the draft card | New `said-values.ts` binds a value to its field: date, time, old value, negated, quoted, velocity, sets and effort numbers are not a pitch count. Two possible values means ask. A type change needs the target wording | pure, plus server turns where the model stub proposes the wrong number | P0 | Unusual wording asks once more instead of guessing |
| 3 | "수정하지 마", "방법만 설명", "보류해" do not block or withdraw | present | REC-350…366. Also found the opposite error: "빼지 말고 세트만 줄여줘" and "경기 취소됐어" wrongly ended a waiting card | `tools.ts` hold check for every write tool; `coach-chat.ts` supersession | Wider hold rules with affirmative-final-clause exceptions. Withdrawal is applied before the quota, consent and provider checks so it works without an answer. Waiting cards are found by age (30 minutes), not by the last 60 turns. A clear withdrawal also ends the other unpressed write cards of the last coach turn | pure, plus server: quota block, provider error, sibling thread, more than 60 turns, calendar card | P0 | A request that never reaches the server cannot withdraw; expiry and the revision check still apply |
| 4 | 욱신, 시큰, 쓰라림, double negation and "still" are missed | present | KNOW-301…306, 315, 316, 318, 321, 322, 325, 326 | `tools.ts` blocks only load-increasing cards | Wider vocabulary in three languages, double negation, past-and-resolved versus still present. Reading, opening, rest and lighter work stay available | pure, plus server: load card refused, rest card allowed | P0 | Looks at the current message only. The engine's own check-in rules still apply to earlier reports |
| 5 | No record this period compared as −100% | present | FACT-301…303, 306 | `pitch_totals` tool | "No record now" is not comparable. A range wholly before the one-year limit is answered without reading rows. "This week" is compared with the same weekdays of last week | pure, plus server tool text | P0 | Records still waiting on the phone are unknown to the server; the tool text says missing is not inactivity |
| 6 | Swapped sides, the difference read as a total, 999%, fatigue and velocity claims pass | present | FACT-321…342 | `coach-chat.ts` reply check after `compare_pitches` | Each number must match its role (now, before, difference, percent, date). Unmeasured metrics fail. On failure the app's own sentence is used, followed only by commentary without numbers or metrics. Totals get the same kind of check | pure, plus saved, replayed and reopened reply | P0 | Deliberately strict: some correct but unusual wording is replaced by the plain app sentence |
| 7 | Invalid dates throw; explicit years and ranges fall to another record | present | FACT-350…360, 364 | `offline.ts` (inside a catch, so no crash reached the app) | Validate before formatting; honour year, ISO and "작년"; ranges and several dates give no answer | pure, plus the offline path | P1 | Dates use the record calendar the app already uses (Korea) |
| 8 | Quoted, cancelled or negated opening and returning still move the screen | present | NAV-301…319 | `open_view`, `go_back` `auto` flag | Judge the final instruction; quotations, questions about the phrase and withdrawals do not open. "저장은 하지 마" does not block opening | pure, plus server: card stays a button or is absent | P1 | Unrecognised requests show a button |
| 9 | A late report from an earlier request settles the new one | present | NAV-330, 331, 333. No cross-account disclosure was reproduced: the text is dropped when the owner changes | `trip-store.ts`, `coach-peek.tsx`, `pitch/[date].tsx` | Request number travels in the address and must match. Record screens report after their content is ready. A bounded wait ends in neutral wording | pure, plus simulator | P1 | Screens that only open (settings, lists) report when drawn |
| 10 | 1pt of a message counts as read | present | UI-301, 302 | `coach-chat.tsx` unread marking | At least one text line, or the whole item if shorter. Dwell, foreground and no-overlay conditions are checked in the current code first | pure, plus simulator with large text | P1 | Very low windows keep one line rather than two |
| 11 | Notifications beyond the verdict | risk | The verdict matched 500 of 500 | `proactive-db.ts`, `proactive-send.ts` | Trace queue replay, opt-out after enqueue, deleted events and several devices in the existing database tests; add only the missing ones | isolated DB with a fake sender | P2 | Real delivery stays unverified |
| 12 | Feature-by-action coverage | later, partly now | – | – | Matrix exported from code with open, read, preview, write, undo and manual columns. Multi-turn stories for what exists; the rest listed as manual or unsupported | matrix self-test, stories in the ledger | P2 | Video A/B, recurring events and team roles stay manual |
| 13 | Freshness at confirmation | held, with two open questions | Revoked consent, removed access, changed record and double confirmation already refuse (PRIV-120, 121, REC-110, ERR-002) | `applyCoachCard` | Add revoke then agree again, and change away then back. The second is content-identical, so the preview is still true and nothing is overwritten; kept on purpose and tested | server | P2 | None known for pitch records |
| 14 | Personas, registers, locales, no data, sources | later, partly now | Invented papers and links are already removed (KNOW-101…110) | reply check | Same facts across four coaches, two registers and three languages with a stubbed model; wording quality needs the reviewer or an approved live test | server matrix | P2 | Stubbed replies do not measure model quality |

## Order of work

1. P0 in this order: 1, 2, 3, 4, 5, 6. Each one: failing test (done), change, pure test, server test through the real action.
2. P1: 7, 8, 9, 10, then a simulator pass for 9 and 10.
3. P2: 13, 11, 12, 14 as far as they can be tested without a live model.
4. Reviewer's runner again from an adapted copy, side-by-side by ID; full regression against the recorded baseline; delivery document.

## Intentionally conservative or not changed

- `SUM-009` in the reviewer's runner can only report "inverted-range" or a number, so it cannot show "unavailable". The new `outside` flag is checked in our own test.
- `PICK-004` expects a question when the first record was deleted and the athlete says "second". With a stored list the second one shown is still exactly identified and unchanged, so it is opened (REC-304). Asking again would add a step without adding safety.
- `CHAT-011…020`: 26 very low windows (206 to 256pt) cannot hold two lines plus a full composer. The plan is one readable line and scrolling, not smaller text.

## Outcome

Written after the fixes. “Fixed” means the failing test now passes through the real server action or the app’s own rule, with a stubbed model.

| # | Result | Evidence |
|---|---|---|
| 1 | Fixed. An ordinal counts only in the list shown in the previous answer. A changed, deleted or out-of-range choice asks again. A date, weekday or type that differs from the record blocks the edit, and blocks an opening or draft when it clearly differs | REC-301…315, NAV-401…404, 501…503, EDIT-D01…D25 |
| 2 | Fixed. The value must be the one the athlete set for that field. Decimals, negatives, ranges, alternatives and “2 more” give no value | REC-320…344, 560…569, REC-410…419, EDIT-N01…N34 |
| 3 | Fixed. An edit card needs an actual request. Questions, stories and plans make none. Withdrawal is heard before the quota, consent and provider checks, and also ends a calendar or workout card from the previous answer | REC-350…394, 520…545, REC-420…426, EDIT-Q, EDIT-W, EDIT-Y |
| 4 | Fixed, with the choice noted under residual risk | KNOW-301…356, KNOW-401…404 |
| 5 | Fixed | FACT-301…307, FACT-401, 402 |
| 6 | Fixed. Extended to the count said about an opened record and to numbers said beside an edit card, both found during this round | FACT-320…349, 370…392, FACT-403…413 |
| 7 | Fixed | FACT-345…368, 395…397 |
| 8 | Fixed | NAV-301…347, NAV-410…412 |
| 9 | Fixed. The request number travels in the address; a wait of 8 seconds ends in neutral wording | NAV-330…335, simulator capture 11 |
| 10 | Fixed: one text line, or the whole item if shorter. Very low windows are unchanged | UI-301…306 |
| 11 | Held. Existing tests already cover queue replay, opt-out after enqueue, time zones, repeated hour, entitlement end and double sending. Nothing added | `coach-notify-db`, `coach-audit-notify-db`, `coach-notify-prefs` |
| 12 | Partly done. Calendar cards now bind to the event’s revision, show other events on that day, and can be undone. The rest is in the delivery document | CAL-001, 003, 430…442, 590 |
| 13 | Held, plus one fix: consent given again, ended access and changed-back records behave as intended; a second undo now goes to the earlier change instead of redoing | REC-430, PRIV-430, 431, REC-591 |
| 14 | Partly done. Four coaches, two registers and three languages keep the same facts with a stubbed model. Wording quality is not judged | STYLE-301…324 |

One wording in the plan above changed: when a comparison is wrong, only the app’s sentence is shown. No model commentary is kept beside it.
