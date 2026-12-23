import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TabActiveProvider, useOnTabActive, useTabActive } from '~/shell/tab-pager';
import { useTabIntent } from '~/shell/tab-intent';
import { VideoGallery } from '~/videos/gallery';
import { PitchLogPane } from './log-pane';
import { useCloseOnLeave } from './pane';
import { reloadVelocityDays, useVelocityDays } from './store';

/**
 * 투구 › 내 영상 — 내 투구 촬영본 갤러리(videos/gallery.tsx). '날짜별 기록'을 누르거나 날짜가 정해진 링크(홈 그날 칸)로 오면 예전 투구 영상 달력이
 * 그날을 연 채로 위에 선다. 닫으면 보던 갤러리 그대로다. 링크로 왔으면 위 막대의 뒤로는 왔던 싱커 홈으로 돌아간다.
 */
type Log = { date: string | null; from: 'pane' | 'link' };
export function MyVideosPane({ today, bottom, visit, onLeave }: { today: string; bottom: number; visit: number; onLeave: () => void }) {
  const active = useTabActive();
  const [log, setLog] = useState<Log | null>(null);
  useTabIntent('pitch', (date) => setLog({ date, from: 'link' }));
  const close = useCallback(() => setLog(null), []);
  useCloseOnLeave(visit, close);
  /* 다른 칸을 다녀왔으면 더는 링크로 막 들어온 것이 아니다 — 뒤로는 갤러리로 */
  const [was, setWas] = useState(active);
  if (was !== active) {
    setWas(active);
    if (!active && log?.from === 'link') setLog({ ...log, from: 'pane' });
  }
  const linked = log?.from === 'link';
  const back = useCallback(() => {
    setLog(null);
    if (linked) onLeave();
  }, [linked, onLeave]);
  /* 공마다 생기는 구속 측정 클립은 갤러리에 섞지 않고(기존 방침) 그날 화면으로 이어 준다 */
  const measured = useVelocityDays();
  useOnTabActive(() => void reloadVelocityDays());
  const velocity = useMemo(() => {
    const days = Object.entries(measured ?? {}).flatMap(([day, v]) => (v.clips > 0 ? [day] : []));
    return days.length ? { days: days.length, latest: days.reduce((a, b) => (a > b ? a : b)) } : null;
  }, [measured]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={log != null} importantForAccessibility={log ? 'no-hide-descendants' : 'auto'}>
        <TabActiveProvider value={active && !log}>
          <VideoGallery pane={{ bottom, onDates: (date) => setLog({ date: date ?? null, from: 'pane' }), velocity }} />
        </TabActiveProvider>
      </View>
      {log ? (
        <View style={StyleSheet.absoluteFill}>
          <PitchLogPane today={today} date={log.date} bottom={bottom} onClose={close} onBack={back} />
        </View>
      ) : null}
    </View>
  );
}
