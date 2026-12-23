import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  VELO_END,
  VELO_EFFORT_STEP,
  VELO_STOP_LABEL,
  WB_CONFIG,
  WB_MOUND,
  foldAllows,
  veloSessionType,
  type VeloDayView,
  type VeloSet,
  type VeloSkipReason,
  type VeloStopReason,
  type VeloView,
} from '@/lib/mechanics/throwing-velo';
import {
  VELO_BLOCK_TITLE,
  VELO_SOURCE_LABEL,
  setInputs,
  setMedia,
  setRest,
  veloItemsOf,
  type VeloInput,
  type VeloItemPlan,
  type VeloSetPlan,
} from '@/lib/mechanics/throwing-velo-plan';
import type { VeloMediaView } from '@/lib/mechanics/velocity-media';
import { EFFORT_CHIPS } from '@/lib/pitch-effort';
import { withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { showAppAlert, showAppMenu } from '~/shell/app-dialog';
import { Press } from '~/shell/press';
import { SectionHead, s } from '~/training/screen';
import { ExerciseVideo } from '~/workout/parts';
import { Badge, Check, Chip, ErrorLine, Field, Reason, ValueRow, u, type VeloWrite } from './velocity-ui';

/**
 * 비시즌 구속 훈련 16주 일정 — 오늘 연 훈련을 한 동작씩(VELO-16W-01). 지금 동작 · 시범 · 처방 값(출처) · 세트마다 실제 값 · 휴식 타이머 ·
 * 다음 동작 · 건너뛰기(까닭) · 멈춤 · 마침. 순서 · 막힘(제한 · 연속 투구 · 나이)은 서버가 판단하고(mechanics.velocityStep) 이 화면은 그 판단을 보인다.
 * 제한(접는 날)이면 던지는 날은 멈춤과 지난 기록 보기만 남는다 — 앱을 다시 켜도 같다(서버가 day.blocked.fold 를 다시 보낸다).
 * 경기 · 무투구 날의 던지지 않는 동작은 이어 간다(foldAllows — 서버와 같은 함수).
 */

export type VeloLogRow = { id: string; sessionType: string; pitchCount: number };
export type VeloScreenView = VeloView & { media: Record<string, VeloMediaView>; logsToday: VeloLogRow[] };
export type VeloReasons = { skip: { key: string; label: string }[]; stop: { key: string; label: string }[] };

const INPUT_LABEL: Record<VeloInput, string> = {
  reps: '실제 횟수',
  feet: '거리(피트)',
  yards: '거리(야드)',
  seconds: '시간(초)',
  effort: '체감 강도(%)',
  speed: '구속(km/h · 잰 때만)',
  note: '메모',
};

const setKeyOf = (item: string, set: string) => `${item}#${set}`;
const recorded = (day: VeloDayView, item: VeloItemPlan, set: VeloSetPlan) => day.sets.find((x) => x.k === setKeyOf(item.id, set.key)) ?? null;
const itemFull = (day: VeloDayView, item: VeloItemPlan) => item.sets.length > 0 && item.sets.every((st) => !!recorded(day, item, st));
const skipped = (day: VeloDayView, item: VeloItemPlan) => day.skips.some((x) => x.item === item.id);
const maxSetEffort = (day: VeloDayView) => day.sets.reduce<number | null>((m, x) => (x.effort != null && (m == null || x.effort > m) ? x.effort : m), null);

/** 기록한 세트 한 줄 — 적은 칸만 */
function setLine(x: VeloSet) {
  const parts: string[] = [];
  if (x.reps != null) parts.push(`${x.reps}회`);
  if (x.feet != null) parts.push(`${x.feet}피트`);
  if (x.yards != null) parts.push(`${x.yards}야드`);
  if (x.seconds != null) parts.push(`${x.seconds}초`);
  if (x.effort != null) parts.push(`강도 ${x.effort}%`);
  if (x.speed != null) parts.push(`${x.speed}km/h`);
  if (x.ball) parts.push(x.ball);
  if (x.note) parts.push(x.note);
  return parts.length ? parts.join(' · ') : '확인';
}

/** 5% 단위 체감 강도 — 고르기 전에는 비어 있다(새 기본값을 만들지 않는다). 가장 낮은 값은 앱의 다른 강도 칸과 같다 */
const EFFORTS = Array.from({ length: 100 / VELO_EFFORT_STEP }, (_, k) => (k + 1) * VELO_EFFORT_STEP).filter((v) => v >= EFFORT_CHIPS[0]);
export function chooseEffort(title: string, message: string, onPick: (effort: number) => void) {
  const options = [...EFFORTS].reverse().map((v) => `${v}%`);
  showAppMenu({ title, message, options: [...options, '취소'], cancelButtonIndex: options.length }, (i) => {
    if (i < 0 || i >= options.length) return;
    onPick([...EFFORTS].reverse()[i]);
  });
}

export function EffortStepper({ value, onChange, c }: { value: number | null; onChange: (v: number | null) => void; c: Palette }) {
  /* 처음 값은 사람이 목록에서 고른다(미리 채운 값 없음) — 고른 뒤에만 5%씩 조정 */
  const pick = () => chooseEffort('체감 강도', '오늘 실제로 느낀 강도를 고릅니다.', onChange);
  const down = () => (value == null ? pick() : onChange(Math.max(EFFORTS[0], value - VELO_EFFORT_STEP)));
  const up = () => (value == null ? pick() : onChange(Math.min(100, value + VELO_EFFORT_STEP)));
  return (
    <View style={{ gap: 4 }}>
      <Text style={[s.tiny, { color: c.muted }]}>체감 강도(%)</Text>
      <View style={[u.line, { gap: 12 }]}>
        <Press accessibilityRole="button" accessibilityLabel="체감 강도 5% 낮추기" onPress={down} style={[st.round, { backgroundColor: c.chip }]}>
          <Text style={[s.bodyBold, { color: c.ink }]}>−</Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel={value == null ? '체감 강도 고르기' : `체감 강도 ${value}%, 다시 고르기`} onPress={pick} style={st.textBtn}>
          <Text accessibilityLiveRegion="polite" style={[s.bodyBold, { color: value == null ? c.link : c.ink, minWidth: 64, textAlign: 'center' }]}>
            {value == null ? '고르기' : `${value}%`}
          </Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel="체감 강도 5% 높이기" onPress={up} style={[st.round, { backgroundColor: c.chip }]}>
          <Text style={[s.bodyBold, { color: c.ink }]}>+</Text>
        </Press>
      </View>
    </View>
  );
}

/** 세트 뒤 휴식 — 원문에 있는 초만. 끝나면 알리고 사라진다(소리 없음) */
function RestTimer({ end, total, onDone, c }: { end: number; total: number; onDone: () => void; c: Palette }) {
  const [left, setLeft] = useState(total);
  /* 끝나는 시각이 정해져 있어 다시 그려져 타이머를 새로 걸어도 남은 시간은 같다 */
  useEffect(() => {
    const id = setInterval(() => {
      const l = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) {
        clearInterval(id);
        onDone();
      }
    }, 500);
    return () => clearInterval(id);
  }, [end, onDone]);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <View accessibilityLiveRegion="polite" style={[s.notice, { backgroundColor: withAlpha(c.link, 0.1), alignItems: 'center' }]}>
      <Text style={[s.bodyBold, { color: c.link }]}>{`쉬는 시간 ${mm}:${ss}`}</Text>
      <Text style={[s.small, { color: c.muted, flex: 1 }]}>{`원문 ${total}초`}</Text>
      <Press accessibilityRole="button" accessibilityLabel="쉬는 시간 끝내기" onPress={onDone} style={st.textBtn}>
        <Text style={[s.smallBold, { color: c.link }]}>건너뛰기</Text>
      </Press>
    </View>
  );
}

export function MediaBox({ media, c }: { media: VeloMediaView | undefined; c: Palette }) {
  if (!media || media.status === 'none') return null;
  if (media.status === 'pending')
    return (
      <View style={[s.notice, { backgroundColor: c.chip, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }]}>
        <Text style={[s.smallBold, { color: c.ink }]}>{media.title}</Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
          {media.body}
        </Text>
      </View>
    );
  return (
    <View style={{ gap: 4 }}>
      <ExerciseVideo path={media.videoPath} referenceVideoId={media.referenceVideoId} aspectRatio={media.aspectRatio} height={220} />
      <Text style={[s.tiny, { color: c.muted }]}>{`시범 · ${media.title}`}</Text>
    </View>
  );
}

/** 동작에 딸린 시범 열쇠 — 웨이트 묶음(A1 · A2)은 세트마다 운동이 달라 둘 이상이다 */
export const mediaKeysOf = (item: VeloItemPlan) => [...new Set([item.media, ...item.sets.map((x) => setMedia(item, x))])].filter((k): k is string => !!k);

/** 동작 하나의 처방(읽기만) — 미리보기 · 오늘 훈련이 같이 쓴다. 미리보기(allMedia)는 묶음의 시범을 모두, 오늘 훈련은 지금 적을 세트의 것을 따로 보인다 */
export function ItemFacts({ item, media, allMedia, c }: { item: VeloItemPlan; media: Record<string, VeloMediaView>; allMedia?: boolean; c: Palette }) {
  const keys = allMedia ? mediaKeysOf(item) : item.media ? [item.media] : [];
  return (
    <View style={{ gap: 8 }}>
      <View style={u.line}>
        <Badge label={VELO_BLOCK_TITLE[item.block]} c={c} />
        {item.original ? <Text style={[s.small, { color: c.muted }]}>{item.original}</Text> : null}
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.bodyBold, { color: c.ink }]}>
        {item.label}
      </Text>
      {keys.map((k) => (
        <MediaBox key={k} media={media[k]} c={c} />
      ))}
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.ink }]}>
        {item.how}
      </Text>
      {item.values.length ? (
        <View style={{ gap: 2 }}>
          {item.values.map((v) => (
            <ValueRow key={v.label} label={v.label} value={v.value} c={c} />
          ))}
        </View>
      ) : null}
      {item.caution ? <Reason text={item.caution} c={c} /> : null}
      {item.locked ? <Reason text={item.locked} tone="danger" c={c} /> : null}
      <Text lineBreakStrategyIOS="hangul-word" style={[s.tiny, { color: c.muted }]}>
        {[item.equipment.length ? `준비물 · ${item.equipment.join(', ')}` : null, `원문 ${item.pages}쪽`].filter(Boolean).join('\n')}
      </Text>
    </View>
  );
}

/* ------------------------------- 오늘 훈련(열린 날) ------------------------------- */

export function VeloRoutineDay({ velo, reasons, write, fresh, c }: { velo: VeloScreenView; reasons: VeloReasons; write: VeloWrite; fresh: boolean; c: Palette }) {
  const day = velo.day!;
  const items = veloItemsOf(day.plan);
  const cur = day.pos === VELO_END ? null : (items.find((it) => it.id === day.pos) ?? null);
  const off = !fresh || !!write.busy;
  const fold = day.blocked.fold ?? day.blocked.gate;
  /*
   * 제한이면 멈춤과 기록 보기만 — 단, 경기 · 무투구 날의 던지지 않는 동작은 이어 간다(서버와 같은 foldAllows). 남은 동작이 없으면 마칠 수 있다.
   * 나이 관문은 늘 멈춤만.
   */
  const stopOnly = !!fold && !!cur && (!!day.blocked.gate || !foldAllows(day.plan.code, cur));
  const [rest, setRest_] = useState<{ end: number; total: number } | null>(null);
  const [effort, setEffort] = useState<number | null>(null);

  const step = (key: string, op: string, extra: Record<string, unknown> = {}) =>
    write.run(key, 'mechanics.velocityStep', { runId: velo.runId, rev: velo.rev, token: day.token, op, ...extra });

  function stop() {
    const options = reasons.stop.map((r) => r.label);
    showAppMenu(
      { title: '오늘 훈련 멈추기', message: '멈춘 까닭을 고릅니다.\n지금까지 적은 기록은 남고, 남은 동작은 하지 않습니다.', options: [...options, '취소'], cancelButtonIndex: options.length },
      (i) => {
        if (i < 0 || i >= options.length) return;
        const why = reasons.stop[i].key as VeloStopReason;
        const send = (e: number | null) => void step('stop', 'stop', { why, effort: e });
        if (day.throws > 0 && day.log?.kind !== 'linked' && maxSetEffort(day) == null)
          chooseEffort('오늘 체감 강도', `오늘 ${day.throws}구를 던졌습니다.\n투구 기록에 남길 체감 강도를 고릅니다.`, (e) => send(e));
        else send(null);
      }
    );
  }
  function skip(item: VeloItemPlan) {
    const options = reasons.skip.map((r) => r.label);
    showAppMenu(
      {
        title: `${item.label} 건너뛰기`,
        message: '하지 못한 까닭을 고릅니다.\n통증이나 피로로 하지 못했다면 건너뛰지 말고 오늘 훈련을 멈춥니다.',
        options: [...options, '취소'],
        cancelButtonIndex: options.length,
      },
      (i) => {
        if (i < 0 || i >= options.length) return;
        void step(`skip:${item.id}`, 'skip', { item: item.id, why: reasons.skip[i].key as VeloSkipReason });
      }
    );
  }
  function confirmConsecutive() {
    showAppAlert('연속 투구 확인', '어제 공을 던졌습니다.\n오늘도 던지는 것을 코치가 확인했을 때만 진행합니다.', [
      { text: '취소', style: 'cancel' },
      { text: '코치가 확인했습니다', onPress: () => void step('consecutive', 'consecutive') },
    ]);
  }

  return (
    <View style={{ gap: 12 }}>
      <SectionHead title={`오늘 훈련 · ${day.n}일차 ${day.plan.title}`} desc={`${day.step}/${day.total}단계${day.plan.handNote ? `\n${day.plan.handNote}` : ''}`} c={c} />
      <View accessibilityLabel={`${day.total}단계 중 ${day.step}단계`} style={u.progress}>
        {items.map((it) => (
          <View
            key={it.id}
            style={[u.progressSeg, { backgroundColor: itemFull(day, it) || skipped(day, it) ? c.link : it.id === day.pos ? c.ink : c.line }]}
          />
        ))}
      </View>
      <ErrorLine text={write.error} c={c} />
      {fold ? (
        <View style={{ gap: 8 }}>
          <Reason text={stopOnly || !cur ? fold : `${fold}\n던지지 않는 동작은 이어서 기록할 수 있습니다.`} tone="danger" c={c} />
          {stopOnly ? <ActionButton label="오늘 훈련 멈추기" a11yLabel="오늘 훈련을 멈춤으로 기록" onPress={stop} disabled={off} busy={write.busy === 'stop'} /> : null}
        </View>
      ) : null}
      {!fold && day.blocked.consecutive ? (
        <View style={{ gap: 8 }}>
          <Reason text={day.blocked.consecutive} tone="link" c={c} />
          <ActionButton label="코치 확인 남기기" tone="secondary" compact onPress={confirmConsecutive} disabled={off} busy={write.busy === 'consecutive'} />
        </View>
      ) : null}
      {!fold && day.blocked.hybrid ? <HybridBox velo={velo} reason={day.blocked.hybrid} off={off} write={write} c={c} /> : null}
      {rest ? <RestTimer end={rest.end} total={rest.total} onDone={() => setRest_(null)} c={c} /> : null}

      {cur ? (
        <ItemRunner
          key={cur.id}
          item={cur}
          velo={velo}
          day={day}
          off={off}
          fold={stopOnly}
          restricted={!!fold}
          write={write}
          step={step}
          onRest={(sec) => setRest_({ end: Date.now() + sec * 1000, total: sec })}
          onSkip={() => skip(cur)}
          c={c}
        />
      ) : (
        <FinishPanel velo={velo} day={day} effort={effort} setEffort={setEffort} off={off} step={step} write={write} c={c} />
      )}

      {!stopOnly ? (
        <ActionButton label="오늘 훈련 멈추기" a11yLabel="오늘 훈련을 멈춤으로 기록" tone="secondary" compact onPress={stop} disabled={off} busy={write.busy === 'stop'} />
      ) : null}
      <DoneList day={day} items={items} c={c} />
    </View>
  );
}

function ItemRunner({
  item,
  velo,
  day,
  off,
  fold,
  restricted,
  write,
  step,
  onRest,
  onSkip,
  c,
}: {
  item: VeloItemPlan;
  velo: VeloScreenView;
  day: VeloDayView;
  off: boolean;
  /** 멈춤만 남은 상태(던지는 날의 제한 · 나이 관문) */
  fold: boolean;
  /** 제한이 있다(던지는 동작은 어느 날이든 막힌다) */
  restricted: boolean;
  write: VeloWrite;
  step: (key: string, op: string, extra?: Record<string, unknown>) => Promise<unknown>;
  onRest: (sec: number) => void;
  onSkip: () => void;
  c: Palette;
}) {
  const full = itemFull(day, item);
  const blockedThrow = item.throwing && (restricted || !!day.blocked.consecutive || !!day.blocked.hybrid);
  const coachText = day.coach[item.id];
  const needsCoach = !!item.needsCoach && item.id !== WB_MOUND && !coachText;
  /* 처음 적을 세트는 앞에서부터 — 고치기는 적은 세트를 누른다 */
  const nextSet = item.sets.find((x) => !recorded(day, item, x)) ?? null;
  const [editing, setEditing] = useState<string | null>(null);
  const openSet = item.id === WB_CONFIG ? null : (item.sets.find((x) => x.key === editing) ?? nextSet);

  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <ItemFacts item={item} media={velo.media} c={c} />

      {item.id === WB_CONFIG ? (
        <View style={{ gap: 8 }}>
          <Text style={[s.smallBold, { color: c.muted }]}>코치와 정한 구성</Text>
          <View style={s.wrap}>
            {(['short', 'long'] as const).map((f) => (
              <Chip
                key={f}
                label={f === 'short' ? '짧은 구성(5 · 6 · 4oz)' : '전체 구성(5→6→7→5→4→3oz)'}
                on={day.form === f}
                disabled={off || fold}
                onPress={() => void step(`form:${f}`, 'form', { form: f })}
                c={c}
              />
            ))}
          </View>
        </View>
      ) : null}

      {item.needsCoach && item.id !== WB_MOUND ? <CoachBox item={item} text={coachText ?? null} off={off} step={step} c={c} /> : null}

      {item.block === 'game' && item.id === 'game.team' ? <GameBox velo={velo} day={day} off={off} step={step} c={c} /> : null}

      <View style={{ gap: 8 }}>
        {item.sets.map((x) => {
          const rec = recorded(day, item, x);
          const media = setMedia(item, x);
          const open = openSet?.key === x.key && !fold && !needsCoach && !blockedThrow && !item.locked && !x.locked;
          return (
            <View key={x.key} style={[st.setRow, { borderColor: open ? withAlpha(c.link, 0.5) : c.line }]}>
              <View style={u.line}>
                <Text style={[s.smallBold, { color: c.ink, flexShrink: 1 }]}>{x.label}</Text>
                {x.ball ? <Badge label={x.ball} c={c} /> : null}
                {rec ? <Badge label="기록함" tone="link" c={c} /> : null}
              </View>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {`목표 · ${x.target.text} (${VELO_SOURCE_LABEL[x.target.source]})`}
              </Text>
              {/* 웨이트 묶음(A1 · A2)처럼 세트마다 운동이 다르면 지금 적을 세트의 시범만 */}
              {open && media && media !== item.media ? <MediaBox media={velo.media[media]} c={c} /> : null}
              {x.locked ? <Reason text={x.locked} tone="danger" c={c} /> : null}
              {rec && !open ? (
                <Press accessibilityRole="button" accessibilityLabel={`${x.label} 기록 고치기, ${setLine(rec)}`} onPress={() => setEditing(x.key)} disabled={off || fold} style={st.textBtn}>
                  <Text style={[s.small, { color: c.ink }]}>{`실제 · ${setLine(rec)}`}</Text>
                  <Text style={[s.smallBold, { color: c.link }]}>고치기</Text>
                </Press>
              ) : null}
              {open ? (
                <SetEntry
                  key={`${x.key}:${rec?.at ?? 'new'}`}
                  item={item}
                  set={x}
                  prev={rec}
                  off={off}
                  busy={write.busy === `rec:${item.id}#${x.key}`}
                  onSave={async (values) => {
                    const r = await step(`rec:${item.id}#${x.key}`, 'record', { item: item.id, set: x.key, values });
                    if (r && typeof r === 'object' && 'ok' in r) {
                      setEditing(null);
                      const sec = setRest(item, x);
                      if (!rec && sec && sec > 0) onRest(sec);
                    }
                  }}
                  c={c}
                />
              ) : null}
            </View>
          );
        })}
      </View>

      {!fold ? (
        <View style={{ gap: 8 }}>
          <ActionButton
            label="다음 동작"
            a11yLabel={`${item.label} 끝내고 다음 동작으로`}
            onPress={() => void step(`advance:${item.id}`, 'advance', { from: item.id })}
            disabled={off || !full}
            busy={write.busy === `advance:${item.id}`}
          />
          {!full ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted, paddingHorizontal: 4 }]}>
              세트를 모두 기록하면 다음 동작으로 넘어갑니다. 다 하지 못했으면 까닭을 골라 건너뜁니다.
            </Text>
          ) : null}
          <ActionButton label="건너뛰기" tone="secondary" compact onPress={onSkip} disabled={off} busy={write.busy === `skip:${item.id}`} />
        </View>
      ) : null}
    </View>
  );
}

function CoachBox({ item, text, off, step, c }: { item: VeloItemPlan; text: string | null; off: boolean; step: (key: string, op: string, extra?: Record<string, unknown>) => Promise<unknown>; c: Palette }) {
  const [draft, setDraft] = useState(text ?? '');
  const [edit, setEdit] = useState(!text);
  async function save() {
    const r = await step(`coach:${item.id}`, 'coach', { item: item.id, text: draft });
    if (r && typeof r === 'object' && 'ok' in r) setEdit(false);
  }
  if (!edit && text)
    return (
      <Press accessibilityRole="button" accessibilityLabel={`코치 지정 내용 고치기, ${text}`} onPress={() => setEdit(true)} disabled={off} style={st.textBtn}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.ink, flex: 1 }]}>{`코치 지정 · ${text}`}</Text>
        <Text style={[s.smallBold, { color: c.link }]}>고치기</Text>
      </Press>
    );
  return (
    <View style={{ gap: 8 }}>
      <Reason text={item.needsCoach!} tone="link" c={c} />
      <Field label="코치가 정한 내용(120자 안)" value={draft} onChange={setDraft} numeric={false} c={c} />
      <ActionButton
        label="코치 지정 내용 남기기"
        tone="secondary"
        compact
        onPress={() => void save()}
        disabled={off || !draft.trim()}
      />
    </View>
  );
}

/**
 * 하이브리드 날(B · C) 강도 — 원문 13쪽(70~80%)과 15쪽(60~70%)이 달라 앱이 고르지 않는다. 코치가 정한 값을 한 번 남긴다(그 뒤로 바꾸지 않는다).
 * 오늘 훈련에서는 첫 던지는 동작 전에, 진행 요약에서는 아무 때나.
 */
export function HybridBox({ velo, reason, off, write, c }: { velo: Pick<VeloScreenView, 'runId' | 'rev'>; reason: string | null; off: boolean; write: VeloWrite; c: Palette }) {
  const [value, setValue] = useState<'60-70' | '70-80' | null>(null);
  const [coach, setCoach] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      {reason ? <Reason text={reason} tone="link" c={c} /> : null}
      <View style={s.wrap}>
        <Chip label="체감 60~70%(원문 15쪽)" on={value === '60-70'} onPress={() => setValue('60-70')} c={c} />
        <Chip label="체감 70~80%(원문 13쪽)" on={value === '70-80'} onPress={() => setValue('70-80')} c={c} />
      </View>
      <Check label="코치가 정한 하이브리드 날 강도입니다. 정한 뒤에는 바꾸지 않습니다." on={coach} onPress={() => setCoach((v) => !v)} c={c} />
      <ActionButton
        label="하이브리드 날 강도 남기기"
        tone="secondary"
        compact
        disabled={off || !value || !coach}
        busy={write.busy === 'hybridB'}
        onPress={() => void write.run('hybridB', 'mechanics.velocityStep', { runId: velo.runId, rev: velo.rev, op: 'hybridB', value, coach })}
      />
    </View>
  );
}

/** 경기 · 등판 날 — 투구 기록에 남긴 '경기' 기록을 잇거나 등판하지 않았다고 남긴다(같은 투구를 다시 더하지 않는다) */
function GameBox({ velo, day, off, step, c }: { velo: VeloScreenView; day: VeloDayView; off: boolean; step: (key: string, op: string, extra?: Record<string, unknown>) => Promise<unknown>; c: Palette }) {
  const games = velo.logsToday.filter((l) => l.sessionType === '경기');
  return (
    <View style={{ gap: 8 }}>
      <Text style={[s.smallBold, { color: c.muted }]}>실제 등판</Text>
      {day.game ? (
        <Text style={[s.body, { color: c.ink }]}>{day.game.appeared ? `등판 · 투구 기록 ${day.game.pitches ?? 0}구와 연결했습니다.` : '등판하지 않았다고 기록했습니다.'}</Text>
      ) : null}
      {games.length ? (
        games.map((g) => (
          <ActionButton
            key={g.id}
            label={`오늘 경기 기록(${g.pitchCount}구) 연결`}
            tone="secondary"
            compact
            onPress={() => void step(`game:${g.id}`, 'game', { appeared: true, logId: g.id })}
            disabled={off || day.game?.logId === g.id}
          />
        ))
      ) : (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
          등판했다면 투구 기록에 오늘 경기를 먼저 남긴 뒤 이 화면을 다시 엽니다. 같은 투구를 두 번 더하지 않습니다.
        </Text>
      )}
      <ActionButton
        label="등판하지 않았습니다"
        tone="secondary"
        compact
        onPress={() => void step('game:none', 'game', { appeared: false })}
        disabled={off || day.game?.appeared === false}
      />
    </View>
  );
}

function SetEntry({
  item,
  set,
  prev,
  off,
  busy,
  onSave,
  c,
}: {
  item: VeloItemPlan;
  set: VeloSetPlan;
  prev: VeloSet | null;
  off: boolean;
  busy: boolean;
  onSave: (values: Record<string, unknown>) => Promise<void>;
  c: Palette;
}) {
  const inputs = setInputs(item, set);
  const init = (f: 'reps' | 'feet' | 'yards' | 'seconds' | 'speed') => {
    const v = prev?.[f];
    return v != null ? String(v) : '';
  };
  const [vals, setVals] = useState<Record<string, string>>({
    reps: init('reps'),
    feet: init('feet'),
    yards: init('yards'),
    seconds: init('seconds'),
    speed: init('speed'),
    note: prev?.note ?? '',
    ball: prev?.ball ?? set.ball ?? '',
  });
  const [effort, setEffort] = useState<number | null>(prev?.effort ?? null);
  const [err, setErr] = useState<string | null>(null);
  const put = (k: string) => (v: string) => setVals((cur) => ({ ...cur, [k]: v }));

  async function save() {
    const out: Record<string, unknown> = {};
    for (const f of ['reps', 'feet', 'yards', 'seconds'] as const) {
      if (!inputs.includes(f)) continue;
      const t = vals[f].trim();
      if (!t) continue;
      const n = Number(t);
      if (!Number.isInteger(n) || n < 0) return setErr(`${INPUT_LABEL[f]}는 0 이상의 정수로 적습니다.`);
      out[f] = n;
    }
    if (inputs.includes('speed') && vals.speed.trim()) {
      const n = Number(vals.speed.trim());
      if (!Number.isFinite(n)) return setErr('구속은 숫자로 적습니다.');
      out.speed = n;
    }
    if (inputs.includes('effort') && effort != null) out.effort = effort;
    if (inputs.includes('note') && vals.note.trim()) out.note = vals.note.trim();
    if (set.ball && vals.ball.trim()) out.ball = vals.ball.trim();
    setErr(null);
    await onSave(out);
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={[s.wrap, { gap: 8 }]}>
        {(['reps', 'feet', 'yards', 'seconds', 'speed'] as const)
          .filter((f) => inputs.includes(f))
          .map((f) => (
            <Field key={f} label={INPUT_LABEL[f]} value={vals[f]} onChange={put(f)} placeholder={f === 'speed' ? '안 잰 경우 비움' : undefined} c={c} />
          ))}
        {set.ball ? <Field label="실제로 쓴 공" value={vals.ball} onChange={put('ball')} numeric={false} c={c} /> : null}
      </View>
      {inputs.includes('effort') ? <EffortStepper value={effort} onChange={setEffort} c={c} /> : null}
      {inputs.includes('note') ? <Field label={INPUT_LABEL.note} value={vals.note} onChange={put('note')} numeric={false} c={c} /> : null}
      <ErrorLine text={err} c={c} />
      <ActionButton label={prev ? '고친 값 저장' : '이 세트 기록'} a11yLabel={`${item.label} ${set.label} 기록`} compact onPress={() => void save()} disabled={off} busy={busy} />
    </View>
  );
}

/**
 * 남은 동작이 없을 때 — 체감 강도를 고르거나, 이미 남긴 같은 종류의 투구 기록에 잇고 마친다.
 * 제한(접는 날)이 생겨도 남은 던지는 동작이 없으니 마칠 수 있다(서버도 마침은 막지 않는다 — 다 한 날을 '멈춤'으로 남기지 않게).
 */
function FinishPanel({
  velo,
  day,
  effort,
  setEffort,
  off,
  step,
  write,
  c,
}: {
  velo: VeloScreenView;
  day: VeloDayView;
  effort: number | null;
  setEffort: (v: number | null) => void;
  off: boolean;
  step: (key: string, op: string, extra?: Record<string, unknown>) => Promise<unknown>;
  write: VeloWrite;
  c: Palette;
}) {
  const type = veloSessionType(day.plan.code);
  const links = velo.logsToday.filter((l) => l.sessionType === type && l.pitchCount >= day.throws);
  const needGame = day.plan.load === 'game' && !day.game;
  const finish = (extra: Record<string, unknown>) => void step('finish', 'finish', extra);
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.bodyBold, { color: c.ink }]}>남은 동작이 없습니다</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[s.body, { color: c.muted }]}>
        {day.throws > 0 ? `오늘 이 화면에서 적은 투구 ${day.throws}구` : '오늘 이 화면에서 적은 투구가 없습니다.'}
      </Text>
      {needGame ? <GameBox velo={velo} day={day} off={off} step={step} c={c} /> : null}
      {day.throws > 0 ? (
        <View style={{ gap: 10 }}>
          <EffortStepper value={effort} onChange={setEffort} c={c} />
          <ActionButton
            label="오늘 훈련 마치기"
            a11yLabel={effort == null ? '체감 강도를 고르면 마칠 수 있습니다' : `체감 강도 ${effort}%로 오늘 훈련 마치기`}
            onPress={() => finish({ effort })}
            disabled={off || needGame || effort == null}
            busy={write.busy === 'finish'}
          />
          {links.length ? (
            <View style={{ gap: 6 }}>
              <Text lineBreakStrategyIOS="hangul-word" style={[s.small, { color: c.muted }]}>
                {`이미 투구 기록에 오늘 ${type}을 남겼다면 그 기록에 잇습니다. 투구 수를 다시 더하지 않습니다.`}
              </Text>
              {links.map((l) => (
                <ActionButton key={l.id} label={`${type} ${l.pitchCount}구 기록에 잇고 마치기`} tone="secondary" compact onPress={() => finish({ logId: l.id })} disabled={off || needGame} />
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <ActionButton label="오늘 훈련 마치기" onPress={() => finish({ effort: null })} disabled={off || needGame} busy={write.busy === 'finish'} />
      )}
    </View>
  );
}

/** 오늘 이미 한 동작 — 접어 둔 목록(지난 기록 보기) */
function DoneList({ day, items, c }: { day: VeloDayView; items: VeloItemPlan[]; c: Palette }) {
  const [open, setOpen] = useState(false);
  const done = items.filter((it) => itemFull(day, it) || skipped(day, it) || day.sets.some((x) => x.k.startsWith(`${it.id}#`)));
  if (!done.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Press accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={st.textBtn}>
        <Text style={[s.smallBold, { color: c.muted }]}>{`오늘 기록 ${done.length}개 ${open ? '접기' : '보기'}`}</Text>
      </Press>
      {open ? (
        <View style={[u.list, { backgroundColor: c.card }]}>
          {done.map((it, i) => {
            const sk = day.skips.find((x) => x.item === it.id);
            const lines = it.sets.map((x) => recorded(day, it, x)).filter((x): x is VeloSet => !!x);
            return (
              <View key={it.id} style={[u.row, { alignItems: 'flex-start', flexDirection: 'column', gap: 2 }, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <Text style={[s.smallBold, { color: c.ink }]}>{it.label}</Text>
                {lines.map((x) => (
                  <Text key={x.k} style={[s.small, { color: c.muted }]}>
                    {setLine(x)}
                  </Text>
                ))}
                {sk ? <Text style={[s.small, { color: c.muted }]}>{`건너뜀 · ${VELO_STOP_LABEL[sk.why]}`}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  textBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  setRow: { gap: 6, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 12, padding: 12 },
});
