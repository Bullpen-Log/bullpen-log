import type {
  checkCoachRecord,
  loadCoachStyle,
  loadCoachThread,
  loadCoachThreads,
  searchCoachChats,
  sendCoachMessage,
  setCoachStyle,
} from '@/app/actions/coach-chat';
import type { loadCoachNotify, replyCoachNudge, setCoachNotify } from '@/app/actions/coach-notify';
import { aiResetAt } from '@/lib/coach/ai-gate';
import type { CoachLocale } from '@/lib/coach/locale';
import { coachName } from '@/lib/coach/names';
import { ROUGH_PUSH_V, applyNotifyPatch, effectiveStarts, readNotifyPatch, readNotifyPrefs, type NotifyPrefs } from '@/lib/coach/notify-prefs';
import { NUDGE_KINDS_OF, type CoachNotifyView } from '@/lib/coach/notify-view';
import { ROUGH_START } from '@/lib/coach/proactive-copy';
import { localPartsOf } from '@/lib/coach/proactive-time';
import {
  COACH_IDS,
  DEFAULT_STYLE,
  TOUGH_WARNING_V,
  applyStylePatch,
  effectiveStyle,
  readStylePatch,
  speechLabel,
  strengthOf,
  strongCopy,
  stylePreview,
  type CoachStyle,
} from '@/lib/coach/style';
import { readAttach } from '@/lib/coach/attach';
import { startersOf } from '@/lib/coach/starters';
import { SEARCH_PAGE, readSource, searchQueryOf, snippetAround, titleFromText, withMainSlot, type ThreadSource } from '@/lib/coach/thread-rules';
import { DEFAULT_TIME_ZONE, deviceTimeZone } from '@/lib/time-zone';
import { fixtureConsent, onCoachLocalReset, type CoachLocal } from '~/coach/chat-fixture';
import type { StyleView } from './style-draft';

/**
 * 개발 빌드 전용 '이 기기 안의 코치'(2026-12-08 대화 화면 검수, coach/chat-fixture.ts CoachLocal) — coach-chat · coach-notify 서버 동작과 같은 모양으로 답한다.
 * 이 기기 메모리에만 있고(앱을 끄면 사라진다) 공유 DB · AI 를 부르지 않는다. 진짜 대화 화면 · 목록 · 메뉴 · 기록 띠 · 보내기 · 다시 보내기가 그대로 돈다.
 * - 보낸 글에 '연결 끊김'이 있으면 첫 보내기를 신호 끊김처럼 실패시킨다(다시 보내기는 된다). 답은 약 2.4초 뒤(읽던 자리 시험).
 * - 기록: velocity · fx-velocity-1019 → '10월 19일 구속 측정 · 2구'(이 시험 기록의 값), 그 밖의 id → 확인할 수 없음.
 * - 2026-12-09 메인 대화 · 내 코치: 서버와 같은 규칙으로 메인을 고른다(가장 최근 그냥 대화, 없으면 빈 메인). 답은 보낼 때의 코치 · 말투 · 세기로 만든
 *   '[시험 답 · 코치 · 말투]' 한 줄(서버 미리보기 글 — AI 아님). local-save-fail 은 코치 설정 첫 저장만 실패한다.
 * - 2026-12-09 R2: AI 끄기는 서버처럼 모든 대화(메인까지)를 지운다 — 다음에 읽으면 새 번호의 빈 메인. 없는 대화를 읽거나 보내면 '없음' + 지금 메인 번호.
 *   local-stale-main: 메인에 처음 보낼 때 '다른 기기에서 AI 를 껐다 켠' 것처럼 메인을 새 번호로 바꾼다. local-many: 오래된 메인 + 더 새 주제 대화 205개(목록 상한 200).
 * - 2026-12-11 COACH-FINAL-DEC11: 언어는 부르는 쪽이 넘긴다(앱 언어 — 서버가 머리글 x-bp-lang 으로 받는 것과 같다). 코치 이름 · 동의 글 · 시험 답이 그 언어.
 *   내 코치 값은 약속 모양(kangTough · strength · toughWarningV · locale) — 거친 코칭은 서버와 같은 readStylePatch · applyStylePatch 로만 켜진다.
 *   local-legacy: 김강단 + 예전 판의 단호한 말투(확인 전) · local-tough: 김강단 거친 코칭 확인함 + 시간 알림 켜짐(다른 시간대 · 거친 잠금 화면 문구 고를 수 있음).
 *   coach-notify: loadCoachNotify · setCoachNotify(서버와 같은 readNotifyPatch · applyNotifyPatch — needs-tz · needs-tough · no-suggestion) · replyCoachNudge.
 */
type ThreadsResult = Extract<Awaited<ReturnType<typeof loadCoachThreads>>, { ok: true }>;
type ThreadResult = Extract<Awaited<ReturnType<typeof loadCoachThread>>, { ok: true }>;
type Msg = ThreadResult['messages'][number];
type Thread = { id: string; title: string; kind: 'chat' | 'nudge'; lastActiveAt: number; source: ThreadSource | null; messages: Msg[]; unreadIds: string[]; main?: boolean };

const consentFor = (locale: CoachLocale) => fixtureConsent(locale, 'local-fixture');

/** 서버 글 흉내(시험용) — 요청 언어로 */
const SERVER_TEXT: Record<CoachLocale, { block: string; gone: string; mainRename: string; record: string; empty: string; long: string; invalidStyle: string; invalid: string; tz: string; tough: string; suggestion: string; inactive: string; reply: string; testReply: string; firm: string }> = {
  ko: {
    block: '오늘은 코치와 더 이야기할 수 없습니다. 내일 다시 이어서 하십시오.',
    gone: '이 대화는 지워졌습니다.',
    mainRename: '메인 대화는 이름을 바꿀 수 없습니다.',
    record: '이 기록을 확인할 수 없습니다.',
    empty: '할 말을 적어 주십시오.',
    long: '500자 안으로 적어 주십시오.',
    invalidStyle: '지원하지 않는 설정입니다. 다시 고르십시오.',
    invalid: '이 설정은 저장할 수 없습니다.',
    tz: '시간대를 먼저 확인하십시오.',
    tough: '김강단 코치의 강한 표현을 먼저 켜야 합니다.',
    suggestion: '지금은 제안할 시각이 없습니다.',
    inactive: '지금 코치에게는 시작 알림이 없습니다.',
    reply: '이 응답은 받을 수 없습니다.',
    testReply: '시험 답',
    firm: '이전 강한 표현',
  },
  en: {
    block: 'You can’t talk with your coach any more today. Please continue tomorrow.',
    gone: 'This chat was deleted.',
    mainRename: 'The main chat can’t be renamed.',
    record: 'This record can’t be verified.',
    empty: 'Please type a message.',
    long: 'Please keep it under 500 characters.',
    invalidStyle: 'That setting isn’t supported. Please choose again.',
    invalid: 'This setting can’t be saved.',
    tz: 'Confirm your time zone first.',
    tough: 'Turn on tough coaching for Frank Davis first.',
    suggestion: 'There’s no time to suggest right now.',
    inactive: 'Your current coach doesn’t send start reminders.',
    reply: 'That answer can’t be saved.',
    testReply: 'Test reply',
    firm: 'earlier firm style',
  },
  ja: {
    block: '今日はこれ以上コーチと話せません。明日また続けてください。',
    gone: 'この会話は削除されました。',
    mainRename: 'メインの会話は名前を変更できません。',
    record: 'この記録を確認できません。',
    empty: 'メッセージを入力してください。',
    long: '500文字以内で入力してください。',
    invalidStyle: 'その設定には対応していません。もう一度選んでください。',
    invalid: 'この設定は保存できません。',
    tz: '先にタイムゾーンを確認してください。',
    tough: '先に佐藤 毅の強い口調をオンにしてください。',
    suggestion: '今は提案できる時刻がありません。',
    inactive: '現在のコーチには開始の通知がありません。',
    reply: 'この回答は保存できません。',
    testReply: 'テスト返信',
    firm: '以前の強めの口調',
  },
};

const RECORD_ID = 'fx-velocity-1019';
const RECORD_LABEL = '10월 19일 구속 측정 · 2구';
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** more — 저장된 만든 때 · 쓴 코치(COACH-DM-1212 날짜 줄 · 묶음 · 작은 얼굴 확인용, 서버처럼 마디마다) */
const msg = (id: string, role: 'user' | 'coach', text: string, cards: Msg['cards'] = [], more: { at?: number; author?: Msg['author'] } = {}): Msg =>
  ({ id, role, text, adjusts: [], goal: null, act: null, cards, author: role === 'coach' ? (more.author === undefined ? 'ai' : more.author) : null, ...(more.at ? { at: new Date(more.at).toISOString() } : {}) }) as Msg;
/** 이 기기 시간대로 며칠 전 몇 시 몇 분(시험 대화의 날짜 줄) — 오늘이면 지금보다 앞이 되게 지금에서 뺀다 */
const dayAt = (now: number, daysAgo: number, h: number, m: number, sec = 0): number => {
  if (daysAgo === 0) return Math.min(now - 60_000, new Date(new Date(now).setHours(h, m, sec, 0)).getTime());
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, sec, 0);
  return d.getTime();
};

const LONG_TITLE = '목요일 불펜에서 착지 균형 잡기와 다음 주 투구 수 조절 이야기';

function longThread(now: number): Thread {
  const id = ids(1);
  /* 사흘에 걸친 대화(COACH-DM-1212) — 그제 저녁 · 어제 밤 · 오늘. 둘째 답은 다른 코치(강단)가, 넷째 답은 누가 썼는지 모르는 옛 답 */
  const when: Record<number, [number, number, number]> = { 1: [2, 19, 5], 2: [2, 19, 6], 3: [2, 19, 40], 4: [2, 19, 41], 5: [1, 22, 10], 6: [1, 22, 11], 7: [0, 0, 5], 8: [0, 0, 6], 9: [0, 0, 20], 10: [0, 0, 21], 11: [0, 0, 22] };
  const who: Record<number, Msg['author']> = { 2: 'kang', 4: null };
  const m = (k: number, role: 'user' | 'coach', text: string, cards?: Msg['cards']) => {
    const [d, h, mm] = when[k];
    /* 오늘 마디는 지금부터 거꾸로(자정 직후에 열어도 오늘 안) */
    const at = d === 0 ? now - (12 - k) * 60_000 : dayAt(now, d, h, mm);
    return msg(`${id}-m${k}`, role, text, cards, { at, ...(k in who ? { author: who[k] } : {}) });
  };
  return {
    id,
    title: LONG_TITLE,
    kind: 'chat',
    lastActiveAt: now - 20 * 60_000,
    source: null,
    unreadIds: [],
    messages: [
      m(1, 'user', '이번 주 불펜은 두 번만 할래'),
      m(2, 'coach', '좋아요. 화요일과 금요일에 불펜을 두고, 사이 날은 가볍게 회복 운동으로 둘게요.\n\n바꾸고 싶은 날이 생기면 그날 아침에 말해 주세요.'),
      m(3, 'user', '목요일 불펜에서 착지 균형 신경 써 볼게'),
      m(
        4,
        'coach',
        '착지할 때 앞발 안쪽으로 무게가 실리는지만 봐 주세요. 한 번에 여러 가지를 고치려 하면 오히려 흔들려요.\n\n볼 것 세 가지:\n- 앞발이 닿는 순간 무릎이 안쪽으로 무너지지 않는지\n- 글러브 팔이 몸 쪽으로 당겨지는지\n- 던진 뒤 한 발로 1초 버틸 수 있는지\n\n끝나고 어땠는지 한 줄 남겨 주면 다음 주에 이어서 볼게요.'
      ),
      m(5, 'user', '해 봤는데 세 번째가 잘 안 돼'),
      m(
        6,
        'coach',
        '처음엔 다들 그래요. 던진 뒤 버티기가 안 되면 착지 순간 몸이 이미 앞으로 쏠린 거예요.\n\n다음 불펜 전에 한 발 착지 드릴을 10번만 먼저 해 보세요. 공 없이 해도 괜찮아요.',
        [{ id: 'c1', title: '오늘 운동에서 한 발 착지 드릴 보기', lines: ['트레이닝 화면을 열어요.'], cta: '오늘 운동 열기', open: { kind: 'screen', screen: 'training' }, done: false } as unknown as Msg['cards'][number]]
      ),
      m(7, 'user', '다음 주 투구 수는 어떻게 할까?'),
      m(
        8,
        'coach',
        '이번 주 두 번의 불펜이 무리 없이 끝났다면 다음 주에도 두 번, 한 번에 30~35구가 적당해요.\n\n1. 화요일: 30구, 착지 균형 위주\n2. 금요일: 35구, 마지막 10구만 세게\n\n팔이 무겁게 느껴지는 날은 체크인에 남겨 주면 그날 일정을 줄일게요.'
      ),
      m(9, 'user', '좋아 그렇게 하자'),
      m(10, 'coach', '정리해 둘게요. 화요일 아침에 오늘 불펜 이야기를 다시 꺼낼게요. 오늘은 가볍게 쉬어요.'),
      m(11, 'coach', '참, 오늘 체크인을 아직 안 했다면 자기 전에 한 줄만 남겨 주세요.'),
    ],
  };
}

function manyTopics(now: number): Thread[] {
  return Array.from({ length: 205 }, (_, i) => ({
    id: ids(1000 + i),
    title: `주제 대화 ${String(i + 1).padStart(3, '0')}`,
    kind: 'chat' as const,
    lastActiveAt: now - (i + 1) * 60_000,
    source: null,
    unreadIds: [],
    messages: [msg(`${ids(1000 + i)}-m1`, 'user', `주제 ${i + 1}`), msg(`${ids(1000 + i)}-m2`, 'coach', '시험 답이에요.')],
  }));
}

/** 시험 습관 시각 제안 — 평일 19:00(받거나 넘기면 다시 내밀지 않는다, 서버 lib/coach/habit.ts 와 같은 모양) */
const HABIT = { key: 'fixture-weekday-1140', days: [1, 2, 3, 4, 5], minute: 19 * 60 };

function styleOf(f: CoachLocal): CoachStyle {
  const base: CoachStyle = { ...DEFAULT_STYLE, speech: { ...DEFAULT_STYLE.speech } };
  if (f === 'local-legacy') return { ...base, coach: 'kang', kangStrong: true, kangTough: false, toughAck: null };
  if (f === 'local-tough') return { ...base, coach: 'kang', speech: { ...base.speech, kang: 'casual' }, kangStrong: true, kangTough: true, toughAck: { v: TOUGH_WARNING_V, at: new Date(0).toISOString() } };
  return base;
}

function notifyOf(f: CoachLocal): NotifyPrefs {
  const p = readNotifyPrefs(null);
  /* 거친 코칭 계정 — 시간 알림을 켜 둔 다른 시간대(이 기기 시간대로 바꾸기 단추가 보인다) · 화 · 목 저녁 7시 시작 */
  if (f === 'local-tough') return { ...p, on: true, tz: deviceTimeZone() === 'America/Chicago' ? 'Asia/Seoul' : 'America/Chicago', start: [null, null, 19 * 60, null, 19 * 60, null, null] };
  return p;
}

function scene(f: CoachLocal) {
  const now = Date.now();
  const threads: Thread[] =
    f === 'local-many'
      ? [{ ...longThread(now), lastActiveAt: now - 40 * 86_400_000, main: true }, ...manyTopics(now)]
      : f === 'local' || f === 'local-save-fail' || f === 'local-stale-main' || f === 'local-legacy' || f === 'local-tough'
      ? [
          longThread(now),
          {
            id: ids(2),
            title: '요즘 나 어때?',
            kind: 'chat',
            lastActiveAt: now - 26 * 3600_000,
            source: null,
            unreadIds: [],
            messages: [msg(`${ids(2)}-m1`, 'user', '요즘 나 어때?'), msg(`${ids(2)}-m2`, 'coach', '이번 주 투구 수는 지난주와 비슷하고, 체크인 컨디션은 조금 올랐어요. 지금 흐름이면 일정대로 가도 좋아요.')],
          },
          {
            id: ids(3),
            title: '10월 19일 구속 기록 질문',
            kind: 'chat',
            lastActiveAt: now - 3 * 86_400_000,
            source: { kind: 'velocity', id: RECORD_ID },
            unreadIds: [],
            messages: [
              msg(`${ids(3)}-m1`, 'user', '이 기록에서 최고와 평균 구속은 어떻게 봐야 해?'),
              msg(`${ids(3)}-m2`, 'coach', '두 구만 잰 날이라 평균보다 최고 구속을 참고로만 봐 주세요. 다음 측정에서 5구 넘게 재면 흐름을 같이 볼 수 있어요.'),
            ],
          },
        ]
      : [];
  return {
    threads,
    consented: f !== 'local-consent',
    left: f === 'local-limit' ? 1 : 12,
    failed: new Set<string>(),
    seq: 0,
    style: styleOf(f),
    failSave: f === 'local-save-fail',
    /** 다른 기기에서 AI 를 껐다 켤 차례(local-stale-main — 메인에 처음 보낼 때 한 번) */
    staleOnSend: f === 'local-stale-main',
    /** 메인 세대 — AI 끄기마다 새 번호의 메인 */
    mainGen: 0,
    /** 없는 대화를 읽은 횟수(진단 — 끝없이 다시 고르는지 Metro 로그로 본다) */
    missingLoads: 0,
    /** 코치가 먼저 말 걸기(우산) · 시간 알림 설정 · 오늘 답 · 푸시 받을 기기 */
    nudges: true,
    notify: notifyOf(f),
    todayReply: null as { date: string; kind: 'done' | 'skip' } | null,
    hasPush: true,
  };
}

const MAIN_TITLE = '메인 대화';
/** 서버 ensureMain 과 같은 규칙 — 메인이 없으면 가장 최근 그냥 대화(기록 · 먼저 말 건 대화 아님), 그것도 없으면 빈 메인 */
function ensureMain(): Thread {
  const found = state.threads.find((t) => t.main);
  if (found) return found;
  const cand = [...state.threads].filter((t) => t.kind === 'chat' && !t.source).sort((a, b) => b.lastActiveAt - a.lastActiveAt || a.id.localeCompare(b.id))[0];
  if (cand) {
    cand.main = true;
    return cand;
  }
  const t: Thread = { id: ids(500 + state.mainGen), title: MAIN_TITLE, kind: 'chat', lastActiveAt: Date.now(), source: null, messages: [], unreadIds: [], main: true };
  state.threads.push(t);
  return t;
}
/* 서버처럼 메인 제목은 저장된 한국어 그대로 — 앱이 언어에 맞춰 다시 그린다(coach/i18n.ts mainTitle) */
const label = (t: Thread) => (t.main ? MAIN_TITLE : t.title);
/** 내 코치 값 — 약속 모양(app/actions/coach-chat.ts CoachStyleView) */
export const fixtureStyleView = (s: CoachStyle, locale: CoachLocale): StyleView => {
  const e = effectiveStyle(s);
  return {
    coach: s.coach,
    name: coachName(s.coach, locale).full,
    speech: { ...s.speech },
    kangStrong: s.kangStrong,
    strong: e.strong,
    strength: e.strength,
    kangTough: s.kangStrong && s.kangTough === true && s.toughAck?.v === TOUGH_WARNING_V,
    toughWarningV: TOUGH_WARNING_V,
    locale,
  };
};

let state = scene('local');
onCoachLocalReset((f) => {
  state = scene(f);
});

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const find = (id: unknown) => state.threads.find((t) => t.id === id) ?? null;
const recordOf = (s: ThreadSource | null) => (s ? (s.kind === 'velocity' && s.id === RECORD_ID ? { ok: true as const, label: RECORD_LABEL } : { ok: false as const }) : null);
/* 하루 상한이면 서버처럼 다음 한국 자정을 다시 쓸 수 있는 때로(UX-135 2) */
const general = (locale: CoachLocale) => ({
  consented: state.consented,
  consent: consentFor(locale),
  block: state.left > 0 ? null : SERVER_TEXT[locale].block,
  left: state.left,
  resetAt: state.left > 0 ? null : (aiResetAt('daily', new Date())?.toISOString() ?? null),
  blockWhy: state.left > 0 ? null : ('daily' as const),
  nudges: state.nudges,
});

/** 서버 dropAllThreads 와 같다 — 모든 대화(메인까지) · 마디를 지우고 다음 메인은 새 번호 */
function dropAll() {
  state.threads = [];
  state.mainGen++;
}

/* ─── 코치 알림 시간(coach-notify) — 서버와 같은 바꾸기 규칙(lib/coach/notify-prefs.ts) ─── */
const notifyTz = () => state.notify.tz ?? deviceTimeZone() ?? DEFAULT_TIME_ZONE;
const todayKey = () => localPartsOf(new Date(), notifyTz()).date;
const toughOn = () => strengthOf(state.style) === 'tough';
/** 아직 받거나 넘기지 않은 습관 시각 제안 */
const habitOffer = () => (state.notify.habit.taken.includes(HABIT.key) || state.notify.habit.dismissed.includes(HABIT.key) ? null : HABIT);

function notifyView(locale: CoachLocale): CoachNotifyView {
  const p = state.notify;
  const today = todayKey();
  return {
    nudges: state.nudges,
    on: p.on,
    tz: p.tz,
    deviceTz: deviceTimeZone(),
    locale,
    quiet: { ...p.quiet },
    mode: p.mode,
    pausedUntil: p.pausedUntil,
    weekly: { ...p.weekly },
    start: effectiveStarts(p),
    evening: p.evening,
    preview: p.preview,
    roughPush: p.roughPush !== null && p.roughPush.v === ROUGH_PUSH_V,
    roughAvailable: state.style.coach === 'kang' && toughOn(),
    roughAckV: ROUGH_PUSH_V,
    roughSample: ROUGH_START[locale],
    habit: habitOffer(),
    hasPush: state.hasPush,
    coach: state.style.coach,
    kinds: [...NUDGE_KINDS_OF[state.style.coach]],
    todayReply: state.todayReply?.date === today ? state.todayReply.kind : null,
    today,
  };
}

async function localNotifyCall(name: string, args: unknown[], locale: CoachLocale): Promise<unknown> {
  await wait(name === 'setCoachNotify' ? 350 : 180);
  const text = SERVER_TEXT[locale];
  switch (name) {
    case 'loadCoachNotify':
      return { ok: true, view: notifyView(locale) } satisfies Awaited<ReturnType<typeof loadCoachNotify>>;
    case 'setCoachNotify': {
      const p = readNotifyPatch(args[0]);
      if (!p) return { ok: false, error: text.invalid, code: 'invalid' } satisfies Awaited<ReturnType<typeof setCoachNotify>>;
      const r = applyNotifyPatch(state.notify, p, { today: todayKey(), toughOn: state.style.coach === 'kang' && toughOn(), now: new Date().toISOString(), habitPick: habitOffer() });
      if (!r.ok) {
        const error = r.error === 'needs-tz' ? text.tz : r.error === 'needs-tough' ? text.tough : text.suggestion;
        return { ok: false, error, code: r.error } satisfies Awaited<ReturnType<typeof setCoachNotify>>;
      }
      state.notify = r.prefs;
      return { ok: true, view: notifyView(locale) } satisfies Awaited<ReturnType<typeof setCoachNotify>>;
    }
    case 'replyCoachNudge': {
      /* 서버와 같은 두 꼴 — 'done' 또는 { kind, date }(설정 화면 · 띠) */
      const a0 = args[0] as unknown;
      const kind = a0 && typeof a0 === 'object' ? (a0 as { kind?: unknown }).kind : a0;
      if (kind !== 'done' && kind !== 'skip') return { ok: false, error: text.reply } satisfies Awaited<ReturnType<typeof replyCoachNudge>>;
      if (state.style.coach !== 'kang') return { ok: false, error: text.inactive } satisfies Awaited<ReturnType<typeof replyCoachNudge>>;
      state.todayReply = { date: todayKey(), kind };
      return { ok: true } satisfies Awaited<ReturnType<typeof replyCoachNudge>>;
    }
    default:
      throw new Error(`local coach: coach-notify.${name}`);
  }
}

/** coach-chat · coach-notify 서버 동작 하나 — 같은 이름 · 같은 인자 · 같은 모양. locale 은 앱 언어(서버의 요청 언어와 같다) */
export async function localCoachCall(action: string, args: unknown[], locale: CoachLocale = 'ko'): Promise<unknown> {
  if (action.startsWith('coach-notify.')) return localNotifyCall(action.replace(/^coach-notify\./, ''), args, locale);
  const name = action.replace(/^coach-chat\./, '');
  const text = SERVER_TEXT[locale];
  await wait(name === 'sendCoachMessage' ? 0 : 180);
  switch (name) {
    case 'loadCoachInboxStatus':
      return { active: true, unread: 0 };
    case 'loadCoachThreads': {
      const main = ensureMain();
      return {
        ok: true,
        ...general(locale),
        mainId: main.id,
        style: fixtureStyleView(state.style, locale),
        /* 첫 화면 추천(UX-135 6) — 서버와 같은 규칙. 시험 코치의 사실: 통증 없음 · 시험 투구 기록 없음 · 이번 주 계획 있음 · 첫 대화인지는 남은 마디로 */
        starters: startersOf({ armPainToday: false, lastThrow: null, hasWeek: true, firstChat: !state.threads.some((t) => t.messages.length > 0) }),
        /* 새 서버와 같은 기능 표시(R2) */
        features: { attach: true, search: true },
        /* 서버와 같은 규칙 — 메인 자리를 따로 남기고 200개까지(lib/coach/thread-rules.ts withMainSlot) */
        threads: withMainSlot(
          main,
          [...state.threads].filter((t) => t !== main).sort((a, b) => b.lastActiveAt - a.lastActiveAt || a.id.localeCompare(b.id)),
        )
          .map((t) => ({ id: t.id, title: label(t), kind: t.kind, lastActiveAt: new Date(t.lastActiveAt).toISOString(), unread: t.unreadIds.length, record: t.source != null, main: !!t.main })),
      } satisfies ThreadsResult;
    }
    case 'loadCoachThread': {
      /* 서버처럼 먼저 메인을 고르거나 만든다(adoptLoose) — 없는 대화면 '없음' + 지금 메인 번호 */
      const main = ensureMain();
      const t = find(args[0]);
      if (!t) {
        state.missingLoads++;
        console.warn(`[local coach] missing thread ${String(args[0]).slice(-4)} · load #${state.missingLoads}`);
        return { ok: false, error: text.gone, missing: true, mainId: main.id };
      }
      /* 찾은 자리로 열기(UX-135 5) — 서버처럼 그 대화의 마디면 찾음(이 기기 코치는 늘 전부 보여 근처 창이 따로 없다) */
      const around = (args[1] as { around?: unknown } | undefined)?.around;
      const jump = typeof around === 'string' ? { messageId: around, found: t.messages.some((m) => m.id === around), partial: false } : undefined;
      return {
        ok: true,
        ...general(locale),
        messages: t.messages,
        unreadIds: t.unreadIds,
        thread: { id: t.id, title: label(t), source: t.source, main: !!t.main },
        record: recordOf(t.source),
        savedRequests: [],
        ...(jump ? { jump } : {}),
      } satisfies ThreadResult;
    }
    case 'searchCoachChats': {
      /* 서버와 같은 규칙(lib/coach/thread-rules.ts) — 글자 그대로 · 최근 먼저, 메인 제목은 빼고 주제 제목 */
      const q = searchQueryOf(args[0]);
      if (!q) return { ok: false, error: text.empty, code: 'empty' } satisfies Awaited<ReturnType<typeof searchCoachChats>>;
      const lower = q.toLocaleLowerCase();
      const main = ensureMain();
      const hits = state.threads
        .flatMap((t) => t.messages.filter((m) => m.text.toLocaleLowerCase().includes(lower)).map((m, i) => ({ t, m, i })))
        .sort((a, b) => b.t.lastActiveAt - a.t.lastActiveAt || b.i - a.i)
        .slice(0, SEARCH_PAGE)
        .map(({ t, m }) => ({ threadId: t.id, title: label(t), main: t === main, messageId: m.id, role: m.role === 'coach' ? ('coach' as const) : ('user' as const), snippet: snippetAround(m.text, q), at: new Date(t.lastActiveAt).toISOString() }));
      const titles = state.threads
        .filter((t) => !t.main && t.title.toLocaleLowerCase().includes(lower))
        .map((t) => ({ threadId: t.id, title: t.title, main: false, messageId: null, role: null, snippet: '', at: new Date(t.lastActiveAt).toISOString() }));
      return { ok: true, query: q, titles, hits, next: null, days: 30 } satisfies Awaited<ReturnType<typeof searchCoachChats>>;
    }
    case 'checkCoachRecord': {
      const s = readSource(args[0]);
      const r = recordOf(s);
      if (!r || !r.ok) return { ok: false, error: text.record } satisfies Awaited<ReturnType<typeof checkCoachRecord>>;
      const t = state.threads.find((x) => x.source?.kind === s?.kind && x.source?.id === s?.id);
      return { ok: true, label: r.label, threadId: t?.id ?? null } satisfies Awaited<ReturnType<typeof checkCoachRecord>>;
    }
    case 'readCoachMessages': {
      const read = Array.isArray(args[0]) ? (args[0] as string[]) : [];
      for (const t of state.threads) t.unreadIds = t.unreadIds.filter((x) => !read.includes(x));
      return undefined;
    }
    case 'renameCoachThread': {
      const t = find(args[0]);
      if (!t) return { error: text.gone };
      if (t.main) return { error: text.mainRename };
      t.title = String(args[1]);
      return { ok: true };
    }
    case 'deleteCoachThread': {
      const t = find(args[0]);
      if (t?.main) {
        t.messages = [];
        t.unreadIds = [];
        t.title = MAIN_TITLE;
      } else state.threads = state.threads.filter((x) => x.id !== args[0]);
      return { ok: true };
    }
    case 'clearCoachThreadRecord': {
      const t = find(args[0]);
      if (t) t.source = null;
      return { ok: true };
    }
    case 'agreeCoachAi':
      state.consented = true;
      return { ok: true };
    case 'setCoachNudges':
      state.nudges = args[0] === true;
      return { ok: true };
    case 'applyCoachCard':
    case 'applyCoachGoal':
      return { ok: true };
    case 'revokeCoachAi':
      state.consented = false;
      dropAll();
      return { ok: true };
    case 'clearCoachChat': {
      const main = ensureMain();
      main.messages = [];
      main.unreadIds = [];
      main.title = MAIN_TITLE;
      state.threads = [main];
      return { ok: true };
    }
    case 'loadCoachStyle':
      return {
        ok: true,
        style: fixtureStyleView(state.style, locale),
        coaches: COACH_IDS.map((id) => {
          const n = coachName(id, locale);
          return { id, name: n.full, short: n.short, a11y: n.a11y, blurb: n.blurb, ...(n.reading ? { reading: n.reading } : {}) };
        }),
      } satisfies Awaited<ReturnType<typeof loadCoachStyle>>;
    case 'setCoachStyle': {
      await wait(500);
      if (state.failSave) {
        state.failSave = false;
        throw new Error('network');
      }
      const p = readStylePatch(args[0]);
      if (!p) return { error: text.invalidStyle, style: fixtureStyleView(state.style, locale) } satisfies Awaited<ReturnType<typeof setCoachStyle>>;
      state.style = applyStylePatch(state.style, p, new Date().toISOString());
      return { ok: true, style: fixtureStyleView(state.style, locale) } satisfies Awaited<ReturnType<typeof setCoachStyle>>;
    }
    case 'sendCoachMessage':
      return send(args, locale);
    default:
      throw new Error(`local coach: ${action}`);
  }
}

type SendResult = Awaited<ReturnType<typeof sendCoachMessage>>;

/** 시험 답 머리 — 보낼 때의 코치 · 말투 · 세기(서버 미리보기 글 그대로, AI 아님) */
function replyFor(style: CoachStyle, locale: CoachLocale): string {
  const e = effectiveStyle(style);
  const text = SERVER_TEXT[locale];
  const strength = e.strength === 'tough' ? ` · ${strongCopy(locale).label}` : e.strength === 'firm' ? ` · ${text.firm}` : '';
  return `[${text.testReply} · ${coachName(e.coach, locale).full} · ${speechLabel(e.speech, locale)}${strength}] ${stylePreview(e.coach, e.speech, e.strength, locale)}`;
}

async function send(args: unknown[], locale: CoachLocale): Promise<SendResult> {
  const said = typeof args[0] === 'string' ? args[0].trim() : '';
  const opts = (args[2] ?? {}) as { threadId?: string; requestId?: string; newThread?: boolean; attach?: unknown };
  const text = SERVER_TEXT[locale];
  /* 붙인 화면 자료(UX-135 4) — 서버와 같은 확인(lib/coach/attach.ts). 틀리면 저장 없이 '자료를 열 수 없음'(why source) */
  if (opts.attach != null && !readAttach(opts.attach)) return { error: text.record, why: 'source' } as SendResult;
  /* 보내기를 시작할 때의 코치 · 말투 · 세기(서버와 같다 — 보내는 동안 바꿔도 이 답은 시작한 값) */
  const startStyle: CoachStyle = { ...state.style, speech: { ...state.style.speech } };
  if (!said) return { error: text.empty };
  if (said.length > 500) return { error: text.long };
  await wait(2400);
  if (said.includes('연결 끊김') && opts.requestId && !state.failed.has(opts.requestId)) {
    state.failed.add(opts.requestId);
    throw new Error('network');
  }
  if (state.left <= 0) return { ok: true, blocked: text.block, why: 'daily', resetAt: aiResetAt('daily', new Date())?.toISOString() ?? null };
  const now = Date.now();
  /* local-stale-main — 메인에 처음 보낼 때, 그 사이 다른 기기에서 AI 를 껐다 켠 것처럼 메인을 새 번호로 */
  const current = find(opts.threadId);
  if (state.staleOnSend && current?.main) {
    state.staleOnSend = false;
    dropAll();
    ensureMain();
  }
  let t = find(opts.threadId);
  if (!t && !opts.newThread) return { ok: true, blocked: text.gone, gone: true, mainId: ensureMain().id };
  if (!t) {
    t = { id: opts.threadId ?? ids(900 + ++state.seq), title: titleFromText(said), kind: 'chat', lastActiveAt: now, source: readSource(args[1]), messages: [], unreadIds: [] };
    state.threads.push(t);
  }
  const reply = replyFor(startStyle, locale);
  state.seq++;
  const messageId = `${t.id}-r${state.seq}`;
  /* 서버처럼 내 말은 지금, 답은 지금 + 1ms(COACH-DM-1212 — 저장된 만든 때를 함께 돌려준다) */
  const saidAt = Date.now();
  t.messages = [...t.messages, msg(`${t.id}-u${state.seq}`, 'user', said, [], { at: saidAt }), msg(messageId, 'coach', reply, [], { at: saidAt + 1, author: startStyle.coach })];
  t.lastActiveAt = now;
  state.left = Math.max(0, state.left - 1);
  /* 서버처럼 마지막 마디를 쓰면 하루 상한의 까닭 · 다시 쓸 수 있는 때를 같이(UX-135 2 검토 02) */
  const over = state.left === 0;
  return { ok: true, reply, adjusts: [], goal: null, act: null, cards: [], messageId, left: state.left, resetAt: over ? (aiResetAt('daily', new Date())?.toISOString() ?? null) : null, blockWhy: over ? 'daily' : null, threadId: t.id, author: startStyle.coach, at: new Date(saidAt + 1).toISOString(), saidAt: new Date(saidAt).toISOString() };
}
