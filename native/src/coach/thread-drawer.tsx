import { type ComponentRef, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import { type SharedValue } from 'react-native-reanimated';
import { type Palette } from '~/lib/ui';
import { CoachOverlay } from './coach-overlay';
import { CoachThreadList, type ThreadListDone } from './thread-list';

/** One continuous wash across the coach sheet. Only the controls occupy the list's hit area. */
export function ThreadDrawer({
  c,
  owner,
  progress,
  closing,
  width,
  reduceMotion,
  onCancel,
  onDone,
  onSettings,
  bottomInset,
  onRename,
  titleRef,
}: {
  c: Palette;
  owner: string;
  progress: SharedValue<number>;
  closing: boolean;
  width: number;
  reduceMotion: boolean;
  onCancel: () => void;
  onDone: (why: ThreadListDone) => void;
  onSettings: () => void;
  bottomInset: number;
  onRename: (id: string, title: string) => void;
  titleRef: Ref<ComponentRef<typeof View>>;
}) {
  return (
    <CoachOverlay c={c} edge="left" progress={progress} closing={closing} reduced={reduceMotion} onClose={onCancel}>
      <View pointerEvents="box-none" style={st.content}>
        <CoachThreadList c={c} owner={owner} variant="drawer" listWidth={width} onDone={onDone} onClose={onCancel} onSettings={onSettings} bottomInset={bottomInset} onRename={onRename} titleRef={titleRef} />
      </View>
    </CoachOverlay>
  );
}

const st = StyleSheet.create({
  content: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
});
