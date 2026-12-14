import { ActionButton } from '~/shell/action-button';
import * as Haptics from 'expo-haptics';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { withJosa } from '@/lib/korean';
import type { ProgramCardProps, ProgramResult } from '@/lib/program/load';
import { isScheduledOnly, programDef, type PerWeek } from '@/lib/program/program';
import { act } from '~/mechanics/parts';
import { RADIUS, withAlpha, type Palette } from '~/lib/ui';
import { Card, s, type TodayActions } from './parts';
import { RepinSheet } from './program-start';
import { Press } from '~/shell/press';
import { Icon, type IconName } from '~/shell/icon';
import { OVER, OVER_SHADOW, PhotoFace, PROGRAM_COVERS } from '~/training/program-cards';
import { toWeight } from '@/lib/units';
import { useWeightUnit } from '~/lib/weight-unit';
import { ProgramSessionList } from '~/training/program/session-list';

/**
 * 진행 중인 프로그램 카드(2026-12-05 김민 확정 시안, 2026-12-06 '오늘 운동' 화면을 합침) — 사진 · 이름 → 오늘(다음) 세션 · 진행 → 할 수 있는 날은
 * 오늘 운동 목록(누르면 자세 영상 · 바꾸기) + [운동 시작], 그 밖의 날은 상태 한 줄 + 단추. 자주 안 쓰는 일(프로그램 보기 · 건너뛰기 · 체크인 고치기 ·
 * 고정 운동 바꾸기 · 그만두기)은 사진 위 ⋯ 메뉴. 고정 운동 바꾸기는 운동을 고르는 프로그램에만(파운데이션은 세션마다 운동이 정해져 있다).
 */
export function ProgramCardView({ p, c, a, both }: { both?: boolean; p: ProgramCardProps; c: Palette; a: TodayActions }) {
  /* 확인 뒤 서버 동작 중 — '넘기는 중…' 등 */
  const { fontScale } = useWindowDimensions();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [repin, setRepin] = useState(false);
  /* [운동 시작]을 두 번 눌러 운동 화면이 둘 쌓이지 않게 — 이 화면으로 돌아오면 풀린다 */
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, [])
  );
  const startWorkout = () => {
    if (opening.current) return;
    opening.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    /* 판을 여는 것은 운동 화면이 한다(?start=program) — 워밍업 · 쉬는 날 · 이미 열린 판은 서버 답대로 */
    router.push({ pathname: '/workout' as never, params: { start: 'program' } });
  };

  const def = p.programId ? programDef(p.programId) : null;
  const scheduled = def ? isScheduledOnly(def, p.perWeek as PerWeek) : false;
  const cover = p.programId ? PROGRAM_COVERS[p.programId as keyof typeof PROGRAM_COVERS] : undefined;
  const weeks = def?.weeks ?? Math.round(p.total / Math.max(1, p.perWeek));

  const going = p.kind === 'go';
  const finishedToday = p.todayState === 'finished';
  const active = p.todayState === 'active';
  const resting = p.kind === 'rest' || p.kind === 'painWait';
  const upNext = finishedToday || resting || p.kind === 'otherMode';
  const session = p.kind === 'done' ? '다 마쳤어요' : finishedToday ? (p.nextLabel ?? '다 마쳤어요') : p.dayLabel;

  /** 확인 창을 띄우고 서버 동작 — 끝나면 화면을 다시 읽는다 */
  const confirm = (head: string, detail: string, label: string, pendingLabel: string, action: string, arg?: unknown, destructive = false) =>
    Alert.alert(head, detail, [
      { text: '취소', style: 'cancel' },
      {
        text: label,
        style: destructive ? 'destructive' : 'default',
        onPress: () => {
          void (async () => {
            setPending(pendingLabel);
            setError(null);
            const r = await act<{ ok: true }>(action, ...(arg === undefined ? [] : [arg]));
            setPending(null);
            if ('error' in r) return setError(r.error);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            await a.reload();
          })();
        },
      },
    ]);

  const menu = () => {
    const items: { label: string; run: () => void; danger?: boolean }[] = [];
    if (p.programId) items.push({ label: '프로그램 보기', run: () => router.push(`/training/program/${p.programId}` as Href) });
    if (going && !finishedToday && !active)
      items.push({
        label: '이 세션 건너뛰기',
        run: () =>
          confirm(
            `${withJosa(p.dayLabel, '을/를')} 건너뛸까요?`,
            `건너뛴 세션은 완료로 세지 않아요. 지금 완료 ${p.completed} · 건너뜀 ${p.skipped}.`,
            '건너뛰기',
            '넘기는 중…',
            'program.skipProgramDay',
            { day: p.day }
          ),
      });
    items.push({ label: '체크인 고치기', run: a.checkin });
    if (!scheduled && p.pinned.length > 0) items.push({ label: '고정 운동 바꾸기', run: () => setRepin(true) });
    items.push({
      label: '그만두기',
      danger: true,
      run: () =>
        confirm(
          '프로그램을 그만둘까요?',
          '지금 하던 프로그램은 여기서 끝나요. 기록은 남아요.',
          '그만두기',
          '그만두는 중…',
          'program.stopProgram',
          undefined,
          true
        ),
    });
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...items.map((x) => x.label), '취소'],
        cancelButtonIndex: items.length,
        destructiveButtonIndex: items.findIndex((x) => x.danger),
      },
      (i) => items[i]?.run()
    );
  };

  /* 오늘 상태 한 줄 · 단추 */
  type Tone = 'go' | 'warn' | 'rest' | 'done';
  let tone: Tone = 'go';
  let icon: IconName = 'target';
  let state = '';
  let detail: string | null = null;
  let button: ReactNode = null;
  if (finishedToday) {
    tone = 'done';
    icon = 'circle-check';
    state = '오늘 운동을 마쳤어요';
  } else if (active) {
    icon = 'play';
    state = '운동 중이에요';
    button = <ActionButton icon="play" label="운동 이어서 하기" busy={a.starting} onPress={() => a.start(true)} />;
  } else if (going) {
    state = '오늘 할 수 있는 운동이 없어요';
    if (p.canStart) button = <ActionButton icon="play" label={both ? '프로그램 시작' : '운동 시작'} onPress={startWorkout} />;
  } else if (p.kind === 'needCheckin') {
    tone = 'warn';
    icon = 'circle-alert';
    state = '체크인하면 오늘 운동이 정해져요';
    button = <ActionButton label="체크인하기" onPress={a.checkin} />;
  } else if (p.kind === 'rest') {
    tone = 'rest';
    icon = 'moon';
    state = '오늘은 쉬어요';
    detail = p.restText;
    button = (
      <ActionButton
        tone="secondary"
        label="그래도 오늘 할래요"
        disabled={pending != null}
        onPress={() =>
          confirm(p.restText ? `${p.restText}. 그래도 할까요?` : '그래도 할까요?', '가볍게 하고, 아프면 바로 멈춰요.', '할래요', '바꾸는 중…', 'program.overrideProgramRest')
        }
      />
    );
  } else if (p.kind === 'painWait') {
    tone = 'rest';
    icon = 'moon';
    state = '통증 기록이 있어 기다려요';
  } else if (p.kind === 'otherMode') {
    tone = 'rest';
    icon = 'info';
    state = '오늘은 다른 운동을 했어요';
  } else {
    tone = 'done';
    icon = 'circle-check';
    state = '프로그램을 다 마쳤어요';
  }
  const toneBg = { go: c.skyTint, warn: c.warnBg, rest: c.chip, done: withAlpha(c.ok, 0.14) }[tone];
  const toneFg = { go: c.link, warn: c.warn, rest: c.muted, done: c.ok }[tone];
  const progress = p.total > 0 ? p.completed / p.total : 0;

  return (
    <View style={[st.card, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
      <View key={fontScale} style={st.photo}>
        {cover ? <PhotoFace source={cover} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: '#123049' }]} />}
        <View style={st.live}>
          <View style={st.dot} />
          <Text style={st.liveText}>진행 중</Text>
        </View>
        <Press accessibilityRole="button" accessibilityLabel="프로그램 메뉴" hitSlop={6} onPress={menu} style={st.more}>
          <Icon name="ellipsis" size={18} color={OVER.ink} />
        </Press>
        <View style={st.name}>
          <Text lineBreakStrategyIOS="hangul-word" style={st.nameText}>
            {p.name}
          </Text>
          <Text style={st.meta}>
            {weeks}주 · 주 {p.perWeek}회
          </Text>
        </View>
      </View>

      <View style={st.body}>
        <View style={{ gap: 6 }}>
          <View style={st.sesRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.tiny, { color: c.muted, fontWeight: '600' }]}>{upNext ? '다음 세션' : '오늘 할 세션'}</Text>
              <Text accessibilityRole="header" style={[st.session, { color: c.ink }]}>
                {session}
              </Text>
            </View>
            <Text style={[s.small, s.num, { color: c.muted }]}>
              <Text style={{ color: c.ink, fontWeight: '700' }}>{p.completed}</Text> / {p.total}
            </Text>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="프로그램 진행"
            accessibilityValue={{ min: 0, max: p.total, now: p.completed }}
            style={[st.track, { backgroundColor: c.line }]}
          >
            <View style={{ width: `${progress * 100}%`, height: '100%', borderRadius: 3, backgroundColor: c.action }} />
          </View>
        </View>

        {/* 평소 날('오늘 할 수 있어요')은 단추가 말해 준다 — 상태 줄은 쉬는 날 · 체크인 같은 예외만(2026-12-06 김민) */}
        {going && p.canStart && !finishedToday && !active ? null : (
          <View style={[st.state, { backgroundColor: toneBg }]}>
            <Icon name={icon} size={17} color={toneFg} />
            <Text style={[s.bodyBold, { flex: 1, color: c.ink }]}>
              {state}
              {detail ? <Text style={{ color: c.muted, fontWeight: '400' }}> · {detail}</Text> : null}
            </Text>
          </View>
        )}
        {going && !finishedToday && p.caution ? <Text style={[s.small, { color: c.ink }]}>{p.caution}</Text> : null}
        {going && p.canStart && !finishedToday && !active && p.rows.length > 0 ? <ProgramSessionList p={p} c={c} reload={a.reload} editable /> : null}
        {button ? <View key={`action-${fontScale}`}>{button}</View> : null}
        {pending ? <Text style={[s.small, { color: c.muted }]}>{pending}</Text> : null}
        {error ? <Text style={[s.small, { color: c.danger }]}>{error}</Text> : null}
      </View>
      {repin ? <RepinSheet pinned={p.pinned} onClose={() => setRepin(false)} c={c} a={a} /> : null}
    </View>
  );
}

/** 프로그램을 다 마쳤을 때(웹 program-done.tsx) — 큰 운동의 추정 최대, 기본기는 다음 길 */
export function ProgramDoneView({ result, c }: { result: ProgramResult; c: Palette }) {
  const unit = useWeightUnit();
  return (
    <Card c={c}>
      <View style={{ gap: 4 }}>
        <Text style={[s.smallBold, { color: c.muted }]}>{result.basics ? '입문 프로그램' : '근력 · 파워 프로그램'}</Text>
        <Text style={[s.title, { color: c.ink }]}>다 마쳤어요</Text>
        <Text style={[s.body, { color: c.muted }]}>
          {result.name} · 완료 {result.completed} · 건너뜀 {result.skipped} · {result.weeks}주 걸렸어요
        </Text>
      </View>
      {result.basics ? (
        <Text style={[s.body, { color: c.ink }]}>
          자세가 익숙해졌으면 무게를 더할 때예요. 이제 근력 · 파워 프로그램을 고를 수 있어요. 만 16세 전이면 가장 무거운 운동은 빼고, 세트마다 3개씩
          남기고 해요.
        </Text>
      ) : null}
      {result.lifts.map((l, i) => {
        const changed = l.from != null && l.to != null && l.to !== l.from;
        return (
          <View key={l.label} style={[st.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.tiny, { color: c.muted }]}>{l.label} · 추정 최대</Text>
              <Text numberOfLines={1} style={[s.bodyBold, { color: c.ink }]}>
                {l.title}
              </Text>
            </View>
            {l.from != null && l.to != null ? (
              changed ? (
                <Text style={[s.bodyBold, s.num, { color: c.link }]}>
                  {Math.round(toWeight(l.from, unit))} → {Math.round(toWeight(l.to, unit))}
                  {unit}
                </Text>
              ) : (
                <Text style={[s.small, { color: c.muted }]}>이번엔 그대로예요</Text>
              )
            ) : (
              <Text style={[s.small, { color: c.muted }]}>기록이 모자라요</Text>
            )}
          </View>
        );
      })}
      {/* 웹 program-done.tsx 의 끝 줄 — 고르기 입구가 바로 밑에 있다 */}
      <Text style={[s.small, { color: c.muted }]}>다음 프로그램은 바로 밑에서 골라요.</Text>
    </Card>
  );
}

const st = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  card: { borderRadius: RADIUS.card, overflow: 'hidden' },
  photo: { minHeight: 216, paddingTop: 68, justifyContent: 'flex-end' },
  live: { position: 'absolute', left: 14, top: 14, flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: 'rgba(15,23,42,0.55)' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4ade80' },
  liveText: { color: OVER.ink, fontSize: 12, fontWeight: '700' },
  more: { position: 'absolute', right: 12, top: 10, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,23,42,0.55)' },
  name: { paddingHorizontal: 16, paddingBottom: 14, gap: 3 },
  nameText: { ...OVER_SHADOW, color: OVER.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  meta: { ...OVER_SHADOW, color: OVER.meta, fontSize: 12, fontWeight: '600' },
  body: { padding: 16, gap: 14 },
  sesRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  session: { fontSize: 18, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  state: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
});
