import type { Href } from 'expo-router';
import { useEffect, useRef, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { KeyboardState, useAnimatedKeyboard, useAnimatedReaction, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LESSON_TEXT_MAX } from '@/lib/mechanics/lesson-turn';
import { LESSON_DOCK, lessonField, lessonKeyboardLift, lessonKeys, lessonSpot, type LessonKeys } from '~/coach/dock-lesson';
import { dockGeometry } from '~/coach/dock-model';
import { setLessonAnchor } from '~/coach/dock-store';
import { TYPE, usePalette } from '~/lib/ui';
import { ClearGlassFace } from '~/shell/clear-glass';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { pushOpen } from '~/shell/release';
import { sinkerLessonDock, sinkerLessonHeld, sinkerLessonLift } from '~/shell/tab-bar-compact';
import { onLessonFocus } from './focus';
import { setLessonDraft, useLessonDraft } from './store';

export type LessonAiView = { ready: true; left: number } | { ready: false; why: string; text: string; to: string | null };
const LABEL = 'AI 코치에게 투구 질문';
/** 하단바의 칸 수 — 투구 네 칸 */
const TABS = 4;

/**
 * 레슨 질문 칸 — 하단바 바로 위, 하단바와 같은 폭. 왼쪽 빈자리에는 코치 S 가 옮겨 와 선다(그림은 coach/dock.tsx 하나뿐 — 여기서 S 를 또 그리지 않는다).
 * S 가 오는 진행 값(sinkerLessonDock)을 그대로 읽어 S 자리에서 오른쪽으로 펴진다. 자판이 오르면 S 와 같은 값만큼 함께 오른다.
 * 저절로 자판을 띄우거나 보내지 않는다. 이용 조건이 안 되면 같은 자리에 까닭을 적고, 풀 수 있으면 그 화면으로 보낸다.
 */
export function LessonField({ on, bottom, ai, busy, onHeight, onSend, onTab }: {
  /** 이 칸이 보인다(레슨 칸이고 상세가 덮지 않음) — 이때만 S 의 자리를 알린다 */
  on: boolean;
  bottom: number;
  ai: LessonAiView;
  busy: boolean;
  /** 잰 높이 — 여러 줄 · 큰 글씨 · 막힌 까닭으로 높아지면 본문 끝 여백이 따라간다 */
  onHeight: (height: number) => void;
  onSend: (text: string) => void;
  onTab: (href: string) => void;
}) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const win = useWindowDimensions();
  const draft = useLessonDraft();
  const spot = lessonSpot(dockGeometry(win.width, inset, TABS), win.height, bottom);
  const { x, y } = spot.anchor;
  /* 이 칸이 가려지면(다른 투구 칸 · 드릴 상세 · 이용 자격이 바뀜) S 는 하단바 옆으로 돌아간다. 돌아가는 길은 버튼 층이 마지막 자리를 기억한다 */
  useEffect(() => {
    setLessonAnchor(on ? { x, y } : null);
  }, [on, x, y]);
  useEffect(() => () => setLessonAnchor(null), []);

  /*
   * 자판과 함께 오르내리는 높이 — 칸이 가려진 뒤에도 자판이 다 내려갈 때까지 따라간다. 그래야 S 가 보이던 자리에서 떠나 돌아간다(0 으로 바로 돌리면 튄다).
   * 하단바 옆 제자리의 S 는 이 값을 읽지 않는다(dock-lesson.ts lessonDockFrame).
   */
  const keyboard = useAnimatedKeyboard();
  const rest = spot.bottom;
  const keys = useSharedValue<LessonKeys>({ height: 0, full: 0 });
  /* 다 오른 자판의 높이 — iOS 가 오르기 시작할 때 알린다. 그 전 장면은 창 높이의 0.4 로 어림한다 */
  const target = useSharedValue(win.height * 0.4);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e) => target.set(Math.max(0, win.height - e.endCoordinates.screenY)));
    return () => show.remove();
  }, [target, win.height]);
  useAnimatedReaction(
    () => ({ height: keyboard.height.value, state: keyboard.state.value, target: target.value }),
    (now) => {
      const phase = now.state === KeyboardState.OPENING ? 'opening' : now.state === KeyboardState.OPEN ? 'open' : 'closing';
      const next = lessonKeys(keys.get(), now.height, phase, now.target);
      keys.set(next);
      sinkerLessonLift.set(lessonKeyboardLift(next.height, rest, next.full));
    },
    [rest]
  );
  /*
   * 떠나는 순간의 높이를 자판을 내리기 전에 잡는다 — S 가 첫 걸음을 떼기 전에 화면이 멈추면 그사이 자판이 다 내려가, 첫 장면에 잡은 높이는 이미 바닥이었다(223pt).
   * 되돌아오던 중에 또 떠나면 쥐고 있던 높이를 그대로 둔다.
   */
  useEffect(() => {
    if (!on) {
      Keyboard.dismiss();
      return;
    }
    return () => {
      if (sinkerLessonDock.get() > 0 && sinkerLessonHeld.get() === null) sinkerLessonHeld.set(sinkerLessonLift.get());
    };
  }, [on]);

  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -sinkerLessonLift.value }] }));
  const width = spot.width;
  const face = useAnimatedStyle(() => ({ width: LESSON_DOCK.field + (width - LESSON_DOCK.field) * lessonField(sinkerLessonDock.value) }), [width]);
  /* 유리는 불투명도를 움직이지 않는다(위 겹의 투명도가 유리를 지운다) — 다 접히면 아예 치운다 */
  const shown = useAnimatedStyle(() => ({ display: sinkerLessonDock.value > 0.02 ? 'flex' : 'none' }));
  const words = useAnimatedStyle(() => ({ opacity: Math.max(0, (lessonField(sinkerLessonDock.value) - 0.55) / 0.45) }));

  const ready = ai.ready;
  /* 위의 '투구할 때 어떤 점이 궁금하세요?'를 누르면 이 칸에 커서를 둔다 — 보일 때만, 보내지는 않는다 */
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => (on && ready ? onLessonFocus(() => input.current?.focus()) : undefined), [on, ready]);
  const can = ready && !busy && draft.trim() !== '';
  const send = () => {
    if (!can) return;
    onSend(draft);
    setLessonDraft('');
    Keyboard.dismiss();
  };
  const to = ai.ready ? null : ai.to;
  return (
    <Animated.View
      pointerEvents={on ? 'box-none' : 'none'}
      /* 질문 칸을 누른 것은 본문을 누른 것이 아니다 — 하단바가 접히지 않게 */
      onTouchStart={(e) => e.stopPropagation()}
      style={[st.place, { left: spot.left, width, bottom: spot.bottom }, shown, lift]}
    >
      <Animated.View testID="lesson-field" onLayout={(e) => onHeight(Math.ceil(e.nativeEvent.layout.height))} style={[st.face, face]}>
        <ClearGlassFace c={c} radius={LESSON_DOCK.field / 2} />
        <Animated.View style={[st.row, { width }, words]}>
          {ready ? (
            <>
              <TextInput
                ref={input}
                testID="lesson-input"
                value={draft}
                onChangeText={setLessonDraft}
                placeholder={LABEL}
                placeholderTextColor={c.muted}
                /* 비어 있으면 iOS 가 안내 글을 이름으로 읽는다 — 이름까지 주면 두 번 읽는다 */
                accessibilityLabel={draft ? LABEL : undefined}
                maxLength={LESSON_TEXT_MAX}
                multiline
                submitBehavior="submit"
                returnKeyType="send"
                enablesReturnKeyAutomatically
                onSubmitEditing={send}
                style={[st.input, { color: c.ink }]}
              />
              <Press
                testID="lesson-send"
                accessibilityRole="button"
                accessibilityLabel="질문 보내기"
                accessibilityState={{ disabled: !can, busy }}
                disabled={!can}
                onPress={send}
                style={st.send}
              >
                <View style={[st.sendFace, { backgroundColor: can ? c.action : c.chip }]}>
                  {busy ? <ActivityIndicator size="small" color={c.link} /> : <Icon name="arrow-up" size={18} strokeWidth={2.6} color={can ? c.onAction : c.muted} />}
                </View>
              </Press>
            </>
          ) : (
            <Press
              testID="lesson-block"
              accessibilityRole={to ? 'button' : 'text'}
              disabled={!to}
              onPress={() => to && (to === '/coach' ? onTab(to) : pushOpen(to as Href))}
              style={st.block}
            >
              <Text lineBreakStrategyIOS="hangul-word" style={[TYPE.body, { flex: 1, color: c.ink }]}>
                {ai.text}
              </Text>
              {to ? <Icon name="chevron-right" size={18} color={c.link} /> : null}
            </Press>
          )}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const LEFT = LESSON_DOCK.inset + LESSON_DOCK.size + 10;
const st = StyleSheet.create({
  place: { position: 'absolute' },
  face: { minHeight: LESSON_DOCK.field, borderRadius: LESSON_DOCK.field / 2, overflow: 'hidden' },
  row: { minHeight: LESSON_DOCK.field, flexDirection: 'row', alignItems: 'flex-end', paddingLeft: LEFT },
  input: { flex: 1, minHeight: LESSON_DOCK.field, maxHeight: 116, fontSize: 17, lineHeight: 22, paddingTop: 17, paddingBottom: 17, paddingRight: 4 },
  send: { width: 56, height: LESSON_DOCK.field, alignItems: 'center', justifyContent: 'center' },
  sendFace: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  block: { flex: 1, minHeight: LESSON_DOCK.field, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingRight: 18 },
});
