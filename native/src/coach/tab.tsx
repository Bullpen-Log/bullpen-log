import { ActionButton } from '~/shell/action-button';
import { CoachAccessActions } from './access-actions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { cardSlotLine } from '@/lib/coach/card-copy';
import type { WeekReview } from '@/lib/coach/review';
import { startsOf, type SlotState } from '@/lib/coach/status';
import type { DaySlot } from '@/lib/coach/week';
import { shiftDateKey } from '@/lib/pitch-stats';
import { loadMe, resetMe } from '~/pitch/api';
import { useAppCoachLocale } from '~/lib/app-language';
import { READABLE_WIDE } from '~/lib/layout';
import { rpc } from '~/lib/rpc';
import { RADIUS, SPACE, SURFACE, TYPE, usePalette, type Palette } from '~/lib/ui';
import { PageHead, SectionHead } from '~/shell/heading';
import { Icon, type IconName } from '~/shell/icon';
import { MenuButton } from '~/shell/menu-button';
import { Press } from '~/shell/press';
import { pushOpen } from '~/shell/release';
import { useFocusRefresh } from '~/shell/tab-pager';
import { toast } from '~/shell/toast';
import { openCheckin } from '~/shell/web-nav';
import { onCoachReview } from './review-intent';
import { FollowupCard, type FollowupData } from './followup';
import { GoalFollowCard } from './goal-card';
import { coachCopy, reasonTexts } from './i18n';

/**
 * 코치 소개 — 2026-11-04 사용자 결정: 관리자 승인 유지, 앱 안 이용 문의와 권한 재확인 제공.
 * 웹 app/(app)/coach/coach-intro.tsx 와 같은 글(lib/coach-intro.ts).
 */
export function CoachIntro({ onGranted }: { onGranted?: () => void }) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  return (
    <View style={[SURFACE.card, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <View style={[st.introIcon, { backgroundColor: c.skyTint }]}><Icon name="clipboard-list" size={25} color={c.link} /></View>
      <Text style={[TYPE.hero, { color: c.ink }]}>{t.tabIntroTitle}</Text>
      <Text style={[TYPE.body, { color: c.muted }]}>{t.tabIntroBody}</Text>
      <CoachAccessActions onGranted={onGranted} />
    </View>
  );
}

/** 코치 탭의 껍데기 주소 — 앱 화면만(웹 /coach 는 PC 분석 · 소개라 앱이 웹으로 안 보낸다, app/index.tsx pressTab) */
export const COACH_PATH = '/coach';

const REVIEWS = [
  { view: 'pitch', key: 'tabReviewPitch' },
  { view: 'training', key: 'tabReviewTraining' },
] as const;

type CoachPlanData = { today: string; weekStart?: string; week: DaySlot[] | null; states: SlotState[] | null; checkedIn: boolean; review?: WeekReview | null; followup?: FollowupData | null };

/**
 * 코치 탭(하단 탭 둘째, docs/designs/ai-coach.md 10-1 · 10-5) — 무료면 소개, 유료면 코치 메인: 오늘의 훈련 안내, 대화, 리뷰.
 * 시작 전이면 [코치 시작하기]. 칸 상태는 서버가 기록에서 읽는다(lib/coach/status.ts). 그날 운동은 [시작]이 연 화면이 엔진으로 만든다(R2).
 * 출시 전 베타의 잠김은 껍데기가 막는다(탭 막대 자물쇠 — app/index.tsx). 유료는 서버가 정한다(loadAppMe 의 coachPaid ← lib/coach-access.ts).
 */
export function CoachMainTab({ bottom }: { bottom: number }) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const inset = useSafeAreaInsets();
  const [access, setAccess] = useState<'loading' | 'paid' | 'free' | 'error'>('loading');
  const [data, setData] = useState<CoachPlanData | undefined>(undefined);
  const [weekLoading, setWeekLoading] = useState(true);
  const [weekError, setWeekError] = useState(false);
  const accessRequest = useRef(0);
  const weekRequest = useRef(0);
  /* 주간 알림이 연 그 주(월요일, 2026-12-11) — 서버가 창 밖이어도 그 주 리뷰를 싣는다. [확인]하면 원래 창으로 돌아간다 */
  const linkedWeek = useRef<string | null>(null);
  const checkAccess = useCallback(() => {
    const request = ++accessRequest.current;
    resetMe();
    loadMe().then(
      (me) => {
        if (request !== accessRequest.current) return;
        if (me.coachPaid !== true) setData(undefined);
        setAccess(me.coachPaid === true ? 'paid' : 'free');
      },
      () => request === accessRequest.current && setAccess('error')
    );
  }, []);
  useEffect(() => {
    checkAccess();
    return () => {
      accessRequest.current += 1;
      weekRequest.current += 1;
    };
  }, [checkAccess]);
  const loadWeek = useCallback(() => {
    const request = ++weekRequest.current;
    rpc<CoachPlanData>('coach.loadCoachWeek', ...(linkedWeek.current ? [linkedWeek.current] : [])).then(
      (next) => {
        if (request !== weekRequest.current) return;
        setData(next);
        setWeekError(false);
        setWeekLoading(false);
      },
      () => {
        if (request !== weekRequest.current) return;
        setWeekError(true);
        setWeekLoading(false);
      }
    );
  }, []);
  useEffect(() => {
    if (access === 'paid') loadWeek();
  }, [access, loadWeek]);
  /* 알림을 누르면 껍데기(app/index.tsx)가 남긴 부탁 — 붙기 전에 온 것도 한 번. 유료가 확인되기 전이면 위의 첫 불러오기가 이 주로 받는다 */
  const accessNow = useRef(access);
  useEffect(() => {
    accessNow.current = access;
  }, [access]);
  useEffect(
    () =>
      onCoachReview((week) => {
        linkedWeek.current = week;
        if (accessNow.current === 'paid') loadWeek();
      }),
    [loadWeek]
  );
  useFocusRefresh(() => { if (access === 'paid') loadWeek(); else if (access === 'free') checkAccess(); });
  const retryAccess = () => { setAccess('loading'); checkAccess(); };
  const retryWeek = () => { setWeekLoading(true); setWeekError(false); loadWeek(); };
  const week = data?.week ?? null;
  const todayAt = week && data ? week.findIndex((s) => s.date === data.today) : -1;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[
        { paddingTop: inset.top + 12, paddingBottom: bottom + 24, paddingHorizontal: SPACE.side, gap: SPACE.gap },
        READABLE_WIDE,
      ]}
    >
      <PageHead title={t.tabTitle}>
        {access === 'paid' && week ? (
          <Press accessibilityRole="button" accessibilityLabel={t.tabSettingsA11y} onPress={() => router.push('/coach-settings' as Href)} style={st.setting}>
            <Icon name="settings" size={21} color={c.ink} />
          </Press>
        ) : null}
        <MenuButton />
      </PageHead>
      {access === 'loading' || (access === 'paid' && weekLoading && !data) ? <ActivityIndicator color={c.action} style={st.loading} /> : null}
      {access === 'error' ? <ErrorState title={t.tabAccessFailedTitle} detail={t.tabAccessFailedDetail} onRetry={retryAccess} c={c} /> : null}
      {access === 'free' ? <CoachIntro onGranted={retryAccess} /> : null}
      {access === 'paid' && weekError ? (
        <ErrorState title={data ? t.tabPlanFailedNewTitle : t.tabPlanFailedTodayTitle} detail={data ? t.tabPlanFailedNewDetail : t.tabPlanFailedTodayDetail} onRetry={retryWeek} c={c} />
      ) : null}
      {access === 'paid' && data && !week ? (
        <View style={[st.startCard, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
          <Text style={[st.kicker, { color: c.link }]}>PERSONAL COACH</Text>
          <Text style={[TYPE.hero, { color: c.ink }]}>{t.tabStartTitle}</Text>
          <Text style={[TYPE.body, { color: c.muted }]}>{t.tabStartBody}</Text>
          <ActionButton label={t.tabStartButton} onPress={() => router.push('/coach-start' as Href)} style={{ minHeight: 52 }} />
        </View>
      ) : null}
      {access === 'paid' && data && week ? (
        <>
          <Text accessibilityRole="header" style={[TYPE.hero, { color: c.ink }]}>{t.tabTodayPlan}</Text>
          {data.followup ? <FollowupCard key={data.followup.date} ask={data.followup} onDone={loadWeek} /> : null}
          <GoalFollowCard refresh={data} />
          {todayAt >= 0 ? (
            <TodayCard slot={week[todayAt]} state={data.states?.[todayAt] ?? 'today'} checkedIn={data.checkedIn} onDone={loadWeek} />
          ) : (
            <ErrorState title={t.tabTodayMissingTitle} detail={t.tabTodayMissingDetail} onRetry={retryWeek} c={c} />
          )}
          <NavRow label={t.tabTalk} icon="chat" onPress={() => router.push('/coach-chat' as Href)} c={c} />
        </>
      ) : null}
      {access === 'paid' && data ? (
        <>
          <SectionHead title={t.tabReview} />
          {data.review ? (
            <ReviewCard
              review={data.review}
              which={data.review.weekStart === data.weekStart ? 'this' : !data.weekStart || data.review.weekStart === shiftDateKey(data.weekStart, -7) ? 'last' : 'older'}
              onDone={() => {
                linkedWeek.current = null;
                loadWeek();
              }}
            />
          ) : null}
          <View style={[st.group, { backgroundColor: c.card, boxShadow: c.float }]}>
            {REVIEWS.map((r, i) => (
              <Press key={r.view} accessibilityRole="link" onPress={() => pushOpen(('/analysis?view=' + r.view) as Href)} style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <Icon name="chart-no-axes-column" size={19} color={c.link} />
                <Text style={[TYPE.body, { flex: 1, color: c.ink }]}>{t[r.key]}</Text>
                <Icon name="chevron-right" size={17} color={c.muted} />
              </Press>
            ))}
          </View>
          {week ? <NavRow label={t.tabEditAnswers} icon="clipboard-list" onPress={() => router.push('/coach-start' as Href)} c={c} /> : null}
        </>
      ) : null}
    </ScrollView>
  );
}

function ErrorState({ title, detail, onRetry, c }: { title: string; detail: string; onRetry: () => void; c: Palette }) {
  const t = coachCopy(useAppCoachLocale());
  return <View style={[st.error, { backgroundColor: c.warnBg, borderColor: c.warnLine }]}><Text style={[TYPE.card, { color: c.ink }]}>{title}</Text><Text style={[TYPE.body, { color: c.muted }]}>{detail}</Text><Press accessibilityRole="button" onPress={onRetry} style={[st.retry, { backgroundColor: c.card, borderColor: c.line }]}><Icon name="rotate-ccw" size={16} color={c.link} /><Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>{t.recheck}</Text></Press></View>;
}

function NavRow({ label, icon, onPress, c }: { label: string; icon: IconName; onPress: () => void; c: Palette }) {
  return <Press accessibilityRole="button" onPress={onPress} style={[st.navRow, { backgroundColor: c.card, boxShadow: c.float }]}><Icon name={icon} size={19} color={c.link} /><Text style={[TYPE.body, { flex: 1, color: c.ink, fontWeight: '600' }]}>{label}</Text><Icon name="chevron-right" size={17} color={c.muted} /></Press>;
}

/** 주간 리뷰(U37) — 일요일 저녁 ~ 월요일, [확인]하면 접힌다. */
function ReviewCard({ review, which, onDone }: { review: WeekReview; which: 'this' | 'last' | 'older'; onDone: () => void }) {
  const c = usePalette();
  const t = coachCopy(useAppCoachLocale());
  const [busy, setBusy] = useState(false);
  const ack = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await rpc<{ ok: true } | { error: string }>('coach.ackWeeklyReview', review.weekStart);
      if ('error' in r) toast(r.error || t.tryAgain);
      else onDone();
    } catch {
      toast(t.weakTap);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[SURFACE.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[st.kicker, { color: c.link }]}>{which === 'this' ? t.reviewThisWeek : which === 'last' ? t.reviewLastWeek : t.reviewWeekOf(Number(review.weekStart.slice(5, 7)), Number(review.weekStart.slice(8, 10)))}</Text>
      <Text style={[TYPE.section, { color: c.ink }]}>{review.planned ? t.reviewDone(review.planned, review.done) : t.reviewRestWeek}</Text>
      <View style={{ gap: 4 }}>
        {review.lines.map((l) => (
          <Text key={l} style={[TYPE.body, { color: c.ink }]}>
            {l}
          </Text>
        ))}
      </View>
      <Press accessibilityRole="button" disabled={busy} onPress={() => void ack()} style={[st.reviewAck, { backgroundColor: c.skyTint }]}>
        <Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>{t.reviewAck}</Text>
      </Press>
    </View>
  );
}

/** 오늘 계획(크게) — 무엇을 · 왜 · [시작]. 운동 날인데 체크인 전이면 체크인부터(오늘 상태를 알아야 맞춘다), 시작 단추는 밑에 그대로 */
function TodayCard({ slot, state, checkedIn, onDone }: { slot: DaySlot; state: SlotState; checkedIn: boolean; onDone: () => void }) {
  const c = usePalette();
  const locale = useAppCoachLocale();
  const t = coachCopy(locale);
  const [busy, setBusy] = useState(false);
  /* 하루의 주인(U38) — 사용자가 가져간 오늘을 코치에게 돌려준다 */
  const takeBack = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await rpc<{ ok: true } | { error: string }>('coach.takeBackToday');
      if ('error' in r) toast(r.error);
      else onDone();
    } catch {
      toast(t.weakTap);
    } finally {
      setBusy(false);
    }
  };
  const starts = startsOf(slot);
  const needCheckin = !checkedIn && starts.some((x) => x.kind === 'train');
  /* 칸 글 · 까닭 · 시작 단추는 서버 값(종류)에서 앱 언어로 — 한국어는 예전과 같은 글(lib/coach/card-copy.ts cardSlotLine · coach/i18n.ts reasonText) */
  const why = reasonTexts(t, slot.reasons);
  const main = needCheckin
    ? { label: t.todayCheckin, onPress: () => openCheckin() }
    : starts[0]
      ? { label: t.startLabel[starts[0].kind], onPress: () => pushOpen(starts[0].path as Href) }
      : null;
  const more = needCheckin ? starts : starts.slice(1);
  return <>
    <View style={[SURFACE.card, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <Text style={[st.kicker, { color: c.link }]}>TODAY&apos;S FOCUS</Text>
      <Text style={[TYPE.hero, { color: c.ink }]}>{cardSlotLine(slot, locale)}</Text>
      <Text style={[TYPE.body, { color: c.muted }]}>{why.length ? why.join(' · ') : t.todayDefaultWhy}</Text>
      {state === 'done' ? <Text style={[TYPE.buttonCompact, { color: c.ok }]}>{t.todayDidSome}</Text> : null}
      {slot.owner === 'user' ? <Text style={[TYPE.body, { color: c.muted }]}>{t.todayUserOwned}</Text> : null}
      {needCheckin ? <Text style={[TYPE.body, { color: c.muted }]}>{t.todayCheckinNeeded}</Text> : null}
      {main ? <ActionButton label={main.label} onPress={main.onPress} /> : null}
    </View>
    {more.length || slot.owner === 'user' ? <View style={st.extraActions}>
      {more.map((x) => <Press key={x.kind} accessibilityRole="link" onPress={() => pushOpen(x.path as Href)} style={st.link}><Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>{t.startLabel[x.kind]} →</Text></Press>)}
      {slot.owner === 'user' ? <Press accessibilityRole="button" disabled={busy} onPress={() => void takeBack()} style={st.link}><Text style={[TYPE.body, { color: c.link, fontWeight: '600' }]}>{t.todayTakeBack}</Text></Press> : null}
    </View> : null}
    <SectionHead title={t.todayWhyHeading} />
    <View style={[st.reasonCard, { backgroundColor: c.card, boxShadow: c.float }]}>
      <View style={st.reasonRow}><Icon name="calendar-days" size={20} color={c.link} /><View style={{ flex: 1, gap: 4 }}><Text style={[TYPE.card, { color: c.ink }]}>{why.length ? why.join(' · ') : t.todayWhyDefault}</Text><Text style={[TYPE.body, { color: c.muted }]}>{t.todayWhySub}</Text></View></View>
    </View>
  </>;
}

const st = StyleSheet.create({
  introIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: RADIUS.card, overflow: 'hidden' },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  link: { minHeight: 44, justifyContent: 'center' },
  loading: { marginTop: 70 },
  setting: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 5 },
  startCard: SURFACE.card,
  error: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 8 },
  retry: { minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, marginTop: 4 },
  navRow: { minHeight: 54, borderRadius: 16, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  extraActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  reasonCard: { borderRadius: RADIUS.card, paddingHorizontal: SPACE.pad, paddingTop: SPACE.pad },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingBottom: 13 },
  reviewAck: { minHeight: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 5 },
});
