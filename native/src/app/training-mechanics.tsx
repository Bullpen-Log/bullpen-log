import { SymbolView } from 'expo-symbols';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, Text, View, type ScrollViewInstance } from 'react-native';
import { MECHANICS_ELEMENTS, MECHANICS_SYMPTOMS, mechanicsElement } from '@/lib/mechanics/elements';
import type { AppMechanicsElementsTab, AppMechanicsProgramTab } from '@/lib/mechanics/home-load';
import { LevelOffer, ThrowNoteCard, leave } from '~/mechanics/parts';
import { GearSheet, ManageSheet, MechanicsStart, MechanicsTraining } from '~/training/mechanics-home';
import { Press } from '~/shell/press';
import { rpc } from '~/lib/rpc';
import { FavButton } from '~/training/fav-button';
import { useFavs } from '~/training/favorites';
import { Sheet } from '~/workout/sheets';
import { usePalette, type Palette } from '~/lib/ui';
import {
  CompletedCard,
  DrillRow,
  ElementCard,
  ElementChain,
  FilmCard,
  FocusCard,
  FocusStartSheet,
  OverviewDetail,
  OverviewFold,
  SymptomChips,
} from '~/training/mechanics-parts';
import { Fold, Screen, s, useJump, useScreenData } from '~/training/screen';
import type { LevelKey } from '@/lib/mechanics/levels';
import { lessonLevelParam, levelHandoff } from '~/pitch/program-preview';
import { useRememberPart } from '~/training/remember';
import { MECHANICS_KEY } from '~/pitch/home-training';
import { useNoteTraining } from '~/pitch/last-training';

/**
 * 메카닉(앱 화면) — 웹 /training?view=mechanics(&tab=elements&el=…)(app/(app)/training/training-page.tsx 의 mechanics 칸 · mechanics-section.tsx)를
 * 옮겼다. 자료는 웹과 같은 함수로 모은다(app/actions/app-training-parts.ts → lib/mechanics/home-load.ts). 트레이닝 탭의 메카닉 카드에서 들어온다.
 *
 * [프로그램] 오늘의 세션(아픈 날 접기 · 그래도 하기) · 권하기 · 12칸 · 영상으로 확인 · 수준 바꾸기, [요소별 드릴] 투구의 흐름 · 증상 · 요소 카드.
 * 시작은 앱 따라 하기(/mechanics · /mechanics?anyway=1 — 웹이 내는 주소 그대로). ?el= 은 그 요소 카드를 펴고 내려간다.
 */
const TABS = [
  { value: 'program', label: '훈련' },
  { value: 'elements', label: '요소별 드릴' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export default function TrainingMechanicsScreen() {
  useRememberPart('mechanics');
  const c = usePalette();
  const params = useLocalSearchParams<{ tab?: string; el?: string; focus?: string; level?: string }>();
  /* 3D 리포트 [처방 시작]에서 왔다 — 프로그램 칸을 받은 뒤 확인 시트를 한 번 연다 */
  const [offerId, setOfferId] = useState(typeof params.focus === 'string' ? params.focus : null);
  const [tab, setTab] = useState<Tab>(params.tab === 'elements' ? 'elements' : 'program');
  const state = useScreenData<AppMechanicsProgramTab | AppMechanicsElementsTab>(
    'app-training-parts.loadAppMechanics',
    tab,
    `training-mechanics:${tab}`
  );
  const scroll = useRef<ScrollViewInstance>(null);

  const pick = (t: Tab) => {
    setTab(t);
    router.setParams({ tab: t });
  };
  const data = state.data && state.data.tab === tab ? state.data : null;
  const [favOpen, setFavOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  /*
   * 수준 카드에서 고른 수준(?level=, R6) — 최신 자료를 받은 뒤 한 번만: 수준이 없으면 그 수준이 선택된 고르기 창, 같은 수준이면 지금 연습 그대로,
   * 다르면 기존 난이도 변경 창. 여기서는 쓰지 않는다(등록 · 바꾸기는 그 창의 확인 단추로만). 3D 처방 · 진도는 건드리지 않는다.
   */
  const [want, setWant] = useState(() => lessonLevelParam(params.level));
  const handoff = data?.tab === 'program' && state.fresh ? levelHandoff(want, data.program?.level ?? null) : null;
  if (handoff === 'resume') setWant(null);
  /* 진행 중인 훈련을 실제로 열었다 — 투구 홈이 마지막에 연 것을 앞에 세운다 */
  const doing = data?.tab === 'program' && state.fresh ? data.program : null;
  useNoteTraining(doing?.level && (doing.week != null || (doing.focus && !doing.focus.finished)) ? MECHANICS_KEY : null);
  const clearWant = () => {
    setWant(null);
    router.setParams({ level: undefined });
  };
  return (
    <Screen
      title="투구 레슨"
      tabs={TABS}
      tab={tab}
      onTab={pick}
      state={{ ...state, data }}
      scrollRef={scroll}
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {data?.tab === 'program' ? (
            <Press
              onPress={() => setManageOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="훈련 관리"
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.chip }}
            >
              <SymbolView name="ellipsis" size={17} weight="semibold" tintColor={c.ink} />
            </Press>
          ) : null}
          <FavButton onPress={() => setFavOpen(true)} c={c} />
        </View>
      }
    >
      {data?.tab === 'program' ? (
        <ProgramTab
          data={data}
          fresh={state.fresh}
          reload={state.load}
          pickLevel={handoff === 'pick' ? want : null}
          onPickClosed={clearWant}
          c={c}
        />
      ) : data?.tab === 'elements' ? (
        <ElementsTab data={data} focus={typeof params.el === 'string' ? params.el : null} scroll={scroll} c={c} />
      ) : null}
      {offerId &&
      data?.tab === 'program' &&
      !(data.program?.focus && !data.program.focus.finished && data.program.focus.reportId === offerId) ? (
        <FocusStartSheet
          reportId={offerId}
          level={data.program?.level ?? null}
          current={data.program?.focus ?? null}
          reload={state.load}
          onClose={() => {
            setOfferId(null);
            router.setParams({ focus: undefined });
          }}
          c={c}
        />
      ) : null}
      {favOpen ? <FavSheet elements={data?.tab === 'elements' ? data : null} onClose={() => setFavOpen(false)} c={c} /> : null}
      {(manageOpen || handoff === 'change') && data?.tab === 'program' ? (
        <ManageSheet
          program={data.program}
          fresh={state.fresh}
          reload={state.load}
          initialView={handoff === 'change' ? 'level' : 'menu'}
          suggest={handoff === 'change' ? want : null}
          onClose={() => {
            setManageOpen(false);
            if (want) clearWant();
          }}
          c={c}
        />
      ) : null}
    </Screen>
  );
}

/**
 * 즐겨찾기 모음 — 별을 단 드릴만(2026-10-20 김민: "즐겨찾기한 드릴을 빨리 찾는 입구"). 요소별 드릴 칸의 자료를 쓰고, 프로그램 칸에서 열면 그 자료를
 * 한 번 받는다. 도구가 여럿인 드릴은 한 도구라도 별이면 보인다. 별을 끄면 목록에서 빠진다.
 */
function FavSheet({ elements, onClose, c }: { elements: AppMechanicsElementsTab | null; onClose: () => void; c: Palette }) {
  const [got, setGot] = useState<AppMechanicsElementsTab | null>(null);
  const [failed, setFailed] = useState(false);
  const data = elements ?? got;
  const favs = useFavs();
  useEffect(() => {
    if (elements) return;
    let alive = true;
    rpc<({ ok: true } & AppMechanicsElementsTab) | { ok: false; to: string }>('app-training-parts.loadAppMechanics', 'elements').then(
      (r) => {
        if (!alive) return;
        if (!r.ok) return leave(r.to);
        setGot(r);
      },
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [elements]);
  const list = data ? data.drills.filter((d) => d.variants.some((v) => favs.fav('drill', v.id, v.favorite))) : [];
  return (
    <Sheet fit open onClose={onClose} title="즐겨찾기" description="별을 단 드릴" c={c}>
      {!data ? (
        failed ? (
          <Text style={[s.small, { color: c.muted }]}>드릴을 불러오지 못했어요.</Text>
        ) : (
          <ActivityIndicator style={{ paddingVertical: 24 }} />
        )
      ) : list.length === 0 ? (
        <Text style={[s.body, s.box, { color: c.muted, backgroundColor: c.card }]}>
          즐겨찾기한 드릴이 없어요. 요소별 드릴에서 추가할 수 있어요.
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {list.map((d) => (
            <DrillRow
              key={d.title}
              drill={d}
              secondary={false}
              start={Math.max(0, d.variants.findIndex((v) => favs.fav('drill', v.id, v.favorite)))}
              c={c}
            />
          ))}
        </View>
      )}
    </Sheet>
  );
}

/**
 * 훈련 칸(2026-10-31 확정 시안 01) — 오늘 훈련 카드 · 장비 한 줄 · 구성 · 진도(~/training/mechanics-home), 그 밑에 3D 처방 · 남은 투구 기록 ·
 * 권하기 · 영상 비교 · 안내. 난이도 변경 · 처음부터 · 이전 3D 훈련은 오른쪽 위 관리(…)로 옮겼다.
 */
function ProgramTab({
  data,
  fresh,
  reload,
  pickLevel,
  onPickClosed,
  c,
}: {
  data: AppMechanicsProgramTab;
  fresh: boolean;
  reload: () => Promise<void>;
  /** 수준 카드에서 고른 수준(R6) — 고르기 창을 그 수준으로 연다 */
  pickLevel: LevelKey | null;
  onPickClosed: () => void;
  c: Palette;
}) {
  const { program } = data;
  const [gearOpen, setGearOpen] = useState(false);
  if (!program?.level)
    return (
      <View style={{ gap: 14 }}>
        {/* 넘겨받은 수준이 생기면 새로 붙여 그 수준이 선택된 창으로 연다 */}
        <MechanicsStart key={pickLevel ?? 'plain'} reload={reload} fresh={fresh} initialPick={pickLevel} onPickClosed={onPickClosed} c={c} />
        <OverviewFold c={c} />
      </View>
    );
  if (!Array.isArray(program.blockers) || !Array.isArray(program.equipment) || !Array.isArray(program.history))
    return <Text style={{ color: c.muted }}>세션 업데이트를 적용하고 있어요. 잠시 뒤 다시 불러와 주세요.</Text>;
  const rx = program.focus && !program.focus.finished ? program.focus : null;
  const completed = program.week == null && !rx;
  return (
    <View style={{ gap: 14 }}>
      <MechanicsTraining data={data} fresh={fresh} reload={reload} openGear={() => setGearOpen(true)} c={c} />
      {completed ? <CompletedCard program={program} reload={reload} c={c} /> : null}
      {/* 오늘 드릴로 던진 공 중 투구 기록에 아직 안 남긴 것(서버가 셈한 알림)만 */}
      {data.throwNote ? <ThrowNoteCard note={data.throwNote} c={c} /> : null}
      {!completed && program.advice && program.advice.kind !== 'done' && program.advice.to ? (
        <LevelOffer kind={program.advice.kind} to={program.advice.to} onChanged={() => void reload()} keepLabel="지금 난이도 계속" c={c} />
      ) : null}
      {/* 3D 처방 — 다음 날 반응 · 단계 전환 · 재측정 비교 · 그만두기는 이 카드의 따로 된 단추들 */}
      {program.focus ? <FocusCard focus={program.focus} reload={reload} c={c} /> : null}
      {program.focus ? null : <FilmCard sessionsDone={program.sessionsDone} films={program.films} c={c} />}
      <OverviewFold c={c} />
      {gearOpen ? <GearSheet program={program} reload={reload} onClose={() => setGearOpen(false)} c={c} /> : null}
    </View>
  );
}

/** 요소별 드릴 칸 — 투구의 흐름 → 증상 → 요소 카드(한 번에 하나만 편다, 웹 MechanicsGuide) */
function ElementsTab({
  data,
  focus,
  scroll,
  c,
}: {
  data: AppMechanicsElementsTab;
  focus: string | null;
  scroll: RefObject<ScrollViewInstance | null>;
  c: Palette;
}) {
  const first = MECHANICS_ELEMENTS.find((e) => e.key === focus)?.name ?? null;
  const [open, setOpen] = useState<string | null>(first);
  const [via, setVia] = useState<(typeof MECHANICS_SYMPTOMS)[number] | null>(null);
  const jump = useJump(scroll, first);
  const openElement = (name: string, symptom: (typeof MECHANICS_SYMPTOMS)[number] | null) => {
    setOpen(name);
    setVia(symptom);
    jump.jump(name);
  };
  return (
    <View onLayout={jump.onRoot} style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={[s.section, { color: c.ink, paddingHorizontal: 4 }]}>
        투구의 흐름
      </Text>
      <ElementChain current={open} onPick={(name) => openElement(name, null)} report={data.report} c={c} />
      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float, paddingVertical: 6 }]}>
        <Fold label="왜 순서가 중요한가요" c={c}>
          <OverviewDetail c={c} />
        </Fold>
      </View>
      <Text style={[s.smallBold, { color: c.muted, paddingHorizontal: 4, paddingTop: 4 }]}>이런 고민이 있나요?</Text>
      <SymptomChips onPick={(sym) => openElement(sym.main, sym)} c={c} />
      {MECHANICS_ELEMENTS.map((el) => (
        <ElementCard
          key={el.key}
          el={el}
          drills={data.drills}
          hand={data.hand}
          open={open === el.name}
          via={open === el.name ? via : null}
          report={data.report?.find((r) => r.element === el.name) ?? null}
          onToggle={() => {
            setOpen(open === el.name ? null : el.name);
            setVia(null);
          }}
          onElement={(name) => {
            if (mechanicsElement(name)) openElement(name, null);
          }}
          onLayout={jump.onItem(el.name)}
          c={c}
        />
      ))}
    </View>
  );
}
