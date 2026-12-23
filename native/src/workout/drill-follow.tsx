import { Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { READABLE } from '~/lib/layout';
import { TYPE, usePalette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { InstructionText } from '~/shell/instruction-text';
import { ExerciseVideo } from './parts';

/**
 * 드릴 따라하기 — 시범 영상을 크게 틀어 두고 방법을 보며 따라 한다. 재생기는 상세와 같은 것(ExerciseVideo)이라 현재 영상 반복 · 멈춤/재생 · 탐색이
 * 그대로 있다. 종료하면 열었던 화면으로 돌아간다. 보기만 한다: 수행 기록 · 세션 · 프로그램 진도를 만들거나 바꾸지 않는다.
 */
type Props = { title: string; path: string | null; referenceVideoId: string | null; aspectRatio: number | null; method: string };

/** open 은 부르는 쪽이 쥔다 — 따라 하는 동안 뒤의 상세 재생기를 떼어 두 영상이 함께 돌지 않게 */
export function DrillFollowButton({ open, onOpen: setOpen, ...props }: Props & { open: boolean; onOpen: (open: boolean) => void }) {
  return (
    <>
      <ActionButton label="따라하기" icon="play" onPress={() => setOpen(true)} />
      {open ? (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
          {/* 창 안은 앱의 손짓 · 안전 영역 묶음 밖이다 */}
          <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
              <Follow {...props} onClose={() => setOpen(false)} />
            </SafeAreaProvider>
          </GestureHandlerRootView>
        </Modal>
      ) : null}
    </>
  );
}

function Follow({ title, path, referenceVideoId, aspectRatio, method, onClose }: Props & { onClose: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View accessibilityViewIsModal testID="drill-follow" style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top }}>
      <ScrollView contentContainerStyle={[st.body, { paddingLeft: Math.max(16, inset.left), paddingRight: Math.max(16, inset.right) }, READABLE]}>
        <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[TYPE.section, { color: c.ink }]}>
          {title}
        </Text>
        <ExerciseVideo path={path} referenceVideoId={referenceVideoId} aspectRatio={aspectRatio} height={Math.round(height * 0.5)} />
        <InstructionText text={method} c={c} />
      </ScrollView>
      <View style={[st.foot, { borderTopColor: c.line, paddingBottom: Math.max(16, inset.bottom), paddingLeft: Math.max(16, inset.left), paddingRight: Math.max(16, inset.right) }]}>
        <ActionButton label="종료" a11yLabel="따라하기 종료" tone="secondary" onPress={onClose} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  body: { gap: 16, paddingTop: 16, paddingBottom: 24 },
  foot: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
