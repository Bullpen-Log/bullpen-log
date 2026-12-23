import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { useTabActive } from '~/shell/tab-pager';
import { DrillsPane } from './drills/pane';
import { PitchHomePane } from './home-pane';
import { LessonPane } from './lesson/pane';
import { MyVideosPane } from './my-videos-pane';
import type { PitchPane } from './navigation';
import { PitchPaneFrame } from './pane';
import { usePitchInnerCount } from './pitch-back';

/**
 * 투구 탭(앱 화면) — 투구 홈 · 드릴 영상 · 레슨 · 내 영상(PITCH-FOUR-02-R1). 하단바 네 칸이 이 안의 판을 바꾼다(주소 · 판 고르기는 app/index.tsx).
 * 한 번 연 판은 붙여 두어 굴린 자리 · 검색 · 고른 것이 남는다(pane.tsx). 남긴 기록 읽기는 기록 탭, 날짜별 투구 영상 달력은 내 영상 안에 있다.
 */
export function PitchExit({ onExit, inside = false }: { onExit: () => void; /** 투구 안에서 한 걸음 뒤로 갈 곳이 있다 */ inside?: boolean }) {
  const c = usePalette();
  // The shell collapses the dock on content taps. Keep the fallback exit independent of it.
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={inside ? '뒤로' : '투구 나가기'}
      onTouchStart={event => event.stopPropagation()}
      testID="pitch-exit" onPress={onExit} style={styles.exit}>
      <View style={[styles.exitFace, { backgroundColor: c.chip }]}>
        <Icon name="back" size={17} color={c.ink} />
      </View>
    </Pressable>
  );
}

type Shown = PitchPane | 'videos';

export function PitchTab({
  sharedHeader = false,
  pane,
  onPane,
  onExit,
  onLeave,
  today,
  bottom,
  onWeb,
  onTab,
  log = false,
  recordsTab = false,
  drills = true,
}: {
  sharedHeader?: boolean;
  pane: PitchPane;
  onPane: (pane: PitchPane) => void;
  /** 위 막대의 뒤로 — 열린 것 → 투구 홈 → 싱커 홈. 하단바 왼쪽의 나가기 단추가 보이면 그쪽이 맡아 주지 않는다(하단바가 없거나 자판에 덮일 때만) */
  onExit?: () => void;
  /** 투구를 나가 싱커 홈으로 */
  onLeave: () => void;
  today: string;
  bottom: number;
  onWeb: (href: string) => void;
  onTab: (href: string) => void;
  /** 내 영상(주소 ?view=videos) */
  log?: boolean;
  /** 하단 탭에 기록이 따로 있는가(판 15 사이트 탭) — 있으면 옛 [투구 | 기록] 고르개를 숨긴다 */
  recordsTab?: boolean;
  /** 드릴 목록을 볼 수 있는 계정 — 아니면 드릴 영상 · 레슨을 붙이지 않는다(서버도 막는다) */
  drills?: boolean;
}) {
  const inset = useSafeAreaInsets();
  const inner = usePitchInnerCount();
  /* 투구를 떠날 때마다 하나씩 — 판들이 열어 둔 상세를 접는다 */
  const tab = useTabActive();
  const [here, setHere] = useState(tab);
  const [visit, setVisit] = useState(0);
  if (here !== tab) {
    setHere(tab);
    if (!tab) setVisit(visit + 1);
  }
  const now: Shown = log ? 'videos' : pane;
  const [seen, setSeen] = useState<readonly Shown[]>([now]);
  if (!seen.includes(now)) setSeen([...seen, now]);
  /* 열람이 막히면(출시 정책 · 계정 상태가 바뀜) 열어 둔 드릴 판도 치우고 투구 홈으로 */
  const shut = !drills && (pane === 'drills' || pane === 'lesson');
  useEffect(() => {
    if (shut) onPane('home');
  }, [shut, onPane]);

  return (
    <View style={{ flex: 1 }}>
      {!sharedHeader && (
        <View style={{ paddingTop: inset.top, paddingHorizontal: 14 }}>
          <View style={styles.localHeader}>
            {onExit ? <PitchExit onExit={onExit} inside={now !== 'home' || inner > 0} /> : <View />}
            <MenuButton />
          </View>
        </View>
      )}
      <View style={styles.panes}>
        {seen.includes('home') ? (
          <PitchPaneFrame on={now === 'home'}>
            <PitchHomePane today={today} bottom={bottom} recordsTab={recordsTab} onWeb={onWeb} onTab={onTab} />
          </PitchPaneFrame>
        ) : null}
        {drills && seen.includes('drills') ? (
          <PitchPaneFrame on={now === 'drills'}>
            <DrillsPane bottom={bottom} visit={visit} />
          </PitchPaneFrame>
        ) : null}
        {drills && seen.includes('lesson') ? (
          <PitchPaneFrame on={now === 'lesson'}>
            <LessonPane today={today} bottom={bottom} visit={visit} onDrills={() => onPane('drills')} onTab={onTab} />
          </PitchPaneFrame>
        ) : null}
        {seen.includes('videos') ? (
          <PitchPaneFrame on={now === 'videos'}>
            <MyVideosPane today={today} bottom={bottom} visit={visit} onLeave={onLeave} />
          </PitchPaneFrame>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /* 옆으로 비켜 둔 판이 화면 밖에서 보이지 않게 */
  panes: { flex: 1, overflow: 'hidden' },
  localHeader: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  exit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  exitFace: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
