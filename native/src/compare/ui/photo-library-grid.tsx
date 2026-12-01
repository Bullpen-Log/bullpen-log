import { Host, DatePicker } from '@expo/ui/swift-ui';
import { datePickerStyle } from '@expo/ui/swift-ui/modifiers';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecentPhoto, useRecentPhotos } from '~/compare/recent-photos';
import { PhotoPreviewTile } from '~/compare/ui/photo-preview-tile';
import { PhotoCollectionMenu } from '~/compare/ui/photo-collection-menu';
import { TextBtn } from '~/compare/ui/workspace-parts';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { durationText } from '~/videos/text';

type Library = ReturnType<typeof useRecentPhotos>;
type Props = {
  library: Library; width: number; max: 1 | 2; picked: readonly (string | null)[]; full: boolean; busy: boolean;
  onPick: (photo: RecentPhoto) => void; onBrowse: () => void; onFiles?: () => void;
};
const WHEEL = [datePickerStyle('wheel')];

function DateJump({ initial, onJump, onClose }: { initial: number; onJump: (date: Date) => void; onClose: () => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [date, setDate] = useState(() => new Date(initial));
  return <Modal transparent animationType="fade" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={onClose}>
    <View style={[st.scrim, { paddingTop: inset.top, paddingBottom: inset.bottom }]}>
      <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[st.dateCard, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
        <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>날짜로 이동</Text>
        <Host style={st.wheel} seedColor={c.action}>
          <DatePicker title="영상 날짜" selection={date} displayedComponents={['date']} modifiers={WHEEL} onDateChange={setDate} />
        </Host>
        <View style={st.buttons}>
          <TextBtn label="취소" onPress={onClose} />
          <TextBtn label="이 날짜로 이동" primary onPress={() => onJump(date)} />
        </View>
      </View>
    </View>
  </Modal>;
}

export function PhotoLibraryGrid({ library, width, max, picked, full, busy, onPick, onBrowse, onFiles }: Props) {
  const c = usePalette();
  const { photos } = library;
  const inset = useSafeAreaInsets();
  const controlPadding = { paddingLeft: inset.left + SPACE.side, paddingRight: inset.right + SPACE.side };
  const [menu, setMenu] = useState(false);
  const [jump, setJump] = useState<number | null>(null);
  const [visibleTime, setVisibleTime] = useState<number | null>(null);
  const [openedAt] = useState(Date.now);
  const trackMonth = useCallback(({ viewableItems }: { viewableItems: { item: RecentPhoto }[] }) => {
    setVisibleTime(viewableItems[0]?.item.creationTime || null);
  }, []);

  const unavailable = photos.status !== 'ready' && <View style={[st.center, controlPadding]}>
    {photos.status === 'loading' ? <ActivityIndicator color={c.muted} /> : <>
      <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>
        {photos.status === 'permission' ? '사진 앱 영상을 보려면 사진 접근을 허용해 주세요.' : '사진 앱 영상을 불러오지 못했어요.'}
      </Text>
      {photos.status === 'permission'
        ? photos.canAsk ? <TextBtn label="사진 접근 허용" disabled={busy} onPress={() => void library.refresh(true)} />
          : <TextBtn label="설정에서 사진 접근 변경" disabled={busy} onPress={() => void Linking.openSettings().catch(() => {})} />
        : <TextBtn label="다시 시도" disabled={busy} onPress={() => void library.refresh()} />}
    </>}
  </View>;

  const cols = Math.max(3, Math.min(9, Math.floor(width / 88)));
  const size = Math.max(1, (width - (cols - 1) * 2) / cols);
  const before = photos.status === 'ready' ? photos.before : undefined;
  const firstTime = photos.status === 'ready' ? photos.assets[0]?.creationTime : undefined;
  const time = (firstTime ? visibleTime ?? firstTime : null) ?? (before ? before - 1 : openedAt);
  const scope = library.collection?.title || '전체 동영상';
  const month = new Date(time);
  return <View style={st.fill}>
    <View style={[st.toolbar, controlPadding]}>
      <Pressable accessibilityRole="button" accessibilityLabel="앨범 및 분류" accessibilityValue={{ text: scope }} disabled={busy}
        onPress={() => { setMenu(true); if (photos.status === 'ready' && !photos.limited) void library.loadCollections(); }}
        style={[st.album, { backgroundColor: c.card, borderColor: c.line }]}>
        <Icon name="folder" size={18} color={c.link} />
        <Text numberOfLines={1} style={[TYPE.buttonCompact, st.albumLabel, { color: c.link }]}>{library.collection?.title || '앨범 및 분류'}</Text>
        <Icon name="chevron-down" size={14} color={c.link} />
      </Pressable>
      {photos.status === 'ready' && <TextBtn icon="calendar-days" label={`${month.getFullYear()}년 ${month.getMonth() + 1}월`} a11y="날짜로 이동" disabled={busy} onPress={() => setJump(time)} />}
      {before != null && <TextBtn label="최신으로" disabled={busy} onPress={() => { setVisibleTime(null); void library.jumpTo(null); }} />}
    </View>
    {photos.status !== 'ready' ? unavailable : <FlatList key={JSON.stringify([cols, library.collection?.id, before])}
      accessibilityLabel="사진 앱 영상 목록" data={photos.assets} numColumns={cols}
      automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
      keyExtractor={asset => asset.id} initialNumToRender={8} windowSize={5} maxToRenderPerBatch={9}
      showsVerticalScrollIndicator indicatorStyle="default" style={st.fill} columnWrapperStyle={st.row}
      refreshing={photos.refreshing} onRefresh={busy ? undefined : () => void library.refresh()}
      contentContainerStyle={st.content} onViewableItemsChanged={trackMonth}
      getItemLayout={(_, row) => ({ length: size + 2, offset: (size + 2) * row, index: row })}
      onEndReachedThreshold={0.8} onEndReached={width > 0 && photos.more === 'idle' ? library.loadMore : undefined}
      renderItem={({ item }) => {
        const slot = picked.indexOf(item.uri);
        const selected = slot >= 0;
        const choose = () => { if (!busy && (selected || !full)) onPick(item); };
        const duration = durationText(item.duration);
        const date = item.creationTime > 0 ? new Date(item.creationTime).toLocaleDateString('ko-KR') : null;
        const label = [item.filename, date, duration, selected ? (max === 1 ? '선택됨' : slot === 0 ? 'A 영상' : 'B 영상') : null].filter(Boolean).join(', ');
        const hint = full && !selected ? '길게 눌러 미리보기. 다른 영상을 고르려면 A 또는 B 선택을 해제하세요.' : '길게 눌러 영상 미리보기';
        return <PhotoPreviewTile photo={item} width={size} height={size} backgroundColor={c.chip} selected={selected}
          busy={busy} label={label} hint={hint} onSelect={choose}>
          <Icon name="film" size={20} color={c.muted} />
          <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" recyclingKey={item.id} />
          {!!duration && <Text allowFontScaling={false} style={st.duration}>{duration}</Text>}
          {selected && <View style={[StyleSheet.absoluteFill, st.outline, { borderColor: c.action }]}>
            <Text style={[st.badge, { backgroundColor: c.action, color: c.onAction }]}>{max === 1 ? '✓' : slot === 0 ? 'A' : 'B'}</Text>
          </View>}
        </PhotoPreviewTile>;
      }}
      ListEmptyComponent={<View style={[st.center, controlPadding]}>
        <Text style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>{before
          ? `${scope}에 ${new Date(before - 1).toLocaleDateString('ko-KR')}까지 촬영한 영상이 없어요.`
          : `${scope}에 표시할 영상이 없어요.`}</Text>
      </View>}
      ListFooterComponent={photos.more === 'loading' ? <ActivityIndicator color={c.muted} /> : photos.more === 'error'
        ? <View style={controlPadding}><TextBtn label="이전 영상 다시 불러오기" onPress={() => void library.loadMore()} /></View> : undefined} />}
    {menu && <PhotoCollectionMenu library={library} busy={busy} full={full} onClose={() => setMenu(false)}
      onSelect={item => { setVisibleTime(null); void library.selectCollection(item); }} onBrowse={onBrowse} onFiles={onFiles} />}
    {jump != null && <DateJump initial={jump} onClose={() => setJump(null)} onJump={date => { setJump(null); setVisibleTime(null); void library.jumpTo(date); }} />}
  </View>;
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, minHeight: 44 },
  album: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 76, maxWidth: '100%', flexShrink: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  albumLabel: { flexShrink: 1 },
  content: { flexGrow: 1, gap: 2 },
  row: { gap: 2 },
  duration: { position: 'absolute', bottom: 3, right: 3, color: 'white', backgroundColor: 'rgba(0,0,0,.64)', fontSize: 12, fontWeight: '700', paddingHorizontal: 4, borderRadius: 3 },
  outline: { borderWidth: 3, alignItems: 'flex-end' },
  badge: { paddingHorizontal: 5, fontWeight: '800', borderBottomLeftRadius: 6 },
  center: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', gap: 8 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', alignItems: 'center', justifyContent: 'center' },
  dateCard: { width: '90%', maxWidth: 360, padding: 16, borderRadius: 18, gap: 4 },
  wheel: { width: '100%', height: 165 },
  buttons: { flexDirection: 'row', justifyContent: 'space-between' },
});
