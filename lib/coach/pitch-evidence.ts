import { FAULT_TEXT, REPORT_ELEMENT_LABEL, type ElementName, type ReportItem } from '@/lib/pitch-3d/v2/report';
import { termKey } from '@/lib/coach/report-context';

export type PitchEvidence = {
  day: string | null;
  shot: boolean;
  items: Pick<ReportItem, 'element' | 'status' | 'measurement' | 'prescriptionEligible' | 'fault'>[];
};
type Read = { element: ElementName } | { clarify: 'feel' | 'which' | 'record' | 'angle' | 'timing' };

export function openingCue(q: string) {
  return (
    /(?:앞쪽어깨|앞어깨|어깨선?|상체|윗몸통|몸통|몸)(?:이|가|는|은|부터)?(?:너무|벌써|이미|먼저|빨리|일찍|일찌감치|조기에|착지전에|착지때|앞발닿기전에){0,3}열(?:려|림|리|렸|린)/.test(
      q
    ) ||
    /(?:앞어깨|상체|몸통)(?:가|이)?(?:너무)?(?:먼저|빨리|일찍)돌/.test(q) ||
    /조기열림|착지(?:시|때)?상체열림/.test(q)
  );
}

// Only narrow, single-purpose reads. Leave pain, changes and comparisons on their existing paths.
export function pitchRead(text: string, selected = false): Read | null {
  const q = termKey(text);
  if (
    !q ||
    /통증|아파|아프|아픈|아팠|아픔|다쳤|다친|욱신|쑤셔|뻐근|저려|찝혀|부상|찌릿|불편|저림|진료|재활|병원|투구수|피로|부하|타격|스윙|스쿼트|프레스|웨이트|골프|드릴|루틴|운동일정|훈련일정|스케줄|교체|추가해|기록해|저장해|기억해|바꿔|만들어|조정해|추천해|화면|열어줘|비교|지난번보다|차이|친구|다른선수|우리팀|동료|팀원|상대투수|프로선수|아들|딸아이|우리애/.test(
      q
    )
  )
    return null;
  if (
    /일반적|보통투수|투수들|무슨뜻|뜻이|뜻좀|정의|뭐야|뭔지|원리|왜중요|이유가뭐|무엇|설명해|어떻게고|어떻게해|교정법|원인|왜그|예방법/.test(
      q
    ) &&
    !/내3d|내리포트|내분석|내판정|리포트에서/.test(q)
  )
    return null;
  if (
    /(?:공|볼)(?:이|가)?(?:오늘|영|잘|통|요즘|너무)*안긁|(?:공|볼)(?:이|가)?긁히지않/.test(q) &&
    !/제구|구속|구위|회전수|무브먼트/.test(q)
  )
    return { clarify: 'feel' };
  const personal =
    selected ||
    /내가|내(?:레그리프트|탑포지션|착지|회전|투구|분석|리포트|영상|기록|판정|동작|폼|3d|몸|어깨|상체|앞|블록|브레이크|골반|드롭|드리프트|팔|손|상하체|분리각|세퍼레이션|릴리스)|나는|저는|난어|제(?:폼|투구|영상|리포트)|리포트에서|3d에서|판정|측정|분석결과|어땠|어때|확인해|봐줘/.test(
      q
    );
  if (/분리각|분리도|세퍼레이션각|힙숄더각/.test(q))
    return personal || /몇도|고쳐|문제|등급|부족/.test(q) ? { clarify: 'angle' } : null;
  if (
    /(?:회전|회선)(?:속도|순서|타이밍)|골반이먼저|(?:앞어깨|어깨|상체|몸통)(?:가|이)?(?:너무)?(?:먼저|빨리|일찍)돌/.test(
      q
    )
  )
    return personal ? { clarify: 'timing' } : null;
  const hit: ElementName[] = [];
  if (openingCue(q)) hit.push('상하체 분리');
  if (
    /앞무릎|앞쪽무릎|앞다리(?:가|의)?(?:브레이크|블록|무너|굽|펴|버티)|브레이크|리드레그블록|디딤(?:발|다리)무릎/.test(
      q
    )
  )
    hit.push('브레이크');
  if (/드리프트|다리들때골반|레그리프트때골반/.test(q)) hit.push('드리프트');
  if (/드롭(?!세트|셋|볼|커브|점프|킥)|내딛을때골반|디딜때골반/.test(q)) hit.push('드롭');
  if (/릴리스(?:때|시)?(?:몸통|상체)기울|몸통기울기/.test(q)) hit.push('몸통 회전');
  if (/착지(?:때|시)?(?:던지는)?손높이|탑포지션/.test(q)) hit.push('스로잉');
  if (!personal && /열려도|열려야|열리면|열렸을때|열려서|열리는이유/.test(q)) return null;
  if (!hit.length || (!personal && !/열려|열렸|열리나|열린다|열리는것같|무너져|무너졌/.test(q))) return null;
  if (/어제|그제|지난|저번|전주|오늘|이번주|[0-9](?:월|일)|첫번째|두번째|이전|요즘|최근몇/.test(q))
    return { clarify: 'record' };
  if (hit.length !== 1) return { clarify: 'which' };
  return { element: hit[0] };
}

export function pitchAnswer(
  read: Read,
  evidence: PitchEvidence | null,
  casual: boolean,
  selected: boolean
): string {
  const say = (plain: string, polite: string) => (casual ? plain : polite);
  if ('clarify' in read) {
    switch (read.clarify) {
      case 'feel':
        return say('구속, 제구, 구위 중 뭐가 평소랑 달랐어?', '구속, 제구, 구위 중 뭐가 평소와 달랐나요?');
      case 'which':
        return say('어떤 동작부터 확인할까?', '어떤 동작부터 확인할까요?');
      case 'record':
        return say(
          '어느 투구인지 확인하려면 그날의 3D 리포트를 골라 줘.',
          '어느 투구인지 확인하려면 그날의 3D 리포트를 골라 주세요.'
        );
      case 'angle':
        return say(
          '상하체 분리각은 등급이나 교정에 쓰지 않아. 착지 때 상체가 열렸는지는 별도로 확인해.',
          '상하체 분리각은 등급이나 교정에 쓰지 않아요. 착지 때 상체가 열렸는지는 별도로 확인해요.'
        );
      case 'timing':
        return say(
          '착지 때 어깨가 얼마나 열렸는지만으로 회전 순서나 속도, 타이밍까지 판단할 수 없어.',
          '착지 때 어깨가 얼마나 열렸는지만으로 회전 순서나 속도, 타이밍까지 판단할 수 없어요.'
        );
    }
  }
  const label = REPORT_ELEMENT_LABEL[read.element];
  if (!evidence)
    return (
      '‘' +
      label +
      '’ 판정을 확인할 수 ' +
      say('없어.', '없어요.') +
      (selected ? '' : say(' 확인할 3D 리포트를 골라 줘.', ' 확인할 3D 리포트를 골라 주세요.'))
    );
  const date = evidence.day ? ' (' + evidence.day + (evidence.shot ? ' 촬영' : ' 업로드') + ')' : '';
  const prefix = (selected ? '선택한' : '최근') + ' 3D 리포트' + date + '\n‘' + label + '’';
  const item = evidence.items.find((i) => i.element === read.element);
  if (!item || item.status === 'unsure' || item.measurement?.quality !== 'sufficient')
    return prefix + ' 항목은 판정이 어려워서 교정이 필요한지 알 수 ' + say('없어.', '없어요.');
  if (
    item.status === 'note' ||
    item.measurement.validation !== 'supported' ||
    item.measurement.applicability !== 'supported'
  )
    return prefix + ' 항목은 참고용이라 교정 근거로 쓰지 ' + say('않아.', '않아요.');
  const level = { improve: '고칠 점', edge: '경계', fair: '보통', good: '좋아요' }[item.status];
  const verdict =
    prefix +
    ' 판정은 ‘' +
    level +
    '’' +
    (level === '고칠 점' || level === '보통' ? say('이야.', '이에요.') : say('야.', '예요.'));
  if (item.status === 'edge')
    return verdict + say(' 이 한 번으로 교정을 결정하긴 어려워.', ' 이 한 번으로 교정을 결정하긴 어려워요.');
  if (item.status !== 'improve' || !item.prescriptionEligible || !item.fault) return verdict;
  const observation = FAULT_TEXT[item.fault];
  return verdict + ' ' + (casual ? observation.replace(/요[.]$/, '.') : observation);
}
