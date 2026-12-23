import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createDocument, makeId, startPairAtBeginning, type ComparisonDocument, type NewSource, type SourceRef } from '~/compare/doc';
import type { RecentPhoto } from '~/compare/recent-photos';
import { toggleVideoSlot, type VideoSlots } from '~/compare/session-draft';
import { todayVsPast } from '~/compare/sources';
import { compareStorage, discardImported, filesPickSupported, holdPaths, IMPORT_FAIL_TEXT, importForCompare, importRecentForCompare, releaseHold, refreshRecent, useCompareStore, type ImportKind } from '~/compare/store';
import { ComparePicker } from '~/compare/ui/compare-picker';
import { sourceFromItem } from '~/compare/ui/workbench';
import { toast } from '~/shell/toast';
import { startPickUi } from '~/videos/filters';
import { pickableVideos, pickStart } from '~/videos/pick-scope';
import { useMyVideos } from '~/videos/store';
import { todayKey, videoCaption } from '~/videos/text';

type Selection = { key: string; label: string } & (
  { source: NewSource; reference?: SourceRef; photo?: RecentPhoto } | { photo: RecentPhoto; source?: undefined; reference?: undefined }
);

export function CompareSessionPicker({ owner, pitchOnly = false, direct = false, onCreated, onBack }: {
  owner: string;
  /** 투구 탭에서 열었다 — 투구 촬영본만 고른다 */
  pitchOnly?: boolean;
  /** 투구 탭의 내 영상에서 바로 왔다 — 내 영상 칸 · 그 목록의 조건으로 시작하고, 그만두면 거기로 */
  direct?: boolean;
  onCreated: (doc: ComparisonDocument) => void;
  onBack: () => void;
}) {
  /*
   * 찾는 조건은 고르기 화면(ComparePicker)이 처음 읽기 전에 정한다. 효과에서 정하면 자식이 먼저 옛 조건으로 입력칸을 만들고 그 글을 되써, 내 영상에서 찾던 글이
   * 지워졌다(시뮬레이터 재검수). 열 때마다 새로 붙으니 다시 열어도 한 번씩
   */
  useState(() => startPickUi(pickStart(pitchOnly, direct)));
  const { items: everything } = useMyVideos();
  const items = useMemo(() => everything && pickableVideos(everything, pitchOnly), [everything, pitchOnly]);
  const { references } = useCompareStore();
  const [slots, setSlots] = useState<VideoSlots<Selection>>([null, null]);
  const [busy, setBusy] = useState<ImportKind | 'prepare' | null>(null);
  const [pickOneOriginal, setPickOneOriginal] = useState(false);
  const [retryPhotos, setRetryPhotos] = useState<readonly string[]>([]);
  const [holdKey] = useState(() => makeId('compare-pick'));
  const [storage] = useState(compareStorage);
  const alive = useRef(true);
  const task = useRef<Promise<void> | null>(null);
  const owned = useRef(new Set<string>());
  const heldReference = useRef<string | null>(null);
  const [documentId] = useState(() => makeId('c'));
  const pair = useMemo(() => items ? todayVsPast(items, todayKey()) : null, [items]);

  useEffect(() => {
    alive.current = true;
    const cleanup = () => {
      releaseHold(holdKey);
      releaseHold(`${holdKey}:reference`);
      void discardImported([...owned.current, ...(heldReference.current ? [heldReference.current] : [])], storage);
    };
    return () => {
      alive.current = false;
      if (task.current) void task.current.finally(cleanup);
      else cleanup();
    };
  }, [holdKey, storage]);

  function drop(paths: string[]) {
    paths.forEach(path => owned.current.delete(path));
    holdPaths(holdKey, owned.current);
    void discardImported(paths, storage);
  }

  function replace(next: VideoSlots<Selection>) {
    const retained = new Set(next.flatMap(slot => slot?.source ? [slot.source.path] : []));
    const previousRef = heldReference.current;
    const reference = next[0] && 'reference' in next[0] ? next[0].reference : null;
    heldReference.current = reference?.owned ? reference.path : null;
    holdPaths(`${holdKey}:reference`, heldReference.current ? [heldReference.current] : []);
    if (previousRef && previousRef !== heldReference.current) void discardImported([previousRef], storage);
    setRetryPhotos(old => old.filter(key => next.some(slot => slot?.key === key)));
    drop([...owned.current].filter(path => !retained.has(path)));
    setSlots(next);
  }

  function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (task.current || !storage || compareStorage() !== storage) return;
    setBusy(kind);
    task.current = Promise.resolve().then(action)
      .catch(() => { if (alive.current) toast('영상을 열지 못했어요. 다시 시도해 주세요.', 'error'); })
      .finally(() => {
        task.current = null;
        if (alive.current) setBusy(null);
      });
  }

  const [a, b] = slots;
  const full = !!a && !!b;
  const listSelection = (source: NewSource): Selection => ({
    key: source.path, label: source.label ?? '내 영상', source,
  });
  const toggle = (item: Selection) => {
    if (!task.current) replace(toggleVideoSlot(slots, item));
  };
  const imp = (kind: ImportKind, retrySlot?: 0 | 1) => run(kind, async () => {
    const multi = !a && !b && retrySlot == null && !(kind === 'photos' && pickOneOriginal);
    const result = await importForCompare(kind, multi, holdKey);
    result.sources.forEach(s => owned.current.add(s.path));
    if (!alive.current || compareStorage() !== storage) return;
    if (result.error === 'original' && multi) {
      setPickOneOriginal(true);
      toast('사진 앱에서 원본을 한 개씩 다시 선택해 주세요.', 'info');
    } else if (result.error) toast(IMPORT_FAIL_TEXT[result.error], result.sources.length ? 'info' : 'error');
    if (!result.sources.length) return;
    if (retrySlot != null) {
      const selected = listSelection(result.sources[0]);
      const replaced = slots[retrySlot]?.key;
      replace(retrySlot === 0 ? [selected, b] : [a, selected]);
      setRetryPhotos(old => old.filter(key => key !== replaced));
      return;
    }
    const next = result.sources.reduce<VideoSlots<Selection>>((acc, source) =>
      toggleVideoSlot(acc, { ...listSelection(source), label: source.label ?? '가져온 영상' }), slots);
    replace(next);
  });

  const prepare = () => {
    if (!a || !b) return;
    run('prepare', async () => {
      const next: [Selection, Selection] = [a, b];
      const unavailable: string[] = [];
      let error: keyof typeof IMPORT_FAIL_TEXT | null = null;
      for (const i of [0, 1] as const) {
        const item = next[i];
        if (item.source) continue;
        const result = await importRecentForCompare([item.photo], holdKey);
        result.sources.forEach(source => owned.current.add(source.path));
        if (!alive.current || compareStorage() !== storage) return;
        if (result.sources[0]) {
          next[i] = { ...item, source: result.sources[0] };
          setSlots([...next]);
        } else if (result.error === 'original') unavailable.push(item.key);
        else error = result.error ?? 'save';
      }
      replace(next);
      const [first, second] = next;
      if (!first.source || !second.source) {
        if (unavailable.length) {
          setPickOneOriginal(true);
          setRetryPhotos(unavailable);
          toast('영상 가져오기에서 표시된 원본을 다시 선택해 주세요.', 'info');
        } else toast(IMPORT_FAIL_TEXT[error ?? 'save'], 'error');
        return;
      }
      /* 두 영상을 처음부터 연다 — 싱크는 비교 화면에서 고리로(따로 맞추는 단계 없음) */
      const doc = startPairAtBeginning(createDocument(owner, [first.source, second.source], new Date().toISOString(), { doc: documentId }));
      if (!alive.current || !storage || compareStorage() !== storage) return;
      const result = await storage.save(doc);
      const saved = result.ok ? result.doc : result.reason === 'conflict' ? result.current : null;
      if (!saved) {
        if (alive.current) toast('비교 세션을 저장하지 못했어요. 다시 시도해 주세요.', 'error');
        return;
      }
      saved.sources.forEach(source => owned.current.delete(source.path));
      holdPaths(holdKey, owned.current);
      void refreshRecent();
      if (alive.current && compareStorage() === storage) onCreated(saved);
    });
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ComparePicker
        title="새 비교 세션"
        max={2}
        picked={slots.map(item => item?.key ?? null)}
        selection={slots}
        pitchOnly={pitchOnly}
        startTab={direct ? 'mine' : references.length ? 'references' : undefined}
        extra={{
          key: 'references', label: '기준 영상', returnToVideos: true,
          items: references.map(ref => ({
            key: ref.path, label: ref.label || '기준 영상', sub: ref.date, on: a?.key === ref.path,
            disabled: b?.key === ref.path,
            onPress: () => {
              if (!task.current && b?.key !== ref.path) replace([{ ...listSelection(ref), source: ref, reference: ref }, b]);
            },
          })),
        }}
        onRemove={i => { if (!task.current) replace(i === 0 ? [null, b] : [a, null]); }}
        onToggle={v => toggle(listSelection(sourceFromItem(v, v.path, v.note || videoCaption(v))))}
        recentPhotos={{
          onPick: photo => toggle({ key: photo.uri, label: photo.filename || '사진 앱 영상', photo }),
          onBrowse: () => imp('photos'),
        }}
        busy={!!busy}
        actions={full ? ([0, 1] as const).flatMap(i =>
          retryPhotos.includes(slots[i]?.key ?? '') ? [{ label: `${i === 0 ? 'A' : 'B'} 원본 다시 선택`, icon: 'image-plus' as const, onPress: () => imp('photos', i) }] : []) : [
          { label: '사진 앱에서', icon: 'image-plus', onPress: () => imp('photos') },
          { label: '바로 촬영', icon: 'video', onPress: () => imp('camera') },
          ...(filesPickSupported() ? [{ label: '파일에서', icon: 'folder' as const, onPress: () => imp('files') }] : []),
          ...(pair && !a && !b ? [{ label: '오늘 vs 지난 투구', icon: 'film' as const, onPress: () => !task.current && replace([
            listSelection(sourceFromItem(pair.today, pair.today.path)), listSelection(sourceFromItem(pair.past, pair.past.path)),
          ]) }] : []),
        ]}
        confirm={{ label: busy === 'prepare' ? '여는 중…' : '비교 시작', enabled: full && !busy, onPress: prepare }}
        cancelLabel={direct ? '취소, 내 영상으로 돌아가기' : '취소, 세션 목록으로 돌아가기'}
        onCancel={() => { if (!task.current) onBack(); }}
      />
    </>
  );
}
