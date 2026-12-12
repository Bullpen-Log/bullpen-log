import type { CoachLocale } from '@/lib/coach/locale';

export const wallpaperLabels = {
  ko: {
    title: '채팅 배경', photo: '사진에서 선택', reset: '기본 배경', back: '다시 선택', preview: '미리보기', apply: '적용',
    scope: '이 기기에서 내 계정의 모든 코치 대화에 적용됩니다. 사진은 코치에게 전송되지 않습니다.',
    mine: '오늘 불펜 어땠어?', coach: '초반 리듬이 좋았습니다. 마지막 세 공은 어땠습니까?',
    error: '사진을 불러오지 못했습니다. 다른 사진을 선택하십시오.', failed: '저장하지 못했습니다. 다시 시도하십시오.',
  },
  en: {
    title: 'Chat wallpaper', photo: 'Choose a photo', reset: 'Default wallpaper', back: 'Choose again', preview: 'Preview', apply: 'Apply',
    scope: 'Applies to all your Coach chats on this device. Your photo is never sent to Coach.',
    mine: 'How was my bullpen today?', coach: 'You started with a good rhythm. How did the last three pitches feel?',
    error: 'Could not load this photo. Choose another one.', failed: 'Could not save. Try again.',
  },
  ja: {
    title: 'チャットの背景', photo: '写真から選択', reset: '標準の背景', back: '選び直す', preview: 'プレビュー', apply: '適用',
    scope: 'この端末の同じアカウントで、すべてのコーチの会話に適用されます。写真はコーチに送信されません。',
    mine: '今日のブルペンはどうだった？', coach: '出だしのリズムが良かったですね。最後の3球はどうでしたか？',
    error: '写真を読み込めませんでした。別の写真を選択してください。', failed: '保存できませんでした。もう一度お試しください。',
  },
} satisfies Record<CoachLocale, Record<string, string>>;
