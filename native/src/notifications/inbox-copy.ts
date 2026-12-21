import type { CoachLocale } from '@/lib/coach/locale';

export function inboxCopy(locale: CoachLocale) {
  const t = (ko: string, en: string, ja: string) =>
    locale === 'ko' ? ko : locale === 'en' ? en : ja;
  return {
    title: t('알림', 'Inbox', '通知'),
    groups: {
      all: t('전체 알림', 'All notifications', 'すべての通知'),
      coach: t('AI 코치', 'AI Coach', 'AIコーチ'),
      activity: t('훈련·기록', 'Training & records', 'トレーニング・記録'),
      community: t('팀·커뮤니티', 'Team & community', 'チーム・コミュニティ'),
    },
    noMatch: t(
      '해당하는 알림이 없어요',
      'No matching notifications',
      '該当する通知はありません'
    ),
    filters: t('알림 필터', 'Filter notifications', '通知フィルター'),
    back: t('뒤로', 'Back', '戻る'),
    destinations: {
      coach: t('코치 열기', 'Coach', 'コーチへ'),
      training: t('트레이닝', 'Training', 'トレーニング'),
      weekly: t('주간 리뷰', 'Review', '週の振り返り'),
      stats: t('통계 보기', 'Stats', '統計を見る'),
      records: t('기록 보기', 'Records', '記録を見る'),
      analysis: t('3D 분석', '3D analysis', '3D分析'),
      checkin: t('체크인', 'Check in', 'チェックイン'),
      pitch: t('투구 기록', 'Pitch log', '投球記録'),
      armcare: t('암케어', 'Arm care', 'アームケア'),
      workout: t('오늘 운동', 'Workout', '今日の運動'),
    },
    workoutProgress: (done: number, total: number) =>
      t(
        `운동 ${total}개 중 ${done}개 완료`,
        `${done} of ${total} exercises done`,
        `運動 ${total}種目中${done}種目完了`
      ),
    coachView: t('내용 보기', 'View', '内容を見る'),
    confirmRead: (n: number) =>
      t(
        '알림 ' + n + '건을 읽음으로 표시할까요?',
        'Mark ' + n + ' notifications as read?',
        n + '件の通知を既読にしますか？'
      ),
    review: t('확인하기', 'Review', '確認する'),
    details: t('알림 내용', 'Details', '通知の内容'),
    close: t('닫기', 'Close', '閉じる'),
    edit: t('편집', 'Edit', '編集'),
    done: t('완료', 'Done', '完了'),
    settings: t('알림 설정', 'Notification settings', '通知設定'),
    topic: t(
      '이 주제 푸시 설정',
      'Manage pushes for this topic',
      'このトピックのプッシュ設定'
    ),
    category: t(
      '이 종류 알림 설정',
      'Settings for this category',
      'この種類の通知設定'
    ),
    all: t('전체', 'All', 'すべて'),
    unread: t('안 읽음', 'Unread', '未読'),
    read: t('읽음', 'Read', '既読'),
    action: t('확인 필요', 'Needs action', '要対応'),
    trash: t('최근 삭제', 'Recently deleted', '最近削除した通知'),
    trashHelp: t(
      '삭제한 알림은 7일 동안 복구할 수 있어요.',
      'You can restore notifications for 7 days after deletion.',
      '削除後7日間は復元できます。'
    ),
    markRead: t('읽음으로 표시', 'Mark as read', '既読にする'),
    skipPitch: t('오늘은 안 던졌어요', 'I didn’t pitch today', '今日は投げていません'),
    skipHint: t(
      '이 알림만 지워져요. 투구 기록은 생기지 않아요.',
      'Dismisses this reminder without creating a pitch log.',
      'この通知だけを削除し、投球記録は作成しません。'
    ),
    markUnread: t('안 읽음으로 표시', 'Mark as unread', '未読にする'),
    markAll: t('모두 읽음', 'Mark all as read', 'すべて既読'),
    markFilter: t(
      '이 목록 모두 읽음',
      'Mark this list as read',
      'この一覧を既読にする'
    ),
    restore: t('복구', 'Restore', '復元'),
    remove: t('삭제', 'Delete', '削除'),
    removeRead: t('읽은 알림 삭제', 'Delete read', '既読を削除'),
    removeAll: t('전체 삭제', 'Delete all', 'すべて削除'),
    cancel: t('취소', 'Cancel', 'キャンセル'),
    undo: t('실행 취소', 'Undo', '元に戻す'),
    confirm: (n: number, unread: number) =>
      t(
        `알림 ${n}건을 삭제할까요? (안 읽음 ${unread}건)`,
        `Delete ${n} notifications (${unread} unread)?`,
        `${n}件の通知（未読${unread}件）を削除しますか？`
      ),
    confirmHelp: t(
      '내 알림함에서만 지워져요. 원본은 남고, 알림은 7일 동안 복구할 수 있어요.',
      'This only clears your inbox. Original items stay intact. You can restore notifications for 7 days.',
      '自分の通知一覧からのみ削除されます。元の内容は残り、通知は7日間復元できます。'
    ),
    selected: (n: number) => t(`${n}건 선택`, `${n} selected`, `${n}件選択中`),
    removed: (n: number) =>
      t(`알림 ${n}건 삭제됨`, `Deleted ${n}`, `${n}件削除しました`),
    limit: t(
      '한 번에 최대 200건을 선택할 수 있어요.',
      'Select up to 200 at once.',
      '一度に200件まで選べます。'
    ),
    more: t('더보기', 'More', 'その他'),
    moreRows: t('이전 알림 보기', 'Load more', 'さらに表示'),
    missing: t(
      '이 내용을 열 수 없어요.',
      'This content is unavailable.',
      'この内容は開けません。'
    ),
    returnToList: t('알림으로 돌아가기', 'Back to notifications', '通知に戻る'),
    retry: t('다시 시도', 'Retry', '再試行'),
    refresh: t('새로고침', 'Refresh', '更新'),
    pending: t(
      '동기화 대기 중이에요. 변경 결과를 확인해주세요.',
      'Sync pending. Check the result.',
      '同期待ちです。変更結果をご確認ください。'
    ),
    error: t(
      '변경하지 못했어요. 다시 시도해주세요.',
      'Changes weren’t applied. Try again.',
      '変更できませんでした。もう一度お試しください。'
    ),
    unsafe: t(
      '이 기기에서 이전 작업을 확인하지 못했어요.',
      'Unable to check previous changes on this device.',
      '端末で前回の操作を確認できませんでした。'
    ),
    sync: t('동기화 확인', 'Check sync', '同期を確認'),
    stale: t(
      '새로 불러오지 못했어요. 이전 알림을 보여드려요.',
      'Couldn’t refresh. Showing earlier notifications.',
      '更新できなかったため、以前の通知を表示しています。'
    ),
    newer: t(
      '새 알림이 있어요.',
      'New notifications available.',
      '新しい通知があります。'
    ),
    fetching: t('알림 불러오는 중…', 'Loading notifications…', '読み込み中…'),
    saving: t('처리 중…', 'Saving…', '保存中…'),
    loadError: t(
      '알림을 불러오지 못했어요.',
      'Couldn’t load notifications.',
      '通知を読み込めませんでした。'
    ),
    empty: {
      all: t('받은 알림이 없어요', 'No notifications yet', '通知はありません'),
      unread: t(
        '안 읽은 알림이 없어요',
        'You’re all caught up',
        '未読の通知はありません'
      ),
      action: t(
        '확인할 일이 없어요',
        'Nothing needs your attention',
        '対応が必要な通知はありません'
      ),
      trash: t(
        '최근 삭제한 알림이 없어요',
        'No recently deleted notifications',
        '最近削除した通知はありません'
      ),
    },
    tasks: t('오늘 할 일', 'Today’s tasks', '今日の予定'),
    checkin: t('체크인', 'Check-in', 'チェックイン'),
    checkinInfo: t('오늘 컨디션 남기기', 'Log how you feel today', '今日の調子を記録'),
    checkinView: t('체크인 보기', 'View check-in', 'チェックインを見る'),
    pitch: t('투구 기록', 'Pitch log', '投球記録'),
    pitchSetup: t('투구 기록 설정', 'Set up pitch log', '投球記録の設定'),
    basicInfo: t('기본 정보 확인', 'Check your details', '基本情報の確認'),
    pitchRest: t('기록 · 휴식', 'Log pitches or rest', '投球・休養を記録'),
    pitchView: t('투구 기록 보기', 'View pitch log', '投球記録を見る'),
  };
}
