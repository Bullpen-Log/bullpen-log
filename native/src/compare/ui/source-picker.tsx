import { useEffect, useRef, useState } from 'react';
import type { MyVideoItem } from '@/lib/my-videos';
import { sourceOf, type ComparisonDocument, type NewSource } from '~/compare/doc';
import type { RecentPhoto } from '~/compare/recent-photos';
import { candidatesFor, type PickChoice, type PickSlot } from '~/compare/source-pick';
import { compareStorage, discardImported, filesPickSupported, importForCompare, importRecentForCompare, IMPORT_FAIL_TEXT, releaseHold, type ImportKind } from '~/compare/store';
import { ComparePicker, type PickerTab } from '~/compare/ui/compare-picker';
import { toast } from '~/shell/toast';
import type { PickAction } from '~/videos/gallery';

/**
 * 비교할 영상 고르기 한 화면(F07) — B 더하기 · A 바꾸기 · B 바꾸기 · 없는 영상 다시 잇기가 모두 이것이다.
 * 고를 수 있는 것: 이 비교에 이미 있는 영상 · 같은 영상 한 칸 더 · 내 영상(투구 기록 영상 포함) · 사진 앱 · 바로 촬영 · 파일 앱.
 * 화면은 쪽으로 넘기는 비교 전용 고르기(compare-picker.tsx — 굴리지 않음, 2026-11-02 한 화면).
 * 고르는 동안 비교 문서는 바뀌지 않는다 — '취소'면 그대로 돌아간다(onCancel). 사진 앱 · 촬영 · 파일은 고르면 바로 그 영상으로(onPick).
 * 가져온 앱 안 복사본은 holdKey 로 붙들고, 화면이 문서에 넘기지 못하고 닫히면 정리한다.
 */
type Sel = { kind: 'gallery'; path: string } | { kind: 'photo'; video: RecentPhoto } | { kind: 'existing'; id: string } | { kind: 'same' } | null;

export function SourcePicker({
  doc,
  slot,
  relink,
  missing,
  itemOf,
  labelOf,
  holdKey,
  onPick,
  onCancel,
  pitchOnly = false,
}: {
  doc: ComparisonDocument;
  slot: PickSlot;
  relink: string | null;
  missing: ReadonlySet<string>;
  itemOf: (path: string | null) => MyVideoItem | null;
  labelOf: (sourceId: string) => string;
  holdKey: string;
  onPick: (c: PickChoice, sourceFrom?: NewSource) => void;
  onCancel: () => void;
  /** 투구 탭에서 연 비교 — 투구 촬영본만 */
  pitchOnly?: boolean;
}) {
  const fixedId = slot === 'a' ? doc.active.b : doc.active.a;
  const fixed = sourceOf(doc, fixedId);
  const currentId = relink ?? (slot === 'a' ? doc.active.a : doc.active.b);
  const [sel, setSel] = useState<Sel>(() => (currentId && !relink ? { kind: 'existing', id: currentId } : null));
  const [busy, setBusy] = useState<ImportKind | 'recent' | null>(null);
  const importing = useRef(false);
  /* 닫힌 뒤 늦게 끝난 가져오기는 문서에 넣지 않고 정리한다 */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const imp = async (choice: ImportKind | RecentPhoto) => {
    if (importing.current) return;
    importing.current = true;
    setBusy(typeof choice === 'string' ? choice : 'recent');
    const storage = compareStorage();
    try {
      const r = typeof choice === 'string'
        ? await importForCompare(choice, false, holdKey)
        : await importRecentForCompare([choice], holdKey);
      if (!alive.current || storage !== compareStorage()) {
        releaseHold(holdKey);
        await discardImported(r.sources.map((s) => s.path), storage);
        return;
      }
      if (r.error && !r.sources.length) toast(IMPORT_FAIL_TEXT[r.error], 'error');
      const got = r.sources[0];
      if (got) onPick({ kind: 'new', source: got });
    } catch {
      if (alive.current) toast(IMPORT_FAIL_TEXT.save, 'error');
    } finally {
      importing.current = false;
      if (alive.current) setBusy(null);
    }
  };
  const actions: PickAction[] = [
    { label: '사진 앱에서', icon: 'image-plus', onPress: () => void imp('photos'), busy: busy === 'photos' },
    { label: '바로 촬영', icon: 'video', onPress: () => void imp('camera'), busy: busy === 'camera' },
    ...(filesPickSupported() ? [{ label: '파일에서', icon: 'folder' as const, onPress: () => void imp('files'), busy: busy === 'files' }] : []),
  ];

  /* 이 비교에 이미 있는 영상(고정한 쪽은 빼고) */
  const inDoc = candidatesFor(doc, slot).filter((s) => !relink || s.id !== relink);
  const selPath = sel?.kind === 'gallery' ? sel.path : sel?.kind === 'photo' ? sel.video.uri : null;
  const unchanged = sel?.kind === 'existing' && sel.id === currentId && !relink;
  const selText =
    sel == null
      ? relink
        ? '다시 이을 영상을 골라 주세요.'
        : slot === 'a'
          ? '새 A 영상을 골라 주세요.'
          : '비교할 영상 B를 골라 주세요.'
      : sel.kind === 'same'
        ? `${slot.toUpperCase()} · 같은 영상을 한 칸 더(보기 · 그림은 따로)`
        : sel.kind === 'existing'
          ? `${slot.toUpperCase()} · ${labelOf(sel.id)}${unchanged ? ' · 지금 영상' : ''}`
          : sel.kind === 'photo'
            ? `${slot.toUpperCase()} · ${sel.video.filename || '사진 앱 영상'}`
            : `${slot.toUpperCase()} · ${itemOf(sel.path) ? '내 영상' : '영상'} 골랐어요`;
  const confirm = () => {
    if (!sel || unchanged) return onCancel();
    if (sel.kind === 'existing') return onPick({ kind: 'existing', sourceId: sel.id });
    if (sel.kind === 'same') return onPick({ kind: 'same' });
    if (sel.kind === 'photo') return void imp(sel.video);
    return onPick({ kind: 'new', source: { path: sel.path, origin: 'myVideos', owned: false, label: null, date: null } });
  };
  const withSame = slot === 'b' && !!fixed && !relink;
  const extra: PickerTab | null =
    inDoc.length || withSame
      ? {
          key: 'doc',
          label: '이 비교',
          items: [
            ...inDoc.map((s) => {
              const gone = missing.has(s.path);
              const on = sel?.kind === 'existing' && sel.id === s.id;
              return {
                key: s.id,
                label: labelOf(s.id),
                sub: gone ? '이 기기에 없음' : s.id === currentId ? '지금' : null,
                on,
                disabled: gone,
                onPress: () => setSel(on ? null : { kind: 'existing', id: s.id }),
              };
            }),
            ...(withSame
              ? [{ key: 'same', label: 'A 와 같은 영상을 한 칸 더', sub: '보기 · 그림 따로', on: sel?.kind === 'same', onPress: () => setSel(sel?.kind === 'same' ? null : { kind: 'same' }) }]
              : []),
          ],
        }
      : null;

  return (
    <ComparePicker
      pitchOnly={pitchOnly}
      title={relink ? '영상 다시 잇기' : slot === 'a' ? 'A 영상 바꾸기' : doc.active.b ? 'B 영상 바꾸기' : '비교할 영상'}
      head={fixed ? `${slot === 'a' ? 'B' : 'A'} 고정 · ${labelOf(fixed.id)}` : null}
      exclude={fixed?.path ?? null}
      missing={missing}
      max={1}
      picked={selPath ? [selPath] : []}
      onToggle={(v) => setSel((s) => (s?.kind === 'gallery' && s.path === v.path ? null : { kind: 'gallery', path: v.path }))}
      extra={extra}
      actions={actions}
      recentPhotos={{
        onPick: video => setSel(prev => prev?.kind === 'photo' && prev.video.id === video.id ? null : { kind: 'photo', video }),
        onBrowse: () => void imp('photos'),
      }}
      busy={!!busy}
      foot={selText}
      confirm={{ label: busy === 'recent' ? '영상 가져오는 중…' : !sel || unchanged ? '비교로 돌아가기' : relink ? '이 영상으로 다시 잇기' : '이 영상으로 비교', enabled: !busy && (!!sel || (!!currentId && !relink)), onPress: confirm }}
      onCancel={() => { if (!importing.current) onCancel(); }}
    />
  );
}

