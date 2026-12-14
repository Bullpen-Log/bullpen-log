import { ActionButton } from '~/shell/action-button';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { type Href, router } from 'expo-router';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { describeSet, heldReasonOf } from '@/lib/workout/load/describe';
import type { RecordingContract } from '@/lib/workout/load/contract';
import { summarizeSets } from '@/lib/workout/summarize';
import type { RunExercise } from '@/lib/workout/run-exercises';
import { SURFACE, TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import type { PendingSet, ShownSet } from './outbox';
import { Sheet } from './sheets';

/**
 * 운동 종료 확인 — 실제 요약 → 필요할 때만 여유 횟수 · 전송 상태 → [운동 마치기].
 *
 * 2026-12-08 시안 B: 마칠 게 깨끗하면(못 보낸 세트 없음 · 세트 있음) 이 창 없이 바로 마치고, 강도는 완료 화면에서 묻는다. 이 창은 손볼 게 있을 때만
 * 뜬다 — 못 보낸 세트 · 세트 없이 나가기 · 마치기 오류 · 결과 확인. 처리 상태는 운동 화면(workout.tsx)이 들고 있고 이 창은 그리기만 한다.
 *   - 못 보낸 세트가 있으면 일반 마치기를 잠그고 무엇이 왜 남았는지 · 다시 보내기를 보인다. '이 세트 빼고 마치기'는 자세히 안에.
 *   - 마치는 중 · 결과 확인 중에는 입력을 잠그고 초안은 남긴다.
 *   - EX-LOAD01-R1 — 세트 글은 원래 무게 기록 그대로(밴드 · 섞임 · 양손 다른 무게 · 기구 이름, lib/workout/load/describe.ts) — kg 숫자 하나로
 *     줄이지 않는다. 받지 않는 운동의 옛 kg 은 '계산에서 뺐어요'로 따로. 못 보낸 세트가 붙들렸으면 그 까닭을 줄마다 보이고, 붙든 세트는
 *     '보내는 중'으로 말하지 않는다(사람이 고치거나 버려야 한다 — 운동 화면 · 복구 화면).
 */
export type FinishPhase = 'idle' | 'busy' | 'unknown' | 'checking';

export type FinishProgram = {
  planned: number;
  logged: number;
  needed: number;
  reached: boolean;
  hint?: string | null;
  day: number;
} | null;

/** 마지막 처방 세트의 '몇 개 더?'를 안 답한 운동 — 프로그램이 아닌 날의 근력 본운동도 묻는다(그날 답이 버려지던 것) */
export type FinishUnanswered = { exerciseId: string; title: string; setNo: number };

export function FinishSheet({
  open,
  sets,
  exercises,
  minutes,
  remainingSets,
  progress,
  pending,
  autoFinish = false,
  answerDelayed = false,
  offline,
  persistFailed,
  program,
  unanswered,
  phase,
  error,
  unit,
  onRir,
  onRetrySend,
  onExclude,
  onDiscard,
  onFinish,
  onCheck,
  onClose,
  c,
}: {
  open: boolean;
  sets: ShownSet[];
  exercises: RunExercise[];
  minutes: number;
  remainingSets: number;
  progress: { done: number; total: number; optional: number; extra: number; pendingExtra: number };
  pending: readonly PendingSet[];
  /** 마치기를 눌렀는데 세트가 가는 중 — 다 가면 저절로 마친다(운동 화면이 한다). 글만 바뀐다 */
  autoFinish?: boolean;
  answerDelayed?: boolean;
  offline: boolean;
  persistFailed: boolean;
  program: FinishProgram;
  unanswered: readonly FinishUnanswered[];
  phase: FinishPhase;
  error: string | null;
  unit: WeightUnit;
  onRir: (exerciseId: string, setNo: number, n: number) => void;
  onRetrySend: () => void;
  onExclude: () => void;
  /** 세트가 하나도 없을 때 — 판을 지우고 나간다 */
  onDiscard: () => void;
  onFinish: () => void;
  onCheck: () => void;
  onClose: () => void;
  c: Palette;
}) {
  const [listOpen, setListOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [answered, setAnswered] = useState<(FinishUnanswered & { value: number; until: number })[]>([]);
  useEffect(() => {
    if (!answered.length) return;
    const id = setTimeout(() => setAnswered((prev) => prev.filter((a) => a.until > Date.now())), Math.max(0, answered[0].until - Date.now()));
    return () => clearTimeout(id);
  }, [answered]);
  const questions = [
    ...unanswered.filter((u) => !answered.some((a) => a.exerciseId === u.exerciseId && a.setNo === u.setNo)),
    ...answered,
  ].sort((a, b) => exercises.findIndex((e) => e.id === a.exerciseId) - exercises.findIndex((e) => e.id === b.exerciseId));
  const locked = phase !== 'idle';
  const exerciseCount = summarizeSets(sets).length;
  const titleOf = new Map(exercises.map((e) => [e.id, e.title]));
  const contractOf = new Map<string, RecordingContract>(exercises.map((e) => [e.id, e.load]));
  const heldCount = pending.filter((p) => !!p.held).length;
  /*
   * EX-LOAD01-R1 — 보내는 중(보내기가 다음에 다시 보낸다)과 보류(held — 저장 확인이 없어 멈춘 것. 저절로 다시 보내지 않는다)를 가른다.
   * 예전에는 보류한 세트까지 '서버로 가는 중'이라고 말했다(렌더 검토 D3).
   */
  const sendingCount = pending.length - heldCount;
  /*
   * 마치기는 이 판의 못 보낸 세트가 하나도 없을 때만(보류 포함 — GPT 완료 기준 결정). 보류한 원래 값을 두고 판을 닫으면 서버가 끝난 판이라
   * 다시 받지 않는다. 보류는 못 보낸 기록에서 다시 보내거나 고치거나(확인 뒤) 버려야 풀린다.
   */
  /* 세트가 하나도 없으면 마치지 않는다 — 빈 운동이 완료 기록으로 남았다(2026-12-08 점검). 나가면 판은 3시간 뒤 저절로 닫힌다 */
  const canFinish = !locked && !autoFinish && pending.length === 0 && sets.length > 0;
  /* 세트도 못 보낸 세트도 없으면 '세트 없이 나가기'만 */
  const empty = sets.length === 0 && pending.length === 0;
  const skipped = exercises.filter((e) => !sets.some((x) => x.exerciseId === e.id)).length;
  /* 복구 화면 — 다시 보내기 · 고치기 · 버리기(내 계정 줄만, 버리기는 한 번 묻는다). 운동 판 · 날짜는 바꾸지 않는다 */
  const openRecovery = () => {
    onClose();
    router.push('/workout-recovery' as Href);
  };
  const line = (x: Parameters<typeof setText>[0]) => setText(x, unit, contractOf.get(x.exerciseId) ?? null);

  const footer = (
    <View style={{ gap: 8 }}>
      {!empty && remainingSets > 0 && phase === 'idle' && !autoFinish ? (
        <Text style={[st.bodyBold, { color: c.ink, textAlign: 'center' }]}>{remainingSets}세트가 남았어요. 여기서 마칠까요?</Text>
      ) : null}
      {error ? <Text style={[st.note, { color: c.danger, backgroundColor: c.danger + '14' }]}>{error}</Text> : null}
      {phase === 'unknown' || phase === 'checking' ? (
        <View style={[st.box, { backgroundColor: c.warnBg }]}>
          <Text style={[st.bodyBold, { color: c.ink }]}>종료 결과를 확인하고 있어요</Text>
          <Text style={[st.small, { color: c.muted }]}>
            {phase === 'checking'
              ? '서버에서 이 운동이 마쳐졌는지 보는 중이에요.'
              : '응답을 받지 못했어요. 이 운동이 마쳐졌는지 먼저 확인해요. 다시 마치기를 누르지 않아도 돼요.'}
          </Text>
          <Press accessibilityRole="button" disabled={phase === 'checking'} onPress={onCheck} style={st.inlineBtn}>
            {phase === 'checking' ? <ActivityIndicator /> : <Text style={[st.bodyBold, { color: c.link }]}>결과 다시 확인</Text>}
          </Press>
        </View>
      ) : null}
      {empty ? (
        <ActionButton label={phase === 'busy' ? '나가는 중' : '세트 없이 나가기'} onPress={() => !locked && onDiscard()} disabled={locked} busy={phase === 'busy'} />
      ) : (
        <ActionButton
          label={phase === 'busy' || autoFinish ? '마치는 중' : '운동 마치기'}
          onPress={() => canFinish && onFinish()}
          disabled={!canFinish}
          busy={phase === 'busy'}
        />
      )}
      <Press onPress={onClose} disabled={phase === 'busy' || phase === 'checking'} accessibilityRole="button" style={st.textBtn}>
        <Text style={[st.bodyBold, { color: c.link }]}>운동으로 돌아가기</Text>
      </Press>
    </View>
  );

  return (
    <Sheet open={open} onClose={onClose} title="운동을 마칠까요?" footer={footer} c={c}>
      {/* 요약 — 본운동 시간(창을 연 때 기준, 최종 값은 서버가 다시 셈) · 기록한 세트 · 운동 수 */}
      <View style={[st.card, { backgroundColor: c.card, boxShadow: c.float }]}>
        <View style={st.stats}>
          <Stat label="본운동" value={`${minutes}`} unit="분" c={c} />
          <Stat label="기록한 세트" value={`${sets.length}`} unit="세트" c={c} />
          <Stat label="운동" value={`${exerciseCount}`} unit="개" c={c} />
        </View>
        {progress.extra || progress.optional || progress.pendingExtra ? (
          <Text style={[st.small, { color: c.muted }]}>
            {[`계획 ${progress.done}/${progress.total}세트`, progress.extra && `추가 ${progress.extra}세트`,
              progress.optional && `선택 ${progress.optional}세트`, progress.pendingExtra && `추가한 세트 중 ${progress.pendingExtra}세트 남음`].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {pending.length > 0 ? (
          <Text style={[st.small, { color: c.muted }]}>
            {[
              sendingCount > 0 ? `세트 ${sendingCount}개는 아직 서버로 가는 중이에요.` : null,
              heldCount > 0 ? `세트 ${heldCount}개는 저장 확인이 없어 보류돼 있어요.` : null,
              '아직 저장되지 않은 세트도 이 수에 들어 있어요.',
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        ) : null}
        {sets.length > 0 ? (
          <Press accessibilityRole="button" accessibilityState={{ expanded: listOpen }} onPress={() => setListOpen((v) => !v)} style={st.fold}>
            <Text style={[st.bodyBold, { flex: 1, color: c.ink }]}>운동별 기록 보기</Text>
            <Icon name={listOpen ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
          </Press>
        ) : (
          <Text style={[st.body, { color: c.muted }]}>남긴 세트가 없어요. 나가도 오늘 일정은 그대로예요.</Text>
        )}
        {sets.length > 0 && skipped > 0 ? <Text style={[st.small, { color: c.muted }]}>{`${skipped}개 운동은 하지 않았어요.`}</Text> : null}
        {listOpen
          ? summarizeSets(sets).map((sum) => {
              const mine = sets.filter((x) => x.exerciseId === sum.exerciseId).sort((a, b) => a.setNo - b.setNo);
              return (
                <View key={sum.exerciseId} style={[st.exRow, { borderTopColor: c.line }]}>
                  <Text style={[st.bodyBold, { color: c.ink }]}>{titleOf.get(sum.exerciseId) ?? '목록에서 뺀 운동'}</Text>
                  <Text style={[st.small, { color: c.muted }]}>
                    {mine.map(line).join(' · ')}
                  </Text>
                </View>
              );
            })
          : null}
      </View>

      {program ? (
        <View style={[st.box, { backgroundColor: c.chip }]}>
          <Text style={[st.bodyBold, { color: c.ink }]}>
            {program.reached ? `${program.day}번 세션 기준을 채웠어요` : program.hint ?? `${program.day}번 세션 인정 기준 · 필수 ${program.logged}/${program.needed}세트`}
          </Text>
          <Text style={[st.small, { color: c.muted }]}>
            {program.reached
              ? '마치면 다음 세션으로 넘어가요. 최종 결과는 서버가 확인해요.'
              : '기준에 못 미쳐도 오늘 기록은 남아요. 다음에도 이 세션을 이어서 해요.'}
          </Text>
        </View>
      ) : null}

      {/* 여유 횟수 — 안 답한 마지막 세트만, 선택. 프로그램이 아닌 날도 */}
      {questions.length > 0 ? (
        <View style={[st.box, { backgroundColor: c.chip }]}>
          <Text style={[st.bodyBold, { color: c.ink }]}>몇 개 더 할 수 있었나요? <Text style={[st.small, { color: c.muted, fontWeight: '400' }]}>선택</Text></Text>
          <Text style={[st.small, { color: c.muted }]}>답하지 않아도 마칠 수 있어요. 다음 무게를 정하는 데 써요.</Text>
          {questions.map((u) => (
            <View key={`${u.exerciseId}-${u.setNo}`} style={{ gap: 6 }}>
              <Text style={[st.small, { color: c.ink }]}>
                {u.title} · {u.setNo}세트
              </Text>
              <View style={st.rirRow}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <Press
                    key={n}
                    disabled={locked || 'value' in u}
                    accessibilityState={{ selected: 'value' in u && u.value === n }}
                    accessibilityRole="button"
                    accessibilityLabel={`${u.title} ${u.setNo}세트, ${n === 4 ? '4개 이상' : `${n}개`} 더`}
                    onPress={() => {
                      setAnswered((prev) => [...prev, { ...u, value: n, until: Date.now() + 600 }]);
                      onRir(u.exerciseId, u.setNo, n);
                    }}
                    style={[st.rirKey, { backgroundColor: 'value' in u && u.value === n ? c.skyTint : c.card }]}
                  >
                    <Text style={[st.bodyBold, { color: c.ink }]}>{n === 4 ? '4+' : n}</Text>
                  </Press>
                ))}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {answerDelayed ? (
        <View style={[st.box, { backgroundColor: c.chip }]}>
          <Text style={[st.small, { color: c.muted }]}>여유 횟수를 보내고 있어요. 전송이 끝나면 운동을 마칠 수 있어요.</Text>
          <Press accessibilityRole="button" disabled={locked} onPress={onRetrySend} style={st.inlineBtn}>
            <Text style={[st.bodyBold, { color: c.link }]}>여유 횟수 다시 보내기</Text>
          </Press>
        </View>
      ) : null}
      {/* 전송 대기 — 있을 때만. 일반 마치기는 잠긴다 */}
      {pending.length > 0 ? (
        <View style={[st.box, { backgroundColor: persistFailed ? c.danger + '14' : c.warnBg }]}>
          <Text style={[st.bodyBold, { color: c.ink }]}>
            {persistFailed
              ? `세트 ${pending.length}개를 이 기기에 저장하지 못했어요`
              : sendingCount === 0
                ? `세트 ${heldCount}개가 보류돼 있어요`
                : heldCount > 0
                  ? `세트 ${pending.length}개가 아직 저장되지 않았어요`
                  : `세트 ${pending.length}개가 아직 서버로 가지 않았어요`}
          </Text>
          <Text style={[st.small, { color: c.muted }]}>
            {persistFailed
              ? '지금은 앱 메모리에만 있어요. 앱을 닫기 전에 다시 보내 주세요.'
              : heldCount > 0
                ? `${heldCount}개는 저장 확인이 없어 보류했어요. 저절로 다시 보내지 않아요. 자세히에서 까닭을 보고, 못 보낸 기록에서 다시 보내거나 고치거나 버리면 마칠 수 있어요.${
                    sendingCount > 0 ? (offline ? ` 나머지 ${sendingCount}개는 신호가 잡히면 저절로 보내져요.` : ` 나머지 ${sendingCount}개는 보내는 중이에요.`) : ''
                  }`
                : offline
                  ? autoFinish
                    ? '신호가 없어요. 이 화면을 켜 두면 신호가 잡힐 때 보내고 저절로 마칠게요.'
                    : '신호가 없어요. 신호가 잡히면 저절로 보내져요. 보내진 뒤에 마칠 수 있어요.'
                  : autoFinish
                    ? '보내는 중이에요. 이 화면을 켜 두면 끝나는 대로 마칠게요.'
                    : '보내는 중이에요. 끝나면 마칠 수 있어요.'}
          </Text>
          {/* 다시 보내기는 보내는 중인 세트만 보낸다(보류는 건너뛴다) — 보류만 남았으면 이 단추 대신 복구 화면으로 */}
          {sendingCount > 0 || persistFailed ? (
            <Press accessibilityRole="button" disabled={locked} onPress={onRetrySend} style={st.inlineBtn}>
              <Text style={[st.bodyBold, { color: c.link }]}>지금 다시 보내기</Text>
            </Press>
          ) : null}
          {heldCount > 0 && !persistFailed ? (
            <Press accessibilityRole="button" disabled={locked} onPress={openRecovery} style={st.inlineBtn}>
              <Text style={[st.bodyBold, { color: c.link }]}>못 보낸 기록 보기</Text>
            </Press>
          ) : null}
          <Press accessibilityRole="button" accessibilityState={{ expanded: pendingOpen }} onPress={() => setPendingOpen((v) => !v)} style={st.fold}>
            <Text style={[st.small, { flex: 1, color: c.muted }]}>자세히</Text>
            <Icon name={pendingOpen ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
          </Press>
          {pendingOpen ? (
            <View style={{ gap: 6 }}>
              {pending.map((p) => {
                const reason = heldReasonOf(p.held);
                return (
                  <View key={`${p.exerciseId}-${p.setNo}`} style={{ gap: 2 }}>
                    <Text style={[st.small, { color: c.ink }]}>
                      {titleOf.get(p.exerciseId) ?? '운동'} · {p.setNo}번 세트 · {line(p)}
                    </Text>
                    {reason ? (
                      <Text style={[st.small, { color: c.warn }]}>
                        보류: {reason.title}
                        {reason.message ? ` · ${reason.message}` : ''}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
              {/* 빼고 마치기는 보내는 중인 세트만 — 보류한 세트는 여기서 빼거나 지우지 않는다(못 보낸 기록에서 하나씩 확인하고 버린다) */}
              {sendingCount > 0 ? (
                <>
                  <Text style={[st.small, { color: c.muted }]}>
                    {heldCount > 0
                      ? `계속 보내지지 않으면 보내는 중인 세트 ${sendingCount}개는 뺄 수 있어요. 보류한 세트 ${heldCount}개는 빼지 않아요. 남아 있으면 마치지 않아요.`
                      : `계속 보내지지 않으면 보내는 중인 세트 ${sendingCount}개를 빼고 마칠 수 있어요. 서버에 이미 들어간 세트인지 먼저 확인하고, 없는 것만 빼요.`}
                  </Text>
                  <Press
                    accessibilityRole="button"
                    disabled={locked}
                    onPress={onExclude}
                    style={[st.inlineBtn, { opacity: locked ? 0.4 : 1 }]}
                  >
                    <Text style={[st.bodyBold, { color: c.danger }]}>{heldCount > 0 ? '보내는 중인 세트 빼기' : '보내는 중인 세트 빼고 마치기'}</Text>
                  </Press>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

/** 세트 한 줄 — 원래 무게 기록 그대로(밴드 · 섞임 · 양손 다른 무게 · 기구 이름) · 횟수 · 시간 · 여유(lib/workout/load/describe.ts) */
function setText(
  x: { exerciseId: string; weightKg: number | null; reps: number | null; holdSeconds: number | null; rir?: number | null; load?: unknown; variant?: unknown },
  unit: WeightUnit,
  contract: RecordingContract | null
) {
  return describeSet(x, { contract, fmtKg: (kg) => formatWeight(kg, unit) ?? `${kg}kg` });
}

function Stat({ label, value, unit, c }: { label: string; value: string; unit: string; c: Palette }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${label} ${value}${unit}`}>
      <Text style={[st.small, { color: c.muted }]}>{label}</Text>
      <Text style={[st.stat, { color: c.ink }]}>
        {value}
        <Text style={[st.small, { color: c.muted }]}> {unit}</Text>
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  card: SURFACE.card,
  stats: { flexDirection: 'row', gap: 8 },
  stat: { fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  box: { borderRadius: 14, padding: 14, gap: 6 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  exRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 2 },
  body: TYPE.body,
  bodyBold: TYPE.card,
  small: TYPE.sub,
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, overflow: 'hidden' },
  rirRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rirKey: { flexGrow: 1, flexBasis: 44, minWidth: 44, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  inlineBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  textBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
