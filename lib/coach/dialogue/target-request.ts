import type { CoachLocale } from '@/lib/coach/locale';
import { painHoldOf, writeHoldOf } from '@/lib/coach/write-hold';

export type TargetField = 'sets' | 'reps' | 'kg' | 'restSeconds';
export type TargetRequest = {
  id: string;
  values: Partial<Record<TargetField, number>>;
  relative?: TargetField;
  perHand?: boolean;
};
type Row = { id: string; title: string };
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

// Only unambiguous, explicitly requested values reach the tool. Never take
// numbers, a missing unit, a different exercise or a scope from model output.
export function targetRequest(
  said: string,
  rows: readonly Row[],
  locale: CoachLocale
): TargetRequest | null | undefined {
  if (locale !== 'ko') return undefined;
  const text = norm(said);
  if (
    !/\d[×x*]\d|세트|회(?:로|씩|만|$)|\d회|\d개|kg|키로|킬로|중량|무게|휴식|쉬는시간|세트사이|쉬게/.test(text)
  )
    return undefined;
  if (/어제|지난/.test(text) && !/오늘/.test(text)) return undefined;
  if (
    !/바꿔|바꾸|설정|조정|변경|맞춰|줄여|줄이|늘려|늘리|올려|내려|해줘|해주세요|하고싶|낮춰|수정|잡아줘|쉬게|부탁해|추가해/.test(
      text
    )
  )
    return undefined;
  if (!/(\d|한세트|두세트|한번|두번)/.test(text)) return undefined;
  const exact = rows.filter((r) => text.includes(norm(r.title)));
  const family = text.match(/스쿼트|데드리프트|벤치프레스|런지|풀업|로우|푸시업|풀다운|레이즈|프레스|컬/);
  const hits = exact.length ? exact : family ? rows.filter((r) => norm(r.title).includes(family[0])) : [];
  const gear = text.match(/바벨|덤벨|케틀벨|스미스|머신|밴드/g) ?? [];
  if (!hits.length && !family && !gear.length && !/(\d+세트|\d+(?:\.\d+)?kg|\d+회|\d+개|휴식)/.test(text))
    return undefined;
  if (!hits.length && !family && !gear.length && /전체|본운동|전부|모든|다같이|일괄/.test(text))
    return undefined;
  if (hits.length !== 1 || gear.some((g) => !norm(hits[0].title).includes(g))) return null;
  const title = norm(hits[0].title);
  const variants =
    text.match(
      /프론트|백스쿼트|고블릿|불가리안|인클라인|디클라인|오버헤드|펜들레이|루마니안|컨벤셔널|원암|스모|리버스/g
    ) ?? [];
  if (variants.some((v) => !title.includes(v))) return null;
  // A number from a second movement must never be attached to the one we resolved.
  const names =
    text.match(/스쿼트|데드리프트|벤치프레스|런지|풀업|로우|푸시업|풀다운|레이즈|프레스|컬/g) ?? [];
  if (names.some((v) => !title.includes(v))) return null;
  if (
    /(?:안바꿔|하지말|하지는마|건드리지말|변경하지|필요없|바꿀필요|내버려|그대로둬)/.test(
      norm(targetOnlyText(said))
    )
  )
    return null;
  if (/(?:중량|무게)(?:은|는)?건드리지마/.test(text) && /kg|키로|킬로/.test(text)) return null;
  const request = targetOnlyText(said);
  if (
    writeHoldOf(request) ||
    /어제|지난|내일|다음주|매주|프로그램|기록해|바꾸지|하지마|취소|말고|하지않|그대로놔|가정|만약|어때|어떨|예를들|말해줘|알려줘|추천해|원래대로|바꾸면|각각|번갈아|나머지|모두|전부|전체운동|양손합|총무게|파운드|lb|[~〜–\-+%]|[0-9],[0-9]/.test(
      norm(request)
    )
  )
    return null;
  let s = norm(request)
    .replace(/한세트/g, '1세트')
    .replace(/두세트/g, '2세트')
    .replace(/키로|킬로(?:그램)?/g, 'kg');
  s = s.replace(/(\d+)(?:세트)?[×x*](\d+)(?:회)?/g, '$1세트$2회');
  if (/세트(?:째|부터|만따로)|\d+번째|최대|이상|이하|정도|쯤|부터|또는|아니면|\d+세트에만|세트별/.test(s))
    return null;
  const values: TargetRequest['values'] = {};
  let invalid = false,
    relative: TargetField | undefined;
  const put = (field: TargetField, n: number, suffix: string) => {
    if (values[field] != null || !Number.isFinite(n)) invalid = true;
    const delta = suffix.match(/^(?:만|씩|를|을)?(?:더)?(줄여|줄이|늘려|늘리|올려|낮춰|내려|빼줘|추가)/);
    if (delta) {
      if (relative || !n) invalid = true;
      relative = field;
      if (!/늘|올|추가/.test(delta[1])) n = -n;
    }
    values[field] = n;
  };
  const rest = /휴식|쉬는시간|세트사이|쉬게|쉬어/.test(s);
  if (/분의|시간뒤|시간후|초뒤|초후|분후|분뒤|장비|분할|무게는그대로.*kg|세트수는그대로.*세트로/.test(s))
    return null;
  if (rest)
    s = s.replace(/(\d+)분(?:반|(\d+)초)?|(\d+)초/g, (all, min, sec, seconds, offset, source) => {
      if (
        Number(sec) >= 60 ||
        (!/(휴식|쉬는시간|세트사이)(시간)?(만|은|을|는|도)?$/.test(source.slice(0, offset)) &&
          !/^(씩)?(휴식|쉬게|쉬어)/.test(source.slice(offset + all.length)))
      )
        invalid = true;
      put(
        'restSeconds',
        Number(min ?? 0) * 60 + (all.endsWith('반') ? 30 : Number(sec ?? seconds ?? 0)),
        source.slice(offset + all.length)
      );
      return ' ';
    });
  s = s.replace(/(\d+(?:\.\d+)?)(세트|회|개|kg)/g, (all, num, unit, offset, source) => {
    if ((unit !== 'kg' && num.includes('.')) || (num.split('.')[1]?.length ?? 0) > 2) invalid = true;
    put(
      unit === 'kg' ? 'kg' : unit === '세트' ? 'sets' : 'reps',
      Number(num),
      source.slice(offset + all.length)
    );
    return ' ';
  });
  if (
    invalid ||
    /\d|반만|절반|두배|쉬지|휴식없이|줄이지|늘리지|제외|삭제|교체|다른종목/.test(s) ||
    !Object.keys(values).length ||
    (rest && values.restSeconds == null)
  )
    return null;
  return {
    id: hits[0].id,
    values,
    ...(relative ? { relative } : {}),
    ...(/한손|한쪽/.test(text) ? { perHand: true } : {}),
  };
}

export function targetOnlyText(s: string) {
  // Keep global no-save instructions. Remove only a separate instruction to leave another field alone.
  return s
    .replace(/(?:오늘\s*)?운동\s*시간은\s*그대로\s*둬/g, '')
    .replace(/(?:중량|무게)(?:은|는)?\s*건드리지\s*마/g, '');
}

// A capability question is read-only. Quoting two possible weights is not
// authorization to choose one, even if the model has a preference.
export function targetClarification(said: string, locale: CoachLocale, casual: boolean): string | null {
  if (locale !== 'ko' || painHoldOf(said)) return null;
  const s = norm(said);
  if (/어제|지난|다음주|프로그램|기록|이미|운동중|추천|어때|바꾸지|하지마/.test(s)) return null;
  if (
    /휴식|쉬는시간|세트사이/.test(s) &&
    /바꿀수있|변경할수있|조정할수있|변경가능|조절가능/.test(s) &&
    !/바꿔|설정해|맞춰|변경해|조정해|해줘/.test(s)
  )
    return casual
      ? '응, 운동 시작 전에는 한 종목의 휴식만 바꿀 수 있어. 오늘 운동의 목표 시간은 그대로 두고 예상 소요 시간만 다시 계산해.'
      : '운동 시작 전에는 한 종목의 휴식만 바꿀 수 있어요. 오늘 운동의 목표 시간은 그대로 두고 예상 소요 시간만 다시 계산해요.';
  if (
    /바꿔|설정해|맞춰|변경해|조정해/.test(s) &&
    /\d+(?:\.\d+)?(?:kg|킬로|키로)(?:이나|나|또는|아니면)\d+(?:\.\d+)?(?:kg|킬로|키로)/.test(s)
  )
    return casual
      ? '두 무게 중 어느 쪽으로 할까? 아직 바뀐 건 없어.'
      : '두 무게 중 어느 쪽으로 할까요? 아직 바뀐 건 없어요.';
  return null;
}
