import { useDeferredValue, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PhotoCollection, useRecentPhotos } from '~/compare/recent-photos';
import { IconBtn, TextBtn } from '~/compare/ui/workspace-parts';
import { SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';

type Library = ReturnType<typeof useRecentPhotos>;
type Section = { key: string; title: string; data: PhotoCollection[] };

export function photoCollectionSections(items: readonly PhotoCollection[], query: string): Section[] {
  const sections = new Map<string, Section>();
  const word = query.trim().toLocaleLowerCase();
  for (const item of items) {
    const folder = item.folderName?.trim();
    const smart = item.type === 'smartAlbum';
    const moment = item.type === 'moment';
    const title = smart ? '사진 앱 분류' : moment ? '모먼트' : folder || '앨범';
    if (word && ![item.title, folder, title].some(text => text?.toLocaleLowerCase().includes(word))) continue;
    const key = smart ? '3' : moment ? '4' : folder ? '2-' + folder : '1';
    let section = sections.get(key);
    if (!section) { section = { key, title, data: [] }; sections.set(key, section); }
    section.data.push(item);
  }
  const sorted = [...sections.values()].sort((a, b) => a.key.localeCompare(b.key, 'ko'));
  for (const section of sorted) section.data.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  return sorted;
}

export function PhotoCollectionMenu({ library, onClose, onSelect, onBrowse, onFiles, full, busy }: {
  library: Library; onClose: () => void; onSelect: (item: PhotoCollection | null) => void;
  onBrowse: () => void; onFiles?: () => void; full: boolean; busy: boolean;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query);
  const [closing, setClosing] = useState<{ run?: () => void } | null>(null);
  const { photos, collections, collection } = library;
  const readable = photos.status === 'ready' && !photos.limited;
  const sections = useMemo(() => readable ? photoCollectionSections(collections.items, search) : [], [readable, collections.items, search]);
  const finish = () => { onClose(); closing?.run?.(); };
  const close = (run?: () => void) => {
    // UIKit can present a system picker only after our modal has dismissed.
    if (Platform.OS === 'ios') setClosing(first => first ?? { run });
    else { onClose(); run?.(); }
  };

  const row = (label: string, icon: IconName, run: () => void, options: {
    id?: string; selected?: boolean; disabled?: boolean; folder?: string; hint?: string;
  } = {}) => <Pressable testID={options.id} accessibilityRole={options.selected == null ? 'button' : 'radio'}
    accessibilityLabel={[label, options.folder].filter(Boolean).join(', ')} accessibilityHint={options.hint}
    accessibilityState={{ selected: options.selected, disabled: !!options.disabled }} disabled={options.disabled}
    onPress={() => close(run)} style={[st.item, { borderBottomColor: c.line, opacity: options.disabled ? 0.45 : 1 }]}>
    <Icon name={icon} size={20} color={c.link} />
    <Text style={[TYPE.body, st.flex, { color: c.ink }]}>{label}</Text>
    {options.selected ? <Icon name="check" size={18} color={c.link} /> : null}
  </Pressable>;

  return <Modal visible={closing == null} animationType="slide" presentationStyle="fullScreen"
    supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onDismiss={finish} onRequestClose={() => close()}>
    <View accessibilityViewIsModal onAccessibilityEscape={() => close()}
      style={[st.flex, { paddingTop: inset.top, paddingBottom: inset.bottom,
        paddingLeft: inset.left + SPACE.side, paddingRight: inset.right + SPACE.side, backgroundColor: c.page }]}>
      <View style={st.heading}>
        <Text accessibilityRole="header" style={[TYPE.section, st.flex, { color: c.ink }]}>앨범 및 분류</Text>
        <IconBtn label="앨범 및 분류 닫기" icon="x" onPress={() => close()} />
      </View>
      {readable && <View style={[st.search, { borderColor: c.line, backgroundColor: c.card, boxShadow: c.float }]}>
        <Icon name="search" size={17} color={c.muted} />
        <TextInput accessibilityLabel="앨범 검색" placeholder="앨범 · 폴더 이름 검색" placeholderTextColor={c.muted}
          autoCorrect={false} returnKeyType="search" value={query} onChangeText={setQuery} style={[st.input, { color: c.ink }]} />
        {query !== '' && <IconBtn icon="x" label="앨범 검색 지우기" onPress={() => setQuery('')} />}
      </View>}
      <SectionList sections={sections} keyExtractor={item => item.id} stickySectionHeadersEnabled
        style={st.flex} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={[TYPE.buttonCompact, st.section,
          { backgroundColor: c.page, color: c.muted }]}>{section.title}</Text>}
        ListHeaderComponent={<View>
          {row('전체 동영상', 'film', () => onSelect(null), { selected: !collection, disabled: photos.status !== 'ready' || busy })}
          {row('시스템 사진 앱에서 선택', 'image-plus', onBrowse, { disabled: busy || full, hint: '사진 앱의 검색이나 앨범에서 영상을 고릅니다.' })}
          {onFiles && row('파일에서 선택', 'folder', onFiles, { disabled: busy || full })}
          {photos.status === 'ready' && photos.limited && <View style={st.info}>
            <Text style={[TYPE.sub, { color: c.muted }]}>선택한 사진과 영상만 허용했어요. 다른 앨범은 시스템 사진 앱에서 열 수 있어요.</Text>
            <TextBtn label="사진 접근 관리" disabled={busy} onPress={() => close(() => void library.manageAccess())} />
          </View>}
        </View>}
        renderItem={({ item }) => row(item.title, item.type === 'smartAlbum' ? 'layers' : 'folder', () => onSelect(item),
          { id: 'compare-photo-album-' + item.id, folder: item.folderName, selected: collection?.id === item.id, disabled: busy })}
        ListEmptyComponent={readable ? <View style={st.info}>
          {collections.status === 'loading' || collections.status === 'idle' ? <ActivityIndicator accessibilityLabel="앨범 불러오는 중" color={c.muted} /> :
            collections.status === 'error' ? <TextBtn label="앨범 다시 불러오기" onPress={() => void library.loadCollections()} /> :
              <Text style={[TYPE.sub, { color: c.muted }]}>{search.trim() ? '검색한 앨범이 없어요.' : '표시할 앨범이 없어요.'}</Text>}
        </View> : undefined} />
    </View>
  </Modal>;
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 50 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
  input: { flex: 1, minHeight: 44, fontSize: 16 },
  section: { paddingTop: 14, paddingBottom: 6 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  info: { paddingVertical: 16, alignItems: 'center', gap: 8 },
});
