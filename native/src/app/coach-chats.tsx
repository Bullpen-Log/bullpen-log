import { router } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '~/lib/ui';
import { coachOwnerKey } from '~/coach/coach-rpc';
import { dockShellNow } from '~/coach/dock-store';
import { CoachPanels } from '~/coach/coach-panels';
import { CoachThreadList } from '~/coach/thread-list';

/**
 * 코치 대화 목록 화면(2026-12-07) — 12-09 부터 코치 창의 목록 단추는 같은 창 안의 서랍(app/coach-chat.tsx)을 연다.
 * 이 화면은 주소로 바로 여는 길만 남긴다. 목록 모양 · 고르기 · 새 대화 · 이름 바꾸기 · 지우기는 서랍과 같은 부품(coach/thread-list.tsx).
 */
export default function CoachChatsScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const owner = coachOwnerKey(dockShellNow().owner ?? '');
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }}>
      <CoachPanels><CoachThreadList c={c} owner={owner} variant="sheet" bottomInset={inset.bottom} onDone={() => router.back()} /></CoachPanels>
    </View>
  );
}
