import 'server-only';
import { focusIntent, focusVersion, planFocus, focusParts } from '@/lib/coach/coaching-focus';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { cardCopyOf } from '@/lib/coach/card-copy';
import type { CardReceipt, CoachCard } from '@/lib/coach/card';
import type { CoachLocale } from '@/lib/coach/locale';
import { hasHealthWords } from '@/lib/coach/goal';
import { coachDay } from '@/lib/coach/period';
import { toDateKey } from '@/lib/pitch-stats';
import { MEMORY_MAX, isPreference, memoryEnd, askedToForget, askedToRemember, checkMemory, type MemoryWhy } from '@/lib/coach/memory';
import { editMemory, supportsDeadline, addMemory, deleteMemory, memoriesOf, memoryOn, memoryReady, type MemoryError } from '@/lib/coach/memory-db';
import { copyOf } from '@/lib/coach/server-copy';

/** 기억 도구 — 읽기는 번호를 붙인 목록, 바꾸기는 카드 하나(저장할 · 지울 글을 그대로 보이고 확인받는다). 모델에는 줄 번호만 준다(저장 번호는 서버만) */
const NOT_READY = '이 앱에는 아직 기억 기능이 없다. 기억했다 · 기억하겠다고 말하지 않는다. 이 대화 안에서만 이어서 쓸 수 있다고 말한다.';
const OFF = '기억 기능이 꺼져 있다. 지금은 기억에서 선호를 확인하거나 새로 저장할 수 없다. 이전 저장이나 삭제 여부는 단정하지 않는다. 코치 설정의 ‘코치가 기억하는 것’에서 직접 켤 수 있다(open_view coach_memory).';
const WHY: Record<MemoryWhy, string> = {
  empty: '저장할 말이 없다. 무엇을 기억할지 한 번만 묻는다.',
  long: '너무 길다. 짧게 줄여 달라고 한다.',
  'not-said': '사용자가 이번 말에서 실제로 한 말이 아니다. 짐작한 까닭이나 요약은 저장하지 않는다. 사용자가 한 말 그대로만 text 에 넣는다.',
  health: '몸 상태 · 통증은 기억에 두지 않는다. 오늘 체크인에 적어 달라고 한다(open_screen checkin).',
  contact: '연락처 · 주소 · 링크 · 비밀번호 · 다른 기관 이름은 저장하지 않는다고 말한다.',
  order: '안전 규칙이나 확인 절차를 바꾸는 말은 기억으로 저장하지 않는다고 말한다.',
};
export async function readMemory(userId: string): Promise<{ text: string; error?: boolean }> {
  if (!(await memoryReady(prisma))) return { text: NOT_READY, error: true };
  if (!(await memoryOn(prisma, userId))) return { text: OFF };
  const list = await memoriesOf(prisma, userId);
  return { text: list.length ? ['기억하고 있는 것(번호 | 글 | 확인한 날 | 구분 | 기한):', ...list.map((m, i) => `${i + 1} | ${m.text} | ${toDateKey(m.confirmedAt)} | ${isPreference(m.text) ? '선호' : '기억'} | ${m.until ?? '삭제 전까지'}`)].join('\n') : '기억하고 있는 것이 없다.' };
}
export async function proposeMemory(userId: string, said: string, input: { kind: 'add' | 'forget'; text: string | null; pick: number | null }, locale: CoachLocale): Promise<{ card: Omit<CoachCard, 'id'> } | { refuse: string }> {
  if (!(await memoryReady(prisma))) return { refuse: NOT_READY };
  const L = cardCopyOf(locale);
  const M = L.memory;
  if (input.kind === 'forget') {
    if (!askedToForget(said)) return { refuse: '사용자가 이번 말에서 기억을 지워 달라고 하지 않았다.' };
    const list = await memoriesOf(prisma, userId);
    const m = input.pick != null ? list[input.pick - 1] : list.length === 1 ? list[0] : undefined;
    if (!m) return { refuse: list.length ? '무엇을 지울지 정해지지 않았다. read_memory 로 목록을 보고 한 번만 묻는다.' : '기억하고 있는 것이 없다.' };
    return { card: { tool: 'memory', title: M.forgetTitle, lines: [M.scopeLine], changes: [{ label: M.label, from: m.text, to: M.none }], cta: L.cta.delete, confirm: M.forgetConfirm, args: { kind: 'forget', id: m.id, revision: m.revision } } };
  }
  if (askedToRemember(said) && hasHealthWords(said)) return { refuse: WHY.health };
  if (!(await memoryOn(prisma, userId))) return { refuse: OFF };
  if (!askedToRemember(said)) return { refuse: '사용자가 이번 말에서 기억해 달라고 하지 않았다. 먼저 나서서 저장하지 않는다.' };
  const c = checkMemory(input.text, said);
  if (!c.ok) return { refuse: WHY[c.why] };
  const day = coachDay();
  const until = memoryEnd(said, day);
  const excerpt = memoryEnd(c.text, day);
  if (until === false || excerpt === false || (excerpt && excerpt !== until)) return { refuse: '기간이 불분명하다. 오늘만, 이번 주까지, 며칠간 또는 계속 중 언제까지 기억할지 묻는다.' };
  if (until && !(await supportsDeadline(prisma))) return { refuse: '기간을 정한 기억을 아직 저장할 수 없어 저장하지 않았다.' };
  const period = locale === 'ko' ? (until ? until + '까지' : '삭제 전까지') : locale === 'ja' ? (until ? until + 'まで' : '削除するまで') : (until ? 'Through ' + until : 'Until deleted');
  const kind = isPreference(c.text) ? { ko: '선호', en: 'Preference', ja: '好み' }[locale] : M.label;
  const scope = { ko: '대화에서만 참고해요. 운동 설정은 그대로예요.', en: 'For chat only. Workout settings stay the same.', ja: '会話の参考にします。運動設定は変わりません。' }[locale];
  const list = await memoriesOf(prisma, userId);
  if (list.some((m) => m.text === c.text)) return { refuse: '이미 기억하고 있는 말이다.' };
  if (list.length >= MEMORY_MAX) return { refuse: `${MEMORY_MAX}개까지 기억한다. 설정에서 하나를 지워야 더 넣을 수 있다.` };
  return { card: { tool: 'memory', title: M.addTitle, lines: [period, scope, M.whereLine], changes: [{ label: kind, from: M.none, to: c.text }], cta: L.cta.save, args: { kind: 'add', text: c.text, until } } };
}

// Only this server route constructs a focus card. Model tool inputs still
// use proposeMemory and cannot supply a row id, revision or replacement.
export async function proposeFocus(userId:string, intent:NonNullable<ReturnType<typeof focusIntent>>, casual:boolean):Promise<{reply:string; card?:CoachCard}> {
  if (!(await memoryReady(prisma)) || !(await memoryOn(prisma,userId))) {
    const tip=casual?'이 대화에서만 참고할 수 있어. 다음에도 이어가려면 코치 설정에서 기억을 켜 줘.':'이 대화에서만 참고할 수 있어요. 다음에도 이어가려면 코치 설정에서 기억을 켜 주세요.';
    return {reply:intent.mode==='show'?(casual?'지금은 저장된 목표를 확인할 수 없어.':'지금은 저장된 목표를 확인할 수 없어요.'):tip};
  }
  const list=await memoriesOf(prisma,userId);
  const plan=planFocus(intent,list,casual);
  if(!plan.text)return {reply:plan.reply};
  if(!plan.target&&list.length>=MEMORY_MAX)return {reply:casual?'기억이 가득 찼어. 코치 설정에서 먼저 정리해 줘.':'기억이 가득 찼어요. 코치 설정에서 먼저 정리해 주세요.'};
  if(plan.until&&!(await supportsDeadline(prisma)))return {reply:casual?'지금은 기간을 정해 저장할 수 없어.':'지금은 기간을 정해 저장할 수 없어요.'};
  return {reply:plan.reply,card:{id:'c0',tool:'memory',title:'코칭 목표',cta:'목표 저장',
    lines:[plan.until?plan.until+'까지 적용한 뒤 원래 목표로 돌아가요.':'변경하거나 삭제할 때까지 기억해요.', '왼쪽 목표부터 우선해요. 운동 일정은 그대로예요.'],
    changes:[{label:'우선순위',from:plan.from,to:plan.to}],
    args:{kind:'focus',text:plan.text,until:plan.until,version:focusVersion(list),target:plan.target?.id??null}}};
}

const STALE: ReadonlySet<MemoryError> = new Set(['gone', 'off', 'same', 'full']);
export function prepareMemoryCard(userId: string, a: Record<string, unknown>, locale: CoachLocale): { write: (tx: Prisma.TransactionClient) => Promise<{ ok: true; receipt: Omit<CardReceipt, 'op' | 'at'> } | { error: string; code?: 'stale' }>; after: () => Promise<void> } {
  const M = cardCopyOf(locale).memory;
  return {
    write: async (tx) => {
      if (!(await memoryReady(tx))) return { error: copyOf('cardCannotRun', locale) };
      if (a.kind==='focus') {
        const stale={error:copyOf('stateChanged',locale),code:'stale' as const};
        if(!(await memoryOn(tx,userId))||typeof a.text!=='string'||!focusParts(a.text))return stale;
        const list=await memoriesOf(tx,userId);
        if(focusVersion(list)!==a.version)return stale;
        const existing=list.find(row=>row.id===a.target);
        const until=typeof a.until==='string'?a.until:null;
        if(a.target!==null&&(!existing||!focusParts(existing.text)||(existing.until??null)!==until))return stale;
        const saved=existing?await editMemory(tx,userId,{id:existing.id,revision:existing.revision,text:a.text,source:'chat'}):await addMemory(tx,userId,a.text,'chat',until);
        if(!saved.ok)return stale;
        return {ok:true,receipt:{domain:'memory',ref:'me',revision:'',before:null,line:'코칭 목표를 저장했어요.',views:['coach-memory']}};
      }
      const r = a.kind === 'forget' ? await deleteMemory(tx, userId, { id: String(a.id), revision: Number(a.revision) }) : await addMemory(tx, userId, String(a.text), 'chat', typeof a.until === 'string' ? a.until : null);
      if (!r.ok) return { error: copyOf('stateChanged', locale), ...(STALE.has(r.why) ? { code: 'stale' as const } : {}) };
      /* 되돌리기를 두지 않는다 — 지운 글의 사본을 영수증에 남기지 않으려고 */
      return { ok: true, receipt: { domain: 'memory', ref: 'me', revision: '', before: null, line: a.kind === 'forget' ? M.forgotLine : M.savedLine, views: ['coach-memory'] } };
    },
    after: async () => {},
  };
}
