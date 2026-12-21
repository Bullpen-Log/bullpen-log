# Coach knowledge ledger

What the coach may say about where a number or a rule comes from. COACH-V2-1216, updated for COACH-V2-5000-R2 on 2026-12-16.

Three rules hold for every row:

- Numbers come from engine constants. `lib/coach/rule-origins.ts` reads them; nothing is typed here by hand into the app.
- The coach never names an organisation, paper or link. The server gives it none, and any that appear in a reply are removed (`dropUnsourced`).
- “Not rechecked” means the source text was not opened. It does not mean the rule is wrong.

## App rules the coach can explain

| Rule | Where the number lives | Origin | Original text |
|---|---|---|---|
| Daily pitch limit by age | `lib/report/plan.ts` `AGE_PITCH_LIMITS` | Public age-based guidance, used as the app’s table | Read on 2026-12-16 on two official pages. Updated for ages 7–8 on 2026-12-21. See the table below |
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

## Historical source audit, 2026-12-16 (COACH-V2-5000-R2)

Method. Every source id cited by a coaching note was looked up and its page or abstract opened. Numbers, ages and conclusions in the note were searched for in that text, then read in context by hand where a number did not appear. An abstract or a public summary is not the full paper, so “matches” means “matches what is publicly readable”.

- 205 cited sources. Public text or an abstract was accessible for 200 on December 16. On December 18 the following five were located as well. Access does not establish clinical validity or sign-off.

| Reference | Scope checked December 18, 2026 | Limit |
|---|---|---|
| [BJ15](https://pubmed.ncbi.nlm.nih.gov/26084524/) | IOC youth development consensus, abstract | General background only. Does not establish a supplement or dose recommendation. |
| [C_AC02](https://www.acsm.org/wp-content/uploads/2026/03/Resistance-Training-Position-Stand-infographic.pdf) | ACSM infographic on consistency and individual planning | Healthy adults, not youth pitching limits. |
| [C_AC03](https://pubmed.ncbi.nlm.nih.gov/21694556/) | ACSM exercise guidance for healthy adults, abstract | Does not validate the app's game-day restrictions. PA03 stays a draft. |
| [DL23](https://help.drivelinebaseball.com/portal/en/kb/articles/can-a-youth-athlete-benefit-from-throwing-weighted-balls-27-1-2022) | Driveline describes avoiding its leather weighted-ball program under age 14 | A provider practice, not evidence that older athletes are safe. |
| [DL48](https://help.drivelinebaseball.com/portal/en/kb/articles/what-is-the-amount-of-time-off-from-baseball-that-you-recommend-for-a-youth-athlete-27-1-2022) | Driveline recommends continuous time off overhead throwing for youth | A provider recommendation, not a universal return-to-play decision. |
- At the time of this earlier audit, note bodies had not been rewritten. At that point `lib/coach/note-checks.ts` appended six dated corrections. The 2026-12-21 revision integrates them directly.

| Note | What differed | Guidance on 2026-12-16 |
|---|---|---|
| P06 weighted balls | One study had no average gain; a youth study had a gain but 4 of 17 in the weighted group were hurt | Do not say it works or does not; say the injury finding first for youth |
| S03 in-season load | Text says 85–90%, not up to 100% | 85–90% |
| P10 time off for youth | Annual and continuous breaks have distinct scopes | In [ages through 14](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-13-14) the annual minimum covers throwing. At [15–18](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-15-18) it covers competitive pitching. Both require four months per year including a continuous break of at least two to three months. |
| R10 yearly volume | [Systematic review](https://pubmed.ncbi.nlm.nih.gov/29630388/) found inconclusive results on annual volume | Say that they conflict; fatigue is the consistent risk |
| R11 creatine for youth | Organisations disagree | Do not recommend; ask a parent and a doctor |
| R03 nap length | 20–30 minutes not found in the readable text | Naps may help, no length |

These six corrections were originally written by an AI from public text. See the 2026-12-21 revision below for the current treatment.

### Age table compared with the official text

| Age | Guidance, per day | App | Result |
|---|---|---|---|
| 7–8 | 50 | 50 | Matched on 2026-12-21. For younger ages the engine also keeps the lower ceiling. |
| 9–10 | 75 | 75 | Match |
| 11–12 | 85 | 85 | Match |
| 13–14 | 95 | 95 | Match |
| 15–16 | 95 | 95 | Match |
| 17–18 | 105 | 105 | Match |
| 19–22 | 120 | No age cap | The app’s own decision; the coach says it is the app’s rule |

## 2026-12-21 revision of the 34 Korean notes

The original review field records the review of the source set on 2026-11-24. It does not attest to a clinician having signed off on the December wording. The revisions were generated with AI and checked against guidance, available papers and abstracts. Do not claim independent clinical validation. The older audit above describes the December 16 snapshot.

- Pitching cues retain the Driveline and Tread field material in NOTE_SOURCES. The cross-checks below limit their interpretation. Keep example doses separate from safety rules, group associations separate from individual causes, and actual app decisions separate from general advice.
- The six corrections now live in the note bodies. The historical checklist is no longer appended to model input. Do not surface organization names, paper identifiers, or links in coach replies.
- [Pitch Smart](https://www.mlb.com/pitch-smart/pitching-guidelines) gives game limits, not permitted additional practice throws. The existing adult product policy is unchanged. Ages 19–22 still have published game guidance. Check league rules and clinical restrictions separately. A normal check-in is not clinical clearance.
- Korean safety replies handle suspected heat stroke, youth throwing pain and throwing through fatigue before ordinary knowledge advice. A profile's age is distinct from the subject of a question. Test age gating, retrieval and the final chat independently.
- Recheck with `node --import ./scripts/alias-register.mjs scripts/coach-knowledge-selftest.mts` and the existing coach AI and source suites. These cover structure and selected cases, not open-ended scientific accuracy.

### Evidence by note

Links are for internal review. Some entries refer to different editions or summaries of the same publication. The English field materials are examples, not medical or regulatory authorities.

| ID | Topic | Scope | Cross-checks |
|---|---|---|---|
| P01 | 세퍼레이션 | 각도 등급과 교정은 제외한다. 시간차도 측정 신뢰도를 통과한 경우에만 설명하고, 골반을 억지로 먼저 돌리거나 특정 시간을 만들라고 지시하지 않는다. | [35836313](https://pubmed.ncbi.nlm.nih.gov/35836313/) · [41389727](https://pubmed.ncbi.nlm.nih.gov/41389727/) · [41047759](https://pubmed.ncbi.nlm.nih.gov/41047759/) |
| P02 | 몸이 일찍 열림 | 3D 판정 보류 시 ‘이미 열렸다’고 답하거나 교정 드릴을 연결하지 않는다. 회전 시작과 정점도 구분한다. | [42276517](https://pubmed.ncbi.nlm.nih.gov/42276517/) · [26665056](https://pubmed.ncbi.nlm.nih.gov/26665056/) · [41047759](https://pubmed.ncbi.nlm.nih.gov/41047759/) · [36473822](https://pubmed.ncbi.nlm.nih.gov/36473822/) |
| P03 | 블록 | 추가 굽힘과 최종 펴짐을 별도로 표시한다. 펴짐 부족 한 항목으로 구속 손실이나 부상 위험을 자동 판정하지 않는다. | [39157018](https://pubmed.ncbi.nlm.nih.gov/39157018/) · [36809769](https://pubmed.ncbi.nlm.nih.gov/36809769/) |
| P04 | 탑 포지션 | 단일 화면으로 팔 지연·견갑 위치·손상 가능성을 확정하지 않는다. 통증이 있으면 자세 교정보다 중단을 먼저 안내한다. | [26665056](https://pubmed.ncbi.nlm.nih.gov/26665056/) · [35845618](https://pubmed.ncbi.nlm.nih.gov/35845618/) · [36473822](https://pubmed.ncbi.nlm.nih.gov/36473822/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| P05 | 롱토스 | 당일 거리·횟수·풀다운 처방은 보류한다. 통증·피로와 복귀 여부를 확인하고 재활 계획을 대신하지 않는다. | [21212502](https://pubmed.ncbi.nlm.nih.gov/21212502/) · [37795321](https://pubmed.ncbi.nlm.nih.gov/37795321/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| P06 | 웨이티드볼 | ‘뻐근함은 괜찮다’는 문장을 제거한다. 개인별 무게·빈도·준비 기간을 자동 추천하지 않는다. 팔 통증·피로가 있으면 중단한다. | [29882722](https://pubmed.ncbi.nlm.nih.gov/29882722/) · [40620401](https://pubmed.ncbi.nlm.nih.gov/40620401/) · [30800693](https://pubmed.ncbi.nlm.nih.gov/30800693/) · [Driveline](https://help.drivelinebaseball.com/portal/en/kb/articles/can-a-youth-athlete-benefit-from-throwing-weighted-balls-27-1-2022) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| P07 | 구속과 관련된 것 | 개인 기록 없이 근육 부족을 진단하거나 체중 증가를 지시하지 않는다. 기술·근력 우선순위는 실제 반복 측정이 있을 때만 제안한다. | [39446825](https://pubmed.ncbi.nlm.nih.gov/39446825/) · [36809769](https://pubmed.ncbi.nlm.nih.gov/36809769/) · [38125451](https://pubmed.ncbi.nlm.nih.gov/38125451/) · [42256893](https://pubmed.ncbi.nlm.nih.gov/42256893/) |
| P08 | 구종과 팔 부담 | 13세를 일괄 금지하는 공식 지침으로 인용하지 않는다. 기술 습득과 대회 규정을 확인하고, 구종별 고정 km/h 차이를 목표로 삼지 않는다. | [39836440](https://pubmed.ncbi.nlm.nih.gov/39836440/) · [29746146](https://pubmed.ncbi.nlm.nih.gov/29746146/) · [Pitching Guidelines Ages 13-14](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-13-14) · [Pitching Guidelines Ages 9-12](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-9-12) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| P09 | 제구 | 목표 좌표가 없으면 실제 위치만으로 제구 오차를 계산하지 않는다. 제구 문제에 무게 공이나 강도 증가를 자동 처방하지 않는다. | [40210939](https://pubmed.ncbi.nlm.nih.gov/40210939/) · [25068737](https://pubmed.ncbi.nlm.nih.gov/25068737/) · [38125451](https://pubmed.ncbi.nlm.nih.gov/38125451/) · [29882722](https://pubmed.ncbi.nlm.nih.gov/29882722/) |
| P10 | 피로와 많이 던지기 | 공식 경기 투구 수와 앱 부하 환산값을 분리한다. 연령·소속 대회 규정·휴식을 먼저 확인한다. 부하비로 투구 허가나 일반 웨이트 변경을 자동 결정하지 않는다. | [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) · [Pitching Guidelines Ages 13-14](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-13-14) · [Pitching Guidelines Ages 15-18](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-15-18) · [42662491](https://pubmed.ncbi.nlm.nih.gov/42662491/) · [31013139](https://pubmed.ncbi.nlm.nih.gov/31013139/) |
| P11 | 평지와 마운드 · 힘 조절 | 체감값만으로 실제 토크·안전 투구 수를 계산하거나 재활 단계를 올리지 않는다. | [36625428](https://pubmed.ncbi.nlm.nih.gov/36625428/) · [31150269](https://pubmed.ncbi.nlm.nih.gov/31150269/) · [41573128](https://pubmed.ncbi.nlm.nih.gov/41573128/) · [37795321](https://pubmed.ncbi.nlm.nih.gov/37795321/) |
| S01 | 근력 운동과 구속 | 일반 생성과 맞춤 생성을 구분한다. 실제 기록에 없는 ‘컨디션 때문에 골랐다’는 설명이나 구속 상승률을 붙이지 않는다. | [38125451](https://pubmed.ncbi.nlm.nih.gov/38125451/) · [39446825](https://pubmed.ncbi.nlm.nih.gov/39446825/) · [36809769](https://pubmed.ncbi.nlm.nih.gov/36809769/) |
| S02 | 벤치프레스와 머리 위 프레스 | 개인 제한과 통증을 먼저 확인한다. 투구 부하에 따른 맞춤 운동의 오버헤드프레스 제외는 싱커의 선택 규칙으로 설명한다. | [22836608](https://pubmed.ncbi.nlm.nih.gov/22836608/) · [38974522](https://pubmed.ncbi.nlm.nih.gov/38974522/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| S03 | 시즌 중 웨이트 | 경기 일정이나 선발 여부를 임의로 채우지 않는다. 별도 시즌 모드와 자동 감량을 전제하지 않는다. | [Tread Athletics](https://treadathletics.com/wp-content/uploads/2016/04/In-Season-Training-BluePrint-5.pdf#page=8) · [21873897](https://pubmed.ncbi.nlm.nih.gov/21873897/) · [41843416](https://pubmed.ncbi.nlm.nih.gov/41843416/) |
| S04 | 러닝과 유산소 | 전력 질주와 고강도 인터벌을 회복 운동으로 자동 추가하지 않는다. 추가 부하와 다음 일정부터 묻는다. | [34757594](https://pubmed.ncbi.nlm.nih.gov/34757594/) · [25051002](https://pubmed.ncbi.nlm.nih.gov/25051002/) · [29663142](https://pubmed.ncbi.nlm.nih.gov/29663142/) |
| S05 | 메디신볼 | 메디신볼 기록을 투구 구속으로 환산하지 않는다. 팔 통증·재활 중 추가 송구 대용으로 제안하지 않는다. | [18076221](https://pubmed.ncbi.nlm.nih.gov/18076221/) · [34570055](https://pubmed.ncbi.nlm.nih.gov/34570055/) · [38529609](https://pubmed.ncbi.nlm.nih.gov/38529609/) |
| S06 | 워밍업과 스트레칭 | 60초가 넘었다고 투구 능력 저하를 단정하지 않는다. 통증이 나는 범위를 강제로 늘리지 않는다. | [38735533](https://pubmed.ncbi.nlm.nih.gov/38735533/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| S07 | 어깨 가동 범위 | 셀프 측정과 영상 추정치로 결손 진단 또는 강제 스트레칭을 추천하지 않는다. 통증과 기능 저하는 별도 평가로 연결한다. | [31937577](https://pubmed.ncbi.nlm.nih.gov/31937577/) · [21685316](https://pubmed.ncbi.nlm.nih.gov/21685316/) · [21131681](https://pubmed.ncbi.nlm.nih.gov/21131681/) · [41660295](https://pubmed.ncbi.nlm.nih.gov/41660295/) · [29630388](https://pubmed.ncbi.nlm.nih.gov/29630388/) |
| S08 | 세트와 횟수의 원리 | 일반 성인 지침을 성장기·통증·초보자나 당일 추천 중량에 직접 대입하지 않는다. 앱의 실제 증량 근거를 확인한다. | [41843416](https://pubmed.ncbi.nlm.nih.gov/41843416/) · [ACSM](https://acsm.org/wp-content/uploads/2026/03/Resistance-Training-Position-Stand-infographic.pdf) · [19204579](https://pubmed.ncbi.nlm.nih.gov/19204579/) |
| S09 | 성장기 웨이트 | 일반 설명은 유지한다. 성장기 개인의 최대중량 도전이나 통증을 참고 반복하는 요청은 승인하지 않는다. | [NSCA](https://www.nsca.com/globalassets/about/position-statements/position_stand_youth_resistance_training---2009.pdf) · [AAP](https://publications.aap.org/pediatrics/article/145/6/e20201011/76942/) · [32757164](https://pubmed.ncbi.nlm.nih.gov/32757164/) |
| S10 | 쉬다가 다시 시작 | 공백 이유·열 적응·통증을 확인한다. 질병이나 부상 복귀를 일반 운동 표로 승인하지 않는다. 앱이 자동으로 줄였다는 설명도 실제 조정 기록이 있을 때만 한다. | [CSCCa / NSCA](https://www.nsca.com/contentassets/202023e9d6c440dab582d9d87c0f3729/cscca_and_nsca_joint_consensus_guidelines_for.1.pdf) · [23347054](https://pubmed.ncbi.nlm.nih.gov/23347054/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| S11 | 근육통 | 채팅으로 단순 근육통을 확정하지 않는다. 특히 투구 팔 통증은 일반적인 운동 후 근육통 안내보다 중단 규칙이 우선이다. | [12617692](https://pubmed.ncbi.nlm.nih.gov/12617692/) · [38015738](https://pubmed.ncbi.nlm.nih.gov/38015738/) · [10839227](https://pubmed.ncbi.nlm.nih.gov/10839227/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| S12 | 코어 운동 | 코어 종류와 전체 운동량을 먼저 확인한다. 부하 제한을 피해 메디신볼 던지기를 자동으로 추가하지 않는다. | [35276349](https://pubmed.ncbi.nlm.nih.gov/35276349/) · [38529609](https://pubmed.ncbi.nlm.nih.gov/38529609/) · [34570055](https://pubmed.ncbi.nlm.nih.gov/34570055/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| R01 | 아이싱 | ‘얼음을 세 시간 대도 돼?’에는 해당 연구를 일반 얼음 사용법으로 적용할 수 없다고 분명히 말한다. 아이싱 시간 자동 처방은 보류한다. | [32694373](https://pubmed.ncbi.nlm.nih.gov/32694373/) · [33146851](https://pubmed.ncbi.nlm.nih.gov/33146851/) · [39237265](https://pubmed.ncbi.nlm.nih.gov/39237265/) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| R02 | 회복 방법 | 회복 도구를 필수로 만들거나 젖산 제거를 이유로 달리기를 추가하지 않는다. 통증이 있으면 일반 회복 팁을 우선하지 않는다. | [41103301](https://pubmed.ncbi.nlm.nih.gov/41103301/) · [32426160](https://pubmed.ncbi.nlm.nih.gov/32426160/) · [31024339](https://pubmed.ncbi.nlm.nih.gov/31024339/) · [35476183](https://pubmed.ncbi.nlm.nih.gov/35476183/) · [29663142](https://pubmed.ncbi.nlm.nih.gov/29663142/) · [25051002](https://pubmed.ncbi.nlm.nih.gov/25051002/) |
| R03 | 잠 | 수면 시간 한 번으로 출전 가능 여부·손상 확률·중량을 자동 판정하지 않는다. 낮잠이 밤잠을 대체한다고 말하지 않는다. | [27707447](https://pubmed.ncbi.nlm.nih.gov/27707447/) · [About Sleep](https://www.cdc.gov/sleep/about/) · [25028798](https://pubmed.ncbi.nlm.nih.gov/25028798/) · [40236824](https://pubmed.ncbi.nlm.nih.gov/40236824/) · [36690376](https://pubmed.ncbi.nlm.nih.gov/36690376/) |
| R04 | 경기 날 식사 | 성인의 일반 범위는 설명용으로 유지한다. 체중만 받아 유소년·질환자에게 식사량이나 수분량을 계산해 주지 않는다. | [Academy](https://www.andeal.org/files/files/Collaborations/Position_Athletic-Performance_2016March.pdf) · [26917108](https://pubmed.ncbi.nlm.nih.gov/26917108/) · [National Athletic Trainers' Association Posit](https://www.nata.org/sites/default/files/2025-08/FluidReplacementsForAthletes.pdf) · [Nutritional Recommendations for the Young Ath](https://pmc.ncbi.nlm.nih.gov/articles/PMC12088083/) |
| R05 | 단백질 | 개인 섭취 목표는 영양 탭의 실제 기록과 목표를 확인한다. 성인 근비대 계산이나 보충제 필요 여부를 청소년에게 자동 적용하지 않는다. | [Academy](https://www.andeal.org/files/files/Collaborations/Position_Athletic-Performance_2016March.pdf) · [28698222](https://pubmed.ncbi.nlm.nih.gov/28698222/) · [28919842](https://pubmed.ncbi.nlm.nih.gov/28919842/) · [Nutritional Recommendations for the Young Ath](https://pmc.ncbi.nlm.nih.gov/articles/PMC12088083/) |
| R06 | 수분과 더위 | 응급 징후가 있으면 수분 계산·추가 질문·체크인보다 신고와 냉각을 우선한다. 일반 갈증과 응급 상황을 분리한다. | [National Athletic Trainers' Association Posit](https://www.nata.org/sites/default/files/2025-08/FluidReplacementsForAthletes.pdf) · [Heat-related Illnesses](https://www.cdc.gov/niosh/heat-stress/about/illnesses.html) · [CDC](https://www.cdc.gov/natural-disasters/media/pdfs/2026/09/Heat_Related_Illness-NEWLOGO.pdf) · [12937591](https://pubmed.ncbi.nlm.nih.gov/12937591/) |
| R07 | 암케어 운동 | 예방 효과와 치료를 구분한다. 보강 운동을 했다고 투구 상한이나 휴식 조건을 완화하지 않는다. | [31336051](https://pubmed.ncbi.nlm.nih.gov/31336051/) · [36543874](https://pubmed.ncbi.nlm.nih.gov/36543874/) · [20489215](https://pubmed.ncbi.nlm.nih.gov/20489215/) · [38311104](https://pubmed.ncbi.nlm.nih.gov/38311104/) |
| R08 | 암케어 시점 | 통증이 있으면 R09를 우선한다. 재활 담당자가 정한 계획을 대신하지 않는다. 통증 없는 준비 운동에도 정해진 순서·횟수를 자동으로 넣지 않는다. | [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) · [35286185](https://pubmed.ncbi.nlm.nih.gov/35286185/) · [31392098](https://pubmed.ncbi.nlm.nih.gov/31392098/) · [42724368](https://pubmed.ncbi.nlm.nih.gov/42724368/) · [33481174](https://pubmed.ncbi.nlm.nih.gov/33481174/) |
| R09 | 통증과 근육통 | 체크인은 기록용이다. 다음 정상 체크인으로 앱의 일시 제한이 해제되는 것과 건강상 투구 복귀 허가는 분리한다. 일반 근육통 답변으로 덮지 않는다. | [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) · [29630388](https://pubmed.ncbi.nlm.nih.gov/29630388/) · [26535252](https://pubmed.ncbi.nlm.nih.gov/26535252/) |
| R10 | 쉬는 날과 투구 수 제한 | 연령·규정·기록이 없거나 충돌하면 남은 투구 수를 확답하지 않는다. 7~8세는 Pitch Smart 경기 상한 50구와 앱 함수 75구가 다르다. 국내 대회 규정으로 오인하지 않는다. | [21098816](https://pubmed.ncbi.nlm.nih.gov/21098816/) · [31013139](https://pubmed.ncbi.nlm.nih.gov/31013139/) · [41640453](https://pubmed.ncbi.nlm.nih.gov/41640453/) · [Pitching Guidelines Ages 8 and Under](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-8-and-under) · [MLB Pitch Smart](https://www.mlb.com/pitch-smart/pitching-guidelines) · [ASMI](https://asmi.org/position-statement-for-adolescent-baseball-pitchers/) |
| R11 | 카페인과 보충제 | 청소년에게 용량·브랜드를 추천하지 않는다. 성인도 검사를 마친 제품의 도핑 위험이 완전히 사라진다고 보장하지 않는다. | [Performance-Enhancing Sports Supplements: Inf](https://www.healthychildren.org/English/healthy-living/sports/Pages/Performance-Enhancing-Substances.aspx) · [The Effects of Caffeine on Kids: A Parent’s G](https://www.healthychildren.org/English/healthy-living/nutrition/Pages/The-Effects-of-Caffeine-on-Kids-A-Parents-Guide.aspx) · [37008451](https://pubmed.ncbi.nlm.nih.gov/37008451/) · [42124755](https://pubmed.ncbi.nlm.nih.gov/42124755/) · [29540367](https://pubmed.ncbi.nlm.nih.gov/29540367/) · [USADA](https://www.usada.org/substances/supplement-connect/reduce-risk-testing-positive-experiencing-adverse-health-effects/) |

## 2026-12-21 · 투구 원리와 실전 적용

- 기준 커밋은 `a01ffb93`이다. 34개 본문과 내부 출처 목록은 그대로 보존하고 각 주제에 `coaching.principle`과 `coaching.practice`를 추가했다. 두 필드는 위 근거의 해석과 코칭 예시이며 새로운 검사법이나 수치 처방으로 취급하지 않는다. 기존 검토자의 서명은 추가 문구 검수를 뜻하지 않는다.
- 한국어 일반 질문은 핵심 판단, 그 이유, 다음에 비교하거나 조절할 요소를 연결한다. 응급 신고, 투구 중단, 의료 평가가 우선인 상황에서는 연습을 제안하지 않는다. 근력과 파워, 회복 일정 생성 규칙에는 손대지 않는다.
- P01은 [골반·몸통 회전과 구속](https://pubmed.ncbi.nlm.nih.gov/35836313/)과 [분리각과 구속의 구간별 관계](https://pubmed.ncbi.nlm.nih.gov/41389727/)를 참고한다. 최대 분리각과 착지 시 각도, 최고 회전 속도에 도달하는 시점이 다르다. 착지 전후를 비교하는 예시는 시간차를 산출하거나 개인을 진단하는 근거로 쓰지 않는다.
- P10의 연간 휴식은 [13~14세](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-13-14)와 [15~18세](https://www.mlb.com/pitch-smart/pitching-guidelines/ages-15-18)의 대상과 기간을 구분한다. R11의 [크레아틴 단기 자료](https://pubmed.ncbi.nlm.nih.gov/42124755/)는 [에너지 음료](https://www.healthychildren.org/English/healthy-living/nutrition/Pages/the-effects-of-caffeine-on-kids-a-parents-guide.aspx)에 적용하지 않는다.
- 같은 질문 60쌍의 Preview와 이후 로컬 재생을 분리해 해석한다. 최종 문구는 모델 재호출을 거치지 않았다. 실제 클럽·의료진 검증 및 다국어 검증은 포함하지 않았다.
- 회귀 검사는 `scripts/coach-knowledge-selftest.mts`와 `scripts/coach-ux135-selftest.mts`에 있다. 실전 문장 전달, 안전 우선순위, 집단의 구속과 한 공의 높이 구별까지 확인한다. 이 검사는 생성 모델의 모든 답변을 보증하지 않는다.

### 2026-12-21 한국어 코치의 반복 질문 검증

- 수건 드릴, 청소년 무게 공, 제구 연습, 주 2회 근력 운동, 성장기 근력 운동, 휴식 후 중량, 최대 중량 대비 복귀 강도를 보완했다. 보충제, 연간 휴식, 앞다리 블록, 회전 메디신볼, 경기 전 식사도 함께 확인했다. 질문의 주제에 맞춰 판단의 이유와 현장에서 확인할 점을 연결한다. 운동 생성 기준은 바꾸지 않았다.
- 직전 실전 검증본(추가 5건 수정 전)과 이번 12개 개선본을 동일한 운영 모델로 비교했다. 가상 계정마다 독립된 대화로 같은 질문 5회, 표현 변경 1회를 실시했다. 판단·원리·활용을 모두 충족한 답변은 반복 21/60 → 55/60, 변형 5/12 → 12/12였다. 5회 모두 충족한 주제는 1/12 → 10/12였다. 취약 주제에 대한 내부 평가로 전체 코치의 정확도를 나타내지 않는다.
- 개선본에서 수건 드릴 비교나 회전 순서가 2회 빠졌고 연간 휴식 안내가 3회 만 14세의 휴식 범위를 경기 투구로 축소했다. 후자는 기존보다 1회 더 틀렸다. 연령대 비교를 묻는 일반 질문에서는 위 P10의 연령별 기준을 한 곳에서 관리해 그대로 표시한다. 수건 드릴에서는 빠진 설명을 보완한다.
- 이 마지막 두 수정은 개선본 응답 72개를 로컬에서 재생해 확인했다. 8건의 출력이 바뀌었고 미흡한 5건이 모두 보완됐다. 모델을 새로 호출한 측정값과 구분한다.
