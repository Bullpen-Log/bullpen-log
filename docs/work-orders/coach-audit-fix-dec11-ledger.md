# COACH-AUDIT-FIX-DEC11 — implementation ledger (Claude)

- Branch: `codex/coach-audit-fix-dec11`
- Worktree: `/Users/yuno/.codex/worktrees/coach-audit-fix-dec11/bullpen-log`
- Base: fresh `origin/main` at `d596ac4c` (audited `e0747ec8` + 7 non-coach files: library-cache, glass-fill, part-rows, today-start, three library scripts).
- Work order: `/Users/yuno/.codex/worktrees/coach-first-reply-dec10/bullpen-log/docs/work-orders/coach-postrelease-audit-dec11.md`
- Plan: `…/coach-first-reply-dec10/bullpen-log/docs/work-orders/coach-postrelease-audit-dec11-claude-outbox.md`, with the decisions resolved below.
- Session guard ID: `claude-coach-audit-fix`.
- Scratch logs: `/private/tmp/claude-501/s/910835994296/scratchpad/auditfix/`

## Decisions (owner, via GPT order)

| ID | Decision |
|---|---|
| D3 | One-year maximum applies to all provider-bound 3D and program records, including explicit selections and records with unknown dates. Show a localized explanation. Do not broaden consent. |
| D5 | Hard cap at the already-configured monthly amount. Admission is serialized across accounts. Reserve conservatively, settle per attempt and per model, and charge unknown costs conservatively. Fail closed at or near the cap. No budget increase. |
| D8 | Deterministic KO/EN/JA mismatch fallback. Valid code-switching and translation are not rewritten. Provide a representative real-model matrix for GPT to run (no load). |
| D9 | Nullable author, locale and register columns for new coach replies. Historical rows keep a neutral label. The minimal additive migration uses default-deny grants and is validated only in isolation. |
| D14 | Declare Japanese if missing. Check the generated native config. Flag whether this needs a native binary or can ship as OTA. |
| D21 | Expire yesterday's start reminder at local midnight. |
| D26 | One stable account notification locale. Order: explicit preference, then the established account locale, then Korean. Incidental requests from a secondary device must not overwrite it. |
| Item 12 | The 30-day read/replay boundary applies everywhere. Keep the daily cleanup cadence. Revalidate revived topics. |

## Item status (2026-12-11, frozen candidate — see the delivery note for the exact HEAD)

RED = failing test or GPT fixture observed before the fix; GREEN = passing after. "GPT" = independent fixture under `/private/tmp/sinker-coach-*` or `/private/tmp/gpt-coach-locale-audit.*` (read-only, run from this checkout).

| # | Ph | Status | Evidence (RED → GREEN) | Implementation |
|---|---|---|---|---|
| 1 | A | done | GPT pitch-guard 66/72 → 72/72; GPT pitch-reply-acceptance 21/24 → 24/24 (negated skip, `~로 잡자`, `불펜: 75구`); coach-guard 182 → 231 | `lib/coach/ai-prompt.ts` countText/verdicts, cap-only rewrite, EN double negation (`EN_DOUBLE_NEG`), KO `KO_GO_RE` set/decide verbs, KO bare outing-colon form |
| 2 | A | done | GPT card-claims 8/15 → 15/15; GPT card-reply-acceptance 13/15 → 15/15 (card-ready claim, `now starts at`); coach-claims 46; audit-send `claims` | `cardClaimVerdict` per-topic, history allowed, card-ready claim, topic-scoped `APPLIED_EN_NOW`, fallback copy |
| 3 | A | done | GPT recheck-egress 6/6, program-egress 3/3; audit-send `lookback` 25 (strict ISO, KST floor, capture day RED 3 → GREEN) | `lib/coach/lookback.ts` dayOfIso strict · dayStartKst · captureDayOf; `loadReportSummaries.capturedOn`; records/tools/selected-record share capture day |
| 4 | A | done | GPT pg-replay-withdrawal-expiry 7/7, pg-replay-order 8/8, outage-retry 4/5 → 5/5, independent-replay 8/10 → 10/10, pg-final-response-withdrawal 8/11 → 11/11; audit-send `replay` 4a–4i | grant-bound retryable seats (`CoachLog.grantId`), replay bound to thread+text, final fence after enrichment on send/loadCoachThread/loadCoachChat |
| 5 | A | done | GPT provider-budget-bounds 2/3 → 3/3, pg-budget-order 5/5, model-price 2/2; coach-provider 23; audit-send `budget` 8 | aggregate attempt cap `RESERVE_CALLS`=10, serialized-request byte ceiling 200 KB, per-response model settlement, unknown attempts charged |
| 11 | A | done | GPT pg-card-pool 0/3 → 3/3, pg-other-card-order 5/5, pg-card-order 10/10, pg-card-als-matrix 9/9 (all on the card-ops design); coach-card-ops 325 (prepare writes nothing, write uses only tx, rolled-back write leaves nothing, after only after commit, same results as legacy order); audit-pg `cards` 13 | `lib/coach/card-ops.ts` prepare → fenced `$transaction` write(tx) → after(); tx-only cores (`lib/tx-op.ts`, `lib/training/today-plan.ts`, `lib/coach/adjust-op.ts`, `lib/report/plan-edit-ops.ts`, `lib/day-card-ops.ts`, `lib/calendar-event-op.ts`, `lib/armcare/routine-op.ts`, `lib/program/day-ops.ts`, `lib/training/settings-ops.ts`); manual server actions call the same cores via `runTxOp`. No shared-Prisma ALS (pg-als-next-background / pg-als-savepoints target the rejected `inTransactionScope` API and are obsolete) |
| 12 | A | done | audit-send `replay` 12a–12d | 30-day replay cutoff, prune under lock, revived topics revalidated |
| 13 | A | done | GPT provider-deadline-log 3/3, provider-grant-deadline 0/2 → 2/2, provider-grant-boundary 0/3 → 3/3, provider-sdk-log 2/2 | turn/send deadlines incl. consent lookup, pre-dispatch consent fence in the SDK fetch adapter, allowlisted log names, SDK logLevel off |
| 27 | A | done | GPT provider-recipient 6/6; coach-provider (x-api-key, redirect:error) | `lib/coach/provider.ts` official origin; key via `x-api-key` only; redirects refused (chat + cron probe) |
| 15 | B | done | GPT notify run-db 22 → 27/27 (rough opt-out, clock crossing, token reassignment); audit-notify-db 95 | claim-time facts; prep → final gate → single-SQL `lastLook` → transport → inbox |
| 22 | B | done | audit-notify-db §22 | due/dueAt fence at claim |
| 23 | B | done | audit-notify-db §23 | ticket-count/status classification, no duplicate call |
| 28 | B | done | GPT run-db legacy cases; audit-notify-db §28 | legacy weekly re-checks + `lastLook`, inbox after push |
| 24 | B | done | audit-notify-db §24 | per-row error accounting and counts-only summary |
| 16 | B | done | audit-notify-pure (881-case sweep) | first actually-quiet instant as expiry |
| 20 | B | done | audit-notify-db §20 | settings-only cancellations reopen |
| 21 | B | done | audit-notify-pure/db (D21) | Kang start expires at local midnight |
| 17 | B | done | audit-notify-pure/db §17 | confirmed habit separate, keyed offer, `habit-stale` |
| 18 | B | done | audit-notify-pure/db §18 | distinct workout days, week in fingerprint, compare dates in link |
| 6 | B | done | native-push-intent 22; GPT native-intents 4/4, native-push-events-v2 11/11, native-push-shell 5/6 → 6/6 (unattributed cold tap) | cold-start tap held and bound to the trusted prior owner; dropped when undecided at tap and no prior owner; live-owner check on open; `/coach-notify` + `/coach-settings` → `analysis` |
| 25 | B | done | native-push-intent (pushPlan, queue); GPT native-push-events-v2 10/11 → 11/11 (cross-account cleanup) | serialized register/unregister, stale cancel, permission re-check after token, owner-scoped durable cleanup `{owner, token}` flushed only for that signed-in owner, denied-upgrade reconcile |
| 10 | B | done | audit-notify-db §10 (server); native tsc/lint | `replyCoachNudge({kind,nudge,date})`; Kang banner only after verified open, same owner/date, cleared off-route/logout; settings reply sends date |
| 7 | C | done | coach-guard scrub RED 4 → GREEN | `scrubCodes(text, locale)` — code words ko-only, dates per locale |
| 8 | C | done | coach-guard locale/register/translation (RED → 215); audit-send `claims` §8; GPT independent-voice 69/75 → 75/75 | `lib/coach/locale-check.ts` one rewrite then fallback; turn-local translation target; ko register; real-model matrix `scripts/coach-locale-live.mts` (GPT runs) |
| 9 | C | done | audit-send `claims` §9 (persisted author/locale/register; send and same-ID replay return `author` after a coach switch); GPT independent-author 6/8 → 8/8 (voice run 83/83) | `CoachMessage.author/locale/register` (nullable); optional `author` on send/replay results and on thread messages; native append uses the returned author, neutral legacy label |
| 14 | C | done | native-coach-l10n 250 (owner-keyed locale); native-coach-wiring (real source extracted, A→B during await) RED 13 → GREEN 36 for coach-chat `openInitial`, `agree` (both awaits), settings `onStyle`, settings load effect + `saveStyle` | ja declared in `native/app.json` + `locales/ja.json` (native binary needed); `native/src/coach/owner-gate.ts` captures the account at operation start; locale/coach/UI results are written only if that account is still current, and are tagged with the start account |
| 19 | C | done | GPT native-coach-cache-discard 4/6 → 6/6; native-coach-chat 78 → 82; native-coach-wiring `loadThread` (authoritative rejection RED → GREEN; success, deleted-thread recovery, network failure unchanged) | cache epoch, consent-less responses store no text, in-flight load/send dropped after clearance; no cached transcript before server verification; network failure **and** an authoritative non-missing rejection clear that thread's transcript/consent view (selection + draft kept); foreground return re-verifies |
| 26 | C | done | native-coach-dock 148; native-coach-l10n 250 (record-to-coach en/ja); coach-card-ops `week` (en/ja preview + today line RED 4 → GREEN); card race returns localized `workoutStarted`; l10n-send D26 | dock label/hint, `RecordCoachLink` titles, `previewCoachAdjust`/`loadCoachToday` via `cardSlotLine(slot, locale)`, D26 establish-only account locale |
