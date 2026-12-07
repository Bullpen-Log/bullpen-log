import { useRoute } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCK, DOCK_ABOVE_GAP, dockAboveRowBottom, dockCircleRoute, dockRowFits, dockRowSlotBottom, dockScrollBottom, dockSlotLeft } from './dock-model';
import { useCoachDockSlot, useDockShell } from './dock-store';

/*
 * 동그라미가 서는 화면의 바닥 자리 비우기(2026-12-07 R2 검수 4번 → R3 오른쪽으로). 규칙은 dock-model.ts '동그라미가 서는 화면의 바닥 자리 비우기'.
 * - 굴리는 본문: contentContainerStyle 의 paddingBottom 을 useDockBottom(원래 값)으로.
 * - 바닥에 붙은 단추 줄: 줄 맨 끝에 <DockRowSlot left right /> — 동그라미가 그 칸(줄 오른쪽 끝)에 선다. 줄이 너무 좁으면 칸을 비우지 않고 줄 오른쪽 위.
 * - 줄이 여럿인 바닥 막대: useDockGutter — 막대 오른쪽에 자리를 비우고 동그라미는 그 아래. 좁으면 막대 오른쪽 위.
 * 코치를 못 쓰는 계정 · 숨는 화면 · 창(시트) 안에서는 아무것도 바꾸지 않는다(원래 값 · 빈 칸 없음).
 */

/** 이 화면에 기본 자리 동그라미가 설 수 있나. 자판이 잠깐 버튼을 숨겨도 그대로 둔다 — 화면이 출렁이지 않게 */
export function useDockCircleHere(): boolean {
  const name = useRoute().name;
  const shell = useDockShell();
  return shell.ready && shell.coach && !shell.inOrg && dockCircleRoute(name);
}

/** 굴리는 본문의 끝 여백 — 끝이 동그라미 위에서 끝나게(paddingBottom: useDockBottom(inset.bottom + 32)) */
export function useDockBottom(base: number): number {
  const here = useDockCircleHere();
  const inset = useSafeAreaInsets();
  return here ? dockScrollBottom(base, inset.bottom) : base;
}

/** 바닥 막대 오른쪽 자리(useDockGutter)와 막대 안 내용 사이 */
const GUTTER_GAP = 10;

/**
 * 줄이 여럿인 바닥 막대(따라 하기 · 마무리 · 루틴 편집처럼 단계마다 단추가 바뀌는 막대).
 * - 맞으면: 막대 오른쪽에 버튼 자리를 비우고(pad 를 오른쪽 여백에 더한다) 동그라미는 그 자리 아래(막대 밑 여백 바로 위).
 * - 막대 안 내용이 minContent 보다 좁아지면: 자리를 비우지 않고(pad 0) 막대 오른쪽 끝 바로 위 — 단추는 원래 폭 그대로. 막대 높이는 onLayout 으로 잰다
 *   (막대가 화면 바닥에 붙어 있다고 본다).
 * left · right = 막대 안쪽 양옆 끝(창에서 잰 여백), bottom = 막대의 밑 여백.
 */
export function useDockGutter(left: number, right: number, bottom: number, minContent = 240): { pad: number; onLayout: (e: LayoutChangeEvent) => void } {
  const here = useDockCircleHere();
  const { width: win } = useWindowDimensions();
  const fits = dockRowFits(win, left, right, GUTTER_GAP, minContent);
  const [height, setHeight] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    setHeight((p) => (p === h ? p : h));
  }, []);
  const slot = !here ? null : fits ? { left: dockSlotLeft(win, right), bottom } : height > 0 ? { left: dockSlotLeft(win, right), bottom: height + DOCK_ABOVE_GAP } : null;
  useCoachDockSlot(slot, 1);
  return { pad: here && fits ? DOCK.button + GUTTER_GAP : 0, onLayout };
}

/**
 * 바닥 단추 줄(flexDirection: 'row')의 맨 끝에 두는 버튼 칸 — 동그라미가 이 칸 가운데에 선다(영상 비교 도구 줄과 같은 방식, 오른쪽 끝).
 * left · right 는 줄 안쪽 양옆 끝(창에서 잰 여백 — useBarSide 값 · readableLeft(창 폭, 여백)). 높이는 줄을 따른다.
 * 줄 안쪽에서 이 칸(52 + gap)을 빼고 minRow 보다 좁아지면 칸을 비우지 않고 줄 오른쪽 끝 바로 위에 세운다 — 단추를 줄이지 않는다.
 * 세로 자리는 창 안에서 잰다 — 화면이 옆으로 밀려 들어오는 동안에도 세로는 그대로라 맞다. 자판이 올라와 있으면 재지 않고(그동안 버튼이 숨는다) 내려간 뒤 다시 잰다.
 */
export function DockRowSlot({ left, right, gap = 0, hidden = false, minRow = 160 }: { left: number; right: number; gap?: number; hidden?: boolean; minRow?: number }) {
  const here = useDockCircleHere();
  /* hidden — 칸만 잠깐 접는다(글 입력 줄에 자판이 올라온 동안: 그동안 버튼도 숨는다). 잰 자리는 그대로 둔다 */
  const show = here && !hidden;
  const ref = useRef<ComponentRef<typeof View>>(null);
  const { width: winW, height: winH } = useWindowDimensions();
  const fits = dockRowFits(winW, left, right, gap, minRow);
  const [bottom, setBottom] = useState<number | null>(null);
  const measure = useCallback(() => {
    if (Keyboard.isVisible()) return;
    ref.current?.measureInWindow((_x, y, _w, h) => {
      if (!(h > 0) || !Number.isFinite(y)) return;
      const next = fits ? dockRowSlotBottom(y, h, winH) : dockAboveRowBottom(y, winH);
      setBottom((prev) => (prev === next ? prev : next));
    });
  }, [winH, fits]);
  /* 그릴 때마다 다시 잰다 — 줄 위 · 아래에 다른 것이 붙고 떨어지면(숫자판 · '한 세트 더') 줄이 움직여도 이 칸의 onLayout 은 오지 않는다 */
  useEffect(() => {
    if (show) measure();
  });
  useEffect(() => {
    if (!here) return;
    const sub = Keyboard.addListener('keyboardDidHide', measure);
    return () => sub.remove();
  }, [here, measure, winW]);
  useCoachDockSlot(here && bottom != null ? { left: dockSlotLeft(winW, right), bottom } : null, 1);
  if (!show) return null;
  return (
    <View
      ref={ref}
      onLayout={measure}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      /* 맞지 않으면 폭 0 — 재기만 한다(줄 높이를 따라 줄 윗변을 안다) */
      style={{ width: fits ? DOCK.button + gap : 0, marginLeft: fits ? 0 : -1, alignSelf: 'stretch' }}
    />
  );
}
