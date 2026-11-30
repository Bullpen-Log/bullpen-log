import { Image } from 'expo-image';
import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EMPTY_VIDEO_FILTER, filterChips, filterVideos, sortRows, type MyVideoItem } from '@/lib/my-videos';
import { isPhoneVideoPath, phoneAssetId } from '@/lib/phone-video-path';
import { toDateKey } from '@/lib/pitch-stats';
import { recentPhotosSupported, useRecentPhotos, type RecentPhoto } from '~/compare/recent-photos';
import type { VideoSlots } from '~/compare/session-draft';
import { pageSlice } from '~/compare/workspace-layout';
import { useChoiceMenu } from '~/compare/ui/choice-menu';
import { IconBtn, Pager, Seg, TextBtn } from '~/compare/ui/workspace-parts';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { thumbSource, usePathThumbs } from '~/pitch/store';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useGalleryUi } from '~/videos/filters';
import type { PickAction } from '~/videos/gallery';
import { FilterSheet, GridTile, MAX_FONT, tileTextHeight } from '~/videos/gallery-parts';
import { videoOutbox } from '~/videos/outbox';
import { refreshMyVideos, useMyVideos } from '~/videos/store';
import { durationText, todayKey, videoDateText } from '~/videos/text';
import { LocalVideo } from '../../../modules/local-video';

/**
 * 비교할 영상 고르기 — 비교 화면 전용 한 화면(UI09). 내 영상 목록과 같은 자료 · 찾기 · 필터(고르기 조건 'pick')를 쓰되, 굴리지 않고 쪽으로 넘긴다.
 * - 칸 수는 실제로 받은 자리 · 글자 크기로 정한다(한 쪽 = 열 × 줄). 고른 영상은 쪽 · 찾기 · 이 비교 칸을 오가도 남는다.
 * - 사진 앱 · 파일 · 카메라는 시스템 화면이다(그 안의 굴림은 앱이 정하지 않는다). 고르면 바로 그 영상으로(onImport 쪽이 처리).
 * - 일반 내 영상 목록(VideoGallery)은 바뀌지 않는다.
 */
export type PickerTab = { key: string; label: string; returnToVideos?: boolean; items: { key: string; label: string; sub?: string | null; on: boolean; disabled?: boolean; onPress: () => void }[] };

export function ComparePicker({
  title,
  head,
  exclude,
  missing,
  max,
  picked,
  onToggle,
  extra,
  startTab,
  actions,
  recentPhotos,
  selection,
  onRemove,
  busy = false,
  foot,
  confirm,
  cancelLabel = '취소, 비교로 돌아가기',
  onCancel,
}: {
  title: string;
  /** 고정한 쪽 한 줄(예: 'A 고정 · 11월 2일') */
  head?: string | null;
  /** 목록에서 뺄 영상(고정한 A) */
  exclude?: string | null;
  missing?: ReadonlySet<string>;
  /** 고를 수 있는 수(B 고르기 1 · 처음 고르기 2) */
  max: 1 | 2;
  picked: readonly (string | null)[];
  onToggle: (v: MyVideoItem) => void;
  /** 둘째 칸(이 비교의 영상) */
  extra?: PickerTab | null;
  startTab?: 'mine' | string;
  actions: PickAction[];
  recentPhotos?: { onPick: (video: RecentPhoto) => void; onBrowse: () => void };
  selection?: VideoSlots<{ label: string }>;
  onRemove?: (index: number) => void;
  busy?: boolean;
  foot: string;
  confirm: { label: string; enabled: boolean; onPress: () => void };
  cancelLabel?: string;
  onCancel: () => void;
}) {
  const c = usePalette();
  const openMenu = useChoiceMenu();
  const inset = useSafeAreaInsets();
  const { fontScale, height, width } = useWindowDimensions();
  const fs = Math.min(Math.max(fontScale, 1), MAX_FONT);
  const compact = height < 440;
  const { items, error, loading } = useMyVideos();
  const [ui, setUi] = useGalleryUi('pick');
  const { filter, order } = ui;
  const [text, setText] = useState(filter.text);
  const q = useDeferredValue(text);
  useEffect(() => {
    if (q === text && q !== filter.text) setUi({ filter: { ...filter, text: q } });
  }, [q, text, filter, setUi]);
  const photosEnabled = recentPhotosSupported && recentPhotos != null;
  const [chosenTab, setTab] = useState<string>(startTab ?? (selection && photosEnabled ? 'photos' : 'mine'));
  const tab = chosenTab === 'mine' || chosenTab === 'photos' || (chosenTab === extra?.key && extra.items.length)
    ? chosenTab : photosEnabled ? 'photos' : 'mine';
  const { photos, requestAccess } = useRecentPhotos(photosEnabled && tab === 'photos');
  const full = !!selection?.every(Boolean);
  const sourceTabs = [
    { value: 'mine', label: '내 영상' },
    ...(photosEnabled ? [{ value: 'photos', label: '사진 앱' }] : []),
    ...(extra?.items.length ? [{ value: extra.key, label: extra.label }] : []),
  ];
  const [showFilter, setShowFilter] = useState(false);
  const today = todayKey();

  const pending = useSyncExternalStore(videoOutbox.subscribe, videoOutbox.snapshot);
  const pendingPaths = useMemo(() => new Set(pending.map((v) => v.path)), [pending]);
  /* 이 폰에 없는 영상(다른 폰 · 앱을 다시 깖) — 숨기지 않고 못 고름 표시 */
  const [phoneMissing, setPhoneMissing] = useState<ReadonlySet<string>>(new Set());
  const libraryPaths = (items ?? []).map(item => item.path);
  const referencePaths = extra?.returnToVideos ? extra.items.map(item => item.key) : [];
  const phoneKey = [...new Set([...libraryPaths, ...referencePaths].filter(isPhoneVideoPath))].join('|');
  useEffect(() => {
    if (!phoneKey) return;
    let alive = true;
    const paths = phoneKey.split('|');
    void LocalVideo.exists({ ids: paths.map(phoneAssetId) }).then(
      ({ found }) => {
        if (!alive) return;
        const have = new Set(found);
        setPhoneMissing(new Set(paths.filter((p) => !have.has(phoneAssetId(p)))));
      },
      () => {}
    );
    return () => {
      alive = false;
    };
  }, [phoneKey]);
  const blockedOf = (path: string) => (pendingPaths.has(path) ? '보내는 중 · 못 고름' : phoneMissing.has(path) || missing?.has(path) ? '이 기기에 없음 · 못 고름' : null);

  const rows = useMemo(() => sortRows(filterVideos(items ?? [], filter, today), order).filter((r) => r.item.path !== exclude), [items, filter, today, order, exclude]);
  const chips = filterChips(filter, today).filter((x) => x.key !== 'text');

  /* 칸 크기 — 받은 자리로. 장면 칸 4:5, 글 두 줄 */
  const [grid, setGrid] = useState<{ w: number; h: number } | null>(null);
  const GAP = 12;
  const cols = grid ? Math.max(2, Math.min(6, Math.floor((grid.w + GAP) / (112 * Math.min(fs, 1.5) + GAP)))) : 3;
  const tileW = grid ? Math.floor((grid.w - GAP * (cols - 1)) / cols) : 100;
  const thumbnailOnly = !!grid && grid.h < tileTextHeight(fs) + 48;
  const textH = thumbnailOnly ? 0 : tileTextHeight(fs);
  /* 한 줄 높이가 자리보다 크면 장면 칸을 줄인다(글은 줄이지 않는다) */
  const thumbFull = Math.round((tileW * 5) / 4);
  const rowsFit = grid ? Math.max(1, Math.floor((grid.h + GAP) / (thumbFull + textH + GAP))) : 1;
  const thumbH = grid && rowsFit === 1 ? Math.max(48, Math.min(thumbFull, grid.h - textH)) : thumbFull;
  const per = cols * rowsFit;
  const [page, setPage] = useState(0);
  /* 조건이 바뀌면 첫 쪽으로 */
  const fkey = JSON.stringify([filter, order, tab]);
  const [fkeySeen, setFkeySeen] = useState(fkey);
  if (fkeySeen !== fkey) {
    setFkeySeen(fkey);
    setPage(0);
  }
  const view = pageSlice(rows, per, page);
  const xview = extra ? pageSlice(extra.items, Math.max(1, Math.floor(((grid?.h ?? 300) + 6) / (52 * Math.min(fs, 1.4) + 6))), page) : null;
  const photoView = pageSlice(photos.status === 'ready' ? photos.assets : [], per, page);
  const cur = tab === 'photos' ? photoView : tab === 'mine' ? view : (xview ?? view);
  const tilePaths = tab === 'mine' ? view.items.map(r => r.item.path)
    : tab === extra?.key && extra?.returnToVideos ? (xview?.items ?? []).map(item => item.key) : [];
  const thumbs = usePathThumbs(tilePaths.filter(path => !phoneMissing.has(path)));
  const importing = actions.some((action) => action.busy);
  const blocked = importing || busy;

  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }}>
      <View style={[st.bar, { marginBottom: compact ? 6 : 12 }]}>
        <IconBtn icon="back" label={cancelLabel} disabled={blocked} onPress={onCancel} />
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.card, st.title, { color: c.ink }]}>
          {title}
        </Text>
        {actions.length ? (
          <IconBtn label="영상 가져오기" icon="plus" busy={importing} disabled={blocked}
            onPress={() => openMenu('영상 가져오기', actions.map(({ label, icon, onPress }) => ({ label, icon, run: onPress })), 'top')} />
        ) : <View style={{ width: CONTROL.icon }} />}
      </View>
      {head ? (
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, st.summary, { color: c.muted }]}>
          {head}
        </Text>
      ) : null}
      <View style={[st.body, { gap: compact ? 8 : 12 }]}>
        {selection && (
          <View style={st.selection}>
            {selection.map((item, i) => {
              const slot = i === 0 ? 'A' : 'B';
              return (
                <View key={slot} style={[st.slot, { backgroundColor: item ? c.skyTint : c.card, borderColor: item ? c.lineStrong : c.line }]}>
                  <Text maxFontSizeMultiplier={MAX_FONT} style={[TYPE.buttonCompact, { color: c.link }]}>{slot}</Text>
                  <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, st.slotLabel, { color: item ? c.ink : c.muted }]}>{item?.label ?? '영상 선택'}</Text>
                  {item && <IconBtn icon="x" label={`${slot} 영상 선택 해제`} disabled={blocked} size={17} onPress={() => onRemove?.(i)} />}
                </View>
              );
            })}
          </View>
        )}
        {sourceTabs.length > 1 && (
          <View style={st.row}>
            <Seg label="고를 곳" value={tab} onChange={setTab} compact options={sourceTabs}
              maxW={width - inset.left - inset.right - SPACE.side * 2} maxH={48} />
          </View>
        )}
        {tab === 'mine' ? (
          <View style={st.row}>
            <View style={[st.search, { backgroundColor: c.card, borderColor: c.line }]}>
              <Icon name="search" size={16} color={c.muted} />
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="메모 · 기록 · 날짜 찾기"
                placeholderTextColor={c.muted}
                returnKeyType="search"
                accessibilityLabel="영상 찾기"
                style={[st.input, { color: c.ink }]}
              />
              {text ? <IconBtn icon="x" label="찾는 글 지우기" onPress={() => setText('')} size={16} /> : null}
            </View>
            <TextBtn label={chips.length ? `필터 ${chips.length}` : '필터'} icon="settings2" on={chips.length > 0} onPress={() => setShowFilter(true)} a11y={chips.length ? `필터 ${chips.length}개 켜짐, 바꾸기` : '필터'} />
          </View>
        ) : null}

        <View style={st.grid} onLayout={(e) => setGrid({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
          {tab === 'photos' && recentPhotos ? (
            photos.status === 'ready' && photoView.items.length > 0 ? (grid && (
              <View style={[st.tiles, { gap: GAP }]}>
                {photoView.items.map(photo => {
                  const order = picked.indexOf(photo.uri);
                  const isSelected = order >= 0;
                  const duration = durationText(photo.duration);
                  const date = photo.creationTime > 0 ? videoDateText(toDateKey(new Date(photo.creationTime)), today) : null;
                  return (
                    <Press key={photo.id} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected, disabled: blocked || (full && !isSelected) }}
                      accessibilityLabel={[photo.filename, date, duration, isSelected && selection ? (order === 0 ? 'A 영상' : 'B 영상') : null].filter(Boolean).join(', ')}
                      disabled={blocked || (full && !isSelected)}
                      onPress={() => recentPhotos.onPick(photo)}
                      style={[st.photoCard, { width: tileW, backgroundColor: c.card, borderColor: isSelected ? c.action : c.line }]}>
                      <View style={[st.photoThumb, { height: thumbH, backgroundColor: c.chip }]}>
                        <Icon name="film" color={c.muted} size={22} />
                        <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" recyclingKey={photo.id} />
                        {isSelected && (
                          <View style={[st.order, { backgroundColor: c.action }]}>
                            {max > 1 ? <Text style={[st.orderText, { color: c.onAction }]}>{order === 0 ? 'A' : 'B'}</Text> : <Icon name="check" size={16} color={c.onAction} />}
                          </View>
                        )}
                      </View>
                      {!thumbnailOnly && <View style={st.photoMeta}>
                        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.buttonCompact, { color: c.ink }]}>{photo.filename || '사진 앱 영상'}</Text>
                        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, { color: c.muted }]}>{[date, duration].filter(Boolean).join(' · ')}</Text>
                      </View>}
                    </Press>
                  );
                })}
              </View>
            )) : (
              <View style={st.center}>
                {photos.status === 'loading' ? <ActivityIndicator color={c.muted} /> : (
                  <>
                    <Text maxFontSizeMultiplier={MAX_FONT} style={[TYPE.body, { color: c.muted, textAlign: 'center' }]}>
                      {photos.status === 'permission' ? '사진 앱의 최근 영상을 보려면 사진 접근을 허용해 주세요.' : photos.status === 'error' ? '최근 영상을 불러오지 못했어요.' : '표시할 최근 영상이 없어요.'}
                    </Text>
                    {photos.status === 'permission' && photos.canAsk
                      ? <TextBtn label="사진 접근 허용" disabled={blocked} onPress={() => void requestAccess()} />
                      : !full && <TextBtn label="사진 앱에서 선택" disabled={blocked} onPress={recentPhotos.onBrowse} />}
                  </>
                )}
              </View>
            )
          ) : tab !== 'mine' && xview ? (
            <View style={{ gap: 6 }}>
              {xview.items.map((it) => {
                const unavailable = extra?.returnToVideos ? blockedOf(it.key) : null;
                const disabled = blocked || it.disabled || !!unavailable;
                const sub = unavailable ?? it.sub;
                return (
                  <Press
                    key={it.key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: it.on, disabled: !!disabled }}
                    accessibilityLabel={`${it.label}${sub ? `, ${sub}` : ''}`}
                    disabled={disabled}
                    onPress={() => {
                      it.onPress();
                      if (extra?.returnToVideos) setTab(photosEnabled ? 'photos' : 'mine');
                    }}
                    style={[st.item, { backgroundColor: it.on ? c.skyTint : c.card }, disabled && { opacity: 0.45 }]}
                  >
                    {extra?.returnToVideos && thumbs[it.key]
                      ? <Image source={thumbSource(thumbs[it.key])} recyclingKey={it.key} contentFit="cover" style={st.referenceThumb} />
                      : <Icon name={it.on ? 'check' : extra?.returnToVideos ? 'bookmark' : 'film'} size={18} color={it.on ? c.link : c.muted} />}
                    <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.body, { color: c.ink, flex: 1 }]}>
                      {it.label}
                    </Text>
                    {sub ? (
                      <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, { color: c.muted }]}>
                        {sub}
                      </Text>
                    ) : null}
                  </Press>
                );
              })}
            </View>
          ) : !items && loading ? (
            <View style={st.center}>
              <ActivityIndicator color={c.muted} />
              <Text maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, { color: c.muted }]}>
                내 영상을 불러오는 중이에요
              </Text>
            </View>
          ) : !items && error ? (
            <View style={st.center}>
              <Text maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, { color: c.danger, textAlign: 'center' }]}>
                {error}
              </Text>
              <TextBtn label="다시 시도" onPress={() => void refreshMyVideos()} />
            </View>
          ) : !rows.length ? (
            <View style={st.center}>
              <Text maxFontSizeMultiplier={MAX_FONT} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>
                {items?.length ? '조건에 맞는 영상이 없어요' : '앱 안 영상이 아직 없어요'}
              </Text>
              {items?.length ? <TextBtn label="조건 지우기" onPress={() => (setText(''), setUi({ filter: EMPTY_VIDEO_FILTER }))} /> : null}
            </View>
          ) : grid ? (
            <View style={[st.tiles, { gap: GAP }]}>
              {view.items.map((r) => {
                const unavailable = blockedOf(r.item.path);
                const order = picked.indexOf(r.item.path);
                return (
                  <View key={r.item.path} style={{ width: tileW, height: thumbH + textH, overflow: 'hidden' }}>
                    <GridTile
                      row={r}
                      width={tileW}
                      thumbH={thumbH}
                      thumb={thumbs[r.item.path]}
                      cell={{ pending: pendingPaths.has(r.item.path), missing: phoneMissing.has(r.item.path), blocked: unavailable, selected: order >= 0, selectionSlot: max > 1 && order >= 0 ? (order === 0 ? 'A' : 'B') : undefined }}
                      showWhere={!!filter.text.trim()}
                      showDate
                      thumbnailOnly={thumbnailOnly}
                      disabled={blocked || (full && order < 0)}
                      onOpen={(v) => !unavailable && onToggle(v)}
                    />
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>

        <View style={st.footer}>
          {cur.pages > 1 && <Pager label="영상 목록" page={cur.page} pages={cur.pages} onPage={setPage} />}
          <Text numberOfLines={2} maxFontSizeMultiplier={MAX_FONT} style={[TYPE.sub, { color: c.muted, flex: 1, textAlign: cur.pages > 1 ? 'right' : 'center' }]} accessibilityLiveRegion="polite">
            {foot}
          </Text>
        </View>
        <View style={[st.row, { paddingBottom: inset.bottom + (compact ? 4 : 8) }]}>
          <TextBtn label={confirm.label} primary grow disabled={!confirm.enabled} onPress={confirm.onPress} />
        </View>
      </View>
      {showFilter ? (
        <FilterSheet
          paged
          items={items ?? []}
          filter={filter}
          order={order}
          today={today}
          onClose={() => setShowFilter(false)}
          onApply={(f, o) => {
            setUi({ filter: { ...f, text: filter.text }, order: o });
            setShowFilter(false);
          }}
        />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SPACE.side },
  title: { flex: 1, textAlign: 'center' },
  summary: { marginHorizontal: SPACE.side, marginBottom: 8 },
  body: { flex: 1, paddingHorizontal: SPACE.side },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  selection: { flexDirection: 'row', gap: CONTROL.gap },
  slot: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: CONTROL.compact, paddingLeft: 12, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  slotLabel: { flex: 1, paddingRight: 4 },
  photoCard: { overflow: 'hidden', borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth },
  photoThumb: { alignItems: 'center', justifyContent: 'center' },
  photoMeta: { paddingHorizontal: 10, paddingVertical: 6, gap: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: CONTROL.compact, borderRadius: RADIUS.inset, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 12, gap: 6 },
  input: { flex: 1, fontSize: 16, minHeight: CONTROL.compact, paddingVertical: 0 },
  grid: { flex: 1, minHeight: 0, overflow: 'hidden' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: CONTROL.gap, minHeight: 52, borderRadius: RADIUS.inset, paddingHorizontal: 12 },
  referenceThumb: { width: 42, height: 36, borderRadius: 8 },
  order: { position: 'absolute', left: 6, top: 6, width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontSize: 13, fontWeight: '800' },
});
