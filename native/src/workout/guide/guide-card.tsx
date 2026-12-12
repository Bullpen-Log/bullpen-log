import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUIDE_A11Y, GUIDE_LABELS, GUIDE_MESSAGES } from '@/lib/workout/guide/copy';
import type { GuideMode, GuidePlan, GuideStep } from '@/lib/workout/guide/contract';
import { TYPE, usePalette, type Palette } from '~/lib/ui';
import { ActionButton } from '~/shell/action-button';
import { EntryBackdrop, EntryCardHead, entryCard, useEntrySheetSkin } from '~/shell/entry-card';
import { guideCardFrame } from './card-frame';
import { useExerciseVideoLifecycle } from '../exercise-video-visibility';
import { GuideClip } from './guide-clip';
import { GuideReferencePlayer } from './guide-reference';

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

export type GuideCardProps = {
  visible: boolean;
  plan: GuidePlan;
  mode: GuideMode;
  canStart: boolean;
  canHide: boolean;
  hideBusy: boolean;
  hideError: string | null;
  onClose: () => void;
  onStart: () => void;
  onHide: () => void;
  onShown?: () => void;
};

/** 순위는 필수 절차가 아니다. 첫 화면에서 곧바로 시작하거나 닫을 수 있다. */
export function GuideCard(props: GuideCardProps) {
  const { visible, plan, mode } = props;
  return visible ? <Body {...props} key={[plan.key.kind, plan.key.id, mode].join(':')} /> : null;
}

function Body({ plan, mode, canStart, canHide, hideBusy, hideError, onClose, onStart, onHide, onShown }: GuideCardProps) {
  const c = usePalette();
  const reduce = useReduceMotion();
  const inset = useSafeAreaInsets();
  const win = useWindowDimensions();
  const skin = useEntrySheetSkin();
  const [root, setRoot] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);
  const [second, select] = useState<string | null>(null);
  const idx = second && plan.steps[1]?.purposeLabel === second ? 1 : 0;
  const step = plan.steps[idx] ?? plan.steps[0];
  const preview = mode === 'preview';
  const { top, left, width, maxHeight, roomy } = guideCardFrame({
    rootW: root.w || win.width,
    rootH: root.h || win.height,
    insetTop: inset.top,
    insetBottom: inset.bottom,
    keyboard: 0,
    cardH,
    fontScale: win.fontScale,
  });
  const stack = width < 335 || win.fontScale > 1.25;
  const actionTaken = useRef(false);
  const [moving, setMoving] = useState(false);
  const [exit] = useState(() => new Animated.Value(0));
  const running = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(
    () => () => {
      const animation = running.current;
      running.current = null;
      animation?.stop();
    },
    []
  );
  useExerciseVideoLifecycle(() => {
    const animation = running.current;
    if (!animation) return;
    running.current = null;
    animation.stop();
    exit.setValue(0);
    actionTaken.current = false;
    setMoving(false);
  });
  const close = () => {
    if (!actionTaken.current) onClose();
  };
  const proceed = () => {
    if (actionTaken.current || hideBusy) return;
    actionTaken.current = true;
    if (!canStart || preview) return onClose();
    if (reduce !== false) return onStart();
    setMoving(true);
    const animation = Animated.timing(exit, { toValue: 1, duration: 180, useNativeDriver: true });
    running.current = animation;
    animation.start(({ finished }) => {
      if (running.current !== animation) return;
      running.current = null;
      if (finished) onStart();
      else {
        exit.setValue(0);
        actionTaken.current = false;
        setMoving(false);
      }
    });
  };
  const describe = step.purposeLabel ? GUIDE_A11Y.rank(idx + 1, step.purposeLabel) : step.title;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${GUIDE_A11Y.card(plan.title)}. ${describe}. ${step.text}`);
  }, [describe, plan.title, step.text]);

  const actions = (
    <View style={[entryCard.foot, stack && st.stack]}>
      {canHide && !preview ? (
        <ActionButton
          label={hideError ? GUIDE_LABELS.retry : GUIDE_LABELS.hide}
          tone="secondary"
          onPress={() => {
            if (!actionTaken.current) onHide();
          }}
          disabled={moving}
          busy={hideBusy}
          style={!stack && st.flex}
        />
      ) : null}
      <ActionButton
        label={preview ? GUIDE_LABELS.back : canStart ? GUIDE_LABELS.start : GUIDE_LABELS.confirm}
        onPress={proceed}
        disabled={hideBusy || moving}
        style={!stack && st.flex}
      />
    </View>
  );
  /* 가로 화면과 아주 큰 글씨에서 버튼도 스크롤할 수 있어야 본문이 사라지지 않는다. */
  const scrollActions = maxHeight < 270 * win.fontScale;
  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType={reduce || canStart ? 'none' : 'fade'}
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={close}
      onShow={onShown}
    >
      <View
        pointerEvents={moving ? 'none' : 'auto'}
        style={StyleSheet.absoluteFill}
        onLayout={({ nativeEvent: { layout } }) => setRoot({ w: layout.width, h: layout.height })}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
          <EntryBackdrop onPress={close} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={GUIDE_A11Y.card(plan.title)}
          onAccessibilityEscape={close}
          onLayout={(e) => setCardH(e.nativeEvent.layout.height)}
          style={[
            entryCard.sheet,
            skin,
            {
              top,
              left,
              right: undefined,
              opacity: cardH > 0 ? 1 : 0,
              width,
              maxHeight,
              transform: [{ translateX: exit.interpolate({ inputRange: [0, 1], outputRange: [0, (root.w || win.width) - left + 16] }) }],
            },
          ]}
        >
          <EntryCardHead c={c} title={step.title} onClose={close} disabled={moving} />
          <ScrollView alwaysBounceVertical={false} style={entryCard.scroll}>
            <View style={[entryCard.box, { backgroundColor: c.card }]}>
              <Text accessibilityRole="header" style={[TYPE.section, { color: c.ink }]}>
                {plan.title}
              </Text>
              {plan.steps.length === 2 ? (
                <View accessibilityRole="tablist" style={[st.ranks, stack && st.stack]}>
                  {plan.steps.map((purpose, i) => {
                    const selected = i === idx;
                    const label = GUIDE_A11Y.rank(i + 1, purpose.purposeLabel!);
                    return (
                      <Pressable
                        key={label}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        accessibilityLabel={label}
                        disabled={moving}
                        onPress={() => select(i === 1 ? purpose.purposeLabel : null)}
                        style={[
                          st.rank,
                          !stack && st.flex,
                          { backgroundColor: selected ? c.skyTint : c.chip, borderColor: selected ? c.link : c.line },
                        ]}
                      >
                        <Text style={[TYPE.sub, { fontWeight: '700', textAlign: 'center', color: selected ? c.link : c.muted }]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : step.purposeLabel ? (
                <Text style={[TYPE.card, { color: c.link }]}>{describe}</Text>
              ) : null}
              <Purpose
                key={`${idx}:${step.clip?.mediaId ?? step.reference?.purpose ?? ''}`}
                step={step}
                reduce={reduce}
                roomy={roomy}
                c={c}
                active={!moving}
              />
              {hideError ? (
                <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[TYPE.body, { color: c.danger }]}>
                  {hideError}
                </Text>
              ) : null}
            </View>
            {scrollActions ? actions : null}
          </ScrollView>
          {!scrollActions ? actions : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** 승인된 구간이 있을 때만 그 장면의 관찰점을 덧붙인다. */
function Purpose({ step, roomy, c, active, reduce }: { reduce: boolean | null; step: GuideStep; roomy: boolean; c: Palette; active: boolean }) {
  const [failed, setFailed] = useState(false);
  const clip = failed ? null : step.clip;
  const reference = step.reference;
  const sideBySide = !!(reference || clip) && roomy;
  const { fontScale, height } = useWindowDimensions();
  const reasonFirst = !!(reference || clip) && !sideBySide && (fontScale > 1.25 || height < 700);
  const reason = <Text style={[TYPE.reading, { color: c.ink }]}>{step.text}</Text>;
  return (
    <View style={sideBySide ? st.row : { gap: 8 }}>
      {reasonFirst ? reason : null}
      {reference ? (
        <View style={sideBySide ? st.flex : null}>
          <GuideReferencePlayer segment={reference} active={active} reduce={reduce} />
        </View>
      ) : null}
      {clip ? (
        <View style={sideBySide ? st.flex : null}>
          <GuideClip
            active={active}
            clip={clip}
            label={step.purposeLabel ?? step.title}
            onState={(status) => {
              if (status === 'error') setFailed(true);
            }}
          />
        </View>
      ) : null}
      <View style={[sideBySide && st.flex, { gap: 6 }]}>
        {reasonFirst ? null : reason}
        {reference ? <Text style={[TYPE.body, { color: c.muted }]}>{reference.observation}</Text> : null}
        {clip ? <Text style={[TYPE.body, { color: c.muted }]}>{clip.observation}</Text> : null}
        {failed ? <Text style={[TYPE.sub, { color: c.muted }]}>{GUIDE_MESSAGES.mediaFailed}</Text> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  ranks: { flexDirection: 'row', gap: 8 },
  rank: { minHeight: 44, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 16, alignItems: 'center' },
});
