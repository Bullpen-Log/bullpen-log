/**
 * 코치 첫 답변 말투 시험의 공통 판정(2026-12-10, docs/work-orders/coach-first-reply-dec10.md) — 시험 전용. 두 시험(요청 조립 · 실제 보내기 길)이 같은 판정을 쓴다.
 * 모델에 실제로 보낸 요청(system 덩이)이 저장된 계정 말투를 하나의 출처(계정 덩이)로만 정하는지 이름 붙은 판정 목록으로 돌려준다 — 빨강 · 초록 모두 같은 판정을 센다.
 * 말투 판정은 문장 끝만 본다(따옴표 안 낱말 · 화면 이름은 보지 않는다).
 */
import { COACH_SYSTEM_BLOCK } from '@/lib/coach/ai-prompt';
import { DEFAULT_STYLE, applyStylePatch, type CoachStyle, type StylePatch } from '@/lib/coach/style';
import type { MockBody } from './coach-first-reply-mock-provider.mts';

/** 실패를 모두 모으는 단언(처음 실패에서 멈추지 않는다 — 고치기 전 빨간 증거에 무엇이 틀렸는지 다 남게) */
export function makeChecker() {
  let passed = 0;
  const failures: string[] = [];
  return {
    check(ok: unknown, what: string) {
      if (ok) passed += 1;
      else failures.push(what);
    },
    finish(title: string, note: string): never {
      if (failures.length) {
        console.error(`${title}: ${failures.length} failed, ${passed} passed`);
        for (const f of failures) console.error(`  ✗ ${f}`);
        process.exit(1);
      }
      console.log(`${title}: ${passed} checks passed (${note})`);
      process.exit(0);
    },
  };
}

export type Speech = 'polite' | 'casual';
export type CoachKey = 'ai' | 'kang' | 'park' | 'choi';
export type Combo = { label: string; style: CoachStyle; patches: StylePatch[]; coach: CoachKey; speech: Speech; strong: boolean };
/** 한 조합 — 앱 설정 화면이 보내는 바꾸기 하나씩(코치 → 말투 → 강한 표현)과 그 결과 */
export const combo = (coach: CoachKey, speech: Speech, strong = false): Combo => {
  const patches: StylePatch[] = [{ coach }, { speech: { coach, value: speech } }, ...(coach === 'kang' ? [{ kangStrong: strong }] : [])];
  return {
    label: `${coach}/${speech}${strong ? '/strong' : ''}`,
    style: patches.reduce<CoachStyle>((s, p) => applyStylePatch(s, p), DEFAULT_STYLE),
    patches,
    coach,
    speech,
    strong: coach === 'kang' && strong,
  };
};
/** 열 가지 조합 = 네 코치 × 존댓말 · 반말 + 김강단 강한 표현 × 두 말투 */
export const TEN: Combo[] = [
  combo('ai', 'polite'),
  combo('ai', 'casual'),
  combo('kang', 'polite'),
  combo('kang', 'casual'),
  combo('kang', 'polite', true),
  combo('kang', 'casual', true),
  combo('park', 'polite'),
  combo('park', 'casual'),
  combo('choi', 'polite'),
  combo('choi', 'casual'),
];

export const sentencesOf = (text: string) =>
  text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.replace(/[\s'"’”」)]+$/g, '').trim())
    .filter(Boolean);
/* 문장 끝의 문장부호 · 말줄임 · 물결 · 따옴표 · 그림 글자는 떼고 끝말만 본다('좋아요!!' · '그렇군요...' · '풀자~' · '해 💪') */
export const coreOf = (s: string) => s.replace(/[\s.?!~…'"’”」)\]\p{Extended_Pictographic}\uFE0F]+$/u, '');
/** 받침이 ㅂ인 글자(합 · 습 · 입 · 십 …) — '니다 · 니까'는 그 뒤에 올 때만 존댓말(합니다 · 입니까). '아니다 · 하니까'는 반말이다 */
const bieupFinal = (ch: string | undefined) => {
  const n = (ch?.codePointAt(0) ?? 0) - 0xac00;
  return n >= 0 && n < 11172 && n % 28 === 17;
};
/**
 * 존댓말 끝 — ~요(이름씨 '중요 · 필요'로 끝나면 아님) · ~죠 · ~시오(하십시오) · ㅂ니다 · ㅂ니까. 그 밖은 반말(해체 · 해라체 · 이름씨 끝)로 센다.
 * 검토 반영(2026-12-11): 예전 식은 끝의 '요 · 니다'만 보아 '하시죠 · 습니까 · 여십시오'를 반말로, '중요.'를 존댓말로, '좋아요!!'를 반말로 갈랐다.
 */
export const endsPolite = (s: string) => {
  const t = coreOf(s);
  if (/(?<!중|필)요$|죠$|시오$/.test(t)) return true;
  return /(니다|니까)$/.test(t) && bieupFinal(t.at(-3));
};
export const endsCasual = (s: string) => coreOf(s) !== '' && !endsPolite(s);
/** 계정 글의 '말투 예' · '강한 표현 예' 줄에서 따옴표 안 예시 문장만 */
export function examplesOf(account: string): string[] {
  return account
    .split('\n')
    .filter((l) => /^(말투 예|강한 표현 예)/.test(l))
    .flatMap((l) => [...l.matchAll(/'([^']+)'/g)].map((m) => m[1]))
    .filter((x) => !x.startsWith('~'));
}

/** 공통 글에 남으면 안 되는 말투 못박기(공통 글은 모든 계정이 같은 캐시 덩이다) */
export const SHARED_REGISTER_PINS: [RegExp, string][] = [
  [/해요체/, "'해요체' 지정"],
  [/모든 문장을\s*'~요'/, "'모든 문장을 ~요로' 지정"],
  [/'~예요'로/, "'~예요'로 답하라는 지정"],
  [/'공 수는 기록 화면에서 적어 주세요'로 맺는다/, '존댓말 고정 맺음 문장'],
  [/던져요'\)/, '존댓말 예시 답(던져요)'],
  [/말씀드리기 어려워요'로만/, '존댓말 예시 문장(말씀드리기 어려워요)'],
];

/** 한 요청이 그 계정의 말투를 하나의 출처로만 정하나 — 이름 붙은 판정 목록(빨강 · 초록 모두 같은 판정을 센다) */
export function voiceChecks(body: MockBody, c: Combo): [string, boolean][] {
  const out: [string, boolean][] = [];
  const sys = body.system ?? [];
  const shared = sys[0]?.text ?? '';
  const account = sys[1]?.text ?? '';
  out.push([`system 덩이가 공통 + 계정 둘(지금 ${sys.length})`, sys.length === 2]);
  out.push(['첫 덩이가 공통 글 그대로', shared === COACH_SYSTEM_BLOCK]);
  out.push(['공통 덩이에 캐시 표시', sys[0]?.cache_control?.type === 'ephemeral']);
  out.push(['계정 덩이에는 캐시 표시가 없음(계정마다 달라 공통 캐시를 깨지 않게)', !sys[1]?.cache_control]);
  for (const [re, what] of SHARED_REGISTER_PINS) out.push([`공통 글에 말투 못박기 없음: ${what}`, !re.test(shared)]);
  out.push(['계정 덩이가 있음', account.startsWith('[내 코치 설정')]);
  out.push([`계정 덩이가 저장된 말투(${c.speech})를 정함`, (c.speech === 'polite' ? /말투: 존댓말/ : /말투: 반말/).test(account)]);
  out.push(['계정 덩이에 반대 말투 지정이 없음', !(c.speech === 'polite' ? /말투: 반말/ : /말투: 존댓말/).test(account)]);
  const ex = examplesOf(account);
  out.push(['계정 덩이에 그 말투의 예시 문장이 있음', ex.length > 0]);
  const wrongEx = ex.flatMap(sentencesOf).filter((s) => (c.speech === 'polite' ? !endsPolite(s) : !endsCasual(s)));
  out.push([`예시 문장이 모두 저장된 말투${wrongEx.length ? ` — 다름: ${wrongEx.map((x) => `'${x}'`).join(', ')}` : ''}`, wrongEx.length === 0]);
  /* 예시는 '말투 예' · '강한 표현 예' 줄에만 — 성격 글 안의 고정 존댓말 예시(예: '…해요.') 금지 */
  const stray = account
    .split('\n')
    .filter((l) => !/^(말투 예|강한 표현 예)/.test(l))
    .flatMap((l) => [...l.matchAll(/\(예: '([^']+)'\)/g)].map((m) => m[1]))
    .flatMap(sentencesOf)
    .filter((s) => (c.speech === 'polite' ? !endsPolite(s) : !endsCasual(s)));
  out.push([`예시 줄 밖에 다른 말투 예시가 없음${stray.length ? ` — 있음: ${stray.map((x) => `'${x}'`).join(', ')}` : ''}`, stray.length === 0]);
  if (c.strong) {
    /* 강한 표현 줄 · 예시 줄 안에서만 본다 — 다른 줄(말투 · 안전 규칙)의 '첫 문장' · '쉬기' 낱말로 통과하지 않게(검토 반영 2026-12-11) */
    const lines = account.split('\n');
    const strongLine = lines.find((l) => l.startsWith('강한 표현: 켜짐')) ?? '';
    const strongEx = lines.find((l) => l.startsWith('강한 표현 예')) ?? '';
    out.push(['강한 표현 켜짐 줄이 있음', strongLine !== '']);
    out.push(['강한 표현 줄: 첫 문장부터 결정 · 할 일을 명령형으로', /첫 문장부터 단호하게/.test(strongLine) && new RegExp(`${c.speech === 'polite' ? '존댓말' : '반말'} 명령형`).test(strongLine)]);
    out.push(['강한 표현 줄: 망설이는 첫 문장(~볼까 · 혹시)을 막음', /볼까/.test(strongLine) && /혹시/.test(strongLine) && /시작하지 않는다/.test(strongLine)]);
    out.push(['강한 표현 줄: 쉬기 · 회복 요청도 똑같이 단호하게 지킴', /원했거나 앱이 쉬라고 하면 그 계획을 똑같이 단호하게 지킨다/.test(strongLine)]);
    out.push(['강한 표현 줄: 사실을 물으면 사실부터 답함', /사실을 물으면 사실부터/.test(strongLine)]);
    out.push(["강한 표현이 허용만 하지 않음('말해도 된다' 없음)", !/말해도 된다/.test(account)]);
    out.push(['강한 표현 예시 줄이 있음', strongEx !== '']);
    out.push(['강한 표현 예시에 쉬는 날 예시가 있음', /'오늘은 쉬(세요|어)\./.test(strongEx)]);
  } else {
    out.push(['강한 표현이 꺼졌으면 켜짐 글이 없음', !/강한 표현: 켜짐/.test(account)]);
  }
  out.push(['앞 대화 · 도구 결과의 말투가 자료일 뿐이라는 규칙', /자료/.test(account) && /앞 대화/.test(account) && /도구 결과/.test(account)]);
  out.push(['설정 안내는 바꿔 달라고 할 때만(평범한 답에 설정 설명 금지)', /바꿔 달라고 할 때만/.test(account) && /설정 이야기를 넣지 않는다/.test(account)]);
  for (const must of ['안전', '동의', '통증', '투구', '개인정보']) out.push([`말투보다 먼저인 규칙에 '${must}'`, account.includes(must)]);
  return out;
}
