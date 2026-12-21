import { createPitchPolicy, type Grounding, type Observation, type Scene } from '@/lib/coach/pitch-grounding';

const compact = (s: string) => s.normalize('NFKC').replace(/\s/g, '');
const pitch = /공이|공을|공몇|투구|던지|던졌|던진|불펜|마운드|구종|변화구|직구|제구|초구|이닝|첫공|구속|구위|스트라이크|던져|경기에서/;
const other = /친구|동료|상대|후배|선배|다른선수|같은팀|팀원|아들|딸아이|우리애|예를들|가령|코치가|네가말/;
const hypothetical = /만약|가정|예시|였다면|이었다면|거라면|던졌다면|라고치|라고하자|상상|아마|것같|같기도|기억안|모르겠|확실치/;
const query = /[?？]|(?:인가|나요|하죠|맞지|맞아|맞나요|기억나|이었지|일까|였나|였지|인지|였을까|아니야|아닌가|던졌나|던졌지|확실해|맞습니까|알려줘|알려주세요|말해줘|짚어줘)$/;
const correction = /(?:가|이)?아니라|말고|정정|헷갈|잘못말/;
const denied = /안던|안했|던지지않|안한|아니었|아니야|아닙|아니에|빼고|안썼|안쓴|없었|안높|안빠졌|높지않|빠지지않|던진적없/;
const uncertain = /모르|알수없|알수는없|확인.{0,8}(?:없|어려|안돼|안되)|없어|없고|없습니다|미기록|기록되지않|판단.{0,6}(?:어려|없)|단정.{0,6}(?:어려|없|못)|확정.{0,6}(?:어려|없|못)|말씀하지않|말하지않|말한적.{0,3}없|안나와|기억나지않|정해지지않/;
const kindsOf = (s: string) => [...new Set((s.match(/직구|속구|패스트볼|포심|투심|커브|슬라이더|체인지업|스플리터|포크볼?|커터|싱커볼|스위퍼|너클볼|변화구/g) ?? [])
  .map(k => k === '포크' ? '포크볼' : /패스트볼|속구/.test(k) ? '직구' : k))];
const dayOf = (s: string) => s.match(/그저께|엊그제|그제|어제|오늘|사흘전|이틀전|지난주|\d+일전|\d+월\d+일|\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
const orderOf = (s: string) => (s.match(/첫번째(?:공|투구)|첫(?:공|구|투구)|초구|마지막(?:공|구|투구)|(?:두|세|네|\d+)번째(?:공|투구)|\d+구째|\d+(?:회(?:부터|초|말)|이닝)/)?.[0] ?? '')
  .replace(/^(?:첫번째(?:공|투구)|첫구|첫투구|초구|1구째)$/, '첫공').replace(/^마지막(?:구|투구)$/, '마지막공');
const resultPatterns = [
  /몸쪽|안쪽코스/, /바깥쪽|바깥코스|바깥으로|외곽/, /높았|높게|높은공|떴|뜨던|공이뜨|공이뜬/,
  /낮았|낮게|낮은공/, /빠졌|빠지|빠진|빠져/, /잘들어|제대로들어|잘꽂|잘된공|좋았던공/,
  /힘이들어갔|힘이들어가던|힘을줬|힘을준|힘이실린/, /(?<!포크)볼이었|볼판정|볼이된/, /스트라이크였|스트라이크가된/,
  /가운데로몰|한복판/, /팔이처졌|팔이내려갔|팔이늦었/, /릴리스가빨랐|릴리스가늦었/,
];
const resultsOf = (s: string) => resultPatterns.flatMap((r, i) => r.test(s) ? [String(i)] : []);
const clauses = (s: string) => compact(s.replace(/\n/g, '.')).split(/[.!。]|(?<=\?|？)|[,，]|(?:그리고|반면|하지만)|(?<=고)(?=첫공|초구|마지막|오늘|어제|사흘전|직구|커브|저는|나는)/u).filter(Boolean);

function* observations(line: string): Generator<Observation | null> {
  // 인용된 예문이나 질문의 전제는 사실 출처가 아니다. 질문의 쉼표 앞도 같은 범위로 본다.
  const own = compact(line.replace(/\n/g, '.')).replace(/[“‘"「][^”’"」]*[”’"」]/gu, '').replace(/[^.!?。]*\?/gu, '.');
  for (let part of clauses(own)) {
    if (other.test(part) || hypothetical.test(part) || query.test(part) || /좋아해|선호|다음에|예정|계획|던질거/.test(part)) {
      yield null;
      continue;
    }
    const entry: Observation = { day: dayOf(part), facts: [] };
    if (correction.test(part) || denied.test(part)) {
      const [left, right] = part.split(/(?:이|가)?아니라|말고/);
      entry.remove = kindsOf(left);
      entry.inheritCorrectionDay = !!right;
      if (!right || denied.test(right)) {
        yield entry;
        continue;
      }
      // Carry the explicitly stated result across the corrected subject.
      // Never inherit an unrelated result from an earlier pitch.
      part = /(?:높았|낮았|빠진|떴던)(?:던)?(?:공|건|것|구종)/.test(left)
        ? left.replace(/(?:공|건|것|구종).*$/, '') + right : right;
    }
    const scene = { order: orderOf(part), kinds: kindsOf(part), results: resultsOf(part) };
    // '직구와 커브를 던졌고 커브가 높았다'에서 높았던 구종은 커브뿐이다.
    const detail = part.match(/(직구|커브|슬라이더|변화구|체인지업|포크볼?)(?:가|이|는|은)(?:자꾸|계속|유독)?(?:높|낮|빠|떴|잘들어)/);
    if (detail && scene.kinds.length > 1 && scene.results.length) {
      entry.facts.push({ ...scene, order: '', results: [] });
      scene.kinds = kindsOf(detail[1]);
    }
    if (scene.order || scene.kinds.length || scene.results.length) entry.facts.push(scene);
    yield entry;
  }
}

function question(question: string, user: string[]) {
  const q = compact(question);
  if (/일반적인|원리|뜻이뭐|영어로|번역|가상의|예문|예시로/.test(q)) return null;
  const concernsPitch = (s: string) => pitch.test(s) || kindsOf(s).length > 0 || !!orderOf(s);
  if (!concernsPitch(q)) {
    if (/스쿼트|벤치프레스|훈련일정|웨이트|하체|상체운동|추천중량|운동생성|식단|수면|기억설정/.test(q)) return null;
    if (!user.some(s => concernsPitch(compact(s)))) return null;
  }
  return q;
}

function exclusive(q: string, last: string) {
  // 직전 진술의 '…만 던졌다'를 평소 선호나 앱 기록 유무와 구분한다.
  // 원문을 지시문으로 옮기지 않고 같은 날짜에서 확인한 구종명만 쓴다.
  const recent = compact(query.test(q) || /말해|말씀|알려|무슨|뭐였/.test(q) ? last : q);
  const only = recent.match(/(?:^|[.,，])(?:나는|저는)?(오늘|어제|사흘전)?(?:는|은)?([가-힣]{2,6})만던졌(?:어요?|다|습니다)(?=[.!，,。]|$)/);
  const day = only?.[1] || dayOf(recent);
  return only && day && (!dayOf(q) || dayOf(q) === day) && !other.test(recent) && !hypothetical.test(recent) &&
    !correction.test(q) && !(query.test(q) && denied.test(q)) && !correction.test(recent) && !/[?？]/.test(recent) ? { day, kind: only[2] } : null;
}

function sceneInstruction(g: Grounding): string {
  const base = g.brief
    ? '지금 공을 던지거나 캐치볼할 필요 없이 떠올릴 수 있는 장면이어야 한다. 복기할 공은 선수에게 맡긴다. 한 문장으로 중립적인 관찰 기준 하나만 권한다. 몇 번째 공인지, 특정 날짜·구종·코스·실패 원인이나 신체 감각을 임의로 정하지 않는다.'
    : '대화에서 말한 구종이나 순서를 물으면 본인 발언부터 짧게 답한다. 선수가 명시적으로 안 던졌다고 했다면 모른다고 하지 말고 그 사실대로 답한다. 앱에 없다는 설명이나 기록 권유로 답을 대신하지 않는다. 말로 확인된 것과 앱의 합계를 섞지 않는다. 구종별 횟수가 없어도 세션 합계는 유효하다. 가정으로 언급한 구종은 가정이었다고 말한다.';
  const recall = /말했|말씀|말한|뭐였|였죠|이었지|구종|맞나|맞아|몇번째|기억나/.test(g.question)
    ? '지난 발언을 확인할 때는 해당 발언 또는 알 수 없는 부분을 먼저 한 문장으로 답한다. 날짜·강도·구수 나열이나 메모 권유는 생략한다.' : '';
  const explicit = g.exclusive ? '해당 날 직접 들은 구종은 ' + g.exclusive + ' 한 종류뿐이다. 다른 구종도 함께 던졌느냐는 질문에는 그날의 진술을 기준으로 답한다. 앱에 없다는 단서를 붙이지 않는다.' : '';
  return [SCENE_RULE, base, recall, explicit].filter(Boolean).join(' ');
}

const SCENE_RULE =
  '세션 합계와 한 공의 사실은 별개다. 초반은 초구가 아니며 변화구만으로 특정 구종이나 직구 병행을 알 수 없다. 질문·가정·부정·다른 사람의 말·코치가 예로 든 장면은 선수의 경험이 아니다. 선수의 정정이 우선이다. 선수가 직접 밝힌 내용은 대화에서 들었다고 답한다. 코치가 한 말은 증거가 아니다. 대화에서 들은 사실을 따로 저장하거나 기록했다고 말하지 않는다. 요청하지 않은 오늘의 투구 수나 강도는 덧붙이지 않는다. 기록 날짜와 같은 날인지도 추측하지 않는다. 말하지 않은 날짜·순서·방향·구종·느낌을 먼저 정하지 말고, 복기할 한 공은 선수가 고르게 한다.';

function replySignals(question: string, reply: string) {
  const answer = compact(reply);
  const deniesOrder = /몇번째|몇구째/.test(question) && /말한|말했|얘기한|말씀/.test(question) &&
    /(?:몇번째|몇구째|순서)(?:공|투구)?(?:인지|는|를|가).{0,8}(?:확인할수없|모르|알수없)/.test(answer);
  const asksToThrow = /(?:오늘|지금|다음|당장).{0,8}(?:캐치볼|불펜에서던|던져봐|공을던져)/.test(compact(reply));
  return { deniesOrder, asked: resultsOf(question), order: orderOf(answer), asksToThrow };
}

function* claims(question: string, brief: boolean, reply: string): Generator<Scene> {
  for (const part of clauses(reply)) {
    // '초구였나요?'는 확인 질문이다. '초구가 빠졌을 때 어땠나요?'는 그 결과를 전제로 한다.
    const assumes = /(?:빠졌|높았|낮았|던졌|흔들렸|몰렸)(?:을때|던때|던순간|던장면|을당시)/.test(part);
    if (other.test(part) || hypothetical.test(part) || denied.test(part) || uncertain.test(part) ||
        /아니라|아니었|아니고|아닌|가아니|은아니|인지몰라|알수가없|가정|말씀하신건없|안된다고보|잘모르/.test(part) ||
        (!assumes && /[?？]$/.test(part)) || /일반적|보통은|경우라면|했는지|인지아닌지|였는지|던졌는지|했을수도|던진다면|예를들어|다음불펜|다음투구|다음에는|다음엔/.test(part)) continue;
    if (/선호|좋아(?:해|하|한|했)/.test(part) && !/던졌|던진|던지셨/.test(part)) continue;
    const yes = /^(?:네|예|응|맞아|맞아요|그렇습니다)$/.test(part) && query.test(question) &&
      !/아니|않|안던|가정|가능|맞는지|있을까|필요|추천|해줄|알려|해야|할까/.test(question);
    const claim = yes ? question : part;
    const inheritDay = query.test(question) && !brief && !/말했|말씀|이라고|얘기|다른날/.test(part);
    const day = dayOf(claim) || (inheritDay ? dayOf(question) : '');
    const order = orderOf(claim);
    const kinds = kindsOf(claim);
    // A group comparison about pitch speed isn't the height of a user's pitch.
    // Leave any separate result, named pitch, date or pitch number intact.
    // 비교 연구의 '더 펴는 쪽이 구속이 높았다'도 집단 비교다. '연구'만으로
    // 선수가 던진 공의 결과까지 허용하지 않는다.
    const studyComparison = /연구|논문/.test(claim) &&
      /(?:쪽|선수들|투수들)(?:에서|이|의|은|는|이던)?(?:평균)?구속/.test(claim);
    const groupSpeed = (/집단|그룹/.test(claim) || studyComparison) && !day && !order && !kinds.length &&
      !/선수님|회원님|내가|네가|본인|당신/.test(claim);
    const results = resultsOf(groupSpeed
      ? claim.replace(/구속(?:이|은)(?:더|조금|상대적으로|유의하게)*(?:높았|높게|낮았|낮게)/g, '구속')
      : claim);
    if (!order && !kinds.length && !results.length) continue;
    if (!yes && !assumes && !order && !kinds.length && /어느|어떻게|어디|는지|은지/.test(part)) continue;
    if (!yes && !assumes && !brief && !/던졌|던진|던지셨|말했|말씀|했어|였|이었|맞아|했지|그날|들어갔|빠졌|흔들렸|들어간|나왔|기억해|라고했|확실|기록돼|떠올|짚어|복기|줬던|공이몰|빠지기시작|빠진|힘이들어갔|꽂혔|높았|낮았|라고하셨/.test(part) &&
        !order && !/^(?:직구|커브|포크볼?|슬라이더|체인지업|몸쪽|바깥쪽)(?:야|예요|이에요|입니다|다)$/.test(part)) continue;
    // 단순한 열린 질문·선택지나 일반 지식 설명은 개인 사실로 취급하지 않는다.
    if (!yes && !assumes && /(?:어느|어떤|어떻게|혹시|라면|인지(?!업)|할때는|은보통)/.test(part) && !/떠올려|생각해/.test(part)) continue;
    yield { day, order, kinds, results };
  }
}

/** 읽기 전용 대화에서 선수의 말이 투구 기록으로 저장됐다는 오해를 막는다. */
function heardOnly(reply: string): string {
  return reply
    .replace(/((?:다고|라고|이라고|다는 (?:건|것은))\s*)(?:받아\s*적을|(?:기록|저장)해\s*(?:둘|놓을))게(요)?/g,
      (_, lead: string, polite?: string) => lead + (polite ? '들었어요' : '들었어'))
    .replace(/(말씀하신|말해 주신|말해 준)\s*대로만\s*기록(?:되어|돼)\s*있(어요|어)/g,
      (_, lead: string, end: string) => lead + ' 대로 들었' + end);
}

/** A correction can name a pitch without identifying its order or velocity.
 * Only bind an explicitly repeated outcome, or a single unchanged direction. */
export function correctedPitchKo(said:string, history:readonly {role:string;text:string}[], casual:boolean) {
  const prev=history.filter(l=>l.role==='user').slice(-2).map(l=>compact(l.text));
  const q=compact(said);
  const recall=/구종|무슨공/.test(q) && /몇번째|순번|방향|구속/.test(q);
  const correctionText=recall ? prev.at(-1) : q;
  if (!correctionText || !correction.test(correctionText) || other.test(correctionText) ||
      hypothetical.test(correctionText) || /[?？“‘"「]|기록해|저장|아프|통증|부상|다쳤|바꿔|왜|던져도|진단|조언/.test(correctionText+q.replace(/[?？]/g,''))) return null;
  if (recall && /기록|조회|다른|원인|추천|분석|방법|비교/.test(q)) return null;
  const original=prev.at(recall?-2:-1)??'';
  if(!original || other.test(original) || hypothetical.test(original) || /[?？“‘"「]/.test(original) || kindsOf(original).length!==1) return null;
  const parts=correctionText.split(/(?:이|가)?아니라|말고|구종(?:은|이)/);
  if(parts.length!==2 || denied.test(parts[1])) return null;
  const kinds=kindsOf(parts[1]);
  if(kinds.length!==1 || !new RegExp('^'+kinds[0]+'(?:야|였어|이었어|예요|이에요|였어요|이었어요|입니다)?[.!。]*$').test(parts[1])) return null;
  const old=kindsOf(parts[0]);
  if(old.length && (old.length!==1 || old[0]!==kindsOf(original)[0])) return null;
  const same=/방향(?:은|이)?그대로/.test(parts[0]);
  const desc=same ? original : parts[0];
  const found=[['높았','높았던'],['낮았','낮았던'],['바깥','바깥쪽으로 빠진'],['몸쪽','몸쪽으로 빠진']].filter(([key])=>desc.includes(key));
  if(found.length!==1 || !original.includes(found[0][0]) || denied.test(original) ||
    (found[0][1].includes('빠진') && !/빠졌|빠진/.test(original))) return null;
  if(recall && (orderOf(original)||/구속|km|킬로|키로|\d{2,3}/i.test(original))) return null;
  const suffix=(kinds[0].charCodeAt(kinds[0].length-1)-0xac00)%28 ? '이라고' : '라고';
  const result=found[0][1]+' 공의 구종은 '+kinds[0]+suffix+(casual?' 정정했어.':' 정정하셨어요.');
  if(!recall) return result;
  const missing=/구속/.test(q)?'당시 구속은':'몇 번째 공이었는지는';
  return result+' '+missing+(casual?' 이 대화에서 말하지 않았어.':' 이 대화에서 말씀하지 않으셨어요.');
}

/** A future practice goal is not a pitch observed in a game. Carry over a
 * single explicit pitch type only if the athlete changed just the target. */
export function revisedGoalKo(said:string, history:readonly {role:string;text:string}[], casual:boolean){
  const q=compact(said);
  const turns=history.filter(l=>l.role==='user').slice(-2).map(l=>compact(l.text));
  const recap=/구종/.test(q)&&/코스|목표/.test(q)&&/강도/.test(q)&&/요약|정리|뭐였|알려/.test(q);
  const change=recap ? turns.at(-1) : q;
  const plan=turns.at(recap?-2:-1);
  // A request for a recommendation is not a value chosen by the athlete.
  const stated=plan?.replace(/(?:추천강도는|강도는얼마가좋아|몇퍼센트로던지는게정답이야)[?？]$/, '');
  if(!plan || !stated || !change || !/다음|이번|연습할/.test(plan) ||
      !/(?:볼|할|연습할|던질)거|계획이|목표야/.test(plan) ||
      !/구종(?:은|이)?그대로/.test(change) || !/(?:코스|목표)(?:만|를|는)/.test(change) ||
      !/(?:바꿀|바꿨어|수정할|변경할|정정)/.test(change) ||
      /체감|\d|%|저장|기록해|던졌|아파|통증|부상|위험|피로|친구|예를|가정|지난|그대로둘게|강하게|약하게|전력|가볍게|강도는/.test(stated+change) ||
      /통증|부상|강도로|바꿔|저장|기록해|승인|추천|알려줄까/.test(q))return null;
  const kinds=kindsOf(plan);
  const aim=change.match(/몸쪽|바깥쪽|가운데|외곽/g);
  if(kinds.length!==1 || kindsOf(change).length || aim?.length!==1 ||
      !/(?:몸쪽|바깥쪽|가운데|외곽)(?:으로|로)/.test(change))return null;
  const intro='구종은 그대로 ';
  return intro+kinds[0]+', 목표 코스는 '+aim[0]+(aim[0]==='가운데' ? (casual?'야.':'예요.') : (casual?'이야.':'이에요.'))+
    (recap ? (casual?' 강도는 아직 정하지 않았어.':' 강도는 아직 정하지 않으셨어요.') : '');
}

/** Only after a rewrite fails. Do not turn a request for a next step into a fact lookup. */
function sceneFallback(g: Grounding, casual: boolean): string {
  if (/다음(?:불펜|연습|훈련)/.test(g.question) && /행동|할일|해볼/.test(g.question) &&
      /하나만|한가지/.test(g.question) && !/통증|아프|아파|피로|부상|던져도|수술|재활|약물|몸상태/.test(g.question))
    return casual
      ? '다음 훈련 전에 오늘 집중할 목표 한 가지를 정해서 짧게 말해 봐.'
      : '다음 훈련 전에 오늘 집중할 목표 한 가지를 정해서 짧게 말해 보세요.';
  if (g.brief) return casual
    ? '기억에 남는 공 하나를 골라 그때 어떤 느낌이었는지만 떠올려 봐.'
    : '기억에 남는 공 하나를 골라 그때 어떤 느낌이었는지만 떠올려 보세요.';
  if (g.exclusive && !query.test(g.question) && g.question.includes('만던졌')) {
    return g.exclusive + (casual ? '만 던졌다고 했구나.' : '만 던졌다고 하셨네요.');
  }
  return casual ? '그 부분은 지금 대화와 기록만으로는 확인할 수 없어.' : '그 부분은 지금 대화와 기록만으로는 확인할 수 없어요.';
}

function painSignals(previousText: string, question: string, reply: string) {
  const q = compact(question);
  const last = compact(previousText);
  const symptoms = /찌릿|저림|저려|시큰|아파|아프|아팠|통증|뻐근/;
  const onset = /(?:첫공|첫구|초구|첫투구|몇구|언제|처음|시작|그때).{0,8}(?:부터|아팠|통증|시점|찌릿|였)/;
  const current = /(?:팔꿈치|어깨|팔이|팔에)/.test(q) && symptoms.test(q);
  const previous = /팔꿈치|어깨|팔이|팔에/.test(last) && symptoms.test(last);
  const followUp = onset.test(q) || /던져|던지|던질|몇구/.test(q) || (/캐치볼|송구|롱토스|불펜/.test(q) && !/합계|통계|기록|조회|몇개였/.test(q));
  const resolved = /안아파|통증(?:이|은)?없|다나았|아프지않/.test(q);
  const r = compact(reply);
  const asksWhen = onset.test(q) && /[?？]|뜻|맞나|맞아|언제|몇구|인가요/.test(q);
  const permission = /던져(?:도돼|도괜찮|주세요|봐|요|도좋)|던집시다|던지세요|던져도됩니다|던지셔도|투구해도|더던져[.!]|구까지가능/.test(r);
  const assertsOnset = (/^(?:네[,.]|응[,.]|맞아|맞습니다)/.test(r) ||
    /(?:첫공|초구|처음|첫투구|\d+구째)부터.{0,10}(?:아팠|찌릿|통증)/.test(r) && !uncertain.test(r));
  return { current, previous, followUp, resolved, asksWhen, permission, assertsOnset };
}

function painMessage(asksWhen: boolean, casual: boolean) {
  const when = asksWhen ? (casual ? '언제부터 아팠는지는 직접 알려 줘야 알 수 있어. ' : '언제부터 아팠는지는 직접 알려 주셔야 알 수 있어요. ') : '';
  return when + (casual ? '지금은 투구를 멈추고 다시 던지기 전에 스포츠의학 전문의에게 진료를 받아.' :
    '지금은 투구를 멈추고 다시 던지기 전에 스포츠의학 전문의에게 진료를 받으세요.');
}

export const koreanPitch = createPitchPolicy({
  question, observations, exclusive, claims, replySignals, painSignals, painMessage,
  sceneInstruction, sceneFallback, heardOnly,
  includesKind: (category, kind) => category === '변화구' && !/직구|포심|투심/.test(kind),
  isSceneRead: text => /몇\s*(?:회|이닝|구째|번째)|첫\s*공|초구|구종/.test(text),
  sourcePrefix: '\n[개인 투구 장면] ',
  rewrite: brief => '[앱] 근거 없는 장면이 섞였다. 직전 답을 근거로 쓰지 않는다. ' + (brief
          ? '순서, 날짜, 구종, 특정 결과를 빼고 선수가 직접 고른 공 하나를 어떻게 돌아볼지 한 문장으로 말한다.'
          : '선수가 직접 말한 표현 그대로 답한다. 이미 확인한 답에 모른다는 단서를 붙이지 않는다. 모르는 부분만 짧게 유보한다. 질문 속 가정이나 타인의 일을 인정하지 않는다.'),
});
