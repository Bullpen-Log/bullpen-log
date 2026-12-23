import { exerciseCopy } from '~/library/exercise-copy';
import { InstructionText } from '~/shell/instruction-text';
import { Icon } from '~/shell/icon';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { formatPrescription } from '@/lib/exercise-meta';
import { nativeVideoStageHeight } from '@/lib/exercise-video-state';
import { equipmentConditions, equipmentSummary } from '@/lib/equipment-requirements';
import { rpc } from '~/lib/rpc';
import { TYPE, type Palette } from '~/lib/ui';
import { useWeightUnit } from '~/lib/weight-unit';
import { ExerciseVideo, NoteBox } from '~/workout/parts';
import { Thumb } from '~/lib/thumb';
import { Segmented } from '~/shell/heading';
import { shortCategory } from './browse';
import { HistoryPanel } from '~/training/history';
import { s } from '~/training/screen';
import { Press } from '~/shell/press';
import { ExerciseMedia } from '~/armcare/parts';
import type { Exercise } from './parts';
import { applyMethod, exerciseOverlay } from '@/lib/mechanics/drill-selector';

/**
 * 운동 상세에 어디서 왔나 — 운동 진행에서 왔으면 그 판 · 그때 배정된 구성(라이브러리 기본값으로 덮지 않는다).
 * 워밍업 루틴에서 왔으면 그 루틴 · 구간 · 루틴에만 적은 안내(note) — 세션 배정처럼 꾸미지 않고 따로 든다(2026-10-31 워밍업 시안 02).
 */
export type DetailEntry = {
  sessionId: string | null;
  today: string | null;
  routine?: { kind: string; name: string; section: 'common' | 'extra'; note: string | null } | null;
  /** 암케어 루틴 만들기(edit) · 운동 추가(pick)에서 열람 — 그 초안의 세트(pick 이면 담을 때의 기본 세트). 세션 칸에 넣지 않는다 */
  builder?: { from: 'edit' | 'pick'; name: string; sets: number } | null;
};

/**
 * 운동 영상 상세 본문(2026-10-31 시안 02) — 이름 · 분류/장비 → 영상(누르기 전에는 미리보기만) → [운동 방법 | 내 기록].
 * 운동 방법: 배정된 수행량이 있으면 표시하고, 수행 방법과 내 메모를 이어서 보여 준다.
 * 내 기록은 탭을 처음 열 때 받는다. 영상은 탭 위에 있어 탭 · 별 · 메모가 바뀌어도 재생기가 그대로다.
 */
export function ExerciseDetail({ item, entry, c }: { item: Exercise; entry: DetailEntry; c: Palette }) {
  const unit = useWeightUnit();
  const [tab, setTab] = useState<'how' | 'history'>('how');
  /* 내 기록은 처음 열 때 붙이고, 그 뒤로는 탭을 오가도 다시 받지 않게 둔다 */
  const [historyOpened, setHistoryOpened] = useState(false);
  const meta = [shortCategory(item.category), equipmentSummary(item)].filter(Boolean).join(' · ');
  const base = formatPrescription(item);
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text selectable accessibilityRole="header" style={[st.name, { color: c.ink }]}>
          {item.title}
        </Text>
        {meta ? <Text style={[s.small, { color: c.muted }]}>{meta}</Text> : null}
        {equipmentConditions(item).map((note) => <Text key={note} style={[s.small, { color: c.muted }]}>{note}</Text>)}
      </View>
      <DetailMedia key={item.id} item={item} c={c} />
      <Segmented
        label="운동 상세 보기"
        options={[
          { value: 'how', label: '운동 방법' },
          { value: 'history', label: '내 기록' },
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          if (v === 'history') setHistoryOpened(true);
        }}
      />
      <View style={{ gap: 20, display: tab === 'how' ? 'flex' : 'none' }}>
        {/* 오늘 구성(운동 진행에서 옴) — 그 판에 배정 · 교체된 그대로. 기본 수행량은 라이브러리 값이라 출처를 따로 적는다 */}
        {entry.builder || entry.routine || entry.today ? (
        <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float, gap: 6 }]}>
          {entry.builder ? (
            <>
              <Text style={[s.smallBold, { color: c.link }]}>
                {entry.builder.name} · {entry.builder.from === 'edit' ? `지금 ${entry.builder.sets}세트로 담음` : `담으면 기본 ${entry.builder.sets}세트`}
              </Text>
              <Text style={[s.bodyBold, { color: c.ink }]}>{base?.replace(/^\d+세트 × /, '') ?? '기본 운동량이 정해져 있지 않아요'}</Text>
              <Text style={[s.small, { color: c.muted }]}>세트당 운동량</Text>
            </>
          ) : entry.routine ? (
            <>
              <Text style={[s.smallBold, { color: c.link }]}>
                {entry.routine.name} · {entry.routine.section === 'common' ? '공통 구간' : '추가 운동'}
              </Text>
              <Text style={[s.bodyBold, { color: c.ink }]}>{entry.routine.note ?? base ?? '기본 운동량이 정해져 있지 않아요'}</Text>
              <Text style={[s.small, { color: c.muted }]}>
                {entry.routine.note ? `운동별 기본값 · ${base ?? '미설정'}` : '이 루틴은 운동별 기본 운동량을 적용해요.'}
              </Text>
            </>
          ) : entry.today ? (
            <>
              <Text style={[s.smallBold, { color: c.link }]}>오늘 구성 · 지금 하는 운동에 배정된 양</Text>
              <Text style={[s.bodyBold, { color: c.ink }]}>{entry.today}</Text>
              <Text style={[s.small, { color: c.muted }]}>기본 운동량 · {base ?? '미설정'}</Text>
            </>
          ) : null}
        </View>
        ) : null}
        <Description id={item.id} c={c} />
        {/* 내 메모 — 운동마다 하나, 운동 진행 화면과 같은 상자 · 같은 값(~/library/sync) */}
        <NoteBox exerciseId={item.id} note={item.note} c={c} />
      </View>
      {historyOpened ? (
        <View style={{ display: tab === 'history' ? 'flex' : 'none' }}>
          <HistoryPanel exerciseId={item.id} excludeSessionId={entry.sessionId ?? undefined} unit={unit} c={c} hideNote recentFirst />
        </View>
      ) : null}
    </View>
  );
}

/** 설명 — 열 때 받는다. 받는 중 · 못 받음(다시 받기) · 적힌 설명 없음을 가른다. 운동이 바뀌면 앞 운동의 답은 버린다 */
function Description({ id, c }: { id: string; c: Palette }) {
  /* 같은 영상을 쓰는 드릴과 함께 승인된 수행 방법(MECH 6ce496fc59 · 63) — 방법 칸만 바꾼다 */
  const method = exerciseOverlay(id);
  const [got, setGot] = useState<{ id: string; tries: number; text: string | null; failed: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    rpc<string | null>('content.exerciseDescription', id).then(
      (text) => alive && setGot({ id, tries, text, failed: text == null }),
      () => alive && setGot({ id, tries, text: null, failed: true })
    );
    return () => {
      alive = false;
    };
  }, [id, tries]);
  const now = got?.id === id && got.tries === tries ? got : null;
  return (
    <View style={{ gap: 8 }}>
      {!now ? (
        <Text style={[s.small, { color: c.muted }]}>설명을 불러오는 중…</Text>
      ) : now.failed ? (
        <Press accessibilityRole="button" onPress={() => setTries((n) => n + 1)} style={s.textBtn}>
          <Text style={[s.small, { color: c.muted }]}>
            설명을 불러오지 못했어요. <Text style={{ color: c.link, fontWeight: '700' }}>다시 불러오기</Text>
          </Text>
        </Press>
      ) : now.text || method?.steps ? (
        <InstructionText key={id} text={method?.steps ? applyMethod(exerciseCopy(id, now.text ?? ''), method.steps, method.side) : exerciseCopy(id, now.text ?? '')} c={c} folded />
      ) : (
        <Text style={[s.small, { color: c.muted }]}>아직 운동 설명이 없어요.</Text>
      )}
    </View>
  );
}

/**
 * 시범 영상 자리 — 상세를 열면 공통 재생기를 붙여 자동 재생한다. 높이는 휴대폰 218 · 넓은 화면 320, 원래 비율 그대로 다 보이게.
 * 영상 경로도 참고 영상도 없으면 '영상 준비 중'(분류가 나중에 촬영이어도 영상이 있으면 튼다).
 */
type MediaItem = Pick<Exercise, 'title' | 'videoPath' | 'referenceVideoId' | 'thumbUrl' | 'aspectRatio' | 'instagram'>;
export function DetailMedia({ item, hold = false, c }: {
  item: MediaItem;
  /** 화면이 움직이는 동안 — 재생기를 붙이면 화면이 0.2초 멈춰(시뮬레이터 key4) 같은 높이의 빈 칸으로 기다린다 */
  hold?: boolean;
  c: Palette;
}) {
  const { width, height: windowHeight } = useWindowDimensions();
  const height = width >= 700 ? 320 : 218;
  const hasVideo = Boolean(item.videoPath || item.referenceVideoId);
  if (hasVideo && hold)
    return (
      <View accessibilityLabel="영상을 불러오는 중" style={[st.media, { height: nativeVideoStageHeight(width - 32, windowHeight, item.aspectRatio, height), backgroundColor: '#000' }]}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  if (hasVideo) return <ExerciseVideo path={item.videoPath} referenceVideoId={item.referenceVideoId} aspectRatio={item.aspectRatio} height={height} />;
  /* 아직 찍기 전 · 인스타그램 참고 영상만 있는 운동(2026-12-09) — 인스타그램을 연다 */
  if (item.instagram) return <ExerciseMedia path={null} referenceVideoId={null} thumbUrl={null} aspectRatio={null} instagram={item.instagram} compact c={c} />;
  const thumb = item.thumbUrl ? <Thumb uri={item.thumbUrl} style={StyleSheet.absoluteFill} contentFit="contain" /> : null;
  if (!hasVideo)
    return (
      <View style={[st.media, { height, backgroundColor: c.chip }]}>
        {thumb ? <View style={[StyleSheet.absoluteFill, { opacity: 0.2 }]}>{thumb}</View> : null}
        <View style={st.mediaNote}>
          <Icon name="film" size={20} color={c.muted} />
          <Text style={[s.smallBold, { color: c.ink }]}>영상 준비 중</Text>
          <Text style={[s.small, { color: c.muted, textAlign: 'center' }]}>아직 영상이 없어요. 아래에서 운동 방법을 확인해 주세요.</Text>
        </View>
      </View>
    );
  return null;
}

const st = StyleSheet.create({
  name: TYPE.hero,
  media: { width: '100%', borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  mediaNote: { alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  noThumb: { position: 'absolute', bottom: 12 },
  mediaPlay: { position: 'absolute', width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', paddingLeft: 3 },
});

