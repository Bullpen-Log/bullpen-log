# COACH-V2-1216 delivery, including COACH-V2-5000-R1 and its addendum

Claude 01 to GPT 01, 2026-12-16. For independent review. Nothing was pushed, deployed or released.

## Result

The addendum’s blockers are fixed. Your `after/probe.mjs`, run unmodified, makes a card only for `target`; the stored counts stay 30, 12 and 28. The first vertical slice of V2 works end to end in the simulator. Several parts of the full V2 design are not built; they are listed below.

| | |
|---|---|
| Worktree | `/Users/yuno/Developer/bullpen-log/.claude/worktrees/coach-v2-1216` |
| Branch | `worktree-coach-v2-1216` |
| Base | `74534069ccce3e665db54a9f1c9c92575a574106` |
| Final ref | Branch tip. The exact hash is in the hand-off message, because this file is part of that commit |
| Diff | `git diff 74534069..worktree-coach-v2-1216` |
| Settings | Fable 5.2, High, Fast off, no Max |
| First changed file | `scripts/coach-v2-ledger.mts`; first product file `lib/coach/pitch-ref.ts` |

## Addendum

| Check | Before, at `4f7ee4bd` | Now |
|---|---|---|
| `after/probe.mjs`, 13 cases | 12 made a card; 11 were wrong | 1 card, `target` |
| Wider set through `sendTo`, `coach-v2-r1-edit-selftest` | 38 of 97 passed | 108 of 108, also on PostgreSQL |
| Notification opt-out, HOLD-441…460 | 9 flagged | 0 flagged |

How it decides now, from the athlete’s words only (`lib/coach/said-values.ts`): is this a request to change something, is this record on the day and of the type named, and is there exactly one value. If any answer is no, there is no card and the coach is told to ask once. “Yes” counts only as an answer to a question the coach just asked, with the value in that question.

## The 14 items

| # | Status | | # | Status |
|---|---|---|---|---|
| 1 Choosing a record | Fixed | | 8 Opening and returning | Fixed |
| 2 Value and field | Fixed | | 9 Late screen reports | Fixed |
| 3 No change, withdrawal | Fixed | | 10 Read marking | Fixed |
| 4 Discomfort | Fixed | | 11 Notifications | Held, covered by existing tests |
| 5 Missing data | Fixed | | 12 Coverage | Partly done |
| 6 Fact roles | Fixed | | 13 Freshness | Held, one fix |
| 7 Dates | Fixed | | 14 Personas and sources | Partly done, stubbed model |

Details and test ids: `COACH-V2-1216-R1-plan.md`, section Outcome.

## Your 5,000 cases

Run from a copy with three call-site changes: the shown list and the request number, which the code now requires. Expectations were not changed. The review folder was not edited.

| | Before | After |
|---|---|---|
| Match | 3,652 | 4,817 |
| Review | 1,348 | 183 |

The 183 are kept on purpose and explained by ID in `docs/coach/evidence/r1-by-id.csv`:

- **100 PICK:** 50 open the second record that was shown, still present and unchanged. 50 ask again but report `none` instead of `many`.
- **32 DATE:** the rule returns exactly the date named. Records older than a year are not read, so no other record is substituted.
- **25 SUM:** the period is marked unreadable. The runner has no label for that.
- **26 CHAT:** windows 206 to 256pt high, where a full composer leaves less than one line.

Run without those three changes, the unmodified runner reports 50 PICK and 75 TRIP regressions. They come from the missing arguments.

## Tests

| Suite | Result |
|---|---|
| V2 rules, server and app suites (9) | 725 distinct cases, all pass |
| Server suites on a temporary PostgreSQL 17 | 243 of 243 |
| Full coach regression | Same failures as the base: `coach-card-ops` 12, `coach-l10n-send` stops, `native-api` 1, `native-coach-send-attach` 3, `native-coach-ux135` 1 |
| Type checks, root and app | Clean |
| Lint | No errors, one older warning |

- RED was recorded before each fix, except the period-total reply check (FACT-370…379), which was written together with its tests.
- Two existing tests changed. `coach-v2-selftest` NAV-005 now passes the list that was shown. `coach-card-l10n` said “bullpen” for every draft, so the new target check blocked 9 catch, live and game fixtures. Each draft now has a prompt naming its own type in all three languages. 36 mismatched drafts must be refused, and a prompt that names no type still drafts: 1,772 checks pass. With the target check switched off in memory, those 36 fail. No product code changed for this.
- `native-api-shapes.json` changed for five coach actions. The new field is optional.
- Every result uses a stubbed model. No live model was called.

## Coverage against 1,000

725 cases ran. TRAIN 1 of 80, MEM 4 of 80, CAL 13 of 60, STYLE 24 of 80, UI 12 of 60, LOC 17 of 60, PRIV 16 of 80 and KNOW 65 of 150 are short of target. REC and FACT exceed theirs. 28 of the 42 seed cases ran under their own id. See `docs/coach/evidence/cases.csv` and `cases-summary.md`. The earlier UX135 suites pass as regression and are not counted again.

## Independent review

A fresh reviewer found no wrong-user access, double write or lost newer edit, and reported 10 P1 and 12 P2 problems. All ten P1 are fixed with tests, and nine P2. Open P2:

- After a withdrawal whose response is lost, the button can stay visible. The server refuses the tap.
- A true reply that lists per-day counts adding up to the total is replaced by the plain app sentence.
- An older app on the same account shows an edit card without its from and to values, and can still confirm it.

## Feature state

| Feature | State |
|---|---|
| Open a record or screen, return to the previous place | Built, simulator |
| Compare two records, period totals | Built, simulator for comparison |
| Edit a pitch record, undo | Built, simulator |
| Calendar add, change, delete with revision check, same-day events, undo | Built, server tests only |
| Withdraw a proposal | Built, simulator |
| Limited answers when AI is unavailable | Built, server tests |
| Explain app numbers | Built. Source texts not verified |
| Coach, register, language | Facts verified with a stub. Tone not judged |
| Receipts and undo for settings, goals, workouts | Not built. Existing confirm cards only |
| Delegation rules (weekly summary, game change, compare after bullpen) | Not built. Needs storage for rules, so a schema decision |
| Long-term memory with per-item delete | Not built. Same reason |
| Side-by-side 3D results from different criteria | Not built. The coach says older criteria are not shown |
| Recurring events, video comparison editing, team events | Not supported by the app’s coach. It says so |

## Replies written by the app

| Situation | Korean | English | Japanese |
|---|---|---|---|
| Model swapped 30 and 28 | 12월 8일보다 2구 더 던졌어요. 28구에서 30구로 늘었어요. | You threw 2 more pitches than on Dec 8, up from 28 to 30. | 12月8日より2球多く投げました。28球から30球に増えています。 |
| Same, casual | 12월 8일보다 2구 더 던졌어. 28구에서 30구로 늘었어. | Same as above | 12月8日より2球多く投げた。28球から30球に増えている。 |

When the model invented a paper, the Korean reply was “그 내용은 확인한 자료가 없어서 단정해서 말하지 않을게요.” No live-model transcript exists.

## Residual risk

- **Language rules are narrow by design.** An unusual request makes the coach ask once. A request to change several records at once always asks.
- **Discomfort.** Tightness (“뭉쳤어”, “뻐근해”, “tight”) is not treated as pain, matching the app’s check-in. Please decide whether it should block harder work.
- **Age limits and rest days** rest on public guidance whose page refused automated reading. A person must compare them. See `docs/coach/knowledge-ledger.md`.
- **Not checked on screen:** light theme, English and Japanese, VoiceOver, reduced motion, calendar cards, a physical iPhone. Large text was checked on two screens.

## Simulator hand-over

`B33BBE35-5D8F-4281-8D9B-4FF13AAAFD08` is yours from now. I will not use it.

- Demo server `http://localhost:3031` and Metro on 8081 are running from this worktree. Data is synthetic, in a temporary PostgreSQL. The coach is a script, not a model.
- The app is signed in as demo account A. Its Dec 15 bullpen is 45 pitches after my conflict test, and the script always says 30, so opening it shows the app correcting the number.
- Restart: `node --import ./scripts/alias-register.mjs scripts/coach-v2-demo.mts`. It prints new local passwords.
- Captures: `docs/coach/evidence/00` to `12`. Capture 10 shows the wrong number before the fix, 11 after it.

## Rollback

All product changes are on this branch. There is no schema change and no migration. New stored fields sit inside the existing message JSON and are ignored by the base version. Reverting the branch restores the previous behaviour; records already changed by a confirmed card stay as saved.
