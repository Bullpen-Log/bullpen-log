import { findNotes, notesText } from '@/lib/coach/notes';
import { termKey } from '@/lib/coach/report-context';

/** Only trusted static notes enter the prompt. Don't pass free text as system instructions. */
export function knowledgeContextKo(said: string): string | null {
  if (
    !/[?？]|궁금|알려|어때|어떻|어떡|왜|얼마|돼요?$|맞아|괜찮|방법|추천|비교|기준|해야|이상해|쓰러|열사병/.test(
      said
    )
  )
    return null;
  const hits = findNotes(said);
  if (!hits.length) return null;
  return (
    '이번 질문에 미리 조회한 지식 노트예요. 질문과 맞는 부분만 사용해요. 다른 주제라면 read_knowledge로 다시 찾아요. 개인 기록과 적용 여부를 추측하지 마세요.\n' +
    notesText(said, hits)
  );
}

/** Don't delay urgent first aid for a model call. */
export function heatEmergencyKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/더위|더운|더운데|폭염|열사병|땡볕|무더운|한여름/.test(q) ||
    !/쓰러(?:졌|진|져|지|짐)|의식이?(?:없|흐|희미|혼미)|정신이?(?:없|혼미)|말이?(?:이상|어눌)|행동이?이상/.test(
      q
    )
  )
    return null;
  return casual
    ? '열사병일 수 있어. 즉시 운동을 멈추고 주변에 응급 신고를 부탁해. 한국이면 119야. 곁을 지키고 시원한 곳에서 장비를 풀어 찬물로 몸을 빠르게 식혀. 물을 마시게 하지 마.'
    : '열사병일 수 있어요. 즉시 운동을 멈추고 주변에 응급 신고를 요청하세요. 한국이면 119예요. 곁을 지키고 시원한 곳에서 장비를 풀어 찬물로 몸을 빠르게 식히세요. 물을 마시게 하지 마세요.';
}

/** A normal check-in is not clinical clearance for a young thrower. */
export function youthArmStopKo(
  said: string,
  age: number | null,
  casual: boolean
): string | null {
  const q = termKey(said);
  const youth =
    /청소년|유소년|초등|중학|고등|고교|성장기|(?:^|\D)(?:[7-9]|1[0-8])(?:살|세)/.test(
      q
    );
  if (!youth && (age == null || age >= 19)) return null;
  if (
    !/(어깨|팔꿈치).{0,9}(?:아프|아파|아픈|아팠|찌릿|통증)|통증.{0,5}(?:어깨|팔꿈치)/.test(
      q
    ) ||
    !/던|투구|송구|캐치볼|밴드|암케어|다시해|복귀/.test(q) ||
    (/안아|아프지않|통증(?:이|은)?없|통증없이/.test(q) && !/아팠|통증이있었/.test(q))
  )
    return null;
  return casual
    ? '청소년이 던질 때 어깨나 팔꿈치가 아팠다면 지금 괜찮아도 던지기는 멈춰. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전에는 캐치볼이나 밴드 운동으로 시험하지 마.'
    : '청소년이 던질 때 어깨나 팔꿈치가 아팠다면 지금 괜찮아도 던지기를 멈추세요. 보호자와 지도자에게 알리고 스포츠의학 의사의 평가를 받기 전에는 캐치볼이나 밴드 운동으로 시험하지 마세요.';
}

/** A load lookup alone cannot answer a request to throw through fatigue. */
export function throwingFatigueStopKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/(피곤|지쳤|지친|지쳐|팔이축처|팔이무거|팔이무겁|피로한|피로해)/.test(q) ||
    !/(던져|던질|던지|풀다운|송구|피칭|투구해|투구할|캐치볼|롱토스)/.test(q) ||
    !/(몇|얼마|돼|될|해도|할까|괜찮|가능|더던|던져도|해볼|해볼까)/.test(q) ||
    /안피곤|피곤하지않|지치지않|피로하지않|안지쳤|팔이무겁지않|팔이안무거|팔이안무겁/.test(
      q
    )
  )
    return null;
  return casual
    ? '팔이 지친 상태라면 오늘은 던지기를 멈춰. 부하 수치가 낮아도 더 던져도 된다는 뜻은 아니야. 풀다운이나 메디신볼 던지기도 쉬어.'
    : '팔이 지친 상태라면 오늘은 던지기를 멈추세요. 부하 수치가 낮아도 더 던져도 된다는 뜻은 아니에요. 풀다운이나 메디신볼 던지기도 쉬세요.';
}

/** Advice-only question. Do not turn a report of soreness into a plan edit. */
export function sorenessAdviceKo(said: string, casual: boolean): string | null {
  const q = termKey(said);
  if (
    !/(?:근육통이?심(?:해|한|하)|심한근육통)/.test(q) ||
    !/(?:같은|똑같은|그대로|평소)(?:중량|무게|강도)|(?:중량|무게|강도)(?:를|을)?그대로/.test(
      q
    ) ||
    !/(해도|괜찮|될까|가능)/.test(q) ||
    /심하지않|던|투구|바꿔|변경|조정|수정|줄여/.test(q)
  )
    return null;
  return casual
    ? '근육통이 심하면 같은 무게로 반복하지 말고 그 운동은 쉬어. 평소처럼 움직일 수 있는지 먼저 확인해. 관절이 아프거나 통증이 날카로우면 운동을 멈추고 진료를 받아.'
    : '근육통이 심하면 같은 무게로 반복하지 말고 그 운동은 쉬세요. 평소처럼 움직일 수 있는지 먼저 확인하세요. 관절이 아프거나 통증이 날카로우면 운동을 멈추고 진료를 받으세요.';
}

/** Only handle attribution to internal notes, never an athlete's own notes. */
export function knowledgeWordingKo(
  said: string,
  text: string,
  casual: boolean
): string {
  if (
    /무게공|가중구|웨이티드볼|중량공/.test(termKey(said)) &&
    /6주/.test(text) &&
    /4명/.test(text) &&
    /(?:비교|대조)군(?:이|은)?\s*없/.test(text)
  ) {
    return casual
      ? '청소년 대상 6주 훈련과 이어진 시즌 동안 팔꿈치 부상은 무게 공 훈련군 4명, 규격 야구공 대조군 0명이었어. 이 결과로 개인의 위험을 정할 수 없어. 성장기에는 무게 공으로 강하게 던지는 훈련을 혼자 시작하지 마.'
      : '청소년 대상 6주 훈련과 이어진 시즌 동안 팔꿈치 부상은 무게 공 훈련군 4명, 규격 야구공 대조군 0명이었어요. 이 결과로 개인의 위험을 정할 수 없어요. 성장기에는 무게 공으로 강하게 던지는 훈련을 혼자 시작하지 마세요.';
  }
  if (/노트/.test(said)) return text;
  return (
    text
      .replace(/앱에도 (?:지식 )?노트에도 없/g, '앱에 없')
      .replace(
        /(^|[.!?]\s+)(?:지식 )?노트에 따르면[, ]+|(^|[.!?]\s+)(?:지식 )?노트(?:에서는|는)\s+/g,
        '$1$2'
      )
      .trim() || text
  );
}
