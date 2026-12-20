import { hasHealthWords } from '@/lib/coach/goal';
import { openFeatures } from '@/lib/coach/capabilities';

export function missingRecordHint(question: string): string {
  if (/구속|km\s*\/?h|몇\s*키로|몇\s*마일/i.test(question)) {
    return '투구 기록에는 최고·평균 구속이 선택 항목으로 있다. 지금 비교할 측정값이 없다고만 답한다. 구속을 저장할 수 없다고 안내하지 않는다.';
  }
  if (/했|끝냈|완료|수행|시작|운동량|얼마나/.test(question)) {
    return '기록 부재는 미수행을 뜻하지 않는다. 앱 밖에서 시작했는지, 끝냈는지 추정하지 않는다.';
  }
  return '';
}

/** 현재 계정에서 지원하는 기능만 설명한다. 화면 열기와 직접 저장하기는 권한이 다르다. */
export function featureHint(question: string, access: Parameters<typeof openFeatures>[0]): string {
  if (/구종|슬라이더|커브|포크볼|체인지업|직구|패스트볼/.test(question) && /몇|개수|기록|합계|비율/.test(question)) {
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

export type ShortMode = 'listen' | 'one' | 'concern';

/** 안전 판단·실제 자료 조회·기록 변경 질문은 짧게 해달라고 해도 도구를 막지 않는다. */
export function shortMode(said: string): ShortMode | undefined {
  if (hasHealthWords(said) || /다쳤|다친|아픔|통증|불편|쑤셔|어지|약물|진통제|출전|던져도|더\s*던|죽고|자해|위험|재개|복귀|기록|일정|계획|변경|등록|설정|저장|수정|삭제|취소|기억|목표|비교|추천\s*중량|몇\s*(?:구|개|회|분)|확인해|보여|열어|만들어|바꿔|분석|번역|부하|피로/.test(said)) return;
  if (/(?:그냥|얘기|이야기|말만|조언\s*말고).{0,20}들어\s*(?:만\s*)?(?:줘|주|줄|줬)|공감만/.test(said)) return 'listen';
  if (/(?:한|1)\s*(?:문장|가지|개|줄)|하나만/.test(said) && /조언|챙기|체크할|신경|집중|팁|어떻게\s*할|할\s*일|뭐\s*하/.test(said)) return 'one';
  if (/(별로|망쳤|망한|속상|실망|엉망|답답|안\s*풀|안\s*됐|안\s*돼)/.test(said) &&
      /불펜|투구|훈련|연습|경기|제구|구위|구속/.test(said) && !/왜|원인|방법|알려|추천|해결/.test(said)) return 'concern';
}

export function needsBriefRewrite(mode: ShortMode, reply: string): boolean {
  if (hasHealthWords(reply)) return false;
  if (/(?:두|한|1|2)\s*문장|여기까지만\s*받아|(?:답변|대화)\s*규칙/.test(reply)) return true;
  if (mode === 'one' && /[0-9]\s*구|강도\s*\d|어제처럼.*(?:세게|힘)|던지면서/.test(reply)) return true;
  const sentences = reply.trim().split(/(?:[.!?。！？]+(?=\s|[가-힣])|\n+)\s*/).filter(Boolean).length;
  return mode === 'one'
    ? sentences > 1 || reply.length > 80 || /(?:하고|해\s*보고|떠올려\s*보고|한\s*(?:뒤|다음|후)|마치고|끝내고|그다음|그리고)\s+/.test(reply)
    : sentences > 2 || reply.length > 110;
}
