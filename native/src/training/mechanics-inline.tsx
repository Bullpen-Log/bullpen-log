import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { AppMechanicsElementsTab, AppMechanicsProgramTab } from '@/lib/mechanics/home-load';
import type { MechanicsProgramView } from '@/lib/mechanics/load';
import { toDateKey } from '@/lib/pitch-stats';
import { usePalette, withAlpha, type Palette } from '~/lib/ui';
import { MechanicsEquipment } from '~/mechanics/focus-progress';
import { useOnTabActive } from '~/shell/tab-pager';
import { MechanicsStart, MechanicsTraining } from './mechanics-home';
import { s, useScreenData } from './screen';
import { lessonEquipment, mechanicsBadge, mechanicsInlineMode } from './switch-state';
import { SkyButton } from './today-start';

/**
 * 트레이닝 탭 펼친 투구 레슨 칸(TRAINING-SWITCH-1218) — 투구 레슨 화면의 '훈련' 칸과 같은 자료(app-training-parts.loadAppMechanics 'program',
 * 같은 받아 둔 값 key)와 같은 판정(MechanicsTraining · MechanicsStart, inline 모양만 다름).
 * 난이도가 없으면 칸 안에서 고르기(startMechanicsProgram — 난이도 없을 때 처음 등록만) → 이어서 칸 안 오늘 장비(saveMechanicsEquipment) → 새로 받은
 * 오늘 처방. 장비 바꾸기 · 새로 받기에 startMechanicsProgram 을 부르지 않는다(진행이 처음으로 돌아간다).
 * R2: 시트를 쓰지 않는다 — 난이도 시트를 닫자마자 장비 시트를 띄우면 iOS 가 둘째 창을 못 띄우고 시작 단추까지 막혔다. 진도 · 기록 · 비교 · 관리는 상세 화면에서.
 */
export function MechanicsInline({
  day,
  openDetail,
  onChanged,
  onStatus,
}: {
  day: string;
  openDetail: () => void;
  /** 난이도 · 장비 · 반응 저장 뒤 — 트레이닝 탭 머리 줄 상태도 새로 받는다 */
  onChanged?: () => void;
  /** 머리 줄 상태(실제 판정) — null 이면 탭 카드 값 */
  onStatus?: (status: string | null) => void;
}) {
  const c = usePalette();
  const state = useScreenData<AppMechanicsProgramTab | AppMechanicsElementsTab>('app-training-parts.loadAppMechanics', 'program', 'training-mechanics:program');
  const { load } = state;
  const changedRef = useRef(onChanged);
  const statusRef = useRef(onStatus);
  useEffect(() => {
    changedRef.current = onChanged;
    statusRef.current = onStatus;
  });
  /* 쓰기 뒤 다시 받기(난이도 · 장비 · 반응) — 탭 머리 줄도 같이 */
  const reloadAfterWrite = async () => {
    await load();
    changedRef.current?.();
  };
  /* 장비 고르기 펼침 — 처음 난이도를 고른 뒤에는 바로 펼친다 */
  const [gearOpen, setGearOpen] = useState(false);
  useOnTabActive(() => void load());
  const seenDay = useRef(day);
  useEffect(() => {
    if (seenDay.current === day) return;
    seenDay.current = day;
    void load();
  }, [day, load]);
  const data = state.data && state.data.tab === 'program' ? (state.data as AppMechanicsProgramTab) : null;
  const mode = data ? mechanicsInlineMode(data.program) : null;

  /* 머리 줄 상태 — 장비가 빠져 시작이 막히면 '준비 완료'가 아니다. 받아 둔 어제 값이면 탭 카드 값 그대로 */
  const p = data?.program ?? null;
  const badge =
    !data || mode === 'update'
      ? null
      : mechanicsBadge({
          stale: !state.fresh && data.today !== toDateKey(new Date()),
          level: p?.level ?? null,
          completed: p != null && p.week == null && !(p.focus && !p.focus.finished),
          canFinalize: !!p?.canFinalize,
          blockers: Array.isArray(p?.blockers) ? p.blockers.length : 0,
          finishedToday: !!p?.finishedToday,
          activeAttempt: !!p?.activeAttempt,
          savedToday: data.doneToday.length,
        });
  useEffect(() => {
    statusRef.current?.(gearOpen && badge === '준비 완료' ? '장비 확인' : badge);
  }, [badge, gearOpen]);
  useEffect(() => () => statusRef.current?.(null), []);

  if (!data)
    return state.failed ? (
      <View style={{ gap: 10, alignItems: 'flex-start' }}>
        <Text style={[s.small, { color: c.danger }]}>{state.failed}</Text>
        <SkyButton label="다시 불러오기" onPress={() => void load()} />
      </View>
    ) : (
      <View style={{ height: 160, borderRadius: 16, backgroundColor: withAlpha(c.ink, 0.05) }} accessibilityLabel="투구 레슨 불러오는 중" />
    );
  if (mode === 'pick') return <MechanicsStart inline reload={reloadAfterWrite} fresh={state.fresh} onStarted={() => setGearOpen(true)} c={c} />;
  if (mode === 'update' || !data.program) return <Text style={{ color: c.muted }}>세션 업데이트를 적용하고 있어요. 잠시 뒤 다시 불러와 주세요.</Text>;
  const program = data.program;
  return (
    <MechanicsTraining
      inline
      data={data}
      fresh={state.fresh}
      reload={reloadAfterWrite}
      openGear={() => setGearOpen((v) => !v)}
      openDetail={openDetail}
      gearEditor={gearOpen ? <InlineGear program={program} reload={reloadAfterWrite} onSaved={() => setGearOpen(false)} c={c} /> : null}
      c={c}
    />
  );
}

/**
 * 칸 안 오늘 장비 — 상세 화면의 장비 시트와 같은 부품(MechanicsEquipment · saveMechanicsEquipment). 저장한 장비로 시작하고, 진행 중인 세션의 배정 ·
 * 필수는 바뀌지 않는다는 같은 안내. 저장하면 다시 받아 접는다
 */
function InlineGear({ program, reload, onSaved, c }: { program: MechanicsProgramView; reload: () => Promise<void>; onSaved: () => void; c: Palette }) {
  return (
    <View style={{ gap: 8 }}>
      {program.activeAttempt ? (
        <Text style={[s.small, { color: c.muted }]}>진행 중인 훈련의 드릴 구성과 필수 드릴은 그대로예요. 바뀐 장비는 다음 훈련부터 반영돼요.</Text>
      ) : null}
      <MechanicsEquipment
        key={program.equipment.join(',')}
        equipment={lessonEquipment(program.equipment)}
        reload={async () => {
          await reload();
          onSaved();
        }}
        c={c}
      />
    </View>
  );
}
