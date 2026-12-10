import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '~/lib/ui';
import { coachOwnerKey } from '~/coach/coach-rpc';
import { dockShellNow } from '~/coach/dock-store';
import { CoachPanels } from '~/coach/coach-panels';
import { CoachThreadList } from '~/coach/thread-list';
import { coachLocalOf, rememberCoachFixture } from '~/coach/chat-fixture';
import { applyDevLanguageParam } from '~/lib/app-language';

/**
 * 코치 대화 목록 화면(2026-12-07) — 12-09 부터 코치 창의 목록 단추는 같은 창 안의 서랍(app/coach-chat.tsx)을 연다.
 * 이 화면은 주소로 바로 여는 길만 남긴다. 목록 모양 · 고르기 · 새 대화 · 이름 바꾸기 · 지우기는 서랍과 같은 부품(coach/thread-list.tsx).
 * 개발 빌드에서만: ?fixture=local… · ?lang=en|ja|ko|device(2026-12-11 시뮬레이터 확인용).
 */
export default function CoachChatsScreen() {
  const params = useLocalSearchParams<{ fixture?: string; lang?: string }>();
  useState(() => {
    rememberCoachFixture(coachLocalOf(params.fixture));
    return null;
  });
  useEffect(() => applyDevLanguageParam(params.lang), [params.lang]);
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const owner = coachOwnerKey(dockShellNow().owner ?? '');
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingLeft: inset.left, paddingRight: inset.right }}>
      <CoachPanels><CoachThreadList c={c} owner={owner} variant="sheet" bottomInset={inset.bottom} onDone={() => router.back()} /></CoachPanels>
    </View>
  );
}
