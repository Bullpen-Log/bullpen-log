import { ARMCARE_PURPOSE_TEXT } from '@/lib/pitching-content';
import { useCoachAttach } from '~/coach/attach-store';
import { workAttachOf } from '~/coach/attach-model';
import { SymbolView } from 'expo-symbols';
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { toDateKey } from '@/lib/pitch-stats';
import { GuideTab, GuideSkeleton } from '~/armcare/guide';
import type { AppArmcareGuideTab, AppArmcareTodayTab } from '@/lib/armcare/today-load';
import { drainChecks, onCheckResult } from '~/armcare/outbox';
import { sendCheck } from '~/armcare/send';
import { RADIUS, SPACE, usePalette, type Palette } from '~/lib/ui';
import { RoutineRow, WeekDots, useCheckIntents } from '~/training/armcare-parts';
import { TodayCard, WaitingRow, routineKeyOf, staleText, type DraftProps, type RoutineDraft } from '~/training/armcare-today';
import { FavButton, HeadIconButton } from '~/training/fav-button';
import { Sheet } from '~/workout/sheets';
import { Screen, SectionHead, s, useScreenData } from '~/training/screen';
import { useRememberPart } from '~/training/remember';
import { Press } from '~/shell/press';

/**
 * 암케어(앱 화면) — 웹 /training?view=armcare(&tab=guide)(app/(app)/training/training-page.tsx 의 armcare 칸 · armcare-section.tsx)를 옮겼다.
 * 자료는 웹과 같은 함수로 모은다(app/actions/app-training-parts.ts → lib/armcare/today-load.ts). 트레이닝 탭의 암케어 카드에서 들어온다.
 * 오늘 루틴 카드는 트레이닝 탭의 펼친 칸과 같은 부품이다(~/training/armcare-today — TRAINING-SWITCH-1218).
 */
const TABS = [
  { value: 'today', label: '루틴' },
  { value: 'guide', label: '부위별 보강' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export default function TrainingArmcareScreen() {
  useRememberPart('armcare');
  const c = usePalette();
  const params = useLocalSearchParams<{ tab?: string }>();
  // 부위별 보강으로 전환하면 TodayCard가 사라지므로 생성 전 선택은 상위 화면에서 보관한다.
  const [selection, onDraft] = useState<RoutineDraft | null>(null);
  const tab: Tab = params.tab === 'guide' ? 'guide' : 'today';
  const state = useScreenData<AppArmcareTodayTab | AppArmcareGuideTab>('app-training-parts.loadAppArmcare', tab, `training-armcare:${tab}`);
  const scroll = useRef<ScrollViewInstance>(null);
  const { load } = state;

  /*
   * 따라 하기에서 신호가 없어 폰에 남은 체크를 이어 보낸다(웹 SendPendingChecks) — 하나라도 남겼으면 다시 받아 체크가 보이게.
   * 껍데기(앱을 켤 때 · 앞에 올 때)가 보낸 것도 듣는다.
   */
  const pendingReload = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const off = onCheckResult((_p, r) => {
      if (r && typeof r === 'object' && 'error' in r) return;
      /* 여러 개를 이어 보내면 다 보낸 뒤 한 번만 */
      clearTimeout(pendingReload.current);
      pendingReload.current = setTimeout(() => void load(), 400);
    });
    return () => {
      off();
      clearTimeout(pendingReload.current);
    };
  }, [load]);

  useFocusEffect(useCallback(() => {
    void drainChecks(sendCheck, () => undefined);
  }, []));
  const refresh = async () => {
    await drainChecks(sendCheck, () => undefined);
    clearTimeout(pendingReload.current);
    await state.refresh();
  };

  const reload = useCallback(() => {
    // 직접 다시 보내기를 마쳤으면 전송 알림이 예약한 목록 조회를 대체한다.
    clearTimeout(pendingReload.current);
    return load();
  }, [load]);

  const pick = (t: Tab) => {
    router.setParams({ tab: t });
  };

  const data = state.data && state.data.tab === tab ? state.data : null;
  // 대기 중인 체크가 있으면 재전송과 목록 조회를 한 버튼에서 처리한다.
  const waiting = useCheckIntents(data?.tab === 'today' ? data.dateKey : '').size;
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <Screen
      title="암케어"
      loading={tab === 'guide' ? <GuideSkeleton c={c} /> : undefined}
      tabs={TABS}
      tab={tab}
      onTab={pick}
      state={{ ...state, data, refresh, load: refresh, failed: waiting ? null : state.failed }}
      scrollRef={scroll}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <FavButton onPress={() => router.push('/training/armcare-area?area=favorites' as Href)} c={c} />
          <HeadIconButton icon="info" label="암케어 안내" onPress={() => setGuideOpen(true)} c={c} />
        </View>
      }
    >
      <ArmcareGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} c={c} />
      {data?.tab === 'today' ? (
        <TodayTab selection={selection} onDraft={onDraft} data={data} waiting={waiting} fresh={state.fresh} failure={state.failed} reload={reload} c={c} />
      ) : data?.tab === 'guide' ? (
        <GuideTab data={data} reload={load} c={c} />
      ) : null}
    </Screen>
  );
}

/* ----------------------------- 루틴 칸 ----------------------------- */

/*
 * 2026-10-30 시안 01 — 오늘 할 행동이 먼저: 오늘 루틴 카드 하나(상태마다 주 단추 하나) → 접힌 구성 → 내 루틴 → 최근 7일 → 암케어 안내.
 * 열기만으로는 읽기다 — 루틴 만들기 · 다시 만들기 · 체크는 누를 때만. 받아 둔 값(fresh 아님)이거나 다른 날 것이면 시작 · 만들기 · 체크를 막는다.
 */
function TodayTab({ data, waiting, fresh, failure, reload, c, selection, onDraft }: DraftProps & { data: AppArmcareTodayTab; waiting: number; fresh: boolean; failure: string | null; reload: () => Promise<void>; c: Palette }) {
  /* 이 폰의 오늘과 다른 날의 값(밤새 열어 둔 화면 · 어제 받아 둔 값) — 새로 받기 전에는 오늘 것으로 확정하지 않는다 */
  const oldDay = data.dateKey !== toDateKey(new Date());
  const ready = fresh && !oldDay;
  const failed = failure != null;
  const custom = data.custom;
  /*
   * 코치에 물을 때 붙일 것(COACH-UX-135 4) — 오늘 루틴 이름 · 끝냈는지만(통증 · 재활 · 쉬는 날은 붙이지 않는다). 장비는 이 화면이 모른다
   */
  useCoachAttach(
    custom.kind === 'routine' && custom.routine && custom.routine.kind === custom.decision.kind && !custom.off && !custom.pain
      ? workAttachOf('armcare', custom.decision.label, custom.routine.items.length && custom.routine.items.every(it => it.done) ? 'done' : 'planned', [])
      : null
  );
  const canAdd = data.routines.length < data.routineMax;
  /*
   * 내 루틴 ▶ — 서버가 체크인 전 · 쉬는 날이면 모든 루틴을 돌려보낸다(lib/armcare/play-load.ts). 예전엔 ▶ 가 켜져 있다가 웹으로 튕겼다 →
   * 미리 막고 줄 안에 까닭. 받아 둔 값(어제 것일 수 있다)이면 어제 날짜로 기록되지 않게 같이 막고 까닭은 목록 위에 한 번
   */
  const playWhy = data.custom.kind === 'checkin' ? '체크인을 남긴 뒤 시작할 수 있어요' : data.custom.kind === 'rest' ? '오늘은 쉬는 날이라 시작할 수 없어요' : null;
  return (
    <View style={{ gap: 16 }}>
      <WaitingRow waiting={waiting} failure={failure} reload={reload} c={c} />
      <TodayCard selection={selection} onDraft={onDraft} key={`${data.dateKey}|${routineKeyOf(data.custom)}`} data={data} ready={ready} oldDay={oldDay} failed={failed} reload={reload} c={c} />

      {/* 내 루틴 — 한 카드에 줄로(2026-12-09 시안). 줄을 누르면 고치기, 오른쪽 재생은 따라 하기 */}
      <View style={{ gap: 10 }}>
        <SectionHead title="내 루틴" c={c} />
        {data.painToday && data.routines.length > 0 ? (
          <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>오늘 통증을 남기셨어요. 쉬는 걸 권해요.</Text>
        ) : null}
        {!ready && data.routines.length > 0 ? <Text style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>{staleText(oldDay, failed)}</Text> : null}
        <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
          {data.routines.map((r, i) => (
            <View key={r.id} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
              <RoutineRow routine={r} dateKey={data.dateKey} canPlay={ready && !playWhy} why={ready ? playWhy : null} onDeleted={() => void reload()} c={c} />
            </View>
          ))}
          {canAdd ? (
            <Press
              onPress={() => router.push('/training/routine/new' as Href)}
              accessibilityRole="button"
              style={[st.addRow, data.routines.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <SymbolView name="plus" size={14} weight="semibold" tintColor={c.link} />
              <Text style={[s.bodyBold, { color: c.link }]}>{data.routines.length === 0 ? '내 루틴 만들기' : '새 루틴 만들기'}</Text>
            </Press>
          ) : null}
        </View>
        {!canAdd ? <Text style={[s.tiny, { color: c.muted, paddingHorizontal: 4 }]}>루틴은 {data.routineMax}개까지 둘 수 있어요.</Text> : null}
      </View>

      <WeekDots week={data.week} c={c} />
    </View>
  );
}

/** 암케어 안내 — 제목 옆 ⓘ 로 여는 시트(목적과 던지기 전 워밍업 길) */
function ArmcareGuideSheet({ open, onClose, c }: { open: boolean; onClose: () => void; c: Palette }) {
  return (
    <Sheet open={open} onClose={onClose} title="암케어 안내" fit c={c}>
      <View style={{ gap: 10, paddingBottom: 8 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>강화 · 보통 · 회복</Text>
        <Text style={[s.small, { color: c.muted }]}>회복과 보통에는 밴드와 덤벨이 필요해요. 강화에는 케이블과 벤치도 필요해요.</Text>
        <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.cooldown}</Text>
        <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.strength}</Text>
        <Press
          onPress={() => {
            onClose();
            router.push('/library/warmup' as Href);
          }}
          accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={[s.bodyBold, { color: c.link }]}>던지기 전 워밍업 보기 ›</Text>
        </Press>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  addRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SPACE.side },
});
