# COACH-AUDIT-FIX-DEC11 — Claude delivery (2026-12-11)

Status: written by Claude; GPT receipt not yet confirmed. Delivery only — not an acceptance, not a release.

- Branch / worktree: `codex/coach-audit-fix-dec11` at `/Users/yuno/.codex/worktrees/coach-audit-fix-dec11/bullpen-log`
- Base: `d596ac4c` (fresh `origin/main`; audited `e0747ec8` + 7 non-coach files)
- **Frozen product candidate: `692b2264e9dd79d74506651e050bf4bcd72c2609`** (all code + tests; supersedes `3fcda6e7` and `260ea873`, see the follow-up sections). Commits on top of it are docs only (this note and the ledger).
- Commits since base: `d49f7414`, `3bb2b879`, `69793193`, `3fd37a26`, `0b3c35f5`, `3a07f32b`, `185adcfb`, `81872252`, `260ea873`, `989e4712` (docs), `3fcda6e7`, `bb089ae0` (docs), `692b2264`.
- Item table with RED → GREEN evidence per item and the owner decisions: `docs/work-orders/coach-audit-fix-dec11-ledger.md`.
- Nothing pushed, deployed, or applied to any live DB. Only synthetic accounts, isolated PGlite, socket-only local Postgres 17, a loopback/fake provider, and fake push.

## Migration (not applied)

`prisma/migrations/20261211150000_coach_audit_fix/migration.sql` (sha256 `33abf778239c7661ad4254af0a04bccab2e45b00c9239445ae9bc1f756325608`, git blob `6e1bdd2886c9864f109a2cc7636e14301b7e64a8`; earlier `7ea82254…` and `29c58d15…` were never applied anywhere) — one explicit `BEGIN`/`COMMIT` transaction around `CoachLog.grantId TEXT`, `CoachMessage.author TEXT`, `locale TEXT`, `register TEXT`; all nullable, additive, no backfill, no new table (existing table grants apply). It sorts after the production-applied `20261211120000_coach_proactive_nudges`. Rollback: `prisma/rollbacks/20261211150000_coach_audit_fix.sql`. `scripts/coach-notify-db-selftest.mts` applies base + nudges + every later migration in isolation, compares with the schema, and runs the rollback on a separate DB. Deploying `main` with this commit applies it through `prisma migrate deploy`; take the backup and notify Kim Min first.

## Dispositions 1–28 (all implemented; fixture deltas per item in the ledger)

| # | Disposition |
|---|---|
| 1 | Pitch-count guard per clause: past-record allowance, number words, set products, ranges/additions, ceilings, EN double negation (`Don’t skip throwing 75`), KO set/decide verbs (`75구로 잡자`), outing-colon bare form (`오늘 불펜: 75구`). |
| 2 | Card-claim verdict per topic: no-card / wrong-card / applied; card-ready claims and topic-scoped `now starts at …` count as claims; history and player-reported changes allowed; one rewrite then fixed localized fallback. |
| 3 | Strict ISO day parsing (calendar-valid, offset required with time), KST floor for program timestamps, one capture day (`captureDayOf`) for background and explicit 3D lookups; excluded and absent look identical (D3). |
| 4 | Retryable seats keep their request ID, bound to the live original grant + thread (24 h); expired/terminal IDs never resend; replay bound to thread and original text; final grant/generation fence after response enrichment on fresh send, `loadCoachThread`, legacy `loadCoachChat`. |
| 5 | Hard monthly cap (D5): serialized admission, conservative reservation (`RESERVE_CALLS` 10, 200 KB request ceiling), per-attempt per-model settlement, unknown attempts charged, fail closed. |
| 6 | Cold-start push tap held until policy is known; bound to the trusted prior owner on this device; dropped when unattributed; live-owner check on immediate and delayed open; A→A still opens once. `/coach-notify`, `/coach-settings` classified `analysis`. |
| 7 | Code-word scrub Korean-only; ISO dates rendered per locale. |
| 8 | Deterministic reply-language/register check (D8), one rewrite then fallback; turn-local explicit translation target (no persisted change); names/quotes preserved; all-Han Mandarin flagged in EN/JA turns. Real-model matrix: `scripts/coach-locale-live.mts --live` (for GPT; not run here). |
| 9 | Nullable `author/locale/register` persisted for new coach replies (D9); optional `author` returned on send, same-ID replay, and thread messages; native append and reopen show the snapshot author; legacy rows neutral. |
| 10 | `replyCoachNudge({kind, nudge, date})` (bare kind still accepted); Kang banner only after a verified route open for the same owner/date, cleared on deny/logout/account change; settings panel sends `{kind, date: view.today}`. |
| 11 | Card execution: prepare outside (no writes) → one fenced transaction (lock, message/grant/card/today recheck, tx-only write, date recheck, done mark) → after-commit effects. Manual server actions use the same tx-only cores via `runTxOp`. No project-wide Prisma transaction scope. |
| 12 | 30-day boundary everywhere (read, replay, prune under lock); revived topics revalidated. |
| 13 | Turn/send deadlines including auth and context awaits; consent re-checked in the SDK fetch adapter right before dispatch, bounded by the deadline; allowlisted model/tool names in logs; SDK log level off. |
| 14 | Account captured at operation start (`native/src/coach/owner-gate.ts`); coach-chat `openInitial`, `agree`, the settings `onStyle` handler, and the settings load effect/`saveStyle` write locale, coach and UI results only when that account is still current, tagged with the start account. Japanese declared (`native/app.json` locales + `native/locales/ja.json`, `CFBundleDisplayName シンカー`); server-locale fallback keyed by owner. **Needs a native binary** (Info.plist); everything else in this delivery is JS (OTA-eligible). |
| 15 | Notification send: facts/plan prep → final gate → single-SQL `lastLook` (prefs, style, status, owned tokens, clock) → transport → inbox only after a real send. |
| 16 | First actually-quiet instant used as expiry. |
| 17 | Confirmed habit separate from offers; keyed offer; `habit-stale` with fresh view. |
| 18 | Distinct workout days; week in fingerprint; comparison dates in the link. |
| 19 | Cache epoch; consent-less responses store no text; in-flight load/send dropped after clearance; the chat screen never draws a cached transcript before the server confirms current consent/generation; a network failure or an authoritative non-missing rejection clears that thread's transcript and consent view (topic + draft kept); foreground return re-verifies. |
| 20 | Settings-only cancellations reopen. |
| 21 | Kang start reminder expires at local midnight (D21). |
| 22 | due/dueAt fence at claim. |
| 23 | Ticket-count/status classification; no duplicate provider call. |
| 24 | Per-row error accounting; counts-only summary. |
| 25 | Serialized register/unregister with generation + owner fences; permission re-check after the token await; owner-scoped durable cleanup `{owner, token}` flushed only for that signed-in owner; denied-upgrade reconcile. |
| 26 | Account notification locale establish-only (D26); dock label/hint, record-to-coach button, `previewCoachAdjust`/`loadCoachToday` slot lines, and the card-race "workout started" error follow the user's language. |
| 27 | Official provider origin only; key in `x-api-key`; `Authorization` null; redirects refused (chat + cron probe). |
| 28 | Legacy weekly path shares the late fence (`lastLook`), inbox after push, withdraws on takeover/opt-out/token change. |

## Contracts changed (old-client-safe)

- `coach-chat.sendCoachMessage`: success adds optional `author`; replay mismatch (other thread / edited text) → `{ error }`; provider/deadline outage → `{ ok: true, blocked }`, not saved, retryable only under the same live grant + thread within 24 h.
- `coach-chat.loadCoachThread` / `loadCoachChat`: messages carry optional `author`; one internal retry, otherwise the missing/gone shape when a clear/withdrawal finished during enrichment.
- `coach-notify.replyCoachNudge({ kind, nudge?, date? })`; `setCoachNotify` may return `habit-stale` + `view`.
- `scripts/native-api-shapes.json` refreshed (`--update`): only optional fields added; `APP_API_LEVEL` unchanged.

## Commands and counts

Run from this checkout. Env for all node runs: `env -u NODE_OPTIONS -u ANTHROPIC_API_KEY -u ANTHROPIC_BASE_URL -u DATABASE_URL -u DIRECT_URL`. Server suites: `node --import ./scripts/alias-register.mjs scripts/<name>-selftest.mts`; native suites: `node --import ./scripts/native-test-register.mjs …`; real Postgres: `LC_ALL=en_US.UTF-8 zsh scripts/coach-audit-pg.sh`. Logs: `/private/tmp/claude-501/s/910835994296/scratchpad/auditfix/{final,frozen}/`.

Full regression (`final/summary.txt`, all exit 0): coach 23487 · coach-ai 216 · coach-thread-rules 32 · coach-style 311 · coach-profanity 67 · coach-guard 231 · coach-claims 46 · coach-provider 23 · coach-l10n 609 (−2: one unused server-copy key removed) · coach-first-reply 996 · coach-card-l10n 1560 · coach-proactive 172 · coach-proactive-time 36 · coach-notify-prefs 33 · coach-audit-notify-pure 61 · native-api 369 actions / 0 blocked · release-access 783 · program 244/0 · program-workout 240/0 · calendar-edit 33 · calendar-edit-db 18 · armcare-routine-db 38 · coach-threads-db 78 · coach-style-db 235 · coach-notify-db 191 · coach-audit-notify-db 95 · coach-l10n-send 655 · coach-first-reply-send 1330 · coach-audit-send 99 · coach-card-ops 331 · native-coach-chat 82 · native-coach-dock 148 · native-coach-thread-store 66 · native-coach-l10n 250 · native-push-intent 22 · coach-audit-pg (real Pg 17) 105. guard/claims/first-reply/card-l10n/l10n/coach/coach-ai/native-coach-chat were rerun after the last #1/#2/#19 change; the send suites were rerun on the frozen commit (`frozen/summary.txt`, results in the section below).

GPT fixtures rerun from this checkout: model-price 2/2 · outage-retry 5/5 · pg-budget-order 5/5 · pg-card-als-matrix 9/9 · pg-card-order 10/10 · pg-card-pool 3/3 · pg-final-response-withdrawal 11/11 · pg-other-card-order 5/5 · pg-replay-order 8/8 · pg-replay-withdrawal-expiry 7/7 · program-egress 3/3 · recheck-egress 6/6 · withdrawal-reconsent 10/10 · card-claims 15/15 · loopback-only exit 0 · native-coach-cache-discard 6/6 · pitch-guard 72/72 · provider-budget-bounds 3/3 · provider-deadline-log 3/3 · provider-grant-boundary 3/3 · provider-grant-deadline 2/2 · provider-recipient 6/6 · provider-sdk-log 2/2 · voice + independent-author 83/83 · independent-replay 10/10 · card-reply-acceptance 13/15 → 15/15 · pitch-reply-acceptance 21/24 → 24/24 · provider-hygiene-acceptance exit 0 · notify run-db 34/34 · native-intents 4/4 · native-push-events-v2 11/11 · native-push-shell 6/6 (run from a temporary copy inside `scripts/` so `~/` resolves; copy removed).

Obsolete by design: `pg-als-next-background.sh` and `pg-als-savepoints.sh` fail with `inTransactionScope is not a function` — they exercise the rejected AsyncLocalStorage Prisma scope, which is not in the candidate. With only the scoped variant removed they pass 8/8 and 1/1 (card-ops helper's copies).

Static: root `tsc --noEmit` 0 errors; root `eslint` on all changed files 0 problems; native `tsc` 0; native `expo lint` only the pre-existing `match-rail.tsx` warning.

## Frozen-candidate rerun

HEAD `260ea873`, working tree clean (`frozen/summary.txt`), all exit 0: coach-audit-send 99 (PGlite) · coach-first-reply-send 1330 · coach-l10n-send 655 · coach-card-ops 331 · GPT voice + independent-author 83/83 · coach-audit-pg (real Pg 17, same HEAD) 105.

## Follow-up after GPT's final 260ea873 results (2026-12-11)

- #14 integration gap: the four call sites (`coach-chat.tsx` 348 · 589 · 718 and `settings-content.tsx` 68 in `260ea873`) passed the live `dockShellNow().owner` after an RPC await. Now each operation captures `ownerGate(shellOwner)` before its first await, returns without writing when `still()` is false, and tags with `gate.from`. `saveStyle` got the same gate (it also wrote coach/UI after an await). `onStyle(style, from)` carries the source account; the coach-chat handler applies it only when `from` is the current account.
- #19: `loadThread`'s authoritative non-missing rejection (e.g. `activeCoach` false → `{ ok: false, missing: false }`, and the legacy shape without `missing`) now clears that thread's shown transcript/consent view like a network failure; selection, draft and the server's reason stay. Success and deleted-thread recovery unchanged.
- New regression `scripts/native-coach-wiring-selftest.mts` (native loader): extracts the real functions from the two source files with the TypeScript AST and runs them against a switchable shell owner and manually resolved RPC promises. RED on `260ea873`: 13 failures (A's locale tagged with B and B's UI written, all four sites). GREEN: 36 checks, including A→A still applying, and the `loadThread` cases success / authoritative rejection / legacy rejection / deleted thread / network failure.
- `git diff --check d596ac4c HEAD` clean (trailing blank lines removed from `lib/armcare/routine-op.ts` and the migration).
- Reruns on `3fcda6e7` (all exit 0): native-coach-wiring 36 · native-coach-chat 82 · native-coach-l10n 250 · native-coach-dock 148 · native-coach-thread-store 66 · native-push-intent 22 · coach-notify-db 191 (migration chain + rollback with the rewritten file) · armcare-routine-db 38 · coach-card-ops 331 · coach-audit-send 99 · GPT native-coach-cache-discard 6/6 · native-intents 4/4 · native-push-events-v2 11/11 · native-push-shell 6/6. Root `tsc` 0 errors; native `tsc` 0; native lint only the pre-existing `match-rail.tsx` warning. Server code other than the whitespace in `routine-op.ts` is unchanged since `260ea873`, so the server/GPT server fixtures from that run stand.
- Manual → habit fallback when no typed date clock exists is kept as disclosed.

## Follow-up: atomic migration (2026-12-11, lead reproduction)

- The lead reproduced on PostgreSQL 17 with the real `prisma migrate deploy` that when the `CoachMessage` ALTER failed (existing `locale`), `CoachLog.grantId` stayed committed (Prisma does not wrap PostgreSQL migrations in a transaction). The four nullable additions are now inside one explicit `BEGIN; … COMMIT;`. Column names, types, nullability and `schema.prisma` are unchanged; no GRANT/REVOKE/OWNER/default-privilege statements.
- `scripts/coach-audit-migration-atomic.sh` (disposable PG17 17.12, unix socket only, TCP off; refuses any other URL): base schema from `d596ac4c` via `migrate diff --from-empty`, then the real `prisma migrate deploy`.
  - Failed deploy with `CoachMessage.locale` (middle) or `CoachMessage.register` (last) already present: deploy exits non-zero; the server log shows the real cause (`column … already exists`, 42701); **no** `CoachLog.grantId` / `author` / other column remains; `_prisma_migrations` row started, not finished, 0 steps; a second deploy stops with P3009 and still nothing partial.
  - Ordinary deploy: exit 0; all four columns present as nullable `text` with no default; `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` = 0 (database equals the schema); table ACL, column ACLs and `pg_default_acl` identical before/after (with a SELECT + column-UPDATE grant and a default-privilege rule in place).
  - RED on the previous file `7ea82254`: 4 failures (grantId left behind in both failure cases). GREEN on `33abf778`: 18/18.
- Operator note: with the explicit transaction, a failed deploy's CLI message is `current transaction is aborted, commands ignored until end of transaction block` (Prisma tries to record the failure on the aborted connection), not the 42701 text; the real cause is in the PostgreSQL log, and recovery is the usual `prisma migrate resolve` after P3009.
- `scripts/coach-notify-db-selftest.mts` (applies base + nudges + later migrations in PGlite, then rollback on a separate DB): 191/191 with the new file. `git diff --check` clean.
- Not touched: the native Japanese display-name setting (left to GPT's 08/launch coordination).

## Genuinely unverified

- Real provider output quality (D8 matrix not run; `--live` is for GPT).
- Physical iOS: cold-start tap routing, push permission revoke/rotation against real APNs/Expo, Kang banner touch, offline reopen of the chat sheet, VoiceOver of the dock label; Expo returning an installation token while notifications are denied (legacy reconcile).
- Production Supabase pooler behaviour under the card transaction (only isolated Pg17 socket servers and PGlite).
- `scripts/training-selftest.mts` end to end (needs a live DB; only its 15 source-text checks repointed to `lib/training/today-plan.ts` were run).
- The #14/#19 native checks run extracted functions with stubbed React state (no rendered screen or device); they were confirmed RED before the fix.
- No simulator, Metro, or local native build was run (project rule).

## Rulings (Claude, within the order)

- #11 manual server actions now run their write in a transaction too (same cores as the card path); an error result rolls the whole write back. Manual `swapInTodayPlan` keeps its previous non-transactional two-step write. Cost if wrong: a manual flow that relied on a partial write now sees none.
- #11 a workout started between card prepare and commit returns the localized "workout started" error instead of succeeding.
- #19 the chat screen shows a loading/retry state instead of the cached transcript until the server answers; offline users lose the read-only view of earlier text. Cost if wrong: offline reading of an earlier transcript is unavailable.
- #6 a cold tap with no decided policy at tap time and no prior owner on the device is dropped (not opened for whoever signs in next).
