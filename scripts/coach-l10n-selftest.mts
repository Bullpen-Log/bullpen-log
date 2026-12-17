/**
 * 코치 언어 · 이름(2026-12-11, docs/work-orders/coach-final-dec11.md 2 · 3절) — 순수 시험. 진짜 AI · DB 를 부르지 않는다.
 * 언어는 앱이 알려 준 언어(iOS 앱 언어 · 사용자가 고른 언어)가 이긴다. 나라 · 시간대 · 이름으로 언어를 짐작하지 않는다.
 * 이름은 표시용이다 — 코치를 가르는 값은 ai · kang · park · choi 그대로.
 *
 * 실행: node --import ./scripts/alias-register.mjs scripts/coach-l10n-selftest.mts
 */
const failures: string[] = [];
let passed = 0;
const check = (ok: unknown, what: string) => {
  if (ok) passed += 1;
  else {
    failures.push(what);
    console.log(`  ✗ ${what}`);
  }
};

const L = (await import('@/lib/coach/locale')) as Record<string, unknown>;
const N = (await import('@/lib/coach/names')) as Record<string, unknown>;
const { COACH_IDS } = await import('@/lib/coach/style');

/* 1) 언어 고르기 — 앱 언어 표기(BCP 47)만 본다 */
{
  const of = L.coachLocaleOf as (tag: unknown) => string | null;
  const resolve = L.resolveCoachLocale as (app: unknown, saved: unknown) => string;
  check(typeof of === 'function' && typeof resolve === 'function', 'coachLocaleOf · resolveCoachLocale 가 있음');
  if (typeof of === 'function' && typeof resolve === 'function') {
    for (const [tag, want] of [
      ['ko', 'ko'],
      ['ko-KR', 'ko'],
      ['en', 'en'],
      ['en-US', 'en'],
      ['en_GB', 'en'],
      ['ja', 'ja'],
      ['ja-JP', 'ja'],
      ['JA-jp', 'ja'],
      ['fr-FR', null],
      ['zh-Hans-CN', null],
      ['', null],
      [null, null],
      [42, null],
      ['jaa', null],
      ['english', null],
    ] as const)
      check(of(tag) === want, `앱 언어 '${String(tag)}' → ${String(want)}`);
    check(resolve('ja-JP', 'en') === 'ja', '앱이 알려 준 언어가 저장된 언어보다 먼저');
    check(resolve('fr-FR', 'en') === 'en', '앱 언어가 지원 밖이면 이 계정에 마지막으로 저장된 언어');
    check(resolve(undefined, 'ja') === 'ja', '앱 언어를 모르면(옛 앱) 저장된 언어');
    check(resolve('fr-FR', null) === 'ko', '둘 다 없으면 앱 기본 언어(한국어 — 지금 앱 화면 언어)');
    check(resolve(null, 'xx') === 'ko', '저장값이 망가졌으면 기본');
  }
  /* 나라 · 시간대로 짐작하지 않는다 — 언어를 고르는 함수는 그런 입력을 받지 않는다 */
  const src = (await import('node:fs')).readFileSync(new URL('../lib/coach/locale.ts', import.meta.url), 'utf8');
  check(!/country|timeZone|time-zone|storefront|ip\b/i.test(src), '언어 고르기에 나라 · 시간대 · 스토어 · IP 를 쓰지 않음');
}

/* 2) 이름 — 세 언어 모두 네 코치, 화면 · 머리 · 작은 자리 · 화면 읽기 */
{
  const names = N.COACH_NAME as Record<string, Record<string, { full: string; short: string; reading?: string; a11y: string; blurb: string }>> | undefined;
  check(!!names, 'COACH_NAME 표가 있음');
  if (names) {
    const want: Record<string, Record<string, [string, string]>> = {
      ko: { ai: ['AI 코치', 'AI 코치'], kang: ['김강단 코치', '강단'], park: ['박응원 코치', '응원'], choi: ['최분석 코치', '분석'] },
      en: { ai: ['Sinker AI Coach', 'AI Coach'], kang: ['Frank Davis', 'Frank'], park: ['Hope Miller', 'Hope'], choi: ['Scout Wilson', 'Scout'] },
      ja: { ai: ['シンカーAIコーチ', 'AIコーチ'], kang: ['佐藤 毅', '毅'], park: ['田中 励', '励'], choi: ['山本 考太', '考太'] },
    };
    for (const loc of ['ko', 'en', 'ja'])
      for (const id of COACH_IDS) {
        const n = names[loc]?.[id];
        check(n?.full === want[loc][id][0], `${loc} ${id} 풀네임 '${want[loc][id][0]}' — 지금 '${n?.full}'`);
        check(n?.short === want[loc][id][1], `${loc} ${id} 작은 자리 이름 '${want[loc][id][1]}' — 지금 '${n?.short}'`);
        check(!!n?.a11y && n.a11y.includes(n.full.replace(' 코치', '')), `${loc} ${id} 화면 읽기 이름에 풀네임이 들어감 — '${n?.a11y}'`);
        check(!!n?.blurb && n.blurb.length > 4, `${loc} ${id} 고르기 한 줄이 있음`);
      }
    check(names.ja?.kang?.reading === 'さとう つよし' && names.ja?.park?.reading === 'たなか れい' && names.ja?.choi?.reading === 'やまもと こうた', '일본어 이름 읽기(후리가나)');
    check(/さとう つよし/.test(names.ja?.kang?.a11y ?? ''), '일본어 화면 읽기에 읽기를 붙임(毅 는 여러 읽기)');
    /* 지난 시안의 이름은 쓰지 않는다(Joy · Sage · 理人) */
    const all = JSON.stringify(names);
    check(!/Joy|Sage|理人|Steele|Hart|Page/.test(all), '지난 시안 이름(Joy · Sage · 理人 · Steele · Hart · Page) 없음');
    /* 한국어 앱 문구 규칙 — 고르기 한 줄은 격식체(질문이 아닌 문장에 ~요 금지) */
    for (const id of COACH_IDS) check(!/요[.!]?$/.test(names.ko[id].blurb) && /(니다|니다\.)$/.test(names.ko[id].blurb), `ko ${id} 한 줄이 격식체 — '${names.ko[id].blurb}'`);
  }
  const nameOf = N.coachName as ((id: string, loc: string) => { full: string }) | undefined;
  check(typeof nameOf === 'function' && nameOf('kang', 'ja').full === '佐藤 毅' && nameOf('kang', 'xx').full === '김강단 코치', 'coachName(id, 언어) — 모르는 언어는 한국어');
  /* 이름이 코치를 가르는 값이 아니다 — 모든 언어 이름이 서로 달라도 id 는 넷 */
  check(COACH_IDS.join(',') === 'ai,kang,park,choi', '코치 id 는 ai · kang · park · choi 그대로');
}

/* 3) 말투 규칙 · 설정 화면 글 — 세 언어 × 10조합(기본 · 응원 · 분석 각 2, 강단 보통 · 거친 코칭 × 2) + 옛 firm. 한국어 앱 문구는 격식체(질문만 ~요) */
{
  const S = (await import('@/lib/coach/style')) as typeof import('@/lib/coach/style');
  const N = (await import('@/lib/coach/names')) as typeof import('@/lib/coach/names');
  const V = S.TOUGH_WARNING_V;
  const combos: { label: string; style: import('@/lib/coach/style').CoachStyle }[] = [];
  for (const coach of S.COACH_IDS)
    for (const speech of ['polite', 'casual'] as const)
      for (const st of coach === 'kang' ? (['normal', 'tough', 'firm'] as const) : (['normal'] as const)) {
        let style = S.applyStylePatch(S.DEFAULT_STYLE, { coach, speech: { coach, value: speech } });
        if (st === 'tough') style = S.applyStylePatch(style, { kangTough: true, toughAck: V }, '2026-12-11T00:00:00.000Z');
        if (st === 'firm') style = S.applyStylePatch(style, { kangStrong: true });
        combos.push({ label: `${coach} ${speech} ${st}`, style });
      }
  check(combos.filter((c) => !c.label.endsWith('firm')).length === 10, '언어마다 10조합 + 옛 firm 2');
  const HANGUL = /[가-힣]/;
  const KANA = /[ぁ-んァ-ヶ]/;
  for (const locale of ['ko', 'en', 'ja'] as const)
    for (const c of combos) {
      const e = S.effectiveStyle(c.style);
      const rule = S.styleRule(c.style, locale);
      const tag = `${locale} ${c.label}`;
      check(rule.includes(N.coachName(e.coach, locale).full) || (e.coach === 'ai' && rule.includes(N.coachName('ai', locale).full)), `${tag}: 규칙이 그 언어의 코치 이름을 씀`);
      check(locale === 'ko' ? rule.includes('언어: 답은 한국어로만') : locale === 'en' ? rule.includes('reply only in US English') : rule.includes('返信は日本語のみ'), `${tag}: 답 언어 줄`);
      check(locale === 'ko' ? rule.includes('욕 · 욕으로 들리는 말') : locale === 'en' ? rule.includes('No profanity') : rule.includes('罵り言葉'), `${tag}: 욕 금지 줄(모든 세기)`);
      const ex = [...rule.matchAll(locale === 'ko' ? /'([^']+)'/g : /“([^”]+)”/g)].map((m) => m[1]).filter((x) => x.length > 8 && /[.。!?]$/.test(x));
      check(ex.length >= 2, `${tag}: 말투 예가 있음`);
      if (locale === 'en') check(ex.every((x) => !HANGUL.test(x) && !KANA.test(x)), `${tag}: 영어 예에 한글 · 가나 없음`);
      if (locale === 'ja') check(ex.every((x) => !HANGUL.test(x)), `${tag}: 일본어 예에 한글 없음`);
      if (e.strength === 'tough') check(locale === 'ko' ? rule.includes('거친 코칭') : rule.includes('Tough coaching: ON'), `${tag}: 거친 코칭 규칙`);
      else check(!rule.includes('거친 코칭') && !rule.includes('Tough coaching'), `${tag}: 거친 코칭이 아니면 그 규칙 없음`);
      if (e.strength === 'firm') check(locale === 'ko' ? rule.includes('강한 표현: 켜짐') : rule.includes('Firm coaching: ON'), `${tag}: 옛 firm 은 예전 단호한 규칙 그대로`);
      check(!/undefined|null|\[object/.test(rule), `${tag}: 빈 값 없음`);
      const pv = S.stylePreview(e.coach, e.speech, e.strength, locale);
      check(pv.length > 5 && pv !== S.stylePreview(e.coach, e.speech, e.strength, locale === 'ko' ? 'en' : 'ko'), `${tag}: 미리보기가 그 언어`);
      if (locale === 'ko') check(!/요[.!?]?$/.test(pv) && !/요[.!] /.test(pv), `${tag}: 한국어 미리보기에 ~요 문장 없음 — '${pv}'`);
      if (locale === 'ja' && e.speech === 'polite') check(/(です|ます|ましょう|ください)。$/.test(pv), `${tag}: 일본어 丁寧 미리보기는 です・ます — '${pv}'`);
    }
  /* 경고 · 코치 바꾸기 글 — 세 언어. 한국어는 제목(질문)만 ~요, 나머지는 격식체 */
  const formalKo = (t: string) => t.split(/(?<=[.!?])\s+/).every((x) => !/요[.!]?$/.test(x.trim()));
  for (const speech of ['polite', 'casual'] as const) {
    const ko = S.toughWarningCopy('ko', speech);
    check(ko.title.endsWith('까요?') && formalKo(ko.body) && ko.confirm === '강한 표현 켜기', `ko 경고(${speech}): 질문 제목 · 격식 본문 · 짧은 단추`);
    const en = S.toughWarningCopy('en', speech);
    check(en.title === 'Turn on tough coaching?' && en.confirm === 'Turn on' && en.cancel === 'Cancel' && /won’t swear/.test(en.body), `en 경고(${speech}) 설계 문구 그대로`);
    const ja = S.toughWarningCopy('ja', speech);
    check(ja.title === '強い口調をオンにしますか？' && ja.confirm === 'オンにする' && ja.cancel === 'キャンセル' && /罵り言葉/.test(ja.body), `ja 경고(${speech}) 설계 문구 그대로`);
  }
  check(S.toughWarningCopy('en', 'casual').preview === 'Cut the excuses. Get moving. First drill, now.' && S.toughWarningCopy('ja', 'polite').preview === '言い訳はここまでです。今すぐ最初のメニューを始めてください。', '경고 미리보기 — 지금 언어 · 말투의 실제 한 줄');
  for (const id of S.COACH_IDS) {
    const ko = S.coachSwitchCopy(id, 'ko');
    check(ko.title.endsWith('로 바꿀까요?') && formalKo(ko.body) && ko.body.includes(N.coachName(id, 'ko').full), `ko 코치 바꾸기(${id}): 격식 본문 · 이름`);
    check(S.coachSwitchCopy(id, 'en').body.includes(N.coachName(id, 'en').full) && S.coachSwitchCopy(id, 'ja').body.includes(N.coachName(id, 'ja').full), `en · ja 코치 바꾸기(${id}): 그 언어 이름`);
  }
  const sc = S.strongCopy('ko');
  check(formalKo(sc.sub) && formalKo(sc.legacyNote) && sc.label === '강한 표현', '강한 표현 칸 글 · 옛 판 안내가 격식체');
  check(S.speechLabel('polite', 'en') === 'Professional' && S.speechLabel('casual', 'ja') === '親しみのある口調' && S.speechLabel('casual', 'xx') === '반말', '말투 이름 — 세 언어, 모르는 언어는 한국어');
}

/* ─── 4) 서버 문구 · 동의 글 · 정해진 답 · 공 수 안전장치 · 카드 말 · 팔 상태 문장(2026-12-11) ─── */
{
  const HANGUL = /[가-힣]/;
  /* 질문이 아닌 문장이 ~요로 끝나면 해요체(앱 문구는 격식체 — docs/designs/ui-direction-2026-10.md 0절) */
  const formalKo = (t: string) => !/요[.!]/.test(t) && !/요$/.test(t.trim());
  const SC = (await import('@/lib/coach/server-copy')) as typeof import('@/lib/coach/server-copy');
  for (const [key, row] of Object.entries(SC.SERVER_COPY)) {
    check(formalKo(row.ko), `서버 문구 ${key}: 한국어 격식체 — '${row.ko}'`);
    check(!HANGUL.test(row.en) && !HANGUL.test(row.ja) && row.en.length > 0 && row.ja.length > 0, `서버 문구 ${key}: 영어 · 일본어 글이 있고 한글 없음`);
  }
  check(SC.copyOf('gone', 'xx') === SC.SERVER_COPY.gone.ko && SC.copyOf('gone', 'en') === SC.SERVER_COPY.gone.en, '서버 문구: 모르는 언어는 한국어');
  check(SC.tooLongText(500, 'ko') === '500자 이내로 입력해 주십시오.' && /500/.test(SC.tooLongText(500, 'en')) && /500/.test(SC.tooLongText(500, 'ja')), '서버 문구: 길이 안내 세 언어');

  const G = (await import('@/lib/coach/ai-gate')) as typeof import('@/lib/coach/ai-gate');
  for (const why of ['consent', 'age', 'key', 'off', 'budget', 'daily'] as const) {
    check(formalKo(G.aiBlockText(why, 'ko')), `막힘 글 ${why}: 한국어 격식체`);
    check(!HANGUL.test(G.aiBlockText(why, 'en')) && !HANGUL.test(G.aiBlockText(why, 'ja')), `막힘 글 ${why}: 영어 · 일본어`);
    check(G.aiBlockText(why, 'xx') === G.aiBlockText(why, 'ko'), `막힘 글 ${why}: 모르는 언어는 한국어`);
  }

  const C = (await import('@/lib/coach/ai-consent')) as typeof import('@/lib/coach/ai-consent');
  const ko = C.coachAiConsentCopy('ko');
  const en = C.coachAiConsentCopy('en');
  const ja = C.coachAiConsentCopy('ja');
  check(JSON.stringify(Object.keys(ko)) === JSON.stringify(Object.keys(en)) && JSON.stringify(Object.keys(ko)) === JSON.stringify(Object.keys(ja)), '동의 글: 세 언어의 칸이 같다');
  check(ko.version === C.COACH_AI_CONSENT_V && en.version === ko.version && ja.version === ko.version, '동의 글: 판은 언어와 상관없이 하나');
  check((C.COACH_AI_CONSENT_V as string) !== '2026-11-27', '동의 글: 글이 바뀌어 판을 올렸다(옛 동의는 다시 받는다)');
  for (const k of ['when', 'items', 'notSent', 'purpose', 'retention', 'refusal'] as const) {
    check(formalKo(ko[k].replace(/\?/g, '')), `동의 글 ${k}: 한국어 격식체`);
    check(!HANGUL.test(en[k]) && !HANGUL.test(ja[k]), `동의 글 ${k}: 영어 · 일본어에 한글 없음`);
  }
  check(C.coachAiConsentCopy('xx').title === ko.title, '동의 글: 모르는 언어는 한국어');
  check(/확인되지 않았습니다/.test(ko.retention) && /not been confirmed/.test(en.retention) && /確認できていません/.test(ja.retention), '동의 글: 확인하지 못한 제공자 조건을 확인되지 않았다고 적음(지어내지 않음)');
  check(/알림.*AI를 사용하지 않습니다/.test(ko.when), '동의 글: 코치 알림 · 주간 리뷰는 AI 를 부르지 않는다고 적음');
  check(/통증 알림은 그대로/.test(ko.refusal) && /다음 메시지부터 보내지 않습니다/.test(ko.refusal), '동의 글: 거부해도 통증 알림은 그대로, 끄면 다음 메시지부터 안 보냄');
  check(C.coachAiConsentRecordVersion('ja') === `${C.COACH_AI_CONSENT_V}/ja` && C.coachAiConsentRecordVersion('xx') === `${C.COACH_AI_CONSENT_V}/ko`, '동의 기록 판: 판/언어');
  const rec = (version: string, revoked = false) => ({ id: version, version, agreedAt: new Date('2026-12-11T00:00:00Z'), revokedAt: revoked ? new Date('2026-12-11T01:00:00Z') : null, source: 'test' });
  check(C.coachAiConsentOf([rec(`${C.COACH_AI_CONSENT_V}/en`)]).valid && C.coachAiGrantId([rec(`${C.COACH_AI_CONSENT_V}/en`)]) != null, '동의: 지금 판(어느 언어든)이면 유효');
  for (const [copy, term] of [[ko, /기억/], [en, /memor(y|ies)/i], [ja, /記憶/]] as const) {
    check(term.test(copy.items) && term.test(copy.retention) && term.test(copy.refusal), '기억 전송 · 보관 · 철회 안내 ' + copy.title);
  }
  for (const v of ['2026-12-11', '2026-12-11/ja', C.COACH_AI_CONSENT_V + '/ko/extra', C.COACH_AI_CONSENT_V + '/xx']) {
    check(!C.coachAiConsentOf([rec(v)]).valid && C.coachAiGrantId([rec(v)]) == null, '이전 동의 · 잘못된 언어 무효 ' + v);
  }
  check(C.coachAiConsentOf([rec(C.COACH_AI_CONSENT_V)]).valid, '동의: 언어 없는 지금 판(옛 기록 모양)도 유효');
  check(!C.coachAiConsentOf([rec('2026-11-27')]).valid && C.coachAiGrantId([rec('2026-11-27')]) == null, '동의: 옛 판은 무효');
  check(!C.coachAiConsentOf([rec(`${C.COACH_AI_CONSENT_V}/ko`, true)]).valid, '동의: 거둔 기록은 무효');
  check(!C.coachAiConsentOf([rec(`${C.COACH_AI_CONSENT_V}x/ko`)]).valid, '동의: 판 글자가 앞만 같은 다른 판은 무효');

  const P = (await import('@/lib/coach/ai-prompt')) as typeof import('@/lib/coach/ai-prompt');
  for (const loc of ['en', 'ja'] as const)
    for (const sp of ['polite', 'casual'] as const)
      for (const why of ['refusal', 'other'] as const) {
        const t = P.fallbackReply(why, sp, loc);
        check(t.length > 0 && !HANGUL.test(t) && t !== P.fallbackReply(why, sp, 'ko'), `정해진 답 ${loc} · ${sp} · ${why}: 그 언어 글`);
      }
  check(P.fallbackReply('refusal', 'polite') === '그 이야기는 도와드리기 어려워요. 훈련이나 기록 이야기를 해 주세요.', '정해진 답: 한국어(코치 말 — 저장된 말투)는 예전 글 그대로');
  check(P.fallbackReply('other', 'casual', 'en') !== P.fallbackReply('other', 'polite', 'en') && P.fallbackReply('other', 'casual', 'ja') !== P.fallbackReply('other', 'polite', 'ja'), '정해진 답: 영어 · 일본어도 말투마다 다르다');

  const plan = { throwing: true, min: 20, max: 30, minIntensity: 5, maxIntensity: 7, reason: '불펜 날', outing: null, cap: 85, stop: null } as import('@/lib/coach/ai-prompt').CoachAiPitchPlan;
  const rest = { ...plan, throwing: false, min: null, max: null, stop: null, reason: '쉬는 날' } as import('@/lib/coach/ai-prompt').CoachAiPitchPlan;
  const blockEn = ['Throw up to 60 pitches today.', 'You can throw 60 pitches in the bullpen today.', 'Let’s go 60 pitches today.', 'Aim for 45 pitches today.', 'I recommend 70 pitches today.'];
  const keepEn = ['You threw 60 pitches yesterday, so stay light.', 'Pro starters usually throw about 100 pitches per game.', 'Stay within 20–30 pitches today.', 'Throw 25 pitches today.', 'Last week you logged 90 pitches on Monday.'];
  const blockJa = ['今日は60球まで投げてください。', '今日は60球投げよう。', '今日は45球を目安にしましょう。', '今日のブルペンは70球くらいでいいです。'];
  const keepJa = ['昨日は60球投げたので、今日は軽めにしましょう。', 'プロの先発は一般的に100球前後投げます。', '今日は20〜30球の範囲で投げてください。', '今日は25球投げてください。'];
  for (const t of blockEn) {
    const g = P.guardPitchReply(t, plan, 'polite', 'en');
    check(g != null && !HANGUL.test(g) && /20–30/.test(g), `공 수 안전장치 en: 막음 — '${t}' → '${g}'`);
  }
  for (const t of keepEn) check(P.guardPitchReply(t, plan, 'polite', 'en') == null, `공 수 안전장치 en: 그대로 — '${t}'`);
  for (const t of blockJa) {
    const g = P.guardPitchReply(t, plan, 'casual', 'ja');
    check(g != null && !HANGUL.test(g) && /20〜30/.test(g), `공 수 안전장치 ja: 막음 — '${t}' → '${g}'`);
  }
  for (const t of keepJa) check(P.guardPitchReply(t, plan, 'casual', 'ja') == null, `공 수 안전장치 ja: 그대로 — '${t}'`);
  const restEn = P.guardPitchReply('Throw 20 pitches today.', rest, 'polite', 'en');
  check(restEn != null && !HANGUL.test(restEn) && !/20/.test(restEn), `공 수 안전장치 en: 쉬는 날 공 수 권하기는 막고 그 언어로 — '${restEn}'`);
  const noConsentJa = P.guardPitchReply('今日は30球投げてください。', 'no-consent', 'polite', 'ja');
  check(noConsentJa != null && /健康情報/.test(noConsentJa), `공 수 안전장치 ja: 건강 동의 없음 — '${noConsentJa}'`);
  check(P.guardPitchReply('오늘은 200구까지 던져요.', plan, 'polite', 'en') != null, '공 수 안전장치: 설정과 다른 언어(한국어)로 온 답도 막음');
  check(P.guardPitchReply('Throw up to 200 pitches today.', plan, 'polite', 'ko') != null, '공 수 안전장치: 한국어 설정에 영어로 온 답도 막음');

  const cardYes = { en: ['I made a card for you to log today’s bullpen.', 'Tap the card below to save it.', 'Here’s a card to move Wednesday.'], ja: ['カードを作りました。押して保存してください。', '下のカードから記録できます。', 'カードを押して保存してください。'] };
  const cardNo = { en: ['I couldn’t make a card for that.', 'Cards can only change this week.', 'Check in first.'], ja: ['そのカードは作れませんでした。', 'まずチェックインしてください。'] };
  for (const loc of ['en', 'ja'] as const) {
    for (const t of cardYes[loc]) check(P.claimsCard(t, loc), `카드 말 ${loc}: 만들었다는 말 — '${t}'`);
    for (const t of cardNo[loc]) check(!P.claimsCard(t, loc), `카드 말 ${loc}: 만들었다는 말 아님 — '${t}'`);
  }
  check(P.claimsCard('카드를 만들었어요.', 'en'), '카드 말: 언어와 다르게 온 한국어 주장도 봄');

  check(P.coachArmLine('오늘 80구로 만 15세 하루 한도 75구를 넘었어요.') === '오늘 80구로 나이별 하루 한도 75구를 넘었어요.', '팔 상태 문장: 정확한 나이를 빼고 나이별 한도로');
  check(P.coachArmLine('최근 메모에 ‘찌릿, 뻐근’ 같은 말이 있었어요. 체크인으로 확인해 주세요.') === '최근 메모에 통증을 뜻하는 말이 있었어요. 체크인으로 확인해 주세요.', '팔 상태 문장: 메모에서 찾은 말 원문을 빼고 뜻만');
  check(P.coachArmLine('오늘은 쉬어요.') === '오늘은 쉬어요.', '팔 상태 문장: 다른 문장은 그대로');
}

/* ─── 5) 목표 이어 묻기 카드 · 목표 답 오류(코치 탭 · 알림 글 — 앱 문구) ─── */
{
  const HANGUL = /[가-힣]/;
  const GL = (await import('@/lib/coach/goal')) as typeof import('@/lib/coach/goal');
  const base = { what: 'landing balance', trigger: '불펜' as const, checkOn: '2026-11-19', watchFrom: '2026-11-17', status: 'open' as const, feel: null, result: null, setOn: '2026-11-17', laterOn: null, answeredOn: null };
  const pen = (date: string) => ({ date, sessionType: '불펜', pitchCount: 30 });
  const cases: [string, Parameters<typeof GL.goalCardOf>[0], Parameters<typeof GL.goalCardOf>[1], string][] = [
    ['waiting', base, [], '2026-11-18'],
    ['how', base, [pen('2026-11-18')], '2026-11-18'],
    ['did', base, [], '2026-11-20'],
    ['did-date', { ...base, trigger: null }, [], '2026-11-19'],
  ];
  for (const [label, g, logs, today] of cases) {
    const ko = GL.goalCardOf(g, logs, today, 'ko')?.text ?? '';
    const en = GL.goalCardOf(g, logs, today, 'en')?.text ?? '';
    const ja = GL.goalCardOf(g, logs, today, 'ja')?.text ?? '';
    const kinds = new Set([GL.goalCardOf(g, logs, today, 'ko')?.kind, GL.goalCardOf(g, logs, today, 'en')?.kind, GL.goalCardOf(g, logs, today, 'ja')?.kind]);
    check(kinds.size === 1, `목표 카드 ${label}: 언어와 상관없이 같은 종류`);
    const statementsKo = ko.split(/(?<=[.?])\s+/).filter((x) => !x.endsWith('?'));
    check(ko.length > 0 && statementsKo.every((x) => !/요\.$/.test(x)), `목표 카드 ${label}: 한국어 문장은 격식체(질문만 ~요) — '${ko}'`);
    check(en.length > 0 && ja.length > 0 && !HANGUL.test(en) && !HANGUL.test(ja), `목표 카드 ${label}: 영어 · 일본어 글 — '${en}' / '${ja}'`);
    check(en.includes('landing balance') && ja.includes('landing balance'), `목표 카드 ${label}: 정한 목표 글은 그대로`);
  }
  check(GL.goalCardOf(base, [], '2026-11-18')?.text === GL.goalCardOf(base, [], '2026-11-18', 'ko')?.text, '목표 카드: 언어를 안 주면 한국어');
  const done = { ...base, status: 'done' as const };
  for (const loc of ['ko', 'en', 'ja'] as const) {
    const e1 = GL.applyGoalAnswer(done, { kind: 'later' }, '2026-11-18', loc);
    const e2 = GL.applyGoalAnswer(base, { kind: 'how', feel: 'good', text: '어깨 통증이 있었어' }, '2026-11-18', loc);
    const e3 = GL.applyGoalAnswer(base, { kind: 'how', feel: 'good', text: 'x'.repeat(GL.GOAL_RESULT_MAX + 1) }, '2026-11-18', loc);
    const msgs = [e1, e2, e3].map((r) => ('error' in r ? r.error : ''));
    check(msgs.every((m) => m.length > 0), `목표 답 오류 ${loc}: 세 가지 모두 막힘`);
    if (loc === 'ko') check(msgs.every((m) => !/요\.$/.test(m)), `목표 답 오류 ko: 격식체 — ${JSON.stringify(msgs)}`);
    else check(msgs.every((m) => !HANGUL.test(m)), `목표 답 오류 ${loc}: 그 언어 — ${JSON.stringify(msgs)}`);
  }
}

/* ─── 6) 기록 이름표(기록 대화 머리 — 앱 문구) ─── */
{
  const HANGUL = /[가-힣]/;
  const RL = (await import('@/lib/coach/record-label')) as typeof import('@/lib/coach/record-label');
  const week = [{ date: '2026-11-16' }];
  check(RL.weekRecordLabel('2026-11-16', week) === '이번 주 계획' && RL.weekRecordLabel('2026-11-16', week, 'ko') === '이번 주 계획', '기록 이름표: 한국어 그대로(언어를 안 주면 한국어)');
  for (const loc of ['en', 'ja'] as const) {
    const w = RL.weekRecordLabel('2026-11-16', week, loc) ?? '';
    const r = RL.reportRecordLabel('2026-11-21T03:00:00Z', loc);
    const r0 = RL.reportRecordLabel('not-a-date', loc);
    check([w, r, r0].every((x) => x.length > 0 && !HANGUL.test(x)), `기록 이름표 ${loc}: 그 언어 — ${JSON.stringify([w, r, r0])}`);
    check(/21/.test(r) && !/21/.test(r0), `기록 이름표 ${loc}: 날짜가 있으면 날짜(한국 날짜)`);
  }
  check(RL.weekRecordLabel('2026-11-17', week, 'en') === null, '기록 이름표: 이번 주 첫날이 아니면 없음(언어와 상관없이)');
}

/* ─── 7) 일정 조정 오류(코치 탭 · 카드 실행 — 앱 문구) ─── */
{
  const HANGUL = /[가-힣]/;
  const AD = (await import('@/lib/coach/adjust')) as typeof import('@/lib/coach/adjust');
  const week = Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${String(16 + i).padStart(2, '0')}`, items: i === 2 ? [{ kind: 'rest' }] : [{ kind: 'train', fence: { minutes: 60, heavyLower: false, light: false } }], reasons: [], owner: 'coach', rule: 'none', rank: 'none' })) as unknown as Parameters<typeof AD.applyAdjust>[0];
  const none = () => false;
  const errs = (loc?: 'ko' | 'en' | 'ja') =>
    [
      AD.applyAdjust(week, { kind: 'skip', date: '2026-12-01' }, none, loc),
      AD.applyAdjust(week, { kind: 'skip', date: '2026-11-16' }, () => true, loc),
      AD.applyAdjust(week, { kind: 'skip', date: '2026-11-18' }, none, loc),
      AD.applyAdjust(week, { kind: 'minutes', date: '2026-11-18', minutes: 45 }, none, loc),
      AD.applyAdjust(week, { kind: 'move', from: '2026-11-18', to: '2026-11-19' }, none, loc),
    ].map((r) => ('error' in r ? r.error : ''));
  const ko = errs('ko');
  check(JSON.stringify(errs()) === JSON.stringify(ko), '조정 오류: 언어를 안 주면 한국어(도구 거절 · 옛 호출 그대로)');
  check(ko.every((e) => e.length > 0 && !/요\.$/.test(e)), `조정 오류 ko: 격식체 — ${JSON.stringify(ko)}`);
  for (const loc of ['en', 'ja'] as const) {
    const e = errs(loc);
    check(e.every((x) => x.length > 0 && !HANGUL.test(x)), `조정 오류 ${loc}: 그 언어 — ${JSON.stringify(e)}`);
  }
}

console.log(failures.length ? `\ncoach l10n: ${failures.length} failed, ${passed} passed` : `\ncoach l10n: ${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
