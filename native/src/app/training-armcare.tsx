import { ARMCARE_PURPOSE_TEXT } from '@/lib/pitching-content';
import { SymbolView } from 'expo-symbols';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { toDateKey } from '@/lib/pitch-stats';
import { GuideTab, GuideSkeleton } from '~/armcare/guide';
import type { AppArmcareGuideTab, AppArmcareItem, AppArmcareTodayTab } from '@/lib/armcare/today-load';
import { drainChecks, onCheckResult } from '~/armcare/outbox';
import { PainGuideButton } from '~/armcare/pain-guide-sheet';
import { sendCheck } from '~/armcare/send';
import { act, leave, offlineAs } from '~/mechanics/parts';
import { usePalette, type Palette } from '~/lib/ui';
import { openCheckin } from '~/shell/web-nav';
import { recordsHref } from '~/records/intent';
import { Checklist, RehabCard, RoutineCard, WeekDots, doneWith, openPlay, useCheckIntents } from '~/training/armcare-parts';
import { FavButton } from '~/training/fav-button';
import { Fold, Screen, SectionHead, s, useScreenData } from '~/training/screen';
import { useRememberPart } from '~/training/remember';
import { Press } from '~/shell/press';
import { Icon } from '~/shell/icon';

/**
 * 암케어(앱 화면) — 웹 /training?view=armcare(&tab=guide)(app/(app)/training/training-page.tsx 의 armcare 칸 · armcare-section.tsx)를 옮겼다.
 * 자료는 웹과 같은 함수로 모은다(app/actions/app-training-parts.ts → lib/armcare/today-load.ts). 트레이닝 탭의 암케어 카드에서 들어온다.
 *
 * [루틴] 맞춤 루틴(재활 중이면 오늘 재활) · 내 루틴 · 이번 주, [부위별 보강] 빈 곳 보강 · 부위 카드. 따라 하기는 앱 화면(/armcare/<id>?d=…),
 * 루틴 만들기 · 고치기도 앱 화면(/training/routine/<id>), 체크는 웹 목록과 같은 기록. 팔 통증 안내는 앱 시트(~/armcare/pain-guide-sheet — 웹 arm-pain-guide-body 와 같은 글), 루틴에 담기는 앱 창(~/armcare/add-to-routine), 3D 근육 지도는 웹으로 보낸다(leave).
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
  const [tab, setTab] = useState<Tab>(params.tab === 'guide' ? 'guide' : 'today');
  const state = useScreenData<AppArmcareTodayTab | AppArmcareGuideTab>('app-training-parts.loadAppArmcare', tab, `training-armcare:${tab}`);
  const scroll = useRef<ScrollViewInstance>(null);
  const { load } = state;

  /*
   * 따라 하기에서 신호가 없어 폰에 남은 체크를 이어 보낸다(웹 SendPendingChecks) — 하나라도 남겼으면 다시 받아 체크가 보이게.
   * 껍데기(앱을 켤 때 · 앞에 올 때)가 보낸 것도 듣는다.
   */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onCheckResult((_p, r) => {
      if (r && typeof r === 'object' && 'error' in r) return;
      /* 여러 개를 이어 보내면 다 보낸 뒤 한 번만 */
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 400);
    });
    void drainChecks(sendCheck, () => undefined);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [load]);

  const pick = (t: Tab) => {
    setTab(t);
    router.setParams({ tab: t });
  };

  const data = state.data && state.data.tab === tab ? state.data : null;
  return (
    <Screen
      title="암케어"
      loading={tab === 'guide' ? <GuideSkeleton c={c} /> : undefined}
      tabs={TABS}
      tab={tab}
      onTab={pick}
      state={{ ...state, data }}
      scrollRef={scroll}
      right={<FavButton onPress={() => router.push('/training/armcare-area?area=favorites' as Href)} c={c} />}
    >
      {data?.tab === 'today' ? (
        <TodayTab data={data} fresh={state.fresh} failed={state.failed != null} reload={load} c={c} />
      ) : data?.tab === 'guide' ? (
        <GuideTab data={data} reload={load} c={c} />
      ) : null}
    </Screen>
  );
}

/**
 * 즐겨찾기 모음 — 별을 단 암케어 운동만(2026-10-20 김민: "즐겨찾기한 운동을 빨리 찾는 입구"). 부위별 보강 칸의 자료(운동 · 별 · 내 루틴)를 쓰고,
 * 루틴 칸에서 열면 그 자료를 한 번 받는다. 별을 끄면 목록에서 빠진다.
 */
/* ----------------------------- 루틴 칸 ----------------------------- */

/*
 * 2026-10-30 시안 01 — 오늘 할 행동이 먼저: 오늘 루틴 카드 하나(상태마다 주 단추 하나) → 접힌 구성 → 내 루틴 → 최근 7일 → 암케어 안내.
 * 열기만으로는 읽기다 — 루틴 만들기 · 다시 만들기 · 체크는 누를 때만. 받아 둔 값(fresh 아님)이거나 다른 날 것이면 시작 · 만들기 · 체크를 막는다.
 */
function TodayTab({ data, fresh, failed, reload, c }: { data: AppArmcareTodayTab; fresh: boolean; failed: boolean; reload: () => Promise<void>; c: Palette }) {
  const [open, setOpen] = useState<string | null>(null);
  const { custom } = data;
  /* 이 폰의 오늘과 다른 날의 값(밤새 열어 둔 화면 · 어제 받아 둔 값) — 새로 받기 전에는 오늘 것으로 확정하지 않는다 */
  const oldDay = data.dateKey !== toDateKey(new Date());
  const ready = fresh && !oldDay;
  return (
    <View style={{ gap: 16 }}>
      {custom.kind === 'rehab' ? (
        <RehabCard rehab={custom.rehab} dateKey={data.dateKey} c={c} />
      ) : (
        <TodayCard data={data} ready={ready} oldDay={oldDay} failed={failed} reload={reload} c={c} />
      )}
      {data.rehabStart ? <RehabStartRow start={data.rehabStart} c={c} /> : null}

      <View style={{ gap: 10 }}>
        <SectionHead title="내 루틴" c={c} />
        {data.painToday && data.routines.length > 0 ? (
          <Text style={[s.small, s.box, { color: c.warn, backgroundColor: c.warnBg }]}>오늘 통증을 남기셨어요. 쉬는 걸 권해요.</Text>
        ) : null}
        {data.routines.map((r) => (
          <RoutineCard
            key={r.id}
            routine={r}
            dateKey={data.dateKey}
            fresh={ready}
            open={open === r.id}
            onToggle={() => setOpen(open === r.id ? null : r.id)}
            onChanged={() => void reload()}
            c={c}
          />
        ))}
        {data.routines.length < data.routineMax ? (
          <Press onPress={() => router.push('/training/routine/new' as Href)} accessibilityRole="button" style={[s.webRow, { backgroundColor: c.card, boxShadow: c.float }]}>
            <Text style={[s.body, { color: c.link, flex: 1 }]}>{data.routines.length === 0 ? '내 루틴 만들기' : '새 루틴 만들기'}</Text>
            <SymbolView name="plus" size={14} weight="semibold" tintColor={c.link} />
          </Press>
        ) : (
          <Text style={[s.tiny, { color: c.muted, paddingHorizontal: 4 }]}>루틴은 {data.routineMax}개까지 둘 수 있어요.</Text>
        )}
      </View>

      <WeekDots week={data.week} c={c} />
      <ArmcareGuideNote c={c} />
    </View>
  );
}

/** 암케어 안내 — 목적과 던지기 전 워밍업 길(작은 진입, 펴서 본다) */
function ArmcareGuideNote({ c }: { c: Palette }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Press onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[s.textBtn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
        <Text style={[s.smallBold, { color: c.link }]}>암케어 안내</Text>
        <Icon name="info" size={14} color={c.link} />
      </Press>
      {open ? (
        <View style={[s.card, { backgroundColor: c.card, alignSelf: 'stretch', gap: 8 }]}>
          <Text style={[s.bodyBold, { color: c.ink }]}>준비 · 정리 · 강화</Text>
          <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.cooldown}</Text>
          <Text style={[s.small, { color: c.muted }]}>{ARMCARE_PURPOSE_TEXT.strength}</Text>
          <Press onPress={() => router.push('/library/warmup' as Href)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[s.bodyBold, { color: c.link }]}>던지기 전 워밍업 보기 ›</Text>
          </Press>
        </View>
      ) : null}
    </View>
  );
}

/** 오늘 루틴 카드가 보는 루틴 종류 — 루틴 칸이 아니면 null */
function decisionKindOf(custom: AppArmcareTodayTab['custom']) {
  return custom.kind === 'routine' ? custom.decision.kind : null;
}

/* 오늘 루틴 카드 — 남색 판(라이트 · 다크 · 네이비 같게, 흰 글자 대비 12:1 넘음) */
const HERO_BG = '#16314f';
const HERO_SUB = '#c9d7e8';
const HERO_BTN = '#3d8fe0';

/**
 * 오늘 루틴 카드 — 상태마다 주 단추 하나:
 *   체크인 전 → 체크인하기 · 만들기 전 → 오늘 루틴 만들기(운동 수 · 시간 없음) · 준비 → 시작하기 · 일부 → 이어하기 · 모두 → 기록 확인 ·
 *   쉬는 날 → 시작 단추 없음 · 구성 바뀜 → 바뀐 구성 확인(구성을 펴서 다시 만들기 · 이대로 시작) · 다른 날 값 → 다시 불러오기.
 * 수행 수는 서버 값 + 폰 대기열의 의도(대기는 '전송 대기'로 가른다). 시작은 루틴 만들기 · 일반 운동 시작이 아니다(따라 하기 화면이 서버 조건을 다시 본다).
 */
function TodayCard({
  data,
  ready,
  oldDay,
  failed,
  reload,
  c,
}: {
  data: AppArmcareTodayTab;
  ready: boolean;
  oldDay: boolean;
  failed: boolean;
  reload: () => Promise<void>;
  c: Palette;
}) {
  const custom = data.custom;
  const dateKey = data.dateKey;
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const intents = useCheckIntents(dateKey);
  /*
   * 지금 고른 것 — 직접 고른 날(decision 이 권한 것과 다름 · 쉬는 날)엔 그것, 아니면 권한 것. 안 주고 만들면(다시 만들기) 이것 그대로라
   * 직접 고른 날의 다시 만들기가 권한 대로 돌아가지 않는다. 권한 것은 recommended(옛 서버엔 없음 — 그때는 decision).
   */
  const rec = custom.kind === 'routine' ? (custom.recommended?.kind ?? custom.decision.kind) : null;
  const current = custom.kind !== 'routine' ? null : custom.off ? 'off' : custom.decision.kind;
  /* 길이(2026-11-24) — 만든 루틴이 있으면 그 길이, 아직이면 고른 것(만들 때 보낸다). 다시 만들기도 이 길이 그대로 */
  const [pickedLen, setPickedLen] = useState<'full' | 'quick'>('full');
  const madeLen = custom.kind === 'routine' && custom.routine ? (custom.routine.length ?? 'full') : null;
  const len = madeLen ?? pickedLen;
  const make = async (choice: string | null = current, length: 'full' | 'quick' = len) => {
    if (making || !ready) return;
    setMaking(true);
    setError(null);
    const payload: { choice?: string; length?: 'quick' } = {};
    if (choice != null && choice !== rec) payload.choice = choice;
    if (length === 'quick') payload.length = 'quick';
    const res = await act<{ ok: true }>('armcare.makeArmcareRoutine', Object.keys(payload).length > 0 ? payload : null);
    /* 실패하면 지금 루틴 · 체크는 그대로(서버가 아무것도 안 바꿨다) */
    if ('error' in res) setError(offlineAs(res.error, '루틴을 만들지 못했어요.'));
    else await reload();
    setMaking(false);
  };
  /* 루틴 취소(2026-12-01) — 만들기 전으로. 하나라도 수행했으면 서버가 막는다(그때는 다시 만들기) */
  const cancel = () => {
    if (making || !ready) return;
    Alert.alert('오늘 루틴을 취소할까요?', undefined, [
      { text: '그대로 두기', style: 'cancel' },
      {
        text: '루틴 취소',
        style: 'destructive',
        onPress: async () => {
          setMaking(true);
          setError(null);
          const res = await act<{ ok: true }>('armcare.cancelArmcareRoutine');
          if ('error' in res) setError(offlineAs(res.error, '루틴을 취소하지 못했어요.'));
          else await reload();
          setMaking(false);
        },
      },
    ]);
  };

  const shell = (body: ReactNode, tone: 'hero' | 'warn' = 'hero') => (
    <View style={[st.today, tone === 'hero' ? { backgroundColor: HERO_BG } : { backgroundColor: c.warnBg }]}>
      {body}
    </View>
  );
  const main = (label: string, onPress: () => void, disabled = false, symbol: 'play.fill' | 'chevron.right' = 'chevron.right') => (
    <Press onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} style={[st.mainBtn, { backgroundColor: HERO_BTN, opacity: disabled ? 0.55 : 1 }]}>
      <Text style={[s.bodyBold, { color: '#fff', flex: 1 }]}>{label}</Text>
      <SymbolView name={symbol} size={15} weight="bold" tintColor="#fff" />
    </Press>
  );
  const title = (t: string) => (
    <Text style={[st.todayTitle, { color: '#fff' }]} accessibilityRole="header">
      {t}
    </Text>
  );
  const sub = (t: string) => <Text style={[s.body, { color: HERO_SUB }]}>{t}</Text>;
  /* 받아 둔 값 — 새로 받기 전에는 시작 · 만들기를 막고 까닭을 한 줄 */
  const staleLine = !ready ? (
    <Text style={[s.small, { color: HERO_SUB }]}>
      {oldDay ? '이전 날짜의 루틴이에요. 새로 불러온 뒤 시작해요.' : failed ? '최신 상태를 확인하지 못했어요. 다시 불러온 뒤 시작해요.' : '최신 상태를 확인하는 중이에요.'}
    </Text>
  ) : null;

  if (oldDay)
    return shell(
      <>
        {title('새로 불러와 주세요')}
        {staleLine}
        {main('다시 불러오기', () => void reload())}
      </>
    );

  if (custom.kind === 'checkin')
    return shell(
      <>
        {title('오늘 상태부터')}
        {sub('체크인을 남기면 오늘 루틴을 정해요.')}
        {main('체크인하기', () => openCheckin('/training?view=home'))}
      </>
    );

  if (custom.kind === 'rest')
    return shell(
      <>
        <Text style={[st.todayTitle, { color: c.warn }]} accessibilityRole="header">
          오늘은 팔 쉬기
        </Text>
        <Text style={[s.body, { color: c.ink }]}>{custom.reason}</Text>
        {custom.pain ? (
          data.painView ? (
            <PainGuideButton pain={data.painView} tone="warn" c={c} />
          ) : (
            <Press onPress={() => leave('/training?view=armcare')} accessibilityRole="link" style={[s.chip, { backgroundColor: c.card, alignSelf: 'flex-start' }]}>
              <Text style={[s.smallBold, { color: c.warn }]}>통증 안내 보기 ›</Text>
            </Press>
          )
        ) : null}
        <Text style={[s.small, { color: c.muted }]}>오늘 시작할 수 있는 루틴은 없어요.</Text>
        <Press onPress={() => openCheckin('/training?view=home')} accessibilityRole="button" style={[s.textBtn, { paddingHorizontal: 0, alignSelf: 'flex-start' }]}>
          <Text style={[s.smallBold, { color: c.link }]}>체크인 확인하기</Text>
        </Press>
      </>,
      'warn'
    );

  if (custom.kind !== 'routine') return null;
  const { decision, routine } = custom;
  const extras = (
    <>
      {custom.afterThrowing ? <Text style={[s.small, { color: '#fff' }]}>{custom.afterThrowing}</Text> : null}
      {custom.pain && data.painView ? <PainGuideButton pain={data.painView} tone="sky" c={c} /> : null}
    </>
  );
  const errorLine = error ? <Text style={[s.small, st.errorBox, { color: c.danger, backgroundColor: c.dangerBg }]}>{error}</Text> : null;
  /* 다른 걸 할까요(2026-11-24) — 권한 것보다 가벼운 루틴 · 쉬기, 직접 고른 날엔 '권한 대로'. 옛 서버엔 choices 가 없어 안 그린다 */
  const choiceRow =
    ready && (custom.choices?.length ?? 0) > 0 ? (
      <View style={st.choices}>
        <Text style={[s.small, { color: HERO_SUB }]}>다른 걸 할까요?</Text>
        {custom.choices!.map((o) => (
          <Press
            key={o.choice}
            onPress={() => void make(o.choice)}
            disabled={making}
            accessibilityRole="button"
            accessibilityLabel={o.recommended ? `권한 대로 ${o.label} 하기` : `${o.label}로 바꾸기`}
            style={[st.choiceChip, { opacity: making ? 0.55 : 1 }]}
          >
            <Text style={[s.smallBold, { color: '#fff' }]}>{o.recommended ? `권한 대로 · ${o.label}` : o.label}</Text>
          </Press>
        ))}
      </View>
    ) : null;

  /* 보통 · 짧게 — 만든 뒤에 바꾸면 그 길이로 다시 짠다(한 운동은 남는다). 통증 루틴은 이미 짧아 없다 */
  const lengthRow =
    ready && decisionKindOf(custom) !== 'pain' ? (
      <View style={st.choices} accessibilityRole="radiogroup">
        <Text style={[s.small, { color: HERO_SUB }]}>길이</Text>
        {(['full', 'quick'] as const).map((l) => {
          const on = len === l;
          return (
            <Press
              key={l}
              onPress={() => {
                if (on) return;
                if (madeLen) void make(current, l);
                else setPickedLen(l);
              }}
              disabled={making}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[st.choiceChip, on ? { backgroundColor: '#fff', borderColor: '#fff' } : null]}
            >
              <Text style={[s.smallBold, { color: on ? HERO_BG : '#fff' }]}>{l === 'full' ? '보통' : '짧게'}</Text>
            </Press>
          );
        })}
      </View>
    ) : null;

  if (custom.off)
    return shell(
      <>
        {title(`오늘은 ${custom.off.label}`)}
        {sub(custom.off.reason)}
        {staleLine}
        {choiceRow}
        {errorLine}
      </>
    );

  if (!routine)
    return shell(
      <>
        {title(decision.label)}
        {extras}
        {staleLine}
        {lengthRow}
        {main(making ? '만드는 중…' : '오늘 루틴 만들기', () => void make(rec), making || !ready)}
        {choiceRow}
        {errorLine}
      </>
    );

  const n = routine.items.length;
  const done = routine.items.filter((it) => doneWith(it, intents)).length;
  const waiting = routine.items.filter((it) => intents.get(it.exercise.id) === 'done').length;
  const allDone = n > 0 && done === n;
  const unsafeCount = routine.items.filter((it) => it.unsafe && !doneWith(it, intents)).length;
  const changed = !allDone && (routine.kind !== decision.kind || unsafeCount > 0);
  const startQuery = `d=${dateKey}`;
  const start = () => openPlay('today', startQuery);

  return (
    <View style={{ gap: 10 }}>
      {shell(
        <>
          {title(allDone ? '오늘 루틴 끝' : routine.label)}
          {allDone ? sub(routine.label) : changed ? sub(routine.kind !== decision.kind ? `체크인이 바뀌어 구성을 다시 확인해요. ${decision.reason}` : `몸 상태가 바뀌어 지금은 권하지 않는 운동이 ${unsafeCount}개 있어요.`) : null}
          {extras}
          <Text style={[s.small, { color: HERO_SUB, paddingTop: 4 }]}>
            <Text style={st.statNum}>{n}</Text>개 운동
          </Text>
          <View style={{ gap: 6 }} accessible accessibilityLabel={`${n}개 중 ${done}개 수행${waiting ? `, ${waiting}개 전송 대기` : ''}`}>
            <View style={s.between}>
              <Text style={[s.smallBold, { color: '#fff' }]}>
                {allDone ? '모두 수행' : `${done}개 수행`}
                {waiting ? <Text style={{ color: HERO_SUB, fontWeight: '400' }}>{` · ${waiting}개 전송 대기`}</Text> : null}
              </Text>
              <Text style={[s.small, { color: HERO_SUB, fontVariant: ['tabular-nums'] }]}>
                {done} / {n}
              </Text>
            </View>
            <View style={st.bars}>
              {routine.items.map((it) => (
                <View key={it.exercise.id} style={[st.barSeg, { backgroundColor: doneWith(it, intents) ? '#ffffff' : 'rgba(255,255,255,0.22)' }]} />
              ))}
            </View>
          </View>
          {staleLine}
          {allDone
            ? main('기록 확인', () => leave(recordsHref({ date: dateKey, category: 'training', recordId: `armcare:${dateKey}` })), !ready)
            : changed
              ? main(showList ? '구성을 확인하고 있어요' : '바뀐 구성 확인', () => setShowList(true), showList)
              : main(done > 0 ? '이어하기' : '시작하기', start, !ready, 'play.fill')}
          {changed ? <Text style={[s.small, { color: HERO_SUB }]}>이미 수행한 {done}개 운동은 그대로 남아요. 바뀐 구성은 다시 만든 뒤 적용돼요.</Text> : null}
          {!allDone && ready ? (
            <View style={st.choices}>
              <Press onPress={() => void make()} disabled={making} accessibilityRole="button" style={[st.choiceChip, { flexDirection: 'row', alignItems: 'center', gap: 6, opacity: making ? 0.55 : 1 }]}>
                <SymbolView name="arrow.clockwise" size={12} tintColor="#fff" />
                <Text style={[s.smallBold, { color: '#fff' }]}>{making ? '만드는 중…' : '다시 만들기'}</Text>
              </Press>
              {done === 0 ? (
                <Press onPress={cancel} disabled={making} accessibilityRole="button" style={[st.choiceChip, { opacity: making ? 0.55 : 1 }]}>
                  <Text style={[s.smallBold, { color: '#fff' }]}>루틴 취소</Text>
                </Press>
              ) : null}
            </View>
          ) : null}
          {!allDone && !changed ? lengthRow : null}
          {!allDone && !changed ? choiceRow : null}
          {errorLine}
        </>
      )}
      <Composition
        items={routine.items}
        notes={routine.notes}
        dateKey={dateKey}
        ready={ready}
        open={showList}
        onOpen={setShowList}
        changed={changed}
        making={making}
        onMake={() => void make()}
        onStart={start}
        reload={reload}
        c={c}
      />
    </View>
  );
}

/**
 * 운동 구성 — 접혀서 시작, 펴면 운동 이름 · 처방 · 수동 체크 · 자세 · 영상. 다시 만들기는 여기 보조 행동이다(모두 수행한 날은 막는다 — 완료가 먼저).
 * 구성이 바뀐 날은 여기서 다시 만들거나 이대로 시작한다(따라 하기는 지금 권하지 않는 운동을 빼고 연다).
 */
function Composition({
  items,
  notes,
  dateKey,
  ready,
  open,
  onOpen,
  changed,
  making,
  onMake,
  onStart,
  reload,
  c,
}: {
  items: AppArmcareItem[];
  notes: string[];
  dateKey: string;
  ready: boolean;
  open: boolean;
  onOpen: (v: boolean) => void;
  changed: boolean;
  making: boolean;
  onMake: () => void;
  onStart: () => void;
  reload: () => Promise<void>;
  c: Palette;
}) {
  return (
    <View style={[st.compo, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Press onPress={() => onOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={st.compoHead}>
        <Text style={[s.bodyBold, { color: c.ink, flex: 1 }]}>운동 구성</Text>
        <Text style={[s.small, { color: c.muted }]}>{items.length}개</Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
      </Press>
      {open ? (
        <View style={{ gap: 12, paddingBottom: 14 }}>
          {notes.length > 0 ? (
            <Fold label={`안내 ${notes.length}개`} c={c}>
              {notes.map((t) => (
                <Text key={t} style={[s.small, { color: c.muted }]}>
                  {t}
                </Text>
              ))}
            </Fold>
          ) : null}
          <Checklist items={items} dateKey={dateKey} fresh={ready} compact onChanged={() => void reload()} c={c} />
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {changed ? (
              <Press onPress={onMake} disabled={making || !ready} accessibilityRole="button" style={[s.smallPill, { backgroundColor: c.action, opacity: making || !ready ? 0.6 : 1 }]}>
                <SymbolView name="arrow.clockwise" size={12} tintColor={c.onAction} />
                <Text style={[s.smallBold, { color: c.onAction }]}>{making ? '만드는 중…' : '구성 다시 만들기'}</Text>
              </Press>
            ) : null}
            {changed ? (
              <Press onPress={onStart} disabled={!ready} accessibilityRole="button" style={[s.smallPill, { backgroundColor: c.chip, opacity: ready ? 1 : 0.6 }]}>
                <Text style={[s.smallBold, { color: c.ink }]}>이대로 시작하기</Text>
              </Press>
            ) : null}
          </View>
          {changed ? <Text style={[s.small, { color: c.muted }]}>이대로 시작하면 지금 권하지 않는 운동은 빼고 열어요. 다시 만들어도 체크한 운동은 남아요.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/* ----------------------------- 부위별 보강 칸 ----------------------------- */

/** '팔이 아프면 · 재활 프로그램' 줄 — 앱 시작 화면(rehab-start.tsx)으로. 오늘 체크인의 아픈 자리 · 정도 · 나이를 미리 넘긴다 */
function RehabStartRow({ start, c }: { start: NonNullable<AppArmcareTodayTab['rehabStart']>; c: Palette }) {
  const q = new URLSearchParams();
  if (start.age != null) q.set('age', String(start.age));
  if (start.area) q.set('area', start.area);
  if (start.level) q.set('level', String(start.level));
  return (
    <Press onPress={() => router.push(`/rehab-start?${q}` as Href)} accessibilityRole="button" style={[s.webRow, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.body, { color: c.ink, flex: 1 }]}>
        팔이 아프면 · <Text style={{ color: c.link, fontWeight: '600' }}>재활 프로그램</Text>
      </Text>
      <SymbolView name="chevron.right" size={13} weight="semibold" tintColor={c.muted} />
    </Press>
  );
}

const st = StyleSheet.create({
  today: { borderRadius: 24, padding: 20, gap: 10 },
  todayTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, lineHeight: 32 },
  mainBtn: { minHeight: 52, borderRadius: 18, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  statNum: { color: '#fff', fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', gap: 4 },
  barSeg: { flex: 1, height: 5, borderRadius: 3 },
  errorBox: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  compo: { borderRadius: 20, paddingHorizontal: 16 },
  compoHead: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 2 },
  choiceChip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
});
