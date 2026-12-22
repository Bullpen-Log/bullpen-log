import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { showAppMenu } from '~/shell/app-dialog';
import * as WebBrowser from 'expo-web-browser';
import { type Href, router } from 'expo-router';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Keyboard, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LENGTH_UNITS, SPEED_UNITS, WEIGHT_UNITS } from '@/lib/units';
import { CC_BY_SA_URL, CONTACT, ICON_CREDITS, MEDICAL_NOTICE, MODEL_CREDIT_CHANGES, MODEL_CREDIT_INTRO, MODEL_CREDITS } from '@/lib/site-info';
import { setPref, usePrefs, type Prefs } from '~/lib/prefs';
import { SITE_URL } from '~/lib/site';
import { RADIUS, TYPE, usePalette, type Palette } from '~/lib/ui';
import { READABLE } from '~/lib/layout';
import { loadBundleInfo } from '~/shell/app-update';
import { canOpen, useRelease, useReleaseDecided } from '~/shell/release';
import { useAppCoachLocale } from '~/lib/app-language';
import { NotificationSettings } from '~/notifications/settings';

type InfoSheet = 'credits' | 'app' | null;
type BundleInfo = Awaited<ReturnType<typeof loadBundleInfo>>;

/** 앱 설정. 표시 단위는 고르는 즉시 앱 저장소와 웹 화면에 같이 반영된다. */
export default function SettingsScreen() {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const prefs = usePrefs();
  const headerHeight = inset.top + 44;
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState<InfoSheet>(null);
  const [bundle, setBundle] = useState<BundleInfo | null>(null);
  const release = useRelease();
  const locale = useAppCoachLocale();
  const [notifications, setNotifications] = useState(false);
  const decided = useReleaseDecided();
  const stageText = !release
    ? decided
      ? '서버에 묻지 못했어요'
      : '확인 중…'
    : release.stage === 'restricted_beta'
      ? release.restricted
        ? '베타 이용 중'
        : '베타 · 전체 이용 가능'
      : '정식(잠금 없음)';
  const version = Constants.expoConfig?.version ?? '확인 중…';
  const updateText = !bundle ? '확인 중…' : bundle.dev ? '개발' : bundle.update ? `화면 ${bundle.update}` : '앱에 든 그대로';
  const runtimeText = !bundle ? '확인 중…' : bundle.dev ? '개발 환경' : bundle.runtime ?? '확인할 수 없어요';

  useEffect(() => {
    void loadBundleInfo().then(setBundle);
  }, []);

  const open = (path: string) => void WebBrowser.openBrowserAsync(`${SITE_URL}${path}`).catch(() => undefined);
  const pick = <K extends Exclude<keyof Prefs, 'theme'>>(key: K, value: Prefs[K]) => {
    if (prefs[key] === value) return;
    void Haptics.selectionAsync();
    setPref(key, value);
  };

  const unitRow = <V extends string,>(icon: SymbolName, label: string, options: readonly { label: string; value: V; hint: string }[], value: V, onChange: (v: V) => void, keywords: string): Item => ({
    icon, label, detail: options.find(o => o.value === value)?.label,
    keywords: [keywords, ...options.map(o => o.label + ' ' + o.hint)].join(' '),
    onPress: () => showAppMenu({
      title: label + ' 단위',
      message: '숫자를 보여주는 단위만 바뀌어요. 지난 기록은 그대로예요.',
      options: [...options.map(o => (o.value === value ? '✓  ' : '') + o.label), '취소'],
      cancelButtonIndex: options.length,
    }, index => {
      const selected = options[index];
      if (selected) onChange(selected.value);
    }),
  });
  const groups: { title: string; items: Item[] }[] = [
    { title: '표시 단위', items: [
      unitRow('length', '길이', LENGTH_UNITS, prefs.length, v => pick('length', v), '키 윙스팬'),
      unitRow('weight', '무게', WEIGHT_UNITS, prefs.weight, v => pick('weight', v), '몸무게 운동 체중'),
      unitRow('speed', '구속', SPEED_UNITS, prefs.speed, v => pick('speed', v), '속도 투구 목표 기록'),
    ] },
    { title: locale === 'ja' ? '通知' : locale === 'en' ? 'Notifications' : '알림',
      items: canOpen('/notice', release) ? [{
        icon: 'bell', label: locale === 'ja' ? '通知設定' : locale === 'en' ? 'Notification settings' : '알림 설정',
        keywords: '알림 푸시', onPress: () => setNotifications(true),
      }] : [] },
    { title: '서비스 정보', items: [
      { icon: 'terms', label: '이용약관', onPress: () => open('/terms') },
      { icon: 'lock', label: '개인정보 처리방침', onPress: () => open('/privacy') },
      { icon: 'shield', label: '3D 분석 국외 이전 동의', onPress: () => router.push('/lab/consent' as Href) },
      { icon: 'cube', label: '그림 · 3D 모델 출처', onPress: () => setSheet('credits') },
      { icon: 'mail', label: '문의하기', keywords: '고객센터 이메일', onPress: () => void Linking.openURL(`mailto:${CONTACT}`).catch(() => undefined) },
    ] },
    { title: '앱 정보', items: [
      { icon: 'info', label: '버전 · 이용 상태', detail: version, keywords: '업데이트', onPress: () => setSheet('app') },
    ] },
  ];
  const visible = groups.map(group => ({
    ...group,
    items: group.items.filter(item => matchesSetting(query, group.title, item.label, item.keywords, item.detail)),
  })).filter(group => group.items.length);

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <ScrollView contentInsetAdjustmentBehavior="never" scrollIndicatorInsets={{ top: headerHeight }}
        keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={[{ paddingTop: headerHeight + 20, paddingBottom: inset.bottom + 32 }, READABLE]}>
        <View style={[st.search, { backgroundColor: c.chip }]}>
          <Glyph name="search" color={c.muted} size={17} />
          <TextInput accessibilityLabel="설정 검색" placeholder="검색" placeholderTextColor={c.muted}
            value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
            returnKeyType="search" style={[st.input, { color: c.ink }]} />
          {!!query && <Pressable accessibilityRole="button" accessibilityLabel="검색 지우기" onPress={() => setQuery('')} style={st.clear}>
            <Glyph name="clear" color={c.muted} size={18} />
          </Pressable>}
        </View>
        {visible.map(({ title, items }, i) => (
          <View key={title} style={i ? { borderTopWidth: 6, borderColor: c.chip } : undefined}>
            <Text accessibilityRole="header" style={[st.sectionTitle, { color: c.muted }]}>{title}</Text>
            {items.map(item => (
              <Pressable key={item.icon} accessibilityRole="button"
                onPress={() => { Keyboard.dismiss(); item.onPress(); }}
                style={({ pressed }) => [st.row, pressed && { backgroundColor: c.chip }]}>
                <Glyph name={item.icon} color={c.ink} />
                <Text style={[st.label, { color: c.ink }]}>{item.label}</Text>
                {item.detail && <Text style={[st.detail, { color: c.muted }]}>{item.detail}</Text>}
                <Glyph name="next" color={c.muted} size={16} />
              </Pressable>
            ))}
          </View>
        ))}
        {!visible.length && <Text accessibilityLiveRegion="polite" style={[st.empty, { color: c.muted }]}>검색 결과 없음</Text>}
        {!query.trim() && <Text style={[st.medical, { color: c.muted }]}>{MEDICAL_NOTICE}</Text>}
      </ScrollView>
      <View style={[st.header, { height: headerHeight }]} pointerEvents="box-none">
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Platform.OS === 'ios' ? (
            <>
              <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />
              <BlurView intensity={22} tint="dark" style={{ height: inset.top }} />
              <Svg width="100%" height={headerHeight} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="settingsShade" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={c.page} stopOpacity={0.74} />
                    <Stop offset="0.74" stopColor={c.page} stopOpacity={0.43} />
                    <Stop offset="1" stopColor={c.page} stopOpacity={0.12} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#settingsShade)" />
              </Svg>
            </>
          ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: c.page }]} />}
        </View>
        <View style={st.toolbar}>
          <Pressable accessibilityRole="button" accessibilityLabel="뒤로 가기" onPress={() => router.back()}
            style={({ pressed }) => [st.back, { backgroundColor: pressed ? c.chip : c.card, borderColor: c.line }]}>
            <Glyph name="back" color={c.ink} />
          </Pressable>
          <Text accessibilityRole="header" style={[st.title, { color: c.ink }]} maxFontSizeMultiplier={1.6}>설정</Text>
        </View>
      </View>
      {notifications && canOpen('/notice', release) ? <NotificationSettings onClose={() => setNotifications(false)} /> : null}
      <Modal visible={sheet !== null} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
        <View style={st.overlay}>
          <Pressable accessibilityRole="button" accessibilityLabel="정보 창 닫기" style={StyleSheet.absoluteFill} onPress={() => setSheet(null)} />
          <View accessibilityViewIsModal style={[st.sheet, { backgroundColor: c.card, paddingBottom: inset.bottom + 18 }]}>
            {sheet === 'credits' ? (
              <>
                <Text accessibilityRole="header" style={[st.sheetTitle, { color: c.ink }]}>그림 · 3D 모델 출처</Text>
                <ScrollView contentContainerStyle={{ gap: 12 }}>
                  <Text style={[st.sheetText, { color: c.muted }]}>{MODEL_CREDIT_INTRO}</Text>
                  {MODEL_CREDITS.map((cr) => (
                    <View key={cr.quote} style={{ gap: 2 }}>
                      <Text selectable style={[st.sheetText, { color: c.ink }]}>“{cr.quote}”</Text>
                      <Text selectable style={[st.note, { color: c.muted }]}>{cr.note}</Text>
                    </View>
                  ))}
                  <Text style={[st.sheetText, { color: c.ink, fontWeight: '700' }]}>바꾼 것</Text>
                  <Text style={[st.sheetText, { color: c.muted }]}>{MODEL_CREDIT_CHANGES}</Text>
                  <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(CC_BY_SA_URL).catch(() => undefined)} style={{ paddingVertical: 8 }}>
                    <Text style={[st.sheetText, { color: c.link, fontWeight: '600' }]}>CC BY-SA 4.0 라이선스 전문 ›</Text>
                  </Pressable>
                  <Text style={[st.sheetText, { color: c.ink, fontWeight: '700' }]}>그림</Text>
                  {ICON_CREDITS.map((cr) => (
                    <View key={cr.quote} style={{ gap: 2 }}>
                      <Text selectable style={[st.sheetText, { color: c.ink }]}>“{cr.quote}”</Text>
                      <Text selectable style={[st.note, { color: c.muted }]}>{cr.note}</Text>
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : sheet === 'app' ? (
              <>
                <Text accessibilityRole="header" style={[st.sheetTitle, { color: c.ink }]}>앱 정보</Text>
                <ScrollView contentContainerStyle={{ gap: 12 }}>
                  <Fact label="버전" value={version} c={c} />
                  <Fact label="이용 상태" value={stageText} c={c} />
                  <Fact label="화면 업데이트" value={updateText} c={c} />
                  <Fact label="바닥 판" value={runtimeText} c={c} />
                </ScrollView>
              </>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => setSheet(null)} style={[st.close, { backgroundColor: c.chip }]}>
              <Text style={{ color: c.ink, fontSize: 16, fontWeight: '600' }}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function matchesSetting(query: string, ...fields: (string | undefined)[]) {
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, '');
  const key = normalize(query);
  return fields.some(field => field && normalize(field).includes(key));
}

const paths = {
  length: 'M2 15L15 2l7 7L9 22z M12 5l3 3M9 8l2 2M6 11l3 3',
  weight: 'M5 3h14q3 0 3 3v12q0 3-3 3H5q-3 0-3-3V6q0-3 3-3Z M6 9q6-5 12 0M12 12l3-4',
  speed: 'M3 18a10 10 0 1 1 18 0z M12 14l5-6M5 12h1M12 5v1',
  bell: 'M5 10a7 7 0 0 1 14 0c0 5 3 5 2 8H3c-1-3 2-3 2-8M10 21q2 2 4 0',
  terms: 'M5 2h10l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 1-2Z M14 2v6h6M8 12h8M8 16h6',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM12 15v2',
  shield: 'M12 2Q8 5 3 5v6q0 7 9 11 9-4 9-11V5q-5 0-9-3Z M8 12l3 3 5-6',
  cube: 'M12 2L3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  mail: 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3ZM3 6l9 7 9-7',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v.5M11 11h1v6M10.5 17h3',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  clear: 'M6 6l12 12M6 18L18 6',
  next: 'M8 3l9 9-9 9',
  back: 'M16 3l-9 9 9 9',
};
type SymbolName = keyof typeof paths;
type Item = { icon: SymbolName; label: string; detail?: string; keywords?: string; onPress: () => void };

function Glyph({ name, color, size = 24 }: { name: SymbolName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={paths[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

function Fact({ label, value, c }: { label: string; value: string; c: Palette }) {
  return (
    <View style={[st.fact, { backgroundColor: c.page }]}>
      <Text style={[st.note, { color: c.muted }]}>{label}</Text>
      <Text selectable style={[st.sheetText, { color: c.ink }]}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  header: { position: 'absolute', zIndex: 1, left: 0, right: 0, top: 0, justifyContent: 'flex-end' },
  toolbar: { height: 44, alignItems: 'center', justifyContent: 'center' },
  back: { position: 'absolute', left: 16, top: 0, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  title: { fontWeight: '700', fontSize: 16 },
  search: { marginHorizontal: 14, flexDirection: 'row', borderRadius: 24, alignItems: 'center', paddingLeft: 14, gap: 7 },
  input: { flex: 1, minHeight: 44, paddingVertical: 8, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '600', marginHorizontal: 16, paddingTop: 17, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16, paddingVertical: 10 },
  label: { fontSize: 16, marginLeft: 12, flex: 1, marginRight: 8 },
  detail: { fontSize: 14, marginRight: 6, maxWidth: '40%' },
  note: { ...TYPE.sub, lineHeight: 18, paddingHorizontal: 3 },
  medical: { ...TYPE.sub, lineHeight: 18, margin: 16 },
  empty: { textAlign: 'center', marginTop: 44, fontSize: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(6,15,29,0.36)' },
  sheet: { maxHeight: '84%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingHorizontal: 18, paddingTop: 18, gap: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  sheetText: { fontSize: 14, lineHeight: 20 },
  fact: { padding: 12, borderRadius: 12, gap: 3 },
  close: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
