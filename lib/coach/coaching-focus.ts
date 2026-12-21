import { hasBatchim } from '@/lib/korean';
import { checkMemory, memoryEnd } from '@/lib/coach/memory';
import { writeHoldOf, painHoldOf } from '@/lib/coach/write-hold';

// A conversational priority is independent of CoachGoal (a dated assignment)
// and training settings. Only canonical topics and confirmed details are carried.
const topics = [
  '제구',
  '구속',
  '구종',
  '투구 동작',
  '근력과 파워',
  '체력',
  '회복 관리',
  '체중과 체성분',
] as const;
const names =
  /제구|컨트롤|구속|구종|변화구|투구동작|투구폼|근력(?:과파워)?|파워|체력|회복(?:관리)?|체중(?:과체성분)?|체성분/g;
const aliases: Record<string, string> = {
  컨트롤: '제구',
  변화구: '구종',
  투구폼: '투구 동작',
  투구동작: '투구 동작',
  근력: '근력과 파워',
  근력과파워: '근력과 파워',
  파워: '근력과 파워',
  회복: '회복 관리',
  회복관리: '회복 관리',
  체중: '체중과 체성분',
  체성분: '체중과 체성분',
  체중과체성분: '체중과 체성분',
};
const clean = (x: string) => x.normalize('NFKC').replace(/[\s,.!·]/g, '');
const key = (x: string) => x.split(' (')[0];
const prefix = '코칭 목표 순서 · ';
const once = '기간 한정 목표 순서 · ';
type Row = { text: string; until?: string | null; id: string; revision: number };
export function focusParts(text: string): string[] | null {
  const body = text
    .replace(
      /^(?:코칭 목표 순서 · |기간 한정 목표 순서 · |내 첫 목표는 ‘|내 목표는 |목표는 )/,
      ''
    )
    .replace(/’[.]?$/, '');
  const parts = body.split(' → ');
  if (
    parts.length > topics.length ||
    !parts.every((p) =>
      topics.some(
        (t) =>
          p === t || (p.startsWith(t + ' (') && p.endsWith(')') && checkMemory(p).ok)
      )
    )
  )
    return null;
  return parts;
}
export function focusRows<T extends Row>(list: T[]) {
  return list.filter((x) => focusParts(x.text) !== null);
}
export function effectiveMemories<T extends Row>(list: T[]) {
  const temp = list.find((x) => x.until && x.text.startsWith(once));
  return temp ? list.filter((x) => x === temp || !focusParts(x.text)) : list;
}
export const focusVersion = (list: Row[]) =>
  JSON.stringify(focusRows(list).map((x) => [x.id, x.revision, x.until ?? null]));
type Intent = {
  mode:
    'show' | 'add' | 'replace' | 'priority' | 'ask' | 'keep' | 'invalid' | 'initial';
  names: string[];
  until: string | null;
  old?: string;
};
const choice = '기존 목표도 함께 볼까요, 아니면 새 목표만 볼까요?';
const choiceCasual = '기존 목표도 함께 볼까, 아니면 새 목표만 볼까?';
type Turn = { role: string; text: string };
export function focusIntent(
  said: string,
  day: string,
  history: readonly Turn[] = []
): Intent | null {
  const s = clean(said);
  const base = { names: [] as string[], until: null };
  if (
    /^(?:내|지금|현재|저장된|지금내|내현재)?(?:코칭|코치)?목표(?:는|가|를)?(?:뭐야|뭐였지|뭐예요|뭔가요|알려줘|보여줘|확인해줘|어떻게돼)[?？]?$/.test(
      s
    )
  )
    return { ...base, mode: 'show' };
  if (
    !s ||
    painHoldOf(said) ||
    writeHoldOf(said) ||
    /[?？]|무게|횟수|세트|휴식|운동|훈련|드릴|연습|시간|메뉴|계획|루틴|프로그램|일정|제한|던져도|구수|통증|아프|[0-9]+(?:분|구|개|kg|km)/.test(
      s
    ) ||
    /대회|경기목표|불펜에서|불펜때|경기때|경기에서|이번불펜|이번경기|추천해|짜줘|만들어|고쳐|보여줘|알려줘|도와줘|기록해|지워|잊어|취소|설정에서/.test(
      s
    ) ||
    /하지마|지말|말아|말자|아직|보류|안바|않|아니|아닌|고민|생각중|하고싶지|싶진|정하지|바꾸진|원하지|바꾸지|임시|보지마|빼줘|빼지|못하|바꾸면|바꿀까|바꿀지|될까|하면|해도|할까|안해|안할|안돼|싫|하지는/.test(
      s
    ) ||
    /하자고|았어|했어|했다고|어떻게|어때|방법|예시|예를|친구|동생|아들|딸이|선수가|코치가|라고|상담만|대화에서만|저장말고|기억말고|기억하지|저장하지|기록하지/.test(
      s
    )
  )
    return null;
  const first = said.match(/^내 첫 목표는 ‘([^’]+)’\. 이 목표를 기억해 줘\.$/);
  if (first && focusParts(first[1])?.length === 1 && checkMemory(first[1], said).ok)
    return { ...base, mode: 'initial', names: [first[1]] };
  const previous = history.at(-1),
    mine = history.at(-2);
  if (
    previous?.role === 'coach' &&
    mine?.role === 'user' &&
    [choice, choiceCasual].some((x) => previous.text.endsWith(x))
  ) {
    const prev = focusIntent(mine.text, day);
    if (prev?.mode === 'ask' && !prev.until) {
      if (/^(?:둘다|같이|유지|기존목표도|함께|둘다유지|같이봐줘|둘다할래)$/.test(s))
        return { ...prev, mode: 'priority' };
      if (/^(?:새목표만|새로운것만|바꿔줘|교체|새것만)$/.test(s))
        return { ...prev, mode: 'replace' };
    }
  }
  const matches = [...s.matchAll(names)];
  if (!matches.length || !checkMemory(said).ok) return null;
  const goals = matches.map((m) => aliases[m[0]] ?? m[0]);
  const list = [...new Set(goals)];
  const until = memoryEnd(said, day);
  const explicit = /목표/.test(s);
  const add = /추가|도같이|도함께|도넣|도봐줘|도목표|도신경|도챙|병행/.test(s);
  const priority = /위주|우선|먼저|집중|주목표|1순위|중심/.test(s);
  const swap = /바꿔|바꾸|교체|변경|대신|말고|전환/.test(s);
  if (
    !explicit &&
    !priority &&
    !(add && /도|같이|함께/.test(s)) &&
    !(swap && list.length === 2)
  )
    return null;
  if (
    !add &&
    !priority &&
    !swap &&
    !/목표(?:로|야|예요|입니다|에넣|는.*(?:이야|야|예요|입니다))|목표.*(?:정해|설정|넣어|기억)/.test(
      s
    )
  )
    return null;
  if (
    until === false ||
    /한달|주간|시즌|당장|잠시|당분간|개월|년간|다음|잠깐|당일|한동안|일단|며칠|여름|겨울/.test(
      s
    ) ||
    (!until && /까지|동안|이번주|오늘만|일간/.test(s))
  )
    return { ...base, mode: 'invalid' };
  const last = goals.at(-1)!;
  if (
    !explicit &&
    !add &&
    !swap &&
    priority &&
    /^(?:오늘|이번|다음)?.*(?:캐치볼|불펜|경기|연습|레슨|이닝|등판|메뉴|세션)/.test(s)
  )
    return null;
  if (/보다/.test(s) && list.length === 2 && !swap)
    return { mode: 'ask', names: [last], until };
  if (/말고|대신/.test(s) && list.length === 1) return null;
  const ranked = matches.findIndex((m, i) =>
    /^(?:을|를|이|가|에|만|은|는)?(?:더|가장|제일)?(?:먼저|우선|위주|1순위|중심|집중)/.test(
      s.slice(m.index! + m[0].length, matches[i + 1]?.index)
    )
  );
  const top = ranked >= 0 ? goals[ranked] : last;
  if (swap && list.length === 2) {
    return { mode: 'replace', names: [last], old: goals[0], until };
  }
  if (/만(?:집중|볼|할|으로|위주)/.test(s))
    return { mode: 'replace', names: [top], until };
  if (priority && /유지|함께|같이|위주|우선|먼저|1순위|중심/.test(s) && !swap)
    return { mode: 'priority', names: [top, ...list.filter((x) => x !== top)], until };
  if (add && !swap) return { mode: 'add', names: list, until };
  if (swap || /만(?:을|으로|집중|볼|할)|만$/.test(s))
    return { mode: 'replace', names: list, until };
  return { mode: 'ask', names: list, until };
}
export function planFocus(i: Intent, list: Row[], casual: boolean) {
  const rows = focusRows(list);
  const temp = rows.find((x) => x.until);
  const current = rows.find((x) => !x.until);
  const old = focusParts(current?.text ?? '') ?? [];
  const say = (a: string, b: string) => (casual ? b : a);
  if (i.mode === 'invalid')
    return {
      reply: say('언제까지 이 목표에 집중할까요?', '언제까지 이 목표에 집중할까?'),
    };
  if (i.mode === 'show') {
    const parts = focusRows(effectiveMemories(list)).flatMap(
      (r) => focusParts(r.text) ?? []
    );
    return {
      reply: parts.length
        ? '지금 코칭 목표는 ' +
          parts.join(' → ') +
          (parts.length > 1
            ? say(' 순서예요.', ' 순서야.')
            : hasBatchim(parts[0])
              ? say('이에요.', '이야.')
              : say('예요.', '야.')) +
          (temp ? ' ' + temp.until + say('까지예요.', '까지야.') : '')
        : say(
            '아직 따로 저장한 코칭 목표가 없어요.',
            '아직 따로 저장한 코칭 목표가 없어.'
          ),
    };
  }
  if (
    rows.filter((x) => !x.until).length > 1 ||
    rows.filter((x) => x.until).length > 1 ||
    (temp && i.until && temp.until !== i.until)
  )
    return {
      reply: say(
        '기존 목표가 겹쳐 있어요. 코치 설정에서 먼저 정리해 주세요.',
        '기존 목표가 겹쳐 있어. 코치 설정에서 먼저 정리해 줘.'
      ),
    };
  // An unqualified edit while a short-term focus is active must not
  // unexpectedly replace the athlete's baseline or extend the deadline.
  const target = temp ?? (i.until ? undefined : current);
  const deadline = i.until ?? temp?.until ?? null;
  const before = target ? focusParts(target.text)! : old;
  if (i.old && !before.some((x) => key(x) === i.old))
    return {
      reply:
        i.old +
        say(
          ' 목표를 찾지 못했어요. 어떤 목표를 바꿀까요?',
          ' 목표를 찾지 못했어. 어떤 목표를 바꿀까?'
        ),
    };
  const wanted = i.names.map((x) => before.find((y) => key(y) === x) ?? x);
  if (i.mode === 'ask' && before.length && wanted.some((x) => !before.includes(x)))
    return {
      reply:
        wanted.join('·') +
        say('에 집중하고 싶군요. ', '에 집중하고 싶구나. ') +
        (casual ? choiceCasual : choice),
    };
  let parts = wanted;
  if (i.mode === 'add' || i.mode === 'initial')
    parts = [
      ...before,
      ...wanted.filter((x) => !before.some((y) => key(y) === key(x))),
    ];
  if (i.mode === 'priority')
    parts = [...wanted, ...before.filter((x) => !wanted.includes(x))];
  if (i.old) parts = before.map((x) => (key(x) === i.old ? wanted[0] : x));
  if (i.mode === 'ask' && before.length) parts = before;
  parts = [...new Set(parts)];
  const to = parts.join(' → ');
  const text =
    i.mode === 'initial' && !before.length ? to : (deadline ? once : prefix) + to;
  if (before.join(' → ') === to && target)
    return { reply: say('이미 그렇게 설정돼 있어요.', '이미 그렇게 설정돼 있어.') };
  if (!checkMemory(text).ok)
    return {
      reply: say(
        '저장할 목표를 조금 더 짧게 말해 주세요.',
        '저장할 목표를 조금 더 짧게 말해 줘.'
      ),
    };
  return {
    reply: say(
      '카드를 확인하면 다음 대화부터 이 목표를 참고할게요.',
      '카드를 확인하면 다음 대화부터 이 목표를 참고할게.'
    ),
    text,
    from: before.join(' → ') || '없음',
    to,
    until: deadline,
    target,
  };
}

// A scheduled task never competes with a conversational development goal.
// The DB has already restricted rows by user, grant, switch and expiry.
export function confirmedFocus(rows: Row[], today: string) {
  const active = focusRows(rows).filter((m) => !m.until || m.until >= today);
  const temp = active.filter((m) => m.until);
  const eligible = temp.length ? temp : active;
  if (eligible.length !== 1) return null;
  const row = eligible[0];
  const parts = focusParts(row.text)!;
  return { primary: key(parts[0]), parts, until: row.until ?? null, text: row.text };
}
export type CoachingFocus = NonNullable<ReturnType<typeof confirmedFocus>>;

export function focusContext(f: CoachingFocus) {
  return (
    '현재 코칭 우선순위(선수가 확인함' +
    (f.until ? ', ' + f.until + '까지' : '') +
    '): ' +
    f.parts.map(key).join(' → ') +
    '. 이 순서로 코칭한다. 별도 훈련 과제나 가입 설정과 구분한다. 자동 운동 변경 권한이 아니다.'
  );
}

export function focusRead(said: string, previous: string) {
  const s = clean(said).replace(/[?？]+$/, '');
  if (
    /^(?:지금|이번주|현재|저장된|지금내|현재내|이번주내|내)?(?:코칭|코치)?목표(?:가|를|는|순서|우선순위)?(?:뭐야|뭐였지|뭔데|뭐예요|뭔가요|알려줘|확인해줘|보여줘|어떻게돼)$/.test(
      s
    )
  )
    return 'show';
  if (
    /^(?:내|지금|방금|아까|방금내|이번주)?(?:코칭)?목표(?:가|는|를)?(?:저장됐어|저장된거야|저장했어|저장됐나요|반영됐어|반영됐나요|기억해|기억하고있어|바뀌었어)$/.test(
      s
    ) ||
    (/목표/.test(previous) &&
      /^(?:방금|이제)?(?:저장됐어|저장했어|반영됐어|바뀐거야|저장된거야)$/.test(s))
  )
    return 'receipt';
  if (
    /^(?:내|코칭|기존)?목표(?:를|는)?(?:구속|제구|체력|구종|근력|파워|회복|투구동작)?(?:으로|로)?(?:바꾸지마|바꾸지말아줘|변경하지마|그대로둬|유지해줘)(?:세요)?$/.test(
      s
    )
  )
    return 'keep';
  return null;
}

export function receiptLine(
  kind: 'receipt' | 'keep',
  saved: CoachingFocus | null,
  enabled: boolean,
  card: 'pending' | 'done' | null,
  casual: boolean
) {
  const say = (p: string, c: string) => (casual ? c : p);
  const ending =
    saved && hasBatchim(saved.parts.at(-1)!)
      ? say('이에요.', '이야.')
      : say('예요.', '야.');
  if (kind === 'keep')
    return (
      say('코칭 목표는 바꾸지 않았어요.', '코칭 목표는 바꾸지 않았어.') +
      (saved ? ' ' + '현재 목표는 ' + saved.parts.join(' → ') + ending : '')
    );
  if (!enabled)
    return say(
      '기억 기능이 꺼져 있어 저장 여부를 확인할 수 없어요.',
      '기억 기능이 꺼져 있어 저장 여부를 확인할 수 없어.'
    );
  const lead =
    card === 'pending'
      ? say(
          '방금 제안은 아직 적용되지 않았어요. ',
          '방금 제안은 아직 적용되지 않았어. '
        )
      : '';
  if (!saved)
    return (
      lead +
      say('지금 적용 중인 코칭 목표는 없어요.', '지금 적용 중인 코칭 목표는 없어.')
    );
  return (
    lead +
    '현재 저장된 코칭 목표는 ' +
    saved.parts.join(' → ') +
    ending +
    (saved.until ? ' ' + saved.until + say('까지 적용돼요.', '까지 적용돼.') : '')
  );
}

export function asksFocusAdvice(said: string) {
  const q = clean(said);
  if (
    painHoldOf(said) ||
    /아프|찌릿|통증|무겁|아파|저리|아픈|부상|열사|피로|증상|숨이|심장|어지|지쳐|던져도|등판해도|몇구|훈련과제|기록해|기억해|수정|바꿔|변경|추가|삭제|운동시간|세트|체크인|저장|하지마|조언말고|[0-9]|조회|보여줘|바벨|추천중량|번역|공감만|오늘운동|일정|준비운동|통계|거리|치료|재활|부어|쉬어|실신|저려|안전|과제|구종별/.test(
      q
    )
  )
    return false;
  return /(?:목표|우선순위).{0,24}(?:확인할|볼것|먼저|신경|조언|팁|뭐부터|하나만|한가지|어떻게연습)|^(?:다음불펜에서|오늘|지금|이번주)?(?:내가|나는|난)?(?:가장)?(?:(?:뭐부터|먼저|우선)(?:해서)?(?:신경쓸|확인할|연습할|챙길|봐야할)|뭐부터(?:봐|볼|연습))/.test(
    q
  );
}
