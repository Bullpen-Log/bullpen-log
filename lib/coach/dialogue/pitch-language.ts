import type { Speech } from '@/lib/coach/style';
import type { CoachLocale } from '@/lib/coach/locale';
import type { PitchVerdict } from '@/lib/coach/dialogue/pitch-count';

/**
 * 공 수 안전장치의 문장 판정(2026-12-10 · 12-11 재검증 반영) — 같은 뜻이면 존댓말 · 반말이 같은 판정을 받는다(예전 식은 존댓말 끝만 알아 반말로 넘긴
 * 공 수가 그냥 지나갔다). 한 문장을 쉼표 마디로 나눠(닫는 따옴표 앞 쉼표는 가르지 않음) 권하는 말이 든 마디마다 오늘의 권하기인지 본다.
 * - 권하는 끝(던져요 · 던지세요 · 던져 줘 · 던지자 · 던질까 · 던지시죠 · 던져도 …)은 지금 · 앞으로의 말이다. 끝을 보는 꼴은 문장 끝(또는 끝 부호 앞)일 때만 본다 —
 *   '던지자마자' · '던지자, 찌릿했군요' · '던질까, 쉴까' · '던져 볼까 했는데' · "'60구 던질까?' 싶을 만큼"처럼 되짚는 말은 권하기가 아니다.
 *   '던져,'는 그 마디에 지난 때(어제 · 지난 …)가 없을 때만 권하기 — '어제 80구를 던져, 오늘은 …'의 '-어,'는 이음말이다.
 *   '던지죠 · 던지지'는 오늘을 말한 마디에서만 권하기 — '프로 선발은 보통 100구를 던지죠'는 지식 답이다.
 * - '던지기' · '정도로' · '까지만' · '추천'은 지난 기록에도 나온다 — 그 마디가 지난 꼴로 끝나면(했어(요) · 였어(요) · 했고 · 했는데 …) 지난 기록이다.
 *   단 정하는 말('던지기로 했어' · '결정했어' · '된다고 했어' · '목표는 …였어' · '던질 수 있는 건 …였어')은 오늘이 아닌 날(어제 · 지난 · 저번 · 아까 ·
 *   12월 10일 · 수요일 · 다음 등판 …)을 밝히고 오늘을 말하지 않을 때만 지난 일이다. 묻는 말(…했어?)도 오늘이 아닌 날을 밝힐 때만.
 * - 던졌 · 남겼은 늘 지난 일이다(한 마디 안에 오늘 권하기가 섞이면 놓친다 — 예전 식과 같다, 쉼표로 가르면 본다).
 * - 공 수는 오늘의 권하기 마디의 것만 센다(그 마디에 수가 없으면 지난 일이 아닌 모든 마디). '오늘은 20구 던져요, 60구는 무리예요'의 60은 권하기가 아니다.
 */
const CLOSE_Q = `['"’”」』]`;
/** 문장 끝 — 끝 부호(. ! ? ~ …) 앞이거나 문장 끝. 끝 부호 바로 뒤에 닫는 따옴표가 오면 되짚는 말이라 끝이 아니다. 쉼표는 끝이 아니다 */
const END = String.raw`(?=\s*[.!?~…](?!\s*${CLOSE_Q})|\s*$)`;
/** 지금 · 앞으로 하라는 꼴 — 늘 오늘의 권하기로 본다 */
const ORDER_RE = new RegExp(
  [
    '던져(?:요|라|도)',
    '던지(?:세요|십시오|시죠|시지요)',
    String.raw`던져\s*(?:주세요|주십시오|주실래요|주시겠어요|보세요|보십시오|보시죠|보자|봐도\s*(?:돼|되|괜찮))`,
    String.raw`던져\s*(?:줘|봐|봐요|줄래|줄래요|볼래|볼래요|볼까|볼까요)${END}`,
    `던지자${END}`,
    `던질(?:래|까)(?:요)?${END}`,
    `던지실(?:래|까)요${END}`,
    `던지시겠어요${END}`,
    `던져${END}`,
  ].join('|'),
  'g'
);
/** 권하는 꼴 뒤에 전하는 말이 붙으면('…던져요"라고' · '던져라고' · '던져도 된다고') 하라는 말이 아니라 전한 말이다 — 정하는 말처럼 날을 보고 가른다 */
const REPORTED_TAIL_RE = new RegExp(`^(?:\\s*${CLOSE_Q})?\\s*(?:이?라고|하고|라는|라며|고\\s|된다고|괜찮다고|좋다고|된다는|괜찮다는)`);
/** 쉼표 앞 '던져,' — 그 마디에 오늘이 아닌 날이 없을 때만 권하기 */
const COMMA_ORDER_RE = new RegExp(String.raw`던져(?=\s*,(?!\s*${CLOSE_Q}))`, 'g');
/** '던지죠 · 던지지(요)' — 오늘을 말한 마디에서만 권하기 */
const TODAY_FORM_RE = new RegExp(`던지(?:죠|지요|지)${END}`, 'g');
/** 지난 기록에도 나오는 권하기 낱말 — 마디가 지난 꼴로 끝나면 지난 기록 */
const SOFT_RE = /던지면|던지는 게|던질 수|던지기|던지(?:라|자)고|추천|정도로|까지만/g;
/** 상한 꼴 — '80구를 넘기지 마' · '80구 넘지 않게' · '80구 이내로'는 80구까지 던져도 된다는 말이다 */
const CEIL_KO_RE = /(?:넘기지|넘지|넘어가지|초과하지)\s*(?:마|말|않)|이내로|이하로|(?:넘게|넘겨서?|초과해서?|이상)\s*(?:던지면|하면|던져서는|던지는\s*건)\s*(?:안\s*(?:돼|되|됩)|곤란|위험)/;
/** 공 수 뒤의 하자는 말 — '오늘은 80구 가자' · '80구까지 채우자' */
const KO_GO_RE = /\d+\s*(?:구|개)\s*(?:까지\s*|(?:으로|로)\s*)?(?:가자|갑시다|가요|가\s*보자|가\s*봐요|가\s*볼까요?|하자|합시다|해\s*보자|해요|채우자|채워요|채워\s*봐요|잡자|잡읍시다|잡아요|잡아|잡을게요|잡을게|잡을까요?|정하자|정해요|정할게요|정합시다|맞추자|맞춰요)/g;
/** 동사 없이 오늘의 공 수만 — '오늘은 80구.' · '오늘 투구는 80구예요' */
const KO_BARE_RE = /^\s*(?:오늘(?:은|도|의)?\s*(?:(?:목표|계획|투구\s*수|공\s*수|투구량|투구|불펜|라이브|경기|캐치볼|피칭)(?:는|은|가|이)?\s*)?[:：]?\s*)?\d+\s*(?:구|개)\s*(?:예요|이에요|입니다|이야|야|요)?\s*[.!~…]*\s*$/;
/** 막는 말 · 조심하라는 말 */
const NEG_KO_RE = /(?:던지|하)지\s*(?:마|말|않)|(?:던지면|하면)\s*안\s*(?:돼|되|됩)|금지|피하(?:세요|자|는\s*게)|피해|무리(?:예요|야|입니다|에요|다|일)|위험해|너무\s*많/;
/** 실제로 던졌거나 남긴 일 — 늘 지난 기록이다 */
const DONE_RE = /던졌|남겼/;
/** 마디 끝의 지난 꼴 — '많이 했어도 오늘 60구 던져'의 '했어도'처럼 끝이 아니면 지난 일이 아니다 */
const PAST_END_RE = /(?:했|였|이었|하셨)(?:어요|어|습니다|습니까|죠|지요|지|다|고|는데|지만|으니까|으니|잖아요|잖아|네요|네|군요|구나|대요|대)$/;
/** 정하는 말 — 끝이 지난 꼴이어도 오늘의 계획일 수 있다(오늘이 아닌 날을 밝힐 때만 지난 일). '목표로' · '목표 구속' · '계획대로'는 정하는 말이 아니다 */
const DECISION_RE =
  /는\s*(?:거|것|건)(?:였|이었)|기로\s*(?:결?정)?(?:했|하셨)|로\s*(?:결?정|정리|조정|설정|합의)(?:했|하셨)|(?:추천|제안|권유|권|계산|판단|결정|조정|정리|설정|생각|약속|합의|이야기|얘기|확인|안내|선택|계획|예상|배정|편성|준비)(?:했|하셨|드렸|해\s*드렸)|[다자라]고\s*(?:했|하셨|말씀|말했|들었|나왔)|(?:수\s*있는|되는|하는|할)\s*(?:건|거|것)|(?:목표|계획)(?:은|는|이|가)\s/;
/** 오늘을 말함 — '이번 주'는 오늘이 아니다 */
const TODAY_RE = /오늘|지금|이따|금일|이번(?!\s*주)/;
/** 지난 날 — 지난 때 · 날짜 · 요일. '등판 2일 전'처럼 앞으로의 일정 앞에 붙은 'N일 전'은 지난 때가 아니다 */
const PAST_DAY_RE =
  /어제|그저께|그제|엊그제|지난|저번|그때|그날|예전|이전|아까|방금|원래|작년|(?<!(?:등판|경기|시합|대회)\s*)(?:며칠|일주일|하루|이틀|사흘|나흘|닷새|엿새|열흘|한\s*(?:주|달)|\d+\s*(?:일|주|달|개월))\s*전|\d{1,2}\s*월\s*\d{1,2}\s*일|[월화수목금토일]요일/;
/** 앞날 — 그 날을 주제로 삼을 때만('내일은' · '다음 등판은'). '내일 등판이라'처럼 까닭으로 든 앞날은 오늘의 계획을 다른 날로 옮기지 않는다 */
const FUTURE_DAY_RE = /(?:내일|모레)(?:은|는|에|엔|에는)|다음\s*(?:번|주|등판|경기|불펜|시합|세션)?\s*(?:은|는|에|엔|에는)/;
/** 근거 · 까닭으로 든 지난 날('지난 기록을 보고' · '어제보다' · '어제 무리해서')은 정한 일의 날이 아니다 */
const BASIS_RE = /(?:어제|그저께|그제|엊그제|지난|저번|예전|이전|작년)[^,]{0,24}?(?:보고|보니|보면|봤을\s*때|참고|바탕|기준|비교|비해|보다|해서|아서|어서|여서|라서|이라서|이라|니까|으니|길래|느라)/g;
/** 정한 일 · 묻는 말의 날이 오늘이 아닌 다른 날인가 */
const datesOtherDay = (c: string) => {
  const t = c.replace(BASIS_RE, '');
  return PAST_DAY_RE.test(t) || FUTURE_DAY_RE.test(t);
};
const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
const tailOf = (t: string) => t.replace(/[\s.!?~…,'"’”」』]+$/u, '');

/** 문장 하나가 오늘 범위(max)를 넘는 공 수를 권하나 */
/*
 * 오늘의 공 수 합(2026-12-11 감사 1 · GPT 검수) — 한 마디에 범위('40 to 80' · '40~60' · 'between' · '사이')가 있으면 위 끝, 아니면 합
 * (아침 35 + 연습 뒤 35). 이어지는 마디는 더하는 말(more · then · 더 · 추가 · さらに · あと)이 있으면 더하고, 아니면 큰 쪽.
 */
const RANGE_RE = /\bbetween\b|\d\s*(?:to|-|–|~|〜)\s*\d|\d\s*(?:球|구|개)?\s*から\s*\d|사이|\d\s*(?:구|개)?\s*에서\s*\d|\d\s*(?:구|개)?\s*부터\s*\d/i;
const ADD_RE = /\b(?:more|another|additional|extra|then|after|later|again|afterwards|plus)\b|더|추가|또|나중에|이어서|그다음|さらに|追加|もう|あと|後で|続けて/i;
const clauseTotal = (text: string, nums: number[]) => (RANGE_RE.test(text) ? Math.max(...nums) : nums.reduce((a, b) => a + b, 0));
const addTotal = (total: number, v: number, add: boolean) => (total > 0 && add ? total + v : Math.max(total, v));
function recommendsOver(sentence: string, max: number): PitchVerdict {
  /* 던졌 · 남겼 뒤에서 마디를 끊는다 — '어제 40구 던졌으니까 오늘은 80구 던져요'의 앞 마디만 지난 일이다(2026-12-11) */
  const s = sentence.replace(EMOJI_RE, '').trimEnd().replace(/((?:던졌|남겼)[가-힣]*)\s+(?=\S)/g, '$1, ');
  const cs: { text: string; start: number; end: number }[] = [];
  let at = 0;
  for (const m of s.matchAll(new RegExp(`,(?!\\s*${CLOSE_Q})`, 'g'))) {
    cs.push({ text: s.slice(at, m.index), start: at, end: m.index });
    at = m.index + 1;
  }
  cs.push({ text: s.slice(at), start: at, end: s.length });
  const last = cs.length - 1;
  const clauseAt = (i: number) => cs.findIndex((c) => i >= c.start && i <= c.end);
  const ownEnd = cs.map((c) => PAST_END_RE.test(tailOf(c.text)));
  const other = cs.map((c) => datesOtherDay(c.text));
  /* '던져,'의 이음말 가르기는 지난 날 낱말이 마디 어디에 있든 본다 — '어제 80구를 던져, 오늘은 …' */
  const pastWord = cs.map((c) => PAST_DAY_RE.test(c.text));
  /* 앞 마디가 오늘을 말하면(지난 꼴 · 다른 날 없이) 뒤 마디도 오늘 이야기다 — '오늘은 컨디션이 좋아서, 지난번처럼 60구까지 던지기로 했어' */
  const today: boolean[] = [];
  let carry = false;
  cs.forEach((c, i) => {
    const t = TODAY_RE.test(c.text);
    today[i] = t || carry;
    if (t && !ownEnd[i] && !other[i]) carry = true;
    else if (other[i] && !t) carry = false;
  });
  const order = cs.map(() => false);
  const soft = cs.map(() => false);
  for (const m of s.matchAll(ORDER_RE)) {
    const i = clauseAt(m.index);
    if (REPORTED_TAIL_RE.test(s.slice(m.index + m[0].length, m.index + m[0].length + 12))) soft[i] = true;
    else order[i] = true;
  }
  for (const m of s.matchAll(COMMA_ORDER_RE)) {
    const i = clauseAt(m.index);
    if (!pastWord[i]) order[i] = true;
  }
  for (const m of s.matchAll(TODAY_FORM_RE)) {
    const i = clauseAt(m.index);
    if (today[i]) order[i] = true;
  }
  for (const m of s.matchAll(SOFT_RE)) soft[clauseAt(m.index)] = true;
  for (const m of s.matchAll(KO_GO_RE)) order[clauseAt(m.index)] = true;
  /* 넘기지 마 · 넘지 않게 · 이내로 · 넘게 던지면 안 돼 — 그 수까지는 된다는 상한 말(권하기의 한 꼴) */
  const ceil = cs.map((c) => CEIL_KO_RE.test(c.text));
  /* 막는 말 · 조심하라는 말('80구는 던지지 마' · '던지면 안 돼' · '무리예요')은 권하기가 아니다 — 상한 꼴이 아니면 */
  const neg = cs.map((c, i) => !ceil[i] && NEG_KO_RE.test(c.text));
  const memo = new Map<number, boolean>();
  /** 그 마디가 오늘의 권하기가 아닌가(지난 기록 · 다른 날의 정한 일) */
  const settled = (i: number): boolean => {
    const known = memo.get(i);
    if (known !== undefined) return known;
    const c = cs[i].text;
    /* 묻는 말도 같다 — 지난 꼴의 물음('60구까지만 했어요?')은 지난 일을 묻고, 정하는 물음('60구 던지기로 했어?')은 날을 본다 */
    const v = DONE_RE.test(c)
      ? true
      : order[i]
        ? false
        : ownEnd[i]
          ? !DECISION_RE.test(c) || (other[i] && !today[i])
          : today[i]
            ? false
            : i !== last && settled(last);
    memo.set(i, v);
    return v;
  };
  const live = cs.map((_, i) => !settled(i));
  const nums = (i: number) => [...cs[i].text.matchAll(PITCH_NUM_RE)].map((m) => Number(m[1]));
  const over = (i: number) => nums(i).some((n) => n > max);
  const asks = cs.map((_, i) => (order[i] || soft[i] || ceil[i]) && live[i] && !neg[i]);
  /* 동사 없이 수만 늘어놓은 마디('오전에 30구, 오후에 40구 던져요'의 앞 마디) — 뒤 권하기에 더한다 */
  const listed = cs.map((c, i) => live[i] && !neg[i] && !asks[i] && /\d+\s*(?:구|개)\s*(?:씩|만|정도|쯤|을|를|은|는)?\s*$/.test(tailOf(c.text)));
  if (asks.some(Boolean)) {
    /* 공 수는 권하기 마디의 것 — 권하기 마디에 수가 없으면 지난 일이 아닌 모든 마디(막는 말 마디는 빼고) */
    const own = cs.flatMap((_, i) => ((asks[i] || listed[i]) && nums(i).length ? [i] : []));
    const from = own.length ? own : cs.flatMap((_, i) => (live[i] && !neg[i] ? [i] : []));
    let total = 0;
    let pending = 0;
    let capOver = false;
    for (const i of from) {
      const v = clauseTotal(cs[i].text, nums(i));
      if (!v) continue;
      if (ceil[i] && !order[i] && !soft[i]) {
        if (v > max) capOver = true;
        continue;
      }
      if (listed[i]) {
        pending += v;
        continue;
      }
      total = addTotal(total, v + pending, pending > 0 || ADD_RE.test(cs[i].text));
      pending = 0;
    }
    total += pending;
    if (total > max) return 'over';
    return capOver ? 'cap' : null;
  }
  /* 동사 없이 오늘의 공 수만 말한 마디('오늘은 80구.') — 권하기로 본다(조심 쪽). 되짚는 말('60구 던지자 팔꿈치가 아팠다니')은 동사가 있어 여기 오지 않는다 */
  return cs.some((c, i) => live[i] && KO_BARE_RE.test(c.text) && over(i)) ? 'over' : null;
}
/** 공 수 — 'N구 · N개'. '개월 · 구간 · 구속'은 공 수가 아니다 */
const PITCH_NUM_RE = /(?<![\d.])(\d{1,5})\s*(?:구(?![간역속])|개(?!월))/g;

/*
 * 공 수 글을 숫자로(2026-12-11 COACH-AUDIT-FIX 1) — 판정에만 쓴다(답 글은 그대로). 전각 숫자는 NFKC 로, 영어 수 낱말('eighty' · 'sixty-five' ·
 * 'a hundred') · 일본어 한자 수(八十 · 百) · 한국어 수(팔십 구 · 여든 개 · 아흔다섯 개)는 공 수 단위 앞에서만 숫자로 바꾼다. 한국어 한자어는 십 · 백이 든 것만
 * (단 한 자 '이 · 오 · 구'는 다른 낱말에도 흔해서).
 */
const EN_SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_WORD = `(?:${[...Object.keys(EN_SMALL), ...Object.keys(EN_TENS), 'hundred'].join('|')})`;
const EN_NUM_RUN = new RegExp(`\\b(?:a[\\s-]+(?=hundred\\b))?${EN_WORD}\\b(?:[\\s-]+(?:and[\\s-]+)?${EN_WORD}\\b)*`, 'gi');
function enNumber(run: string): number {
  let n = 0;
  for (const t of run.toLowerCase().split(/[\s-]+/)) {
    if (t === 'a') n = Math.max(n, 1);
    else if (t === 'hundred') n = (n || 1) * 100;
    else if (t in EN_SMALL) n += EN_SMALL[t];
    else if (t in EN_TENS) n += EN_TENS[t];
  }
  return n;
}
const JA_DIGIT: Record<string, number> = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const JA_NUM_RUN = /[〇一二三四五六七八九十百千]+(?=\s*(?:球|投))/g;
function jaNumber(run: string): number {
  let total = 0;
  let cur = 0;
  for (const ch of run) {
    if (ch === '千') {
      total += (cur || 1) * 1000;
      cur = 0;
    } else if (ch === '百') {
      total += (cur || 1) * 100;
      cur = 0;
    } else if (ch === '十') {
      total += (cur || 1) * 10;
      cur = 0;
    }
    else cur = cur * 10 + JA_DIGIT[ch];
  }
  return total + cur;
}
const KO_SINO: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const KO_TENS: Record<string, number> = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 };
const KO_ONES: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 석: 3, 넷: 4, 네: 4, 넉: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const KO_D = '[일이삼사오육칠팔구]';
const KO_SINO_RUN = `${KO_D}?백(?:${KO_D.replace('일', '')}?십)?${KO_D}?|${KO_D.replace('일', '')}?십${KO_D}?`;
const KO_NATIVE_RUN = `(?:백\\s*)?(?:(?:${Object.keys(KO_TENS).join('|')})(?:${Object.keys(KO_ONES).join('|')})?|(?:${Object.keys(KO_ONES).join('|')}))`;
const KO_NUM_RUN = new RegExp(`(?<![가-힣])(${KO_SINO_RUN}|${KO_NATIVE_RUN})\\s*(구(?![간역속])|개(?!월))`, 'g');
function koNumber(run: string): number {
  const t = run.replace(/\s+/g, '');
  if (/십|백/.test(t) && /^[일이삼사오육칠팔구십백]+$/.test(t)) {
    let total = 0;
    let cur = 0;
    for (const ch of t) {
      if (ch === '백') {
        total += (cur || 1) * 100;
        cur = 0;
      } else if (ch === '십') {
        total += (cur || 1) * 10;
        cur = 0;
      } else cur = KO_SINO[ch];
    }
    return total + cur;
  }
  let n = 0;
  let rest = t;
  if (rest.startsWith('백')) {
    n += 100;
    rest = rest.slice(1);
  }
  for (const [w, v] of Object.entries(KO_TENS))
    if (rest.startsWith(w)) {
      n += v;
      rest = rest.slice(w.length);
    }
  if (rest && rest in KO_ONES) n += KO_ONES[rest];
  return n;
}
/** 판정용 글 — 공 수를 숫자로 */
/* 세트 합 — 'N sets of M (pitches)' · 'M구씩 N세트' · 'N세트 M구' · 'M球をNセット' · 'N×M球'은 N×M 으로 센다(반복 · 시간 · 거리 단위는 빼고) */
const NOT_PITCH = String.raw`(?!\s*(?:reps?|repetitions?|seconds?|secs?|minutes?|mins?|yards?|feet|ft|meters?|m\b|kg|lbs?|%|초|분|회\s*반복|미터|피트|秒|分|回\s*繰|メートル|フィート))`;
const PRODUCTS: [RegExp, (a: number, b: number, unit: string) => string][] = [
  [new RegExp(String.raw`(?<![\d.])(\d{1,3})\s*(?:sets?|rounds?|groups?)\s+of\s+(\d{1,4})${NOT_PITCH}(?:\s*(pitches|pitch|throws))?`, 'gi'), (a, b) => `${a * b} pitches`],
  [/(?<![\d.])(\d{1,4})\s*(pitches|pitch|throws)\s*[x×]\s*(\d{1,3})(?!\d)/gi, (a, b) => `${a * b} pitches`],
  [/(?<![\d.])(\d{1,3})\s*[x×]\s*(\d{1,4})\s*(pitches|pitch|throws|구|개|球)/gi, (a, b, u) => `${a * b}${/^[a-z]/i.test(u) ? ' pitches' : u}`],
  [/(?<![\d.])(\d{1,4})\s*(?:구|개)\s*씩\s*(\d{1,2})\s*(?:세트|번|회|묶음)/g, (a, b) => `${a * b}구`],
  [/(?<![\d.])(\d{1,2})\s*(?:세트|묶음)\s*(?:[x×]\s*)?(\d{1,4})\s*(?:구|개)(?:\s*씩)?/g, (a, b) => `${a * b}구`],
  [/(?<![\d.])(\d{1,4})\s*球\s*(?:を|×|x)?\s*(\d{1,2})\s*(?:セット|回)/g, (a, b) => `${a * b}球`],
  [/(?<![\d.])(\d{1,2})\s*セット\s*(?:×|x)?\s*(\d{1,4})\s*球/g, (a, b) => `${a * b}球`],
];
export function countText(reply: string): string {
  let t = reply
    .normalize('NFKC')
    /* 굽은 따옴표 — "Don’t go over 80"도 같은 말 */
    .replace(/[’‘]/g, "'")
    .replace(EN_NUM_RUN, (m) => String(enNumber(m)))
    .replace(JA_NUM_RUN, (m) => String(jaNumber(m)))
    .replace(KO_NUM_RUN, (_m, run: string, unit: string) => `${koNumber(run)}${unit}`)
    /* 천 단위 쉼표 — '1,000 pitches' · '1,000구' */
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  for (const [re, total] of PRODUCTS)
    t = t.replace(re, (...m: unknown[]) => {
      const nums = (m.slice(1, -2) as (string | undefined)[]).filter((x) => x != null && /^\d+$/.test(x)).map(Number);
      const unit = (m.slice(1, -2) as (string | undefined)[]).find((x) => x != null && !/^\d+$/.test(x)) ?? '';
      return total(nums[0], nums[1], unit);
    });
  return t;
}

/**
 * 공 수 안전장치가 바꿔 넣는 정해진 문장 — 저장된 말투로(2026-12-10). 존댓말은 예전 글 그대로다. 앱이 정한 까닭(멈춘 까닭 · 오늘 계획 까닭)은 다른 화면과
 * 같이 쓰는 안내라 끝맺음을 고치지 않고 그대로 싣는다 — 반말 답에서는 그것이 앱 안내임이 보이게 '앱 안내:'를 붙인다. 숫자 · 경고는 두 말투가 같다.
 */
const GUARD_TEXT: Record<Speech, { noConsent: string; notToday: (why: string) => string; game: (cap: number | null) => string; range: (lo: number, hi: number) => string; cap: (hi: number) => string }> = {
  polite: {
    noConsent: '건강정보 동의가 없어서 오늘 던질 공 수는 말씀드리기 어려워요.',
    notToday: (why) => `오늘은 공 수를 정해 드리지 않는 날이에요. ${why}`.trim(),
    game: (cap) => `오늘은 경기가 공 수를 정해요.${cap != null ? ` 하루 한도 ${cap}구는 넘기지 말아 주세요.` : ''}`,
    range: (lo, hi) => `오늘 앱이 계산한 투구는 ${lo}~${hi}구예요. 그 안에서 던져 주세요.`,
    cap: (hi) => `오늘 앱이 정한 상한은 ${hi}구예요. ${hi}구를 넘기지 마세요.`,
  },
  casual: {
    noConsent: '건강정보 동의가 없어서 오늘 던질 공 수는 말해 주기 어려워.',
    notToday: (why) => `오늘은 공 수를 정하지 않는 날이야.${why ? ` 앱 안내: ${why}` : ''}`,
    game: (cap) => `오늘은 경기가 공 수를 정해.${cap != null ? ` 하루 한도 ${cap}구는 넘기지 마.` : ''}`,
    range: (lo, hi) => `오늘 앱이 계산한 투구는 ${lo}~${hi}구야. 그 안에서 던져.`,
    cap: (hi) => `오늘 앱이 정한 상한은 ${hi}구야. ${hi}구를 넘기지 마.`,
  },
};

/** 영어 · 일본어 안전장치 문장(2026-12-11) — 앱이 정한 까닭 글은 한국어라 싣지 않고 앱 화면을 가리킨다 */
const GUARD_TEXT_L10N: Record<'en' | 'ja', typeof GUARD_TEXT> = {
  en: {
    polite: {
      noConsent: 'Without your health information consent, I can’t give a pitch count for today.',
      notToday: () => 'Today isn’t a day for a pitch count. Check today’s plan in the app.',
      game: (cap) => `Today the game sets your pitch count.${cap != null ? ` Don’t go over your daily limit of ${cap} pitches.` : ''}`,
      range: (lo, hi) => `The app’s pitch count for today is ${lo}–${hi}. Stay within that range.`,
      cap: (hi) => `The app’s limit for today is ${hi} pitches. Please don’t go over ${hi}.`,
    },
    casual: {
      noConsent: 'No health info consent, so I can’t give you a pitch count today.',
      notToday: () => 'No pitch count today. Check today’s plan in the app.',
      game: (cap) => `The game decides your count today.${cap != null ? ` Don’t go past ${cap}.` : ''}`,
      range: (lo, hi) => `Today’s range from the app is ${lo}–${hi} pitches. Stay inside it.`,
      cap: (hi) => `Today’s limit from the app is ${hi} pitches. Don’t go over ${hi}.`,
    },
  },
  ja: {
    polite: {
      noConsent: '健康情報の同意がないため、今日の投球数はお伝えできません。',
      notToday: () => '今日は投球数を決めない日です。アプリで今日の予定を確認してください。',
      game: (cap) => `今日は試合が投球数を決めます。${cap != null ? `1日の上限${cap}球は超えないでください。` : ''}`,
      range: (lo, hi) => `アプリが計算した今日の投球数は${lo}〜${hi}球です。その範囲で投げてください。`,
      cap: (hi) => `アプリが決めた今日の上限は${hi}球です。${hi}球を超えないでください。`,
    },
    casual: {
      noConsent: '健康情報の同意がないから、今日の投球数は言えないよ。',
      notToday: () => '今日は投球数を決めない日だよ。アプリで今日の予定を見てね。',
      game: (cap) => `今日は試合が投球数を決めるよ。${cap != null ? `1日の上限${cap}球は超えないで。` : ''}`,
      range: (lo, hi) => `アプリが計算した今日の投球数は${lo}〜${hi}球だよ。その範囲で投げよう。`,
      cap: (hi) => `アプリが決めた今日の上限は${hi}球だよ。${hi}球は超えないでね。`,
    },
  },
};

/*
 * 영어 · 일본어 답의 공 수 판정 — 마디(쉼표 · 세미콜론 · and/but/so · ので/けど · 던진 말 뒤)마다 본다(2026-12-11 COACH-AUDIT-FIX 1).
 * 마디 차례: 던졌다는 지난 일 → 지난 날 · 일반 지식(앞 마디의 때를 물려받되, 하라는 꼴 마디는 오늘) → 상한 꼴('don't go over 80' · 'no more than 90' ·
 * '80球を超えない')은 그 수까지 된다는 권하기 → 막는 말('don't throw 80' · 'never' · '投げないで')은 권하기가 아니다 → 권하는 말이 있으면 권하기.
 */
const EN_COUNT = /(?<![\d.])(\d{1,5})\s*(?:pitches|pitch|throws)\b|(?<![\d.])(\d{1,5})\s+more\b(?=\s*(?:$|[.,;!?]|after|later|then|in\b|at\b|tonight|this|before|to\s+finish))|\bthrow(?:ing)?\s+(?:about\s+|around\s+|roughly\s+|only\s+|just\s+|up\s+to\s+|between\s+)?(\d{1,5})(?:\s*(?:to|-|–|~|and)\s*(\d{1,5}))?\b(?!\s*(?:%|percent|mph|km|kph|min|minutes?|secs?|seconds?|reps?|sets?|days?|hours?|feet|ft|yards?|meters?|m\b))/gi;
const EN_ASK = /\b(?:throw|pitch|go|aim|stick|keep|cap|limit|stop at|work up|build up|up to|max(?:imum)?|can|could|should|may|will|let's|let us|plan(?:ned)?|decided|recommend(?:ed)?|suggest(?:ed)?|target|try)\b|'ll\b/i;
const EN_ORDER = /^\s*(?:(?:so|then|now|today|tonight|ok(?:ay)?|and|just)\b[\s,]*)*(?:throw|pitch|go|aim|stick|keep|cap|limit|work|build|let's|let us|try)\b/i;
const EN_DONE = /\b(?:threw|pitched|thrown|logged|tossed)\b/i;
const EN_PAST_DAY = /\byesterday\b|\blast (?:week|time|bullpen|game|outing|session|start)\b|\b\d+ days? ago\b|\bon (?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\bearlier\b/i;
const EN_TODAY = /\btoday\b|\btonight\b|\bnow\b|\bthis (?:session|bullpen)\b/i;
const EN_GENERIC = /\b(?:usually|typically|on average|most pitchers|pros?\b|professional|major league|mlb|npb|kbo)\b/i;
/** 상한만 말하는 꼴 — 'don't go over 80' · 'no more than 90' · 'at most' · 'stay under'. 'up to 80'은 그만큼 던지라는 권하기(EN_ASK) */
const EN_CEIL = /\b(?:(?:don'?t|do not|never|not|shouldn'?t|should not|mustn'?t|must not)\s+(?:go\s+|get\s+|throw\s+)?(?:over|above|beyond|past|exceed|more than)|no more than|not more than|at most|max(?:imum)?(?:\s+of)?|cap(?:ped)?\s+(?:it\s+)?at|limit(?:ed)?\s+(?:it\s+|yourself\s+)?to|stay (?:under|below|within)|keep it (?:under|below))\b/i;
const EN_NEG = /\b(?:don'?t|do not|never|not|no|avoid|without|skip|shouldn'?t|should not|can'?t|cannot|won'?t|must not|mustn'?t|too many|too much|risky|unsafe)\b/i;
/** 겹친 부정은 권하기다 — 'don’t skip throwing 75' · 'don’t forget to throw 75' · 'never miss' (막는 말로 보지 않는다, 감사 1) */
const EN_DOUBLE_NEG = /\b(?:don['’]?t|do not|never|not)\s+(?:skip|miss|forget|neglect|stop|hold back on|cut short|avoid skipping)\b/i;
const EN_SPLIT = /[,;:]|\s+(?:and|but|so|then|because|since|while)\s+(?!\d)|\s+[-–—]\s+/i;
const JA_COUNT = /(?<![\d.])(\d{1,5})\s*(?:球|投)/g;
const JA_ASK = /投げ(?:て|よう|ましょう|ろ|ても|られ|る)|まで|程度|くらい|ぐらい|目安|上限|以内|にしよう|にしましょう|に抑え|ことにし|予定|(?:いき|行き|やり)ましょう|(?:いこ|行こ|やろ)う/;
const JA_ORDER = /投げ(?:よう|ましょう|ろ|てください|て(?:みよう|みましょう))/;
const JA_DONE = /投げた|投げました|投げていた|投げてい(?:ます|る)|記録し(?:た|ました)/;
const JA_PAST_DAY = /昨日|おととい|一昨日|先日|前回|この前|先週|\d+日前|[月火水木金土日]曜/;
const JA_TODAY = /今日|本日|今から|今すぐ|この後/;
const JA_GENERIC = /一般的|普通は|プロ|メジャー|平均/;
/** 상한만 말하는 꼴 — '80球を超えない' · '以内' · '上限'. 'まで投げよう'는 권하기 */
const JA_CEIL = /超えない|越えない|超えず|越えず|超えては|以内|以下|上限|に抑え/;
const JA_NEG = /ない|ません|禁止|避け|やめ|控え|無理|危険|多すぎ/;
const JA_SPLIT = /[、，,;；]|(?<=投げた|投げました|記録した|記録しました)(?:ので|から|けど|けれど|が)?/;
function l10nAsksOver(sentence: string, max: number, ja: boolean): PitchVerdict {
  const [count, ask, order, done, pastDay, today, generic, ceil, neg, split] = ja
    ? [JA_COUNT, JA_ASK, JA_ORDER, JA_DONE, JA_PAST_DAY, JA_TODAY, JA_GENERIC, JA_CEIL, JA_NEG, JA_SPLIT]
    : [EN_COUNT, EN_ASK, EN_ORDER, EN_DONE, EN_PAST_DAY, EN_TODAY, EN_GENERIC, EN_CEIL, EN_NEG, EN_SPLIT];
  let time: 'today' | 'other' | null = null;
  let total = 0;
  let capOver = false;
  /* 끊은 자리(쉼표 · and · then …)를 다음 마디에 붙여 둔다 — 'then 35 more'의 더하는 말을 잃지 않게 */
  const parts = sentence.replace(EMOJI_RE, '').split(new RegExp(`(${split.source})`, ja ? 'g' : 'gi'));
  for (let k = 0; k < parts.length; k += 2) {
    const c = parts[k];
    const pre = parts[k - 1] ?? '';
    if (!c || !c.trim()) continue;
    const own = today.test(c) ? 'today' : pastDay.test(c) || generic.test(c) ? 'other' : null;
    time = own ?? (order.test(c) ? 'today' : time);
    const nums = [...c.matchAll(count)].flatMap((m) => m.slice(1).filter((x) => x != null).map(Number));
    if (!nums.length || done.test(c) || time === 'other') continue;
    const v = clauseTotal(c, nums);
    if (ceil.test(c)) {
      if (v > max) capOver = true;
      continue;
    }
    if (neg.test(c) && (ja || !EN_DOUBLE_NEG.test(c))) continue;
    /* 권하는 말 — 또는 동사 없이 오늘의 공 수만 말한 마디('Today: 80 pitches')도 조심 쪽으로 권하기로 본다 */
    if (!ask.test(c) && time !== 'today') continue;
    total = addTotal(total, v, ADD_RE.test(pre + c));
  }
  if (total > max) return 'over';
  return capOver ? 'cap' : null;
}


export const pitchWords: Record<CoachLocale, typeof GUARD_TEXT> = { ko: GUARD_TEXT, ...GUARD_TEXT_L10N };

// A reply may include a translation or a quote in a different language.
// Always inspect all three, regardless of the account's display language.
export function pitchVerdicts(reply: string, max: number): PitchVerdict[] {
  const text = countText(reply);
  return [
    ...text.split(/(?<=[.?!])\s+|\n+/).flatMap(s => [recommendsOver(s, max), l10nAsksOver(s, max, false)]),
    ...text.split(/(?<=[。！？!?])\s*|\n+/).map(s => l10nAsksOver(s, max, true)),
  ];
}
