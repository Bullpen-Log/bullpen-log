'use client';

import { focusPriority } from '@/lib/mechanics/focus-priority';
import { instagramReferenceLabel, instagramReviewClip, splitInstagramReference } from '@/lib/mechanics/reference-draft';

import { useMemo, useState } from 'react';
import { Pencil, Star, Trash2, X } from '@/components/icon';
import { deleteGuide, setGuideThumbnail } from '@/app/actions/content';
import { toggleDrillFavorite } from '@/app/actions/favorite';
import { FavoriteButton } from '@/components/favorite-button';
import { LATER_CATEGORY, MECHANICS_CATEGORY_NAMES } from '@/lib/categories';
import { DRILL_EQUIPMENT, DRILL_STAGE_NAMES, FOCUS_POINTS, focusPointLabel } from '@/lib/exercise-meta';
import { LibraryGroupingPicker, LibraryGroups } from '@/components/library-grouping';
import { purposeRanks, videoSourceName, VIDEO_SOURCE_ORDER, type LibraryGrouping } from '@/lib/library-groups';
import { drillBrowseEquipment, drillBrowseKind } from '@/lib/library-browse-classification';
import { CategorySection } from '@/components/category-section';
import { CategoryBadge } from '@/components/category-badge';
import type { ReviewSelection } from '@/lib/exercise-video-review';
import { LibraryVideo } from '@/components/library-video';
import { MechanicsReferenceVideo } from '@/components/mechanics-reference-video';
import { LibraryTile } from '@/components/exercise-tile';
import { DrillBadges } from '@/components/meta-badges';
import { ThumbnailFixer } from '@/components/thumbnail-fixer';
import { MetaFilter, matchesFilter, type FilterState } from '@/components/meta-filter';
import { Button, Card, EmptyState } from '@/components/ui';
import { ConfirmDeleteForm } from '@/components/confirm-delete';
import { GuideForm, type GuideDraft } from './guide-form';

export type GuideItem = {
  id: string;
  held?: boolean;
  title: string;
  category: string;
  description: string;
  /** 맨 앞이 주 요소, 뒤가 보조 */
  focusPoints: string[];
  equipment: string[];
  /** 기초 · 연결 · 통합 — 아직 안 정했으면 null */
  stage: string | null;
  /** 우리 저장소에 올린 영상 경로. 참고 영상이면 없다. */
  videoPath: string | null;
  /** OWN(직접 촬영) / REFERENCE(아직 촬영 전, 유튜브 참고 영상) */
  source: 'OWN' | 'REFERENCE';
  /** 참고 영상의 유튜브 영상 ID */
  referenceVideoId: string | null;
  thumbUrl: string | null;
  /** 영상의 가로세로 비율. 없으면 가로(16:9)로 본다. */
  aspectRatio: number | null;
  sortOrder: number;
  /** 이 사람이 별을 달아 뒀는가 */
  favorite: boolean;
};

/*
 * 요소는 보조까지 걸린다 — '브레이크'를 고르면 브레이크가 주 요소인 드릴과, 다른 것이 주 요소지만
 * 앞다리를 함께 쓰는 드릴이 같이 나온다. 주 요소인 드릴을 앞에 세운다(MechanicsClient 의 matched).
 */
const DRILL_BROWSE_KINDS = MECHANICS_CATEGORY_NAMES.filter((c) => c !== LATER_CATEGORY);
const DRILL_BROWSE_EQUIPMENT = [...DRILL_EQUIPMENT, '불가리안백'];

const FILTER_GROUPS = [
  { key: 'focusPoints', label: '요소', options: FOCUS_POINTS, optionLabel: (point: string) => focusPointLabel(point) },
  { key: 'stage', label: '단계', options: DRILL_STAGE_NAMES },
  { key: 'category', label: '종류', options: DRILL_BROWSE_KINDS },
  { key: 'equipment', label: '장비', options: DRILL_BROWSE_EQUIPMENT },
];

/** 근력 · 안정 — 요소 칸이 아니라 따로 한 칸(2026-10-16 사용자) */
const STRENGTH_CATEGORY = '근력 · 안정 드릴';
/** 요소를 아직 안 정한 드릴 — 요소 칸에 못 넣는다. 있을 때만 보인다 */
const NO_FOCUS = '요소 미정';

/**
 * 목록의 칸 — 투구 차례의 여섯 요소(주 요소 기준, 2026-10-16 사용자: "요소 6칸") → 근력 · 안정 → 나중에 촬영.
 * 다른 기준으로 묶을 때는 drillGroupings 의 분류를 사용한다.
 */
function sectionOf(g: GuideItem): string {
  if (g.category === LATER_CATEGORY || g.category === STRENGTH_CATEGORY) return g.category;
  return g.focusPoints[0] ?? NO_FOCUS;
}
const SECTIONS = [...FOCUS_POINTS, STRENGTH_CATEGORY, NO_FOCUS, LATER_CATEGORY];

function drillGroupings(guides: GuideItem[]): LibraryGrouping<GuideItem>[] {
  const purposes = { order: FOCUS_POINTS, labelFor: focusPointLabel };
  return [
    { key: 'kind', label: '드릴 종류', values: (g) => { const kind = drillBrowseKind(g); return kind ? [kind] : []; }, order: DRILL_BROWSE_KINDS, missingLabel: '종류 미등록' },
    { key: 'stage', label: '단계', values: (g) => g.stage ? [g.stage] : [], order: DRILL_STAGE_NAMES },
    { ...purposes, key: 'purposes', label: '훈련 목적 전체', values: (g) => g.focusPoints, missingLabel: '훈련 목적 미지정' },
    ...purposeRanks(guides).map(({ rank, label }) => ({
      ...purposes,
      key: `purpose-${rank}`,
      label,
      missingLabel: `${rank + 1}순위 목적 없음`,
      values: (g: GuideItem) => g.focusPoints.slice(rank, rank + 1),
    })),
    { key: 'equipment', label: '장비', values: drillBrowseEquipment, order: DRILL_BROWSE_EQUIPMENT },
    { key: 'source', label: '촬영 상태', values: (g) => [videoSourceName(g.source)], order: VIDEO_SOURCE_ORDER },
  ];
}

function GuideDescription({ text }: { text: string }) {
  if (!/^■\s/m.test(text)) {
    return <p className="whitespace-pre-wrap">{text}</p>;
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const content = lines.map((line, index) => {
    if (!line.trim()) {
      return <div key={index} aria-hidden="true" className="h-[1em]" />;
    }
    if (line.startsWith('■ ')) {
      return <div key={index}>{line}</div>;
    }
    const content = line.trimStart();
    const match = content.match(/^(\d+\.)\s+(.*)$/);
    if (match) {
      return <div key={index} className="flex"><span className="shrink-0 w-[1.5em]">{match[1]}</span><span className="min-w-0 whitespace-pre-wrap">{match[2]}</span></div>;
    }
    const priorBoundary = lines.slice(0, index).reverse().find((previous) => !previous.trim() || previous.startsWith('■ ') || /^\s*\d+\.\s/.test(previous));
    const numbered = !!priorBoundary && /^\s*\d+\.\s/.test(priorBoundary);
    return <div key={index} className="whitespace-pre-wrap" style={{ paddingLeft: numbered ? '1.5em' : '1.25em' }}>{content}</div>;
  });
  return <div>{content}</div>;
}

/** 펼쳤을 때 보이는 전체 내용 */
function GuideDetail({
  item,
  isAdmin,
  reviewing = false,
  onClose,
}: {
  item: GuideItem;
  isAdmin: boolean;
  reviewing?: boolean;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const original = splitInstagramReference(item.description);
  const reviewClip = isAdmin && reviewing ? instagramReviewClip(item.id) : null;
  const reference = reviewClip ? { ...original, ...reviewClip } : original;

  if (editing) {
    const draft: GuideDraft = {
      id: item.id,
      title: item.title,
      category: item.category,
      description: item.description,
      focusPoints: item.focusPoints,
      equipment: item.equipment,
      stage: item.stage,
      sortOrder: item.sortOrder,
    };
    return (
      <Card className="border-sky-soft/50 bg-sky/[0.03]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-sky">드릴 수정</p>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="수정 닫기"
            className="-m-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:text-ink desk:m-0 desk:h-8 desk:w-8"
          >
            <X className="h-5 w-5 desk:h-4 desk:w-4" />
          </button>
        </div>
        <GuideForm
          category={item.category}
          initial={draft}
          onDone={() => setEditing(false)}
        />
      </Card>
    );
  }

  return (
    <Card
      className={`grid gap-5 p-4 sm:p-5 md:grid-cols-[minmax(0,420px)_1fr] ${
        item.favorite ? 'border-warn-line' : 'border-sky-soft/40'
      }`}
    >
      {reference.url && (reviewClip || (!item.videoPath && !item.referenceVideoId)) ? (
        <div className="flex flex-col gap-2 self-start">
          {isAdmin && reference.segment?.recorded && (
            <MechanicsReferenceVideo id={item.id} title={item.title} panel={reference.segment.panel} />
          )}
          <a href={reference.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-line bg-surface-2 p-4 text-sm font-semibold text-sky-strong hover:underline">
            {instagramReferenceLabel(reference.segment)}
          </a>
        </div>
      ) : <LibraryVideo
        path={item.videoPath}
        referenceVideoId={item.referenceVideoId}
        title={item.title}
        thumbUrl={item.thumbUrl}
        aspectRatio={item.aspectRatio}
        isAdmin={isAdmin}
      />}

      <div className="flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-ink">{item.title}</h3>
              {/* 촬영 상황은 관리자에게만(2026-10-04 '앱 안에 머물기') */}
              {isAdmin && item.source === 'REFERENCE' && (
                <span className="rounded-lg bg-warn-bg px-2 py-0.5 text-caption font-semibold text-warn">
                  촬영 전 · 참고 영상
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label={`${item.title} 수정`}
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-sky"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <ConfirmDeleteForm
                  action={deleteGuide}
                  hidden={{ id: item.id }}
                  ariaLabel={`${item.title} 삭제`}
                  title="이 드릴을 지울까요?"
                  detail={
                    <div className="space-y-2">
                      <p>
                        <strong className="text-ink">{item.title}</strong>
                      </p>
                      <p className="text-muted">
                        모든 회원의 라이브러리에서 사라져요. 되돌릴 수 없어요.
                      </p>
                    </div>
                  }
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-danger-bg hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </ConfirmDeleteForm>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-lg p-2 text-muted transition-colors hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {/* 목록이 요소로 칸을 나눠 종류(스로잉 · 메디신볼 …)는 여기서 본다 */}
          <CategoryBadge name={item.category} />
          <DrillBadges
            focusPoints={item.focusPoints}
            equipment={item.equipment}
            stage={item.stage}
          />
        </div>

        <div className="mt-4 flex-1 text-sm leading-relaxed text-muted">
          <GuideDescription text={reference.text} />
        </div>

        {isAdmin && !item.thumbUrl && item.videoPath && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-xs text-muted">
              이 영상은 미리보기 이미지가 없어요.
            </p>
            <ThumbnailFixer
              itemId={item.id}
              videoPath={item.videoPath}
              onSave={(fd) => setGuideThumbnail(undefined, fd)}
            />
          </div>
        )}

        {/*
          예전에는 여기가 '학습 완료로 표시'였다. 다 익혀야 하는 목록처럼
          읽혀서 별로 바꿨다 — 오늘 할 것을 고를 때 이 드릴을 다시 찾기 쉽게
          해주는 것이 실제로 필요한 일이었다.
        */}
        <FavoriteButton
          className="mt-6"
          variant="full"
          favorite={item.favorite}
          label={item.title}
          onToggle={() => toggleDrillFavorite(item.id)}
        />
      </div>
    </Card>
  );
}

/**
 * 목록은 작은 카드로 촘촘히 깔고, 고른 하나만 그 자리에서 넓게 펼친다.
 * 드릴이 수십 개여도 스크롤이 길어지지 않는다.
 */
function GuideGrid({ items, isAdmin }: { items: GuideItem[]; isAdmin: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-2 gap-block sm:grid-cols-3 lg:grid-cols-4">
      {items.map((item) =>
        openId === item.id ? (
          <div key={item.id} className="col-span-full">
            <GuideDetail
              item={item}
              isAdmin={isAdmin}
              onClose={() => setOpenId(null)}
            />
          </div>
        ) : (
          <LibraryTile
            key={item.id}
            title={item.title}
            thumbUrl={item.thumbUrl}
            isReference={isAdmin && item.source === 'REFERENCE'}
            favorite={item.favorite}
            onSelect={() => setOpenId(item.id)}
          />
        )
      )}
    </div>
  );
}

type MechanicsClientProps = { guides: GuideItem[]; isAdmin: boolean; reviewSelection?: ReviewSelection<GuideItem>; drillId?: string };

/** Resolve a known guide ID or its registered owned-file ID without changing review sequence. */
export function MechanicsClient(props: MechanicsClientProps) {
  const [closed, setClosed] = useState(false);
  if (props.drillId && !closed) {
    const drill = props.guides.find((item) => item.id === props.drillId);
    if (drill) return <GuideDetail key={drill.id} item={drill} isAdmin={props.isAdmin} onClose={() => setClosed(true)} />;
    return <EmptyState title="요청한 드릴을 찾지 못했어요" action={<Button variant="secondary" onClick={() => setClosed(true)}>드릴 목록 보기</Button>} />;
  }
  const selected = props.reviewSelection;
  if (closed || !selected || selected.status === 'none') return <MechanicsBrowse {...props} />;
  if (selected.item) return <div data-library-review="mechanics"><GuideDetail key={selected.item.id} item={selected.item} isAdmin={props.isAdmin} reviewing onClose={() => setClosed(true)} /></div>;
  return <EmptyState title={selected.status === 'ambiguous' ? '같은 영상을 쓰는 드릴이 여러 개예요' : '요청한 드릴을 찾지 못했어요'} description="드릴 목록에서 확인할 항목을 직접 선택해 주세요. 다른 영상으로 자동 이동하지 않아요." action={<Button variant="secondary" onClick={() => setClosed(true)}>드릴 목록 보기</Button>} />;
}

function MechanicsBrowse({
  guides,
  isAdmin,
}: {
  guides: GuideItem[];
  isAdmin: boolean;
}) {
  const [filter, setFilter] = useState<FilterState>({});
  const [groupBy, setGroupBy] = useState('default');
  const activeGuides = useMemo(() => guides.filter((g) => !g.held), [guides]);
  const choices = useMemo(() => drillGroupings(activeGuides), [activeGuides]);
  const grouping = choices.find(({ key }) => key === groupBy);
  const held = guides.filter((g) => g.held);
  /** 별을 달아 둔 것만 볼지. 조건 필터와 따로 둔다 — 성격이 다른 거르기다. */
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const favoriteCount = activeGuides.filter((g) => g.favorite).length;
  const filtering = Object.values(filter).some((v) => v.length > 0) || onlyFavorites;

  const matched = useMemo(() => {
    const hits = activeGuides.filter(
      (g) =>
        (!onlyFavorites || g.favorite) &&
        matchesFilter(filter, {
          focusPoints: g.focusPoints,
          stage: g.stage ? [g.stage] : [],
          category: [drillBrowseKind(g) ?? ''],
          equipment: drillBrowseEquipment(g),
        })
    );
    /* 고른 요소가 주 요소인 드릴을 앞으로, 그 안에서는 쉬운 단계부터 */
    const picked = filter.focusPoints ?? [];
    const rank = (g: GuideItem) =>
      (picked.length > 0 ? focusPriority(g.focusPoints, picked) * 10 : 0) +
      (g.stage ? DRILL_STAGE_NAMES.indexOf(g.stage as (typeof DRILL_STAGE_NAMES)[number]) : 3);
    return hits
      .map((g, i) => ({ g, i }))
      .sort((a, b) => rank(a.g) - rank(b.g) || a.i - b.i)
      .map(({ g }) => g);
  }, [activeGuides, filter, onlyFavorites]);

  const bySection = useMemo(
    () =>
      activeGuides.reduce<Record<string, GuideItem[]>>((acc, g) => {
        (acc[sectionOf(g)] ??= []).push(g);
        return acc;
      }, {}),
    [activeGuides]
  );

  return (
    <div className="space-y-6">
      <LibraryGroupingPicker choices={choices} defaultLabel="기본 분류" value={grouping?.key ?? 'default'} onChange={setGroupBy} />
      {/*
        즐겨찾기만 보기.
        오늘 할 것을 고칠 때 116개를 다시 훑지 않아도 되게 하려고 둔다.
        한 번도 별을 안 단 사람에게는 무엇을 하는 단추인지 함께 적어 준다.
      */}
      {guides.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-(--block-pad) py-3">
          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            aria-pressed={onlyFavorites}
            disabled={favoriteCount === 0}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              onlyFavorites
                ? 'border-warn-line bg-warn-bg text-warn'
                : 'border-line-strong bg-surface-2 text-muted enabled:hover:border-warn-line enabled:hover:text-warn'
            }`}
          >
            <Star
              className="h-3.5 w-3.5"
              fill={onlyFavorites ? 'currentColor' : 'none'}
            />
            즐겨찾기
            {favoriteCount > 0 && (
              <span className="text-numeric text-sm leading-none">{favoriteCount}</span>
            )}
          </button>
          <span className="text-xs text-muted">
            {favoriteCount === 0
              ? '드릴을 열고 별을 달아두면 여기서 모아 볼 수 있어요'
              : '오늘 할 드릴을 고를 때 이 목록에서 바로 담을 수 있어요'}
          </span>
        </div>
      )}

      {guides.length > 0 && (
        <MetaFilter
          groups={FILTER_GROUPS}
          value={filter}
          onChange={setFilter}
          total={activeGuides.length}
          matched={matched.length}
        />
      )}

      {filtering || grouping ? (
        // 하나도 안 걸렸을 때 화면이 비어 버리면 고장으로 보이므로 이유를 적어준다.
        matched.length > 0 ? (
          grouping ? (
            <LibraryGroups items={matched} grouping={grouping} renderItems={(items) => <GuideGrid items={items} isAdmin={isAdmin} />} />
          ) : <GuideGrid items={matched} isAdmin={isAdmin} />
        ) : (
          <EmptyState
            title="조건에 맞는 드릴이 없어요"
            description="고른 조건을 하나씩 줄이면 더 많은 드릴이 나와요."
            action={
              <Button
                variant="secondary"
                className="mt-2"
                onClick={() => {
                  setFilter({});
                  setOnlyFavorites(false);
                }}
              >
                조건 모두 지우기
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {SECTIONS.map((section) => {
            const items = bySection[section] ?? [];
            /* '나중에 촬영' · '요소 미정'은 든 드릴이 있을 때만 — 빈 칸에 '첫 드릴을 등록해보세요'를 띄울 자리가 아니다 */
            if ((section === LATER_CATEGORY || section === NO_FOCUS) && items.length === 0) return null;
            const isFocus = (FOCUS_POINTS as readonly string[]).includes(section);

            return (
              <CategorySection
                key={section}
                name={section}
                label={isFocus ? focusPointLabel(section) : undefined}
                count={items.length}
                defaultOpen={items.length > 0}
                isAdmin={isAdmin}
                form={
                  <GuideForm
                    category={isFocus ? '' : section}
                    focus={isFocus ? section : undefined}
                  />
                }
              >
                {items.length === 0 ? (
                  <p className="rounded-xl empty-well px-5 py-10 text-center text-sm text-muted">
                    {isAdmin
                      ? '"영상 추가"를 눌러 이 파트의 첫 드릴을 등록해보세요.'
                      : '아직 등록된 드릴이 없어요.'}
                  </p>
                ) : (
                  <GuideGrid items={items} isAdmin={isAdmin} />
                )}
              </CategorySection>
            );
          })}
        </div>
      )}
      {isAdmin && held.length > 0 && (
        <CategorySection name="보류" count={held.length} defaultOpen isAdmin={false} form={null}>
          <GuideGrid items={held} isAdmin={isAdmin} />
        </CategorySection>
      )}
    </div>
  );
}
