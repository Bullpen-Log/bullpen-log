import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createDocument, startPairAtBeginning, type ComparisonDocument, type NewSource } from '~/compare/doc';
import { toggleVideoSlot, type VideoSlots } from '~/compare/session-draft';
import { compareStorage, useCompareStore } from '~/compare/store';
import { ChoiceMenuHost } from '~/compare/ui/choice-menu';
import { CompareSessions } from '~/compare/ui/session-list';
import { CompareSessionPicker } from '~/compare/ui/session-picker';
import { sourceFromItem, Workbench } from '~/compare/ui/workbench';
import { pageSlice, pageText, perPage } from '~/compare/workspace-layout';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { DOCK } from '~/coach/dock-model';
import { useCoachDockSlot } from '~/coach/dock-store';
import { dateKeyOf } from '~/pitch/api';
import { useAllLogs } from '~/pitch/store';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useMyVideos } from '~/videos/store';

/**
 * 투구 영상 비교 · 분석(2026-11-02 — 설계 docs/designs/sinker-pitch-video-workbench-plan.md, 계약 R01~R42).
 *
 * 들어오는 길:
 * - 투구 탭 내 영상의 '비교'(?new=1&pick=1&scope=pitch) — 소개를 거치지 않고 A · B 고르기부터. 그만두거나 비교를 닫으면 보던 목록으로.
 *   scope=pitch 면 고르는 목록이 투구 촬영본만이고, 홈에서 연 내 영상의 조건을 쓰지 않는다.
 * - 홈 · 투구 탭 '영상 비교'(?new=1) — 메인(위 소개 카드 + 비교 시작, 밑 비교 기록). 기록을 열거나 영상 두 개를 골라 새 비교를 만든다.
 * - 최근 비교(?doc=) — 저장한 그대로(멈춘 채, 기준 · 속도 · 그림 · 자리).
 * - 내 영상 상세(?a=&src=my-videos) — B 고르기부터. 뒤로는 상세로.
 * - 투구 기록 2분할(?a=&b=) — 시작점부터 비교. 뒤로는 그 목록으로.
 * - 인자 없음(메카닉 화면) — 기록 영상 둘을 고르는 목록 → 바로 비교.
 * 모든 길이 같은 비교 엔진(compare/ui/workbench.tsx)을 쓴다. 이 화면 주소는 /pitch/* 라 출시 전 베타 정책이 정한 대로 열리고 잠긴다.
 */
export default function PitchCompareScreen() {
  const { owner } = useCompareStore();
  return <ChoiceMenuHost><CompareRoute key={owner ?? ''} owner={owner} /></ChoiceMenuHost>;
}

function newComparison(owner: string, sources: NewSource[]) {
  return startPairAtBeginning(createDocument(owner, sources, new Date().toISOString()));
}

function CompareRoute({ owner }: { owner: string | null }) {
  const params = useLocalSearchParams<{ a?: string; al?: string; b?: string; bl?: string; src?: string; doc?: string; new?: string; pick?: string; scope?: string }>();
  const { items } = useMyVideos();
  const [made, setMade] = useState<ComparisonDocument | null>(null);
  const direct = params.new != null && params.pick === '1';
  const pitchOnly = params.scope === 'pitch';
  const [creating, setCreating] = useState(direct);
  /* 주소로 영상이 정해져 온 길(내 영상 · 2분할) — 처음 그릴 때 한 번 문서를 만든다 */
  const [fromParams] = useState<ComparisonDocument | null>(() => {
    if (!params.a) return null;
    const it = (p: string) => items?.find((v) => v.path === p) ?? null;
    const srcs: NewSource[] = [sourceFromItem(it(params.a), params.a, params.al ?? null)];
    if (params.b) srcs.push(sourceFromItem(it(params.b), params.b, params.bl ?? null));
    return newComparison(owner ?? '', srcs);
  });

  if (params.doc) return <DocLoader key={params.doc} id={params.doc} owner={owner} pitchOnly={pitchOnly} />;
  if (made) return <Workbench key={made.id} initial={made} start="compare" onExit={direct ? () => router.back() : () => setMade(null)} exitIsBack={direct} pitchOnly={pitchOnly} fromList={direct} />;
  if (fromParams) return <Workbench pitchOnly={pitchOnly} fromList={pitchOnly} initial={fromParams} start={params.b ? 'compare' : 'pick'} onExit={() => router.back()} exitIsBack />;
  if (params.new) {
    if (owner && creating) {
      return <CompareSessionPicker owner={owner} pitchOnly={pitchOnly} direct={direct}
        onBack={direct ? () => router.back() : () => setCreating(false)}
        onCreated={doc => { setCreating(false); setMade(doc); }} />;
    }
    if (direct) return <Waiting text="로그인을 확인하는 중" />;
    return <CompareSessions onNew={() => setCreating(true)} onBack={() => router.back()}
      onOpen={id => router.push({ pathname: '/pitch/compare' as Href as never, params: { doc: id, src: params.src ?? 'pitch', ...(pitchOnly ? { scope: 'pitch' } : {}) } })} />;
  }
  return (
    <LogPicker
      onPick={(a, b) => setMade(newComparison(owner ?? '', [a, b].map(video => ({
        ...sourceFromItem(null, video.path, video.label), origin: 'log' as const,
      }))))}
    />
  );
}

/** 계정을 확인하는 동안 — 뒤로는 온 곳으로 */
function Waiting({ text }: { text: string }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top + 4 }}>
      <View style={st.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="뒤로" onPress={() => router.back()} hitSlop={6} style={st.barButton}>
          <Icon name="back" size={22} color={c.link} />
        </Pressable>
      </View>
      <View style={st.center}>
        <ActivityIndicator />
        <Text style={[TYPE.sub, { color: c.muted }]}>{text}</Text>
      </View>
    </View>
  );
}

/** 저장한 비교 열기 — 다른 계정 · 새 판 · 깨진 문서는 고치지 않고 까닭을 보인다 */
function DocLoader({ id, owner, pitchOnly }: { id: string; owner: string | null; pitchOnly: boolean }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [r, setR] = useState<{ doc: ComparisonDocument } | { error: string } | null>(null);
  useEffect(() => {
    const st = compareStorage();
    if (!owner || !st) return;
    let alive = true;
    void st.load(id).then((x) => {
      if (!alive) return;
      if (x.ok) setR({ doc: x.doc });
      else
        setR({
          error:
            x.reason === 'missing'
              ? '이 비교를 이 기기에서 찾지 못했어요. 지웠거나 다른 기기에서 만든 비교예요.'
              : x.reason === 'owner'
                ? '다른 계정의 비교라 열 수 없어요.'
                : x.reason === 'newer'
                  ? '새 버전 앱에서 저장한 비교예요. 앱을 업데이트하면 열려요.'
                  : '비교 파일이 깨져 열지 못했어요.',
        });
    }, () => {
      if (alive) setR({ error: '비교를 열지 못했어요. 목록에서 다시 시도해 주세요.' });
    });
    return () => {
      alive = false;
    };
  }, [id, owner]);
  if (r && 'doc' in r) return <Workbench initial={r.doc} start="compare" onExit={() => router.back()} exitIsBack pitchOnly={pitchOnly} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top + 4 }}>
      <View style={st.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="뒤로" onPress={() => router.back()} hitSlop={6} style={st.barButton}>
          <Icon name="back" size={22} color={c.link} />
        </Pressable>
      </View>
      <View style={st.center}>
        {r && 'error' in r ? (
          <Text maxFontSizeMultiplier={1.6} style={[TYPE.body, { color: c.ink, textAlign: 'center' }]}>
            {r.error}
          </Text>
        ) : (
          <>
            <ActivityIndicator />
            <Text style={[TYPE.sub, { color: c.muted }]}>{owner ? '비교를 여는 중' : '로그인을 확인하는 중'}</Text>
          </>
        )}
      </View>
    </View>
  );
}

/**
 * 인자 없이 들어왔을 때(메카닉 화면의 '2분할 비교') — 예전처럼 투구 기록 영상 둘을 고른다. 고르면 시작점부터 비교.
 */
type LogPick = { key: string; path: string; label: string };
function LogPicker({ onPick }: { onPick: (a: LogPick, b: LogPick) => void }) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const all = useAllLogs(true);
  const [picked, setPicked] = useState<VideoSlots<LogPick>>([null, null]);
  const [a, b] = picked;
  const full = !!a && !!b;
  const count = Number(!!a) + Number(!!b);
  const videos = useMemo(
    () =>
      [...(all.logs ?? [])]
        .reverse()
        .flatMap((l) =>
          l.videoPaths.map((path, i) => ({
            key: `${l.id}:${i}`,
            path,
            label: `${Number(dateKeyOf(l.date).slice(5, 7))}/${Number(dateKeyOf(l.date).slice(8))} ${l.sessionType}${l.videoPaths.length > 1 ? ` · 영상 ${i + 1}` : ''}`,
          }))
        ),
    [all.logs]
  );
  const toggle = (v: LogPick) => setPicked(p => toggleVideoSlot(p, v));
  /* 굴리지 않고 쪽으로(받은 높이에 들어가는 줄 수) — 고른 것은 쪽을 넘겨도 남는다 */
  const { fontScale } = useWindowDimensions();
  const rowH = Math.max(52, Math.ceil(24 * Math.min(fontScale, 1.6) + 20));
  const [listH, setListH] = useState(0);
  const [page, setPage] = useState(0);
  const view = pageSlice(videos, perPage(listH, rowH, 8), page);
  /* AI 코치 하단 버튼 칸(2026-12-06 → 12-07 R3 오른쪽) — 만들기 단추 오른쪽에 52pt 를 비워 그 칸에 선다 */
  const { width: logW } = useWindowDimensions();
  const dockReserve = useCoachDockSlot({ left: logW - 16 - DOCK.button, bottom: inset.bottom + 12 });

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <View style={[st.bar, { paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="뒤로" onPress={() => router.back()} hitSlop={6} style={st.barButton}>
          <Icon name="back" size={22} color={c.link} />
        </Pressable>
        <View style={st.barMid} accessible accessibilityRole="header">
          <Text numberOfLines={1} maxFontSizeMultiplier={1.6} style={[st.barTitle, { color: c.ink }]}>
            2분할 비교
          </Text>
        </View>
      </View>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
        <Text style={[TYPE.body, { color: c.muted }]}>견줄 영상 둘을 골라 주세요.</Text>
        <View style={{ flex: 1, minHeight: 0, gap: 8 }} onLayout={(e) => setListH(Math.round(e.nativeEvent.layout.height))}>
          {!all.logs ? <ActivityIndicator style={{ marginTop: 24 }} /> : null}
          {all.logs && videos.length === 0 ? <Text style={[TYPE.body, { color: c.muted, paddingVertical: 24, textAlign: 'center' }]}>영상이 붙은 기록이 없어요.</Text> : null}
          {listH > 0
            ? view.items.map((v) => {
                const n = picked.findIndex((x) => x?.key === v.key);
                const disabled = full && n < 0;
                return (
                  <Press
                    select
                    selected={n >= 0}
                    key={v.key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: n >= 0, disabled }}
                    disabled={disabled}
                    onPress={() => toggle(v)}
                    style={[st.logRow, { minHeight: rowH, backgroundColor: c.card, boxShadow: c.float }]}
                  >
                    <View style={[st.check, { borderColor: n >= 0 ? c.action : c.line, backgroundColor: n >= 0 ? c.action : 'transparent' }]}>
                      {n >= 0 ? <Text style={[st.checkText, { color: c.onAction }]}>{n === 0 ? 'A' : 'B'}</Text> : null}
                    </View>
                    <Text numberOfLines={1} style={[TYPE.card, { flex: 1, color: c.ink }]}>
                      {v.label}
                    </Text>
                  </Press>
                );
              })
            : null}
        </View>
        <View style={st.pageRow}>
          <Press accessibilityRole="button" accessibilityLabel="이전 쪽" accessibilityState={{ disabled: view.page <= 0 }} disabled={view.page <= 0} onPress={() => setPage(view.page - 1)} style={[st.barButton, view.page <= 0 && { opacity: 0.35 }]}>
            <Icon name="chevron-left" size={22} color={c.link} />
          </Press>
          <Text style={[TYPE.sub, { color: c.muted, fontVariant: ['tabular-nums'] }]} accessibilityLabel={`${view.pages}쪽 중 ${view.page + 1}쪽`}>
            {pageText(view)} · {videos.length}개
          </Text>
          <Press accessibilityRole="button" accessibilityLabel="다음 쪽" accessibilityState={{ disabled: view.page >= view.pages - 1 }} disabled={view.page >= view.pages - 1} onPress={() => setPage(view.page + 1)} style={[st.barButton, view.page >= view.pages - 1 && { opacity: 0.35 }]}>
            <Icon name="chevron-right" size={22} color={c.link} />
          </Press>
        </View>
      </View>
      <View style={[st.foot, { paddingBottom: inset.bottom + 12, borderTopColor: c.line }, dockReserve && st.footRow]}>
        <Press
          accessibilityRole="button"
          accessibilityState={{ disabled: !full }}
          disabled={!full}
          onPress={() => a && b && onPick(a, b)}
          style={[st.primary, { backgroundColor: c.action }, dockReserve && { flex: 1 }, !full && { opacity: 0.4 }]}
        >
          <Text style={[TYPE.button, { color: c.onAction }]}>{!full ? `${count}/2 골랐어요` : '비교 세션 만들기'}</Text>
        </Press>
        {dockReserve ? <View pointerEvents="none" style={{ width: DOCK.button, height: DOCK.button }} /> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 6, minHeight: 56 },
  barButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barMid: { position: 'absolute', left: 96, right: 96, bottom: 12, alignItems: 'center' },
  barTitle: TYPE.section,
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  primary: { minHeight: CONTROL.height, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.side, paddingVertical: CONTROL.gap },
  foot: { paddingHorizontal: 16, paddingTop: 10, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  footRow: { flexDirection: 'row', alignItems: 'flex-end' },
  pageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderRadius: 14, paddingHorizontal: 14 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 13, fontWeight: '700' },
});
