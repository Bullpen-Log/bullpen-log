import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { ActivityIndicator, LayoutAnimation, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { WorkoutKind } from '@/lib/checkin';
import { equipmentDisplayName } from '@/lib/exercise-meta';
import { focusesFor, goalForUnchosen } from '@/lib/report/personalize';
import { WORKOUT_MINUTES_CHOICES } from '@/lib/report/theme';
import type { TodayMake, TrainingToday } from '@/lib/report/training-today-data';
import { rpc, RpcError } from '~/lib/rpc';
import { SPACE, usePalette, withAlpha, type Palette } from '~/lib/ui';
import { act } from '~/mechanics/parts';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { openCheckin } from '~/shell/web-nav';

/**
 * 오늘 운동을 아직 안 만든 날의 트레이닝 탭 카드 — '오늘 뭐 할까요?' 칸 넷(맞춤 · 웨이트 · 파워 · 회복, 2026-12-07 김민 시안 확정).
 * 칸을 누르면 카드가 커지며 그 밑에 고르기가 펼쳐진다(아래 창 대신 — 칸 넷이 남아 종류를 그 자리에서 바꾼다, 김민 결정). 사용자가 시작하고 앱이 운동을 채운다. 저장은 지금 있는 길 그대로: 고른 종류 · 부위는
 * day-cards.saveTrainingPrefs('오늘 하고 싶은 운동'), 만들기는 training-setup.generateAppTodayPlan(자동 맞춤 · 시간 · 장비).
 */

type KindKey = 's' | 'w' | 'p' | 'r';
const KINDS: { key: KindKey; name: string; workout: WorkoutKind | null }[] = [
  { key: 's', name: '맞춤', workout: null },
  { key: 'w', name: '웨이트', workout: '웨이트' },
  { key: 'p', name: '파워', workout: '파워' },
  { key: 'r', name: '회복', workout: '회복' },
];
const kindOf = (k: KindKey) => KINDS.find((x) => x.key === k)!;

/* 종류마다 그라데이션(밝은 색 → 진한 색) — 두 겹 그림(굵은 선 + 옅은 채움)에 같이 쓴다 */
const GRAD: Record<KindKey, [string, string]> = {
  s: ['#c7d2fe', '#818cf8'],
  w: ['#bae6fd', '#38bdf8'],
  p: ['#fde68a', '#f59e0b'],
  r: ['#a7f3d0', '#10b981'],
};
const SPARK = 'M28 8Q31 27 50 32Q31 37 28 56Q25 37 6 32Q25 27 28 8Z M50 4Q51 12 58 14Q51 16 50 24Q49 16 42 14Q49 12 50 4Z';
const BOLT = 'M36 5L12 36Q10 39 14 39H29L25 57Q24 61 28 58L52 27Q54 24 50 24H35L40 8Q41 3 36 5Z';
const LEAF = 'M14 52Q8 20 34 12Q50 7 56 8Q57 30 48 42Q36 58 14 52Z';
const VEIN = 'M15 51Q30 36 45 21';
const HEART = 'M32 55Q30 55 27 52L11 36C-2 21 15 2 29 16L32 19L35 16C49 2 66 21 53 36L37 52Q34 55 32 55Z';
const BAR = 'M23 32H41M9 24H8Q5 24 5 27V37Q5 40 8 40H9M55 24H56Q59 24 59 27V37Q59 40 56 40H55';
/* 버튼 칸의 밝은 하늘(2026-12-07 김민: 파랑이 너무 진하다 → 옅은 하늘) */
const SKY_TOP = '#63aff0';
const SKY_BOTTOM = '#3f8cd8';
const SKY_MID = '#4f9ee6';

export function KindIcon({ k, size = 30 }: { k: KindKey; size?: number }) {
  const id = `k${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const paint = `url(#${id})`;
  const shape = { fill: paint, fillOpacity: 0.3, stroke: paint, strokeWidth: 4.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const line = { fill: 'none', stroke: paint, strokeWidth: 4.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={GRAD[k][0]} />
          <Stop offset="1" stopColor={GRAD[k][1]} />
        </LinearGradient>
      </Defs>
      {k === 's' ? <Path d={SPARK} {...shape} /> : null}
      {k === 'p' ? <Path d={BOLT} {...shape} /> : null}
      {k === 'r' ? (
        <>
          <Path d={LEAF} {...shape} />
          <Path d={VEIN} {...line} />
        </>
      ) : null}
      {k === 'w' ? (
        <>
          <Rect x={12} y={16} width={11} height={32} rx={4} {...shape} />
          <Rect x={41} y={16} width={11} height={32} rx={4} {...shape} />
          <Path d={BAR} {...line} />
        </>
      ) : null}
    </Svg>
  );
}

/* 카드 높이가 바뀌는 순간마다 — 밑의 암케어 · 메커니즘 카드도 같은 움직임으로 밀린다 */
const animateNext = () => LayoutAnimation.configureNext(LayoutAnimation.create(260, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));

const makeOf = (r: TrainingToday): TodayMake | null => ('make' in r.body ? r.body.make : null);

/** 카드 안 — 제목과 칸 넷, 그리고 시트. 만들기 재료(체크인 · 장비 · 부딪힘)는 카드가 보일 때 미리 받는다 */
export function TodayStart({ today, onCreated, onWeb }: { today: string; onCreated: () => Promise<void> | void; onWeb: (href: string) => void }) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const grid = width < 360 || fontScale >= 1.3;
  const [kind, setKind] = useState<KindKey | null>(null);
  const [make, setMake] = useState<TodayMake | null>(null);

  const fetchMake = useCallback(
    () =>
      rpc<({ ok: true } & TrainingToday) | { ok: false }>('app-training.loadAppTrainingToday').then(
        (r) => {
          const m = r.ok ? makeOf(r) : null;
          if (m) setMake(m);
          return m;
        },
        () => null
      ),
    []
  );
  useEffect(() => {
    void fetchMake();
  }, [fetchMake]);

  const pick = (k: KindKey) => {
    void Haptics.selectionAsync();
    animateNext();
    /* 고른 칸을 다시 누르면 접는다 */
    if (kind === k) return setKind(null);
    setKind(k);
    /* 체크인을 막 하고 왔을 수 있다 — 열 때마다 새로 받는다(받아 둔 것은 그동안 그대로) */
    void fetchMake();
  };

  return (
    <View style={{ gap: 16 }}>
      <Text style={[st.title, { color: c.ink }]}>오늘 뭐 할까요?</Text>
      <View style={[st.tiles, grid && { flexWrap: 'wrap' }]}>
        {KINDS.map((k, i) => (
          <Press
            key={k.key}
            accessibilityRole="button"
            accessibilityLabel={`${k.name}, 오늘 운동 만들기`}
            onPress={() => pick(k.key)}
            accessibilityState={{ selected: kind === k.key, expanded: kind === k.key }}
            style={[
              st.tile,
              kind != null && st.tileSmall,
              grid && st.tileGrid,
              /* 아무것도 안 골랐으면 맞춤을 옅게 앞세우고, 고른 뒤에는 고른 칸만 */
              (kind == null ? i === 0 : kind === k.key)
                ? { backgroundColor: withAlpha(c.link, 0.12), boxShadow: `inset 0 0 0 1.5px ${withAlpha(c.link, 0.6)}` }
                : { backgroundColor: withAlpha(c.ink, 0.05), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.05)}` },
            ]}
          >
            <KindIcon k={k.key} size={kind != null ? 26 : 30} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={[st.tileLabel, { color: c.ink }]}>
              {k.name}
            </Text>
          </Press>
        ))}
      </View>
      {kind ? (
        <>
          <View style={[st.divider, { backgroundColor: withAlpha(c.ink, 0.06) }]} />
          <StartPanel
            key={kind}
            kind={kind}
            make={make}
            today={today}
            c={c}
            refetch={fetchMake}
            onClose={() => {
              animateNext();
              setKind(null);
            }}
            onCreated={onCreated}
            onWeb={onWeb}
          />
        </>
      ) : null}
    </View>
  );
}

type Opt<T> = { value: T; label: string };
type Warn = { type: 'clash' | 'load'; title: string; sub: string; keepLabel?: string };

function StartPanel({
  kind,
  make,
  today,
  c,
  refetch,
  onClose,
  onCreated,
  onWeb,
}: {
  kind: KindKey;
  make: TodayMake | null;
  today: string;
  c: Palette;
  refetch: () => Promise<TodayMake | null>;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
  onWeb: (href: string) => void;
}) {
  const def = kindOf(kind);
  const [focus, setFocus] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [equipOn, setEquipOn] = useState<string[] | null>(null);
  const [equipOpen, setEquipOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warn, setWarn] = useState<Warn | null>(null);

  /* 오늘 이미 고른 장비가 있으면 그것, 아니면 모두 켠 채로(일정 화면 PlanForm 과 같은 시작) */
  const equipment = make?.equipment ?? [];
  const on = equipOn ?? (make && make.selected.length > 0 ? make.selected.filter((n) => equipment.includes(n)) : equipment);
  const focuses: Opt<string | null>[] =
    def.workout === '웨이트' || def.workout === '파워'
      ? [{ value: null, label: '맞춤' }, ...focusesFor(goalForUnchosen(def.workout)).map((f) => ({ value: f.key, label: f.label.replace(/^상체 (?=.)/, '') }))]
      : [];
  /* ponytail: 회복 날은 엔진이 고른 시간의 70% · 40분 상한으로 줄인다(lib/report/theme.ts RECOVERY_SHARE) — 45 → 약 30, 60 → 40. 비율이 바뀌면 같이 */
  const times: Opt<number | null>[] =
    def.workout === '회복'
      ? [
          { value: null, label: '맞춤' },
          { value: 45, label: '30분' },
          { value: 60, label: '40분' },
        ]
      : [{ value: null, label: '맞춤' }, ...WORKOUT_MINUTES_CHOICES.map((m) => ({ value: m, label: `${m}분` }))];

  /* 펼친 칸은 고른 종류가 있을 때만 붙어 있다 — 닫기는 부르는 쪽의 onClose(접기) 하나로 */
  const close = onClose;

  const build = async (keepWorkout: boolean, checked: boolean) => {
    if (busy || !make) return;
    setBusy(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const pickedFocus = focuses.length > 0 ? focus : null;
    const saved = await act<{ ok: true }>('day-cards.saveTrainingPrefs', { date: today, workout: def.workout, parts: [], focus: pickedFocus });
    if ('error' in saved) {
      setBusy(false);
      return setError(saved.error);
    }
    /* 웨이트 · 파워만 몸 상태와 부딪힐 수 있다(theme.ts workoutConflict) — 저장한 뒤의 판정을 다시 받아 먼저 보인다 */
    if (!checked && focuses.length > 0) {
      const m = await refetch();
      if (m?.clash) {
        setBusy(false);
        animateNext();
        return setWarn({ type: 'clash', title: m.clash.reason, sub: `${m.clash.fallbackLabel} 위주로 짜요` });
      }
      if (m?.loadWarn) {
        setBusy(false);
        const ratio = m.loadWarn.ratio != null ? ` ${m.loadWarn.ratio.toFixed(2)}` : '';
        animateNext();
        return setWarn({ type: 'load', title: `운동 부하 지수${ratio} · ${m.loadWarn.label}`, sub: '오늘은 컨디셔닝 어때요?', keepLabel: `${m.loadWarn.kind} 그대로` });
      }
    }
    const fields: [string, string][] = [
      ['mode', 'auto'],
      ...(minutes != null ? [['minutes', String(minutes)] as [string, string]] : []),
      ...(keepWorkout ? [['keepWorkout', '1'] as [string, string]] : []),
      ...on.map((n) => ['availableEquipment', n] as [string, string]),
    ];
    try {
      await rpc('training-setup.generateAppTodayPlan', fields);
    } catch (e) {
      /* 만들기는 끝에 '/training' 으로 보낸다 — 그것이 '만들었어요'(일정 화면과 같은 판정) */
      if (!(e instanceof RpcError && e.code === 'redirect')) {
        setBusy(false);
        return setError(e instanceof Error ? e.message : '일정을 만들지 못했어요.');
      }
      if (e.to !== '/training') {
        setBusy(false);
        close();
        return onWeb(e.to ?? '/login');
      }
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await onCreated();
    setBusy(false);
    close();
  };

  return (
    <View>
      {!make ? (
        <View style={st.loading}>
          <ActivityIndicator color={c.muted} />
        </View>
      ) : !make.checkedIn ? (
        <View style={st.body}>
          <View style={st.checkin}>
            <View style={st.checkinTile}>
              <Svg width={76} height={76} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="ck" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#fde68a" />
                    <Stop offset="1" stopColor="#f59e0b" />
                  </LinearGradient>
                </Defs>
                <Rect width={76} height={76} rx={24} fill="url(#ck)" />
              </Svg>
              <Svg width={34} height={34} viewBox="0 0 64 64" style={{ zIndex: 1 }}>
                <Path d={HEART} fill="none" stroke="#3b2604" strokeWidth={5} strokeLinejoin="round" />
              </Svg>
            </View>
            <Text style={[st.checkinTitle, { color: c.ink }]}>체크인 먼저</Text>
          </View>
          <SkyButton
            label="체크인하기"
            onPress={() => {
              close();
              openCheckin();
            }}
          />
        </View>
      ) : warn ? (
        <View style={st.body}>
          <View style={[st.warn, { backgroundColor: withAlpha('#fbbf24', 0.1), boxShadow: `inset 0 0 0 1px ${withAlpha('#fbbf24', 0.3)}` }]}>
            <View style={st.warnDot}>
              <Icon name="circle-alert" size={18} color="#3b2604" strokeWidth={2.6} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[st.warnTitle, { color: c.warn }]}>{warn.title}</Text>
              <Text style={[st.warnSub, { color: c.warn }]}>{warn.sub}</Text>
            </View>
          </View>
          {warn.type === 'load' ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SkyButton style={{ flex: 1 }} label="컨디셔닝" busy={busy} onPress={() => void build(false, true)} />
              <SkyButton style={{ flex: 1 }} tone="sub" label={warn.keepLabel ?? '그대로'} onPress={() => void build(true, true)} />
            </View>
          ) : (
            <SkyButton label={busy ? '만드는 중…' : '만들기'} busy={busy} onPress={() => void build(false, true)} />
          )}
          {error ? <Text style={[st.error, { color: c.danger }]}>{error}</Text> : null}
        </View>
      ) : (
        <View style={st.body}>
          {focuses.length > 0 ? (
            <Field label="부위" c={c}>
              <Seg c={c} options={focuses} value={focus} onChange={setFocus} />
            </Field>
          ) : null}
          <Field label="시간" c={c}>
            <Seg c={c} options={times} value={minutes} onChange={setMinutes} />
          </Field>
          {equipment.length > 0 ? (
            <View style={[st.equip, { backgroundColor: withAlpha(c.ink, 0.035), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.06)}` }]}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={`장비, ${on.length === equipment.length ? '모두' : `${on.length}개`}`}
                accessibilityState={{ expanded: equipOpen }}
                onPress={() => {
                  animateNext();
                  setEquipOpen((v) => !v);
                }}
                style={st.equipRow}
              >
                <View style={[st.equipIcon, { backgroundColor: withAlpha(c.link, 0.1) }]}>
                  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke={c.link} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M21 8l-9-5-9 5 9 5 9-5z" />
                    <Path d="M3 8v8l9 5 9-5V8" />
                    <Path d="M12 13v8" />
                  </Svg>
                </View>
                <Text style={[st.equipLabel, { color: c.ink }]}>장비</Text>
                <Text style={[st.equipValue, { color: c.muted }]}>{on.length === equipment.length ? '모두' : `${on.length} / ${equipment.length}`}</Text>
                <View style={{ transform: [{ rotate: equipOpen ? '90deg' : '0deg' }] }}>
                  <Icon name="chevron-right" size={15} color={c.muted} />
                </View>
              </Press>
              {equipOpen ? (
                <View style={st.chips}>
                  {equipment.map((n) => {
                    const lit = on.includes(n);
                    return (
                      <Press
                        key={n}
                        accessibilityRole="button"
                        accessibilityLabel={equipmentDisplayName(n)}
                        accessibilityState={{ selected: lit }}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setEquipOn(lit ? on.filter((x) => x !== n) : [...on, n]);
                        }}
                        style={[
                          st.chip,
                          lit
                            ? { backgroundColor: withAlpha(c.link, 0.16), boxShadow: `inset 0 0 0 1px ${withAlpha(c.link, 0.42)}` }
                            : { boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` },
                        ]}
                      >
                        {lit ? <Icon name="check" size={13} color={c.link} strokeWidth={2.8} /> : null}
                        <Text style={[st.chipText, { color: lit ? c.ink : withAlpha(c.ink, 0.4) }]}>{equipmentDisplayName(n)}</Text>
                      </Press>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
          <SkyButton label={busy ? '만드는 중…' : '만들기'} busy={busy} onPress={() => void build(false, false)} />
          {error ? <Text style={[st.error, { color: c.danger }]}>{error}</Text> : null}
        </View>
      )}
    </View>
  );
}

function Field({ label, c, children }: { label: string; c: Palette; children: ReactNode }) {
  return (
    <View style={{ gap: 9 }}>
      <Text style={[st.fieldLabel, { color: c.muted }]}>{label}</Text>
      {children}
    </View>
  );
}

/** 홈이 파인 한 줄 안의 고르기 — 고른 칸은 옅은 하늘 판이 뜬다. 첫 칸 '맞춤'에는 작은 반짝, '45분'은 숫자만 크게 */
function Seg<T>({ c, options, value, onChange }: { c: Palette; options: Opt<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={[st.track, { backgroundColor: c.page, boxShadow: `inset 0 1px 2px rgba(0,0,0,0.35), inset 0 0 0 1px ${withAlpha(c.ink, 0.04)}` }]}>
      {options.map((o) => {
        const sel = o.value === value;
        const color = sel ? '#ffffff' : withAlpha(c.ink, 0.62);
        const unit = o.label.endsWith('분') ? o.label.slice(0, -1) : null;
        return (
          <Press
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: sel }}
            onPress={() => {
              void Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={[st.seg, sel && { backgroundColor: SKY_MID, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.3), 0 4px 12px -3px ${withAlpha(SKY_BOTTOM, 0.6)}` }]}
          >
            {o.value == null ? (
              <Svg width={11} height={11} viewBox="0 0 64 64">
                <Path d={SPARK} fill={color} stroke={color} strokeWidth={4} strokeLinejoin="round" />
              </Svg>
            ) : null}
            <Text numberOfLines={1} adjustsFontSizeToFit style={[st.segText, { color, fontWeight: sel ? '700' : '600' }]}>
              {unit ?? o.label}
              {unit ? <Text style={st.segUnit}>분</Text> : null}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/** 만들기 단추 — 옅은 하늘 그라데이션(위 빛 한 줄 · 아래 하늘 그림자). sub 는 유리 같은 둘째 단추 */
function SkyButton({ label, onPress, busy = false, tone = 'main', style }: { label: string; onPress: () => void; busy?: boolean; tone?: 'main' | 'sub'; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  const id = `b${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[
        st.button,
        tone === 'main'
          ? { boxShadow: `0 12px 26px -10px ${withAlpha(SKY_BOTTOM, 0.75)}` }
          : { backgroundColor: withAlpha(c.ink, 0.06), boxShadow: `inset 0 0 0 1px ${withAlpha(c.ink, 0.08)}` },
        style,
      ]}
    >
      {tone === 'main' ? (
        <View style={[StyleSheet.absoluteFill, st.buttonFill]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={SKY_TOP} />
                <Stop offset="1" stopColor={SKY_BOTTOM} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
          <View style={st.buttonShine} />
        </View>
      ) : null}
      {busy ? <ActivityIndicator color={tone === 'main' ? '#ffffff' : c.link} /> : null}
      <Text style={[st.buttonText, { color: tone === 'main' ? '#ffffff' : c.link }]}>{label}</Text>
    </Press>
  );
}

const st = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, minHeight: 92, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 4 },
  tileSmall: { minHeight: 74, gap: 6 },
  tileGrid: { flexBasis: '46%' },
  tileLabel: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  body: { gap: 20 },
  divider: { height: StyleSheet.hairlineWidth * 2, marginHorizontal: -SPACE.pad },
  fieldLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  track: { flexDirection: 'row', minHeight: 44, borderRadius: 14, padding: 4, gap: 2 },
  seg: { flex: 1, minWidth: 0, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  segText: { fontSize: 14, letterSpacing: -0.2 },
  segUnit: { fontSize: 11, opacity: 0.75 },
  equip: { borderRadius: 15, overflow: 'hidden' },
  equipRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 10, paddingRight: 14 },
  equipIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  equipLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  equipValue: { fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 12, paddingBottom: 12 },
  chip: { minHeight: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13 },
  chipText: { fontSize: 13, fontWeight: '700' },
  button: { minHeight: 54, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  buttonFill: { borderRadius: 16, overflow: 'hidden' },
  buttonShine: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.28)' },
  buttonText: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  checkin: { alignItems: 'center', gap: 14, paddingTop: 6 },
  checkinTile: { width: 76, height: 76, borderRadius: 24, alignItems: 'center', justifyContent: 'center', boxShadow: '0 14px 30px -10px rgba(245,158,11,0.75)' },
  checkinTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.6 },
  warn: { borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  warnDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#fbbf24', alignItems: 'center', justifyContent: 'center' },
  warnTitle: { fontSize: 15, fontWeight: '700' },
  warnSub: { fontSize: 13, opacity: 0.8 },
  error: { fontSize: 13 },
});
