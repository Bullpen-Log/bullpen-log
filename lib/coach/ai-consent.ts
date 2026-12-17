import { consentStateOf, type ConsentRecord, type ConsentState } from '@/lib/analysis-consent';
import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 코치 AI 국외 이전 동의 — 선택(docs/designs/ai-coach.md 10-6 U43, 개인정보 보호법 국외 이전). 기록은 AnalysisConsent 표에 purpose 'coachAi'(건강정보 · 3D 와 같은 틀).
 * 거부해도 코치는 시작된다 — 대화 칸이 없고 설명은 정해진 문장. 거두면 대화 기록을 지운다.
 * 판을 올리는 것은 알릴 내용이 바뀔 때만.
 *
 * 2026-12-11 판(동의 감사 반영, docs/work-orders/coach-final-dec11.md): 실제로 보내는 것과 글을 맞췄다 — 체크인의 등판 답 · 운동 힘든 정도 · 못 한 까닭 ·
 * 달력 일정의 시각과 종류 · 앱 설정(던지는 손 · 운동 수준 · 목표) · 코치 설정(코치 · 말투 · 강한 표현 · 답 언어)이 가는데 글에 없었고, '체크인은 보내지 않는다'고
 * 적혀 있었다. 쓰지 않는 'AI 설명 만들기' · 꺼진 구속 측정 · 영양을 뺐다. 직접 적은 메시지는 그대로 간다고 알린다. 앱 문구라 한국어는 격식체, 영어 · 일본어 글을 둔다.
 * 동의 기록의 판에 보여 준 언어를 붙인다(`${판}/${언어}`) — 어느 글에 동의했는지 남는다. 지금 판이면 언어와 상관없이 유효.
 * 제공자 쪽은 Anthropic 공식 안내의 상용 API 기본값과 그 예외만 적는다(발주서 추가 지시 — 보관: privacy.claude.com 7996866, 2026-07-01 갱신 /
 * 학습: 7996868, 2026-08-18 갱신, 2026-12-11 확인). 받는 곳의 법인 이름 · 연락처는 anthropic.com/legal/privacy(9절, Anthropic PBC · privacy@anthropic.com). 싱커 조직의 별도 계약 · 설정(무보관 계약 · 학습 허용 등)은 저장소에서 확인할 수 없어 확인되지 않았다고
 * 적는다 — 무보관 · 무조건 학습 안 함 · 싱커 전용 계약을 단정하지 않는다. 확인하면 글을 바꾸고 판을 올린다.
 */
export const COACH_AI_PURPOSE = 'coachAi';
// 기억의 전송·보관·삭제를 추가한 판. 이전 동의로는 전송하지 않는다.
export const COACH_AI_CONSENT_V = '2026-12-18';

export type CoachAiConsentCopy = {
  version: string;
  title: string;
  to: string;
  when: string;
  items: string;
  notSent: string;
  purpose: string;
  retention: string;
  refusal: string;
};

const COPY: Record<CoachLocale, Omit<CoachAiConsentCopy, 'version'>> = {
  ko: {
    title: 'AI 코치 대화 · 국외 이전 동의(선택)',
    to: 'Anthropic PBC(미국) · privacy@anthropic.com',
    when: '코치에게 메시지를 보낼 때마다 암호화된 연결로 보냅니다. 앱이 혼자 보내는 일은 없습니다(코치 알림 · 주간 리뷰는 AI를 사용하지 않습니다).',
    items:
      '① 직접 입력한 글: 입력한 메시지 원문(최대 500자), 같은 대화의 최근 메시지(최대 20개 · 30일 이내, 코치가 남긴 메시지 포함), 코치와 정한 목표와 그 결과로 적은 글. ② 앱이 메시지마다 함께 보내는 기록: 화면에서 고른 기록, 코치 설정(코치 · 말투 · 강한 표현 · 답 언어), 나이대(만 14~16세 · 17~19세 · 20세 이상), 역할 · 목표 순위, 이번 주 일정과 한 일 · 남은 일 · 못 한 까닭, 오늘 운동(운동 이름 · 세트 · 횟수 · 무게 · 시간 · 고른 까닭), 오늘 체크인의 등판 일정 답, 최근 7일 투구 기록(날짜 · 종류 · 투구 수 · 강도)과 운동의 힘든 정도, 최근 4주 운동 무게 흐름 · 투구 만족도와 감각 칩 · 잘 던진 날 찾기 결과, 3D 동작 분석 판정 · 메커니즘 처방 · 최근 2주 암케어 기록. ③ 건강정보 동의가 있을 때만: 오늘 체크인(컨디션 · 잠의 질 · 어깨 · 팔꿈치 통증)과 팔 상태 · 투구 한도 · 오늘 투구 계획 · 피할 동작과 그 까닭, 코치가 찾아보는 체크인 기록. ④ 코치가 필요할 때 찾아보는 기록(최근 1년): 투구 기록(날짜 · 종류 · 투구 수 · 강도 · 만족도 · 감각 칩), 운동 · 암케어 · 메커니즘 기록, 운동 프로그램, 3D 분석 이력, 달력 일정의 날짜 · 시각 · 종류(내 일정 또는 팀 · 레슨), 앱 설정(던지는 손 · 운동 수준 · 목표 · 운동 시간 · 장비). ⑤ 기억을 켜면 직접 확인하거나 수정해 저장한 기억을 다른 대화에서도 메시지와 함께 Anthropic에 보냅니다. 기억을 끄거나 삭제해도 최근 대화에 같은 내용이 있으면 대화의 일부로 전송될 수 있습니다.',
    notSent:
      '이름 · 닉네임 · 이메일 · 계정 번호 · 생년월일(나이대만 보냅니다) · 체크인 메모 · 투구 기록 메모 · 운동 메모 · 달력 일정의 제목과 메모 · 대화방 이름 · 영상과 사진 · 3D 분석의 각도 숫자 · 위치는 보내지 않습니다. 메시지에 직접 적은 내용은 그대로 보내므로 다른 사람의 이름이나 개인정보는 적지 마십시오.',
    purpose: '보낸 메시지에 대한 코치 답변을 만드는 데만 사용합니다. 코치는 기록을 찾아보고 일정 · 운동 · 기록 · 설정을 바꾸는 카드를 제안할 수 있으며, 실제 변경은 사용자가 카드를 누를 때만 일어납니다.',
    retention:
      '싱커는 저장한 기억을 직접 삭제하거나 AI 동의를 철회하거나 탈퇴할 때까지 보관합니다. 기억을 끄거나 대화만 지워도 기억은 남습니다. 재동의 후에는 기억 사용, 경기 일정 충돌 확인, 불펜 뒤 비교를 각각 다시 켜야 합니다. 변경 이력(식별자 · 종류 · 시각)은 본문 없이 탈퇴 시까지 남습니다. 싱커는 대화 메시지를 30일이 지나면 삭제하고, 30일 동안 쓰지 않은 대화방도 삭제합니다. 대화방 이름과 코치와 정한 목표(결과로 적은 글 포함)는 그 대화방이나 목표가 남아 있는 동안 보관합니다. AI 코치를 끄면 대화와 목표를 바로 모두 삭제합니다. 비용 관리를 위한 사용 기록(날짜 · 모델 · 토큰 수 · 비용)은 대화 내용 없이 남습니다. Anthropic의 상용 API 기본 정책에서는 보낸 내용과 답을 받거나 만든 날부터 30일 안에 삭제하고, 기본적으로 모델 학습에 쓰지 않습니다. 다만 이용 정책 위반으로 표시된 내용은 최대 2년(분류 점수는 최대 7년), 법에 따라 필요한 경우에는 그보다 오래 보관될 수 있고, 계약이 허용하면 익명 처리한 자료를 연구 · 통계에 쓸 수 있습니다. 싱커와 Anthropic 사이의 별도 계약 · 설정은 아직 확인되지 않았습니다. 확인되면 이 안내를 바꾸고 다시 동의를 받습니다.',
    refusal:
      '동의하지 않아도 운동 · 기록 · 버튼으로 하는 일정 조정과 체크인 통증 알림은 그대로 사용할 수 있습니다. AI 코치 대화와 코치가 대화에 남기는 메시지(통증 확인 · 3D 다시 찍기 안내 등)는 사용할 수 없습니다. 동의는 코치 설정에서 언제든 끌 수 있으며, 끄면 대화 기록과 정한 목표가 삭제되고 다음 메시지부터 보내지 않습니다. 동의를 철회하면 저장한 기억도 모두 삭제됩니다.',
  },
  en: {
    title: 'AI coach chat · consent to transfer data abroad (optional)',
    to: 'Anthropic PBC (United States) · privacy@anthropic.com',
    when: 'Each time you send a message to your coach, over an encrypted connection. The app never sends anything on its own (coach notifications and weekly reviews don’t use AI).',
    items:
      '(1) What you type: the message exactly as you typed it (up to 500 characters), recent messages in the same chat (up to 20, within 30 days, including messages your coach posted), and the goal you set with your coach and what you wrote about the result. (2) Records the app sends with every message: any record you selected on screen, your coach settings (coach, tone, tough coaching, reply language), your age band (14–16, 17–19, 20+), your role and priorities, this week’s plan with what you did, what is left and reasons for missed sessions, today’s workout (exercise names, sets, reps, weights, minutes and why they were chosen), your game-schedule answer from today’s check-in, the last 7 days of pitch logs (date, type, pitch count, intensity) and how hard your workouts felt, 4-week trends of workout weights, pitch satisfaction and feel tags, good-day findings, 3D motion analysis verdicts, mechanics prescriptions and the last 2 weeks of arm care. (3) Only with health information consent: today’s check-in (condition, sleep quality, shoulder and elbow pain), your arm status, pitch limits, today’s pitch plan, movements to avoid and why, and check-ins your coach looks up. (4) Records your coach can look up when needed (last 12 months): pitch logs (date, type, pitch count, intensity, satisfaction, feel tags), workout, arm care and mechanics records, your training program, 3D analysis history, calendar events’ date, time and type (personal or team/lesson), and app settings (throwing hand, training level, goal, workout minutes, equipment). (5) When memory is on, memories you confirmed or edited are sent to Anthropic with your messages across chats. Even after you turn memory off or delete a memory, the same text may still be sent as part of recent chat history.',
    notSent:
      'We don’t send your name, nickname, email, account ID, date of birth (only your age band), check-in notes, pitch log notes, workout notes, calendar event titles and notes, chat names, videos and photos, 3D angle numbers or location. Anything you type in a message is sent as written, so don’t include other people’s names or personal information.',
    purpose: 'Only to write your coach’s reply to the message you sent. Your coach can look up records and suggest cards that change your plan, workouts, records or settings; nothing changes until you tap a card.',
    retention:
      'Sinker keeps saved memories until you delete them, withdraw AI consent or delete your account. Turning memory off or clearing chats does not delete memories. After renewing consent, turn memory, game conflict checks and bullpen comparisons back on individually to use them. Change logs (IDs, action and time, without the text) remain until account deletion. Sinker deletes chat messages after 30 days and deletes chats that haven’t been used for 30 days. Chat names and the goal you set with your coach (including what you wrote about the result) are kept while that chat or goal exists. Turning off the AI coach deletes your chats and goal right away. Usage records for cost control (date, model, token counts, cost) are kept without chat content. Under Anthropic’s default policy for commercial API customers, what we send and the replies are deleted within 30 days of receipt or generation and are not used to train models by default. However, content flagged for a Usage Policy violation may be kept for up to 2 years (classification scores for up to 7 years), data may be kept longer when the law requires it, and anonymized data may be used for research or statistics where the contract permits. Any separate agreement or settings between Sinker and Anthropic have not been confirmed yet. When they are, we will update this notice and ask for your consent again.',
    refusal:
      'If you don’t agree, workouts, records, plan changes with buttons and check-in pain alerts still work. AI coach chat and messages your coach posts in the chat (pain checks, 3D re-test reminders and similar) are not available. You can turn this off anytime in Coach Settings; your chat history and goal are then deleted and nothing is sent from your next message on. Withdrawing consent also deletes all saved memories.',
  },
  ja: {
    title: 'AIコーチとの会話・国外移転への同意（任意）',
    to: 'Anthropic PBC（米国）・privacy@anthropic.com',
    when: 'コーチにメッセージを送るたびに、暗号化された接続で送信します。アプリが自動で送ることはありません（コーチ通知・週間レビューにはAIを使いません）。',
    items:
      '① 自分で入力した内容：入力したメッセージの原文（最大500文字）、同じ会話の最近のメッセージ（最大20件・30日以内、コーチが残したメッセージを含む）、コーチと決めた目標とその結果について書いた内容。② アプリがメッセージごとに一緒に送る記録：画面で選んだ記録、コーチ設定（コーチ・口調・強い口調・返信の言語）、年齢層（14〜16歳・17〜19歳・20歳以上）、役割・目標の優先順位、今週の予定とやったこと・残っていること・できなかった理由、今日のトレーニング（種目名・セット・回数・重量・時間・選んだ理由）、今日のチェックインの登板予定の回答、直近7日の投球記録（日付・種類・投球数・強度）とトレーニングのきつさ、直近4週のトレーニング重量の推移・投球の満足度と感覚タグ・よく投げられた日の結果、3D動作分析の判定・メカニクス処方・直近2週のアームケア記録。③ 健康情報への同意がある場合のみ：今日のチェックイン（コンディション・睡眠の質・肩・肘の痛み）と腕の状態・投球上限・今日の投球計画・避ける動作とその理由、コーチが参照するチェックインの記録。④ コーチが必要に応じて参照する記録（直近1年）：投球記録（日付・種類・投球数・強度・満足度・感覚タグ）、トレーニング・アームケア・メカニクスの記録、トレーニングプログラム、3D分析の履歴、カレンダーの予定の日付・時刻・種類（自分の予定またはチーム・レッスン）、アプリ設定（投げる手・トレーニングレベル・目標・トレーニング時間・用具）。 ⑤ 記憶をオンにすると、確認または編集して保存した記憶を、別の会話でもメッセージと一緒にAnthropicに送信します。記憶をオフにしたり削除したりしても、同じ内容が最近の会話に残っている場合は会話の一部として送信されることがあります。',
    notSent:
      '名前・ニックネーム・メールアドレス・アカウント番号・生年月日（年齢層のみ送信）・チェックインのメモ・投球記録のメモ・トレーニングのメモ・カレンダーの予定のタイトルとメモ・会話の名前・動画と写真・3D分析の角度の数値・位置情報は送信しません。メッセージに直接書いた内容はそのまま送信されるため、他の人の名前や個人情報は書かないでください。',
    purpose: '送ったメッセージへのコーチの返信を作るためだけに使います。コーチは記録を参照し、予定・トレーニング・記録・設定を変えるカードを提案できます。実際の変更は、あなたがカードを押したときだけ行われます。',
    retention:
      '保存した記憶は、削除、AIへの同意の撤回、または退会まで保持します。記憶をオフにしても、会話だけを削除しても記憶は残ります。再同意後は、記憶、試合日程の重複チェック、ブルペン後の比較をそれぞれ再度オンにする必要があります。変更履歴（識別子・操作・日時、本文なし）は退会まで残ります。 シンカーは会話のメッセージを30日後に削除し、30日間使われていない会話も削除します。会話の名前とコーチと決めた目標（結果について書いた内容を含む）は、その会話や目標がある間は保存します。AIコーチをオフにすると、会話と目標をすぐにすべて削除します。費用管理のための利用記録（日付・モデル・トークン数・費用）は会話の内容なしで残ります。Anthropicの商用API向けの標準ポリシーでは、送った内容と返信は受信・生成から30日以内に削除され、標準ではモデルの学習に使われません。ただし、利用ポリシー違反として判定された内容は最大2年（判定スコアは最大7年）、法律で必要な場合はそれ以上保存されることがあり、契約で認められている場合は匿名化したデータが研究・統計に使われることがあります。シンカーとAnthropicの個別の契約・設定はまだ確認できていません。確認でき次第、この案内を更新し、改めて同意をお願いします。',
    refusal:
      '同意しなくても、トレーニング・記録・ボタンでの予定変更・チェックインの痛みの通知はそのまま使えます。AIコーチとの会話と、コーチが会話に残すメッセージ（痛みの確認・3Dの再撮影の案内など）は使えません。同意はコーチ設定でいつでもオフにでき、オフにすると会話の記録と決めた目標が削除され、次のメッセージから送信されません。 同意を撤回すると、保存した記憶もすべて削除されます。',
  },
};

/** 그 언어의 동의 글 — 모르는 언어는 한국어. version 은 판 하나(언어와 상관없음) */
export function coachAiConsentCopy(locale: unknown = DEFAULT_COACH_LOCALE): CoachAiConsentCopy {
  return { version: COACH_AI_CONSENT_V, ...COPY[isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE] };
}

/** 옛 이름 — 한국어 글(지난 호출 · 시험 호환) */
export const COACH_AI_CONSENT: CoachAiConsentCopy = coachAiConsentCopy('ko');

/** 동의 기록에 남길 판 — 판 + 보여 준 언어(어느 글에 동의했는지) */
export const coachAiConsentRecordVersion = (locale: unknown) => `${COACH_AI_CONSENT_V}/${isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE}`;

/** 지금 판의 기록인가 — '판' 그대로(옛 기록 · 시험) 또는 '판/언어' */
const currentVersion = (v: string) => v === COACH_AI_CONSENT_V || (v.startsWith(`${COACH_AI_CONSENT_V}/`) && isCoachLocale(v.slice(COACH_AI_CONSENT_V.length + 1)));

export function coachAiConsentOf(records: readonly ConsentRecord[]): ConsentState {
  return consentStateOf(
    records.map((r) => (currentVersion(r.version) ? { ...r, version: COACH_AI_CONSENT_V } : r)),
    true,
    COACH_AI_CONSENT_V
  );
}

/** Identity of the current grant, even if a user later consents to the same version again. */
export function coachAiGrantId(records: readonly ConsentRecord[]): string | null {
  return records.find((record) => currentVersion(record.version) && record.revokedAt == null)?.id ?? null;
}
