import type { ActLogType, OpenScreen } from '@/lib/coach/act';
import { readViewOpen, type ViewId, type ViewParams } from '@/lib/coach/views';

/**
 * 코치 카드(개인 비서 1단계, 2026-11-20 김민: "AI 코치가 싱커 안 개인 비서 — 모든 부분에서 액세스와 컨트롤") — 코치가 도구로 낸 바꾸기 제안 하나.
 * 코치는 바꾸지 않는다: 카드를 만들 뿐이고 선수가 눌러야 실행된다(서버가 그때 다시 확인). 화면 열기 · 투구 기록 초안은 앱이 그 화면을 연다(open).
 * 저장은 CoachMessage.act 칸에 { cards } 로(옛 마디의 act 는 대신 해 주기 하나 — lib/coach/act.ts readAct). 순수 파일 — 앱도 읽는다.
 */
export type CardOpen =
  | { kind: 'screen'; screen: OpenScreen }
  | { kind: 'log'; date: string; type: ActLogType; count: number | null }
  /** 기록 · 화면 하나(COACH-V2-1216) — 주소는 앱이 표(lib/coach/views.ts)로 만든다 */
  | { kind: 'view'; view: ViewId; params: ViewParams }
  /** 코치가 연 화면에서 원래 보던 화면으로 */
  | { kind: 'back' };

/**
 * 실행 영수증(COACH-V2-1216 4단계) — 카드가 커밋될 때 같은 트랜잭션에서 카드에 남긴다. op 는 그 실행의 번호(같은 카드를 다시 눌러도 같다).
 * before(되돌릴 앞 값 — 바꾼 칸만) · ref(기록 번호) · revision(고친 뒤의 판)은 서버에만 있고 앱에는 보내지 않는다. 대화를 지우면 같이 사라진다.
 */
export type CardReceipt = {
  op: string;
  at: string;
  domain: 'pitch' | 'calendar' | 'level' | 'equipment' | 'goal' | 'throw_plan' | 'program' | 'today' | 'week' | 'memory';
  ref: string;
  revision: string;
  before: Record<string, unknown> | null;
  /** 실행한 뒤 앱이 센 값으로 쓴 한 줄 */
  line: string | null;
  /** 다시 불러와야 하는 화면 */
  views: string[];
  /** 이미 되돌렸다 */
  undone?: true;
};
export type ShownReceipt = { op: string; at: string; line: string | null; undo: boolean; undone?: true; views: string[] };
/** 눌러도 되지 않게 된 까닭 — 새 제안으로 바뀜 · 취소함 · 시간이 지남 */
export type CardEnd = 'superseded' | 'cancelled' | 'expired';

/** 확인 표(COACH-V2-5000-R2 P0) — 카드를 저장할 때 묶은 열쇠 · AI 동의 · 로그인 세대. 서버에만 있다(lib/coach/confirm.ts) */
export type CardBind = { nonce: string; grant: string; auth: string };
export const CONFIRM_V = 1;
/** 앱이 실행을 부탁할 때 같이 보내는 확인 — 받은 표와, 화면에 실제로 그린 앞뒤 값 */
export type CardConfirm = { v: typeof CONFIRM_V; token: string; changes: { label: string; from: string; to: string }[] };
export const confirmOf = (c: { confirmToken?: string; changes?: readonly { label: string; from: string; to: string }[] }): CardConfirm | undefined =>
  c.confirmToken ? { v: CONFIRM_V, token: c.confirmToken, changes: (c.changes ?? []).map(({ label, from, to }) => ({ label, from, to })) } : undefined;

export type CoachCard = {
  /** 마디 안에서만 고유('c0' …) */
  id: string;
  /** 낸 도구 이름(lib/coach/tool-defs.ts) — 실행할 때 이 도구의 확인 · 실행을 다시 탄다 */
  tool: string;
  title: string;
  /** 미리보기 줄(무엇이 바뀌나) */
  lines: string[];
  /** 단추 글 */
  cta: string;
  /** 앱이 화면을 여는 카드 — 서버 실행 없음 */
  open?: CardOpen;
  /** 서버 실행 카드의 입력(도구가 거른 값) */
  args?: unknown;
  /** 지우기 · 그만두기처럼 되돌리기 어려운 카드 — 앱이 이 글로 한 번 더 묻는다(4단계 '지우기는 두 번 묻는다') */
  confirm?: string;
  done?: boolean;
  /** 누르기를 잡은 표시(2026-12-11 감사 11) — 실행하는 동안 같은 카드를 두 번 실행하지 않게. 앱에는 보내지 않는다 */
  claim?: { id: string; at: string };
  /** 바뀌는 칸(이름 · 앞 · 뒤) — 고치기 카드가 견주어 보인다 */
  changes?: { label: string; from: string; to: string }[];
  /** 사용자가 이번 말로 열어 달라고 했다 — 앱이 화면이 그대로일 때만 바로 연다 */
  auto?: true;
  /** 이때를 넘기면 누를 수 없다(ISO) */
  expiresAt?: string;
  end?: CardEnd;
  receipt?: CardReceipt;
  bind?: CardBind;
};

/** 한 답에 낼 수 있는 카드 수 */
export const CARDS_MAX = 4;

const str = (v: unknown): v is string => typeof v === 'string';
const ENDS: readonly unknown[] = ['superseded', 'cancelled', 'expired'];
const readReceipt = (v: unknown): CardReceipt | null => {
  const r = v as Partial<CardReceipt> | null;
  return r && typeof r === 'object' && str(r.op) && str(r.at) && str(r.domain) && str(r.ref) && str(r.revision)
    ? { op: r.op, at: r.at, domain: r.domain, ref: r.ref, revision: r.revision, before: r.before && typeof r.before === 'object' ? r.before : null, line: str(r.line) ? r.line : null, views: Array.isArray(r.views) ? r.views.filter(str) : [], ...(r.undone ? { undone: true as const } : {}) }
    : null;
};
const readBind = (v: unknown): CardBind | null => {
  const b = v as Partial<CardBind> | null;
  return b && typeof b === 'object' && str(b.nonce) && str(b.grant) && str(b.auth) ? { nonce: b.nonce, grant: b.grant, auth: b.auth } : null;
};
const readOpen = (v: object): CardOpen | null => {
  const kind = (v as { kind?: unknown }).kind;
  return kind === 'view' || kind === 'back' ? readViewOpen(v) : (v as CardOpen);
};

/** 저장된 act 칸 → 카드들(옛 대신 해 주기 모양이면 null) */
export function readCards(raw: unknown): CoachCard[] | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { cards?: unknown }).cards)) return null;
  return ((raw as { cards: unknown[] }).cards as Record<string, unknown>[])
    .filter((c) => c && typeof c === 'object' && str(c.id) && str(c.tool) && str(c.title) && str(c.cta) && Array.isArray(c.lines))
    .map((c) => ({
      id: c.id as string,
      tool: c.tool as string,
      title: c.title as string,
      lines: (c.lines as unknown[]).filter(str),
      cta: c.cta as string,
      ...(c.open && typeof c.open === 'object' && readOpen(c.open) ? { open: readOpen(c.open)! } : {}),
      ...(c.args !== undefined ? { args: c.args } : {}),
      ...(str(c.confirm) ? { confirm: c.confirm } : {}),
      ...(c.done ? { done: true } : {}),
      ...(c.claim && typeof c.claim === 'object' && str((c.claim as { id?: unknown }).id) && str((c.claim as { at?: unknown }).at)
        ? { claim: { id: (c.claim as { id: string }).id, at: (c.claim as { at: string }).at } }
        : {}),
      ...(Array.isArray(c.changes)
        ? { changes: (c.changes as Record<string, unknown>[]).filter((x) => x && str(x.label) && str(x.from) && str(x.to)).map((x) => ({ label: x.label as string, from: x.from as string, to: x.to as string })) }
        : {}),
      ...(c.auto === true ? { auto: true as const } : {}),
      ...(str(c.expiresAt) ? { expiresAt: c.expiresAt } : {}),
      ...(ENDS.includes(c.end) ? { end: c.end as CardEnd } : {}),
      ...(readReceipt(c.receipt) ? { receipt: readReceipt(c.receipt)! } : {}),
      ...(readBind(c.bind) ? { bind: readBind(c.bind)! } : {}),
    }));
}

/** 영수증에서 앱에 보내는 칸만 */
export const shownReceipt = (r: CardReceipt): ShownReceipt => ({ op: r.op, at: r.at, line: r.line, undo: !r.undone && r.before != null, ...(r.undone ? { undone: true as const } : {}), views: r.views });

/**
 * 이 답이 다룬 기록(COACH-V2-1216 1단계) — 마디의 act 칸에 카드와 같이 남는다. 같은 대화의 다음 말이 '그거'로 가리키고, 다른 대화로는 넘어가지 않는다.
 * evidence 는 답의 숫자가 나온 기록(최대 4) — 앱에는 번호(e0 …)와 이름표만 보내고, 누르면 서버가 지금도 그 사람의 기록인지 다시 본다.
 */
export type TurnRef = { kind: 'pitch'; id: string };
export type Evidence = { id: string; ref: TurnRef; label: string };
const readRef = (v: unknown): TurnRef | null => {
  const r = v as Partial<TurnRef> | null;
  return r && typeof r === 'object' && r.kind === 'pitch' && str(r.id) ? { kind: 'pitch', id: r.id } : null;
};
/** 고르라고 보여 준 목록(COACH-V2-5000-R1 1번) — 번호와 그때의 판. 서버에만 있다(앱 · 모델로 보내지 않는다). '두 번째'는 이 목록에서만 센다 */
export type ShownChoice = { id: string; revision: string };
export const CHOICES_MAX = 12;
export const readChoices = (act: unknown): ShownChoice[] => {
  const list = act && typeof act === 'object' ? (act as { choices?: unknown }).choices : null;
  return Array.isArray(list) ? list.flatMap((x) => (x && str((x as ShownChoice).id) && str((x as ShownChoice).revision) ? [{ id: (x as ShownChoice).id, revision: (x as ShownChoice).revision }] : [])).slice(0, CHOICES_MAX) : [];
};
/** 카드 말고 그 마디에 있던 칸 — act 를 고쳐 쓸 때 그대로 다시 싣는다 */
export const keptOf = (act: unknown) => ({ focus: readFocus(act), evidence: readEvidence(act), choices: readChoices(act) });
/** 고치기 · 되돌리기 카드가 사는 시간 */
export const PROPOSAL_MS = 30 * 60_000;
export const readFocus = (act: unknown): TurnRef | null => (act && typeof act === 'object' ? readRef((act as { focus?: unknown }).focus) : null);
export function readEvidence(act: unknown): Evidence[] {
  const list = act && typeof act === 'object' ? (act as { evidence?: unknown }).evidence : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((e) => {
    const ref = readRef((e as { ref?: unknown } | null)?.ref);
    return ref && str((e as { id?: unknown }).id) && str((e as { label?: unknown }).label) ? [{ id: (e as { id: string }).id, ref, label: (e as { label: string }).label }] : [];
  }).slice(0, 4);
}

export type ShownCard = Omit<CoachCard, 'args' | 'claim' | 'receipt' | 'bind'> & { liveSessionId?: string; receipt?: ShownReceipt; /** 누를 때 돌려보내는 확인 표(선택 칸 — 옛 앱은 모른다) */ confirmToken?: string };
/** 앱에 보낼 때는 서버 실행 입력(args) · 묶음(bind) · 되돌릴 앞 값(receipt 의 서버 칸)을 뺀다. 시간이 지난 제안은 지남으로 보인다 */
export function shownCard(card: CoachCard, token: string | null = null, now: Date = new Date()): ShownCard {
  const c: Partial<CoachCard> & { liveSessionId?: string } = { ...card };
  const args=card.args as {kind?:string;view?:{sessionId?:string}}|undefined;
  if (card.tool === 'change_today' && args?.kind === 'live') c.liveSessionId = args.view?.sessionId;
  delete c.args;
  delete c.claim;
  delete c.receipt;
  delete c.bind;
  const end = card.end ?? (!card.done && card.expiresAt && Date.parse(card.expiresAt) <= now.getTime() ? ('expired' as const) : undefined);
  return { ...(c as Omit<CoachCard, 'args' | 'claim' | 'receipt' | 'bind'>), ...(end ? { end } : {}), ...(token && !card.done && !end ? { confirmToken: token } : {}), ...(card.receipt ? { receipt: shownReceipt(card.receipt) } : {}) };
}
/** 새 제안이 나오거나 사용자가 무르면 함께 무효가 되는 카드 — 저장된 기록의 판에 묶여 있다 */
export const BOUND_TOOLS: ReadonlySet<string> = new Set(['edit_pitch_log', 'undo_change']);
