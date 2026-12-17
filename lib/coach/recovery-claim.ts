import type { CoachLocale } from './locale';
import type { Speech } from './style';

// 일정 간격과 회복 여부는 별개다. 모델이 지침을 놓쳐도 확언을 그대로 저장하지 않는다.
const claims = [
  /회복(?:하기|에|하기에|할시간[은이]?|기간[은이]?|하는데[는]?|[이은]?)충분(?:해|합|하[다니고]|할거|했)/,
  /회복(?:이|은)?(?:됐|되었|됩니|돼(?:요|[.!,。]|$)|될거|[할될]수있|했[어습다]|완료)|(?:일|하루|이틀|사흘|내일)이?면다나을거/,
  /(?:enough|plentyof|sufficient)(?:time|days?|rest)?(?:for|to)(?:afull|full|fully)?recover/,
  /you(?:'ll|will|are|'re|have|'ve)(?:be)?(?:fully|completely)?recover(?:ed|by|in|[.!])|recoveryisguaranteed/,
  /回復(?:でき(?:ます|る)|します|しました|するよ|しています|したよ|は確実|に十分)|完全に回復した/,
];

const uncertainty = [
  /회복(?:됐|되었)(?:는지|을때|다면|다고(?:단정|볼수없))|장담할수없|충분하지않|확실하지않/,
  /(?:cannot|can't)(?:tell|say)|doesn'tmean|notenough|isn'tenough/,
  /とは限ら|とは言え|とは言い切れ|か分かりません/,
];

function assertsRecovery(sentence: string) {
  const compact = sentence.normalize('NFKC').toLowerCase().replace(/[\s*_]/gu, '').replace(/’/g, "'");
  return claims.some((pattern) => pattern.test(compact)) && !uncertainty.some((pattern) => pattern.test(compact));
}

export function guardRecovery(reply: string, locale: CoachLocale, speech: Speech = 'polite'): string {
  const caution = {
    ko: speech === 'casual' ? '지금 기록만으론 회복 여부를 단정할 수 없어.' : '지금 기록만으로는 회복 여부를 단정할 수 없습니다.',
    en: 'These records alone cannot confirm recovery.',
    ja: speech === 'casual' ? '今の記録だけでは回復したかは分からないよ。' : '今の記録だけでは回復したかは分かりません。',
  };
  return reply.replace(/[^.!?。！？\n]+[.!?。！？]*/gu, (sentence) => {
    // 휴식일에 몰아서 운동한 결과까지 확정하는 말은 가능성으로 한정한다.
    const overwork = /쉬는 날|휴식일|회복|몰아|두 배/.test(sentence);
    const predictsCollapse = /(?:몸|팔|어깨|컨디션)[이가은는]?\s*(?:먼저|바로|결국)?\s*(?:무너져|망가져|무너집니다|망가집니다)[.!]?$/.test(sentence);
    const predictsFailure =
        /다음\s*(훈련|운동)[도을를]?\s*(제대로\s*)?못\s*(채워|해|합니다|채웁니다)[.!]?$/.test(sentence);
    if (locale === 'ko' && overwork && (predictsCollapse || predictsFailure)) {
      const risk = speech === 'casual' ? '다음 훈련에 부담이 될 수 있어.' : '다음 훈련에 부담이 될 수 있습니다.';
      return sentence.slice(0, sentence.length - sentence.trimStart().length) + risk;
    }
    if (!assertsRecovery(sentence)) return sentence;
    const comma = sentence.lastIndexOf(',');
    const start = sentence.slice(0, comma);
    if (comma > 0 && !assertsRecovery(start) && assertsRecovery(sentence.slice(comma + 1)) && /[해어아다요]$/.test(start)) {
      return start + '. ' + caution[locale];
    }
    return sentence.slice(0, sentence.length - sentence.trimStart().length) + caution[locale];
  });
}
