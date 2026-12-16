# COACH-V2-1216 · Stage 0 evidence

Recorded 2026-12-16 before product changes, completed at hand-off.

- **Base:** `origin/main` `74534069ccce3e665db54a9f1c9c92575a574106`, isolated worktree `.claude/worktrees/coach-v2-1216`, branch `worktree-coach-v2-1216`.
- **Settings:** Fable 5.2, High effort, Fast off, no Max. The user approved Fable for this assignment.
- **Not touched:** primary checkout, order checkout, review folder, shared database, held migrations, `HANDOFF.md`. No schema change.
- **Not available:** the worktree has no `.env`. Server tests and the simulator use a temporary PostgreSQL or PGlite and a stubbed model.

## Failures that existed at the base

| Suite | Result at base |
|---|---|
| `coach-card-ops` | 12 failed, 364 passed (arm care rules) |
| `coach-l10n-send` | Stops with a unique-constraint error |
| `coach-notify-db` | 190 passed, 1 failed (depends on the time of day; passes now) |
| `native-api` | 1 blocked: shape of `app-library.loadAppDrillLibrary` |
| `native-coach-send-attach` | 3 failed, 99 passed |
| `native-coach-ux135` | 1 failed (arm care attachment) |

## Where things live

| Job | File |
|---|---|
| Which record is meant, revision, comparison | `lib/coach/pitch-ref.ts` |
| What the message asks for: open, return, undo, withdraw, dates | `lib/coach/intent.ts` |
| When no write card may be made, discomfort | `lib/coach/write-hold.ts` |
| Values the athlete asked to set | `lib/coach/said-values.ts` |
| Checks on what the model says | `lib/coach/fact-guard.ts` |
| Period totals | `lib/coach/facts.ts` |
| Openable screens, feature matrix | `lib/coach/views.ts`, `lib/coach/capabilities.ts` |
| Tools for records | `lib/coach/record-tools.ts` |
| Confirmed writes | `lib/coach/card-ops.ts`, `lib/pitch-log-op.ts`, `lib/coach/calendar-ops.ts` |
| Waiting proposals, shown lists | `lib/coach/proposals.ts` |
| Screen opened by the coach | `native/src/coach/trip-model.ts`, `trip-store.ts`, `coach-peek.tsx` |
