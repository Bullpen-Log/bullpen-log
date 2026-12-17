import type { BlurView as BlurViewType } from 'expo-blur';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { TYPE, usePalette, useTheme, withAlpha, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';

/**
 * 화면 가운데 뜨는 입력 카드의 틀 — 투구 기록(pitch/quick-step.tsx)과 체크인(app/checkin.tsx)이 같이 쓴다(2026-12-04 김민 확정:
 * 위 줄(제목 · X) → 날짜 → 단계 탭 → 박스 → 아래 단추). 위 끝은 가장 큰 카드에 맞춰 한 자리에 두고 아래로만 늘린다(단계를 오갈 때
 * 카드가 위아래로 뛰지 않게). 넘치면 박스 안만 굴린다. 자판이 카드를 가리면 날짜 · 단계 탭을 접고 위로 붙인다.
 */

/** 카드 위 끝 자리를 정하는 가장 큰 카드 높이 — 두 탭이 같은 자리에 뜬다 */
export const CARD_SPACE = 640;

/* 흐림 부품이 없는 옛 앱(화면 코드만 새로 받은 바이너리)에서도 열리게 — 있으면 흐림, 없으면 어둠만 조금 더 진하게(app/more.tsx 와 같은 길) */
const BlurView: typeof BlurViewType | null = requireOptionalNativeModule('ExpoBlur')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;

/**
 * 카드 뒤 — 뒤 화면을 흐리고 어둡게. 누르면 닫기(적은 게 있으면 묻는다).
 * 2026-12-04 김민: 카드 밑부분이 뒤 배경과 겹쳐 떠 있는 느낌이 없다 → 더 어둡게 + 카드에 테두리(useEntrySheetSkin).
 */
export function EntryBackdrop({ onPress }: { onPress: () => void }) {
  const light = useTheme() === 'light';
  const dim = light ? `rgba(0,0,0,${BlurView ? 0.34 : 0.5})` : `rgba(2,5,12,${BlurView ? 0.62 : 0.78})`;
  return (
    <>
      {BlurView ? <BlurView intensity={22} tint={light ? 'light' : 'dark'} style={StyleSheet.absoluteFill} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onPress} style={[StyleSheet.absoluteFill, { backgroundColor: dim }]} />
    </>
  );
}

/** 카드 겉 — 바탕 · 뒤와 가르는 테두리 한 줄 · 그림자. 두 카드가 같이 쓴다 */
export function useEntrySheetSkin() {
  const c = usePalette();
  const light = useTheme() === 'light';
  return {
    /* 어두운 테마는 바탕(page)과 박스(card) 사이로 한 단계 밝게 — 어두워진 뒤보다 떠 보이고 안 박스는 그대로 갈린다 */
    backgroundColor: light ? c.page : mixHex(c.page, c.card, 0.45),
    borderWidth: 1,
    borderColor: withAlpha(c.ink, light ? 0.08 : 0.16),
    boxShadow: light ? '0 24px 60px rgba(0,0,0,0.22)' : '0 30px 80px rgba(0,0,0,0.65)',
  };
}

/** '#rrggbb' 둘을 t 만큼 섞는다 */
function mixHex(a: string, b: string, t: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** 자판 높이(없으면 0) */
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

/**
 * 카드 자리 — 바깥(onRootLayout)과 카드(onCardLayout)를 재서 top · maxHeight · 접힘(pinned) · 좁은 폰(narrow)을 낸다.
 * 펼친(날짜 · 탭이 보이는) 카드 높이로 자판이 가리는지 본다 — 접은 높이로 다시 재면 붙였다 뗐다 한다.
 */
export function useEntryCardFrame(inset: EdgeInsets) {
  const [boxH, setBoxH] = useState(0);
  const [cardW, setCardW] = useState(0);
  const [fullH, setFullH] = useState(0);
  const { fontScale } = useWindowDimensions();
  const kb = useKeyboardHeight();
  const restTop = Math.max(inset.top + 12, (boxH - CARD_SPACE) / 2);
  const kbTop = boxH - kb;
  const pinned = kb > 0 && restTop + fullH > kbTop - 8;
  const top = pinned ? inset.top + 8 : restTop;
  const maxH = Math.max(0, (kb > 0 ? kbTop - 8 : boxH - Math.max(inset.bottom, 12)) - top);
  return {
    ready: boxH > 0,
    restTop,
    keyboardOverlap: kb > 0 ? Math.max(0, kb + 8 - restTop) : 0,
    pinned,
    narrow: cardW > 0 && cardW < 380,
    largeText: fontScale > 1.4,
    top,
    maxH,
    onRootLayout: (e: LayoutChangeEvent) => setBoxH(e.nativeEvent.layout.height),
    onCardLayout: (e: LayoutChangeEvent) => {
      setCardW(e.nativeEvent.layout.width);
      if (!pinned) setFullH(e.nativeEvent.layout.height);
    },
  };
}

/** 위 줄 — 가운데 제목, 오른쪽 X(44pt) */
export function EntryCardHead({ c, title, onClose, disabled }: { c: Palette; title: string; onClose: () => void; disabled?: boolean }) {
  return (
    <View style={entryCard.head}>
      <View style={entryCard.x} />
      <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>
        {title}
      </Text>
      <Press accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} disabled={disabled} style={entryCard.x}>
        <View style={[entryCard.xDot, { backgroundColor: withAlpha(c.ink, 0.08) }]}>
          <Icon name="x" size={17} color={disabled ? c.lineStrong : c.muted} />
        </View>
      </Press>
    </View>
  );
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** '12월 4일 금요일' */
export const entryDateText = (date: string) => {
  const at = new Date(`${date}T00:00:00.000Z`);
  return `${at.getUTCMonth() + 1}월 ${at.getUTCDate()}일 ${WEEKDAYS[at.getUTCDay()]}요일`;
};

export function EntryDatePill({ c, text, label }: { c: Palette; text: string; label?: string }) {
  return (
    <View accessible accessibilityLabel={label ?? text} style={[entryCard.datePill, { backgroundColor: c.card }]}>
      <Icon name="calendar-days" size={16} color={c.link} />
      <Text style={[TYPE.buttonCompact, { color: c.ink }]}>{text}</Text>
    </View>
  );
}

export type EntryTab = { label: string; done: boolean; /** 다 채운 단계에 대신 보이는 고른 값(✓ 불펜) */ value?: string | null };

/** 위 단계 표시 — 누르면 그 단계로(값은 그대로). 좁은 폰은 지금 단계만 이름 */
export function EntryTabs({ c, tabs, current, narrow, onGo, numberScaleLimit }: { numberScaleLimit?: number; c: Palette; tabs: EntryTab[]; current: number; narrow: boolean; onGo: (i: number) => void }) {
  return (
    <View accessibilityRole="tablist" style={[entryCard.tabs, { backgroundColor: withAlpha(c.ink, 0.05) }]}>
      {tabs.map((t, i) => {
        const on = i === current;
        const value = t.done && !on ? (t.value ?? null) : null;
        return (
          <Press
            key={t.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${i + 1}단계 ${t.label}${value ? `, ${value}` : t.done ? ', 입력함' : ''}`}
            onPress={() => onGo(i)}
            style={[entryCard.tab, narrow && !on ? entryCard.tabNarrow : null, on && { backgroundColor: c.page, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }]}
          >
            <View style={[entryCard.tabNum, { backgroundColor: on ? c.action : t.done ? c.skyTint : 'transparent' }]}>
              {t.done && !on ? <Icon name="check" size={12} color={c.link} /> : <Text maxFontSizeMultiplier={numberScaleLimit} style={[TYPE.sub, { color: on ? c.onAction : c.muted, fontWeight: '700' }]}>{i + 1}</Text>}
            </View>
            {!narrow || on ? (
              <Text numberOfLines={1} style={[TYPE.sub, { color: on || value ? c.ink : c.muted, fontWeight: on ? '600' : '500', flexShrink: 1 }]}>
                {value ?? t.label}
              </Text>
            ) : null}
          </Press>
        );
      })}
    </View>
  );
}

/** 박스 제목 줄 — 왼쪽 제목, 오른쪽 작은 칩 · 글 단추 */
export function EntryBoxHead({ c, title, right }: { c: Palette; title: string; right?: ReactNode }) {
  return (
    <View style={entryCard.boxHead}>
      <Text accessibilityRole="header" style={[TYPE.heading, { fontSize: 22, color: c.ink }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

/** 아래 '이전' 단추 */
export function EntryPrev({ c, onPress, disabled }: { c: Palette; onPress: () => void; disabled?: boolean }) {
  return (
    <Press accessibilityRole="button" onPress={onPress} disabled={disabled} style={[entryCard.prev, { backgroundColor: c.chip }]}>
      <Icon name="chevron-left" size={18} color={disabled ? c.muted : c.link} />
      <Text style={[TYPE.buttonCompact, { color: disabled ? c.muted : c.link }]}>이전</Text>
    </Press>
  );
}

export const entryCard = StyleSheet.create({
  sheet: { position: 'absolute', left: 12, right: 12, borderRadius: 30, paddingTop: 8, paddingHorizontal: 14, paddingBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  xDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  datePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 7, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, marginTop: 2, marginBottom: 10 },
  tabs: { flexDirection: 'row', borderRadius: 20, padding: 4, gap: 4, marginBottom: 10 },
  tab: { flex: 1, minHeight: 44, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  tabNarrow: { flex: 0, width: 52 },
  tabNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  box: { borderRadius: 24, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 16, gap: 14, overflow: 'hidden' },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  prev: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 52, paddingHorizontal: 16, borderRadius: 16 },
});
