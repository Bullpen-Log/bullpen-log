# Coach knowledge ledger

What the coach may say about where a number or a rule comes from. COACH-V2-1216, 2026-12-16.

Three rules hold for every row:

- Numbers come from engine constants. `lib/coach/rule-origins.ts` reads them; nothing is typed here by hand into the app.
- The coach never names an organisation, paper or link. The server gives it none, and any that appear in a reply are removed (`dropUnsourced`).
- “Not rechecked” means the source text was not opened during this assignment. It does not mean the rule is wrong.

## App rules the coach can explain

| Rule | Where the number lives | Origin | Original text |
|---|---|---|---|
| Daily pitch limit by age | `lib/report/plan.ts` `AGE_PITCH_LIMITS` | Public age-based guidance, used as the app’s table | **Not verified.** The official page refused automated reading (HTTP 406) on 2026-12-16. Someone must compare the table by hand |
| Rest days after throwing | `lib/report/plan.ts` `REST_REQUIREMENTS`, `REST_REQUIREMENTS_YOUTH` | Same guidance | **Not verified**, same reason |
| Load index range | `lib/pitch-stats.ts` `ACWR_TARGET_MAX` | App rule | The source list holds a paper arguing against this ratio (RS02) and a 2026 meta-analysis (RS06). The coach says it does not predict injury |
| Hard outing | `lib/report/facts.ts` `HARD_OUTING_MIN_LOAD` | App rule | None claimed |
| Youth line | `lib/report/plan.ts` `YOUTH_AGE_THRESHOLD` | App rule | None claimed |
| Low condition | `lib/checkin.ts` `LOW_CONDITION_THRESHOLD` | App rule | None claimed |
| Next weight | `lib/workout/free-weight.ts` `RAISE_BIG_LOWER`, `RAISE_OTHER` | App rule | None claimed |
| Working sets | `lib/report/volume.ts` `VOLUME_MIN_SETS`, `VOLUME_MAX_SETS` | App rule | None claimed |
| Weight after a break | `lib/workout/free-weight.ts` `BREAK_SHORT_FROM_DAYS` | App rule | None claimed |

The age limits, the rest table and the load index change how much an athlete throws. They need a person’s review before the coach describes them as more than the app’s own table.

## Coaching cards

`lib/coach/cards.ts` `CARD_SOURCES` lists the internal sources behind the safety and coaching cards. Links were not rechecked in this assignment. Entries without a link are practitioner articles, not studies, and must stay out of any “research says” wording.

## 3D analysis

The coach reads only results judged with the current criteria. Since this assignment it also says that older criteria or unfinished analyses are not shown, instead of saying none exist. Results from different criteria are not compared. Showing the older ones side by side needs the 3D owner’s agreement on what is comparable.
