'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Eye,
  EyeOff,
  Folder,
  NotebookPen,
  Pencil,
  Search,
  Star,
  Trash2,
  X,
} from '@/components/icon';
import {
  deleteExercise,
  exerciseDescription,
  setExerciseThumbnail,
  toggleExerciseHidden,
} from '@/app/actions/content';
import { toggleExerciseFavorite } from '@/app/actions/favorite';
import { matchesSearch } from '@/lib/korean';
import { equipmentConditions, equipmentSearchTags, primaryEquipment } from '@/lib/equipment-requirements';
import { FavoriteButton } from '@/components/favorite-button';
import { TRAINING_CATEGORIES } from '@/lib/categories';
import {
  BODY_PARTS,
  DIFFICULTY_LEVELS,
  EXERCISE_EQUIPMENT,
  INTENSITY_NAMES,
  MOVEMENT_PATTERNS,
  formatPrescription,
  type Prescription,
} from '@/lib/exercise-meta';
import { LibraryGroupingPicker, LibraryGroups } from '@/components/library-grouping';
import { videoSourceName, VIDEO_SOURCE_ORDER, type LibraryGrouping } from '@/lib/library-groups';
import { exerciseBrowseKind } from '@/lib/library-browse-classification';
import { CategorySection } from '@/components/category-section';
import { ExerciseHistoryPanel } from '@/components/exercise-history';
import type { ReviewSelection } from '@/lib/exercise-video-review';
import { LibraryVideo } from '@/components/library-video';
import { LibraryTile } from '@/components/exercise-tile';
import { ExerciseBadges } from '@/components/meta-badges';
import { ThumbnailFixer } from '@/components/thumbnail-fixer';
import { MetaFilter, matchesFilter, type FilterState } from '@/components/meta-filter';
import { Button, Card, EmptyState } from '@/components/ui';
import { ConfirmDeleteForm } from '@/components/confirm-delete';
import { ExerciseForm, LoadSemanticsProvider, type ExerciseDraft, type LoadSemanticsAdmin } from './exercise-form';
import { MuscleRow } from '@/components/muscle-chips';
import { PerformMethod } from '@/components/perform-method';

export type ExerciseItem = {
  id: string;
  title: string;
  category: string;
  bodyParts: string[];
  movementPattern?: string | null;
  intensity: string;
  difficulty: string | null;
  equipment: string[];
  /** 키우는 근육 — 암케어 운동에만 있다. 맨 앞이 가장 크게 쓰는 근육. */
  targetMuscles: string[];
  /** 우리 저장소에 올린 영상 경로. 참고 영상이면 없다. */
  videoPath: string | null;
  /** OWN(직접 촬영) / REFERENCE(아직 촬영 전, 유튜브 참고 영상) / RETAKE(한 달 전에 찍어 다시 찍을 우리 영상 — 촬영 전으로 센다) */
  source: 'OWN' | 'REFERENCE' | 'RETAKE';
  /** 참고 영상의 유튜브 영상 ID */
  referenceVideoId: string | null;
  thumbUrl: string | null;
  /** 숨긴 시각. 없으면 보이는 운동. 숨긴 것은 관리자에게만 보인다. */
  hiddenAt: string | null;
  /** 이 운동을 한 기록 수. 관리자가 아니면 0 */
  usedCount: number;
  /** 영상의 가로세로 비율. 없으면 가로(16:9)로 본다. */
  aspectRatio: number | null;
  /** 영상이 없을 때의 인스타그램 참고 영상(lib/mechanics/reference-draft.ts exerciseInstagram). 옛 서버 답에는 칸이 없다 */
  instagram?: { url: string; label: string } | null;
  /** 이 사람이 별을 달아 뒀는가 */
  favorite: boolean;
  /** 덜 추천 · 다시 추천 안 함(UserExercisePref, 2026-11-23). 표시가 없으면 null — 옛 서버 답에는 칸이 없다 */
  pref?: 'less' | 'never' | null;
  /** 이 사람이 운동 중에 이 운동에 남긴 메모(운동마다 하나). 없으면 null */
  note: string | null;
} & Prescription;

const FILTER_GROUPS = [
  { key: 'bodyParts', label: '목표 부위', options: BODY_PARTS },
  { key: 'intensity', label: '강도', options: INTENSITY_NAMES },
  { key: 'equipment', label: '장비', options: EXERCISE_EQUIPMENT },
];

const EXERCISE_GROUPINGS: readonly LibraryGrouping<ExerciseItem>[] = [
  { key: 'kind', label: '운동 종류 · 촬영 대기 포함', values: (ex) => { const kind = exerciseBrowseKind(ex); return kind ? [kind] : []; }, order: TRAINING_CATEGORIES.map(({ name }) => name), missingLabel: '종류 미등록' },
  { key: 'bodyParts', label: '목표 부위', values: (ex) => ex.bodyParts, order: BODY_PARTS },
  { key: 'movement', label: '움직임 유형', values: (ex) => ex.movementPattern ? [ex.movementPattern] : [], order: MOVEMENT_PATTERNS.map(({ name }) => name), missingLabel: '움직임 유형 미등록' },
  { key: 'intensity', label: '강도', values: (ex) => [ex.intensity], order: INTENSITY_NAMES },
  { key: 'difficulty', label: '난이도', values: (ex) => ex.difficulty ? [ex.difficulty] : [], order: DIFFICULTY_LEVELS.map(({ name }) => name) },
  { key: 'equipment', label: '장비', values: equipmentSearchTags, order: EXERCISE_EQUIPMENT },
  { key: 'muscles', label: '목표 근육', values: (ex) => ex.targetMuscles, missingLabel: '목표 근육 미등록' },
  { key: 'source', label: '촬영 상태', values: (ex) => [videoSourceName(ex.source)], order: VIDEO_SOURCE_ORDER },
];

/** 펼쳤을 때 보이는 전체 내용 */
function ExerciseDetail({
  item,
  isAdmin,
  onClose,
  initialDescription,
}: {
  item: ExerciseItem;
  isAdmin: boolean;
  onClose: () => void;
  /** Review mode supplies a fresh server read; ordinary browse keeps lazy cached loading. */
  initialDescription?: string;
}) {
  const [editing, setEditing] = useState(false);

  /*
   * 설명은 펼칠 때 따로 받아온다. 목록에 405개를 다 싣고 있었는데 재보니
   * 231KB 였고, 접힌 카드는 설명을 보여주지도 않는다.
   *
   * null 은 '아직 안 왔다'는 뜻이고, 빈 문자열은 '설명이 없는 운동'이다.
   * 이 둘을 섞으면 안 된다 — 수정 폼이 아직 안 온 것을 빈 것으로 보고
   * 저장하면 멀쩡한 설명이 지워진다. 그래서 오기 전에는 수정을 못 연다.
   */
  const [loadedDescription, setDescription] = useState<string | null>(null);
  const description = initialDescription ?? loadedDescription;
  /* 설명을 못 받았나 — 예전에는 한 번 실패하면 '불러오는 중…'이 영영 남고 수정 단추도 막혔다. 누르면 다시 받는다 */
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  /*
   * 다른 카드를 펼치면 이 조각이 통째로 다시 만들어진다 — 감싸는 div 에
   * key={item.id} 가 붙어 있어서다. 그래서 여기서 description 을 비울 필요가
   * 없다. 비우는 줄을 두었더니 린트가 잡았다: 효과 안에서 곧바로 상태를
   * 바꾸면 그릴 때마다 연쇄로 다시 그린다.
   */
  useEffect(() => {
    if (initialDescription !== undefined) return;
    let alive = true;
    exerciseDescription(item.id).then(
      (text) => {
        if (alive) setDescription(text);
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [item.id, attempt, initialDescription]);

  /* 설명이 아직 없으면 수정 화면으로 넘어가지 않는다 (위 주석 참고) */
  if (editing && description !== null) {
    const draft: ExerciseDraft = {
      id: item.id,
      title: item.title,
      category: item.category,
      description,
      bodyParts: item.bodyParts,
      intensity: item.intensity,
      difficulty: item.difficulty,
      equipment: item.equipment,
      targetMuscles: item.targetMuscles,
      isReference: item.source === 'REFERENCE',
      sets: item.sets,
      reps: item.reps,
      holdSeconds: item.holdSeconds,
      restSeconds: item.restSeconds,
      perSide: item.perSide,
    };
    return (
      <Card className="border-sky-soft/50 bg-sky/[0.03]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-sky">운동 수정</p>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="수정 닫기"
            className="-m-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:text-ink desk:m-0 desk:h-8 desk:w-8"
          >
            <X className="h-5 w-5 desk:h-4 desk:w-4" />
          </button>
        </div>
        {equipmentConditions(item).map((note) => <p key={note} className="mb-3 text-xs leading-relaxed text-muted">이 운동은 스텝박스를 기본으로 안내합니다. {note}</p>)}
        <ExerciseForm
          category={item.category}
          initial={draft}
          onDone={() => setEditing(false)}
        />
      </Card>
    );
  }

  return (
    <Card className="grid gap-5 border-sky-soft/40 md:grid-cols-[minmax(0,420px)_1fr]">
      <LibraryVideo
        path={item.videoPath}
        referenceVideoId={item.referenceVideoId}
        title={item.title}
        thumbUrl={item.thumbUrl}
        aspectRatio={item.aspectRatio}
        isAdmin={isAdmin}
      />

      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-ink">{item.title}</h3>
            {/* 촬영 상황은 관리자에게만 — 쓰는 사람에게는 알릴 일이 아니다(2026-10-04 '앱 안에 머물기') */}
            {isAdmin && item.source === 'REFERENCE' && (
              <span className="rounded-lg bg-warn-bg px-2 py-0.5 text-caption font-semibold text-warn">
                촬영 전 · 참고 영상
              </span>
            )}
            {item.hiddenAt && (
              <span className="rounded-lg border border-line-strong bg-surface-2 px-2 py-0.5 text-caption font-semibold text-muted">
                숨김 · 새 일정에 안 나옴
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  /* 설명이 도착하기 전에 열면 저장할 때 설명이 지워진다 */
                  disabled={description === null}
                  aria-label={`${item.title} 수정`}
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-sky disabled:opacity-40"
                >
                  <Pencil className="h-4 w-4" />
                </button>

                {/*
                  숨기기 — 지우기 대신 먼저 손이 가야 하는 쪽이라 앞에 둔다.
                  숨기면 새 일정에는 안 나오고 지난 기록은 그대로 남는다.
                */}
                <form action={toggleExerciseHidden}>
                  <input type="hidden" name="id" value={item.id} />
                  <button
                    type="submit"
                    aria-label={
                      item.hiddenAt
                        ? `${item.title} 다시 보이기`
                        : `${item.title} 숨기기`
                    }
                    title={
                      item.hiddenAt
                        ? '다시 보이기(새 일정에 다시 나와요)'
                        : '숨기기(새 일정에 안 나오고, 지난 기록은 남아요)'
                    }
                    className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-sky"
                  >
                    {item.hiddenAt ? (
                      <Eye className="h-4 w-4" />
                    ) : (
                      <EyeOff className="h-4 w-4" />
                    )}
                  </button>
                </form>

                <ConfirmDeleteForm
                  action={deleteExercise}
                  hidden={{ id: item.id }}
                  ariaLabel={`${item.title} 삭제`}
                  title="이 운동을 지울까요?"
                  detail={
                    <div className="space-y-2">
                      <p>
                        <strong className="text-ink">{item.title}</strong>
                      </p>
                      {item.usedCount > 0 ? (
                        <p className="text-warn">
                          회원들이 이 운동을 한 기록 <strong>{item.usedCount}건</strong>
                          이 함께 지워져요. 지나간 운동 부하 지수도 다시 계산돼서,
                          회원이 어제와 다른 숫자를 보게 돼요.
                        </p>
                      ) : (
                        <p className="text-muted">
                          아직 아무도 이 운동을 하지 않았어요.
                        </p>
                      )}
                      <p className="text-muted">
                        되돌릴 수 없어요. 새 일정에만 안 나오게 하려면 옆의 숨기기를
                        쓰세요. 지난 기록은 그대로 남아요.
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

        <ExerciseBadges
          bodyParts={item.bodyParts}
          intensity={item.intensity}
          difficulty={item.difficulty}
          equipment={primaryEquipment(item)}
        />
        {equipmentConditions(item).map((note) => <p key={note} className="text-sm leading-relaxed text-muted">대체 장비: {note}</p>)}

        {/*
          암케어 운동이 키우는 근육 — 부위별 보강과 같은 말로. 누르면 3D 그림·설명 창
          (page.tsx 의 ArmcareInfoProvider, app/(app)/training/armcare-info.tsx)
        */}
        <MuscleRow muscles={item.targetMuscles} />

        {formatPrescription(item) && (
          <p className="text-sm font-semibold text-ink">{formatPrescription(item)}</p>
        )}

        <div className="text-sm leading-relaxed text-muted">
          {(description != null ? <PerformMethod text={description} referenceLink /> : null) ??
            (failed ? (
              <span>
                설명을 불러오지 못했어요.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setFailed(false);
                    setAttempt((n) => n + 1);
                  }}
                  className="font-semibold text-sky-strong"
                >
                  다시 불러오기
                </button>
              </span>
            ) : (
              <span className="opacity-50">설명을 불러오는 중…</span>
            ))}
        </div>

        {/*
          내 메모 — 운동 중에 이 운동에 남긴 것(운동마다 하나). 쓰고 고치는
          곳은 운동 화면의 운동 이름 아래다(app/(session)/workout/run/exercise-note.tsx).
        */}
        {item.note && (
          <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-3">
            <p className="flex items-center gap-1.5 text-caption font-semibold text-muted">
              <NotebookPen aria-hidden className="h-3.5 w-3.5" />내 메모
            </p>
            <p className="mt-1 whitespace-pre-wrap break-keep text-sm leading-relaxed text-ink">
              {item.note}
            </p>
          </div>
        )}

        {/* 업로드할 때 캡처가 실패한 영상은 여기서 이미지만 다시 만들 수 있다. */}
        {isAdmin && !item.thumbUrl && item.videoPath && (
          <div className="border-t border-line pt-4">
            <p className="mb-2 text-xs text-muted">
              이 영상은 미리보기 이미지가 없어요.
            </p>
            <ThumbnailFixer
              itemId={item.id}
              videoPath={item.videoPath}
              onSave={(fd) => setExerciseThumbnail(undefined, fd)}
            />
          </div>
        )}

        {/*
          별을 다는 자리. 앱이 짜 준 일정을 고칠 때 445개에서 이 운동을 다시
          찾는 것이 일이라, 여기서 담아 두면 '운동 추가' 창 맨 위에 모인다.
        */}
        <FavoriteButton
          className="pt-1"
          variant="full"
          favorite={item.favorite}
          label={item.title}
          onToggle={() => toggleExerciseFavorite(item.id)}
        />

        {/*
          내 기록 — 이 운동을 언제 얼마나 했는지와 흐름. 운동 화면의 [내 기록]과
          같은 것이다(components/exercise-history.tsx). 펼칠 때 받아 온다.
          메모는 바로 위에 있으므로 여기서는 다시 싣지 않는다.
        */}
        <div className="border-t border-line pt-4">
          <p className="mb-3 text-sm font-bold text-ink">내 기록</p>
          <ExerciseHistoryPanel exerciseId={item.id} />
        </div>
      </div>
    </Card>
  );
}

/**
 * 목록은 작은 카드로 촘촘히 깔고, 고른 하나만 그 자리에서 넓게 펼친다.
 * 영상이 수십 개여도 스크롤이 길어지지 않는다.
 */
function ExerciseGrid({ items, isAdmin }: { items: ExerciseItem[]; isAdmin: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-2 gap-block sm:grid-cols-3 lg:grid-cols-4">
      {items.map((item) =>
        openId === item.id ? (
          <div key={item.id} className="col-span-full">
            <ExerciseDetail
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

/** 워밍업 칸의 루틴 폴더 — 공통 운동 + 그날 운동, 차례대로(page.tsx) */
export type WarmupFolder = {
  kind: string;
  name: string;
  description: string;
  exerciseIds: string[];
};

/** 루틴 폴더 하나 — 누르면 펼쳐져 루틴 차례대로 운동이 나온다 */
function WarmupFolderRow({
  folder,
  items,
  isAdmin,
}: {
  folder: WarmupFolder;
  items: ExerciseItem[];
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="overflow-hidden rounded-xl bg-surface-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <Folder aria-hidden className="h-5 w-5 shrink-0 text-sky" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{folder.name}</span>
          {folder.description && (
            <span className="mt-0.5 block truncate text-xs text-muted">{folder.description}</span>
          )}
        </span>
        <span className="shrink-0 text-xs text-muted">{items.length}개</span>
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div className="p-4 pt-1">
          <ExerciseGrid items={items} isAdmin={isAdmin} />
        </div>
      )}
    </section>
  );
}

type TrainingClientProps = {
  exercises: ExerciseItem[];
  isAdmin: boolean;
  warmupFolders?: WarmupFolder[];
  reviewSelection?: ReviewSelection<ExerciseItem> & { description?: string };
  /** EX-LOAD01 R1-04 — 관리자 뜻 설정(스위치 · 저장값). 관리자에게만 page.tsx 가 넘긴다 — 등록 · 수정 폼이 읽는다(exercise-form.tsx) */
  loadSemantics?: LoadSemanticsAdmin;
};

export function TrainingClient(props: TrainingClientProps) {
  return (
    <LoadSemanticsProvider value={props.loadSemantics}>
      <TrainingClientView {...props} />
    </LoadSemanticsProvider>
  );
}

/** Optional focused launch uses the existing authorized detail/player, not a second review system. */
function TrainingClientView(props: TrainingClientProps) {
  const [closed, setClosed] = useState(false);
  const selected = props.reviewSelection;
  if (closed || !selected || selected.status === 'none') return <TrainingBrowse {...props} />;
  if (selected.item) return <div data-library-review="exercise"><ExerciseDetail key={selected.item.id} item={selected.item} initialDescription={selected.description} isAdmin={props.isAdmin} onClose={() => setClosed(true)} /></div>;
  return <EmptyState title={selected.status === 'ambiguous' ? '같은 영상을 쓰는 운동이 여러 개예요' : '요청한 운동을 찾지 못했어요'} description="운동 목록에서 확인할 항목을 직접 선택해 주세요. 다른 영상으로 자동 이동하지 않아요." action={<Button variant="secondary" onClick={() => setClosed(true)}>운동 목록 보기</Button>} />;
}

function TrainingBrowse({
  exercises,
  isAdmin,
  warmupFolders = [],
}: {
  exercises: ExerciseItem[];
  isAdmin: boolean;
  warmupFolders?: WarmupFolder[];
}) {
  const [filter, setFilter] = useState<FilterState>({});
  const [groupBy, setGroupBy] = useState('default');
  const grouping = EXERCISE_GROUPINGS.find(({ key }) => key === groupBy);
  /*
   * 직접 촬영한 것만 / 참고 영상만 골라 보기.
   *
   * 촬영 전 운동을 참고 영상으로 미리 등록해 두었기 때문에, 둘이 섞이면
   * 무엇이 남았는지 알 수 없다. 조건 고르기(MetaFilter)는 부위·강도·장비를
   * 다루는 곳이라, 성격이 다른 이 항목은 따로 둔다.
   */
  const [sourceView, setSourceView] = useState<'ALL' | 'OWN' | 'REFERENCE'>('ALL');
  /** 별을 달아 둔 것만 볼지. 촬영 여부와 겹쳐 쓸 수 있게 따로 둔다. */
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  /*
   * 이름으로 찾기.
   *
   * 434개를 부위·강도·장비로만 좁히려니, 이름을 아는 운동 하나를 찾는 데도
   * 조건을 몇 번씩 골라야 했다. 일정에 운동을 더할 때 쓰는 창에는 이미 있는
   * 것이라, 여기도 같은 자리에 같은 모양으로 둔다.
   *
   * 띄어쓰기는 무시한다 — '덤벨프레스'로 쳐도 '덤벨 프레스'가 나온다.
   */
  const [query, setQuery] = useState('');

  const visible = useMemo(
    () =>
      exercises.filter(
        (ex) =>
          (sourceView === 'ALL' ||
            (sourceView === 'OWN' ? ex.source === 'OWN' : ex.source !== 'OWN')) &&
          (!onlyFavorites || ex.favorite) &&
          (matchesSearch(ex.title, query) || matchesSearch(ex.category, query))
      ),
    [exercises, sourceView, onlyFavorites, query]
  );

  const favoriteCount = useMemo(
    () => exercises.filter((ex) => ex.favorite).length,
    [exercises]
  );

  const ownCount = useMemo(
    () => exercises.filter((ex) => ex.source === 'OWN').length,
    [exercises]
  );
  const referenceCount = exercises.length - ownCount;

  const filtering =
    Object.values(filter).some((v) => v.length > 0) ||
    onlyFavorites ||
    query.trim() !== '';

  const matched = useMemo(
    () =>
      visible.filter((ex) =>
        matchesFilter(filter, {
          bodyParts: ex.bodyParts,
          // 강도는 하나뿐이지만 검사 방식을 맞추려 배열로 넘긴다.
          intensity: [ex.intensity],
          equipment: equipmentSearchTags(ex),
        })
      ),
    [visible, filter]
  );

  const byCategory = useMemo(
    () =>
      visible.reduce<Record<string, ExerciseItem[]>>((acc, ex) => {
        (acc[ex.category] ??= []).push(ex);
        return acc;
      }, {}),
    [visible]
  );

  return (
    <div className="space-y-6">
      <LibraryGroupingPicker choices={EXERCISE_GROUPINGS} defaultLabel="운동 분류" value={groupBy} onChange={setGroupBy} />
      {/* 이름으로 찾기 — 조건 고르기보다 위에 둔다. 이름을 알면 이쪽이 빠르다. */}
      {/* 휴대폰은 아이폰 찾기 칸(회색 면 · 테두리 없이), PC 는 예전 카드 */}
      <label className="flex h-11 items-center gap-2 rounded-xl bg-ink/8 px-3 desk:h-auto desk:rounded-2xl desk:border desk:border-line desk:bg-surface desk:px-(--block-pad) desk:py-3">
        <Search aria-hidden className="h-4 w-4 shrink-0 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="운동 이름으로 찾기"
          aria-label="운동 이름으로 찾기"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="찾기 지우기"
            className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink desk:mr-0 desk:h-auto desk:w-auto desk:rounded desk:p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </label>

      {/*
        즐겨찾기만 보기.
        일정을 고칠 때 445개를 다시 훑지 않아도 되게 하려고 둔다.
      */}
      {/* 휴대폰은 [★ 즐겨찾기]를 [필터] 옆에 둔다(MetaFilter 의 leading) — 여기 카드는 PC 에서만 */}
      {exercises.length > 0 && (
        <div className="hidden flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-(--block-pad) py-3 desk:flex">
          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            aria-pressed={onlyFavorites}
            disabled={favoriteCount === 0}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              onlyFavorites
                ? 'border-sky bg-sky-tint text-sky-strong'
                : 'border-line-strong bg-surface-2 text-muted enabled:hover:border-sky enabled:hover:text-sky'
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
              ? '운동을 열고 별을 달아두면 여기서 모아 볼 수 있어요'
              : '오늘 일정에 운동을 더할 때 이 목록에서 바로 담을 수 있어요'}
          </span>
        </div>
      )}

      {/* 촬영이 어디까지 됐는지 — 관리자에게, 참고 영상이 하나라도 있을 때만 보여준다 */}
      {isAdmin && referenceCount > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface p-(--block-pad)">
          <span className="text-sm text-muted">
            직접 촬영 <strong className="text-ink">{ownCount}</strong>개 · 촬영 전{' '}
            <strong className="text-warn">{referenceCount}</strong>개
          </span>
          <span className="ml-auto flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', '전체'],
                ['OWN', '직접 촬영'],
                ['REFERENCE', '촬영 전'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceView(key)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sourceView === key
                    ? 'border-sky bg-sky-tint text-sky-strong'
                    : 'border-line text-muted hover:border-sky-soft'
                }`}
              >
                {label}
              </button>
            ))}
          </span>
        </div>
      )}

      {/* 영상이 하나도 없으면 조건 고르기가 의미 없다. */}
      {visible.length > 0 && (
        <MetaFilter
          groups={FILTER_GROUPS}
          value={filter}
          onChange={setFilter}
          total={visible.length}
          matched={matched.length}
          leading={
            favoriteCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                aria-pressed={onlyFavorites}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                  onlyFavorites ? 'bg-sky text-white' : 'bg-ink/6 text-ink'
                }`}
              >
                <Star
                  aria-hidden
                  className="h-4 w-4"
                  fill={onlyFavorites ? 'currentColor' : 'none'}
                />
                즐겨찾기
                <span className="tabular-nums">{favoriteCount}</span>
              </button>
            )
          }
        />
      )}

      {filtering || grouping ? (
        // 고른 묶음 기준을 검색·필터 결과에도 적용한다.
        matched.length > 0 ? (
          grouping ? (
            <LibraryGroups items={matched} grouping={grouping} renderItems={(items) => <ExerciseGrid items={items} isAdmin={isAdmin} />} />
          ) : <ExerciseGrid items={matched} isAdmin={isAdmin} />
        ) : (
          <EmptyState
            title="조건에 맞는 운동이 없어요"
            description="고른 조건을 하나씩 줄이면 더 많은 운동이 나와요."
            action={
              <Button
                variant="secondary"
                className="mt-2"
                onClick={() => {
                  setFilter({});
                  setOnlyFavorites(false);
                  /* 찾는 말도 — 남기면 여전히 조건이 걸린 채 빈 화면이 그대로였다 */
                  setQuery('');
                }}
              >
                조건 모두 지우기
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {TRAINING_CATEGORIES.map((category) => {
            const items = byCategory[category.name] ?? [];
            if (category.name === '워밍업' && warmupFolders.length > 0) {
              const byId = new Map(visible.map((ex) => [ex.id, ex]));
              const folders = warmupFolders.map((f) => ({
                folder: f,
                items: f.exerciseIds.flatMap((id) => byId.get(id) ?? []),
              }));
              const inFolder = new Set(warmupFolders.flatMap((f) => f.exerciseIds));
              /* 루틴에 안 담긴 워밍업 영상 — 폴더 밑에 그대로 */
              const loose = items.filter((ex) => !inFolder.has(ex.id));
              return (
                <CategorySection
                  key={category.name}
                  name={category.name}
                  count={new Set([...inFolder].filter((id) => byId.has(id))).size + loose.length}
                  defaultOpen
                  isAdmin={isAdmin}
                  form={<ExerciseForm category={category.name} />}
                >
                  <div className="space-y-2">
                    {folders.map(({ folder, items: fx }) => (
                      <WarmupFolderRow key={folder.kind} folder={folder} items={fx} isAdmin={isAdmin} />
                    ))}
                  </div>
                  {loose.length > 0 && (
                    <div className="mt-6">
                      <ExerciseGrid items={loose} isAdmin={isAdmin} />
                    </div>
                  )}
                </CategorySection>
              );
            }

            return (
              <CategorySection
                key={category.name}
                name={category.name}
                count={items.length}
                defaultOpen={items.length > 0}
                isAdmin={isAdmin}
                form={<ExerciseForm category={category.name} />}
              >
                {items.length === 0 ? (
                  <p className="rounded-xl empty-well px-5 py-10 text-center text-sm text-muted">
                    {isAdmin
                      ? '"영상 추가"를 눌러 이 파트의 첫 영상을 등록해보세요.'
                      : '아직 등록된 영상이 없어요.'}
                  </p>
                ) : (
                  <ExerciseGrid items={items} isAdmin={isAdmin} />
                )}
              </CategorySection>
            );
          })}
        </div>
      )}
    </div>
  );
}
