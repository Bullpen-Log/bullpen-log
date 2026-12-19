import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Easing, FadeInDown } from 'react-native-reanimated';
import { RECEIVERS, RUBBER_DIST_PRESETS, TARGET_DIST_MAX, TARGET_DIST_MIN, type Receiver } from '@/lib/velocity-setup';
import { RADIUS, SPACE, TYPE, usePalette } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';

/*
 * 구속 측정 화면의 틀(최종 시안 sinker-velocity-final-flow, 2026-10-29) — 위 머리줄 · 가운데 카메라(작은 상태 칩 · 아래 흰 판) · 아래 단추 줄(독).
 * 색은 앱 테마(usePalette)를 따라 라이트 · 다크 · 네이비 모두 맞는다. 카메라 위 칩은 늘 어두운 반투명(영상 위 글자 대비).
 * 크기 규격(2026-12-19 최종판 velocity-ux-final): 글자 20 · 17 · 15 · 13, 누르는 것 44 이상, 아래 단추 52, 판 여백 · 모서리 20.
 */

/** 판이 바뀔 때 — 9px 아래에서 짧게 떠오름(시안 af-panel-up 0.22초). 움직임 줄이기는 Reanimated 가 기기 설정을 따라 끈다 */
export const panelIn = FadeInDown.duration(220)
  .easing(Easing.out(Easing.ease))
  .withInitialValues({ opacity: 0.7, transform: [{ translateY: 9 }] });

const CHIP_BG = 'rgba(5,9,17,0.82)';

export function FlowHeader({ title, onBack, backLabel, onHelp }: { title: string; onBack: () => void; backLabel: string; onHelp?: () => void }) {
  const p = usePalette();
  return (
    <View style={[st.header, { backgroundColor: p.page }]}>
      <IconButton icon="chevron-left" label={backLabel} color={p.ink} onPress={onBack} />
      <Text style={[st.headerTitle, { color: p.ink }]} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      {onHelp ? <IconButton icon="info" label="촬영 방법" color={p.ink} onPress={onHelp} /> : <View style={st.iconBtn} />}
    </View>
  );
}

function IconButton({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({ pressed }) => [st.iconBtn, pressed && { opacity: 0.55 }]}>
      <Icon name={icon} size={21} color={color} />
    </Pressable>
  );
}

/** 카메라 위 칩 — 상태(점) · 거리 · 초점 · 소리. 글 없이 그림만 주면 44 동그라미. active 는 지금 하는 중(초점 맞추는 중) */
export function CamChip({
  children,
  dot,
  icon,
  onPress,
  label,
  hint,
  tone,
  active,
  lines = 1,
}: {
  lines?: number;
  active?: boolean;
  children?: ReactNode;
  dot?: string;
  icon?: IconName;
  onPress?: () => void;
  label?: string;
  hint?: string;
  tone?: 'warn';
}) {
  const body = (
    <>
      {dot ? <View style={[st.dot, { backgroundColor: dot }]} /> : null}
      {icon ? <Icon name={icon} size={children == null ? 21 : 16} color={active ? '#0b1220' : '#fff'} /> : null}
      {children != null ? (
        <Text style={st.chipText} numberOfLines={lines}>
          {children}
        </Text>
      ) : null}
    </>
  );
  const style = [st.chip, tone === 'warn' && { backgroundColor: 'rgba(120,66,8,0.94)' }, children == null && st.chipIcon, active && { backgroundColor: '#7dd3fc' }];
  if (!onPress)
    return (
      <View style={style} accessibilityLabel={label} accessible={!!label}>
        {body}
      </View>
    );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>
      {body}
    </Pressable>
  );
}

/**
 * 수평 칩 — 눈금 · 점 · 각도만(2026-12-19 김민: 기울기를 문장으로 풀지 않는다). 폰이 준 좌우 기울기 그대로 점이 가운데 눈금에서 기운 쪽으로,
 * 맞으면 초록 · 어긋나면 노랑. 기울기 값이 없는 폰이면 부르는 쪽이 안 그린다
 */
export function LevelChip({ roll, ok }: { roll: number; ok: boolean }) {
  const shift = Math.max(-1, Math.min(1, roll / 5)) * 20;
  const color = ok ? '#72deb6' : '#ffd08a';
  return (
    <View style={[st.chip, { gap: 10 }]} accessible accessibilityLabel={`${ok ? '수평 양호' : '수평 맞추기'}, 좌우 기울기 ${Math.abs(roll).toFixed(1)}도`}>
      <View style={st.track}>
        <View style={st.trackLine} />
        <View style={st.trackMid} />
        <View style={[st.trackDot, { backgroundColor: color, transform: [{ translateX: shift }] }]} />
      </View>
      <Text style={[st.chipText, { color, fontVariant: ['tabular-nums'] }]}>{Math.abs(roll).toFixed(1)}°</Text>
    </View>
  );
}

/** 화면 가운데 수평선 — 어긋났을 때만(부르는 쪽이 정한다). 기운 만큼 돌려 그리고 가운데 흰 눈금은 그대로 */
export function LevelLine({ roll }: { roll: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <View style={{ width: 262, height: 3, flexDirection: 'row', justifyContent: 'space-between', transform: [{ rotate: `${Math.max(-12, Math.min(12, roll * 1.7)).toFixed(1)}deg` }] }}>
        <View style={st.levelArm} />
        <View style={st.levelArm} />
      </View>
      <View style={{ position: 'absolute', width: 32, height: 3, borderRadius: 2, backgroundColor: '#fff' }} />
    </View>
  );
}

/** 릴리스 네모 — 모서리 넷만(가운데를 안 가린다). 화면 가운데, 폭의 45% */
export function CornerFrame({ color = '#fff', opacity = 0.9 }: { color?: string; opacity?: number }) {
  const c = { position: 'absolute' as const, width: 26, height: 26, borderColor: color };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity }]}>
      <View style={{ width: '45%', aspectRatio: 1 }}>
        <View style={[c, { left: 0, top: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 8 }]} />
        <View style={[c, { right: 0, top: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 8 }]} />
        <View style={[c, { left: 0, bottom: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 8 }]} />
        <View style={[c, { right: 0, bottom: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 8 }]} />
      </View>
    </View>
  );
}

/** 카메라 아래쪽 흰 판 — 무엇이 일어났고 무엇을 할지. tone 이 있으면 제목 앞에 알림 그림 */
export function FlowPanel({
  eyebrow,
  title,
  body,
  tone,
  progress,
  children,
}: {
  eyebrow?: string;
  title?: string;
  body?: string | null;
  /** danger · warn 은 알림 그림, ok 는 초록 체크(글은 그대로), link 는 하는 중(계산 중) */
  tone?: 'danger' | 'warn' | 'ok' | 'link';
  /** 예전 최소 높이 끄기 — 최종판부터 최소 높이가 없어 뜻이 없다(부르는 쪽 호환) */
  compact?: boolean;
  /** 위쪽 진행선(0~1) — 계산 중 */
  progress?: number;
  children?: ReactNode;
}) {
  const p = usePalette();
  const color = tone === 'danger' ? p.danger : tone === 'warn' ? p.warn : tone === 'link' ? p.link : p.ink;
  return (
    <View style={[st.panel, { backgroundColor: p.card, boxShadow: p.float }]} accessibilityLiveRegion="polite">
      {progress != null ? (
        <View style={[st.progress, { backgroundColor: p.line }]}>
          <View style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`, height: 3, borderRadius: 2, backgroundColor: p.link }} />
        </View>
      ) : null}
      {eyebrow ? <Text style={[st.eyebrow, { color: p.muted }]}>{eyebrow}</Text> : null}
      {title ? (
        <View style={st.titleRow}>
          {tone === 'ok' ? <Icon name="check" size={21} color={p.ok} /> : tone === 'danger' || tone === 'warn' ? <Icon name="circle-alert" size={21} color={color} /> : null}
          <Text style={[st.title, { color }]} accessibilityRole="header">
            {title}
          </Text>
        </View>
      ) : null}
      {body ? <Text style={[st.body, { color: p.muted }]}>{body}</Text> : null}
      {children}
    </View>
  );
}

/** 판 안의 이름 · 값 줄(받는 곳 · 입력 거리 · 수평 센서) */
export function MetaRows({ rows }: { rows: [string, string][] }) {
  const p = usePalette();
  return (
    <View style={{ marginTop: 10, gap: 4 }}>
      {rows.map(([k, v]) => (
        <View key={k} style={st.metaRow}>
          <Text style={[st.metaKey, { color: p.muted }]}>{k}</Text>
          <Text style={[st.metaVal, { color: p.ink }]} numberOfLines={1}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** 판 안의 파란 글 단추('반응이 없나요' · '홈 확대해서 맞추기') — 높이 44 */
export function InlineLink({ label, onPress, icon }: { label: string; onPress: () => void; icon?: IconName }) {
  const p = usePalette();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.inline, pressed && { opacity: 0.6 }]}>
      {icon ? <Icon name={icon} size={18} color={p.link} /> : null}
      <Text style={[st.inlineText, { color: p.link }]}>{label}</Text>
    </Pressable>
  );
}

/** 이름 · 값 한 쌍(최고 134) — 이름 13 회색, 값 20 숫자 글꼴. onPress 를 주면 끝에 › 가 붙고 높이 44 로 눌린다 */
export function Stat({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const p = usePalette();
  const body = (
    <>
      <Text style={[st.statKey, { color: p.muted }]}>{label}</Text>
      <Text style={[st.statVal, { color: p.ink }]}>{value}</Text>
      {onPress ? <Icon name="chevron-right" size={16} color={p.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={st.stat}>{body}</View>;
  /* 누르는 높이 44 — 줄 높이는 그대로 두려고 위아래를 음수 여백으로 */
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value}, 목록 보기`} onPress={onPress} style={({ pressed }) => [st.statTap, pressed && { opacity: 0.6 }]}>
      <View style={st.stat}>{body}</View>
    </Pressable>
  );
}

/** 이름 · 값 줄 — 판 안에서 한 줄로 */
export function StatRow({ children }: { children: ReactNode }) {
  return <View style={st.statRow}>{children}</View>;
}

/** 연구 표시(대표관리자) */
export function Tag({ children }: { children: string }) {
  const p = usePalette();
  return (
    <View style={[st.tag, { backgroundColor: p.skyTint }]}>
      <Text style={[st.tagText, { color: p.link }]}>{children}</Text>
    </View>
  );
}

/** 둥근 그림 단추 — 아래 줄 52(일시정지), 판 안 48(다시 보기 · 앞뒤 공), 44(− +) */
export function RoundButton({ icon, label, onPress, size = 52, disabled, text }: { icon?: IconName; text?: string; label: string; onPress?: () => void; size?: number; disabled?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.chip, alignItems: 'center', justifyContent: 'center' }, (pressed || disabled) && { opacity: disabled ? 0.45 : 0.7 }]}
    >
      {icon ? <Icon name={icon} size={size >= 52 ? 22 : 20} color={p.ink} /> : <Text style={{ color: p.ink, fontSize: size >= 52 ? 26 : 22, fontWeight: '500', lineHeight: size >= 52 ? 30 : 26 }}>{text}</Text>}
    </Pressable>
  );
}

/** 판 안의 알림 줄 — 위에 가는 선, 글 15. 까닭(파랑) · 경고(노랑) */
export function PanelHint({ text, tone }: { text: string; tone?: 'warn' }) {
  const p = usePalette();
  const color = tone === 'warn' ? p.warn : p.link;
  return (
    <View style={[st.hint, { borderTopColor: p.line }]}>
      <Icon name={tone === 'warn' ? 'circle-alert' : 'info'} size={18} color={color} />
      <Text style={[st.hintText, { color }]}>{text}</Text>
    </View>
  );
}

/** 아래 단추 줄 — 한 줄 안내 + 단추(보조 · 주) */
export function FlowDock({ note, children, bottom }: { note?: string | null; children?: ReactNode; bottom: number }) {
  const p = usePalette();
  return (
    <View style={[st.dock, { backgroundColor: p.page, paddingBottom: Math.max(bottom, 12) }]}>
      {note ? (
        <Text style={[st.dockNote, { color: p.muted }]} numberOfLines={2}>
          {note}
        </Text>
      ) : null}
      {children ? <View style={st.actions}>{children}</View> : <View style={{ height: 52 }} />}
    </View>
  );
}

export function FlowButton({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  grow,
}: {
  label: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  /** 보조 단추 하나만 둘 때 줄을 채운다 */
  grow?: boolean;
}) {
  const p = usePalette();
  const primary = kind === 'primary';
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        st.btn,
        primary ? [st.btnPrimary, { backgroundColor: off ? p.chip : p.action }] : [st.btnSecondary, { backgroundColor: p.chip }],
        grow && { flex: 1 },
        off && !primary && { opacity: 0.45 },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Text style={[st.btnText, { color: primary ? (off ? p.muted : p.onAction) : p.ink }]} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
    </Pressable>
  );
}

/** 아래에서 올라오는 판(촬영 방법 · 촬영 점검 · 거리) — 손잡이 · 제목 · 닫기 */
export function FlowSheet({ visible, title, onClose, children, bottom }: { visible: boolean; title: string; onClose: () => void; children: ReactNode; bottom: number }) {
  const p = usePalette();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} />
        <View style={[st.sheet, { backgroundColor: p.card, paddingBottom: Math.max(bottom, 16) + 12 }]}>
          <View style={[st.handle, { backgroundColor: p.line }]} />
          <View style={st.sheetHead}>
            <Text style={[st.sheetTitle, { color: p.ink }]} accessibilityRole="header">
              {title}
            </Text>
            <IconButton icon="x" label="닫기" color={p.muted} onPress={onClose} />
          </View>
          {/* 작은 폰 · 큰 글씨면 판이 화면을 넘는다 — 안을 굴린다 */}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** 번호 매긴 도움말 줄(촬영 방법 · 촬영 점검) */
export function HelpRows({ rows }: { rows: [string, string][] }) {
  const p = usePalette();
  return (
    <View style={{ gap: 14, marginTop: 6 }}>
      {rows.map(([t, d], i) => (
        <View key={t} style={st.helpRow}>
          <View style={[st.helpNo, { backgroundColor: p.skyTint }]}>
            <Text style={[st.helpNoText, { color: p.link }]}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.helpTitle, { color: p.ink }]}>{t}</Text>
            <Text style={[st.helpBody, { color: p.muted }]}>{d}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** 거리 바르게 넣었나 — 5~40m, 0.5m 단위 */
export const distanceOk = (v: number) => Number.isFinite(v) && v >= TARGET_DIST_MIN && v <= TARGET_DIST_MAX && Math.round(v * 2) === v * 2;

/** 촬영 거리 판 — 받는 곳(망 · 포수) + 투수판부터 공이 멈추는 곳까지(m). 측정 전에만 연다(부르는 쪽이 지킨다) */
export function DistanceSheet({
  visible,
  receiver,
  distM,
  onApply,
  onClose,
  bottom,
}: {
  visible: boolean;
  receiver: Receiver;
  distM: number;
  onApply: (receiver: Receiver, distM: number) => void;
  onClose: () => void;
  bottom: number;
}) {
  return (
    <FlowSheet visible={visible} title="촬영 거리" onClose={onClose} bottom={bottom}>
      {/* 열 때마다 지금 값으로 새로 — 고치다 닫으면 버린다 */}
      {visible ? <DistanceForm receiver={receiver} distM={distM} onApply={onApply} /> : null}
    </FlowSheet>
  );
}

function DistanceForm({ receiver, distM, onApply }: { receiver: Receiver; distM: number; onApply: (receiver: Receiver, distM: number) => void }) {
  const p = usePalette();
  const [who, setWho] = useState<Receiver>(receiver);
  const [dist, setDist] = useState(distM);
  /* 직접 입력 — 눌렀을 때만 글 칸. 평소엔 − + 0.5m 와 자주 쓰는 거리 */
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const step = (d: number) => {
    setText(null);
    setError(false);
    setDist((v) => Math.max(TARGET_DIST_MIN, Math.min(TARGET_DIST_MAX, Math.round((v + d) * 2) / 2)));
  };
  const apply = () => {
    const v = text == null ? dist : Number(text.replace(',', '.'));
    if (!distanceOk(v)) return setError(true);
    onApply(who, v);
  };
  return (
    <>
      <View style={[st.receivers, { backgroundColor: p.page }]} accessibilityRole="radiogroup" accessibilityLabel="받는 곳">
        {RECEIVERS.map((r) => {
          const on = who === r.value;
          return (
            <Pressable key={r.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setWho(r.value)} style={[st.receiver, on && { backgroundColor: p.chip }]}>
              <Text style={[st.receiverText, { color: on ? p.ink : p.muted }]}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[st.fieldLabel, { color: p.muted }]}>{who === 'net' ? '투수판에서 공이 멈추는 곳까지' : '투수판에서 포수 미트까지'}</Text>
      <View style={st.stepRow}>
        <RoundButton text="−" label="0.5미터 줄이기" onPress={() => step(-0.5)} />
        {text == null ? (
          <Text style={[st.distNum, { color: p.ink }]} maxFontSizeMultiplier={1} accessibilityLabel={`${dist}미터`}>
            {dist.toFixed(1)}
            <Text style={[st.distUnit, { color: p.muted }]}> m</Text>
          </Text>
        ) : (
          <TextInput
            value={text}
            autoFocus
            onChangeText={(t) => {
              setText(t);
              setError(false);
            }}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={apply}
            accessibilityLabel="거리, 미터"
            style={[st.input, { borderColor: error ? p.danger : p.line, backgroundColor: p.page, color: p.ink }]}
          />
        )}
        <RoundButton text="+" label="0.5미터 늘리기" onPress={() => step(0.5)} />
      </View>
      <View style={st.presets}>
        {RUBBER_DIST_PRESETS.map((m) => {
          const on = text == null && dist === m;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={`${m}미터`}
              onPress={() => {
                setText(null);
                setError(false);
                setDist(m);
              }}
              style={[st.preset, { backgroundColor: on ? p.link : p.chip }]}
            >
              <Text style={[st.presetText, { color: on ? p.page : p.ink }]}>{m} m</Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" onPress={() => setText(String(dist))} style={[st.preset, { backgroundColor: text != null ? p.link : p.chip }]}>
          <Text style={[st.presetText, { color: text != null ? p.page : p.ink }]}>직접 입력</Text>
        </Pressable>
      </View>
      <Text style={[st.fieldNote, { color: error ? p.danger : p.muted }]}>
        {error ? `${TARGET_DIST_MIN}~${TARGET_DIST_MAX} m 를 0.5 m 단위로 넣어 주세요` : '1 m 틀리면 구속이 약 6 km/h 달라져요'}
      </Text>
      <FlowButton label="적용" onPress={apply} />
    </>
  );
}

const st = StyleSheet.create({
  header: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: CHIP_BG,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  chipIcon: { width: 44, paddingHorizontal: 0, justifyContent: 'center' },
  chipText: { color: '#fff', fontSize: 15, lineHeight: 21, fontWeight: '600', flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  track: { width: 56, height: 14, justifyContent: 'center', alignItems: 'center' },
  trackLine: { position: 'absolute', left: 0, right: 0, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.28)' },
  trackMid: { position: 'absolute', width: 2, height: 12, borderRadius: 1, backgroundColor: '#fff' },
  trackDot: { width: 10, height: 10, borderRadius: 5 },
  levelArm: { width: 100, height: 3, borderRadius: 2, backgroundColor: '#ffd08a' },
  panel: { padding: SPACE.pad, borderRadius: RADIUS.card },
  progress: { position: 'absolute', left: SPACE.pad, right: SPACE.pad, top: 0, height: 3, borderRadius: 2, overflow: 'hidden' },
  eyebrow: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...TYPE.section, flex: 1, lineHeight: 26 },
  body: { ...TYPE.body, marginTop: 4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  metaKey: { fontSize: 13 },
  metaVal: { fontSize: 13, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  inline: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  inlineText: { fontSize: 15, fontWeight: '600' },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  statTap: { minHeight: 44, marginVertical: -12, justifyContent: 'center' },
  statRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 22, rowGap: 6, marginTop: 16 },
  statKey: { fontSize: 13, fontWeight: '600' },
  statVal: { ...TYPE.num, fontSize: 20 },
  tag: { height: 24, paddingHorizontal: 9, borderRadius: 8, justifyContent: 'center', alignSelf: 'flex-start' },
  tagText: { fontSize: 13, fontWeight: '700' },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 16, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  hintText: { flex: 1, fontSize: 15, lineHeight: 22, fontWeight: '500' },
  dock: { paddingTop: 12, paddingHorizontal: 16, gap: 8 },
  dockNote: { textAlign: 'center', fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 8 },
  btn: { minHeight: 52, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  btnText: TYPE.button,
  btnPrimary: { flex: 1 },
  btnSecondary: { flexShrink: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9,23,37,0.59)' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingTop: 10, paddingHorizontal: 20 },
  handle: { width: 34, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: TYPE.section,
  helpRow: { flexDirection: 'row', gap: 12 },
  helpNo: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  helpNoText: { fontSize: 15, fontWeight: '700' },
  helpTitle: TYPE.card,
  helpBody: { ...TYPE.body, marginTop: 2 },
  fieldLabel: { fontSize: 13, fontWeight: '600', marginTop: 20 },
  receivers: { flexDirection: 'row', padding: 4, borderRadius: 16, marginTop: 8 },
  receiver: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  receiverText: { fontSize: 15, fontWeight: '600' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, minHeight: 64 },
  distNum: { ...TYPE.num, fontSize: 64, lineHeight: 64, fontWeight: '800', letterSpacing: -2 },
  distUnit: { fontSize: 20, fontWeight: '400', letterSpacing: 0 },
  input: { flex: 1, marginHorizontal: 12, minHeight: 56, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 28, fontWeight: '700', textAlign: 'center' },
  presets: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 16 },
  preset: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  presetText: { fontSize: 15, fontWeight: '600' },
  fieldNote: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 14, marginBottom: 16 },
});
