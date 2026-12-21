import { showAppAlert } from '~/shell/app-dialog';
import * as Haptics from 'expo-haptics';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppLabListItem, loadAppLabList } from '@/app/actions/pitch-lab';
import { labSideBase } from '@/lib/pitch-lab-meta';
import { useDockBottom } from '~/coach/dock-room';
import { LoadState, useLoad } from '~/community/parts';
import { IntroCard, IntroSteps } from '~/home/intro-card';
import { historyClock, historyDay, historyMonths, historyPick } from '~/lib/history-months';
import { READABLE } from '~/lib/layout';
import { rpc } from '~/lib/rpc';
import { CONTROL, RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { PitcherMark } from '~/pitch/dock-art';
import { HistoryHead } from '~/shell/history-head';
import { HomeCardLight } from '~/shell/home-card-light';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { toast } from '~/shell/toast';

/**
 * 3D 동작 분석 첫 화면(김민 12-22: 영상 비교 메인과 같은 방식) — 홈 · 투구 탭의 '3D 동작 분석'으로 들어온다.
 * 머리 줄 오른쪽 '촬영 방법'(그림 위에 겹쳐 카드 밖으로) · 큰 제목 → 소개 카드(홈 하이라이트 3D 카드 그림 그대로 + 분석 시작) → 분석 기록(해 넘기기 · 그 해 달 칩으로 고른 달만 한 카드).
 * 기록이 없으면 '쓰는 법' 세 칸. 완료 · 실패 · 분석 전은 그 투구 화면으로(app/lab/[id].tsx 가 작업 번호로 상태를 이어 묻는다).
 * 조회 실패를 빈 기록으로 보이지 않는다. 관리자는 머리 '샘플'로 관리자 샘플 화면(app/lab/samples.tsx), 이 화면은 관리자도 자기 투구만(loadAppLabList('mine')).
 */
type Loaded = Awaited<ReturnType<typeof loadAppLabList>>;
const TILE = 48;
const ROW_PAD = 16;
const ROW_GAP = 14;

export default function LabHomeScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const dockPad = useDockBottom(inset.bottom + 32);
  const { data, error, reload } = useLoad<Loaded>('pitch-lab.loadAppLabList', 'mine');
  const [pick, setPick] = useState<string | null>(null);
  const [yearPick, setYearPick] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const samples = data?.samples ?? [];
  const months = historyMonths(samples, now);
  /* 고른 해 · 달 — 없거나 지워졌으면 가장 최근 */
  const sel = historyPick(months, yearPick, pick);
  const shown = months.filter((m) => m.key === sel.month);
  const start = () => {
    void Haptics.selectionAsync();
    router.push('/lab/new' as Href);
  };

  const head = (
    <View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[TYPE.hero, { color: c.ink }]}>3D 동작 분석</Text>
      <View style={st.introGap}>
        <IntroCard art="motion" title={'투구를\n구간별로 분석'} action="분석 시작" a11yLabel="새 분석 시작" onStart={start} />
      </View>
      {error ? (
        /* 받아 둔 목록 위에 — 새로 받지 못했다는 사실(빈 목록으로 바꾸지 않는다) */
        <Pressable accessibilityRole="button" onPress={() => void reload()} style={[st.notice, { backgroundColor: c.warnBg }]}>
          <Text style={[TYPE.sub, { color: c.ink, flex: 1 }]}>분석 기록을 새로 받지 못했어요. 지난번에 받은 목록이에요.</Text>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>다시 받기</Text>
        </Pressable>
      ) : null}
      {samples.length ? (
        <HistoryHead title="분석 기록" count={samples.length} unit="분석" {...sel}
          onYear={(year) => { setYearPick(year); setPick(null); }} onMonth={setPick} />
      ) : (
        <IntroSteps steps={[['camera', '옆 · 뒤\n같이 찍기'], ['video', '두 영상\n올리기'], ['pitcher', '구간별로\n확인']]} />
      )}
    </View>
  );

  return (
    <View style={[st.screen, { backgroundColor: c.page, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <View style={[READABLE, st.content]}>
        <View style={st.header}>
          <Press accessibilityRole="button" accessibilityLabel="뒤로" onPress={() => router.back()} style={st.back}>
            <Icon name="back" size={26} color={c.link} />
          </Press>
          {data ? (
            <View style={st.headActions}>
              {data.isAdmin ? (
                <Press accessibilityRole="button" accessibilityLabel="관리자 샘플" onPress={() => router.push('/lab/samples' as Href)}
                  style={[st.headBtn, { backgroundColor: c.chip }]}>
                  <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.link }]}>샘플</Text>
                </Press>
              ) : null}
              <Press accessibilityRole="link" accessibilityHint={`옆은 ${labSideBase(data.hand)} 쪽, 뒤는 2루 쪽에서 찍어요`}
                onPress={() => router.push(`/lab/guide?hand=${data.hand}` as Href)} style={[st.headBtn, { backgroundColor: c.chip }]}>
                <Text maxFontSizeMultiplier={1.4} style={[TYPE.buttonCompact, { color: c.link }]}>촬영 방법</Text>
              </Press>
            </View>
          ) : null}
        </View>
        {!data ? (
          <LoadState error={error} onRetry={() => void reload()} c={c} />
        ) : (
          <SectionList style={st.screen} sections={shown} keyExtractor={(x) => x.id} stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingBottom: dockPad }} ListHeaderComponent={head} renderSectionHeader={() => null}
            refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}
            renderItem={({ item, index, section }) => (
              <LabRow item={item} first={index === 0} last={index === section.data.length - 1} now={now} onChanged={() => void reload()} />
            )} />
        )}
      </View>
    </View>
  );
}

const PHASE_TEXT: Record<NonNullable<AppLabListItem['phase']>, string> = {
  active: '분석 중',
  done: '완료',
  failed: '실패',
  none: '분석 전',
  broken: '올리다 멈춤',
};

/** 분석 기록 한 줄 — 날 · 시각, 누구 · 던진 곳 · 손 · 리포트 꼬리표. 완료가 아니면 상태를 오른쪽에. ⋯ 은 지우기(서버 removeLabSample 이 본인 · 관리자 범위를 본다) */
function LabRow({ item, first, last, now, onChanged }: { item: AppLabListItem; first: boolean; last: boolean; now: number; onChanged: () => void }) {
  const c = usePalette();
  const [busy, setBusy] = useState(false);
  const phase = item.phase ?? (item.broken ? 'broken' : item.status?.tone === 'sky' ? 'active' : item.report ? 'done' : 'none');
  /* 어두운 카드 위 작은 글 — sky(#0070c9)는 대비가 모자라 link */
  const tone = phase === 'active' ? c.link : phase === 'failed' || phase === 'broken' ? c.warn : c.muted;
  /* 옛 서버(만든 때 칸 없음)는 서버가 적은 날짜 글 그대로 */
  const name = [historyDay(item, now), historyClock(item)].filter(Boolean).join(' ') || item.when || '날짜 모름';
  const meta = [
    item.subject,
    item.ground ? (item.ground === 'flat' ? '평지' : '마운드') : null,
    item.hand ? (item.hand === 'L' ? '왼손' : '오른손') : null,
    phase === 'done' ? item.report?.text : null,
  ].filter(Boolean).join(' · ');
  const remove = () =>
    showAppAlert(`${name} 분석을 지울까요?`, '옆 · 뒤 영상과 3D 결과가 함께 지워져요. 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          void rpc<{ ok: true } | { error: string }>('pitch-lab.removeLabSample', { id: item.id })
            .then(
              (r) => {
                if ('error' in r) return toast(`지우지 못했어요. ${r.error}`, 'error');
                onChanged();
              },
              () => toast('신호가 약해 지우지 못했어요. 다시 해 주세요.', 'error')
            )
            .then(() => setBusy(false));
        },
      },
    ]);
  const menu = () =>
    showAppAlert(name, undefined, [
      ...(item.broken ? [] : [{ text: phase === 'active' ? '진행 보기' : '열기', onPress: () => router.push(`/lab/${item.id}` as Href) }]),
      { text: '지우기', style: 'destructive' as const, onPress: remove },
      { text: '닫기', style: 'cancel' as const },
    ]);
  return (
    <View style={[st.row, { backgroundColor: c.card, opacity: busy ? 0.5 : 1 }, first && st.rowFirst, last && st.rowLast]}>
      {first ? <HomeCardLight c={c} bottomEdge={false} leftEdge={false} /> : null}
      <Press accessibilityRole="button" accessibilityLabel={[name, meta, PHASE_TEXT[phase]].filter(Boolean).join(', ')} disabled={item.broken}
        onPress={() => router.push(`/lab/${item.id}` as Href)} style={st.open}>
        <View style={[st.tile, { backgroundColor: c.skyTint }]}>
          <PitcherMark size={40} />
        </View>
        <View style={st.details}>
          <View style={st.titleLine}>
            <Text numberOfLines={1} style={[TYPE.card, st.rowTitle, { color: c.ink }]}>{name}</Text>
            {phase === 'done' ? null : (
              <Text maxFontSizeMultiplier={1.6} style={[TYPE.sub, { color: tone, fontWeight: '600' }]}>{PHASE_TEXT[phase]}</Text>
            )}
          </View>
          {meta ? <Text numberOfLines={1} style={[TYPE.body, st.rowLine, { color: c.ink }]}>{meta}</Text> : null}
        </View>
      </Press>
      <Press accessibilityRole="button" accessibilityLabel={`${name} 더보기`} disabled={busy} onPress={menu} hitSlop={6} style={st.more}>
        <Icon name="ellipsis" size={20} color={c.muted} />
      </Press>
      {last ? null : <View style={[st.separator, { backgroundColor: c.line }]} />}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, gap: 8, paddingHorizontal: SPACE.side },
  header: { minHeight: CONTROL.icon, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -12 },
  back: { width: CONTROL.icon, height: CONTROL.icon, alignItems: 'center', justifyContent: 'center' },
  headActions: { flexDirection: 'row', gap: CONTROL.gap },
  headBtn: { minHeight: CONTROL.icon, paddingHorizontal: 16, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center' },
  introGap: { marginTop: 16 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: RADIUS.inset, padding: 12, marginTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: ROW_PAD, overflow: 'hidden' },
  rowFirst: { borderTopLeftRadius: RADIUS.card, borderTopRightRadius: RADIUS.card },
  rowLast: { borderBottomLeftRadius: RADIUS.card, borderBottomRightRadius: RADIUS.card },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: ROW_GAP, paddingVertical: 12 },
  tile: { width: TILE, height: TILE, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, minWidth: 0, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rowTitle: { flex: 1, minWidth: 0 },
  rowLine: { opacity: 0.8 },
  more: { width: CONTROL.icon, height: CONTROL.icon, alignItems: 'center', justifyContent: 'center' },
  separator: { position: 'absolute', left: ROW_PAD + TILE + ROW_GAP, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
});
