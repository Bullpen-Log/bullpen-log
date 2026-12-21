// Only clean the plan's reason fields. An exercise, drill or player's own
// note may legitimately include "test".
export function planReasons(lines: readonly unknown[]): string[] {
  const placeholders =
    /^(?:test(?:ing)?|테스트(?:용)?|dummy|mock|sample|샘플|tbd|todo|n\/a|null|undefined|미입력|없음|[-—–]+)$/i;
  const valid: string[] = [];
  for (const line of lines) {
    if (typeof line !== 'string') continue;
    const key = line
      .normalize('NFKC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim()
      .replace(/^["'“‘]+|["'”’.,!]+$/g, '')
      .trim();
    if (key && !placeholders.test(key)) valid.push(line.trim());
  }
  return valid.slice(0, 4);
}

export function coachVoiceKo(
  text: string,
  missingLoad: boolean,
  casual: boolean,
  missingReason = false
) {
  // A previous reply in this thread may still quote an old placeholder.
  // Keep the rest of the sentence, including any instructions to stop.
  if (missingReason) {
    text = text
      .replace(
        /(?:앱(?:이 짠|에 적힌)?\s*)?(?:까닭|이유|사유)(?:\s*칸)?(?:은|는|에는|에|:)?\s*(?:앱\s*기록에\s*)?["'“‘](?:test|dummy|sample|테스트|n\/a|tbd)["'”’](?:(?:라고만|로만)\s*(?:적혀|남아)\s*있어서|뿐이라|예요|입니다|야)?/gi,
        (match: string, index: number, whole: string) => {
          const rest = whole.slice(index + match.length);
          if (/있어서|뿐이라/.test(match)) {
            if (/^\s*확인/.test(rest)) return '이유는 기록으로';
            if (/^\s*[^.?!\n]{1,32}(?:까닭|이유|사유)/.test(rest)) return '';
            return '선정 이유가 남아 있지 않아';
          }
          return casual
            ? '선정 이유가 기록되지 않았어'
            : '선정 이유가 기록되지 않았어요';
        }
      )
      .replace(/, {2,}/g, ', ');
  }
  // Strip only attribution to internal notes, keeping advice, caveats and
  // stop instructions in the same sentence.
  const cleaned = text
    .replace(
      /(?:앱|코칭|코치|지식|내부)\s*(?:지식\s*)?노트\s*(?:기준(?:으로는|으론|으로|에선|에서는|상|는)?(?:\s*보면)?|에\s*따르면|에서(?:는)?|상(?:으로)?(?:는)?|를\s*보면)[ \t]*[,，]?[ \t]*/g,
      ''
    )
    .replace(
      /(?:제가\s*가진|내가\s*가진|제|내)\s*(?:지식\s*)?노트(?:에\s*따르면|를\s*보면|에서는)[ \t]*,?[ \t]*/g,
      ''
    );
  if (!missingLoad) return cleaned;
  // A confirmed count of zero pitches is different from a missing load
  // measurement. Only correct assertions of zero load, not negations,
  // thresholds, quoted numbers, or another metric such as pain.
  return cleaned.replace(
    /((?:(?:쌓인|누적|오늘|투구|훈련|운동|최근|이번 주)\s*)*부하(?:량|값|치)?(?:는|가|은|이|도|:)?\s*(?:기록상(?:으로(?:는)?|은)?\s*)?)(?:0(?:\.0+)?(?:점)?|제로)(?:이에요|예요|입니다|이야|야|이다|으로\s*(?:나와요|봐요|봅니다|계산돼요)|인\s*셈이에요)(?=[.!?。,\n]|$)/g,
    (phrase, subject: string, offset: number, whole: string) => {
      const prefix =
        whole
          .slice(0, offset)
          .split(/[.!?。\n]/)
          .at(-1) ?? '';
      if (/예를|예시|가정|만약|지난달|지난주|목표|가령|경우라면|[“「"]/.test(prefix))
        return phrase;
      return (
        subject.replace(/기록상(?:으로(?:는)?|은)?\s*$/, '').trimEnd() +
        ' ' +
        (/기록.{0,15}(?:없|부족|비어)/.test(prefix)
          ? casual
            ? '판단하기 어려워'
            : '판단하기 어려워요'
          : casual
            ? '기록이 부족해 판단하기 어려워'
            : '기록이 부족해 판단하기 어려워요')
      );
    }
  );
}
