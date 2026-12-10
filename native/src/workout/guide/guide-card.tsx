import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Image, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { photoFor } from '@/lib/workout/guide/assets';
import { manualReferenceFrom, type NumericInputState } from '@/lib/workout/guide/intensity';
import { shownObservation } from '@/lib/workout/guide/plan';
import { round1, toWeight, type WeightUnit } from '@/lib/units';
import { GUIDE_A11Y, GUIDE_LABELS, GUIDE_MESSAGES, GUIDE_PLAYER_COPY, guideYoutubeErrorText } from '@/lib/workout/guide/copy';
import type { GuideMode, GuidePlan, GuideStep, IntensityGuidance } from '@/lib/workout/guide/contract';
import { TYPE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { EntryBackdrop, EntryBoxHead, EntryCardHead, EntryPrev, EntryTabs, entryCard, useEntrySheetSkin } from '~/shell/entry-card';
import { ExerciseVideo } from '~/workout/parts';
import { ExerciseVideoOptionsContext, type ExerciseVideoOptions } from '~/workout/exercise-video-copy';
import { guideCardFrame } from './card-frame';
import { GuideClip, type GuideClipStatus } from './guide-clip';

/**
 * 첫 운동 가이드 카드(FIRST-EXERCISE-GUIDE r1) — 체크인 카드와 같은 겉(EntryBackdrop · 테두리 · 위 줄 · 단계 탭 · 박스 · 아래 단추)을 쓰고,
 * 화면 안 Modal 로 띄운다(경로를 늘리지 않아 앱 틀 · 코치 단추 표와 부딪히지 않는다).
 *
 * 자리: 안전 영역의 가운데(잰 카드 높이로). 자판이 오르면 위로 붙인다. 넓은 화면은 왼쪽 영상 · 사진, 오른쪽 글. 좁은 폭 · 큰 글씨는
 * 영상 위, 글 아래. 넘치면 박스만 굴리고 단추 줄은 늘 보인다. 단계를 오가도 카드 틀은 그대로다.
 * 마지막 단계: 왼쪽 '다시 보지 않기', 오른쪽 '운동 시작'(시작할 수 있을 때) · '확인'. 설정에서 미리 볼 때는 '돌아가기'만.
 */

const TAB_LABEL: Record<GuideStep['id'], string> = { what: GUIDE_LABELS.tabWhat, why: GUIDE_LABELS.tabWhy, intensity: GUIDE_LABELS.tabIntensity };

/*
 * 동작 줄이기 — 켜고 끄는 것을 바로 따른다(reanimated 의 값은 앱을 켤 때 한 번만 읽는다). 마지막으로 안 값을 모듈에 두어, 다음에 여는 카드는
 * 첫 장면부터 맞는 열기 움직임을 고른다(처음 한 번만 값을 모르는 채 연다).
 */
let reduceMotionKnown: boolean | null = null;
/** 동작 줄이기 — 아직 모르면 null(영상은 알 때까지 멈춘 채로 둔다 — 켜진 사람에게 잠깐이라도 저절로 틀지 않게) */
function useReduceMotion(): boolean | null {
  const [on, setOn] = useState<boolean | null>(() => reduceMotionKnown);
  useEffect(() => {
    let alive = true;
    const set = (v: boolean) => {
      reduceMotionKnown = v;
      if (alive) setOn(v);
    };
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(set)
      /* 못 읽으면 멈춘 채 시작하는 쪽으로(영상이 영영 안 붙지 않게) */
      .catch(() => alive && setOn((v) => v ?? true));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', set);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return on;
}

function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setH(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}

export type GuideCardProps = {
  visible: boolean;
  plan: GuidePlan;
  mode: GuideMode;
  /** 마지막 단계의 오른쪽 단추가 '운동 시작'인가(시작 경로가 있을 때만) */
  canStart: boolean;
  /** '다시 보지 않기'를 보이나 — 설정 미리 보기 · 저장소를 못 쓸 때 · 이미 숨긴 항목은 false */
  canHide: boolean;
  hideBusy: boolean;
  hideError: string | null;
  onClose: () => void;
  onStart: () => void;
  onHide: () => void;
  /** 숫자 강도의 기준값 상태(intensity.ts numericInputFor) — 기준값이 필요하거나 준비됐을 때 직접 넣는 칸을 연다 */
  referenceInput?: NumericInputState | null;
  /** 화면 무게 단위 — 기준값 칸의 단위 */
  unit?: WeightUnit;
  /** 기준 무게를 직접 넣었을 때(kg, 잘못된 값이면 null) — 부모가 계획을 다시 만든다 */
  onManualReference?: (kg: number | null) => void;
  /** 카드가 실제로 화면에 떴다(Modal onShow) — 자동 표시 확인(ack)에 쓴다 */
  onShown?: () => void;
};

export function GuideCard(props: GuideCardProps) {
  const { visible, plan, mode, onClose } = props;
  const c = usePalette();
  const reduce = useReduceMotion();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduce ? 'none' : 'fade'}
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
      onShow={props.onShown}
    >
      {visible ? <Body {...props} c={c} reduce={reduce} key={`${plan.key.kind}:${plan.key.id}:${mode}`} /> : null}
    </Modal>
  );
}

function Body({
  plan,
  mode,
  canStart,
  canHide,
  hideBusy,
  hideError,
  onClose,
  onStart,
  onHide,
  referenceInput,
  unit,
  onManualReference,
  c,
  reduce,
}: GuideCardProps & { c: Palette; reduce: boolean | null }) {
  const inset = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  const skin = useEntrySheetSkin();
  /* 처음 한 장면은 창 크기로(잰 값이 오기 전에 빈 화면이 깜빡이지 않게) */
  const win = useWindowDimensions();
  const fontScale = win.fontScale;
  const [root, setRoot] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);
  const [idx, setIdx] = useState(0);
  /* 승인된 구간 클립을 못 틀었나 — 그러면 볼 점도 클립의 한 줄 대신 항목 · 목적의 한 줄로(shownObservation) */
  const [clipFailed, setClipFailed] = useState(false);
  const steps = plan.steps;
  const step = steps[Math.min(idx, steps.length - 1)];
  const last = idx >= steps.length - 1;

  /* 단계가 바뀌면 화면 읽기에 단계와 제목을 알린다 */
  const firstAnnounce = useRef(true);
  useEffect(() => {
    if (!step) return;
    const text = GUIDE_A11Y.step(idx + 1, steps.length, step.title);
    if (firstAnnounce.current) {
      firstAnnounce.current = false;
      AccessibilityInfo.announceForAccessibility(`${GUIDE_A11Y.card(plan.title)}. ${text}`);
    } else AccessibilityInfo.announceForAccessibility(text);
  }, [idx, step, steps.length, plan.title]);

  if (!step) return null;
  /* 쓸 수 있는 높이의 가운데 — 자판이 오르면 위로 붙인다(card-frame.ts) */
  const { top, left, width, maxHeight: maxH, roomy, narrow } = guideCardFrame({
    rootW: root.w || win.width,
    rootH: root.h || win.height,
    insetTop: inset.top,
    insetBottom: inset.bottom,
    keyboard: kb,
    cardH,
    fontScale,
  });
  const tabs = steps.map((s, i) => ({ label: TAB_LABEL[s.id], done: i < idx }));

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e: LayoutChangeEvent) => setRoot({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <EntryBackdrop onPress={onClose} />
      {(root.h || win.height) > 0 ? (
        <View
          accessibilityViewIsModal
          accessibilityLabel={GUIDE_A11Y.card(plan.title)}
          onAccessibilityEscape={onClose}
          onLayout={(e) => setCardH(e.nativeEvent.layout.height)}
          style={[entryCard.sheet, skin, { top, left, right: undefined, width, maxHeight: maxH }]}
        >
          <EntryCardHead c={c} title={plan.title} onClose={onClose} />
          {steps.length > 1 ? <EntryTabs c={c} tabs={tabs} current={idx} narrow={narrow} onGo={(i) => setIdx(i)} /> : null}
          <ScrollView keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} style={entryCard.scroll}>
            <View style={[entryCard.box, { backgroundColor: c.card }, roomy ? st.row : null]}>
              <View style={roomy ? st.mediaCol : null}>
                <StepMedia step={step} roomy={roomy} c={c} reduce={reduce} clipFailed={clipFailed} onClipState={(s) => setClipFailed(s === 'error')} />
              </View>
              <View style={[roomy ? st.copyCol : null, { gap: 12 }]}>
                <EntryBoxHead c={c} title={step.title} />
                <StepCopy
                  step={step}
                  c={c}
                  clipFailed={clipFailed}
                  referenceInput={referenceInput ?? null}
                  unit={unit ?? 'kg'}
                  onManualReference={onManualReference}
                />
              </View>
            </View>
          </ScrollView>
          {hideError ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[TYPE.body, { color: c.danger, textAlign: 'center', marginTop: 10 }]}>
              {hideError}
            </Text>
          ) : null}
          <Foot
            c={c}
            idx={idx}
            last={last}
            mode={mode}
            canStart={canStart}
            canHide={canHide}
            hideBusy={hideBusy}
            hideFailed={!!hideError}
            onPrev={() => setIdx((i) => Math.max(0, i - 1))}
            onNext={() => setIdx((i) => Math.min(steps.length - 1, i + 1))}
            onClose={onClose}
            onStart={onStart}
            onHide={onHide}
          />
        </View>
      ) : null}
    </View>
  );
}

function Foot({
  c,
  idx,
  last,
  mode,
  canStart,
  canHide,
  hideBusy,
  hideFailed,
  onPrev,
  onNext,
  onClose,
  onStart,
  onHide,
}: {
  c: Palette;
  idx: number;
  last: boolean;
  mode: GuideMode;
  canStart: boolean;
  canHide: boolean;
  hideBusy: boolean;
  hideFailed: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onStart: () => void;
  onHide: () => void;
}) {
  if (!last)
    return (
      <View style={entryCard.foot}>
        {idx > 0 ? <EntryPrev c={c} onPress={onPrev} /> : null}
        <ActionButton label={GUIDE_LABELS.next} icon="arrow-right" onPress={onNext} style={{ flex: 1 }} />
      </View>
    );
  if (mode === 'preview')
    return (
      <View style={entryCard.foot}>
        {idx > 0 ? <EntryPrev c={c} onPress={onPrev} /> : null}
        <ActionButton label={GUIDE_LABELS.back} onPress={onClose} style={{ flex: 1 }} />
      </View>
    );
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      {idx > 0 ? (
        <View style={{ flexDirection: 'row' }}>
          <EntryPrev c={c} onPress={onPrev} disabled={hideBusy} />
        </View>
      ) : null}
      <View style={[entryCard.foot, { marginTop: 0 }]}>
        {canHide ? (
          <ActionButton
            label={hideFailed ? GUIDE_LABELS.retry : GUIDE_LABELS.hide}
            tone="secondary"
            onPress={onHide}
            busy={hideBusy}
            style={{ flex: 1 }}
          />
        ) : null}
        <ActionButton label={canStart ? GUIDE_LABELS.start : GUIDE_LABELS.confirm} onPress={canStart ? onStart : onClose} disabled={hideBusy} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/* ------------------------------------- 단계별 영상 · 사진 ------------------------------------- */

/* 가이드 안의 공용 재생기 — 평서문 글, 동작 줄이기면 멈춘 채 시작(재생 단추 · 영상 탭으로 튼다). 다른 화면의 재생기는 기본값 그대로 */
const GUIDE_VIDEO_OPTIONS = (still: boolean): ExerciseVideoOptions => ({
  copy: { ...GUIDE_PLAYER_COPY, youtubeError: guideYoutubeErrorText },
  autoPlay: !still,
});

function StepMedia({
  step,
  roomy,
  c,
  reduce,
  clipFailed,
  onClipState,
}: {
  step: GuideStep;
  roomy: boolean;
  c: Palette;
  reduce: boolean | null;
  clipFailed: boolean;
  onClipState: (s: GuideClipStatus) => void;
}) {
  const height = roomy ? 260 : 200;
  if (step.id === 'what') {
    if (!step.media) return <Note c={c} text={GUIDE_MESSAGES.mediaMissing} />;
    /* 묶음(accessible)으로 두지 않는다 — 재생기의 단추(재생 · 반복 · 크게 보기)를 화면 읽기로도 누를 수 있게 */
    return (
      <View>
        <Text accessibilityRole="text" style={st.srOnly}>
          {GUIDE_A11Y.media(step.title)}
        </Text>
        {/* 동작 줄이기를 알기 전 · 켜짐이면 멈춘 채, 꺼짐을 알면 저절로 재생. 바뀌면 재생기를 새로 붙인다(처음 재생 여부는 붙을 때 정한다) */}
        <ExerciseVideoOptionsContext.Provider key={reduce === false ? 'play' : 'still'} value={GUIDE_VIDEO_OPTIONS(reduce !== false)}>
          <ExerciseVideo
            path={step.media.kind === 'owned' ? step.media.path : null}
            referenceVideoId={step.media.kind === 'reference' ? step.media.referenceVideoId : null}
            aspectRatio={step.media.aspectRatio}
            height={height}
          />
        </ExerciseVideoOptionsContext.Provider>
        {reduce ? <Note c={c} text={GUIDE_MESSAGES.reduceMotion} /> : null}
        {step.media.kind === 'reference' ? <Note c={c} text={GUIDE_MESSAGES.thirdPartyPlayer} /> : null}
      </View>
    );
  }
  if (step.id === 'why') {
    /* 승인된 구간 영상이 없으면 영상 없이 설명만(다른 영상을 대신 보이지 않는다) */
    if (!step.clip) return null;
    if (clipFailed) return <Note c={c} text={GUIDE_MESSAGES.mediaFailed} />;
    return <GuideClip clip={step.clip} label={step.purposeLabel ?? step.title} onState={onClipState} />;
  }
  return <EquipmentPicture guidance={step.guidance} c={c} />;
}

function EquipmentPicture({ guidance, c }: { guidance: IntensityGuidance; c: Palette }) {
  const equipment = guidance.kind === 'effort' ? null : guidance.equipment;
  if (!equipment) return null;
  const photo = photoFor(equipment);
  if (photo != null)
    return <Image source={photo} accessibilityLabel={GUIDE_A11Y.photo(equipment)} resizeMode="contain" style={st.photo} />;
  /* 승인된 사진이 없으면 글로 — 장비 이름을 크게 */
  return (
    <View accessible accessibilityLabel={`${equipment}. ${GUIDE_MESSAGES.photoMissing}`} style={[st.photoText, { backgroundColor: withAlpha(c.ink, 0.05) }]}>
      <Text style={[TYPE.section, { color: c.ink }]}>{equipment}</Text>
    </View>
  );
}

/* ------------------------------------------ 단계별 글 ------------------------------------------ */

function StepCopy({
  step,
  c,
  clipFailed,
  referenceInput,
  unit,
  onManualReference,
}: {
  step: GuideStep;
  c: Palette;
  clipFailed: boolean;
  referenceInput: NumericInputState | null;
  unit: WeightUnit;
  onManualReference?: (kg: number | null) => void;
}) {
  if (step.id === 'what')
    return (
      <>
        <Text style={[TYPE.reading, { color: c.ink }]}>{step.text}</Text>
        {step.facts.length ? (
          <View style={st.facts}>
            {step.facts.map((f) => (
              <View key={f} style={[st.fact, { backgroundColor: withAlpha(c.ink, 0.06) }]}>
                <Text style={[TYPE.sub, { color: c.ink }]}>{f}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </>
    );
  if (step.id === 'why')
    return (
      <>
        {step.purposeLabel ? (
          <View style={[st.fact, { alignSelf: 'flex-start', backgroundColor: c.skyTint }]}>
            <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>{step.purposeLabel}</Text>
          </View>
        ) : null}
        <Text style={[TYPE.reading, { color: c.ink }]}>{step.text}</Text>
        <View style={{ gap: 4 }}>
          <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>{GUIDE_LABELS.observation}</Text>
          <Text style={[TYPE.body, { color: c.ink }]}>{shownObservation(step, clipFailed)}</Text>
        </View>
      </>
    );
  return <IntensityCopy guidance={step.guidance} referenceInput={referenceInput} unit={unit} c={c} onManualReference={onManualReference} />;
}

/* 구간은 화면 단위로 — 아래 끝은 올림, 위 끝은 내림(0.1)이라 보이는 구간이 허용 구간보다 넓어지지 않는다 */
const lowText = (kg: number, unit: WeightUnit) => `${Math.ceil(toWeight(kg, unit) * 10 - 1e-7) / 10}`;
const highText = (kg: number, unit: WeightUnit) => `${Math.floor(toWeight(kg, unit) * 10 + 1e-7) / 10}`;

/*
 * 강도 — 숫자(승인된 정책 · 기준값이 있을 때) · 말 안내(그 밖). 기준값 칸은 숫자 정책이 있고 기준값이 필요하거나 준비됐을 때 늘 같은 자리에
 * 둔다(잘못 넣어 숫자가 사라져도 칸과 적은 글이 남아 고칠 수 있게). 계산은 운동에 저절로 쓰지 않는다.
 */
function IntensityCopy({
  guidance,
  referenceInput,
  unit,
  c,
  onManualReference,
}: {
  guidance: IntensityGuidance;
  referenceInput: NumericInputState | null;
  unit: WeightUnit;
  c: Palette;
  onManualReference?: (kg: number | null) => void;
}) {
  const numeric = guidance.kind === 'numeric' ? guidance : null;
  const other = guidance.kind === 'numeric' ? null : guidance;
  const field = !!onManualReference && (referenceInput?.state === 'ready' || referenceInput?.state === 'needs-input');
  return (
    <>
      {numeric ? (
        <View style={{ gap: 12 }}>
          <Text style={[TYPE.body, { color: c.ink }]}>{numeric.text}</Text>
          <Text style={[TYPE.section, { color: c.ink }]}>
            {lowText(numeric.interval.lowKg, numeric.unit)}~{highText(numeric.interval.highKg, numeric.unit)} {numeric.unit}
          </Text>
          <View style={{ gap: 4 }}>
            <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>{GUIDE_LABELS.offeredWeights}</Text>
            {numeric.offered.length ? (
              <View style={st.facts}>
                {numeric.offered.map((w) => (
                  <View key={w} style={[st.fact, { backgroundColor: withAlpha(c.ink, 0.06) }]}>
                    <Text style={[TYPE.sub, { color: c.ink }]}>
                      {w} {numeric.unit}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={[TYPE.body, { color: c.ink }]}>{GUIDE_LABELS.noOfferedWeight}</Text>
            )}
          </View>
        </View>
      ) : other ? (
        <View style={{ gap: 12 }}>
          <Text style={[TYPE.reading, { color: c.ink }]}>{other.text}</Text>
          <Points points={other.points} c={c} />
        </View>
      ) : null}
      {field ? <ReferenceField key="reference" input={referenceInput!} unit={unit} c={c} onManualReference={onManualReference!} /> : null}
      {numeric ? <Text style={[TYPE.sub, { color: c.muted }]}>{numeric.footnote}</Text> : null}
    </>
  );
}

function ReferenceField({
  input,
  unit,
  c,
  onManualReference,
}: {
  input: Extract<NumericInputState, { state: 'ready' | 'needs-input' }>;
  unit: WeightUnit;
  c: Palette;
  onManualReference: (kg: number | null) => void;
}) {
  const [text, setText] = useState(() => (input.state === 'ready' ? String(round1(toWeight(input.reference.valueKg, unit))) : ''));
  const source =
    input.state === 'ready' ? `${input.reference.source === 'history' ? GUIDE_LABELS.referenceHistory : GUIDE_LABELS.referenceManual}${input.reference.on ? ` · ${input.reference.on}` : ''}` : null;
  const note =
    input.state === 'needs-input' ? (input.reason === 'invalid' ? GUIDE_MESSAGES.invalidInput : input.reason === 'stale' ? GUIDE_MESSAGES.staleReference : null) : null;
  const commit = () => {
    const raw = text.trim().replace(',', '.');
    if (!raw) return onManualReference(null);
    /* 적은 단위 그대로 kg 로 바꾼다 — 숫자가 아니거나 0 이하면 '잘못 넣음'으로 계산하지 않는다(칸과 글은 남는다) */
    const kg = manualReferenceFrom(Number(raw), unit);
    onManualReference(kg ?? Number.NaN);
  };
  return (
    <View style={{ gap: 4 }}>
      <Text style={[TYPE.sub, { color: c.muted, fontWeight: '600' }]}>
        {GUIDE_LABELS.reference} ({unit}){source ? ` · ${source}` : ''}
      </Text>
      <TextInput
        value={text}
        onChangeText={setText}
        onEndEditing={commit}
        onSubmitEditing={commit}
        keyboardType="decimal-pad"
        returnKeyType="done"
        accessibilityLabel={`${GUIDE_LABELS.reference} ${unit}`}
        style={[TYPE.body, st.input, { color: c.ink, borderColor: note ? c.danger : c.line }]}
      />
      {note ? (
        <Text accessibilityRole="alert" style={[TYPE.sub, { color: c.danger }]}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

function Points({ points, c }: { points: string[]; c: Palette }) {
  if (!points.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {points.map((p) => (
        <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={[TYPE.body, { color: c.muted }]}>·</Text>
          <Text style={[TYPE.body, { color: c.ink, flex: 1 }]}>{p}</Text>
        </View>
      ))}
    </View>
  );
}

function Note({ c, text }: { c: Palette; text: string }) {
  return (
    <View style={[st.note, { backgroundColor: withAlpha(c.ink, 0.05) }]}>
      <Text style={[TYPE.body, { color: c.muted }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  mediaCol: { flex: 1, minWidth: 0 },
  copyCol: { flex: 1, minWidth: 0 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  photo: { width: '100%', height: 200 },
  photoText: { borderRadius: 18, minHeight: 120, alignItems: 'center', justifyContent: 'center', padding: 16 },
  note: { borderRadius: 16, padding: 14 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, minHeight: 44, paddingHorizontal: 12 },
  /* 화면에는 안 보이고 화면 읽기만 읽는 글 */
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', color: 'transparent' },
});
