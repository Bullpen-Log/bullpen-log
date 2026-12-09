import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { ARMCARE_MUSCLES, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import { AREA_BRIEF } from '@/lib/armcare/area-brief';
import { APP_UA, SITE_URL } from '~/lib/site';
import { TYPE, type Palette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { useGrabProps } from '~/shell/scroll-lock';
import { useExerciseVideoNavigationGuard } from '~/workout/exercise-video-visibility';

/**
 * 부위 설명(2026-12-09 김민 시안 2판) — 그 부위로 확대한 3D 근육 그림 · 근육 칩 · 짧은 글.
 * 근육을 고르면(칩 또는 3D 를 누름) 그 근육만 켜지고 글 자리에 근육 설명(하는 일 · 붙는 곳 · 관련 부상)과 '이 근육 운동 N개 보기'.
 * 3D 는 사이트 app/embed/muscle 을 작은 웹뷰로(웹 근육 지도 한 벌) — 끌어 돌리기 · 두 손가락 확대 · 근육 누르기.
 */
export function AreaInfo({ area, counts, onShowExercises, c }: { area: ArmcareAreaKey; counts: Map<string, number>; onShowExercises: (muscle: string) => void; c: Palette }) {
  const [pick, setPick] = useState<string | null>(null);
  const muscles = ARMCARE_MUSCLES.filter((m) => m.area === area);
  const info = pick ? muscles.find((m) => m.name === pick) ?? null : null;
  const brief = AREA_BRIEF[area];
  /* 3D 에서 고른 근육 칩이 화면 밖이면 보이게 굴린다 */
  const chipsRef = useRef<ScrollViewInstance>(null);
  const chipX = useRef(new Map<string, number>());
  useEffect(() => {
    if (pick != null) chipsRef.current?.scrollTo({ x: Math.max(0, (chipX.current.get(pick) ?? 0) - 20), animated: true });
  }, [pick]);
  const toggle = (m: string) => {
    void Haptics.selectionAsync();
    setPick((p) => (p === m ? null : m));
  };
  const count = pick ? (counts.get(pick) ?? 0) : 0;
  return (
    <View>
      <Area3D area={area} pick={pick} onPick={(m) => muscles.some((x) => x.name === m) && toggle(m)} c={c} />
      <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {muscles.map(({ name }) => {
          const on = pick === name;
          return (
            <Press key={name} accessibilityRole="button" accessibilityState={{ selected: on }} onLayout={(e) => chipX.current.set(name, e.nativeEvent.layout.x)} onPress={() => toggle(name)} style={[st.chip, { backgroundColor: on ? c.action : c.chip }]}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: on ? c.onAction : c.ink }}>{name}</Text>
            </Press>
          );
        })}
      </ScrollView>
      {info ? (
        <View style={[st.muscle, { backgroundColor: c.chip }]}>
          <Text style={[TYPE.section, { color: c.ink, marginBottom: 2 }]}>{info.name}</Text>
          <Row label="하는 일" value={info.does} c={c} />
          <Row label="붙는 곳" value={info.at.replace(' → ', '\n→ ')} line c={c} />
          {info.helps ? <Row label="관련 부상" value={info.helps} line c={c} /> : null}
          {count > 0 ? (
            <Press accessibilityRole="button" onPress={() => onShowExercises(info.name)} style={[st.cta, { backgroundColor: c.action }]}>
              <Text style={[TYPE.buttonCompact, { color: c.onAction }]}>이 근육 운동 {count}개 보기</Text>
            </Press>
          ) : null}
        </View>
      ) : (
        <>
          <View style={st.sec}>
            <Text style={[TYPE.card, { color: c.ink }]}>던질 때 하는 일</Text>
            {brief.points.map((p) => (
              <View key={p} style={st.li}>
                <View style={[st.dot, { backgroundColor: c.link }]} />
                <Text style={[st.liText, { color: c.ink }]}>{p}</Text>
              </View>
            ))}
          </View>
          <View style={st.sec}>
            <Text style={[TYPE.card, { color: c.ink }]}>흔한 부상</Text>
            <View style={[st.box, { backgroundColor: c.chip }]}>
              {brief.injuries.map((i, n) => (
                <View key={i.name} style={[st.boxRow, n > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.ink }}>{i.name}</Text>
                  <Text style={[TYPE.sub, { color: c.muted }]}>{i.desc}</Text>
                </View>
              ))}
            </View>
          </View>
          <View style={st.sec}>
            <Text style={[TYPE.card, { color: c.ink }]}>불편하면 확인</Text>
            {brief.signs.map((x) => (
              <View key={x} style={st.li}>
                <View style={{ marginTop: 3 }}><Icon name="circle-alert" size={16} color={c.warn} /></View>
                <Text style={[st.liText, { color: c.ink }]}>{x}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function Row({ label, value, line, c }: { label: string; value: string; line?: boolean; c: Palette }) {
  return (
    <View style={[st.row, line && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Text style={[TYPE.sub, { color: c.muted }]}>{label}</Text>
      <Text style={[st.liText, { color: c.ink }]}>{value}</Text>
    </View>
  );
}

type WebViewHandle = { injectJavaScript(script: string): void; reload(): void };
/* react-native-webview 의 타입은 ref 를 안 받지만 실제 부품은 forwardRef 다(lab-3d.tsx 와 같다) */
const RefWebView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;
type FromWeb = { t: 'muscle'; kind: 'status'; status: string } | { t: 'muscle'; kind: 'pick'; muscle: string };

/**
 * 3D 칸 — ?a=부위 로 그 부위 근육 전체를 켜고, 고른 근육은 window.__musclePick 으로 알린다(null 이면 다시 부위 전체).
 * 3D 에서 누른 근육은 'pick' 으로 받는다. WebGL 이 없거나 못 불러오면 칸을 접는다(글은 그대로).
 * 2026-11-06 에 뺐던 근육 설명 창(native/src/armcare/muscle-info.tsx)의 3D 칸을 되살린 것.
 */
function Area3D({ area, pick, onPick, c }: { area: ArmcareAreaKey; pick: string | null; onPick: (muscle: string) => void; c: Palette }) {
  const web = useRef<WebViewHandle>(null);
  /* 손가락이 3D 에 닿은 동안 둘레 스크롤을 멈춘다(shell/scroll-lock) */
  const grab = useGrabProps();
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [gone, setGone] = useState(false);
  /* iOS 26 의 화면 어디서든 밀면 뒤로 가는 동작이 3D 돌리기를 가로챘다(2026-12-09 김민) — 3D 가 있는 동안 그 동작만 끈다. 왼쪽 끝 쓸기 · ‹ 단추는 그대로 */
  useExerciseVideoNavigationGuard(!gone);
  const url = `${SITE_URL}/embed/muscle?a=${encodeURIComponent(area)}&bg=${encodeURIComponent(c.page)}`;
  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.__musclePick&&window.__musclePick(${JSON.stringify(pick)});true;`);
  }, [pick, ready]);
  if (gone) return null;
  const onMessage = (e: WebViewMessageEvent) => {
    let m: FromWeb;
    try {
      m = JSON.parse(e.nativeEvent.data) as FromWeb;
    } catch {
      return;
    }
    if (m?.t !== 'muscle') return;
    if (m.kind === 'status') {
      if (m.status === 'unavailable' || m.status === 'error') setGone(true);
      else if (m.status === 'ready') setReady(true);
    } else if (m.kind === 'pick' && m.muscle !== pick) onPick(m.muscle);
  };
  return (
    <View {...grab} style={[st.map, { backgroundColor: c.page }]}>
      <RefWebView
        ref={web}
        source={{ uri: url }}
        applicationNameForUserAgent={APP_UA}
        sharedCookiesEnabled
        scrollEnabled={false}
        bounces={false}
        allowsLinkPreview={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        /* 이 칸은 3D 하나만 — 다른 주소로 옮겨 가지 않는다 */
        onShouldStartLoadWithRequest={(r) => r.url === url || r.url === 'about:blank'}
        onMessage={onMessage}
        onLoadEnd={() => setLoaded(true)}
        onError={() => setGone(true)}
        onHttpError={() => setGone(true)}
        onContentProcessDidTerminate={() => web.current?.reload()}
      />
      {!ready && !loaded ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
          <ActivityIndicator color={c.muted} />
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  map: { height: 300, borderRadius: 16, overflow: 'hidden', marginBottom: 14 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center' },
  sec: { gap: 10, marginTop: 20 },
  li: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 9 },
  liText: { flex: 1, fontSize: 15, lineHeight: 23 },
  box: { borderRadius: 14, paddingHorizontal: 16 },
  boxRow: { paddingVertical: 14, gap: 4 },
  muscle: { borderRadius: 16, padding: 16, marginTop: 14 },
  row: { paddingVertical: 12, gap: 4 },
  cta: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
