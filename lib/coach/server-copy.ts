import { DEFAULT_COACH_LOCALE, isCoachLocale, type CoachLocale } from '@/lib/coach/locale';

/**
 * 코치 서버 동작이 돌려주는 앱 문구(오류 · 막힘 · 안내) — 언어마다(2026-12-11, docs/work-orders/coach-final-dec11.md 2 · 4절). 순수 파일.
 * 한국어는 격식체(실제 질문만 ~요, docs/designs/ui-direction-2026-10.md 0절). 코치가 대화에서 하는 말이 아니라 앱이 쓴 글이다.
 */
const COPY = {
  notStarted: { ko: '코치를 시작한 뒤에 사용할 수 있습니다.', en: 'Start your coach first to use this.', ja: 'コーチを始めると使えます。' },
  threadMissing: { ko: '대화를 찾을 수 없습니다.', en: 'This chat could not be found.', ja: 'この会話が見つかりません。' },
  searchEmpty: { ko: '찾을 말을 입력해 주십시오.', en: 'Type something to search for.', ja: '探す言葉を入力してください。' },
  listStale: { ko: '대화 기록이 바뀌었습니다. 다시 여십시오.', en: 'Your chat history changed. Open it again.', ja: '会話の記録が変わりました。もう一度開いてください。' },
  searchStale: { ko: '대화 기록이 바뀌었습니다. 다시 찾으십시오.', en: 'Your chat history changed. Search again.', ja: '会話の記録が変わりました。もう一度検索してください。' },
  searchTooLong: { ko: '찾을 말은 40자까지 입력할 수 있습니다.', en: 'Search for up to 40 characters.', ja: '検索は40文字までです。' },
  recordMissing: { ko: '이 기록을 확인할 수 없습니다.', en: 'This record isn’t available.', ja: 'この記録を確認できません。' },
  renameLength: { ko: '이름은 1~40자로 입력해 주십시오.', en: 'Enter a name of 1–40 characters.', ja: '名前は1〜40文字で入力してください。' },
  mainNoRename: { ko: '메인 대화는 이름을 바꿀 수 없습니다.', en: 'The main chat can’t be renamed.', ja: 'メインの会話の名前は変更できません。' },
  tapAgain: { ko: '다시 눌러 주십시오.', en: 'Please tap again.', ja: 'もう一度タップしてください。' },
  consentChanged: { ko: '동의 내용이 바뀌었습니다. 다시 읽고 동의해 주십시오.', en: 'The consent text has changed. Please read it again and agree.', ja: '同意内容が変わりました。もう一度読んでから同意してください。' },
  styleInvalid: { ko: '지원하지 않는 설정입니다. 다시 선택해 주십시오.', en: 'That setting isn’t supported. Please choose again.', ja: 'サポートされていない設定です。もう一度選んでください。' },
  emptyText: { ko: '보낼 내용을 입력해 주십시오.', en: 'Type a message to send.', ja: '送る内容を入力してください。' },
  sendAgain: { ko: '다시 보내 주십시오.', en: 'Please send it again.', ja: 'もう一度送ってください。' },
  noWeek: { ko: '이번 주 일정이 없습니다.', en: 'There is no plan for this week.', ja: '今週の予定がありません。' },
  selectedMissing: {
    ko: '선택한 기록을 확인할 수 없습니다. 원래 화면에서 다시 열어 주십시오.',
    en: 'The selected record isn’t available. Open it again from its screen.',
    ja: '選んだ記録を確認できません。元の画面からもう一度開いてください。',
  },
  selectedTooOld: {
    ko: '1년이 지났거나 날짜를 알 수 없는 기록은 코치에게 보내지 않습니다. 최근 1년 안의 기록을 골라 주십시오.',
    en: 'Records older than 12 months, or without a known date, aren’t sent to your coach. Please choose one from the last 12 months.',
    ja: '1年以上前の記録や日付が分からない記録はコーチに送りません。直近1年の記録を選んでください。',
  },
  consentMoved: {
    ko: '대화 중 동의 상태가 바뀌었습니다. 설정을 확인한 뒤 다시 시도해 주십시오.',
    en: 'Your consent changed during the chat. Check your settings and try again.',
    ja: '会話中に同意の状態が変わりました。設定を確認してからもう一度お試しください。',
  },
  /* R2 C12 · C14 — 카드를 만든 뒤 몸 상태 기록 · 건강 동의 · 근력 프로그램이 바뀌었다(아무것도 바꾸지 않았다) */
  cardInputsChanged: {
    ko: '그새 몸 상태 기록이나 건강정보 동의가 바뀌었습니다. 바꾸지 않았습니다. 코치에게 다시 말해 주십시오.',
    en: 'Your check-in or health consent changed since this card was made. Nothing was changed. Ask your coach again.',
    ja: 'このカードの作成後に体調の記録か健康情報への同意が変わりました。何も変更していません。もう一度コーチに話しかけてください。',
  },
  programChanged: {
    ko: '그새 근력 프로그램이 바뀌었습니다. 바꾸지 않았습니다. 코치에게 다시 말해 주십시오.',
    en: 'Your strength program changed since this card was made. Nothing was changed. Ask your coach again.',
    ja: 'このカードの作成後に筋力プログラムが変わりました。何も変更していません。もう一度コーチに話しかけてください。',
  },
  /* C15 후속 — 이어 묻기 카드가 본 목표가 그새 바뀌었다(새 목표 · 날 옮김 · 지움) */
  goalChanged: {
    ko: '그사이 목표가 바뀌었습니다. 새로 불러온 카드에서 다시 골라 주십시오.',
    en: 'Your goal changed in the meantime. Choose again on the refreshed card.',
    ja: 'その間に目標が変わりました。更新されたカードから、もう一度選んでください。',
  },
  /* COACH-V2-1216 — 기록에 묶인 카드(고치기 · 되돌리기) */
  recordChanged: {
    ko: '그사이 이 기록이 바뀌었습니다. 아무것도 바꾸지 않았습니다. 코치에게 다시 말해 주십시오.',
    en: 'This record changed since the card was made. Nothing was changed. Ask your coach again.',
    ja: 'このカードの作成後に記録が変わりました。何も変更していません。もう一度コーチに話しかけてください。',
  },
  eventChanged: { ko: '그사이 이 일정이 바뀌었습니다. 아무것도 바꾸지 않았습니다. 최신 일정을 확인한 뒤 다시 요청해 주십시오.', en: 'This event changed in the meantime, so nothing was updated. Check the latest event and ask again.', ja: 'この予定はその間に変わりました。何も変更していません。最新の予定を確認して、もう一度お試しください。' },
  memoryOff: { ko: '기억 기능이 꺼져 있어 저장하지 않았습니다.', en: 'Memory is off, so nothing was saved.', ja: '記憶がオフのため、保存していません。' },
  memoryFull: { ko: '기억은 20개까지 저장합니다. 하나를 지운 뒤 다시 시도해 주십시오.', en: 'You can save up to 20 memories. Delete one and try again.', ja: '記憶は20件まで保存できます。1件削除してからもう一度お試しください。' },
  memorySame: { ko: '같은 글이 이미 저장되어 있습니다.', en: 'That’s already saved.', ja: '同じ内容がすでに保存されています。' },
  memoryEmpty: { ko: '기억할 글을 입력해 주십시오.', en: 'Enter something to remember.', ja: '覚えておく内容を入力してください。' },
  memoryLong: { ko: '120자 이내로 입력해 주십시오.', en: 'Keep it within 120 characters.', ja: '120文字以内で入力してください。' },
  memoryHealth: { ko: '몸 상태와 통증은 기억 대신 오늘 체크인에 적어 주십시오.', en: 'Record pain and how you feel in today’s check-in instead.', ja: '体調や痛みは、記憶ではなく今日のチェックインに記録してください。' },
  memoryContact: { ko: '연락처, 링크, 비밀번호는 저장할 수 없습니다.', en: 'Contact details, links, and passwords can’t be saved.', ja: '連絡先、リンク、パスワードは保存できません。' },
  memoryOrder: { ko: '안전 규칙이나 확인 절차를 바꾸는 글은 저장할 수 없습니다.', en: 'Text that changes safety rules or confirmations can’t be saved.', ja: '安全ルールや確認の手順を変える内容は保存できません。' },
  memoryNeedsAi: { ko: 'AI 코치 사용에 동의한 뒤에 켤 수 있습니다.', en: 'Agree to use the AI coach before turning this on.', ja: 'AIコーチの利用に同意するとオンにできます。' },
  stateChanged: { ko: '그사이 내용이 바뀌었습니다. 되돌리지 않고 지금 상태를 그대로 두었습니다.', en: 'This changed in the meantime, so nothing was restored. It stays as it is now.', ja: 'この間に内容が変わったため、元に戻さず今の状態のままにしました。' },
  recordGone: { ko: '이 기록을 찾을 수 없습니다. 아무것도 바꾸지 않았습니다.', en: 'This record is no longer there. Nothing was changed.', ja: 'この記録は見つかりません。何も変更していません。' },
  cardReplaced: { ko: '새 제안으로 바뀐 카드입니다. 최근 카드를 확인해 주십시오.', en: 'A newer suggestion replaced this card. Check the latest one.', ja: '新しい提案に置き換わったカードです。最新のカードを確認してください。' },
  /* COACH-V2-5000-R2 P0 — 앞뒤 값을 그리지 못하는 앱 · 보인 값과 다른 확인 */
  confirmUpdate: {
    ko: '이 앱 버전에서는 바뀌는 값을 확인할 수 없어 저장하지 않았습니다. 앱을 업데이트한 뒤 코치에게 다시 요청해 주십시오.',
    en: 'This app version can’t show what will change, so nothing was saved. Update the app, then ask your coach again.',
    ja: 'このバージョンのアプリでは変更前後の値を確認できないため、保存していません。アプリをアップデートしてから、もう一度コーチに頼んでください。',
  },
  confirmMismatch: {
    ko: '확인한 내용이 지금 제안과 달라 저장하지 않았습니다. 코치에게 다시 요청해 주십시오.',
    en: 'What you confirmed no longer matches this suggestion, so nothing was saved. Ask your coach again.',
    ja: '確認した内容が現在の提案と異なるため、保存していません。もう一度コーチに頼んでください。',
  },
  cardApplied: { ko: '이미 적용된 카드입니다.', en: 'This card was already applied.', ja: 'すでに適用したカードです。' },
  cardCancelled: { ko: '취소한 제안입니다.', en: 'This suggestion was cancelled.', ja: '取り消した提案です。' },
  cardExpired: { ko: '시간이 지난 제안입니다. 코치에게 다시 말해 주십시오.', en: 'This suggestion has expired. Ask your coach again.', ja: '時間が過ぎた提案です。もう一度コーチに話しかけてください。' },
  staleOffer: { ko: '지난 제안입니다. 코치에게 다시 말해 주십시오.', en: 'This suggestion is out of date. Ask your coach again.', ja: 'この提案は古くなっています。もう一度コーチに話しかけてください。' },
  checkDayPassed: { ko: '확인할 날이 지났습니다. 코치에게 다시 말해 주십시오.', en: 'The day to check has passed. Ask your coach again.', ja: '確認する日が過ぎました。もう一度コーチに話しかけてください。' },
  offerMissing: { ko: '이 제안을 찾지 못했습니다.', en: 'This suggestion couldn’t be found.', ja: 'この提案が見つかりませんでした。' },
  workoutStarted: {
    ko: '오늘 운동을 이미 시작해서 여기서는 바꿀 수 없습니다.',
    en: 'Today’s workout has already started, so it can’t be changed here.',
    ja: '今日のトレーニングはすでに始まっているため、ここでは変更できません。',
  },
  lowNoHarder: { ko: '오늘은 컨디션이 낮아 운동량을 늘리지 않습니다.', en: 'Your condition is low today, so training volume isn’t increased.', ja: '今日はコンディションが低いため、練習量を増やしません。' },
  youthNoHarder: { ko: '성장기에는 운동량을 늘리지 않습니다.', en: 'Training volume isn’t increased for growing athletes.', ja: '成長期は練習量を増やしません。' },
  cardCannotRun: { ko: '이 카드는 실행할 수 없습니다.', en: 'This card can’t be run.', ja: 'このカードは実行できません。' },
  aiOutage: {
    ko: '지금은 AI 코치가 답하지 못했습니다. 잠시 뒤 다시 보내 주십시오. 버튼으로는 계속 바꿀 수 있습니다.',
    en: 'Your coach couldn’t reply right now. Please send it again in a moment. You can still make changes with the buttons.',
    ja: 'いまはAIコーチが返信できませんでした。少ししてからもう一度送ってください。ボタンからの変更は引き続きできます。',
  },
  cardBusy: { ko: '이 카드를 처리하는 중입니다. 잠시 뒤 다시 확인해 주십시오.', en: 'This card is being processed. Check again in a moment.', ja: 'このカードを処理中です。少ししてからもう一度確認してください。' },
  cardMissing: { ko: '이 카드를 찾지 못했습니다.', en: 'This card couldn’t be found.', ja: 'このカードが見つかりませんでした。' },
  openCardInApp: { ko: '앱에서 여는 카드입니다.', en: 'This card opens in the app.', ja: 'このカードはアプリで開きます。' },
  pastCard: { ko: '지난 날의 카드입니다. 코치에게 다시 말해 주십시오.', en: 'This card is from an earlier day. Ask your coach again.', ja: '前の日のカードです。もう一度コーチに話しかけてください。' },
  chooseAgain: { ko: '다시 선택해 주십시오.', en: 'Please choose again.', ja: 'もう一度選んでください。' },
  noGoal: { ko: '정한 목표가 없습니다.', en: 'No goal has been set.', ja: '決めた目標がありません。' },
  gone: { ko: '이 대화는 삭제되었습니다.', en: 'This chat was deleted.', ja: 'この会話は削除されました。' },
  cleared: {
    ko: '대화를 지운 뒤여서 이 메시지는 남기지 않았습니다. 필요하면 다시 보내 주십시오.',
    en: 'The chat was cleared, so this message wasn’t kept. Send it again if you need to.',
    ja: '会話を消去した後のため、このメッセージは残していません。必要ならもう一度送ってください。',
  },
  busy: { ko: '아직 답을 작성하는 중입니다. 잠시 뒤 다시 눌러 주십시오.', en: 'Still writing a reply. Tap again in a moment.', ja: 'まだ返信を作成中です。少ししてからもう一度タップしてください。' },
  /* 코치 탭(app/actions/coach.ts) — 시작 · 주간 조정 · 어제 이어보기 · 불편했던 동작 */
  guardianNeeded: { ko: '만 14세 미만은 보호자의 동의가 필요합니다.', en: 'Athletes under 14 need a guardian’s consent.', ja: '14歳未満の方は保護者の同意が必要です。' },
  cannotStart: { ko: '코치를 시작할 수 없습니다.', en: 'The coach can’t be started.', ja: 'コーチを始められません。' },
  chooseAnswerAgain: { ko: '답을 다시 선택해 주십시오.', en: 'Please choose your answer again.', ja: '回答をもう一度選んでください。' },
  pickDaysFirst: { ko: '운동할 수 있는 요일부터 선택해 주십시오.', en: 'Choose the days you can train first.', ja: 'まずトレーニングできる曜日を選んでください。' },
  healthConsentNeeded: { ko: '건강정보 동의가 필요합니다.', en: 'Health information consent is required.', ja: '健康情報への同意が必要です。' },
  noProgramFit: { ko: '맞는 프로그램이 없습니다. 프로그램 없이 시작해 주십시오.', en: 'No program fits. Start without a program.', ja: '合うプログラムがありません。プログラムなしで始めてください。' },
  coachUnavailable: { ko: '코치를 사용할 수 없습니다.', en: 'The coach isn’t available.', ja: 'コーチを利用できません。' },
  noYesterday: { ko: '어제 일정이 없습니다.', en: 'There was no plan for yesterday.', ja: '昨日の予定はありません。' },
  weekChanged: { ko: '그사이 일정이 바뀌었습니다. 다시 선택해 주십시오.', en: 'Your plan changed in the meantime. Please choose again.', ja: 'その間に予定が変わりました。もう一度選んでください。' },
  cannotSaveNow: { ko: '지금은 저장할 수 없습니다.', en: 'This can’t be saved right now.', ja: '今は保存できません。' },
  pickTodayWorkout: { ko: '오늘 한 운동 중에서 선택해 주십시오.', en: 'Choose from the exercises you did today.', ja: '今日行ったトレーニングから選んでください。' },
  pickEffortFirst: { ko: '힘든 정도부터 선택해 주십시오.', en: 'Choose how hard it felt first.', ja: 'まずきつさを選んでください。' },
  /** 메인 대화의 보이는 이름(저장된 제목은 한국어 그대로 — 보일 때만 언어대로) */
  mainTitle: { ko: '메인 대화', en: 'Main chat', ja: 'メインの会話' },
} as const;

export type ServerCopyKey = keyof typeof COPY;

/** 그 언어의 앱 문구 — 모르는 언어는 한국어 */
export const copyOf = (key: ServerCopyKey, locale: unknown = DEFAULT_COACH_LOCALE): string => COPY[key][isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE];

/** 길이 제한 안내 */
export function tooLongText(max: number, locale: unknown = DEFAULT_COACH_LOCALE): string {
  const l: CoachLocale = isCoachLocale(locale) ? locale : DEFAULT_COACH_LOCALE;
  return l === 'en' ? `Keep it within ${max} characters.` : l === 'ja' ? `${max}文字以内で入力してください。` : `${max}자 이내로 입력해 주십시오.`;
}

/** 시험용 — 모든 키 · 모든 언어 */
export const SERVER_COPY: Readonly<Record<ServerCopyKey, Readonly<Record<CoachLocale, string>>>> = COPY;
