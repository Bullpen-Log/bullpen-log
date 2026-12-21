import type { EvidenceTopic, ShortMode, TurnGuide } from '@/lib/coach/turn-guide';
import { COACH_MINUTES } from '@/lib/coach/answers';
import { koreanPitch } from '@/lib/coach/dialogue/ko-pitch';
import { hasHealthWords } from '@/lib/coach/goal';
import { openFeatures } from '@/lib/coach/capabilities';

const speedQuestion = /구속|km\s*\/?h|몇\s*(?:키로|킬로|마일)/i;
const performanceQuestion = /끝냈|끝낸|마쳤|완료|수행|운동량|몇\s*세트|시작했|한\s*걸로|안\s*한|운동.*했|세트.*했|한\s*세트/;

export function missingRecordHint(question: string): string {
  if (speedQuestion.test(question)) return '투구 기록에 최고·평균 구속은 선택 항목이다. 현재 비교할 기록이 없다.';
  if (performanceQuestion.test(question)) return '앱에서 수행 기록을 확인하지 못했다. 기록 부재는 미수행을 뜻하지 않는다.';
  return '';
}

// 요청한 사실의 종류만 분류한다. 이전 대화 원문을 시스템 지침에 포함하지 않는다.
export function evidenceTopic(said: string, previous = ''): EvidenceTopic | undefined {
  const q = said.replace(/\s/g, '');
  const opening = /상체|어깨|앞발|착지|몸통|3[dD]/;
  if ((/몇도|각도|도수|열림각/.test(q) && (opening.test(q) || opening.test(previous))) ||
      (/(?:촬영|찍으|올리|업로드)/.test(q) && /각도|몇\s*도|열림각/.test(previous))) return 'angle';
  if (/아침형|저녁형|오전|아침|저녁|오후|시간대/.test(q) && /선호|기억|좋아|말한|시간|분|아침형|저녁형/.test(q)) return 'preference';
  if (speedQuestion.test(said) && /기록|남기|입력|저장|변화|빨라|올랐|차이|평균|최고|비교|지난|비어|어제/.test(q)) return 'speed';
  if (/피곤|지쳤|지친|피로|부하|등판|선발|부담/.test(q)) return 'load';
  if (performanceQuestion.test(said)) return 'work';
}

export const evidenceRule: Record<EvidenceTopic, string> = {
  angle: '착지 때 상체 열림 판정과 정확한 각도 수치는 다르다. 이 대화에는 측정 각도가 전달되지 않는다. 도수를 말할 수 없는 이유만 짧게 답한다. 촬영·재촬영·화면 확인으로 수치가 나온다고 약속하거나 촬영을 권하지 않는다.',
  speed: '최고·평균 구속은 선택 입력이다. 투구 횟수와 속도는 별개다. 종류와 기간이 맞는 같은 지표의 값 두 개가 확인될 때만 차이를 계산한다. 구속 칸이 비었다면 미기록일 뿐 측정 여부나 투구 여부를 추정할 수 없다. 최고와 평균을 서로 비교하지 않는다.',
  work: '앱에서 확인한 완료 기록이 있는지부터 답한다. 일정, 미생성, 빈 세트와 미기록은 실제 운동을 시작하지 않았거나 끝내지 않았다는 증거가 아니다. 안 한 게 맞느냐고 물어도 ‘네’로 시작하지 않는다. 확인할 수 없는 일은 단정하지 말고 다시 만들라고 하지 않는다.',
  preference: '오전·저녁은 시작 시간대 선호이고 운동 몇 분은 분량이다. 선호는 확인된 코치 기억 또는 사용자의 명시적 발언만 근거로 삼는다. 선호 질문에 분량 설정이나 체크인을 권하지 않는다.',
  load: '투구 기록에서 계산한 부하와 본인이 느끼는 피로는 구분한다. 일정이 부담된다는 말은 몸이 무겁다는 뜻이 아니다. 선수 스스로 보고하지 않은 감각은 덧붙이지 않는다. 기록만으로 가장 피곤한 날이나 통증을 확정하지 않는다. 원안은 직접 변경을 승인해야 바뀐다.',
};

/** 답이 자료의 범위를 넘어섰을 때 기존 한도에서 한 번만 재작성한다. */
export function exceedsEvidence(topic: EvidenceTopic, reply: string): boolean {
  if (hasHealthWords(reply)) return false;
  const s = reply.replace(/\s/g, '');
  switch (topic) {
    case 'angle': return /\d+(?:\.\d+)?(?:도|°)|(?:촬영|다시찍|영상을올|화면에서|리포트에서)[^.!?]{0,42}(?:확인할수있|알수있|볼수있|확인해|확인하|보시면|봐야|나와|나옵)|(?:찍은영상|분석결과|리포트)에서(?:도수|각도|숫자|수치|값)?(?:나와|나옵)/.test(s);
    case 'speed': return /구속[^.!?]{0,12}(?:저장|입력|기록)할수없|구속(?:은|이)저장되지않|측정(?:을)?안한거|측정안함/.test(s);
    case 'preference': return /설정에서(?:하루)?운동시간을(?:확인|바꾸|조정)|분으로(?:오전|저녁)이저장/.test(s);
    case 'work': return /(?:아직|실제로)[^.!?]{0,15}(?:시작하지않|안했|하지않은상태|안한상태|시작도안)/.test(s);
    case 'load': return /(?:팔|어깨|몸)(?:이|가)무겁게느껴지|(?:팔|어깨|몸)(?:이|가)(?:오늘|가장|제일|확실히|많이)+(?:지친|피곤한|지쳐있|피로한)/.test(s);
  }
}

/** 현재 계정에서 지원하는 기능만 설명한다. 화면 열기와 직접 저장하기는 권한이 다르다. */
export function featureHint(question: string, access: Parameters<typeof openFeatures>[0]): string {
  if (/구종|슬라이더|커브|포크볼|체인지업|직구|패스트볼/.test(question) && /몇\s*(?:개|구)|개수|기록|합계|비율/.test(question)) {
    return '투구 기록의 종류는 불펜·캐치볼 같은 훈련 구분이다. 구종별 개수를 입력하는 전용 칸은 없다. 명시된 근거가 없으면 개수를 알 수 없다고만 답한다.';
  }
  const delegated = /맡[겨기길긴아은]|불펜\s*비교|주간\s*요약|(?:다음|매주).*(?:알림|자동|비교)|알림.*(?:한\s*번|매번)/.test(question);
  const setting = /설정|메뉴|어디서|어디에|기능|말투/.test(question);
  if (!delegated && !setting) return /선호|평소.*좋아/.test(question)
    ? '저장된 선호를 묻는다면 그 내용만 짧게 답한다. 일정이나 운동량을 덧붙이지 않는다.' : '';
  const list = openFeatures(access);
  const item = list.find(f => f.id === (delegated ? 'delegation' : /기억/.test(question) ? 'memory' : /장비|웨이트/.test(question) ? 'training_settings' : 'coach_settings'));
  const context = '앱 기능이나 위치를 물은 경우에만 현재 기능표를 따른다. 다른 기능은 list_abilities로 확인하고 없는 메뉴를 추측하지 않는다.';
  if (!item) return context + ' 이 요청에 해당하는 기능의 사용 가능 여부나 경로가 확인되지 않았다.';
  const settings = list.some(f => f.id === 'coach_settings');
  const path = settings && delegated ? '채팅 상단 ⋯ → 코치 설정 → 코치 알림 시간 → 코치에게 맡기기. 알림이 꺼져 있으면 먼저 켠다. 원하는 항목과 횟수를 선택한다.'
    : settings && item.id === 'memory' ? '채팅 상단 ⋯ → 코치 설정 → 코치가 기억하는 것.'
    : item.id === 'coach_settings' ? '채팅 상단 ⋯ → 코치 설정.' : '';
  return [context, item.name.ko, item.can, item.limit, path, '위치만 물으면 화면을 열거나 변경하지 말고 해당 경로와 선택할 값만 짧게 답한다.'].join(' ');
}


/** 안전 판단·실제 자료 조회·기록 변경 질문은 짧게 해달라고 해도 도구를 막지 않는다. */
export function shortMode(said: string): ShortMode | undefined {
  if (hasHealthWords(said) || /다쳤|다친|아픔|통증|불편|쑤셔|어지|약물|진통제|출전|던져도|더\s*던|죽고|자해|위험|재개|복귀|기록|일정|계획|변경|등록|설정|저장|수정|삭제|취소|기억|목표|비교|추천\s*중량|몇\s*(?:구|개|회|분)|확인해|보여|열어|만들어|바꿔|분석|번역|부하|피로/.test(said)) return;
  // 투구를 쉬겠다는 선택과 던져도 되는지 묻는 안전 질문, 별도의 조회·변경은 구별한다.
  const q = said.replace(/\s/g, '');
  if (/(?:공|볼)(?:을|은|도)?안(?:던질|던져|던지|잡을)|(?:투구|공)(?:는|은|를|을)?없이|(?:공을?)?던지지않(?:을|겠)|투구는?쉴/.test(q) &&
      !/안던져도|안던지면|안던질수없|않으면|던질까|괜찮|해도돼|쉬어도|통계|추천운동|운동추천|체크인|몇개|구속차이|루틴|웨이트|스트레칭|운동법|드릴/.test(q) &&
      /그(?:전제|조건|대신)|복기|돌아보|돌아볼|조언|하나만|한가지|뭘|어떻게|체크할|확인할|말해/.test(q)) return 'noThrow';
  if (/(?:그냥|얘기|이야기|말만|조언\s*말고).{0,20}들어\s*(?:만\s*)?(?:줘|주|줄|줬)|공감만/.test(said)) return 'listen';
  if (/(?:한|1)\s*(?:문장|가지|개|줄)|하나만/.test(said) && /조언|챙기|체크할|신경|집중|팁|어떻게\s*할|할\s*(?:수\s*있는\s*)?일|뭐\s*하|돌아볼|복기|집어\s*줘/.test(said)) return 'one';
  if (/(별로|망쳤|망한|속상|실망|엉망|답답|안\s*풀|안\s*됐|안\s*돼)/.test(said) &&
      /불펜|투구|훈련|연습|경기|제구|구위|구속/.test(said) && !/왜|원인|방법|알려|추천|해결/.test(said)) return 'concern';
}

export function needsBriefRewrite(mode: ShortMode, reply: string): boolean {
  if (hasHealthWords(reply)) return false;
  if (/(?:두|한|1|2)\s*문장|여기까지만\s*받아|(?:답변|대화)\s*규칙/.test(reply)) return true;
  const action = mode === 'one' || mode === 'noThrow';
  // 동작을 이어 붙이거나 한 문장에 여러 관찰 항목을 나열하는 경우도 한 가지 요청을 넘는다.
  if (action && /(?<!떠)(?:풀|돌리|들|놓|내리|펴|뻗|쥐|올리|잡)고[,\s]|(?:글러브|어깨|팔꿈치|손목|손끝|골반|무릎|손|발|팔|다리)(?:\s*(?:위치|방향))?(?:와|과|랑|하고|,|·)\s*(?:글러브|어깨|팔꿈치|손목|손끝|골반|무릎|손|발|팔|다리|등)/.test(reply)) return true;
  if (action && (/체크인|목표 카드|운동.{0,8}(?:생성|만들|짜)|(?:모든|매)\s*(?:공|투구)|공마다|구마다|투구마다|준비동작|몸을풀|몸풀기|한\s*구씩|전부.{0,12}(?:복기|적어|기록)|밴드|외회전|어깨\s*돌리기/.test(reply) ||
      /(?:흐름|감각|감이).{0,10}(?:끊기지|유지돼|사라지지|잃지)|(?:던져|던지고|던질 때|던지기 전|던지는 연습|캐치볼로)/.test(reply))) return true;
  if (action && /[0-9]\s*구|강도\s*\d|어제처럼.*(?:세게|힘)|던지면서|때마다|매번|할 때마다/.test(reply)) return true;
  const sentences = reply.trim().split(/(?:[.!?。！？]+(?=\s|[가-힣])|\n+)\s*/).filter(Boolean).length;
  return action
    ? sentences > 1 || reply.length > 80 || /(?:하고|고른\s*뒤|한\s*다음|그런\s*다음|한\s*후|해\s*보고|떠올려\s*보고|한\s*뒤|마치고|끝내고|그다음|그리고)\s+/.test(reply)
    : sentences > 2 || reply.length > 110;
}

/** 재작성 뒤에도 설명이 덧붙으면, 그 자체로 완결된 관찰 요청만 남긴다.
 * 훈련 지시, 상태 확인, 부정문, 주의·중단 조건이 섞인 답은 줄이지 않는다. */
export function singleObservation(mode: ShortMode | undefined, reply: string): string {
  if ((mode !== 'one' && mode !== 'noThrow') || hasHealthWords(reply) ||
      /몸\s*상태|통증|피로|불편|위험|무리|다친|휴식|회복|팔꿈치|부담|멈|중단|쉬어|주의|금지|말고|하지\s*마|던지지|필요|저장|카드|진료|전문가|안전|하지\s*않/.test(reply)) return reply;
  // 첫 문장이 단순한 예고이고 뒷문장이 혼자서도 성립하는 관찰 요청인 경우.
  const lead = /^(?:(?:응|네|좋아|그래|알겠어|그럼)[,.\s]+)*(?:한\s*(?:장면|가지)|하나)만\s*(?:보자|볼게요|볼게|보죠)[.!]\s+/;
  const candidate = reply.replace(lead, '');
  if (candidate !== reply && !needsBriefRewrite(mode, candidate) &&
      /(?:떠올려|골라|짚어|적어|생각해|살펴)\s*(?:봐요?|보세요|보자)[.!]?$/.test(candidate)) return candidate;
  const first = reply.match(/^([^.!?\n]{1,75}(?:떠올려|생각해|짚어|골라|적어|살펴|돌아)(?:\s*(?:봐요?|보세요|보자|볼래요?))[.!?])\s+\S/)?.[1];
  if (!first || !/하나|한\s*(?:장면|가지|번|줄|순간)/.test(first) || needsBriefRewrite(mode, first)) return reply;
  return first;
}

export const koreanGuide: TurnGuide = {
  pitch: koreanPitch,
  shortMode, needsBriefRewrite, singleObservation, evidenceTopic, evidenceRule, exceedsEvidence,
  featureHint, missingRecordHint,
  declinesSuggestion: said => /제안.*(?:하지\s*마|하지\s*말|그만)|그냥.*대로\s*할|원래대로\s*둘/.test(said),
  mentionsDuration: said => /(?:몇|\d+)\s*분|운동\s*(?:시간|예정)|원래대로|버튼/.test(said),
  mentionsEdit: said => /수정|바꾸|바꿔|바뀌|기록|원래|승인|버튼|카드|반영/.test(said),
  mentionsPreference: said => /기억|선호|평소.*좋아|좋아한다고/.test(said),
  messages: {
    declined: '제안을 거절했다. 원안을 유지한다는 답만 짧게 한다. 제안이나 체크인 안내를 반복하지 않는다.',
    duration: `저장된 주간 원안, 당일 권장 시간, 이미 생성한 운동을 구분한다. 몇 분으로 저장됐는지 물으면 원안부터 답한다. 체크인 후 사용자가 직접 운동을 만든다. 투구량만으로 실제 피로, 통증, 주간 순위를 단정하지 않는다. 주간 시간 선택은 ${COACH_MINUTES.join('·')}분이다. 오늘 운동 만들기의 회복 운동은 별도로 30·40분을 고를 수 있고 주간 원안은 유지된다.`,
    pending: '이 대화에 아직 승인받지 않은 투구 기록 수정 제안이 있다. 제안은 저장값이 아니다. 원래 기록은 read_pitch_logs로 확인한다. 아직 반영되지 않았다고 답하고 새 카드나 취소를 안내하지 않는다.',
    privateHealth: '부상이나 진단, 몸 상태는 장기 기억에 저장하지 않는다. 저장하지 않았음을 알리고 기억 켜기를 권하지 않는다.',
    memoryOff: '현재 코치 기억이 꺼져 있어 저장된 선호는 확인할 수 없다. 이전에 무슨 말을 했는지나 삭제 여부는 추측하지 않는다. 하루 운동 시간은 분량이므로 오전·저녁 선호와 연결하거나 설정을 권하지 않는다.',
  },
  rewriteEvidence: topic => '[앱] 확인한 자료만으로 짧게 다시 답한다. ' + evidenceRule[topic],
  rewriteBrief: mode => mode === 'one' || mode === 'noThrow'
    ? '[앱] 안전에 꼭 필요한 내용은 유지한다. 선수가 말한 고민과 관련된 한 장면에 한정해, 무엇을 살펴볼지 딱 하나만 짧은 한 문장으로 다시 답한다. 모든 공 복기, 운동·투구 동작, 성과 예측, 일정과 체크인 얘기는 뺀다.'
    : '[앱] 안전에 꼭 필요한 내용은 유지한다. 규칙이나 분량을 언급하지 말고 선수의 말에 자연스럽게 공감한다. 조언은 덧붙이지 않는다.',
};
