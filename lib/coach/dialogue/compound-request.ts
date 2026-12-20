import {
  extractStructure,
  touchesStructure,
  structureWords,
  type Structure,
} from '@/lib/coach/dialogue/structure-request';
import type { CoachLocale } from '@/lib/coach/locale';
import { targetRequest, type TargetRequest } from '@/lib/coach/dialogue/target-request';
import { todayOnlyText } from '@/lib/coach/dialogue/duration-request';
import { writeHoldOf, painHoldOf } from '@/lib/coach/write-hold';

type Row = { id: string; title: string };
export type CompoundRequest = {
  targets: TargetRequest[];
  remove: string[];
  keep: string[];
  minutes?: number;
  structure?: Structure;
};
type Result = { request: CompoundRequest } | { refuse: string } | undefined;

const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const ambiguous =
  '어떤 운동을 어떻게 바꿀지 확인이 필요해요. 오늘 목록에 있는 종목 이름과 바꿀 값을 함께 알려 주세요.';
const conflict = '한 종목에 서로 다른 요청이 있어요. 어떤 변경을 남길지 알려 주세요.';
const family = [
  '스쿼트',
  '데드리프트',
  '런지',
  '벤치프레스',
  '로우',
  '숄더프레스',
  '풀업',
  '푸시업',
  '풀다운',
  '카프레이즈',
  '프레스',
  '컬',
];
const drop = /빼|제외|삭제|없애|제거/;
const number = /\d+(?:\.\d+)?(?:세트|회|개|kg|키로|킬로|초|[x×*]\d)|(?:한|두)세트/;

// Only these scoped instructions may coexist with a change. Never strip
// general no-save language or a denial about the requested change itself.
export function compoundActionText(input: string) {
  return todayOnlyText(input)
    .replace(/나머지\s*(?:는|은)?\s*그대로\s*(?:둬|유지해|두고)/g, '')
    .replace(/빼지\s*말고/g, '유지하고')
    .replace(/(\d+\s*세트)\s*그대로\s*둬/g, '$1 유지');
}

function mentions(text: string, rows: readonly Row[], library: readonly Row[] = []) {
  const names = new Map<string, Row[]>();
  for (const row of rows) {
    const title = compact(row.title);
    if (!title) continue;
    for (const key of new Set([title, ...family.filter((x) => title.endsWith(x))])) {
      names.set(key, [...(names.get(key) ?? []), row]);
    }
  }
  const present = new Set(rows.map((r) => r.id));
  for (const row of library) {
    if (present.has(row.id)) continue;
    const title = compact(row.title);
    if (!title || !text.includes(title)) continue;
    const current = names.get(title) ?? [];
    if (current.some((r) => present.has(r.id))) continue;
    names.set(title, [...current, row]);
  }
  const keys = [...new Set([...names.keys(), ...family])].sort((a, b) => b.length - a.length);
  const result: { start: number; end: number; row?: Row }[] = [];
  for (let i = 0; i < text.length; i++) {
    const name = keys.find((x) => text.startsWith(x, i));
    if (!name) continue;
    const options = names.get(name) ?? [];
    result.push({ start: i, end: i + name.length, row: options.length === 1 ? options[0] : undefined });
    i += name.length - 1;
  }
  return result;
}

// Remove only whole-workout time expressions, leaving per-set rest intact.
function splitTime(input: string, base: number) {
  const times: number[] = [];
  const text = input.replace(/(\d+)\s*분(?:만)?/g, (all, n, offset, source) => {
    const left = source.slice(0, offset),
      right = source.slice(offset + all.length);
    if (
      /(?:휴식|세트사이|쉬는시간)(?:시간)?(?:은|만|을|는|도)?$/.test(left) ||
      /^(?:\d+초|반)?(?:씩)?(?:휴식|쉬게|쉬어)/.test(right)
    )
      return all;
    const delta = right.match(/^(?:더)?(줄이|줄여|단축|늘리|늘려)/);
    times.push(delta ? (base ? base + (delta[1].startsWith('늘') ? 1 : -1) * Number(n) : 0) : Number(n));
    return '§';
  });
  return { times, text };
}

const filler =
  /(?:[,，.。!?·/]|오늘(?:만)?|이번에만|이내로|안으로|내로|운동(?:시간|일정)?|시간|전체|계획|일정|목표|안에|이내|끝나게|끝내|밖에없으니까|밖에없어서|밖에없어|밖에안돼|밖에|가능해|있어|없어|없으니|남았어|맞추고|맞춰|바꾸고|바꿔|부탁해|부탁드립니다|변경|설정|조정|줄이|줄여|늘리|늘려|올려|내려|낮춰|단축|만들어|해줘|해주세요|줘|주세요|주고|주시고|둘다|하자|하고|해서|해|그대로|유지|꼭|남겨|총|분량|짜리|다시|그리고|각각|만|으로|로|이랑|랑|와|과|은|는|을|를|에서|에|도|고|씩|§)/g;
function unknown(part: string) {
  return part
    .replace(
      /(?:\d+(?:\.\d+)?|한|두)(?:세트|회|개|킬로그램|킬로|키로|kg|초|분반?|[×x*]\d+)|세트당|한손|한쪽|세트사이|중량|무게|횟수|휴식|쉬는시간|쉬게|쉬어|세트수|빼|제외|삭제|제거|없애|더/g,
      ''
    )
    .replace(filler, '');
}

// undefined means this turn belongs to an existing single action. A recognized
// bundle that cannot be fully resolved must never fall back to a partial edit.
export function compoundRequest(
  input: string,
  rows: readonly Row[],
  base: number,
  locale: CoachLocale,
  library?: readonly Row[],
  live = false
): Result {
  if (locale !== 'ko') return;
  const scoped = compoundActionText(input);
  const raw = compact(scoped)
    .replace(/한시간/g, '1시간')
    .replace(
      /(\d+)시간(?:(\d+)분|반)?/g,
      (all, h, m) => Number(h) * 60 + (m ? Number(m) : all.endsWith('반') ? 30 : 0) + '분'
    );
  const { times, text: clean } = splitTime(raw, base);
  const candidates = library && structureWords.test(clean) ? library : [];
  const all = mentions(clean, rows, candidates);
  if (
    all.length === 1 &&
    !times.length &&
    rows.some((r) => r.id === all[0].row?.id) &&
    /(?:한|두|[0-9]+)세트(?:를|만)?(?:더)?추가/.test(clean) &&
    !drop.test(clean)
  )
    return;
  // A single relative set increment still belongs to the individual editor.
  const structural =
    !!library &&
    touchesStructure(clean, all) &&
    !(all.length === 1 && !times.length && rows.some((r) => r.id === all[0].row?.id) && !drop.test(clean)) &&
    (all.length >= 2 || (all.length > 0 && (live || times.length || number.test(clean) || drop.test(clean))));
  const decoded = structural ? extractStructure(clean, all, rows) : undefined;
  const text = decoded?.rest ?? clean;
  const spans = decoded ? mentions(text, rows, library) : mentions(text, rows);
  const hasDrop = drop.test(text);
  const hasTarget = number.test(text) || /휴식|쉬는시간/.test(text);
  // Keep a simple one-for-one replacement on the existing swap path.
  if (
    !structural &&
    !times.length &&
    !hasTarget &&
    hasDrop &&
    spans.length <= 2 &&
    /넣어|대신|교체|바꿔넣/.test(text)
  )
    return;
  const likely =
    (live && hasDrop && !hasTarget && spans.length === 1) ||
    structural ||
    (spans.length > 1 && (hasDrop || hasTarget)) ||
    (times.length > 0 && spans.length > 0 && (hasDrop || hasTarget || /유지|남겨/.test(text))) ||
    (hasDrop && hasTarget && spans.length > 0) ||
    (spans.length > 0 && (hasDrop || hasTarget) && /추가해|넣어|대신|교체|바꿔넣|순서|옮겨|장비/.test(text));
  if (!likely) return;
  if (
    !/추가|교체|대신|넣어|옮겨|배치|이동|바꾸|바꿔|변경|설정|맞춰|조정|줄여|줄이|늘려|늘리|해줘|해주세요|빼|제외|삭제|제거|없애|남겨|부탁|해보자|올려|내려|낮춰|하자/.test(
      raw
    )
  )
    return;
  if (painHoldOf(input))
    return { refuse: '말씀한 통증을 오늘 체크인에 먼저 남겨 주세요. 운동은 그대로 두었어요.' };
  if (
    writeHoldOf(scoped) ||
    /어제|지난|내일|모레|주간|이번주|다음주|매주|프로그램|저장하지|바꾸지|하지마|안할|말고|하지말|필요없|가정|만약|어때|어떨|예를들|알려줘|추천해|바꾸면|취소|하지않|빼지|제외하지|하지는마|지금은|[~〜–%+]|-\d|[0-9],[0-9]/.test(
      raw
    )
  )
    return { refuse: '오늘 운동은 그대로예요. 변경할 내용이 정해지면 다시 알려 주세요.' };
  if (
    /(?:오전|오후|시[0-9]|분후|분전|분뒤|분지나|분늦게|분일찍|휴식[0-9]+시간|\d+[.:]\d+분|알림|예약|분이상|장비)/.test(
      raw
    )
  )
    return { refuse: ambiguous };
  if (!rows.length) return { refuse: '트레이닝에서 오늘 운동을 먼저 만들어 주세요.' };
  if (
    (structural && !decoded) ||
    (!decoded && !spans.length) ||
    times.length > 1 ||
    times.some((t) => !Number.isSafeInteger(t) || t <= 0 || t > 1440)
  )
    return { refuse: ambiguous };
  const prefix = text.slice(0, spans[0]?.start ?? text.length);
  if (unknown(prefix) || number.test(prefix)) return { refuse: ambiguous };
  const request: CompoundRequest = {
    ...(decoded ? { structure: decoded.structure } : {}),
    targets: [],
    remove: [],
    keep: [],
    ...(times.length ? { minutes: times[0] } : {}),
  };
  const used = new Set<string>();
  let group: Row[] = [];
  for (const [i, span] of spans.entries()) {
    const row = span.row;
    if (!row) return { refuse: ambiguous };
    if (used.has(row.id)) return { refuse: conflict };
    used.add(row.id);
    group.push(row);
    const part = text.slice(span.end, spans[i + 1]?.start);
    if (unknown(part)) return { refuse: ambiguous };
    if (/^(?:랑|이랑|과|와|,|·)$/.test(part)) continue;
    if (/둘다/.test(part) && group.length !== 2) return { refuse: ambiguous };
    const removing = drop.test(part);
    if (/빼(?:줄|달라|줘)?지|하지않|싫|빼면|뺄까|하는게|안돼|줄이지|올리지|건드리지/.test(part))
      return { refuse: ambiguous };
    if (removing) {
      if (number.test(part) || /유지|남겨|휴식/.test(part)) return { refuse: conflict };
      request.remove.push(...group.map((r) => r.id));
    } else if (!number.test(part) && /그대로|유지|남겨/.test(part)) {
      request.keep.push(...group.map((r) => r.id));
    } else {
      if (group.length > 1 && !/각각|둘다|씩/.test(part)) return { refuse: ambiguous };
      for (const member of group) {
        const body = part.replace(/각각|둘다/g, '').replace(/§/g, '');
        const parsed = targetRequest(member.title + ' ' + body + ' 바꿔줘', [member], 'ko');
        if (!parsed) return { refuse: ambiguous };
        request.targets.push(parsed);
        if (/유지|그대로/.test(part)) request.keep.push(member.id);
      }
    }
    group = [];
  }
  if (group.length || (!decoded && !request.targets.length && !request.remove.length && !times.length))
    return { refuse: ambiguous };
  if (decoded) for (const x of decoded.structure.insert) if (x.from) used.add(x.from);
  if (/나머지(?:는|은)?그대로(?:둬|유지해|두고)/.test(compact(input)))
    request.keep.push(...rows.filter((r) => !used.has(r.id)).map((r) => r.id));
  if (
    decoded &&
    request.remove.some((id) => decoded.structure.moves.some((m) => m.id === id || m.anchor === id))
  )
    return { refuse: conflict };
  return { request };
}
