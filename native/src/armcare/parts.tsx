import { ActionButton } from '~/shell/action-button';
import { Icon } from '~/shell/icon';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Thumb } from '~/lib/thumb';
import { methodByKey, type ArmcareMethodKey } from '@/lib/armcare/methods';
import { REHAB_FEEL_OPTIONS, REHAB_LEFTOVER_OPTIONS } from '@/lib/armcare/rehab-regions';
import type { RehabFeel, RehabLeftover, RehabResult } from '@/lib/armcare/rehab-regions';
import type { RehabCheckInitial } from '@/app/(session)/armcare/play/[id]/rehab-check';
import { rpc, RpcError } from '~/lib/rpc';
import { leaveTo } from '~/shell/web-nav';
import { SURFACE, type Palette } from '~/lib/ui';
import { ExerciseVideo } from '~/workout/parts';
import { Press } from '~/shell/press';
import { InstructionText } from '~/shell/instruction-text';
import { TYPE } from '~/lib/ui';

/** 암케어 따라 하기(native/src/app/armcare/[id].tsx)의 작은 조각 — 웹 app/(session)/armcare/play/[id] 의 같은 이름 부품을 옮겼다 */

/**
 * 영상 칸 — 미리보기를 먼저 보이고 누르면 튼다(웹 LibraryVideo 처럼 누르기 전에는 영상을 받지 않는다). 영상이 없고 미리보기만 있으면 그림만.
 * 운동마다 새로 그린다(부르는 쪽 key) — 앞 운동의 영상이 다음 운동에서 돌지 않게.
 */
export function ExerciseMedia({
  path,
  referenceVideoId,
  thumbUrl,
  aspectRatio,
  compact = false,
  height,
  instagram = null,
  c,
}: {
  path: string | null;
  referenceVideoId: string | null;
  /** 영상이 없을 때의 인스타그램 참고 영상(서버 exerciseInstagram) — 앱 안 퍼가기 화면으로 그 구간을 튼다 */
  instagram?: InstagramRef | null;
  thumbUrl: string | null;
  aspectRatio: number | null;
  /**
   * 따라 하기(2026-10-30 시안 02) — 작은 띠로 시작해 운동 이름 · 목표를 밀어내지 않는다. 누르면 그 영상 하나만 받아 원래 비율 그대로(높이 420 안),
   * [영상 접기]로 다시 띠로. 영상이 없으면 한 줄 안내(설명 · 수행은 그대로 쓸 수 있다).
   */
  compact?: boolean;
  /** 영상 칸 높이 상한(기본 420) — 운동 화면이 작은 폰에서 줄인다(2026-12-08 점검 14: 영상이 화면을 다 차지해 이름 · 세트가 밀렸다) */
  height?: number;
  c?: Palette;
}) {
  const [play, setPlay] = useState(false);
  const [w, setW] = useState(0);
  const hasVideo = Boolean(path || referenceVideoId);
  if (!hasVideo && instagram) return <InstagramReference reference={instagram} compact={compact} c={c} />;
  if (compact && c) {
    if (play && hasVideo) {
      const ratio = aspectRatio ?? (path ? 9 / 16 : 16 / 9);
      return (
        <View style={{ gap: 4 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          <View style={{ width: w ? Math.min(w, 420 * ratio) : '100%', alignSelf: 'center' }}>
            <ExerciseVideo path={path} referenceVideoId={referenceVideoId} aspectRatio={aspectRatio} />
          </View>
          <Press onPress={() => setPlay(false)} accessibilityRole="button" style={s.textBtn}>
            <Text style={[TYPE.buttonCompact, { color: c.link, textAlign: 'center' }]}>영상 접기</Text>
          </Press>
        </View>
      );
    }
    if (!hasVideo && !thumbUrl)
      return (
        <View style={[s.strip, { backgroundColor: c.card, boxShadow: c.float, minHeight: 56 }]}>
          <Icon name="film" size={18} color={c.muted} />
          <Text style={[TYPE.sub, { color: c.muted, flex: 1 }]}>시범 영상 없음 · 설명은 볼 수 있어요</Text>
        </View>
      );
    const body = (
      <>
        <View style={{ flex: 1, gap: 8 }}>
          {hasVideo ? (
            <View style={[s.stripPlay, { backgroundColor: c.skyTint }]}>
              <Icon name="play" size={16} color={c.link} />
            </View>
          ) : null}
          <Text style={[TYPE.buttonCompact, { color: hasVideo ? c.link : c.ink }]}>{hasVideo ? '시범 영상 보기' : '자세 그림'}</Text>
        </View>
        {thumbUrl ? (
          <View style={[s.stripThumb, { backgroundColor: c.chip }]}>
            <Thumb uri={thumbUrl} style={StyleSheet.absoluteFill} contentFit="contain" />
          </View>
        ) : null}
      </>
    );
    if (!hasVideo) return <View style={[s.strip, { backgroundColor: c.card, boxShadow: c.float }]}>{body}</View>;
    return (
      <Press onPress={() => setPlay(true)} accessibilityRole="button" accessibilityLabel="시범 영상 틀기" style={[s.strip, { backgroundColor: c.card, boxShadow: c.float }]}>
        {body}
      </Press>
    );
  }
  if (play && hasVideo) return <ExerciseVideo path={path} referenceVideoId={referenceVideoId} aspectRatio={aspectRatio} height={height} />;
  if (!hasVideo && !thumbUrl) return null;
  /* ExerciseVideo 와 같은 비율 — 직접 찍은 영상은 세로, 유튜브는 가로 */
  const box = [s.media, { aspectRatio: aspectRatio ?? (path ? 9 / 16 : 16 / 9) }, height != null && { maxHeight: height }];
  const thumb = thumbUrl ? <Thumb uri={thumbUrl} style={StyleSheet.absoluteFill} /> : null;
  if (!hasVideo) return <View style={box}>{thumb}</View>;
  return (
    <Press onPress={() => setPlay(true)} accessibilityRole="button" accessibilityLabel="자세 영상 틀기" style={box}>
      {thumb}
      <View style={s.playMark}>
        <Icon name="play" size={16} color="#fff" />
      </View>
    </Press>
  );
}

type InstagramRef = { url: string; label: string; start?: number; end?: number };

/**
 * 인스타그램 퍼가기 화면 안에서 도는 글 — 영상이 뜨면 소리 없이 틀고, 운동 구간(start~end)만 되풀이한다(장면마다 보아 이웃 운동이 비치지 않게). 음악 저작권 릴 · 퍼가기를 끈 게시물은
 * 영상이 없다 → blocked 를 알려 원본 열기 단추로 바꾼다. 높이는 화면이 맞추게 보낸다.
 */
const embedScript = (start = 0, end = 0) => `(function(){var S=${start},E=${end},n=0,go=false;
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
function hook(v){if(v.__bp)return;v.__bp=1;v.muted=true;v.playsInline=true;if(S>0)v.currentTime=S;
function tick(){if(E>S&&(v.currentTime<S-0.1||v.currentTime>=E-0.04))v.currentTime=S;requestAnimationFrame(tick);}requestAnimationFrame(tick);
v.addEventListener('ended',function(){v.currentTime=S;v.play();});}
var t=setInterval(function(){n++;var vs=document.querySelectorAll('video');vs.forEach(hook);
if(vs.length&&!go){go=true;var b=document.querySelector('[aria-label="제어"],[aria-label="Control"]');if(b)b.click();else vs[0].play();}
if(!vs.length&&n>=6){send({blocked:true});clearInterval(t);return;}
send({h:document.body.scrollHeight});if(n>=16)clearInterval(t);},500);})();true;`;

/**
 * 인스타그램 참고 영상 — 아직 찍기 전인 운동(2026-12-09). 누르면 앱 안 퍼가기 화면으로 그 구간을 되풀이해 튼다(유튜브 참고 영상처럼).
 * 인스타그램이 앱 안 재생을 막은 게시물이면 원본을 여는 단추로 바뀐다.
 */
function InstagramReference({ reference, compact, c }: { reference: InstagramRef; compact: boolean; c?: Palette }) {
  const [play, setPlay] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [h, setH] = useState(0);
  const { height: screenH } = useWindowDimensions();
  const embedUrl = `${reference.url}embed/`;
  const link = c?.link ?? '#0a84d6';
  const open = () => void Linking.openURL(reference.url).catch(() => Alert.alert('참고 영상을 열 수 없어요'));
  const card = c ? { backgroundColor: c.card, boxShadow: c.float } : { backgroundColor: 'rgba(127,127,127,0.12)' };
  if (blocked)
    return (
      <Press onPress={open} accessibilityRole="link" accessibilityLabel={reference.label} style={[s.strip, card, { minHeight: compact ? 56 : 64 }]}>
        <Icon name="film" size={18} color={link} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[TYPE.buttonCompact, { color: link }]}>{reference.label}</Text>
          <Text style={[TYPE.sub, { color: c?.muted ?? '#8e8e93' }]}>인스타그램이 앱 안 재생을 막은 영상이에요</Text>
        </View>
        <SymbolView name="arrow.up.right" size={13} tintColor={c?.muted ?? '#8e8e93'} />
      </Press>
    );
  if (!play)
    return (
      <Press onPress={() => setPlay(true)} accessibilityRole="button" accessibilityLabel="시범 영상 틀기" style={[s.strip, card, { minHeight: compact ? 56 : 64 }]}>
        <View style={[s.stripPlay, { backgroundColor: c?.skyTint ?? 'rgba(10,132,214,0.15)' }]}>
          <Icon name="play" size={16} color={link} />
        </View>
        <Text style={[TYPE.buttonCompact, { color: link, flex: 1 }]}>시범 영상 보기</Text>
      </Press>
    );
  return (
    <View style={{ gap: 4 }}>
      <View style={{ height: Math.min(h || 480, screenH * 0.72), borderRadius: 16, overflow: 'hidden', backgroundColor: c?.card ?? '#000' }}>
        <WebView
          source={{ uri: embedUrl }}
          accessibilityLabel={`${reference.label} 영상`}
          injectedJavaScript={embedScript(reference.start, reference.end)}
          onMessage={(e) => {
            try {
              const m = JSON.parse(e.nativeEvent.data) as { h?: number; blocked?: boolean };
              if (m.blocked) setBlocked(true);
              else if (m.h && m.h > 100) setH(m.h);
            } catch {}
          }}
          onShouldStartLoadWithRequest={(r) => {
            if (!r.isTopFrame || r.url.startsWith(embedUrl)) return true;
            if (r.navigationType === 'click') void Linking.openURL(r.url).catch(() => {});
            return false;
          }}
          onError={() => setBlocked(true)}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          setSupportMultipleWindows={false}
          style={{ backgroundColor: 'transparent' }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20 }}>
        <Press onPress={() => setPlay(false)} accessibilityRole="button" style={s.textBtn}>
          <Text style={[TYPE.buttonCompact, { color: link }]}>영상 접기</Text>
        </Press>
        <Press onPress={open} accessibilityRole="link" style={s.textBtn}>
          <Text style={[TYPE.buttonCompact, { color: link }]}>Instagram에서 열기 ↗</Text>
        </Press>
      </View>
    </View>
  );
}

/**
 * 자세 설명 — 펼쳐야 받아 온다(글이 길어 처음부터 펼치지 않는다, 웹 useExerciseDescription 과 같은 길 content.exerciseDescription).
 * null 은 못 받은 것(로그인이 풀림 · 지운 운동), 빈 글은 설명이 없는 운동. 리바운드처럼 방식이 붙은 운동이면 그 방식 설명도.
 */
export function HowTo({
  exerciseId,
  method,
  inline = false,
  c,
}: {
  exerciseId: string;
  method: ArmcareMethodKey | null;
  /** 이미 '자세·영상 보기'로 펼친 칸 안 — 웹처럼 접지 않고 바로 받아 보인다(접이 안에 또 접이가 있었다) */
  inline?: boolean;
  c: Palette;
}) {
  const [open, setOpen] = useState(inline);
  const [got, setGot] = useState<{ text: string | null; failed: boolean } | null>(null);
  /* inline 이면 처음부터 받는 중 — 효과 안에서는 받은 뒤에만 상태를 바꾼다 */
  const [loading, setLoading] = useState(inline);
  const fetchText = () =>
    rpc<string | null>('content.exerciseDescription', exerciseId)
      .then(
        (text) => setGot({ text, failed: text == null }),
        () => setGot({ text: null, failed: true })
      )
      .finally(() => setLoading(false));
  const load = () => {
    if (loading || (got && !got.failed)) return;
    setLoading(true);
    void fetchText();
  };
  const m = method ? methodByKey(method) : null;
  useEffect(() => {
    if (inline) void fetchText();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 그릴 때 한 번
  }, []);
  return (
    <View style={[s.howTo, { backgroundColor: c.card, boxShadow: c.float }]}>
      {inline ? null : <Press
        onPress={() => {
          setOpen((v) => !v);
          if (!open) load();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={s.howToHead}
      >
        <Icon name="info" size={14} color={c.muted} />
        <Text style={[s.smallBold, { color: c.muted, flex: 1 }]}>자세 설명</Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} tintColor={c.muted} />
      </Press>}
      {open ? (
        <View style={{ gap: 12, paddingBottom: 12 }}>
          {loading ? (
            <Text style={[s.small, { color: c.muted }]}>설명을 불러오는 중…</Text>
          ) : got?.failed ? (
            <Press onPress={load} accessibilityRole="button" style={s.textBtn}>
              <Text style={[s.small, { color: c.muted }]}>
                설명을 불러오지 못했어요. <Text style={{ color: c.link, fontWeight: '700' }}>다시 받기</Text>
              </Text>
            </Press>
          ) : got ? (
            got.text ? (
              <InstructionText text={got.text} c={c} />
            ) : (
              <Text style={[s.small, { color: c.muted }]}>아직 적힌 설명이 없어요.</Text>
            )
          ) : null}
          {m ? (
            <View style={[s.method, { borderColor: c.sky + '40', backgroundColor: c.action + '0f' }]}>
              <Text accessibilityRole="header" style={[TYPE.card, { color: c.link }]}>{m.label} 방식</Text>
              <Text style={[TYPE.body, { color: c.ink }]}>{m.cue}</Text>
              <Text style={[TYPE.reading, { color: c.ink }]}>{m.what}</Text>
              <Text style={[TYPE.reading, { color: c.ink }]}>{m.stop}</Text>
              {m.caution ? (
                <Text style={[TYPE.body, s.warnBox, { color: c.warn, backgroundColor: c.warnBg }]}>{m.caution}</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** 고르는 칩 하나 — 고른 것은 하늘색. 누르는 자리 44px */
function Chip({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Palette }) {
  return (
    <Press
      select
      selected={on}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={[s.chip, { backgroundColor: on ? c.skyTint : c.chip, borderColor: on ? c.action : 'transparent' }]}
    >
      <Text style={[s.small, { color: on ? c.link : c.ink, fontWeight: on ? '700' : '400' }]}>{label}</Text>
    </Press>
  );
}

const PAIN_OPTIONS = Array.from({ length: 11 }, (_, i) => i);

/**
 * 재활 따라 하기 끝의 3문항(웹 rehab-check.tsx) — 남은 통증 · 오늘 가장 아팠던 정도(0~10) · 느낌 → 판정 한 줄.
 * 마친 운동의 체크가 아직 서버에 가는 중이면(settled 아님) 기다린다 — 한 비율을 그날 체크로 센다(app/actions/rehab.ts saveRehabSession).
 * 다시 답하면 그날 줄을 고친다.
 */
export function RehabCheck({
  dateKey,
  settled,
  initial,
  c,
}: {
  dateKey: string;
  settled: boolean;
  initial: RehabCheckInitial;
  c: Palette;
}) {
  const [leftover, setLeftover] = useState<RehabLeftover | null>(initial?.leftover ?? null);
  const [pain, setPain] = useState<number | null>(initial?.pain ?? null);
  const [feel, setFeel] = useState<RehabFeel | null>(initial?.feel ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ result: RehabResult; text: string } | null>(null);
  const ready = leftover != null && pain != null && feel != null;

  const submit = async () => {
    if (leftover == null || pain == null || feel == null) return;
    setError(null);
    setPending(true);
    try {
      const res = await rpc<{ ok: true; result: RehabResult; text: string } | { error: string }>('rehab.saveRehabSession', {
        dateKey,
        leftover,
        pain,
        feel,
      });
      if ('error' in res) setError(res.error);
      else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setResult({ result: res.result, text: res.text });
      }
    } catch (e) {
      /* 로그인이 풀렸으면 신호 탓이 아니다 — 화면을 닫고 웹을 로그인으로 */
      if (e instanceof RpcError && e.code === 'redirect') {
        leaveTo(e.to ?? '/login');
        return;
      }
      setError('인터넷 연결을 확인한 뒤 다시 해 주세요.');
    } finally {
      setPending(false);
    }
  };

  if (result) {
    const warn = result.result === 'red' || result.result === 'refer';
    return (
      <Text
        accessibilityRole="alert"
        style={[s.result, warn ? { color: c.warn, backgroundColor: c.warnBg } : { color: c.ink, backgroundColor: c.action + '14' }]}
      >
        {result.text}
      </Text>
    );
  }

  return (
    <View style={[s.rehab, { backgroundColor: c.card, boxShadow: c.float }]}>
      <Text style={[s.rehabTitle, { color: c.ink }]}>오늘 어땠어요?</Text>
      <View style={{ gap: 6 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>시작할 때 지난번 운동 뒤 통증이 남아 있었어요?</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="남은 통증" style={s.stack}>
          {REHAB_LEFTOVER_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} on={leftover === o.value} onPress={() => setLeftover(o.value)} c={c} />
          ))}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>
          오늘 운동 중 가장 아팠던 정도 <Text style={{ color: c.muted, fontWeight: '400' }}>(0~10)</Text>
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="가장 아팠던 정도" style={s.wrap}>
          {PAIN_OPTIONS.map((n) => (
            <Chip key={n} label={String(n)} on={pain === n} onPress={() => setPain(n)} c={c} />
          ))}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={[s.bodyBold, { color: c.ink }]}>어떤 느낌이었어요?</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="느낌" style={s.stack}>
          {REHAB_FEEL_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} on={feel === o.value} onPress={() => setFeel(o.value)} c={c} />
          ))}
        </View>
      </View>
      {error ? <Text style={[s.small, s.warnBox, { color: c.danger, backgroundColor: c.danger + '14' }]}>{error}</Text> : null}
      <ActionButton
        label={pending ? '남기는 중…' : !settled ? '체크를 남기는 중…' : '남기기'}
        onPress={() => void submit()}
        disabled={!ready || !settled || pending}
      />
    </View>
  );
}

const s = StyleSheet.create({
  media: { width: '100%', maxHeight: 420, borderRadius: 16, backgroundColor: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  strip: { minHeight: 112, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' },
  stripPlay: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stripThumb: { width: 120, height: 88, borderRadius: 14, overflow: 'hidden' },
  playMark: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  howTo: { borderRadius: 12, paddingHorizontal: 14 },
  howToHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  textBtn: { minHeight: 40, justifyContent: 'center' },
  method: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  warnBox: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, overflow: 'hidden' },
  chip: { minHeight: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 14, justifyContent: 'center' },
  stack: { alignItems: 'flex-start', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rehab: { ...SURFACE.card, alignSelf: 'stretch' },
  rehabTitle: TYPE.section,
  result: { fontSize: 15, lineHeight: 22, fontWeight: '600', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, overflow: 'hidden', alignSelf: 'stretch' },
  small: TYPE.sub,
  smallBold: { fontSize: 13, fontWeight: '600' },
  body: TYPE.body,
  bodyBold: TYPE.card,
});
