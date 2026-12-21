import { koNoteIntent } from '@/lib/coach/dialogue/ko-note-intent';
import { openingCue } from '@/lib/coach/pitch-evidence';
import { matchingMechanicsTerms, termKey } from '@/lib/coach/report-context';

/**
 * 34개 노트의 원자료 검토자와 날짜는 review에 보존한다. 2026-12-21 문구 개정은 별도 기록이며
 * 새 의학 감수를 뜻하지 않는다. 보정은 본문에 통합한다. 근거와 개정 이력은 내부 원장만 참조한다.
 * P는 두 코칭 프로그램의 현장 방식을 바탕으로 하고 안전·연구 근거로 적용 범위를 제한한다.
 * 기관명과 링크는 노출하지 않는다. 노트 속 예시는 개인의 처방이나 앱의 결정 사유가 아니다.
 */
export type NoteSourceId = keyof typeof NOTE_SOURCES;

export type KnowNote = {
  id: string;
  /** 주제 이름 — 지시문의 주제 목록 · 찾기에 쓴다 */
  topic: string;
  /** 찾는 낱말(사용자가 쓸 법한 말) */
  keys: readonly string[];
  /** 글 — 해요체, 행동은 분명하게, 원인과 효과는 근거 범위에서(출처 말 없음). 조심할 점은 단정형으로 남기고 근거보다 세게 쓰지 않는다 */
  body: string;
  /** 일반 설명과 관찰 예시. 개인의 판정과 안전 지침은 본문과 실제 기록이 우선이다. */
  coaching?: { principle: string; practice: string };
  sources: readonly NoteSourceId[];
  /** 검토자가 적혀야 AI 에 실린다 */
  /** 개정 전 원자료 승인 기록. 문구 변경은 docs/coach/knowledge-ledger.md 참조. */
  review: { by: string | null; at: string | null };
};

/** 근거 자료 — 내부 추적용(화면 · AI 에 안 보낸다). 조사 때 원문을 열어 대조한 것만 */
export const NOTE_SOURCES = {
  PM12130397:
    '유소년 구종 · 투구 수와 통증(Lyman 2002, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/12130397/',
  PM21098816:
    '유소년 투수 10년 추적(Fleisig 2011, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/21098816/',
  PM16452269:
    '청소년 투수 부상 위험 요인(Olsen 2006, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/16452269/',
  PM38125451:
    '야구 던지기 속도 훈련 체계적 문헌고찰(Zhang 2023, Heliyon) — https://pubmed.ncbi.nlm.nih.gov/38125451/',
  PM11708700:
    '던지기 속도와 훈련 리뷰(DeRenne 2001, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/11708700/',
  PM22549085:
    '고교 선수 세 가지 훈련 무작위 연구(Escamilla 2012, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/22549085/',
  PM39446825:
    '대학 투수 하체 파워와 구속(King 2025, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/39446825/',
  PM20508476:
    '근력 운동과 어깨 부상 리뷰(Kolber 2010, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/20508476/',
  PM22836608:
    '근력 운동 동작과 어깨 불안정 징후(Kolber 2013, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/22836608/',
  PM21873897:
    '시즌 중 주 1회 근력 유지(Ronnestad 2011, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/21873897/',
  PM16937969:
    '시즌 중 근력 운동 중단과 던지기 속도(Marques 2006, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/16937969/',
  PM34757594:
    '유산소 · 근력 병행 메타분석(Schumann 2022, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/34757594/',
  PM17685676:
    '고교 선수 메디신볼 회전 훈련(Szymanski 2007, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/17685676/',
  PM26102258:
    '핸드볼 메디신볼 훈련과 던지기 속도(Raeder 2015, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/26102258/',
  PM34570055:
    '회전 메디신볼 던지기와 구속(Taniyama 2021, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/34570055/',
  PM26642915:
    '운동 전 스트레칭 체계적 문헌고찰(Behm 2016, Appl Physiol Nutr Metab) — https://pubmed.ncbi.nlm.nih.gov/26642915/',
  PM21659901:
    '정적 스트레칭과 근력 · 파워(Kay 2012, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/21659901/',
  PM22316148:
    '정적 스트레칭 메타분석(Simic 2013, Scand J Med Sci Sports) — https://pubmed.ncbi.nlm.nih.gov/22316148/',
  PM21694556:
    '성인 운동 권고 입장문(Garber 2011, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/21694556/',
  PM29381423:
    '어깨 가동 범위와 부상 메타분석(Keller 2018, Sports Health) — https://pubmed.ncbi.nlm.nih.gov/29381423/',
  PM26272516:
    '프로 투수 어깨 가동 범위와 어깨 부상(Wilk 2015, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/26272516/',
  PM24944295:
    '프로 투수 어깨 가동 범위와 팔꿈치 부상(Wilk 2014, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/24944295/',
  PM21685316:
    '고교 선수 어깨 가동 범위와 팔 부상(Shanley 2011, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/21685316/',
  PM41843416:
    '성인 저항운동 입장문(Currier 2026, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/41843416/',
  PM28834797:
    '무게 범위와 근력 · 근비대 메타분석(Schoenfeld 2017, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/28834797/',
  PM33497853:
    '실패 지점까지 하기 메타분석(Grgic 2022, J Sport Health Sci) — https://pubmed.ncbi.nlm.nih.gov/33497853/',
  PM19204579:
    '저항운동 진행 입장문(2009, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/19204579/',
  PM19945973:
    '청소년 저항운동 안전 리뷰(Faigenbaum 2010, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/19945973/',
  PM17119361:
    '청소년 근력 운동과 성장 리뷰(Malina 2006, Clin J Sport Med) — https://pubmed.ncbi.nlm.nih.gov/17119361/',
  PM19620931:
    '청소년 저항운동 입장문(Faigenbaum 2009, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/19620931/',
  PM26851290:
    '청소년 선수 저항운동 메타분석(Lesinski 2016, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/26851290/',
  PM23529287:
    '훈련 중단과 근력 체계적 문헌고찰(McMaster 2013, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/23529287/',
  PM10966148:
    '짧은 훈련 중단 리뷰(Mujika 2000, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/10966148/',
  PM12617692:
    '지연성 근육통 리뷰(Cheung 2003, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/12617692/',
  PM14715039:
    '근육 손상과 기능 리뷰(Byrne 2004, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/14715039/',
  PM16503669:
    '근육통 중 다시 운동(Chen 2006, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/16503669/',
  PM27409551:
    '젖산과 지연성 근육통(Schwane 1983, Phys Sportsmed) — https://pubmed.ncbi.nlm.nih.gov/27409551/',
  PM35061213:
    '몸통 근육 훈련 메타분석(Saeterbakken 2022, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/35061213/',
  AM02: '청소년 투수 입장문(ASMI) — https://asmi.org/position-statement-for-adolescent-baseball-pitchers/',
  NS03: '쉬다가 운동 재개 합의 지침(CSCCa · NSCA 2019) — https://www.nsca.com/contentassets/202023e9d6c440dab582d9d87c0f3729/cscca_and_nsca_joint_consensus_guidelines_for.1.pdf',
  PM22336838:
    '찬물 담그기와 근육통 코크란 리뷰(Bleakley 2012, Cochrane Database Syst Rev) — https://pubmed.ncbi.nlm.nih.gov/22336838/',
  PM29755363:
    '운동 뒤 회복 방법 메타분석(Dupuy 2018, Front Physiol) — https://pubmed.ncbi.nlm.nih.gov/29755363/',
  PM26174323:
    '찬물 담그기와 근력 운동 적응(Roberts 2015, J Physiol) — https://pubmed.ncbi.nlm.nih.gov/26174323/',
  PM33146851:
    '찬물 담그기와 훈련 적응 메타분석(Malta 2021, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/33146851/',
  PM31788800:
    '찬물 담그기와 근단백질 합성(Fuchs 2020, J Physiol) — https://pubmed.ncbi.nlm.nih.gov/31788800/',
  PM12853900:
    '투구 뒤 어깨 처치 비교(Yanagisawa 2003, J Sports Med Phys Fitness) — https://pubmed.ncbi.nlm.nih.gov/12853900/',
  PM32694373:
    '대학 투수 투구 뒤 냉각 무작위 연구(Mullaney 2021, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/32694373/',
  PM32426160:
    '마사지 메타분석(Davis 2020, BMJ Open Sport Exerc Med) — https://pubmed.ncbi.nlm.nih.gov/32426160/',
  PM31024339:
    '폼롤링 메타분석(Wiewelhove 2019, Front Physiol) — https://pubmed.ncbi.nlm.nih.gov/31024339/',
  PM23757486:
    '압박 의류와 회복 메타분석(Hill 2014, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/23757486/',
  PM21735398:
    '스트레칭과 근육통 코크란 리뷰(Herbert 2011, Cochrane Database Syst Rev) — https://pubmed.ncbi.nlm.nih.gov/21735398/',
  PM34025459:
    '운동 뒤 스트레칭 메타분석(Afonso 2021, Front Physiol) — https://pubmed.ncbi.nlm.nih.gov/34025459/',
  PM29663142:
    '정리 운동 리뷰(Van Hooren 2018, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/29663142/',
  PM25051002:
    '모의 경기 투수 젖산(Warren 2015, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/25051002/',
  PMC4434546:
    '성인 수면 시간 합의 권고(Watson 2015, Sleep) — https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/',
  PM29073412:
    '나이별 수면 시간 권고(Hirshkowitz 2015, Sleep Health) — https://pubmed.ncbi.nlm.nih.gov/29073412/',
  PMC4877308:
    '소아 · 청소년 수면 시간 합의 권고(Paruthi 2016, J Clin Sleep Med) — https://pmc.ncbi.nlm.nih.gov/articles/PMC4877308/',
  PM21731144:
    '수면 늘리기와 농구 수행(Mah 2011, Sleep) — https://pubmed.ncbi.nlm.nih.gov/21731144/',
  PM26325012:
    '수면 늘리기와 테니스 서브(Schwartz 2015, Physiol Behav) — https://pubmed.ncbi.nlm.nih.gov/26325012/',
  PM25028798:
    '청소년 선수 수면과 부상(Milewski 2014, J Pediatr Orthop) — https://pubmed.ncbi.nlm.nih.gov/25028798/',
  PM30888337:
    '청소년 수면과 부상 메타분석(Gao 2019, J Pediatr Orthop) — https://pubmed.ncbi.nlm.nih.gov/30888337/',
  PM33144349:
    '선수 수면 전문가 합의문(Walsh 2021, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/33144349/',
  PM23916998:
    '수면 제한과 테니스 서브 정확도(Reyner 2013, Physiol Behav) — https://pubmed.ncbi.nlm.nih.gov/23916998/',
  PM25315456:
    '수면과 운동 수행 리뷰(Fullagar 2015, Sports Med) — https://pubmed.ncbi.nlm.nih.gov/25315456/',
  DC16: '스포츠 영양 공동 입장문(Thomas 2016, 영양 · 스포츠의학 세 단체 공동) — https://www.dietitians.ca/DietitiansOfCanada/media/Documents/Resources/noap-position-paper.pdf',
  PM28919842:
    '영양 섭취 시점 입장문(Kerksick 2017, J Int Soc Sports Nutr) — https://pubmed.ncbi.nlm.nih.gov/28919842/',
  PM17277604:
    '운동과 수분 보충 입장문(Sawka 2007, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/17277604/',
  PM28642676:
    '단백질과 운동 입장문(Jäger 2017, J Int Soc Sports Nutr) — https://pubmed.ncbi.nlm.nih.gov/28642676/',
  PM28698222:
    '단백질 보충과 근력 운동 메타분석(Morton 2018, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/28698222/',
  PM24299050:
    '단백질 섭취 시점 메타분석(Schoenfeld 2013, J Int Soc Sports Nutr) — https://pubmed.ncbi.nlm.nih.gov/24299050/',
  PM28070459:
    '운동 전후 단백질 무작위 연구(Schoenfeld 2017, PeerJ) — https://pubmed.ncbi.nlm.nih.gov/28070459/',
  BJ15: '청소년 선수 발달 국제 합의문(Bergeron 2015, Br J Sports Med) — https://bjsm.bmj.com/content/49/13/843',
  AP16: '청소년 수행 향상 물질 부모용 공식 안내(소아과 학회) — https://www.healthychildren.org/English/healthy-living/sports/Pages/Performance-Enhancing-Substances.aspx',
  PM24668620:
    '청소년 선수 영양 입장문(Desbrow 2014, Int J Sport Nutr Exerc Metab) — https://pubmed.ncbi.nlm.nih.gov/24668620/',
  PM27789774:
    '운동 뒤 글리코겐 회복 리뷰(Burke 2017, J Appl Physiol) — https://pubmed.ncbi.nlm.nih.gov/27789774/',
  PMC5634236:
    '선수 수분 보충 입장문(McDermott 2017, J Athl Train) — https://pmc.ncbi.nlm.nih.gov/articles/PMC5634236/',
  PMC4639891:
    '운동성 열 질환 입장문(Casa 2015, J Athl Train) — https://pmc.ncbi.nlm.nih.gov/articles/PMC4639891/',
  PM17473783:
    '더위 속 운동 입장문(Armstrong 2007, Med Sci Sports Exerc) — https://pubmed.ncbi.nlm.nih.gov/17473783/',
  PM37036463:
    '운동성 열 질환 전문가 합의(Roberts 2023, Curr Sports Med Rep) — https://pubmed.ncbi.nlm.nih.gov/37036463/',
  PM20489215:
    '프로 투수 시즌 전 어깨 근력과 부상(Byram 2010, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/20489215/',
  PM22293772:
    '투수용 어깨 운동 프로그램 소개(Wilk 2011, Phys Sportsmed) — https://pubmed.ncbi.nlm.nih.gov/22293772/',
  PM31336051:
    '유소년 부상 예방 프로그램 무작위 연구(Sakata 2019, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/31336051/',
  PM29095655:
    '유소년 팔꿈치 부상 예방 프로그램(Sakata 2018, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/29095655/',
  PM28345616:
    '고교 투수 어깨 스트레칭과 부상(Shitara 2017, Sci Rep) — https://pubmed.ncbi.nlm.nih.gov/28345616/',
  PM15611006:
    '투구 뒤 근력 피로(Mullaney 2005, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/15611006/',
  PM35286185:
    '투구 뒤 어깨 회복 시간(Mirabito 2022, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/35286185/',
  PM18668167:
    '회전근개 피로와 어깨 관절 움직임(Teyhen 2008, J Athl Train) — https://pubmed.ncbi.nlm.nih.gov/18668167/',
  PMC3070508:
    '소아 과사용 부상 예방 입장문(Valovich McLeod 2011, J Athl Train) — https://pmc.ncbi.nlm.nih.gov/articles/PMC3070508/',
  PM29630388:
    '청소년 야구 팔 부상 위험 요인 체계적 문헌고찰(Norton 2019, Am J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/29630388/',
  PM26535252:
    '유소년 팔꿈치 통증과 영상 이상(Matsuura 2013, Orthop J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/26535252/',
  PM20189835:
    '유소년 팔꿈치 부상 위험 요인(Harada 2010, J Shoulder Elbow Surg) — https://pubmed.ncbi.nlm.nih.gov/20189835/',
  PM22344048:
    'MLB 선발 쉬는 날과 성적(Bradbury 2012, J Strength Cond Res) — https://pubmed.ncbi.nlm.nih.gov/22344048/',
  PM28567429:
    '지침 지킨 유소년 팔꿈치 MRI(Pytiak 2017, Orthop J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/28567429/',
  PM16558126:
    '투수 회복 일수와 근육 손상 지표(Potteiger 1992, J Athl Train) — https://pubmed.ncbi.nlm.nih.gov/16558126/',
  PM21624882:
    '스포츠 음료 · 에너지 드링크 임상 보고(소아과 학회 2011, Pediatrics) — https://pubmed.ncbi.nlm.nih.gov/21624882/',
  PM15805399:
    '수행 향상 물질 정책 성명(Gomez 2005, Pediatrics) — https://pubmed.ncbi.nlm.nih.gov/15805399/',
  PMC5469049:
    '크레아틴 입장문(Kreider 2017, J Int Soc Sports Nutr) — https://pmc.ncbi.nlm.nih.gov/articles/PMC5469049/',
  PM30547033:
    '청소년 크레아틴 리뷰(Jagim 2018, Front Nutr) — https://pubmed.ncbi.nlm.nih.gov/30547033/',
  PM27354458:
    '수행 향상 물질 임상 보고(LaBotz 2016, Pediatrics) — https://pubmed.ncbi.nlm.nih.gov/27354458/',
  PM29540367:
    '보충제 국제 합의문(Maughan 2018, Br J Sports Med) — https://pubmed.ncbi.nlm.nih.gov/29540367/',
  PM33388079:
    '카페인 입장문(Guest 2021, J Int Soc Sports Nutr) — https://pubmed.ncbi.nlm.nih.gov/33388079/',
  DL01: '동작 평가와 동작 바꾸기(Driveline 2018) — https://drivelinebaseball.com/2018/10/pitching-assessments-changing-mechanics',
  DL02: '웨이트룸에서 동작 바꾸기(Driveline 2019) — https://drivelinebaseball.com/blogs/blog/making-movement-changes-weight-room',
  DL03: '동작 분석 보고서 읽는 법(Driveline 2019) — https://drivelinebaseball.com/2019/03/interpret-biomechanics-reports',
  DL04: '동작 분석으로 선수 키우기 사례 1(Driveline 2022) — https://drivelinebaseball.com/blogs/blog/dillon-tate-using-biomechanics-for-player-development',
  DL05: '동작 분석으로 선수 키우기 사례 2(Driveline 2021) — https://drivelinebaseball.com/blogs/blog/thomas-ruwe-from-not-pitching-in-high-school-to-throwing-98-mph',
  DL06: '8~14세 나이별 투구 동작(Driveline 2022) — https://drivelinebaseball.com/blogs/blog/youth-baseball-pitching-mechanics-analysis-across-age-groups',
  DL07: '동작 분석 6개월 숫자 정리(Driveline 2019) — https://drivelinebaseball.com/2019/02/biomechanics-rewind-look-numbers-last-six-months',
  DL08: '몸통 회전을 늦게 시작하기(Driveline 2013) — https://drivelinebaseball.com/blogs/blog/a-biomechanical-understanding-of-the-late-launch-wolforth-tenet',
  DL10: '앞다리 버티기와 구속의 정량 분석(Driveline 2022) — https://www.drivelinebaseball.com/2022/10/a-quantitative-analysis-of-the-lead-leg-block-and-its-contributions-to-velocity/',
  DL11: '구속을 만드는 앞다리 동작(Driveline 2015) — https://www.drivelinebaseball.com/2015/12/efficient-front-leg-mechanics-that-lead-to-high-velocity/',
  DL12: '인버티드 W 와 투구 동작(Driveline 2010, 2022 고침) — https://drivelinebaseball.com/2010/09/strasburg-the-inverted-w-and-pitching-mechanics',
  DL13: '팔꿈치 수술과 동작 탓(Driveline 2012) — https://drivelinebaseball.com/2012/02/joel-zumayas-injuries-whats-really-to-blame',
  DL14: '팔 벌림 각도 바꾸기(Driveline 2018) — https://drivelinebaseball.com/2018/12/changing-shoulder-abduction',
  DL15: '롱토스의 뜻(Driveline 2017) — https://www.drivelinebaseball.com/2017/04/defining-long-toss/',
  DL16: '롱토스와 롱토스 프로그램(Driveline 2023) — https://drivelinebaseball.com/blogs/blog/everything-long-toss-and-long-toss-programs',
  DL17: '롱토스 훈련의 사실(Driveline 2013) — https://www.drivelinebaseball.com/2013/01/the-facts-behind-long-toss/',
  DL18: '풀다운과 마운드 투구의 팔꿈치 부담 비교(Driveline 2017) — https://www.drivelinebaseball.com/2017/03/comparison-elbow-torques-pulldowns-pitching/',
  DL19: '무게 3~7온스 공 연구 다시 해 보기(Driveline 2021) — https://www.drivelinebaseball.com/2021/03/weighted-ball-training-recreating-and-validating-3-7oz-ball-research/',
  DL20: '무게 공이 동작에 주는 영향 전 구간 분석(Driveline 2021) — https://www.drivelinebaseball.com/2021/03/effects-of-weighted-balls-on-pitching-mechanics-a-full-signal-analysis/',
  DL21: '무게 공 장기 연구 살펴보기(Driveline 2018) — https://www.drivelinebaseball.com/2018/07/look-long-term-weighted-ball-research/',
  DL22: '자체 6주 연구 요약(Driveline 2018) — https://drivelinebaseball.com/blogs/blog/6-week-research-paper-recap',
  DL23: '성장기 선수의 무게 공(Driveline 도움말) — https://help.drivelinebaseball.com/portal/en/kb/articles/can-a-youth-athlete-benefit-from-throwing-weighted-balls-27-1-2022',
  DL24: '점프 · 근력 측정으로 구속 예측(Driveline 2021) — https://www.drivelinebaseball.com/2021/05/predicted-pitch-velocity/',
  DL25: '2019~2020 투구 훈련 구속 결과(Driveline 2021) — https://www.drivelinebaseball.com/2021/06/pitching-training-velocity-results-2019-2020/',
  DL26: '수직 점프 힘과 구속(Driveline 2016) — https://drivelinebaseball.com/blogs/blog/examining-the-relationship-between-vertical-jump-force-and-velocity',
  DL27: '구속과 던지려는 마음(Driveline 2013) — https://www.drivelinebaseball.com/2013/10/role-intent-pitching/',
  DL28: '부상 위험 · 성적 · 구속(Driveline 2019) — https://drivelinebaseball.com/2019/03/injury-risk-performance-velocity',
  DL29: '평지와 마운드의 팔꿈치 부담 비교(Driveline 2017) — https://www.drivelinebaseball.com/2017/08/comparing-flat-ground-mound-elbow-torques/',
  DL30: '센서로 던지기 부담 정의하기(Driveline 2020) — https://www.drivelinebaseball.com/2020/04/what-is-throwing-workload/',
  DL31: '선발 투수를 되살릴 수 있을까(Driveline 2025) — https://drivelinebaseball.com/blogs/blog/return-of-the-starting-pitcher',
  DL32: '직구와 변화구의 팔꿈치 부담(Driveline 2017) — https://www.drivelinebaseball.com/2017/02/fastballs-offspeed-pitches-comparative-relative-elbow-stress/',
  DL33: '변화구와 팔꿈치 부담 다시 보기(Driveline 2017) — https://www.drivelinebaseball.com/2017/11/reviewing-offspeed-pitches-elbow-torque/',
  DL34: '어린 투수가 커브를 던져도 되나(Driveline 2014) — https://drivelinebaseball.com/blogs/blog/youth-pitchers-throw-curveballs-probably',
  DL35: '측정 장비로 구종 만들기 기초(Driveline 2017) — https://drivelinebaseball.com/2017/04/basics-pitch-design-using-rapsodo',
  DL36: '체인지업 던지는 법(Driveline 2020) — https://www.drivelinebaseball.com/2020/06/how-to-throw-a-changeup/',
  DL37: '슬라이더 던지는 법(Driveline 2020) — https://www.drivelinebaseball.com/2020/06/how-to-throw-a-slider/',
  DL38: '커브 던지는 법(Driveline 2020) — https://drivelinebaseball.com/2020/06/how-to-throw-a-curveball',
  DL39: '구종 그립 안내(Driveline 2022) — https://www.drivelinebaseball.com/2022/01/ultimate-guide-baseball-pitch-grips/',
  DL40: '동작과 제구의 관계(Driveline 2026) — https://drivelinebaseball.com/blogs/blog/the-interaction-of-biomechanics-and-command',
  DL41: '제구가 가장 좋았던 투수의 숫자(Driveline 2025) — https://drivelinebaseball.com/blogs/blog/greg-maddux-was-a-unicorn',
  DL42: '겨눈 곳 측정으로 제구를 올린 두 사례(Driveline 2025) — https://drivelinebaseball.com/blogs/blog/how-intended-zones-helped-janson-junk-and-stefan-raeth-to-breakout-seasons',
  DL43: '제구 훈련과 속도 · 정확도 맞바꿈(Driveline 2018) — https://www.drivelinebaseball.com/2018/09/command-training-closer-look-speed-accuracy-trade-off/',
  DL44: '무게 · 크기를 바꾼 제구 공(Driveline 2018) — https://www.drivelinebaseball.com/2018/09/differential-command-balls/',
  DL45: '팀 연습에 제구 훈련 넣기(Driveline 2018) — https://www.drivelinebaseball.com/2018/09/implementing-command-training-team-practice/',
  DL46: '부담 · 가동 범위 · 시즌 초 부상(Driveline 2019) — https://drivelinebaseball.com/2019/03/workload-range-motion-early-season-injuries',
  DL47: '오프시즌 던지기 프로그램(Driveline 2020) — https://www.drivelinebaseball.com/2020/09/off-season-throwing-program/',
  DL48: '성장기 선수가 쉬어야 하는 기간(Driveline 도움말) — https://help.drivelinebaseball.com/portal/en/kb/articles/what-is-the-amount-of-time-off-from-baseball-that-you-recommend-for-a-youth-athlete-27-1-2022',
  DL49: '성장기 야구의 건강과 발달 1부(Driveline 2025) — https://drivelinebaseball.com/blogs/blog/optimizing-for-health-development-in-youth-baseball-part-1',
  TA01: '무게 공 훈련 4주 입문(Tread, 공개 PDF) — https://treadathletics.com/wp-content/uploads/2021/05/A-4-Week-Intro-to-Weighted-Ball-Training.pdf',
  TA02: '고관절 뼈 모양과 맞는 동작(Tread 2019) — https://treadathletics.com/how-does-hip-anatomy-affect-your-ideal-mechanics/',
  TA03: '힘을 주는 세 가지 방식과 구속(Tread 2019) — https://treadathletics.com/muscling-up/',
  TA04: '팔을 밀어 던지는 동작의 원인 일곱(Tread 2019) — https://treadathletics.com/7-causes-of-pushing/',
  TA05: '밴드 운동 세 가지(Tread 2019) — https://treadathletics.com/j-band-exercises/',
  TA06: '빠른 투수 동작 살펴보기 2부(Tread 2020) — https://treadathletics.com/nate-pearson-2/',
  TA07: '다리 쓰기 · 지면 반력과 에너지 흐름(Tread 2021) — https://treadathletics.com/energy-flow/',
  TA08: '팔을 어깨 회전면에 맞추기(Tread 2019) — https://treadathletics.com/plane-of-rotation/',
  TA09: '늦는 팔 고치는 드릴 순서(Tread 2020, 공개 PDF) — https://treadathletics.com/wp-content/uploads/2020/12/Late-Arm-Drill-Progression-PDF.pdf',
  TA10: '팔이 뒤로 젖혀지는 범위 늘리기(Tread 2016) — https://treadathletics.com/external-rotation-throw-harder/',
  TA11: '그날 팔 상태로 세기 정하기(Tread 2015) — https://treadathletics.com/throw-harder-and-recover-quicker-with-auto-regulation/',
  TA12: '근육량과 구속(Tread 2015) — https://treadathletics.com/mass-equals-gas-why-muscle-matters-for-pitching-velocity/',
  TA13: '메디신볼 회전 던지기와 구속(Tread 2022) — https://treadathletics.com/rmbt/',
  TA14: '구속이 오르내리는 까닭 1부(Tread 2018) — https://treadathletics.com/velocity-fluctuation-pt1/',
  TA15: '구종 설계로 경기 성적 올리기(Tread 2026) — https://treadathletics.com/using-pitch-design-to-improve-in-game-performance/',
  TA16: '입스의 이론(Tread 2019) — https://treadathletics.com/yips/',
  TA17: '회복에서 할 것과 말 것 열 가지(Tread 2019) — https://treadathletics.com/recovery-top-10/',
  DL50: '시즌 중 선발 투수 일과 만들기 1부(Driveline 2016) — https://www.drivelinebaseball.com/2016/09/building-season-training-routine-starting-pitchers-part/',
  DL51: '시즌 중 선발 투수 일과 만들기 2부(Driveline 2016) — https://drivelinebaseball.com/blogs/blog/building-season-training-routine-starting-pitchers-part-ii',
  DL52: '시즌 중 웨이트의 양 · 강도 · 피로 관리(Driveline 2017) — https://www.drivelinebaseball.com/2017/03/season-lifting-managing-volume-intensity-fatigue/',
  DL53: '시즌 중 훈련이 중요한 까닭 사례(Driveline 2021) — https://drivelinebaseball.com/blogs/blog/case-study-the-importance-of-in-season-training',
  DL54: '팀 시즌 중 훈련 계획 1부(Driveline 2017) — https://www.drivelinebaseball.com/2017/01/building-teams-season-training-plan-part/',
  DL55: '팀 시즌 중 훈련 계획 2부(Driveline 2017) — https://drivelinebaseball.com/blogs/blog/building-teams-season-training-plan-part-ii',
  DL56: '팀 시즌 중 훈련 계획 3부(Driveline 2017) — https://www.drivelinebaseball.com/2017/01/developing-season-training-routine-part-iii/',
  DL57: '코어 훈련과 올리는 법 1부(Driveline 2016) — https://drivelinebaseball.com/2016/11/core-training-progress-part',
  DL58: '코어 훈련과 올리는 법 2부(Driveline 2016) — https://drivelinebaseball.com/2016/11/core-training-progress-part-ii',
  DL59: '코어 훈련과 올리는 법 3부(Driveline 2016) — https://drivelinebaseball.com/2016/11/core-training-progress-part-iii',
  DL60: '안정성과 투구 동작(Driveline 2017) — https://www.drivelinebaseball.com/2017/05/stability-pitching-mechanics/',
  DL61: '머리 위 메디신볼 던지기(Driveline 2014) — https://www.drivelinebaseball.com/2014/12/velocity-training-perfecting-overhead-medball-throw/',
  DL63: '투수 장거리 달리기의 사실과 대안 둘(Driveline 2016) — https://www.drivelinebaseball.com/2016/09/facts-behind-long-distance-running-pitchers-two-alternatives/',
  DL64: '알맞은 에너지 시스템 훈련(Driveline 2010) — https://www.drivelinebaseball.com/2010/03/appropriate-energy-system-development/',
  DL65: '준비 운동으로 동작 · 체력 · 회복 챙기기(Driveline 2016) — https://drivelinebaseball.com/2016/10/using-warm-movement-quality-conditioning-recovery',
  DL66: '야구 선수 스피드 훈련(Driveline 2021) — https://drivelinebaseball.com/blogs/blog/speed-training-for-baseball-players',
  DL67: '운동 회복의 기초(Driveline 2021) — https://drivelinebaseball.com/blogs/blog/the-basics-of-recovery-for-athletic-performance',
  DL68: '회복 방법을 바꾸는 까닭(Driveline 2020) — https://www.drivelinebaseball.com/2020/10/why-we-are-changing-our-recovery-protocols/',
  DL69: '야구 동적 준비 운동(Driveline 2022) — https://drivelinebaseball.com/blogs/blog/baseball-dynamic-warm-up',
  DL70: '선발 투수의 경기 전 일과(Driveline 2016) — https://www.drivelinebaseball.com/2016/08/starting-pitchers-developing-pre-game-routine/',
  TA18: '시즌 중 훈련 청사진(Tread, 공개 PDF) — https://treadathletics.com/wp-content/uploads/2016/04/In-Season-Training-BluePrint-5.pdf',
} as const satisfies Record<string, string>;

// Annual rest covers different activities by age. Keep this wording in one
// place so the retrieved rule and the displayed comparison cannot diverge.
export function youthThrowingBreakKo(casual: boolean): string {
  const end = casual ? '' : '요';
  return [
    `만 14세 이하는 경기와 연습을 포함한 모든 던지기를 한 해 최소 4개월 쉬고, 그중 적어도 2~3개월은 연속으로 쉬어${end}.`,
    `만 15~18세는 경기 투구를 한 해 최소 4개월 쉬고, 그 안에 연속 2~3개월 이상은 머리 위로 던지는 모든 동작을 쉬어${end}.`,
    casual ? '쉴 기간을 정할 때 무엇을 쉬는지 구분하고, 복귀할 때는 거리와 강도를 단계적으로 올려.' :
      '쉴 기간을 정할 때 무엇을 쉬는지 구분하고, 복귀할 때는 거리와 강도를 단계적으로 올려요.',
  ].join(' ');
}

export const KNOW_NOTES: readonly (KnowNote & Required<Pick<KnowNote, 'coaching'>>)[] = [
  {
    id: 'P01',
    topic: '세퍼레이션',
    keys: ['상하체분리', '힙숄더', '골반과 어깨', '분리', '꼬임', '회전 타이밍', '골반과 몸통', '회전 순서', '골반 회전', '세퍼레이션'],
    coaching: {
      principle: '상하체 분리는 하체에서 만든 힘이 몸통과 팔로 이어지는 과정의 한 부분이에요. 최대 분리각은 얼마나 벌어졌는지 알려 주지만, 골반과 몸통이 각각 언제 가장 빠르게 도는지는 알려 주지 않아요. 같은 각도라도 회전이 이어지는 타이밍은 다를 수 있어요.',
      practice: '같은 구종을 비슷한 강도로 던진 영상을 앞발이 닿는 순간에 맞춰 보세요. 착지 전후로 골반이 돌고 몸통이 뒤따르는 흐름이 여러 공에서 비슷한지 살펴보세요. 영상 한 장으로 회전 속도의 정점이나 시간차를 정하지 마세요.',
    },
    body: '상하체 분리는 골반과 윗몸통이 서로 다른 시점에 회전하면서 생겨요. 앞발이 닿을 때의 각도와 두 부위가 가장 빠르게 도는 시점의 차이는 따로 봐요. 골반이 움직인 뒤 몸통이 자연스럽게 따라오는지 같은 조건의 여러 투구를 비교해 보세요. 허리를 더 비틀거나 골반을 억지로 먼저 열 필요는 없어요. 분리가 더 커져도 구속이 오르지 않는 선수가 있어요. 누구나 맞춰야 할 각도나 시간차는 없어요. 싱커에서는 분리각 자체를 등급이나 교정 기준으로 쓰지 않아요.',
    sources: ['DL01', 'DL02', 'DL03', 'DL04', 'DL05', 'DL06', 'TA01', 'TA02', 'TA03'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P02',
    topic: '몸이 일찍 열림',
    keys: ['일찍 열림', '일찍 열려', '몸이 열려', '조기 회전', '조기 열림', '앞어깨가 빨리 열려', '앞어깨가열', '착지전회전', '착지때상체', '앞발이닿을때상체', '착지시상체', '몸통이일찍'],
    coaching: {
      principle: '앞어깨가 일찍 도는 것처럼 보여도 수건 드릴이 원인인지는 알 수 없어요. 몸통이 도는 시점이 달라지면 착지 때 팔과 몸통이 맞물리는 순서도 달라져요.',
      practice: '옆에서 같은 위치로 찍은 드릴 전후의 실제 투구를 앞발이 닿는 순간에 맞춰 보세요. 앞어깨가 돌아가는 시점이 여러 공에서 반복해서 달라지는지 보고 드릴을 유지할지 정해요. 어깨를 억지로 잡아 두지 마세요.',
    },
    body: '앞발이 닿기 전에 윗몸통이 먼저 돌아가기 시작하면 착지 때 팔과 몸통의 타이밍을 살펴봐요. 프로 투수 중 일찍 회전한 집단에서 어깨와 팔꿈치를 당기는 힘이 더 컸지만, 한 장면만으로 개인의 부상 위험이나 구속 저하 원인을 알 수는 없어요. 같은 각도로 찍은 여러 공에서 착지 순간과 앞어깨가 도는 순서를 비교해요. 조기 열림이 반복해서 확인되면 천천히 동작을 이어 가며 골반을 몸통이 따라오는 감각부터 맞춰 봐요. 착지 때 정해진 각도로 버티거나 앞어깨를 억지로 잡아 두지 마세요. 수건 드릴도 전후 영상에서 타이밍을 보고 판단해요. 판정이 보류됐다면 교정부터 시작하지 않아요.',
    sources: ['DL07', 'DL10', 'DL04', 'DL08', 'TA04', 'TA01', 'TA05', 'TA06'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P03',
    topic: '블록',
    keys: ['브레이크', '앞다리', '앞무릎', '디딤발', '앞발 디딘 다음', '착지 다리', '무너져', '버티기', '리드 레그', '무릎을더펴', '앞무릎을잠'],
    coaching: {
      principle: '앞다리가 앞으로 가던 몸을 받아 주면 그 위에서 몸통이 회전을 이어 갈 수 있어요. 착지 때의 무릎 각도가 같아도 공을 놓기까지 더 굽혀지거나 다시 펴지는 과정은 달라요.',
      practice: '옆에서 찍은 영상으로 착지부터 공을 놓을 때까지 무릎과 골반을 함께 보세요. 무릎을 억지로 잠그지 말고 앞다리가 몸을 받아 주면서 회전이 이어지는지 살펴요.',
    },
    body: '앞다리 블록은 착지 뒤 앞으로 가던 몸을 앞다리가 받아 주고 회전으로 이어 가는 동작이에요. 착지부터 공을 놓을 때까지 앞무릎이 잠깐 굽혔다 펴지는지, 계속 더 굽는지 구분해요. 더 많이 펴는 집단에서 구속이 높았지만 팔꿈치에 걸린 회전력은 고교 투수에서 더 컸고 프로 투수에서 더 작았어요. 무릎을 세게 잠그면 구속이 오르거나 팔 부담이 줄어든다고 볼 수 없어요. 옆에서 찍은 여러 공을 보며 앞발이 닿은 뒤 균형과 몸통 회전이 이어지는지 먼저 확인해요.',
    sources: ['DL10', 'DL11', 'TA07', 'TA01'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P04',
    topic: '탑 포지션',
    keys: ['스로잉', '착지 때 던지는 손 높이', '팔이 늦게', '팔이 늦', '인버티드', '팔 스윙', '팔 타이밍', '암 액션'],
    coaching: {
      principle: '몸통이 기울면 같은 팔 벌림 각도에서도 화면에 보이는 팔꿈치 높이는 달라져요. 몸통이 돌 때 팔이 어느 위치에 있는지 함께 봐야 해요.',
      practice: '같은 위치에서 찍은 여러 공을 앞발이 닿을 때 맞춰 놓고, 그 뒤 몸통이 돌면서 팔이 올라오는 흐름을 살펴요. 팔꿈치만 위로 끌어올려 높이를 맞추지 마세요.',
    },
    body: '탑 포지션은 앞발이 닿을 때 던지는 팔이 어디까지 올라왔는지 몸통과 함께 보는 장면이에요. 팔꿈치를 어깨 높이에 억지로 맞추거나 날개뼈를 끝까지 모으지 마세요. 팔을 벌린 각도와 어깨가 뒤로 젖혀지는 각도는 달라요. 팔꿈치가 높고 팔뚝이 아래를 향하는 인버티드 W 하나로 부상을 예측하지 못해요. 팔이 늦게 올라오는지 보려면 착지 전부터 릴리스까지 여러 투구를 이어서 보세요. 팔 모양만 보고 공 무게나 긴장을 원인으로 정하지 않아요.',
    sources: ['DL12', 'DL13', 'DL14', 'DL03', 'TA04', 'TA08', 'TA09', 'TA10', 'TA01'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P05',
    topic: '롱토스',
    keys: ['롱토스', '롱 토스', '멀리 던지기', '원투', '캐치볼 거리', '풀다운'],
    coaching: {
      principle: '멀리 보내는 연습과 돌아오며 낮고 빠르게 던지는 연습은 목적이 달라요. 거리가 짧아져도 전력으로 던지면 팔 부담이 작다고 볼 수 없어요.',
      practice: '시작 전에 거리 적응과 강한 송구 중 오늘의 목적을 정해요. 편하게 던지는 날에는 돌아올 때도 속도를 올리지 말고, 끝나면 거리와 강한 송구 횟수를 나눠 적어요.',
    },
    body: '롱토스는 편한 거리에서 캐치볼을 시작해 거리와 강도를 조금씩 높이는 훈련이에요. 멀리 띄워 던지는 구간과 가까이 돌아오며 직선으로 세게 던지는 풀다운을 나눠 봐요. 매번 최대거리까지 갈 필요는 없어요. 최대거리 송구는 동작과 팔에 걸리는 힘이 달라질 수 있고 풀다운도 강한 송구에 들어가요. 가볍게 던지는 날엔 풀다운을 빼세요. 거리와 강도, 횟수는 따로 기록하고 마운드 투구와 일대일로 환산하지 않아요. 정해진 최대거리나 공 수를 일괄 권하지 않아요. 팔이 지치거나 아프면 던지기를 멈춰요.',
    sources: ['DL15', 'DL16', 'DL17', 'DL18', 'TA01', 'TA11', 'TA08'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P06',
    topic: '웨이티드볼',
    keys: ['웨이티드볼', '웨이티드 볼', '무거운 공', '가벼운 공', '플라이오볼', '무게 공', '가죽공', '가죽무게공', '무게가다른공', '가중구'],
    coaching: {
      principle: '같은 주당 횟수라도 공의 무게와 던지는 강도, 한 번에 던지는 양에 따라 팔에 걸리는 부담이 달라져요. 가벼운 공도 전력으로 던지면 부담이 작다고 할 수 없어요.',
      practice: '성장기에는 혼자 시작하지 마세요. 지도자와 공의 종류, 던지는 강도, 이미 잡힌 불펜과 경기 일정을 함께 확인해요. 피로하거나 아프면 멈추세요.',
    },
    body: '성장기 선수는 무게 공을 세게 던지는 훈련을 혼자 시작하지 마세요. 13~18세 선수들을 두 집단으로 나눠 6주 훈련과 이어진 시즌까지 살펴봤어요. 팔꿈치를 다친 선수는 무게 공 훈련군에서 17명 중 4명, 규격 야구공만 쓴 대조군에서 0명이었어요. 이때 무게 공 훈련군의 평균 구속이 올랐지만 다른 프로그램에서는 평균 변화가 없었어요. 이 숫자를 개인의 부상 확률이나 예상 구속으로 쓰지 않아요. 만 14세 미만에게 가죽 무게 공을 권하지 않는 건 보수적인 코칭 기준이에요. 그 나이가 지나도 안전이 보장되지는 않아요. 가벼운 동작 연습과 전력 송구를 구분하고 무게나 주당 횟수만으로 안전을 정하지 않아요. 팔이 아프거나 지치면 바로 멈춰요.',
    sources: ['DL19', 'DL20', 'DL21', 'DL22', 'DL23', 'DL47', 'TA01', 'TA04'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P07',
    topic: '구속과 관련된 것',
    keys: ['구속 올리', '구속을 올', '구속 향상', '구속 늘', '빠르게 던지', '볼 스피드', '점프력', '구속이얼마', '구속이늘', '구속이빨라', '구속을높', '구속올라'],
    coaching: {
      principle: '점프는 다리로 힘을 내는 능력의 일부를 보여 줘요. 투구에서는 그 힘이 앞다리와 몸통의 회전을 거쳐 공까지 이어져야 해서 점프 기록만으로 구속 변화를 환산할 수 없어요.',
      practice: '같은 기간의 점프 기록과 같은 장비로 측정한 직구 구속의 흐름을 나란히 봐요. 점프만 좋아졌다면 더 무겁게 들기 전에 착지와 회전 흐름도 비교해 보세요.',
    },
    body: '구속을 높이려면 힘을 내는 능력과 그 힘을 공에 전달하는 동작을 함께 봐요. 점프 높이, 뛰어오를 때 낸 파워, 최대 근력은 서로 다른 기록이에요. 같은 선수의 최근 근력과 점프, 같은 조건에서 측정한 구속을 나란히 비교해 보세요. 힘은 늘었는데 구속이 그대로라면 피로와 투구 타이밍도 살펴봐요. 체격이나 점프 기록만으로 근육이 부족하다고 단정하거나 몇 달 뒤 구속을 예측할 수 없어요. 전력 투구를 더 늘리기 전에 회복 상태부터 확인해요.',
    sources: ['DL24', 'DL25', 'DL07', 'DL26', 'DL27', 'DL28', 'TA12', 'TA13', 'TA01'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P08',
    topic: '구종과 팔 부담',
    keys: ['커브', '슬라이더', '체인지업', '변화구', '구종', '직구', '그립'],
    coaching: {
      principle: '같은 구종도 구속과 던지는 방식에 따라 팔에 걸리는 힘이 달라져요. 한 번 던질 때의 힘과 반복해서 던진 뒤의 부상 위험은 서로 다른 문제예요.',
      practice: '새 구종을 검토할 때는 직구와 체인지업을 목표에 반복해서 보낼 수 있는지 지도자와 먼저 확인해요. 여러 팀에서 던진 양과 휴식도 함께 살펴요.',
    },
    body: '구종별 팔 부담은 구속과 던지는 방식에 따라 달라요. 직구에서 팔꿈치에 걸리는 회전력이 가장 큰 경우도 있지만 변화구가 언제나 안전하다는 뜻은 아니에요. 커브 자체가 부상을 늘린다고 단정하기 어려워요. 성장기엔 직구와 체인지업을 안정적으로 제구하는 게 먼저예요. 만 13~14세는 이 조건이 갖춰진 뒤 지도자와 변화구를 검토할 수 있어요. 나이만으로 시작을 허락하거나 금지하지 않아요. 새 구종은 그립과 손의 느낌을 하나씩 바꿔 실제 공의 움직임과 제구를 확인해요. 직구와의 속도 차이를 일률적으로 정하지 않아요.',
    sources: ['DL32', 'DL33', 'DL34', 'DL35', 'DL36', 'DL37', 'DL38', 'DL39', 'TA15'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P09',
    topic: '제구',
    keys: ['제구', '컨트롤', '커맨드', '스트라이크', '로케이션', '볼넷'],
    coaching: {
      principle: '던지는 세기와 목표를 동시에 바꾸면 어느 조건에서 공이 빗나갔는지 구분하기 어려워요. 일정한 강도에서 같은 쪽으로 쏠리는지 여러 방향으로 흩어지는지 먼저 확인해요.',
      practice: '같은 구종으로 한 코스를 겨냥하고 편하게 반복할 수 있는 비슷한 강도에서 빗나간 방향을 표시해요. 다음에는 다른 조건을 그대로 두고 강도만 바꿨을 때도 그 경향이 남는지 비교해요. 팔이 지치면 추가로 던지지 마세요.',
    },
    body: '스트라이크를 넣는 능력과 원하는 코스에 보내는 능력을 따로 봐요. 던지기 전에 목표를 정하고 같은 구종과 비슷한 강도에서 위아래와 좌우로 얼마나 빗나갔는지 기록해 보세요. 목표가 기록되지 않았다면 공이 도착한 위치만으로 오차를 알 수 없어요. 동작을 한꺼번에 고치기보다 공이 어느 방향으로 가는지 한 가지에 집중해요. 힘을 얼마나 써야 제구가 가장 좋은지는 선수마다 달라요. 정해진 강도 이상으로 던질 필요는 없고, 제구가 안 된다고 무게 공을 쓰거나 피곤한 상태로 더 던지지 마세요.',
    sources: ['DL40', 'DL41', 'DL42', 'DL43', 'DL44', 'DL45', 'TA16', 'TA01', 'TA15'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P10',
    topic: '피로와 많이 던지기',
    keys: ['피로', '지쳐', '연투', '많이 던', '오프시즌', '쉬는 기간', '혹사', '쇼케이스', '투구부하', '부하비율', '피곤', '팔이지', '축처', '투구량', '연간휴식', 'acwr'],
    coaching: {
      principle: '투구 부하 비율은 최근 던진 양을 평소와 비교한 값이에요. 지금 팔이 얼마나 지쳤는지 직접 재는 값은 아니고, 기록에서 빠진 송구는 반영되지 않아요.',
      practice: '팔이 지쳤다면 더 던지지 마세요. 다음 계획을 잡기 전에 경기 기록 옆에 몸풀기와 불펜에서 던진 양, 팔이 무거워진 시점을 따로 적어 보세요.',
    },
    body: '경기 투구 수와 몸풀기, 캐치볼, 불펜 송구를 구분해서 기록해요. 최근 부하가 평소보다 갑자기 늘었는지 살피되 부하 비율 하나로 더 던져도 되는지 정할 수 없어요. 팔이 지치거나 축 처지면 풀다운을 포함해 던지기를 멈추세요. 여러 팀에서 던진 양과 휴식일도 합쳐 봐요. 같은 날 여러 경기에 투수로 나가거나 투수와 포수를 겸하는 건 피하세요. ' + youthThrowingBreakKo(false),
    sources: ['DL30', 'DL46', 'DL47', 'DL48', 'DL49', 'TA11', 'TA01', 'TA14', 'TA17'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'P11',
    topic: '평지와 마운드 · 힘 조절',
    keys: [
      '평지',
      '마운드',
      '플랫 그라운드',
      '살살',
      '힘 빼고',
      '강도 조절',
      '가볍게 던',
    ],
    coaching: {
      principle: '체감 강도는 선수가 느낀 노력이고 팔꿈치에 걸리는 힘은 관절의 움직임에도 영향을 받아요. 평지에서도 빠른 송구를 반복하면 가벼운 날의 목적과 달라질 수 있어요.',
      practice: '같은 거리에서 던진 날끼리 공 수와 체감 강도, 팔의 피로를 비교해요. 평지와 마운드 기록은 구분하고 체감 강도를 관절 부하의 백분율로 바꾸지 마세요.',
    },
    body: '평지에서 편하게 던져도 팔꿈치에는 힘이 걸려요. 힘을 덜 쓰면 대체로 구속과 팔 부담이 줄지만 체감한 만큼 줄어들지는 않아요. 평지와 마운드에서 던진 공 수, 거리와 체감 강도를 나눠 적어 보세요. 가벼운 날에는 공이 점점 빨라지거나 거리가 늘어나지 않는지 확인해요. 체감 강도를 실제 관절에 걸리는 힘으로 환산하거나 운동 복귀와 허용 투구 수를 결정할 수 없어요.',
    sources: ['DL29', 'DL30', 'DL31', 'TA14', 'TA11', 'TA01', 'TA17'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S01',
    topic: '근력 운동과 구속',
    keys: [
      '스쿼트',
      '데드리프트',
      '하체 운동',
      '웨이트 하면',
      '근력 운동',
      '하체 근력',
    ],
    coaching: {
      principle: '하체 근력은 지면을 밀어 힘을 만드는 데 쓰이고 투구 동작은 그 힘을 공까지 이어 줘요. 스쿼트는 무릎과 엉덩이를 함께 굽혔다 펴고, 데드리프트는 엉덩이를 접었다 펴는 동작의 비중이 커요.',
      practice: '두 동작 중 장비가 갖춰져 있고 통증 없이 자세와 범위를 반복해서 유지할 수 있는 쪽을 골라요. 같은 자세로 들 수 있는 무게와 구속 변화는 따로 확인해요.',
    },
    body: '하체에서 힘을 만들고 몸통을 거쳐 팔로 전달하려면 전신 근력이 필요해요. 저항 운동은 던지는 속도를 높이는 데 도움이 될 수 있지만 스쿼트와 데드리프트 중 언제나 구속에 더 좋은 종목은 없어요. 장비와 숙련도, 움직이기 편한 범위를 보고 안정적으로 반복할 수 있는 종목을 먼저 골라요. 점프 높이와 뛰어오를 때 낸 힘은 달라요. 체중이 무거운 선수의 구속이 빠르다는 관찰만으로 증량을 권하거나 구속 상승 폭을 정할 수 없어요.',
    sources: ['PM38125451', 'PM11708700', 'PM22549085', 'PM39446825'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S02',
    topic: '벤치프레스와 머리 위 프레스',
    keys: [
      '벤치프레스',
      '벤치 프레스',
      '오버헤드 프레스',
      '밀리터리 프레스',
      '숄더 프레스',
      '프레스',
    ],
    coaching: {
      principle: '가슴 앞에서 밀 때와 머리 위로 밀 때는 팔이 올라가는 범위와 어깨뼈가 움직이는 방식이 달라요. 한 방향이 편해도 다른 방향까지 편하다는 뜻은 아니에요.',
      practice: '통증이 없는 날에는 가벼운 준비 세트에서 어깨가 편하고 움직임을 제어할 수 있는지 살펴요. 불편한 방향은 멈추고 현재 적용 중인 운동 제한을 지켜요.',
    },
    body: '투수도 어깨가 편하고 동작을 안정적으로 제어할 수 있으면 벤치프레스나 머리 위 프레스를 활용할 수 있어요. 꼭 해야 하거나 무조건 빼야 하는 운동은 아니에요. 벤치프레스는 손 간격과 어깨뼈 위치에 따라 어깨에 걸리는 힘이 달라져요. 어깨가 불편하면 그 동작을 멈추고 통증이 이어지면 평가를 받으세요. 오늘 일정에서 특정 프레스를 뺀 이유는 그 일정의 생성 기록으로 확인해요.',
    sources: ['PM20508476', 'PM22836608'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S03',
    topic: '시즌 중 웨이트',
    keys: ['시즌 중', '시즌중', '인시즌', '경기 기간', '유지'],
    coaching: {
      principle: '같은 무게도 반복과 세트가 늘면 피로가 쌓일 수 있어요. 시즌에는 힘을 유지할 자극을 남기면서 다음 등판까지 쌓이는 피로를 관리해요.',
      practice: '다음 등판까지 남은 시간과 지난 웨이트 다음 날 몸의 무거움을 확인해요. 피로가 남았다면 익숙한 동작에서 세트 수부터 조절하고 다음 몸풀기 때 움직임을 비교해요.',
    },
    body: '시즌 중에는 다음 등판에 지장이 없게 평소 익숙한 운동으로 힘을 유지하는 게 우선이에요. 경기가 몰리면 먼저 세트와 반복 수를 줄이고 힘을 남기고 끝내요. 같은 반복 범위에서 평소 쓰던 중량의 85~90%로 시작하고 전체 운동량을 절반가량 줄이는 방식도 있어요. 이건 훈련 예시이고 한 번 들 수 있는 최대 무게의 비율이 아니에요. 등판 직후에 반드시 무겁게 들 필요는 없어요. 다음 등판까지 남은 시간과 피로, 최근 운동 반응을 보고 조절해요.',
    sources: [
      'DL50',
      'DL51',
      'DL52',
      'DL53',
      'DL54',
      'DL55',
      'DL56',
      'TA18',
      'TA14',
      'PM21873897',
      'PM16937969',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S04',
    topic: '러닝과 유산소',
    keys: [
      '러닝',
      '달리기',
      '장거리',
      '스프린트',
      '유산소',
      '폴 러닝',
      '조깅',
      '인터벌',
    ],
    coaching: {
      principle: '가볍게 움직이는 날의 목적은 피로를 더 쌓지 않고 몸을 푸는 거예요. 전력 질주는 빠르게 힘을 내는 훈련이라 회복과는 목적이 달라요.',
      practice: '등판 다음 날에는 걷거나 가볍게 자전거를 타면서 대화가 편한지 확인해요. 마친 뒤 다리가 더 무거워지면 강도나 시간을 줄여요.',
    },
    body: '유산소 운동은 기초 체력을 기르는 데 쓸 수 있어요. 등판 뒤 젖산을 빼려는 목적으로 폴 러닝을 할 필요는 없어요. 회복이 목적이라면 걷기나 가벼운 자전거처럼 다음 날 피로가 남지 않는 움직임부터 골라요. 짧고 강하게 힘을 쓰는 훈련은 충분히 쉬면서 따로 해요. 강한 유산소 훈련과 파워 훈련을 바로 이어 하면 순발력 발달에 불리할 수 있어요. 팀에서 이미 많이 뛰었다면 달리기를 더하기 전에 그 양부터 확인해요.',
    sources: [
      'DL63',
      'DL64',
      'DL65',
      'DL66',
      'DL67',
      'TA17',
      'TA18',
      'TA01',
      'PM34757594',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S05',
    topic: '메디신볼',
    keys: ['메디신볼', '메디신 볼', '메디슨볼', '회전 파워', '회전 운동'],
    coaching: {
      principle: '회전 던지기는 발에서 시작한 힘을 몸통 회전으로 빠르게 공까지 잇는 연습이에요. 무거운 공을 팔로만 밀어내면 이 목적과 달라져요. 속도 저하는 피로와 동작 변화 등 여러 이유로 생길 수 있어요.',
      practice: '팔이 편한 날 같은 공으로 발부터 공이 나갈 때까지 동작이 끊기지 않는지 보세요. 속도가 눈에 띄게 떨어지거나 팔로만 밀기 시작하면 쉬세요. 그 현상만으로 공이 너무 무겁다고 판단하지 않아요.',
    },
    body: '회전 메디신볼 던지기는 발로 바닥을 밀고 몸통을 돌려 공에 힘을 싣는 연습이에요. 회전 던지기가 빠른 야구 선수가 투구도 빠른 경향은 있지만 이 훈련만으로 구속이 얼마나 오를지 알 수 없어요. 타격이나 다른 종목의 던지기 결과를 투구에 그대로 적용하기도 어려워요. 동작이 안정적으로 이어지는지 보고 구속 변화는 실제 투구 기록으로 확인해요. 팔이 지치거나 아파서 송구를 쉬는 날에는 대신 던지지 마세요.',
    sources: ['PM17685676', 'PM26102258', 'PM34570055'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S06',
    topic: '워밍업과 스트레칭',
    keys: ['워밍업', '스트레칭', '몸풀기', '가동성', '유연성', '준비 운동'],
    coaching: {
      principle: '정적으로 늘리는 동작은 필요한 범위를 확보하는 데 쓰고, 동적인 준비는 그 범위에서 속도와 움직임을 맞추는 데 써요. 늘린 시간만으로는 이후 준비 과정을 알 수 없어요.',
      practice: '뻣뻣한 곳만 편하게 늘린 뒤 작은 동작부터 움직여요. 던지기 전에 팔과 몸통이 편하게 이어지는지 확인하고 통증이 생기면 멈춰요.',
    },
    body: '던지기 전에는 가볍게 움직이면서 몸을 풀고 그날 쓸 동작을 작은 범위부터 연습해요. 필요한 부위는 편하게 늘린 뒤 동적인 준비 운동을 이어 가세요. 한 근육을 오래 늘린 직후엔 단독 근력 검사에서 힘이 덜 나오는 경우가 있지만 60초를 넘겼다고 투구 능력이 갑자기 떨어지지는 않아요. 늘린 시간과 이후 준비 운동에 따라 달라요. 통증이 나는 범위는 억지로 늘리지 마세요. 스트레칭 하나로 부상을 막을 수는 없어요.',
    sources: ['PM26642915', 'PM21659901', 'PM22316148', 'PM21694556'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S07',
    topic: '어깨 가동 범위',
    keys: ['어깨 가동', '내회전', '외회전', '가동 범위', '어깨 유연', '거드', 'gird'],
    coaching: {
      principle: '던지는 쪽은 안으로 도는 범위가 줄고 밖으로 도는 범위가 늘기도 해요. 한 방향의 차이만 보면 전체 움직임이 줄었는지 알 수 없어요.',
      practice: '양쪽 차이를 억지로 없애기 전에 같은 자세에서 잰 안팎 회전 범위를 전문가와 함께 봐요. 예전과 달라진 움직임이나 통증이 있는지도 알려 주세요.',
    },
    body: '던지는 쪽 어깨는 안쪽으로 덜 돌아가고 바깥쪽으로 더 돌아가는 적응이 흔해요. 안쪽 돌림, 바깥 돌림, 두 방향을 합친 전체 범위는 따로 비교해야 해요. 한 방향의 좌우 차이만으로 위험하다고 볼 수 없어요. 전문가가 양쪽을 같은 자세에서 재고 평소와 달라진 점, 힘과 통증을 함께 봐야 해요. 영상이나 혼자 잰 각도를 근거로 던지는 어깨를 반대쪽만큼 억지로 늘리지 마세요. 걸리거나 아프면 동작을 멈추고 평가를 받아요.',
    sources: ['PM29381423', 'PM26272516', 'PM24944295', 'PM21685316'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S08',
    topic: '세트와 횟수의 원리',
    keys: ['세트', '횟수', '몇 세트', '몇 회', '반복', '실패 지점', '근비대', '점진적 과부하', '근력늘', '근력이늘', '주몇회', '최대근력', '근력을키', '근력키', '세트수'],
    coaching: {
      principle: '주당 횟수는 운동을 며칠에 나눠 하는지 알려 줘요. 같은 횟수로 운동해도 중량과 세트 수, 반복 수에 따라 한 주 동안의 자극과 피로가 달라져요.',
      practice: '먼저 같은 종목을 했던 날의 세트와 반복 수를 한 주 단위로 함께 보세요. 마지막 세트에서도 자세가 유지되고 다음 훈련까지 피로가 남지 않는지 확인한 뒤 한 번에 한 가지만 조절해요.',
    },
    body: '건강한 성인의 일반 기준이에요. 주 2회 운동으로도 근력을 기를 수 있어요. 최대 근력에는 한 번 들 수 있는 최대 중량의 80% 이상으로 편하게 제어되는 전체 범위를 쓰면서 종목당 2~3세트, 주 2회 이상 훈련하는 방식이 효과적이에요. 근육 크기를 키울 때는 근육별 주간 운동량이 중요하고 주 10세트 이상에서 더 잘 늘기도 해요. 파워는 최대 중량의 30~70% 정도로 들어 올리는 동작을 빠르게 하는 방식이 있어요. 이 숫자들은 최소 합격선이 아니에요. 매번 실패할 필요는 없어요. 목표 횟수를 여유 있게 반복하고 자세가 유지될 때 조금씩 올려요. 오늘 무게는 실제 수행 기록과 앱의 추천 근거를 확인해요.',
    sources: ['PM41843416', 'PM28834797', 'PM33497853', 'PM19204579'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S09',
    topic: '성장기 웨이트',
    keys: ['성장기', '성장판', '키 안 커', '어린 선수 웨이트', '중학생 웨이트', '중학생', '초등학생', '키 커', '키 안 크', '청소년 웨이트', '어린이', '어린이가웨이트', '키성장', '청소년근력'],
    coaching: {
      principle: '성장기에는 힘을 내는 것과 함께 균형을 잡고 움직임을 제어하는 법을 배워요. 피로해서 자세가 흔들리면 무게를 안정적으로 멈추기 어려워서 중량을 늘리기 전에 동작부터 봐요.',
      practice: '자격을 갖춘 지도자와 가볍게 시작해 처음부터 끝까지 균형을 잃지 않고 원하는 위치에서 멈추는지 확인해요. 혼자 최대 무게에 도전하지 마세요.',
    },
    body: '제대로 지도받는 성장기 근력 운동이 키 성장을 방해한다는 근거는 없어요. 근력과 점프 능력을 기르는 데도 도움이 돼요. 부상 위험이 전혀 없다는 뜻은 아니에요. 운동 경험과 동작을 조절하는 능력부터 보고 자격을 갖춘 지도자와 가볍게 시작해요. 자세가 끝까지 유지될 때만 조금씩 무게를 늘리세요. 혼자 최대 무게를 시험하거나 통증을 참고 반복하지 마세요.',
    sources: ['PM19945973', 'PM17119361', 'PM19620931', 'PM26851290'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S10',
    topic: '쉬다가 다시 시작',
    keys: ['쉬다가', '오래 쉬', '다시 시작', '복귀', '휴식기', '디트레이닝', '공백', '쉬었', '쉬고다시', '운동재개', '웨이트재개', '다시운동'],
    coaching: {
      principle: '중량은 한 번에 드는 무게고, 전체 운동량은 세트와 반복을 얼마나 쌓는지에도 달려 있어요. 가볍게 한 번 들 수 있어도 여러 세트에서 쌓이는 피로까지 감당할 수 있다는 뜻은 아니에요. 최대 중량의 절반과 예전 훈련량의 절반은 달라요.',
      practice: '먼저 쉰 이유를 확인해요. 단순 휴식 뒤에는 익숙한 종목의 중량과 세트 수를 낮춰 시작해요. 다음 날 평소처럼 움직이는지 보고 한 가지씩 늘려요. 부상이나 질병 뒤에는 의료진의 복귀 기준을 먼저 따라요.',
    },
    body: '쉬었다가 돌아올 때는 얼마나 쉬었고 왜 쉬었는지 먼저 확인해요. 단순 휴식이었다면 익숙한 운동부터 시작하고 세트 수와 강도를 낮춰 쉬는 시간을 충분히 둬요. 다음 날 움직임과 피로를 확인하면서 한 번에 한 가지씩 늘려요. 첫 주에 운동량을 절반으로 줄이는 예시는 특정 체력 훈련의 양을 기준으로 해요. 웨이트 중량이나 투구 수를 무조건 절반으로 정하는 규칙은 아니에요. 부상이나 질병으로 쉬었다면 담당 의료진과 정한 복귀 기준을 먼저 따라요. 투구 복귀는 따로 확인해야 해요.',
    sources: ['PM23529287', 'PM10966148', 'NS03', 'PM12617692'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S11',
    topic: '근육통',
    keys: ['근육통', '알이 배', '알 배', '뻐근', '도ms', 'doms', '젖산'],
    coaching: {
      principle: '근육통이 심하면 평소와 같은 무게도 자세나 움직임 범위가 달라질 수 있어요. 많이 아픈 정도가 운동 효과의 크기를 알려 주지는 않아요.',
      practice: '심하게 아픈 동작은 쉬고 평소처럼 움직일 수 있는지 먼저 확인해요. 관절이 아프거나 날카로운 통증이 있으면 동작을 시험하지 말고 진료를 받아요.',
    },
    body: '익숙하지 않은 운동 뒤 하루 이틀 지나 오는 근육통은 힘과 움직임을 일시적으로 떨어뜨릴 수 있어요. 같은 운동에 적응하면 덜 아플 수 있지만 아픈 채로 같은 강도를 반복해도 괜찮다는 뜻은 아니에요. 언제부터 어디가 아픈지, 평소처럼 움직일 수 있는지 확인해요. 통증이 심하거나 자세가 달라지면 그 운동을 쉬세요. 관절 통증이나 날카로운 통증은 운동을 멈추고 평가를 받아요. 던질 때 팔이 아픈 상황을 단순 근육통으로 넘기지 마세요.',
    sources: ['PM12617692', 'PM14715039', 'PM16503669', 'PM27409551'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'S12',
    topic: '코어 운동',
    keys: ['코어', '복근', '몸통 근력', '플랭크', '허리 힘'],
    coaching: {
      principle: '코어는 회전을 만들기도 하고 원치 않는 움직임을 버티기도 해요. 던질 때는 몸통을 통해 힘을 연결하고 균형을 유지하는 역할이 함께 필요해요.',
      practice: '이미 회전 던지기를 했다면 다음에는 몸통을 안정시키는 동작이 있는지 살펴요. 팔이 지치면 던지기를 쉬고, 아프면 대체 동작으로 시험하지 마세요.',
    },
    body: '코어 운동은 몸통이 흔들리지 않게 버티는 힘과 회전하면서 힘을 전달하는 능력을 나눠서 길러요. 데드버그로 허리가 과하게 젖혀지지 않게 버티고 팔로프 프레스로 몸이 돌아가는 걸 막고 사이드 플랭크로 옆으로 기울지 않게 버텨요. 회전 파워는 팔 상태가 좋을 때 메디신볼 던지기로 연습할 수 있어요. 이미 한 훈련과 겹치지 않는 동작을 골라요. 팔이 지치거나 아파서 투구를 쉬는 날엔 공을 더 던지지 마세요. 몸통 기울기는 방향과 시점에 따라 의미가 달라요. 허리를 고정하고 등만 돌리거나 특정 기울기를 만들 필요는 없어요. 코어 훈련만으로 구속 상승을 보장할 수 없어요.',
    sources: [
      'DL57',
      'DL58',
      'DL59',
      'DL60',
      'DL07',
      'DL01',
      'DL61',
      'TA01',
      'TA03',
      'TA13',
      'TA18',
      'PM35061213',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R01',
    topic: '아이싱',
    keys: ['아이싱', '얼음', '냉찜질', '아이스', '찬물', '냉탕', '냉수욕'],
    coaching: {
      principle: '차갑게 했을 때 뻐근함이 덜해지는 느낌과 다음 투구를 감당할 만큼 힘이 회복되는 건 달라요. 냉각재의 온도가 다르면 같은 시간이라도 피부에 닿는 자극이 달라요.',
      practice: '일반 얼음팩을 붙인 채 잠들지 마세요. 잠깐 편해진 느낌으로 등판을 결정하지 말고 팔의 통증과 움직임, 피로를 따로 확인해요.',
    },
    body: '일반 얼음팩을 팔에 세 시간 대거나 붙인 채 잠들지 마세요. 세 시간 동안 사용한 건 15도에 맞춘 특수 냉각재였어요. 대학 투수 일부에서 다음 날 어깨 힘이 덜 떨어졌지만 일반 얼음팩의 사용 시간이나 등판 가능 여부를 정하는 근거가 되지 않아요. 투구 후 아이싱을 꼭 해야 하는 건 아니고 부상을 예방하는 효과도 확실하지 않아요. 전신 냉수욕은 국소 냉각과 달라요. 근력 운동 직후마다 냉수욕을 반복하면 근력 발달에 불리할 수 있어요. 아픈 팔을 얼음으로 버티며 계속 던지지 마세요.',
    sources: [
      'PM12853900',
      'PM32694373',
      'PM16452269',
      'PM22336838',
      'PM26174323',
      'PM33146851',
      'PM31788800',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R02',
    topic: '회복 방법',
    keys: [
      '회복 방법',
      '회복',
      '마사지',
      '폼롤러',
      '폼롤링',
      '압박',
      '쿨다운',
      '정리 운동',
      '정리운동',
      '운동 후 스트레칭',
      '러닝으로 풀',
    ],
    coaching: {
      principle: '마사지를 받고 덜 뻐근해져도 힘과 움직임이 같은 속도로 돌아왔다고 볼 수 없어요. 편안함과 운동을 다시 할 준비는 따로 확인해요.',
      practice: '다음 날 평소 움직임이 편한지 먼저 살펴보고, 폼롤러를 쓰면 전후 느끼는 뻐근함만 비교해요. 날카롭게 아픈 부위나 아픈 투구 팔을 세게 누르지 마세요.',
    },
    body: '운동 뒤 가볍게 움직이거나 마사지를 받으면 덜 뻐근하게 느낄 수 있어요. 마사지나 폼롤러의 효과는 대체로 작고 운동 뒤 스트레칭이 근육통을 크게 줄여 주지는 않아요. 압박 의류가 근력 회복을 앞당기는지도 확실하지 않아요. 다리에서 확인한 효과를 투구 팔에 그대로 적용하기는 어려워요. 젖산을 빼려고 따로 달릴 필요는 없어요. 다음 날 던질 준비가 됐는지는 통증과 피로, 움직임을 따로 확인해요.',
    sources: [
      'PM21735398',
      'PM34025459',
      'PM32426160',
      'PM29755363',
      'PM31024339',
      'PM23757486',
      'PM29663142',
      'PM25051002',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R03',
    topic: '잠',
    keys: ['잠', '수면', '몇 시간 자', '낮잠', '밤샘', '늦게 자', '못 잤', '잤어', '잤는데'],
    coaching: {
      principle: '수면이 부족하면 집중이 흐려지고 같은 운동도 더 힘들 수 있어요. 낮잠으로 졸림을 덜어도 깬 직후에는 한동안 멍할 수 있어요.',
      practice: '훈련 시간을 기준으로 깬 뒤 몸을 풀 여유를 남겨요. 최근 며칠의 수면과 오늘 준비 운동에서 느끼는 피로를 함께 살펴요.',
    },
    body: '수면 건강을 위해 만 13~18세는 하루 8~10시간, 일반 성인은 적어도 7시간의 잠을 권해요. 잠이 부족하면 집중력과 기술 수행이 떨어지고 같은 운동도 더 힘들게 느껴질 수 있어요. 하루 잠을 설쳤다고 부상 확률이나 오늘의 중량이 정해지지는 않아요. 최근 며칠의 수면과 오늘 졸림을 함께 봐요. 필요하면 낮잠으로 보충하되 몇 분을 꼭 채울 필요는 없어요. 밤잠을 방해하지 않고 깬 뒤 정신이 들 여유를 두세요.',
    sources: [
      'PMC4434546',
      'PMC4877308',
      'PM29073412',
      'PM21731144',
      'PM26325012',
      'PM25028798',
      'PM30888337',
      'PM33144349',
      'PM23916998',
      'PM25315456',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R04',
    topic: '경기 날 식사',
    keys: [
      '경기 전',
      '등판 전',
      '시합 전',
      '경기 날',
      '뭐 먹',
      '언제 먹',
      '식사',
      '탄수화물',
    ],
    coaching: {
      principle: '탄수화물은 운동에 쓸 에너지를 채워 줘요. 경기 직전에 많이 먹으면 소화가 덜 된 채로 몸을 풀 수 있어서 양과 먹는 시간을 같이 맞춰요.',
      practice: '비슷한 시간대의 연습 날에 익숙한 음식으로 시험해요. 몸을 풀 때 허기와 더부룩함을 확인하고 다음번에 먹는 시간이나 양 중 한 가지만 바꿔 비교해요. 앞서 먹은 음식이나 바꿔 본 방법은 본인이 알려 준 경우에만 알 수 있어요.',
    },
    body: '경기까지 남은 시간과 평소 속이 편했던 음식을 먼저 확인해요. 경기 전에는 익숙한 탄수화물 위주로 먹고 지방과 식이섬유가 많은 음식은 소화 상태에 맞춰 줄여요. 건강한 성인이 한 시간 넘게 운동할 때는 시작 1~4시간 전 탄수화물 1~4g/kg, 2~4시간 전 수분 5~10mL/kg을 참고할 수 있어요. 대기 시간을 포함한 경기 길이만 보고 상한까지 먹을 필요는 없어요. 다음 힘든 운동까지 8시간이 채 안 되고 에너지를 급히 채워야 할 때만 처음 4시간 동안 시간당 탄수화물 1~1.2g/kg을 고려해요. 여유가 있다면 평소 식사로 하루 필요량을 채워요. 청소년에게 성인 범위를 그대로 적용하지 않아요.',
    sources: ['DC16', 'PM28919842', 'PM17277604', 'PM27789774'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R05',
    topic: '단백질',
    keys: ['단백질', '프로틴', '쉐이크', '닭가슴살', '몇 그램'],
    coaching: {
      principle: '단백질은 운동 뒤 근육을 만들고 회복하는 데 필요한 재료예요. 근육량 증가가 평균적으로 둔화되는 지점과 소화해서 흡수할 수 있는 양은 다른 개념이에요.',
      practice: '하루 식사와 간식을 떠올려 단백질이 한 끼에 몰리는지 확인해요. 부족한 끼니가 있다면 평소 먹던 달걀이나 두부 같은 음식으로 나눠 채워요.',
    },
    body: '건강한 성인 운동자는 하루 단백질 1.2~2.0g/kg을 일반 범위로 참고해요. 하루 1.6g/kg 부근에서 평균적인 근육량 증가 효과가 둔화됐다는 결과가 있지만 흡수 한계나 개인의 상한은 아니에요. 운동 직후에 몰아먹기보다 하루 식사와 간식에 나눠 먹어요. 한 번에 체중당 계산한 양과 고정된 그램 수가 모든 사람에게 같지는 않아요. 성장기에는 충분한 식사로 에너지와 단백질을 함께 채우는 게 먼저예요. 성인 근육 증가 기준을 그대로 쓰거나 보충제가 꼭 필요하다고 보지 않아요.',
    sources: [
      'DC16',
      'PM28642676',
      'PM28698222',
      'PM24299050',
      'PM28070459',
      'BJ15',
      'AP16',
      'PM24668620',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R06',
    topic: '수분과 더위',
    keys: ['수분', '물 얼마나', '탈수', '더위', '더운 날', '여름', '땀', '열사병', '이온음료', '쥐가', '열탈진', '열질환', '폭염'],
    coaching: {
      principle: '같은 훈련을 해도 기온과 땀을 흘리는 양이 다르면 필요한 수분도 달라요. 운동 중 마신 양을 고려하지 않고 체중 변화만 보면 땀으로 잃은 양을 놓칠 수 있어요.',
      practice: '평소에는 비슷한 날씨와 훈련 시간에서 운동 전후 체중과 마신 양을 함께 적어요. 더위에 의식이나 말이 이상하면 기록이나 물보다 즉시 응급 신고와 빠른 냉각이 먼저예요.',
    },
    body: '더운 날 쓰러지거나 의식이 흐려지고 말이나 행동이 이상하면 열사병일 수 있어요. 즉시 운동을 멈추고 주변에 현지 응급 신고를 요청하세요. 구급대가 올 때까지 기다리지 말고 시원한 장소에서 옷과 장비를 느슨하게 풀고 찬물로 빠르게 몸을 식히세요. 열사병이 의심되면 마실 것을 주지 말고 곁에 있어요. 평소 수분 보충은 땀과 갈증, 마신 양과 운동 전후 체중 변화를 함께 봐요. 체중 감소 2%는 참고값이고 안전을 보장하는 경계가 아니에요. 운동 중 체중이 늘 정도로 억지로 마시지 마세요. 회복 시간이 짧으면 음식과 전해질, 실제 손실량을 함께 고려해요.',
    sources: [
      'PM17277604',
      'PMC5634236',
      'DC16',
      'PMC4639891',
      'PM17473783',
      'PM37036463',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R07',
    topic: '암케어 운동',
    keys: [
      '암케어',
      '튜빙',
      '밴드 운동',
      '회전근개',
      '어깨 보강',
      '어깨 운동',
      '쓰로워스',
      '부상 예방',
    ],
    coaching: {
      principle: '회전근개와 어깨뼈 주변 근육은 팔을 움직이는 동안 어깨를 안정시키는 데 관여해요. 이 능력을 기르는 것과 반복 송구로 쌓이는 부담을 관리하는 일은 따로 필요해요.',
      practice: '팔이 편한 날에는 암케어에서 목표한 동작이 편안한 범위에서 일정하게 이어지는지 살펴요. 암케어를 했다고 투구 수를 늘리거나 휴식을 줄이지 않아요.',
    },
    body: '준비 운동에 스트레칭과 가동성, 균형 훈련을 함께 넣으면 도움이 될 수 있어요. 만 9~11세 야구 선수의 복합 프로그램에서는 어깨와 팔꿈치 부상 발생률이 낮았지만 밴드 한 동작으로 누구나 부상을 절반으로 줄인다는 뜻은 아니에요. 고교 투수에서는 어깨 바깥 돌림 근력 운동을 스트레칭과 비교한 결과도 있어요. 아무 운동도 하지 않은 경우와의 차이까지 보여 주지는 않아요. 암케어를 했어도 피로와 투구 수, 쉬는 날은 따로 관리해요. 팔이 아프면 보강 운동을 더하지 마세요.',
    sources: ['PM20489215', 'PM22293772', 'PM31336051', 'PM29095655', 'PM28345616'],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R08',
    topic: '암케어 시점',
    keys: ['암케어 언제', '던지기 전에', '던진 뒤에', '던지고 나서', '전에 해', '후에 해', '어깨 피로', '던지기전암케어', '투구전암케어', '투구후암케어', '암케어시점', '밴드몇세트', '암케어만', '던진뒤암케어'],
    coaching: {
      principle: '던지기 전에는 곧 쓸 움직임을 편하게 준비하고 보강할 때는 반복을 견딜 힘을 길러요. 같은 밴드 운동도 팔이 지칠 때까지 하면 던지기 전에 피로가 남을 수 있어요.',
      practice: '통증과 피로가 없을 때만 짧게 준비하고 처음보다 어깨가 무거워지기 전에 끝내요. 힘을 기르는 운동은 그날의 투구량과 다른 웨이트를 고려해 따로 계획해요.',
    },
    body: '팔이 아프거나 축 처지면 던지기를 멈추고 밴드나 공을 쓰는 운동을 임의로 더하지 마세요. 청소년이 어깨나 팔꿈치 통증을 겪었다면 스포츠의학 의사의 평가 전에는 다시 던지지 마세요. 통증이나 피로가 없다면 던지기 전에는 가볍게 몸을 움직인 뒤 필요한 밴드 운동을 짧게 해요. 어깨가 지치기 전에 끝내고 편한 송구부터 시작해요. 힘을 키우는 회전근개와 날개뼈 운동은 준비 운동과 구분해 따로 계획해요. 던진 뒤에 정해진 세트 수를 채울 필요는 없어요. 회복 시간도 사람마다 달라요.',
    sources: [
      'DL60',
      'DL68',
      'DL69',
      'DL70',
      'TA05',
      'TA01',
      'TA18',
      'TA11',
      'PM15611006',
      'PM35286185',
      'PM18668167',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R09',
    topic: '통증과 근육통',
    keys: ['아파', '아픈데', '통증', '팔꿈치 아', '어깨 아', '참고 던', '아파도', '팔꿈치가 찌릿', '어깨가 찌릿', '아팠', '아프던', '아픈', '팔꿈치가아', '어깨가아', '찌릿'],
    coaching: {
      principle: '쉬는 동안 통증이 사라져도 던질 때의 빠른 움직임과 힘을 다시 견딜 수 있는지까지 확인된 건 아니에요. 정상 체크인만으로 복귀를 결정할 수 없어요.',
      practice: '다시 던져 보며 시험하지 마세요. 언제부터 어디가 아팠고 던지는 어느 순간에 느꼈는지 정리해 보호자와 의료진에게 알려 주세요.',
    },
    body: '청소년 선수가 던질 때 어깨나 팔꿈치가 아프면 즉시 던지기를 멈추세요. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전에는 증상이 가라앉아도 다시 던지지 마세요. 체크인이 정상이어도 복귀 허가를 뜻하지 않아요. 원인을 모르는 상태에서 밴드 운동이나 캐치볼로 시험해 보지 마세요. 성인도 던질 때 아프면 중단하고 평가를 받아요. 팔 피로와 구위 저하는 함께 살펴야 할 신호예요. 채팅만으로 근육통과 부상을 구분하거나 개인의 손상 확률을 계산할 수 없어요.',
    sources: [
      'AM02',
      'PMC3070508',
      'PM16452269',
      'PM29630388',
      'PM26535252',
      'PM20189835',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R10',
    topic: '쉬는 날과 투구 수 제한',
    keys: ['쉬는 날', '휴식일', '투구 수 제한', '며칠 쉬', '등판 간격', '투구수 제한', '투구수한도', '몇구까지', '경기투구수', '하루투구수', '몇구더', '투구한도', '투구제한'],
    coaching: {
      principle: '하루 경기 상한은 그날의 추가 투구를 제한하고, 휴식 규정은 이미 던진 뒤 다음 등판까지의 간격을 정해요. 상한에 여유가 있어도 이전 경기의 휴식 요건이 남아 있을 수 있어요.',
      practice: '나이와 대회 규정부터 확인하고 여러 팀에서 뛴 날짜별 경기 투구 수를 모아 보세요. 직전 경기 뒤 필요한 휴식을 먼저 확인하고 오늘 한도가 남아도 피로하거나 아프면 멈춰요.',
    },
    body: '경기 투구 수 제한은 채울 목표가 아니에요. 나이와 소속 대회 규정, 최근 경기별 투구 수와 쉬는 날을 먼저 확인해요. 공개된 경기 지침상 만 7~8세는 하루 최대 50구예요. 이미 50구를 던졌다면 오늘 더 던지지 마세요. 만 19~22세는 같은 지침이 120구예요. 앱에서 성인에게 연령 상한이 없어도 무제한으로 던져도 된다는 뜻은 아니에요. 대회나 의료진의 제한이 더 낮으면 낮은 쪽을 따라요. 연간 이닝이 많은 유소년에게 심각한 부상이 더 많았다는 결과도 있지만 연간 공 수나 이닝만으로 개인 위험을 정할 수 없어요. 피곤하거나 아프면 한도와 상관없이 멈춰요. 경기 투구 수와 앱에서 강도를 반영한 훈련량은 다르게 봐요.',
    sources: [
      'PM12130397',
      'PM21098816',
      'PM22344048',
      'PM16558126',
      'PM28567429',
      'PM16452269',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
  {
    id: 'R11',
    topic: '카페인과 보충제',
    keys: [
      '카페인',
      '커피',
      '에너지 드링크',
      '에너지드링크',
      '크레아틴',
      '보충제',
      '영양제',
      '부스터',
    ],
    coaching: {
      principle: '에너지 드링크의 카페인은 잠깐 졸림을 덜어도 잠을 대신하지 못하고 이후 수면을 방해할 수 있어요. 크레아틴은 청소년의 장기 안전성과 투구 능력 개선이 확인되지 않았어요.',
      practice: '경기 전에 피곤하다면 전날 수면과 끼니를 먼저 확인해요. 청소년은 에너지 드링크나 크레아틴을 임의로 시작하지 말고 고려 중인 제품이 있다면 보호자와 의사에게 성분표를 보여 주세요.',
    },
    body: '어린이와 청소년에게 경기력을 높이려고 에너지 드링크나 크레아틴을 권하지 않아요. 크레아틴은 청소년을 대상으로 단기간 살펴본 자료에서 일관된 안전성 문제가 나타나지 않았지만 장기 안전성과 투수의 경기력 개선까지 확인된 건 아니에요. 지도받는 청소년 선수의 사용에 대해서도 의견이 갈려요. 성장기에는 식사와 수면을 먼저 챙기고 복용을 고민한다면 보호자와 의사에게 먼저 상담하세요. 성인도 카페인에 대한 반응이 다르고 보충제에 금지 성분이 섞일 위험이 있어요. 제품 검사만으로 위험을 완전히 없앨 수는 없어요.',
    sources: [
      'PM21624882',
      'AP16',
      'PM15805399',
      'PMC5469049',
      'PM30547033',
      'BJ15',
      'PM27354458',
      'PM29540367',
      'PM33388079',
      'DC16',
    ],
    review: { by: '김민', at: '2026-11-24' },
  },
];

/** AI 에 실을 노트 — 검토자가 적힌 것만 */
export function shippedNotes(notes: readonly KnowNote[] = KNOW_NOTES): KnowNote[] {
  return notes.filter((n) => n.review.by != null);
}

/** 지시문에 싣는 주제 목록 한 줄(없으면 빈 글) */
export function noteTopicsLine(notes: readonly KnowNote[] = shippedNotes()): string {
  return notes.map((n) => n.topic).join(' · ');
}

/** 한 번에 돌려주는 노트 수 */
export const NOTES_PER_READ = 2;

// 한국어에만 적용한다. 단독 연령이나 세트 수가 구체적인 상황보다 앞서지 않게 한다.
function priority(id: string, q: string): number {
  if (id === 'P02' && /수건드릴|타월드릴|타올드릴/.test(q) && /열|돌|회전|어깨|착지/.test(q)) return 24;
  if (id === 'P06' && /웨이티드|가중구|중량공|무게공/.test(q)) return 26;
  if (id === 'P09' && /제구|컨트롤|커맨드/.test(q)) return 19;
  if (id === 'S09' && /성장|어린이|초등|아이|유소년/.test(q) && /키|크는|크지/.test(q) && /웨이트|근력|중량|무게/.test(q)) return 24;
  if (id === 'S08' && /주당|주에|주일|매주|주[0-9한두세]/.test(q) && /힘이|근력|스트렝스/.test(q)) return 22;
  if (id === 'S10' && /쉬|공백|복귀|재개/.test(q) && /1rm|최대중량|스쿼트|웨이트|중량|무게/.test(q)) return 29;
  if (id === 'P10' && /한해|연간|일년|1년|몇개월|쉬는달/.test(q) && /투수|투구|던지|송구/.test(q)) return 23;
  if (id === 'P01' && /(?:골반.{0,8}(?:몸통|상체|어깨)|(?:몸통|상체|어깨).{0,8}골반).{0,12}(?:타이밍|순서|회전|시점|시차|돌|도는)/.test(q)) return 22;
  if (id === 'S05' && /메디(?:신|슨)볼/.test(q)) return 20;
  if (id === 'S12' && /코어/.test(q)) return 28;
  if (id === 'S11' && /근육통/.test(q) && !/통증|아파|아프|찌릿|폼롤러|마사지/.test(q)) return 16;
  if (id === 'P02' && /(?:착지|앞발.{0,6}닿).{0,9}(?:어깨|상체|몸통).{0,15}(?:열|닫|회전)/.test(q)) return 20;
  if (id === 'R06' && /열사병|(?:더위|더운|폭염|더운데).*(쓰러|의식|이상|혼미)/.test(q)) return 100;
  if (id === 'R09' && /(?:팔꿈치|어깨|팔이|팔을).{0,10}(아프|아팠|아파|아픈|찌릿|통증)/.test(q)) return 80;
  if (id === 'P10' && /(?:팔|투구|송구|던지|던져).*(피곤|지쳐|지쳤|축처)|투구부하|부하비율/.test(q)) return 45;
  if (id === 'R10' && /(?:몇|[0-9]+)구(?:를|까지|던|더|남|제한|넘|째)|경기투구수|투구한도/.test(q)) return 35;
  if (id === 'R08' && /(?:던지기|투구|던진|등판|던지).{0,6}(?:전|후|뒤|전에|고).{0,9}(?:암케어|밴드)|암케어.{0,6}(언제|시점|몇세트)/.test(q)) return 30;
  if (id === 'S10' && /(?:주|개월|달|일)(?:동안|간)?쉬|쉬었|쉬다|쉬고다시/.test(q)) return 20;
  if (id === 'S09' && /성장판|키안|키가안|키성장/.test(q)) return 20;
  if (id === 'S08' && /(?:일주일에|주)(?:한|두|세|[0-9]+)(?:번|회).*(?:근력|운동|웨이트)/.test(q)) return 20;
  return 0;
}

/**
 * 직접 언급과 상황 단서 중 강한 쪽을 사용한다. 같은 근거로 점수를 중복 가산하지 않는다.
 */
export function findNotes(
  query: string,
  notes: readonly KnowNote[] = shippedNotes()
): KnowNote[] {
  const q = termKey(query);
  if (!q) return [];
  const hints = koNoteIntent(q);
  return notes
    .filter((n) => {
      if (n.id === 'P06' && /메디(?:신|슨)볼/.test(q) && !/웨이티드|가중구|가죽|무게공|중량공/.test(q)) return false;
      if (n.id === 'P09' && /(?:제구|컨트롤|커맨드)(?:가|는)?(?:말고|아니라|괜찮고|그대로.{0,6}구속만)/.test(q) && !hints.has('P09')) return false;
      // A pitch name alone doesn't make a speed lookup or a missed target an arm-load question.
      if (n.id === 'P08' && (hints.has('P09') || /몇km|구속기록|평균구속|최고구속/.test(q))
          && !/부담|팔꿈치|통증|무리|그립|부상|다치|위험|아프|청소년|학생|[0-9](?:살|세)/.test(q)) return false;
      return true;
    })
    .map((n) => {
      const literal = [...new Set([n.topic, ...n.keys].map(termKey))]
        .reduce((score, key) => key && q.includes(key) && !(key === '잠' && /잠그|잠깐|잠금/.test(q)) ? score + key.length : score, 0);
      const direct = priority(n.id, q) + (n.id === 'P02' && openingCue(q) ? 12 : 0) + literal;
      return { n, score: Math.max(direct, hints.get(n.id) ?? 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.n.id < b.n.id ? -1 : 1))
    .slice(0, NOTES_PER_READ)
    .map((x) => x.n);
}

// Attach one relevant teaching goal to the primary topic. A secondary match
// must not turn e.g. a weighted-ball question into a strength prescription.
// Only authored strings reach the system context, never the query itself.
function coachingFocus(note: KnowNote | undefined, q: string): string | undefined {
  if (!note?.coaching || /응급|통증|아프|아파|아팠|찌릿|피곤|지쳤|처져|다쳤|한줄|한문장|짧게/.test(q)) return;
  switch (note.id) {
    case 'P02':
      if (/드릴|착지|앞어깨|열림/.test(q))
        return '몸통이 돌아가는 시점과 팔이 따라오는 순서가 어떻게 연결되는지 설명한다. 드릴의 영향은 실제 투구에서 전후를 비교하고 확인 전에 원인을 단정하지 않는다.';
      break;
    case 'P03':
      if (/블록|앞다리|앞무릎|디딤다리/.test(q))
        return '앞다리가 전진하는 몸을 받아 회전이 이어지는 원리를 설명한다. 무릎을 잠그게 하지 말고 착지부터 릴리스까지 옆 영상에서 볼 점을 짚는다. 일반 원리를 묻는다면 영상 유무를 따지지 않는다.';
      break;
    case 'P06':
      return '같은 횟수라도 공의 무게, 던지는 강도와 총 송구량에 따라 팔 부담이 달라지는 이유를 반드시 설명한다. 청소년에게 횟수를 허가하거나 훈련을 처방하지 않는다.';
    case 'P09':
      if (koNoteIntent(q).has('P09') && !/강도|퍼센트|세기/.test(q))
        return '스트라이크 여부와 의도한 위치를 구분한다. 한쪽 쏠림과 흩어짐 중 이미 말한 정보는 되묻지 않는다. 원인이나 구종을 짐작하지 말고 현재 계획 안에서 확인할 기준 한 가지만 짚는다.';
      if (/강도|퍼센트|세기|힘|제구/.test(q))
        return '고정 퍼센트를 제시하지 않는다. 강도와 목표를 동시에 바꾸면 빗나간 원인을 구분하기 어려운 이유를 말한 뒤 같은 구종과 목표에서 오차를 비교하게 한다.';
      break;
    case 'S08':
      if (/주|빈도|며칠/.test(q))
        return '주당 빈도와 주간 총량이 다른 이유를 설명한다. 같은 빈도라도 중량, 세트, 반복에 따라 자극과 피로가 달라진다. 최대 근력용 수치를 묻지 않았다면 숫자 나열을 생략한다.';
      break;
    case 'S09':
      return '지도받는 근력 운동과 키 성장의 관계에 답하고, 성장기에 균형과 동작 제어를 먼저 배우는 이유를 설명한다. 반복 끝에 무엇을 확인할지 한 가지 짚는다.';
    case 'S10':
      return '한 번의 무게와 세트·반복을 합친 누적 운동량은 왜 다른지 설명한다. 훈련량 감축 예시를 평소 중량 또는 최대 중량의 고정 비율로 바꾸지 않는다. 단순 휴식과 부상 복귀를 구분한다.';
    case 'P10':
      if (/연간|일년|한해|몇개월|1년|쉬는기간/.test(q))
        return '연령별로 무엇을 얼마나 쉬는지 각각 설명한다. 두 연령 모두 같은 기간 모든 송구를 쉰다고 말하거나 누가 더 엄격하다고 순위를 매기지 않는다. 휴식 뒤에는 단계적으로 복귀한다.';
      break;
    case 'S05':
      return '회전의 연결과 속도가 목적이다. 속도가 떨어지면 쉬되 무게가 원인이라고 추정하지 않는다.';
    case 'R04':
      return '먹는 시간, 양과 소화의 관계를 설명한다. 연습 날 비교해 볼 방법으로 말하고 선수가 말하지 않은 과거 식습관이나 조절 경험은 만들지 않는다.';
    case 'R11':
      return '제품별로 이름과 이유를 같은 문장에 묶는다. 에너지 드링크는 카페인과 수면, 크레아틴은 청소년 장기 안전성의 불확실성을 구분한다. 여러 제품을 묻는 경우 단기 결과를 생략한다.';
  }
}

/** read_knowledge 가 돌려주는 글 — 출처 번호는 안 싣는다 */
export function notesText(
  query: string,
  notes: readonly KnowNote[] = shippedNotes()
): string {
  const found = findNotes(query, notes);
  const terminology = matchingMechanicsTerms(query).map(({ report, mechanics, metric }) =>
    `앱의 동작 이름 · 3D 리포트: ${report} · 메카닉 분류: ${mechanics} · 리포트에서 보는 항목: ${metric}.`
  );
  if (!found.length && !terminology.length) {
    const topics = noteTopicsLine(notes);
    return topics
      ? `그 주제의 지식 노트가 없어요. 있는 주제: ${topics}`
      : '지식 노트가 아직 없어요.';
  }
  const focus = coachingFocus(found[0], termKey(query));
  return [
    ...terminology,
    ...(found.length
      ? ['코칭 원칙과 훈련 예시다. 개인의 원인이나 안전한 양으로 단정하지 않는다. 일반 노트로 사용자 리포트에서 측정하지 않은 동작을 판단하지 않는다.']
      : ['앱의 항목 이름만 확인됐어요. 이 주제의 일반 코칭 노트는 찾지 못했어요.']),
    ...found.map((n) => [
      `[${n.topic}]`,
      n.body,
      ...(n.coaching ? [
        `원리: ${n.coaching.principle}`,
        `실전 예시: ${n.coaching.practice}`,
      ] : []),
    ].join('\n')),
    ...(focus ? [`이번 설명에서 놓치지 말 것: ${focus} 질문에 대한 결론과 이유를 바로 연결하고, 확인할 행동 하나로 마친다. 별도 소제목이나 출처 표시는 쓰지 않는다.`] : []),
  ].join('\n\n');
}
