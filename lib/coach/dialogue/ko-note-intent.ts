/**
 * Topic hints, never athlete facts. Bind scene and symptom together — a ball can
 * rise off a bat, a knee can bend in a squat, and a pitch name isn't an injury.
 * Input is termKey-normalized. No dynamic query text enters the prompt.
 */
export function koNoteIntent(q: string) {
  const scores = new Map<string, number>();
  const prefer = (id: string, weight = 17) => scores.set(id, weight);
  const hitting = /타구|타격|타석에서내가|배트|못쳐|치기어|수비|방망이/.test(q);
  const target = /미트|글러브|포수|목표지점|표적|타깃|타겟|코스|코너|노리|노린|겨냥|겨눈/.test(q);
  const pitch = /투구|던지|던져|던진|던질|불펜|등판|직구|포심|싱커|투심|커브|슬라이더|체인지업|첸졉|첸접|포크|야구공|공[이가을도은만]|공좀|첫[공구]|초구|타자/.test(q);
  // Motion, location and fatigue often share a verb ("빠지다"). Require a ball or
  // target and a direction. A training set or an item of equipment isn't a pitch.
  const location = q.replace(/(?:힘|기운|살|체중|피로|무게)이?가?빠/g, '');
  const drift = /몰[리려린]|쏠[리려린]|흩어|새[는고어지요]|와일드피치|샌다|비껴|빗나|한가운데|가운데로|존밖|반대편/.test(location);
  const vertical = /높게|낮게|높이까지|위로|아래로|떠요?$|뜨는|높았|높아[요져]/.test(location);
  const offTarget = target && /안가|안들어|다른데|벗어|아래|넘어|꽂혀/.test(location);
  const outside = /(?:공|구|코스|커브|미트|쪽|위|아래|밖|좌우|높게|낮게).{0,5}빠[지져진졌]/.test(location);
  const notLocation = /휘는공|꺾이는공|손에서빠|떨어뜨|(?:미트|글러브)(?:가|를)?(?:작|크|사|구매)|그런말|말은안했/.test(q);
  const speed = /구속|스피드|빨라|빠르[게고]|느려|속도/.test(q);
  const throwing = !hitting && !/축구|농구|배구|테니스|골프/.test(q);
  const tired = /퍼져|퍼지|힘이?(?:빠|없|안)|기운이?없|다리[가도]?풀|무거워|느려|떨어|지치|지친|지쳤|못버텨/.test(q);
  const late = /후반|뒤로갈수록|[0-9](?:회|이닝)|연달아|연속등판|어제도오늘도|던질수록|투구수.{0,4}늘|막판/.test(q);
  const game = /이닝|등판|경기|후반|[0-9]회부터/.test(q) && !/런지|스쿼트|웨이트|세트|벤치프레스/.test(q);
  if (throwing) {
    const weightComparison = /(?:무거운공|가벼운공|가중구|공의무게|무게가다른공)/.test(q)
      && /보다|비교|따라|차이/.test(q) && !target;
    if (weightComparison) prefer('P06', 26);
    const throwingAtTarget = pitch || target || /존안|몸쪽|바깥쪽/.test(q);
    if (throwingAtTarget && !weightComparison && !notLocation && (drift || vertical || offTarget || outside)) prefer('P09', 24);
    if (/첫[공구]|초구|카운트잡/.test(q) && /존|볼|카운트|잡|넣/.test(q)) prefer('P09', 24);
    if (late && tired && (pitch || game)) prefer('P10', 28);
    if (speed && (pitch || /구속|볼스피드/.test(q)) && /빨라|빠르게|느려|평균|최고|올리|올라|올릴|끌어올|늘리/.test(q)
        && !/몇km|기록에있|구종|속도차|스쿼트|점프|근력|롱토스|메디신볼|웨이티드볼/.test(q)) prefer('P07', 2);
    if (/멀리|거리[를가]?늘|원거리/.test(q) && /던지|던져|송구|캐치볼|주고받/.test(q)) prefer('P05');
    if (/야구공|공보다|무게가다른/.test(q) && /묵직|무게가더|더무거|가벼/.test(q) && /던|투구|송구/.test(q)) prefer('P06', 26);
    if (/휘는공|꺾이는공|느린공|떨어지는공/.test(q) && /부담|무리|배우|배워|성장기|학생/.test(q)) prefer('P08', 25);
    if (/구종|슬라이더|커브|체인지업|변화구|스위퍼|스플리터|포크볼/.test(q) && /부담|무리가|다칠/.test(q)) prefer('P08', 25);

    const foot = /착지|디딘|발.{0,9}(?:닿|디디|딛|붙|디뎌)/.test(q);
    if (/골반|엉덩이|허리/.test(q) && /가슴|몸통|상체|어깨/.test(q) && /회전|먼저돌|돌고|같이도|동시에돌|순서|따라오/.test(q)) prefer('P01');
    if (foot && /가슴|몸통|앞어깨|상체/.test(q) && /홈[쪽을]|포수|열려|정면|먼저돌/.test(q)) prefer('P02');
    if (foot && !/스쿼트|런지|계단|걷다가/.test(q) && /주저앉|무릎.{0,6}(?:접|굽|펴|밀)|버티지못/.test(q)) prefer('P03');
    if (foot && /(?:손|팔).{0,8}(?:뒤|남아|안올라|못따라)/.test(q)) prefer('P04');
  }

  if (/다리힘|하체로|하체힘/.test(q) && speed && pitch && throwing) prefer('S01');
  if (/양손|두손/.test(q) && /공|볼/.test(q) && /벽|회전/.test(q) && /던|뿌/.test(q)) prefer('S05', 23);
  if (/몇번|몇묶음|한묶음/.test(q) && /힘[을이]?키|힘기르|드는게|근력|웨이트/.test(q)) prefer('S08');
  if (/(?:주|달|개월|년)만에/.test(q) && /헬스|웨이트|들어도|중량|무게/.test(q)) prefer('S10');
  if (/오래뛰|길게뛰|전력으로뛰|짧게뛰|숨이차/.test(q) && /투수|이닝|전력|훈련|등판|체력|오래뛰/.test(q)) prefer('S04');
  if (/뒤척|밤을새|밤샜|눈을못붙|한숨도못/.test(q) && /밤|새벽|잤|자다|못자|한숨도/.test(q)) prefer('R03');
  if (/경기|시합|등판|마운드|게임직전/.test(q) &&
      /공복|빈속|배비우|밥|식빵|토스트|바나나|끼니|먹어|먹는/.test(q) && !/(?:밥|식사|음식)(?:얘기|이야기)?.{0,3}(?:말고|그만)/.test(q)) prefer('R04');
  if (/근육|근비대|벌크/.test(q) && /계란|달걀|살코기|고기|두부/.test(q)) prefer('R05');
  if (/몸키|근육|벌크/.test(q) && /먹는가루|가루.{0,6}먹|분말/.test(q)) prefer('R11');
  if (/어깨관리|팔관리|암케어|밴드루틴/.test(q) && /언제|등판앞|던지기전|던진뒤|전이좋|끝나고/.test(q)) prefer('R08');
  if (/어깨|팔꿈치|팔을/.test(q) && /차갑|시원하게식|차게해/.test(q)) prefer('R01');
  if (/원통|롤러/.test(q) && /굴리|굴려|몸이풀|근육/.test(q)) prefer('R02');
  return scores;
}
