import type { CoachLocale } from '@/lib/coach/locale';

// Only the explicit 'leave the weekly plan alone' clause is scoped to
// the week. All other no-save and hypothetical checks stay in force.
export function todayOnlyText(s: string) {
  return s.replace(/주간\s*일정[은을]?\s*그대로\s*(?:둬|두고|유지해)/g, '');
}

// undefined means unrelated. null reserves the time request but forbids substituting
// a different edit (including a weekly preset) when the target is uncertain.
export function durationRequest(text: string, base: number, locale: CoachLocale): number | null | undefined {
  let s = text.normalize('NFKC').trim().toLowerCase();
  if (locale === 'ko') {
    if (/알림|예약|약속|회의|식사|출발|취침|기상|투구|불펜|러닝|달리기|암케어|일기|기록해/.test(s))
      return undefined;
    s = todayOnlyText(s)
      .replace(/반\s*시간/g, '30분')
      .replace(/한\s*시간/g, '1시간')
      .replace(
        /(\d+)\s*시간\s*(?:(\d+)\s*분|반)?/g,
        (a, h, m) => Number(h) * 60 + (a.includes('반') ? 30 : Number(m ?? 0)) + '분'
      );
    if (!/\d\s*분/.test(s) || /주간|매주|내일|모레|다음\s*주|요일|이번\s*주/.test(s)) return undefined;
    if (
      /휴식|쉬는|세트\s*사이|타이머|분\s*쉬|워밍업|준비\s*운동|유산소|인터벌|시\s*\d+\s*분|[:.,-]\d+\s*분/.test(
        s
      )
    )
      return /오늘|운동/.test(s) ? null : undefined;
    if (/필요\s*없|바꾸지|하지\s*마/.test(s)) return null;
    if (/(?:^|\s)\d{1,2}시\s*\d+분|(?:\d+\s*분)\s*(?:후|뒤)|(?:\d+분)\s*전/.test(s)) return null;
    if (
      !/바꿔|줄여|늘려|맞춰|조정해|변경해|짜\s*줘|만들어|단축해|수정해|재구성해|해\s*줘|줄이자|늘리자|바꿀래|바꾸고\s*싶|맞추고\s*싶|줄이고\s*싶|늘리고\s*싶/.test(
        s
      )
    )
      return /오늘|운동/.test(s) && /분\s*(?:으로|안에|짜리|만)|그대로|바꾸지/.test(s) ? null : undefined;
    if (/그대로\s*(?:둬|놔)|어제|지난|말고|(?:빼|추가|교체)고/.test(s)) return null;
    const changes = [
      ...s.matchAll(
        /(\d+)\s*분(?:만|을)?\s*(?:더\s*)?(줄여|늘려|단축해|줄이자|늘리자|줄이고\s*싶|늘리고\s*싶)/g
      ),
    ];
    if (changes.length) {
      const [, n, verb] = changes[0];
      if (!base || changes.length !== 1 || !Number(n) || (!verb.startsWith('늘') && Number(n) >= base))
        return null;
      const other = s.replace(changes[0][0], '');
      if ([...other.matchAll(/(\d+)\s*분/g)].some((m) => Number(m[1]) !== base)) return null;
      return base + (verb.startsWith('늘') ? 1 : -1) * Number(n);
    }
    if (/(\d+)\s*분\s*(?:이상|넘게|정도\s*더)|(?:\d+)\s*분\s*더\s*늘/.test(s)) return null;
    const nums = [...s.matchAll(/(\d+)\s*분/g)];
    if (nums.length === 1) {
      if (/분\s*(?:간|동안)?\s*(?:했|한 |뛰|지났|남았는데.*(?:추가|더))/.test(s)) return null;
      return Number(nums[0][1]);
    }
    if (
      nums.length === 2 &&
      Number(nums[0][1]) === base &&
      /분(?:으로\s*(?:만들|잡|짜)|에서|짜리|인데)/.test(s) &&
      /분\s*(?:으로|에|짜리|만|안에)/.test(s.slice(nums[1].index))
    )
      return Number(nums[1][1]);
    return null;
  }
  if (locale === 'en') {
    if (!/\b(?:workout|session|training)\b/.test(s) || /\b(?:week|tomorrow|rest|break|warmup)\b/.test(s))
      return undefined;
    const matches = [...s.matchAll(/(\d+)[ -]*(?:minutes?|mins?)\b/g)];
    if (!matches.length) return undefined;
    if (
      matches.length !== 1 ||
      !/\b(?:fit|change|shorten|cut|adjust|make|extend|reduce|trim)\b/.test(s) ||
      /not|n['’]t|yesterday|[.-]\d/.test(s)
    )
      return null;
    const n = Number(matches[0][1]);
    return /\bby\s+\d/.test(s)
      ? base
        ? base + (/extend/.test(s) ? n : -n)
        : null
      : /\bto\s+\d|make|fit/.test(s)
        ? n
        : null;
  }
  if (!/\d+\s*分/.test(s) || /休憩|明日|毎週|来週/.test(s)) return undefined;
  if (/しない|昨日|ないで|[.-]\d/.test(s) || (s.match(/\d+\s*分/g) ?? []).length !== 1) return null;
  const m = s.match(/(\d+)\s*分(?:以内)?に.*(?:して|変えて|短く|変更|収めて|調整)/);
  return m ? Number(m[1]) : null;
}

// Echo verified results only. A tool may be rejected, or the final card dropped.
export function durationNoticeKo(
  built: { card?: { title: string }; minutes?: number; refuse?: string },
  cards: readonly { tool: string; title: string }[],
  casual: boolean
) {
  if (
    built.card &&
    built.minutes &&
    cards.some((c) => c.tool === 'change_today' && c.title === built.card?.title)
  ) {
    return casual
      ? '이렇게 하면 약 ' + built.minutes + '분 걸려. 아래 카드를 누르면 오늘 운동만 바뀌어.'
      : '이렇게 하면 약 ' + built.minutes + '분 걸려요. 아래 카드를 누르면 오늘 운동만 바뀌어요.';
  }
  if (!built.refuse || cards.length) return null;
  return casual
    ? built.refuse
        .replace(/필요해요/g, '필요해')
        .replace(/그대로예요/g, '그대로야')
        .replace(/분이에요/g, '분이야')
        .replace(/없어요/g, '없어')
        .replace(/어려워요/g, '어려워')
        .replace(/걸려요/g, '걸려')
        .replace(/주세요/g, '줘')
    : built.refuse;
}
