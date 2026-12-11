/**
 * 코치 화면 글 · 내 코치 고르기 · 코치 알림 설정 — 앱(native/) 쪽 순수 규칙 시험(2026-12-11, docs/work-orders/coach-final-dec11.md 앱 몫).
 * 1. coach/i18n.ts — 한국어 · 미국 영어 · 일본어 표의 열쇠가 같다(안의 묶음 · 함수 인자 수 · 요일 길이까지), 영어 · 일본어 글에 한글이 없다
 * 2. 한국어 앱 문구(docs/designs/ui-direction-2026-10.md 0절) — 실제로 묻는 문장(QUESTION_KEYS)만 '~요?'. 그 밖의 문장이 ~요 로 끝나면 실패(허용 목록은 아래, 까닭과 함께)
 * 3. 바꾼 화면 원문에 한글 글자가 없다(주석 빼고 — 글은 i18n.ts 에서). 허용 목록은 까닭과 함께
 * 4. 내 코치 고르기 상태(coach/style-draft.ts) — 거친 코칭 경고 · 취소 · 확인 · 끄기 · 예전 판 · 코치 바꾸기 확인 · 한 번에 하나. 낸 저장은 서버의 허용 목록을 그대로 통과
 * 5. 코치 알림 바꾸기(coach/notify-model.ts) — 서버의 허용 목록(lib/coach/notify-prefs.ts readNotifyPatch)을 그대로 통과 · 화면 값 고르기 · 글 고르기
 * 6. 이 기기 안의 코치(coach/chat-fixture-local.ts) — 알림 동작 셋 · 거친 코칭 바꾸기 · 언어별 이름 · 동의 글(공유 DB · AI 없음)
 * 7. 앱 언어(lib/app-language.ts) — 'AppleLanguages' 맨 앞 → Intl, 지원하지 않는 언어는 서버가 쓴 언어 → 한국어, 개발 빌드 시험 언어
 * 8. 검수 보완(2026-12-11) — 코치 탭 하위 카드(어제 이어보기 · 목표 이어 묻기 · 이용 문의 · 운동 화면 띠 · 불편했던 동작)와 오늘 카드의 칸 글 · 까닭 · 시작 단추,
 *    목표 제안 카드의 투구 종류, 동의 언어(서버가 동의 글을 그린 언어로 남긴다)
 * 실행: node --import ./scripts/native-test-register.mjs scripts/native-coach-l10n-selftest.mts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { COACH_NAME, coachName } from '@/lib/coach/names';
import { DEFAULT_NOTIFY, ROUGH_PUSH_V, applyNotifyPatch, readNotifyPatch } from '@/lib/coach/notify-prefs';
import { NUDGE_KINDS_OF, type CoachNotifyView } from '@/lib/coach/notify-view';
import { NUDGE_KINDS, ROUGH_START, nudgeBody } from '@/lib/coach/proactive-copy';
import { COACH_IDS, DEFAULT_STYLE, TOUGH_WARNING_V, applyStylePatch, readStylePatch, strengthOf, type StylePatch } from '@/lib/coach/style';
import { COACH_COPY, QUESTION_KEYS, actTypeText, coachCopy, followupLineOf, goalOfferLabel, notifyErrorText, reasonTexts } from '~/coach/i18n';
import { REASON_TEXT } from '@/lib/coach/answers';
import { cardSlotLine } from '@/lib/coach/card-copy';
import { FOLLOWUP_NEXT, FOLLOWUP_WHYS } from '@/lib/coach/followup';
import { FEEL_TEXT, GOAL_TRIGGERS } from '@/lib/coach/goal';
import { DRAFT_TITLE, chatTopic, threadTitle } from '~/coach/chat-follow';
import {
  dateKeyLabel,
  dateOfMinute,
  disablePatch,
  enablePatch,
  enableTz,
  eveningPatch,
  habitDaysLabel,
  habitPatch,
  hmOf,
  kindWhen,
  minuteOf,
  modePatch,
  notifyViewOf,
  parseHm,
  patchToast,
  pausePatch,
  pausedNow,
  previewPatch,
  quietPatch,
  roughPatch,
  startPatch,
  tzPatch,
  weeklyPatch,
} from '~/coach/notify-model';
import {
  draftFrom,
  isLegacyFirm,
  previewStrength,
  saveKind,
  shownStrong,
  stepDraft,
  styleViewOf,
  type DraftEvent,
  type DraftState,
  type StyleSave,
  type StyleView,
} from '~/coach/style-draft';

let passed = 0;
function check(ok: unknown, what: string) {
  assert.ok(ok, what);
  passed++;
}
const LOCALES = ['ko', 'en', 'ja'] as const;
const HANGUL = /[가-힣ㄱ-ㆎ]/;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ─── 1. 세 표의 모양 ─── */
const shape = (v: unknown): unknown =>
  typeof v === 'function'
    ? `fn/${(v as (...a: unknown[]) => unknown).length}`
    : Array.isArray(v)
      ? `arr/${v.length}`
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape((v as Record<string, unknown>)[k])]))
        : typeof v;
{
  const ko = JSON.stringify(shape(COACH_COPY.ko));
  check(ko === JSON.stringify(shape(COACH_COPY.en)), 'i18n: en has exactly the ko keys (nested maps, arity, array lengths)');
  check(ko === JSON.stringify(shape(COACH_COPY.ja)), 'i18n: ja has exactly the ko keys (nested maps, arity, array lengths)');
  check(coachCopy('en') === COACH_COPY.en && coachCopy('xx' as never) === COACH_COPY.ko, 'i18n: unknown locale falls back to ko');
  /* 2026-12-11: 주간 알림 설명은 어느 주인지 말하지 않는다(월요일에 보내면 지난주를 돌아본다) */
  check(
    (['ko', 'en', 'ja'] as const).every((l) => !/이번 주|지난주|this week|last week|今週|先週/i.test(COACH_COPY[l].notifyWhenWeekly('X', '6:00'))),
    'i18n: weekly notification description names no specific week'
  );
  for (const l of LOCALES) {
    check(COACH_COPY[l].weekdaysMonFirst.length === 7 && COACH_COPY[l].weekdaysSunFirst.length === 7 && COACH_COPY[l].weekdayNamesSunFirst.length === 7, `i18n ${l}: weekday arrays have 7 entries`);
  }
  check(QUESTION_KEYS.every((k) => k in COACH_COPY.ko), 'i18n: every QUESTION_KEYS entry exists');
}

/** 글 하나 · 함수면 두 가지 인자로 부른 결과 · 묶음은 안의 글 모두 */
function textsOf(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (typeof v === 'function') {
    const f = v as (...a: unknown[]) => unknown;
    const n = Math.max(f.length, 1);
    return [...textsOf(f(...Array<unknown>(n).fill(3))), ...textsOf(f(...Array<unknown>(n).fill('X'))), ...textsOf(f(...Array<unknown>(n).fill(0)))];
  }
  if (Array.isArray(v)) return v.flatMap(textsOf);
  if (v && typeof v === 'object') return Object.values(v).flatMap(textsOf);
  return [];
}

{
  for (const l of ['en', 'ja'] as const) {
    const bad = Object.entries(COACH_COPY[l]).flatMap(([k, v]) => textsOf(v).filter((x) => HANGUL.test(x)).map((x) => `${k}: ${x}`));
    check(bad.length === 0, `i18n ${l}: no Hangul left untranslated (${bad.slice(0, 3).join(' | ')})`);
    const empty = Object.entries(COACH_COPY[l]).filter(([, v]) => textsOf(v).some((x) => x.trim() === ''));
    check(empty.length === 0 || empty.every(([k]) => k === 'dockLabel'), `i18n ${l}: no empty strings (${empty.map(([k]) => k).join(', ')})`);
  }
}

/* ─── 2. 한국어 앱 문구 — 묻는 문장만 ~요? ─── */
/**
 * 허용 목록 — ~요 규칙 밖의 칸(까닭). 추천 질문은 선수가 보낼 초안이라 선수 말투 그대로 둔다(발주서: 선수 글은 고치지 않는다).
 * 지금 값은 '~까?' · '~해?' · '~야?' 라 규칙에 걸리지 않지만, 바뀌어도 이 칸은 앱 문구가 아니다.
 */
const ALLOW_YO: Record<string, string> = {
  topicBaseDraft: 'athlete draft (athlete voice)',
  topicVelocityDraft: 'athlete draft (athlete voice)',
  topicReportDraft: 'athlete draft (athlete voice)',
  topicWeekDraft: 'athlete draft (athlete voice)',
};
{
  const questions = new Set<string>(QUESTION_KEYS as readonly string[]);
  const offenders: string[] = [];
  const badQuestions: string[] = [];
  for (const [k, v] of Object.entries(COACH_COPY.ko)) {
    if (k in ALLOW_YO) continue;
    for (const text of textsOf(v)) {
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        const s = sentence.trim();
        if (/요\?$/.test(s) && !questions.has(k)) badQuestions.push(`${k}: ${s}`);
        if (/요[.!]?$/.test(s)) offenders.push(`${k}: ${s}`);
      }
    }
  }
  check(offenders.length === 0, `ko: no app statement ends in ~요 (${offenders.slice(0, 4).join(' | ')})`);
  check(badQuestions.length === 0, `ko: ~요? only in QUESTION_KEYS (${badQuestions.slice(0, 4).join(' | ')})`);
  /* 묻는 칸은 실제로 묻는 문장이 있어야 한다(뒤에 따르는 설명 문장은 위 규칙대로 격식체) */
  const asks = (x: string) => x.split(/(?<=[.!?])\s+/).some((sentence) => sentence.trim().endsWith('?'));
  const notQuestion = (QUESTION_KEYS as readonly string[]).filter((k) => !textsOf((COACH_COPY.ko as Record<string, unknown>)[k]).every(asks));
  check(notQuestion.length === 0, `ko: QUESTION_KEYS really ask (a sentence ends with ?) (${notQuestion.join(', ')})`);
  /* 대표 글 몇 개 — 격식체 */
  check(COACH_COPY.ko.weakRetry === '신호가 약합니다. 다시 시도하십시오.', 'ko: signal error is formal');
  check(COACH_COPY.ko.listEmpty.endsWith('습니다.') && COACH_COPY.ko.notifyOnDone.endsWith('습니다.'), 'ko: empty state and toast are formal');
  check(COACH_COPY.ko.notifyHabitTitle('평일', '오후 7:00').endsWith('맞출까요?'), 'ko: habit suggestion is phrased as a question');
}

/* ─── 3. 바꾼 화면 원문 — 한글 글자 없음(주석 빼고) ─── */
const CONVERTED = [
  'native/src/coach/coach-panels.tsx',
  'native/src/coach/chat-bubbles.tsx',
  'native/src/coach/chat-composer.tsx',
  'native/src/coach/chat-empty.tsx',
  'native/src/coach/chat-follow.ts',
  'native/src/coach/thread-header.tsx',
  'native/src/coach/thread-list.tsx',
  'native/src/coach/thread-actions.ts',
  'native/src/coach/thread-drawer.tsx',
  'native/src/coach/coach-style-picker.tsx',
  'native/src/coach/settings-content.tsx',
  'native/src/coach/notify-settings.tsx',
  'native/src/coach/notify-model.ts',
  'native/src/coach/style-draft.ts',
  'native/src/coach/tab.tsx',
  'native/src/app/coach-chat.tsx',
  'native/src/app/coach-settings.tsx',
  'native/src/app/coach-chats.tsx',
  'native/src/app/coach-notify.tsx',
  'native/src/app/coach-start.tsx',
  'native/src/lib/app-language.ts',
  /* 검수 보완(2026-12-11) — 코치 탭 · 코치 시작 · 운동 화면이 그리는 코치 카드 */
  'native/src/coach/access-actions.tsx',
  'native/src/coach/followup.tsx',
  'native/src/coach/goal-card.tsx',
  'native/src/coach/note.tsx',
  'native/src/coach/discomfort.tsx',
];
/** 허용 목록 — 파일: 글(까닭) */
const ALLOW_LITERAL: Record<string, Record<string, string>> = {
  'native/src/app/coach-chat.tsx': { '이 대화는 지워졌어요.': "old server's 'gone' error text — compared only (legacy protocol), never shown" },
};
function hangulLiterals(file: string): string[] {
  const src = readFileSync(path.join(root, file), 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) {
      const text = (n as ts.Node & { text: string }).text;
      if (HANGUL.test(text)) hits.push(text.trim());
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return hits;
}
for (const file of CONVERTED) {
  const allowed = ALLOW_LITERAL[file] ?? {};
  const hits = hangulLiterals(file).filter((h) => !(h in allowed));
  check(hits.length === 0, `no Hangul literals in ${file} (${hits.slice(0, 3).join(' | ')})`);
}
{
  /* 시험이 진짜로 찾는지 — 주석의 한글은 빼고 글의 한글은 잡는다 */
  const probe = ts.createSourceFile('p.tsx', "// 주석\nconst a = '글';\n", ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found = 0;
  const v = (n: ts.Node) => {
    if (ts.isStringLiteral(n) && HANGUL.test(n.text)) found++;
    ts.forEachChild(n, v);
  };
  v(probe);
  check(found === 1, 'scanner: catches literals, ignores comments');
}

/* ─── 4. 내 코치 고르기 상태 ─── */
const speech = { ai: 'polite', kang: 'polite', park: 'polite', choi: 'polite' } as const;
const view = (o: Partial<StyleView> = {}): StyleView => ({
  coach: 'kang',
  name: '',
  speech: { ...speech },
  kangStrong: false,
  strong: false,
  strength: 'normal',
  kangTough: false,
  toughWarningV: TOUGH_WARNING_V,
  locale: 'ko',
  ...o,
});
/** 사건 여럿 — 마지막 상태와 낸 저장 모두 */
function run(saved: StyleView, events: DraftEvent[], from: DraftState = draftFrom(saved)) {
  let s = from;
  const saves: StyleSave[] = [];
  for (const e of events) {
    const r = stepDraft(s, saved, e);
    s = r.state;
    if (r.save) saves.push(r.save);
  }
  return { s, saves };
}
/** 낸 저장은 서버의 허용 목록을 그대로 통과해야 한다(아무것도 빠지거나 바뀌지 않게) */
const serverAccepts = (p: StylePatch) => {
  const read = readStylePatch(JSON.parse(JSON.stringify(p)));
  return read !== null && JSON.stringify(read) === JSON.stringify(p);
};
{
  /* 서버 값 읽기 — 옛 서버(kangTough 없음)는 예전 판의 단호한 말투로 */
  const old = styleViewOf({ coach: 'kang', name: '김강단 코치', speech: { kang: 'casual' }, kangStrong: true }, 'en');
  check(old?.strength === 'firm' && old.kangTough === false && old.speech.kang === 'casual' && old.speech.ai === 'polite' && old.locale === 'en', 'style view: old server reads as legacy firm');
  check(styleViewOf(null, 'ko') === null && styleViewOf({ coach: 'zzz' }, 'ko') === null && styleViewOf([], 'ko') === null, 'style view: garbage → null');
  const tough = styleViewOf({ coach: 'kang', kangStrong: true, kangTough: true, toughWarningV: 1, locale: 'ja' }, 'ko');
  check(tough?.strength === 'tough' && tough.locale === 'ja', 'style view: tough');
  check(styleViewOf({ coach: 'park', kangStrong: true, kangTough: true }, 'ko')?.strength === 'normal', 'style view: strength only for Kang');

  /* 꺼짐 → 켬: 경고부터, 저장 없음 */
  const off = view();
  const opened = run(off, [{ type: 'toggleStrong', on: true }]);
  check(opened.s.overlay === 'warning' && opened.s.warnFrom === 'toggle' && opened.saves.length === 0, 'kang strong OFF→ON opens the tough warning without saving');
  check(!shownStrong(opened.s, off).on, 'switch stays OFF while the warning is open');
  /* 취소 · 닫기: 그대로 */
  const cancelled = run(off, [{ type: 'toggleStrong', on: true }, { type: 'warningCancel' }]);
  check(cancelled.s.overlay === 'none' && cancelled.saves.length === 0 && !shownStrong(cancelled.s, off).on, 'warning cancel/dismiss keeps the previous setting');
  /* 확인: 거친 코칭 + 경고 판 */
  const confirmed = run(off, [{ type: 'toggleStrong', on: true }, { type: 'warningConfirm' }]);
  check(confirmed.saves.length === 1 && JSON.stringify(confirmed.saves[0].patch) === JSON.stringify({ kangTough: true, toughAck: TOUGH_WARNING_V }), 'warning confirm saves {kangTough:true, toughAck}');
  check(serverAccepts(confirmed.saves[0].patch) && saveKind(confirmed.saves[0]) === 'tough-on', 'tough-on save passes the server allow-list');
  check(shownStrong(confirmed.s, off).on && shownStrong(confirmed.s, off).tough, 'switch shows the sent value while saving');
  check(strengthOf(applyStylePatch({ ...DEFAULT_STYLE, coach: 'kang' }, confirmed.saves[0].patch)) === 'tough', 'server applies the patch as tough');
  /* 보내는 동안: 한 번에 하나 */
  const busy = run(off, [{ type: 'toggleStrong', on: false }, { type: 'pickCoach', coach: 'ai' }, { type: 'save' }], confirmed.s);
  check(busy.saves.length === 0 && busy.s.coach === 'kang', 'single flight: events while saving are ignored');
  const settled = run(off, [{ type: 'settled', ok: true }], confirmed.s);
  check(settled.s.inFlight === null && settled.s.overlay === 'none', 'settled clears the in-flight save');

  /* 켬 → 꺼짐: 바로 저장 */
  const on = view({ kangStrong: true, kangTough: true, strong: true, strength: 'tough' });
  const turnedOff = run(on, [{ type: 'toggleStrong', on: false }]);
  check(turnedOff.saves.length === 1 && JSON.stringify(turnedOff.saves[0].patch) === JSON.stringify({ kangStrong: false }) && saveKind(turnedOff.saves[0]) === 'tough-off', 'ON→OFF saves {kangStrong:false} immediately');
  check(serverAccepts(turnedOff.saves[0].patch), 'tough-off save passes the server allow-list');
  const cleared = applyStylePatch({ ...DEFAULT_STYLE, coach: 'kang', kangStrong: true, kangTough: true, toughAck: { v: 1, at: 'x' } }, turnedOff.saves[0].patch);
  check(strengthOf(cleared) === 'normal' && cleared.toughAck === null, 'server clears the tough acknowledgement when turned off');

  /* 예전 판의 단호한 말투 */
  const legacy = view({ kangStrong: true, kangTough: false, strong: true, strength: 'firm' });
  check(isLegacyFirm(draftFrom(legacy), legacy) && shownStrong(draftFrom(legacy), legacy).on, 'legacy firm shows ON with the legacy note');
  check(previewStrength(draftFrom(legacy), legacy) === 'firm', 'legacy firm previews as firm');
  const legacyOpen = run(legacy, [{ type: 'legacyAction' }]);
  check(legacyOpen.s.overlay === 'warning' && legacyOpen.s.warnFrom === 'legacy' && legacyOpen.saves.length === 0, 'legacy action opens the same warning');
  const legacyDone = run(legacy, [{ type: 'legacyAction' }, { type: 'warningConfirm' }]);
  check(legacyDone.saves.length === 1 && legacyDone.saves[0].patch.kangTough === true && serverAccepts(legacyDone.saves[0].patch), 'legacy confirm saves tough');
  check(run(legacy, [{ type: 'legacyAction' }, { type: 'warningCancel' }]).saves.length === 0, 'legacy cancel keeps firm');
  check(run(off, [{ type: 'legacyAction' }]).s.overlay === 'none', 'legacy action does nothing for a non-legacy account');
  /* 옛 앱의 { kangStrong: true } 는 거친 코칭을 켜지 않는다(서버) */
  check(strengthOf(applyStylePatch({ ...DEFAULT_STYLE, coach: 'kang' }, readStylePatch({ kangStrong: true })!)) === 'firm', 'old app kangStrong:true stays firm');

  /* 코치 바꾸기 — 확인부터 */
  const ai = view({ coach: 'ai' });
  const switching = run(ai, [{ type: 'pickCoach', coach: 'park' }, { type: 'pickSpeech', value: 'casual' }, { type: 'save' }]);
  check(switching.s.overlay === 'switch' && switching.saves.length === 0 && switching.s.pending?.coachChanged === true, 'coach change opens the switch confirmation first');
  check(JSON.stringify(switching.s.pending?.patch) === JSON.stringify({ coach: 'park', speech: { coach: 'park', value: 'casual' } }), 'switch save carries coach and speech');
  const switchCancel = run(ai, [{ type: 'switchCancel' }], switching.s);
  check(switchCancel.s.overlay === 'none' && switchCancel.s.pending === null && switchCancel.saves.length === 0, 'switch cancel keeps the current coach');
  const switchOk = run(ai, [{ type: 'switchConfirm' }], switching.s);
  check(switchOk.saves.length === 1 && saveKind(switchOk.saves[0]) === 'switch' && serverAccepts(switchOk.saves[0].patch), 'switch confirm saves once');
  /* 다른 코치에서 김강단 거친 코칭까지 한 번에 — 경고 → 확인 → 바꾸기 확인 */
  const toKang = run(ai, [{ type: 'pickCoach', coach: 'kang' }, { type: 'toggleStrong', on: true }, { type: 'warningConfirm' }]);
  check(toKang.s.overlay === 'switch' && toKang.saves.length === 0, 'tough confirm while switching to Kang still asks to switch');
  const toKangOk = run(ai, [{ type: 'switchConfirm' }], toKang.s);
  check(
    toKangOk.saves.length === 1 && JSON.stringify(toKangOk.saves[0].patch) === JSON.stringify({ coach: 'kang', kangTough: true, toughAck: TOUGH_WARNING_V }) && serverAccepts(toKangOk.saves[0].patch),
    'switch + tough in one save (coach, kangTough, toughAck)'
  );
  check(run(ai, [{ type: 'toggleStrong', on: true }]).s.overlay === 'none', 'strong switch only for Kang');
  /* 말투만 — 바로 저장 */
  const style = run(off, [{ type: 'pickSpeech', value: 'casual' }, { type: 'save' }]);
  check(style.saves.length === 1 && saveKind(style.saves[0]) === 'style' && serverAccepts(style.saves[0].patch), 'speech-only save goes straight through');
  check(run(off, [{ type: 'save' }]).saves.length === 0, 'nothing to save → no request');
  /* 다시 보내기 */
  const resend = run(off, [{ type: 'resend', save: style.saves[0] }]);
  check(resend.saves.length === 1 && resend.s.inFlight === style.saves[0], 'resend sends the same save again');
}

/* ─── 5. 코치 알림 바꾸기 ─── */
const baseView = (o: Partial<CoachNotifyView> = {}): CoachNotifyView => ({
  nudges: true,
  on: false,
  tz: null,
  deviceTz: 'America/Chicago',
  locale: 'ko',
  quiet: { start: 21 * 60 + 30, end: 8 * 60 },
  mode: 'normal',
  pausedUntil: null,
  weekly: { day: 0, minute: 18 * 60 },
  start: [null, null, null, null, null, null, null],
  evening: 20 * 60 + 30,
  preview: 'private',
  roughPush: false,
  roughAvailable: false,
  roughAckV: ROUGH_PUSH_V,
  roughSample: ROUGH_START.ko,
  habit: null,
  hasPush: true,
  coach: 'kang',
  kinds: [...NUDGE_KINDS_OF.kang],
  todayReply: null,
  today: '2026-12-11',
  ...o,
});
{
  const t = COACH_COPY.ko;
  /* 서버 값 고르기 */
  check(notifyViewOf(null) === null && notifyViewOf({}) === null && notifyViewOf({ quiet: { start: 0, end: 0 } }) === null, 'notify view: garbage → null');
  const v = notifyViewOf({ ...baseView(), start: [1, 'x', null, 2000, 1140, null], kinds: ['weekly', 'nope'], mode: 'loud', preview: 'huh', habit: { key: 'k', days: [5, 1, 1], minute: 1140 } });
  check(
    v !== null && JSON.stringify(v.start) === JSON.stringify([1, null, null, null, 1140, null, null]) && v.kinds.join() === 'weekly' && v.mode === 'normal' && v.preview === 'private' && v.habit?.days.join() === '1,5',
    'notify view: bad fields fall back to the safe side'
  );
  /* 바꾸기 — 서버의 허용 목록을 그대로 통과 */
  const patches = [
    enablePatch('America/Chicago'),
    disablePatch(),
    tzPatch('Asia/Seoul'),
    quietPatch(22 * 60, 7 * 60),
    modePatch('brief'),
    pausePatch('week'),
    pausePatch('off'),
    weeklyPatch(0, 18 * 60),
    startPatch(2, 19 * 60),
    startPatch(2, null),
    eveningPatch(20 * 60 + 30),
    previewPatch('summary'),
    roughPatch(baseView({ roughAvailable: true }), true)!,
    roughPatch(baseView(), false)!,
    habitPatch('confirm'),
    habitPatch('dismiss'),
  ];
  for (const p of patches) {
    const read = readNotifyPatch(JSON.parse(JSON.stringify(p)));
    check(read !== null && JSON.stringify(read) === JSON.stringify(p), `notify patch passes the server allow-list: ${JSON.stringify(p)}`);
  }
  check(JSON.stringify(roughPatch(baseView({ roughAvailable: true }), true)) === JSON.stringify({ roughPush: true, roughAck: ROUGH_PUSH_V }), 'rough lock-screen opt-in carries the shown version');
  check(roughPatch(baseView({ roughAvailable: false }), true) === null && roughPatch(baseView({ roughAvailable: true, roughAckV: 0 }), true) === null, 'rough opt-in impossible unless available');
  /* 켜기는 시간대와 함께 — 시간대 없이 켜면 서버가 막는다 */
  check(enableTz(baseView()) === 'America/Chicago' && enableTz(baseView({ deviceTz: null, tz: 'Asia/Seoul' })) === 'Asia/Seoul' && enableTz(baseView({ deviceTz: null, tz: null })) === null, 'enable uses the device time zone, then the confirmed one');
  const ctx = { today: '2026-12-11', toughOn: false, now: '2026-12-11T00:00:00Z' };
  const noTz = applyNotifyPatch({ ...DEFAULT_NOTIFY, quiet: { ...DEFAULT_NOTIFY.quiet }, weekly: { ...DEFAULT_NOTIFY.weekly }, start: [...DEFAULT_NOTIFY.start], habit: { shown: null, taken: [], dismissed: [] } }, { on: true }, ctx);
  check(!noTz.ok && noTz.error === 'needs-tz', 'server: turning on without a time zone is refused');
  const withTz = applyNotifyPatch({ ...DEFAULT_NOTIFY, quiet: { ...DEFAULT_NOTIFY.quiet }, weekly: { ...DEFAULT_NOTIFY.weekly }, start: [...DEFAULT_NOTIFY.start], habit: { shown: null, taken: [], dismissed: [] } }, enablePatch('America/Chicago'), ctx);
  check(withTz.ok && withTz.prefs.on && withTz.prefs.tz === 'America/Chicago', 'enable patch turns on with the confirmed time zone');
  /* 알림 · 오류 글 */
  check(
    patchToast(t, enablePatch('Asia/Seoul')) === t.notifyOnDone &&
      patchToast(t, disablePatch()) === t.notifyOffDone &&
      patchToast(t, pausePatch('week')) === t.notifyPausedDone &&
      patchToast(t, pausePatch('off')) === t.notifyResumedDone &&
      patchToast(t, habitPatch('confirm')) === t.notifyHabitDone &&
      patchToast(t, habitPatch('dismiss')) === t.notifyHabitDismissed &&
      patchToast(t, roughPatch(baseView({ roughAvailable: true }), true)!) === t.notifyRoughOnDone &&
      patchToast(t, roughPatch(baseView(), false)!) === t.notifyRoughOffDone &&
      patchToast(t, quietPatch(0, 60)) === t.notifySaved,
    'each change announces its own result'
  );
  const kang = coachName('kang', 'ko').full;
  check(
    notifyErrorText(t, 'needs-tz', kang) === t.notifyErrNeedsTz &&
      notifyErrorText(t, 'needs-tough', kang) === t.notifyErrNeedsTough(kang) &&
      notifyErrorText(t, 'no-suggestion', kang) === t.notifyErrNoSuggestion &&
      notifyErrorText(t, 'inactive', kang) === t.notifyErrInactive &&
      notifyErrorText(t, 'invalid', kang) === t.notifyErrInvalid &&
      notifyErrorText(t, undefined, kang) === t.notifySaveFailed,
    'error codes map to localized text'
  );
  /* 보이는 값 */
  check(habitDaysLabel(t, [1, 2, 3, 4, 5]) === t.notifyWeekdays && habitDaysLabel(t, [6, 0]) === t.notifyWeekend && habitDaysLabel(t, [0, 1, 2, 3, 4, 5, 6]) === t.notifyEveryDay, 'habit days: weekdays / weekend / every day');
  check(habitDaysLabel(COACH_COPY.en, [2, 4]) === 'Tue · Thu', 'habit days: named days otherwise');
  for (const l of LOCALES) {
    for (const kind of NUDGE_KINDS) {
      const when = kindWhen(COACH_COPY[l], baseView(), kind);
      check(when.length > 0 && (l === 'ko' || !HANGUL.test(when)), `notify when (${l} ${kind})`);
      check(nudgeBody(kind, l).body.length > 0, `lock-screen default sentence exists (${l} ${kind})`);
    }
  }
  check(parseHm('19:05') === 1145 && parseHm('7:05') === 425 && parseHm('24:00') === null && parseHm('7:5') === null && hmOf(1145) === '19:05' && minuteOf(dateOfMinute(1145)) === 1145, 'time parsing round-trips');
  check(pausedNow(baseView({ pausedUntil: '2026-12-17' })) && !pausedNow(baseView({ pausedUntil: '2026-12-10' })) && !pausedNow(baseView()), 'pause covers through its last day');
  check(dateKeyLabel(t, '2026-12-17') === '12월 17일' && dateKeyLabel(COACH_COPY.en, '2026-12-17') === 'Dec 17' && dateKeyLabel(COACH_COPY.ja, '2026-12-17') === '12月17日', 'pause date label per language');
  check(COACH_COPY.ko.timeOfDay(19 * 60) === '오후 7:00' && COACH_COPY.en.timeOfDay(8 * 60 + 5) === '8:05 AM' && COACH_COPY.ja.timeOfDay(0).length > 0, 'time of day per language');
}

/* ─── 화면 언어 몫(대화 화면 순수 규칙) ─── */
{
  check(DRAFT_TITLE === coachName('ai', 'ko').full && threadTitle(false, 'x') === DRAFT_TITLE && threadTitle(false, 'x', 'Frank Davis') === 'Frank Davis', 'draft title follows the current coach name');
  check(chatTopic(null, null, 'en').title === COACH_COPY.en.topicBaseDraft && chatTopic(null, null, 'en').sub === COACH_COPY.en.topicBaseSub, 'topic card in English');
  const rec = chatTopic({ kind: 'velocity', id: 'v' }, { ok: true, label: 'L' }, 'ja');
  check(rec.title === COACH_COPY.ja.topicVelocityDraft && rec.sub === 'L', 'record topic in Japanese keeps the server label');
  check(actTypeText(COACH_COPY.en, '불펜') === 'Bullpen' && actTypeText(COACH_COPY.en, '???') === '???', 'pitch log type: display only, unknown passes through');
  for (const l of LOCALES) check(COACH_IDS.every((id) => COACH_NAME[l][id].full.length > 0), `coach names exist (${l})`);
}

/* ─── 6. 이 기기 안의 코치 — 알림 동작 셋 · 거친 코칭 · 언어(공유 DB · AI 없음) ─── */
(globalThis as { __DEV__?: boolean }).__DEV__ = true;
const { rememberCoachFixture, onCoachLocalReset } = await import('~/coach/chat-fixture');
const { localCoachCall } = await import('~/coach/chat-fixture-local');
{
  /*
   * 시뮬레이터에서 찾음(2026-12-11): 화면이 그리는 중(useState 초기값)에 시험 장면을 바꾸면 그 자리에서 대화 저장소를 비우며 다른 화면(대화 창)의 상태를 바꿨다
   * — React 'Cannot update a component while rendering a different component'. 장면 바꾸기 알림은 그리기가 끝난 뒤(마이크로태스크)에 간다.
   * 이 기기 코치의 응답은 모두 잠깐 기다린 뒤 상태를 읽으므로(chat-fixture-local wait) 첫 불러오기도 새 장면을 본다.
   */
  const seen: string[] = [];
  const off = onCoachLocalReset((f) => seen.push(f));
  rememberCoachFixture('local-limit');
  const sync = seen.length;
  await Promise.resolve();
  off();
  check(sync === 0 && seen.join() === 'local-limit', `fixture switch: reset listeners run after the current render, not inside it (sync ${sync}, after ${seen.join()})`);
  const lim = (await localCoachCall('coach-chat.loadCoachThreads', [], 'en')) as { left?: number };
  check(lim.left === 1, 'fixture switch: the first load after a switch already reads the new scene');
}
{
  type NotifyOk = { ok: true; view: CoachNotifyView };
  type NotifyErr = { ok: false; error: string; code?: string };
  const call = (action: string, args: unknown[] = [], locale: 'ko' | 'en' | 'ja' = 'ko') => localCoachCall(action, args, locale) as Promise<never>;

  rememberCoachFixture('local-tough');
  const first = (await call('coach-notify.loadCoachNotify')) as NotifyOk;
  check(first.ok && first.view.on && first.view.coach === 'kang' && first.view.kinds.includes('kang-start') && first.view.roughAvailable && !first.view.roughPush, 'fixture tough: notify on, Kang start reminders, rough available');
  check(first.view.habit?.days.join() === '1,2,3,4,5' && first.view.todayReply === null, 'fixture tough: weekday habit suggestion offered');
  const rough = (await call('coach-notify.setCoachNotify', [roughPatch(first.view, true)])) as NotifyOk;
  check(rough.ok && rough.view.roughPush, 'fixture: rough lock-screen sentence turns on after its own confirmation');
  const habit = (await call('coach-notify.setCoachNotify', [habitPatch('confirm')])) as NotifyOk;
  check(habit.ok && [1, 2, 3, 4, 5].every((d) => habit.view.start[d] === 19 * 60) && habit.view.habit === null, 'fixture: habit confirm sets weekday start times and is not offered again');
  const again = (await call('coach-notify.setCoachNotify', [habitPatch('dismiss')])) as NotifyErr;
  check(!again.ok && again.code === 'no-suggestion', 'fixture: no suggestion → no-suggestion');
  const reply = (await call('coach-notify.replyCoachNudge', ['done'])) as { ok: boolean };
  const afterReply = (await call('coach-notify.loadCoachNotify')) as NotifyOk;
  check(reply.ok && afterReply.view.todayReply === 'done', "fixture: 'already did' recorded for today only");
  const bad = (await call('coach-notify.setCoachNotify', [{ evil: 1 }])) as NotifyErr;
  check(!bad.ok && bad.code === 'invalid', 'fixture: unknown fields → invalid');

  rememberCoachFixture('local');
  const plain = (await call('coach-notify.loadCoachNotify', [], 'en')) as NotifyOk;
  check(plain.ok && !plain.view.on && plain.view.coach === 'ai' && plain.view.kinds.join() === 'weekly' && !plain.view.roughAvailable && plain.view.roughSample === ROUGH_START.en, 'fixture local: AI coach, weekly only, off');
  const noTz = (await call('coach-notify.setCoachNotify', [{ on: true }], 'en')) as NotifyErr;
  check(!noTz.ok && noTz.code === 'needs-tz' && !HANGUL.test(noTz.error), 'fixture: turning on without time zone → needs-tz (localized)');
  const tz = plain.view.deviceTz ?? 'Asia/Seoul';
  const onNow = (await call('coach-notify.setCoachNotify', [enablePatch(tz)])) as NotifyOk;
  check(onNow.ok && onNow.view.on && onNow.view.tz === tz, 'fixture: enable with the confirmed time zone');
  const notTough = (await call('coach-notify.setCoachNotify', [{ roughPush: true, roughAck: ROUGH_PUSH_V }])) as NotifyErr;
  check(!notTough.ok && notTough.code === 'needs-tough', 'fixture: rough sentence needs Kang tough coaching');
  const notKang = (await call('coach-notify.replyCoachNudge', ['skip'])) as { ok: boolean };
  check(!notKang.ok, "fixture: 'skip today' only for Kang");
  const paused = (await call('coach-notify.setCoachNotify', [pausePatch('week')])) as NotifyOk;
  check(paused.ok && pausedNow(paused.view), 'fixture: pause a week');

  /* 거친 코칭 — 예전 판 → 경고 확인 → 거친 코칭, 끄면 거친 잠금 문구도 고를 수 없다 */
  rememberCoachFixture('local-legacy');
  type StyleOk = { ok: true; style: StyleView };
  const legacy = (await call('coach-chat.loadCoachStyle', [], 'ja')) as StyleOk & { coaches: { id: string; name: string; reading?: string }[] };
  check(legacy.ok && legacy.style.strength === 'firm' && !legacy.style.kangTough && legacy.style.name === coachName('kang', 'ja').full, 'fixture legacy: firm, Japanese name');
  check(legacy.coaches.find((x) => x.id === 'kang')?.reading === coachName('kang', 'ja').reading, 'fixture: Japanese reading is offered');
  const toughOn = (await call('coach-chat.setCoachStyle', [{ kangTough: true, toughAck: TOUGH_WARNING_V }])) as StyleOk;
  check(toughOn.ok && toughOn.style.strength === 'tough' && toughOn.style.kangTough, 'fixture: tough patch turns on tough coaching');
  const roughNow = (await call('coach-notify.loadCoachNotify')) as NotifyOk;
  check(roughNow.view.roughAvailable, 'fixture: rough sentence becomes available with tough coaching');
  const toughOff = (await call('coach-chat.setCoachStyle', [{ kangStrong: false }])) as StyleOk;
  const roughGone = (await call('coach-notify.loadCoachNotify')) as NotifyOk;
  check(toughOff.ok && toughOff.style.strength === 'normal' && !roughGone.view.roughAvailable, 'fixture: turning strong off removes the rough option');
  const sneaky = (await call('coach-chat.setCoachStyle', [{ kangTough: true }])) as { error?: string };
  check(typeof sneaky.error === 'string', 'fixture: tough without the warning version is refused');

  /* 동의 글 · 시험 답 — 앱 언어 */
  rememberCoachFixture('local-consent');
  const threads = (await call('coach-chat.loadCoachThreads', [], 'en')) as { ok: true; consent: { title: string; refusal: string }; style: StyleView };
  check(threads.ok && !HANGUL.test(threads.consent.title + threads.consent.refusal) && threads.style.name === coachName('ai', 'en').full, 'fixture: consent and names in English');
  const ko = (await call('coach-chat.loadCoachThreads', [], 'ko')) as { consent: { retention: string } };
  check(ko.consent.retention.endsWith('사라집니다.'), 'fixture: Korean consent is formal');
}

/* ─── 7. 앱 언어 ─── */
{
  /* 폰에만 있는 모듈 흉내 — 이 시험에서만(react-native · react) */
  const RN = 'export const Platform = { OS: "ios" }; export const Settings = { get: (k) => (globalThis.__rnSettings ?? {})[k] };';
  const REACT = 'export const useSyncExternalStore = (_s, get) => get();';
  const hook = `export async function resolve(s, c, next) {
    if (s === 'react-native') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(RN)}), shortCircuit: true };
    if (s === 'react') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(REACT)}), shortCircuit: true };
    return next(s, c);
  }`;
  register(`data:text/javascript,${encodeURIComponent(hook)}`);
  const lang = await import('~/lib/app-language');
  const g = globalThis as { __rnSettings?: Record<string, unknown>; __DEV__?: boolean };
  check(lang.languageTagFrom(['en-US', 'ko-KR'], 'ko-KR') === 'en-US', 'language: first AppleLanguages entry wins');
  check(lang.languageTagFrom('ja_JP', null) === 'ja-JP', 'language: underscore normalized');
  check(lang.languageTagFrom([], 'ko-KR') === 'ko-KR' && lang.languageTagFrom(['bad tag!'], 'en') === 'en', 'language: falls back to Intl');
  check(lang.languageTagFrom(null, null) === null, 'language: nothing → null');
  g.__rnSettings = { AppleLanguages: ['ja-JP', 'en-US'] };
  check(lang.appLanguageTag() === 'ja-JP' && lang.appCoachLocale() === 'ja', 'language: iOS app language → ja');
  g.__rnSettings = { AppleLanguages: ['fr-FR'] };
  check(lang.appCoachLocale() === 'ko', 'language: unsupported language → Korean');
  g.__rnSettings = { AppleLanguages: ['en-GB'] };
  check(lang.appCoachLocale() === 'en', 'language: any English → en');
  g.__DEV__ = true;
  lang.setDevAppLanguage('ja');
  check(lang.appCoachLocale() === 'ja', 'language: dev override (simulator evidence)');
  lang.applyDevLanguageParam('device');
  check(lang.appCoachLocale() === 'en', "language: '?lang=device' returns to the device language");
  g.__DEV__ = false;
  lang.setDevAppLanguage('ja');
  check(lang.appCoachLocale() === 'en', 'language: release builds ignore the dev override');
  /*
   * 지원하지 않는 앱 언어 — 서버는 계정에 저장된 언어로 동의 글 · 이름을 그린다(lib/coach/locale.ts resolveCoachLocale).
   * 앱도 서버가 알려 준 그 언어를 따라야 화면 글 · 동의 기록 언어가 서버 글과 맞는다(검수 지적 3)
   */
  lang.setCoachLocaleOwner('owner-a');
  for (const tag of ['fr-FR', 'zh-Hans-KR', 'es-US']) {
    g.__rnSettings = { AppleLanguages: [tag] };
    lang.rememberServerCoachLocale('en', 'owner-a');
    check(lang.appCoachLocale() === 'en', `language: unsupported ${tag} follows the server's locale (en)`);
  }
  g.__rnSettings = { AppleLanguages: ['ja-JP'] };
  check(lang.appCoachLocale() === 'ja', 'language: a supported app language still wins over the server locale');
  lang.rememberServerCoachLocale('zz', 'owner-a');
  g.__rnSettings = { AppleLanguages: ['fr-FR'] };
  check(lang.appCoachLocale() === 'en', 'language: an invalid server locale is ignored');
  /* 감사 14 — 계정마다: 앞 계정의 늦은 답은 받지 않고, 로그아웃 · 다른 계정이면 버린다 */
  lang.rememberServerCoachLocale('ja', 'owner-b');
  check(lang.appCoachLocale() === 'en', 'language: a stale response for another account is ignored');
  lang.setCoachLocaleOwner('owner-b');
  check(lang.appCoachLocale() === 'ko', 'language: switching accounts drops the previous account locale');
  lang.setCoachLocaleOwner(null);
  lang.rememberServerCoachLocale('en', null);
  check(lang.appCoachLocale() === 'ko', 'language: signed out — no server locale kept');
  lang.setCoachLocaleOwner('owner-a');
  lang.rememberServerCoachLocale('en', 'owner-a');
  lang.rememberServerCoachLocale(null, 'owner-a');
  check(lang.appCoachLocale() === 'ko', 'language: forgetting the server locale falls back to Korean');
}

/* ─── 8. 검수 보완(2026-12-11) ─── */
{
  /* 목표 제안 카드 — 투구 종류(서버의 고정 값 '불펜' · '라이브' · '경기')도 그 언어로 */
  for (const l of ['en', 'ja'] as const) {
    for (const trig of GOAL_TRIGGERS) {
      const label = goalOfferLabel(COACH_COPY[l], 'a drill', 'Dec 9', trig);
      check(!HANGUL.test(label), `goal offer label (${l} ${trig}) has no Korean: ${label}`);
    }
  }
  check(goalOfferLabel(COACH_COPY.ko, '드릴', '12월 9일(화)', '불펜').includes('불펜'), 'goal offer label (ko) keeps the Korean session word');
  check(goalOfferLabel(COACH_COPY.en, 'a drill', 'Dec 9', null) === COACH_COPY.en.goalLabel('a drill', 'Dec 9', null), 'goal offer label without a trigger');
  const chatSrc = readFileSync(path.join(root, 'native/src/app/coach-chat.tsx'), 'utf8');
  check(chatSrc.includes('goalOfferLabel(') && !/t\.goalLabel\(/.test(chatSrc), 'coach-chat builds the goal label through goalOfferLabel');
  /* 동의 — 서버가 동의 글을 그린 언어(style.locale)를 함께 보낸다. 화면 언어를 그대로 보내지 않는다 */
  const agreeCall = /'coach-chat\.agreeCoachAi',\s*general\.consent\.version,\s*([^)]+)\)/.exec(chatSrc);
  check(agreeCall !== null && agreeCall[1].trim() !== 'locale' && /general\.locale/.test(agreeCall[1]), 'agreeCoachAi sends the locale the server rendered the consent in');
  check(/rememberServerCoachLocale\(/.test(chatSrc), 'coach-chat tells the app which locale the server used');
  check(/rememberServerCoachLocale\(/.test(readFileSync(path.join(root, 'native/src/coach/settings-content.tsx'), 'utf8')), 'coach settings tell the app which locale the server used');
  /* 감사 26 — 기록 → 코치 단추는 앱 언어로(영어 · 일본어 글에 한글 없음) */
  {
    const src = readFileSync(path.join(root, 'native/src/coach/record-link.tsx'), 'utf8');
    const en = /en: \{([^}]*)\}/.exec(src)?.[1] ?? '';
    const ja = /ja: \{([^}]*)\}/.exec(src)?.[1] ?? '';
    check(!!en && !!ja && !/[가-힣]/.test(en + ja) && /useAppCoachLocale\(\)/.test(src), 'record-to-coach button follows the app language (no Hangul in en/ja)');
  }

  /* 오늘 카드 — 칸 글 · 까닭 · 시작 단추 */
  for (const r of Object.keys(REASON_TEXT)) check(r in COACH_COPY.ko.reasonText, `reason text exists: ${r}`);
  check(COACH_COPY.ko.reasonText.pain === REASON_TEXT.pain && COACH_COPY.ko.startLabel.train === '운동 시작', 'ko reason / start labels keep the app wording');
  for (const l of ['en', 'ja'] as const) {
    const slot = {
      date: '2026-12-11',
      items: [{ kind: 'train', fence: { minutes: 60, heavyLower: true, light: false } }, { kind: 'mechanics' }, { kind: 'armcare', mode: 'recovery', suggested: true }],
      reasons: ['outing-tomorrow', 'lower-yesterday'],
      owner: 'coach',
      rule: 'normal',
      rank: 'normal',
    } as unknown as Parameters<typeof cardSlotLine>[0];
    check(!HANGUL.test(cardSlotLine(slot, l)), `today slot line (${l}) has no Korean: ${cardSlotLine(slot, l)}`);
    check(reasonTexts(COACH_COPY[l], ['outing', 'rest', 'pain']).length === 2 && reasonTexts(COACH_COPY[l], ['outing', 'pain']).every((x) => !HANGUL.test(x)), `reasons (${l}) skip rest and are localized`);
  }
  const tabSrc = readFileSync(path.join(root, 'native/src/coach/tab.tsx'), 'utf8');
  check(!/\bREASON_TEXT\b/.test(tabSrc) && !/[^A-Za-z]slotLine\(/.test(tabSrc) && !/\b(?:x|starts\[0\])\.label\b/.test(tabSrc), 'coach tab draws slot line, reasons and start labels in the app language');

  /* 어제 이어보기 · 목표 이어 묻기 — 답 칩 · 다음 걸음 · 묻는 줄 */
  for (const o of FOLLOWUP_WHYS) {
    check(o.value in COACH_COPY.ko.followupWhy && o.value in COACH_COPY.ko.followupNext, `follow-up answer exists: ${o.value}`);
    check(COACH_COPY.ko.followupNext[o.value].action === (FOLLOWUP_NEXT[o.value].action?.kind ?? null), `follow-up next step keeps the server action (${o.value})`);
  }
  for (const f of Object.keys(FEEL_TEXT)) check(f in COACH_COPY.ko.goalFeel, `goal feel exists: ${f}`);
  const ask = { date: '2026-12-08', did: ['운동'], left: ['메커니즘 드릴', '암케어'], line: '어제(월) 운동은 했고 메커니즘 드릴 · 암케어은 못 했어요.' };
  for (const l of ['en', 'ja'] as const) check(!HANGUL.test(followupLineOf(COACH_COPY[l], ask)), `follow-up line (${l}) has no Korean: ${followupLineOf(COACH_COPY[l], ask)}`);
  const koLine = followupLineOf(COACH_COPY.ko, ask);
  check(koLine.includes('(화)') && !/요[.!]?$/.test(koLine), `follow-up line (ko) is formal: ${koLine}`);
  check(followupLineOf(COACH_COPY.en, { ...ask, left: ['모르는 과제'] }).length > 0, 'follow-up line: unknown task label passes through');
  check(QUESTION_KEYS.includes('followupWhyTitle') && QUESTION_KEYS.includes('goalMissedTitle') && QUESTION_KEYS.includes('discomfortTitle'), 'the real questions on these cards are question keys');
}

/* ─── 7. 주간 알림 → 그 주 리뷰(2026-12-11 최종 검수) — 탭이 붙기 전에 온 부탁도 한 번만 꺼낸다 ─── */
{
  const TI = await import('~/coach/review-intent');
  TI.openCoachReview('2026-12-14');
  const got: string[] = [];
  const off = TI.onCoachReview((w) => got.push(w));
  TI.openCoachReview('2026-12-07');
  off();
  const after = TI.onCoachReview((w) => got.push(`late:${w}`));
  after();
  check(got.join() === '2026-12-14,2026-12-07', `coach review intent: pending delivered once when the tab attaches, later ones live (${got.join()})`);
  /* 소스 확인(화면을 띄우지 않는 시험): 새 껍데기는 '/coach?review=' 를 웹으로 보내지 않고 코치 탭 + 그 주로, 옛 앱이 받는 웹 /coach 는 분석으로 넘기지 않는다 */
  const { readFileSync } = await import('node:fs');
  const shell = readFileSync('native/src/app/index.tsx', 'utf8');
  const nav = shell.slice(shell.indexOf('navTo.current = (href) => {'), shell.indexOf('useWebNav(useCallback'));
  check(/else if \(reviewWeekOfHref\(href\)\) \{[\s\S]*?openCoachReview\([\s\S]*?goTab\(COACH_PATH\)/.test(nav), 'shell: /coach?review=… opens the native coach tab with that week (not the web page)');
  const page = readFileSync('app/(app)/coach/page.tsx', 'utf8');
  check(/linkedReviewWeek\(params\.review, today\)/.test(page) && /expoLevel\(.*\) >= 5 && !linkedWeek\)/.test(page) && /CoachWeekCard reviewWeek=/.test(page), 'web /coach: an old app with a valid review link sees that review instead of the analysis hand-off');
  const tab = readFileSync('native/src/coach/tab.tsx', 'utf8');
  check(/rpc<CoachPlanData>\('coach\.loadCoachWeek', \.\.\.\(linkedWeek\.current \? \[linkedWeek\.current\] : \[\]\)\)/.test(tab) && /linkedWeek\.current = null;/.test(tab), 'coach tab: passes the linked week only when set, and drops it after [확인]');
}

console.log(`coach l10n · style draft · notify settings: ${passed} checks passed`);
