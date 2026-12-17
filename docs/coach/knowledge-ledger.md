# Coach knowledge ledger

What the coach may say about where a number or a rule comes from. COACH-V2-1216, updated for COACH-V2-5000-R2 on 2026-12-16.

Three rules hold for every row:

- Numbers come from engine constants. `lib/coach/rule-origins.ts` reads them; nothing is typed here by hand into the app.
- The coach never names an organisation, paper or link. The server gives it none, and any that appear in a reply are removed (`dropUnsourced`).
- “Not rechecked” means the source text was not opened. It does not mean the rule is wrong.

## App rules the coach can explain

| Rule | Where the number lives | Origin | Original text |
|---|---|---|---|
| Daily pitch limit by age | `lib/report/plan.ts` `AGE_PITCH_LIMITS` | Public age-based guidance, used as the app’s table | Read on 2026-12-16 on two official pages. Matches except age 8 and under, see below |
| Rest days after throwing | `lib/report/plan.ts` `REST_REQUIREMENTS`, `REST_REQUIREMENTS_YOUTH` | Same guidance | Read on the same pages. Matches; stricter than the guidance at 17–18 (4 days from 76 pitches, guidance says 81) |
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

## Source audit, 2026-12-16 (COACH-V2-5000-R2)

Method. Every source id cited by a coaching note was looked up and its page or abstract opened. Numbers, ages and conclusions in the note were searched for in that text, then read in context by hand where a number did not appear. An abstract or a public summary is not the full paper, so “matches” means “matches what is publicly readable”.

- 205 cited sources. Public text or an abstract was accessible for 200 on December 16. On December 18 the following five were located as well. Access does not establish clinical validity or sign-off.

| Reference | Scope checked December 18, 2026 | Limit |
|---|---|---|
| [BJ15](https://pubmed.ncbi.nlm.nih.gov/26084524/) | IOC youth development consensus, abstract | General background only. Does not establish a supplement or dose recommendation. |
| [C_AC02](https://www.acsm.org/wp-content/uploads/2026/03/Resistance-Training-Position-Stand-infographic.pdf) | ACSM infographic on consistency and individual planning | Healthy adults, not youth pitching limits. |
| [C_AC03](https://pubmed.ncbi.nlm.nih.gov/21694556/) | ACSM exercise guidance for healthy adults, abstract | Does not validate the app's game-day restrictions. PA03 stays a draft. |
| [DL23](https://help.drivelinebaseball.com/portal/en/kb/articles/can-a-youth-athlete-benefit-from-throwing-weighted-balls-27-1-2022) | Driveline describes avoiding its leather weighted-ball program under age 14 | A provider practice, not evidence that older athletes are safe. |
| [DL48](https://help.drivelinebaseball.com/portal/en/kb/articles/what-is-the-amount-of-time-off-from-baseball-that-you-recommend-for-a-youth-athlete-27-1-2022) | Driveline recommends continuous time off overhead throwing for youth | A provider recommendation, not a universal return-to-play decision. |
- Note bodies were reviewed by a person earlier and were not rewritten. Where the text differs, `lib/coach/note-checks.ts` adds a dated correction under the note and the correction wins. All six corrections are more careful or less certain than the note.

| Note | What differed | What the coach is told now |
|---|---|---|
| P06 weighted balls | One study had no average gain; a youth study had a gain but 4 of 17 in the weighted group were hurt | Do not say it works or does not; say the injury finding first for youth |
| S03 in-season load | Text says 85–90%, not up to 100% | 85–90% |
| P10 time off for youth | Annual and continuous breaks have distinct scopes | In [ages through 14](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-13-14) the annual minimum covers throwing. At [15–18](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-15-18) it covers competitive pitching. Both require four months per year including a continuous break of at least two to three months. |
| R10 yearly volume | [Systematic review](https://pubmed.ncbi.nlm.nih.gov/29630388/) found inconclusive results on annual volume | Say that they conflict; fatigue is the consistent risk |
| R11 creatine for youth | Organisations disagree | Do not recommend; ask a parent and a doctor |
| R03 nap length | 20–30 minutes not found in the readable text | Naps may help, no length |

These six corrections were written by an AI from public text. They need a person’s review before they are treated like the reviewed notes.

### Age table compared with the official text

| Age | Guidance, per day | App | Result |
|---|---|---|---|
| 8 and under | 50 | 75 | **The app allows more.** Engine file not changed here. The coach says 50 |
| 9–10 | 75 | 75 | Match |
| 11–12 | 85 | 85 | Match |
| 13–14 | 95 | 95 | Match |
| 15–16 | 95 | 95 | Match |
| 17–18 | 105 | 105 | Match |
| 19–22 | 120 | No age cap | The app’s own decision; the coach says it is the app’s rule |

Decision needed from the engine owner: lower `AGE_PITCH_LIMITS` to 50 for age 8 and under, or state why the app differs.
