import { type ReactNode, useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppState, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Wordmark } from '~/shell/wordmark';
import { MenuButton } from '~/shell/menu-button';
import { Icon } from '~/shell/icon';
import { usePalette } from '~/lib/ui';
import { onInboxChange } from '~/notifications/client';
import { rpc } from '~/lib/rpc';
import { useSpace } from '~/org/space-store';

/**
 * 싱커 탭 화면 위 고정 막대(로고 · 공간 바꾸기 · 알림 · 메뉴). 코치 단추는 2026-12-06 하단바 위 S 버튼(coach/dock.tsx)으로 옮겼다 —
 * 안 읽은 코치 메시지 수 · 시작 전 길도 그쪽이 맡는다.
 */
export function CoachHeader({ onNotice, leading }: { onNotice: () => void; leading?: ReactNode }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const { spaces } = useSpace();
  const [general, setGeneral] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      let request = 0;
      const refresh = () => {
        if (AppState.currentState !== 'active') return;
        const seq = ++request;
        void rpc<number>('notifications.countBellNotifications', 'general')
          .then(value => { if (live && seq === request) setGeneral(value); })
          .catch(() => {});
      };
      refresh();

      const sub = AppState.addEventListener('change', refresh);
      const stop = onInboxChange(refresh);
      const timer = setInterval(refresh, 30000);
      return () => {
        live = false;
        stop();
        clearInterval(timer);
        sub.remove();
      };
    }, [])
  );
  const mark = <Wordmark allowFontScaling={false} />;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: inset.top, backgroundColor: c.page }}>
      <View style={{ height: 56, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {leading}
        <View style={{ flex: 1 }}>
          {spaces.length ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="내 싱커, 공간 바꾸기"
              onPress={() => router.push('/org/pick')}
              style={{ minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center' }}
            >
              {mark}
              <Icon name="chevron-down" size={14} color={c.muted} />
            </Pressable>
          ) : (
            mark
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={general ? `알림, 안 읽은 알림 ${general}개` : '알림'}
          onPress={onNotice}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="bell" size={19} color={c.muted} />
          {general > 0 && (
            <View
              style={{
                position: 'absolute',
                right: 10,
                top: 9,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: c.warn,
              }}
            />
          )}
        </Pressable>
        <MenuButton />
      </View>
    </View>
  );
}
