import { Text, View } from 'react-native';
import { Press } from '~/shell/press';
import { TYPE, type Palette } from '~/lib/ui';
import { firstReviewChoice, initialOptions } from '@/lib/coach/first-conversation';

export const otherFocusChoice = '다른 고민이에요';

const shortLabels: Record<string, string> = {
  '제구가 흔들려요': '제구',
  '구속을 높이고 싶어요': '구속',
  '후반에 힘이 빠져요': '후반 체력',
  '변화구를 다듬고 싶어요': '구종',
  [otherFocusChoice]: '다른 고민',
};
type Props = {
  c: Palette;
  casual: boolean;
  recent: boolean;
  paused: boolean;
  options: string[] | null;
  onPause: () => void;
  onChoose: (text: string) => void;
};

export function FirstConversation({
  c,
  casual,
  recent,
  paused,
  options,
  onPause,
  onChoose,
}: Props) {
  const greeting = recent
    ? casual
      ? '최근 투구 기록이 있네. 던지면서 제일 마음에 걸렸던 건 뭐야?'
      : '최근 투구 기록이 있네요. 던지면서 제일 마음에 걸렸던 건 뭐예요?'
    : casual
      ? '요즘 공을 던질 때 딱 한 가지가 달라진다면 뭐가 제일 좋겠어?'
      : '요즘 공을 던질 때 딱 한 가지가 달라진다면 뭐가 제일 좋겠어요?';
  const review = options?.includes(firstReviewChoice);
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      {!options && !paused ? (
        <Text
          style={[
            TYPE.body,
            {
              color: c.ink,
              backgroundColor: c.card,
              borderRadius: 20,
              borderBottomLeftRadius: 5,
              padding: 14,
              maxWidth: '88%',
              alignSelf: 'flex-start',
            },
          ]}
        >
          {greeting}
        </Text>
      ) : null}
      {review && !paused ? (
        <Text style={[TYPE.sub, { color: c.muted }]}>
          기억할 내용은 보내기 전에 고칠 수 있어요. 확인 카드에 동의해야 저장돼요.
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 7,
          justifyContent: 'flex-end',
        }}
      >
        {!paused &&
          (options ?? [...initialOptions, otherFocusChoice]).map((label) => (
            <Press
              key={label}
              accessibilityRole="button"
              accessibilityLabel={shortLabels[label] ?? label}
              onPress={() => onChoose(label)}
              style={{
                maxWidth: '100%',
                minHeight: 44,
                justifyContent: 'center',
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: c.skyTint,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: c.lineStrong,
              }}
            >
              <Text style={[TYPE.sub, { color: c.skyStrong }]}>
                {shortLabels[label] ?? label}
              </Text>
            </Press>
          ))}
        <Press
          accessibilityRole="button"
          accessibilityLabel={paused ? '첫 상담 이어가기' : '첫 상담 나중에 하기'}
          onPress={onPause}
          style={{ justifyContent: 'center', minHeight: 44, paddingHorizontal: 10 }}
        >
          <Text style={[TYPE.sub, { color: c.muted }]}>
            {paused ? '첫 상담 이어가기' : '나중에'}
          </Text>
        </Press>
      </View>
    </View>
  );
}
