import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';
import type { LoadLevel, TrainingLoadReport as Report } from '@/lib/report/training-load-report';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { usePrefs } from '~/lib/prefs';
import { formatWeight } from '@/lib/units';
import { LoadBody, loadColors as colors } from './load-body';
import { About, Balance, Dot, Fact, Panel, Pitch, Plan, balanceText, levels, schedule } from './load-details';

const titles = {
  home: '훈련 부하',
  parts: '부위별 부하',
  plan: '오늘 운동',
  balance: '최근 7일 동작 균형',
  pitch: '투구 부하',
  about: '부하 계산 기준',
};
type Page = keyof typeof titles;

function Atlas({ children }: { children: ReactNode }) {
  const navy = useTheme() === 'navy';
  return (
    <View style={[s.panel, { overflow: 'hidden', backgroundColor: navy ? '#101e31' : '#1c1c1e' }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="atlas" cx="50%" cy="44%" rx="78%" ry="68%">
              <Stop offset="0" stopColor={navy ? '#253f59' : '#2c333c'} />
              <Stop offset="1" stopColor={navy ? '#101e31' : '#1c1c1e'} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#atlas)" />
        </Svg>
      </View>
      {children}
    </View>
  );
}
function Item({
  icon,
  label,
  value,
  level,
  note,
  divider = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  level?: LoadLevel;
  note?: string;
  divider?: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      style={[s.row, s.item, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}
    >
      <Icon name={icon} size={18} color={c.muted} />
      <View style={s.itemText}>
        <Text lineBreakStrategyIOS="hangul-word" style={[s.label, { color: c.ink }]}>
          {label}
        </Text>
        <View style={s.row}>
          {level && level !== 'unknown' ? <Dot level={level} /> : null}
          <Text lineBreakStrategyIOS="hangul-word" style={[s.caption, { color: c.muted }]}>
            {value}
            {note ? ' · ' + note : ''}
          </Text>
        </View>
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}
function Heading({ part }: { part: Report['parts'][number] }) {
  const c = usePalette();
  return (
    <View style={s.heroHeading}>
      <Text accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={[s.head, { color: c.ink }]}>
        {part.name}
      </Text>
      <View style={[s.row, s.status, { backgroundColor: withAlpha(colors[part.level], 0.12) }]}>
        <Dot level={part.level} />
        <Text style={[s.caption, { color: c.ink, fontWeight: '600' }]}>부하 {levels[part.level]}</Text>
      </View>
    </View>
  );
}

function reserve(n: number) {
  return n === 4 ? '4회 이상' : n + '회';
}

function Parts({ r }: { r: Report }) {
  const c = usePalette();
  const { weight } = usePrefs();
  const [selected, set] = useState('');
  const p = r.parts.find((x) => x.name === selected) ?? r.parts[0];
  if (!p) return <Panel title="최근 부위별 부하 없음" />;
  const sources = p.sources ?? [];
  const main = sources[0];
  const reason =
    main && sources.length > 1
      ? main.when + ' ' + main.exercise + ' ' + main.sets + '세트가 가장 큰 영향을 줬어요.'
      : undefined;
  return (
    <>
      <Atlas>
        <Heading part={p} />
        <LoadBody parts={r.parts} focus={p.name} />
        <View style={[s.row, { flexWrap: 'wrap', gap: 4 }]}>
          {r.parts.map((part) => (
            <Press
              key={part.name}
              accessibilityRole="button"
              accessibilityLabel={part.name + ' 부하 ' + levels[part.level]}
              accessibilityState={{ selected: p === part }}
              onPress={() => set(part.name)}
              style={[
                s.row,
                {
                  maxWidth: '100%',
                  paddingHorizontal: 12,
                  minHeight: 44,
                  justifyContent: 'center',
                  borderRadius: 12,
                  backgroundColor: p === part ? withAlpha(c.link, 0.15) : withAlpha(c.page, 0.54),
                },
              ]}
            >
              <Dot level={part.level} />
              <Text style={[s.value, { color: p === part ? c.ink : c.muted }]}>{part.name}</Text>
            </Press>
          ))}
        </View>
      </Atlas>
      {main ? (
        <Panel title="부하에 영향을 준 운동" copy={reason}>
          {sources.map((item, i) => {
            const amount = item.seconds ? item.seconds + '초' : item.reps ? item.reps + '회' : '';
            const numbers = [item.kg ? formatWeight(item.kg, weight) : '', amount, item.sets + '세트'].filter(
              Boolean
            );
            return (
              <View key={i} style={[s.source, { borderColor: c.line }]}>
                <Text lineBreakStrategyIOS="hangul-word" style={[s.value, { color: c.ink }]}>
                  {item.when} · {item.exercise}
                </Text>
                <Text lineBreakStrategyIOS="hangul-word" style={[s.caption, { color: c.muted }]}>
                  {numbers.join(' × ')} · {item.primary ? '주로 사용' : '보조로 사용'}
                </Text>
              </View>
            );
          })}
        </Panel>
      ) : null}
      {!main || p.met || p.rir !== null || p.delta !== null ? (
        <Panel
          title="최근 운동 기록"
          copy={p.when + ' · ' + p.exercise + (p.met ? '\n목표 세트와 반복 횟수 달성' : '')}
        >
          {p.delta !== null ? (
            <Fact
              label="평소 대비 마지막 세트 중량"
              value={p.delta ? (p.delta > 0 ? '+' : '') + p.delta + '%' : '같음'}
            />
          ) : null}
          {p.rir !== null ? (
            <Fact
              label="마지막 세트 반복 여유"
              value={
                p.prior === null ? reserve(p.rir) : '이전 ' + reserve(p.prior) + ' → 이번 ' + reserve(p.rir)
              }
            />
          ) : null}
          {p.primary && p.met && p.rir === 0 && p.delta !== null ? (
            <Fact label="다음 중량" value="증량 보류" />
          ) : null}
        </Panel>
      ) : null}
    </>
  );
}
function Home({ r, open }: { r: Report; open: (p: Page) => void }) {
  const c = usePalette();
  const p = r.parts[0];
  const show: LoadLevel[] = ['high', 'elevated', 'normal', 'unknown'];
  const present = show.filter((l) => l === 'unknown' || r.parts.some((x) => x.level === l));
  const pitch = r.pitch?.level ?? 'unknown';
  const pitchFirst = !p && !!r.pitch;
  return (
    <>
      {pitchFirst && r.pitch ? (
        <Press accessibilityRole="button" onPress={() => open('pitch')}>
          <Atlas>
            <View style={s.row}>
              <Dot level={pitch} />
              <Text style={[s.head, { color: c.ink, flex: 1 }]}>투구 부하 {levels[pitch]}</Text>
              <Icon name="chevron-right" size={18} color={c.link} />
            </View>
            <Text style={[s.copy, { color: c.ink }]}>최근 7일 총 {r.pitch.total}구</Text>
          </Atlas>
        </Press>
      ) : null}
      {p ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={p.name + ' 부하 ' + levels[p.level] + '. 부위별 부하 보기'}
          onPress={() => open('parts')}
        >
          <Atlas>
            <Heading part={p} />
            <LoadBody parts={r.parts} />
            <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'center', columnGap: 15 }]}>
              {present.map((l) => (
                <View key={l} style={[s.row, { gap: 5 }]}>
                  <Dot level={l} />
                  <Text style={{ fontSize: 13, color: c.muted }}>{levels[l]}</Text>
                </View>
              ))}
            </View>
            <View
              style={[s.row, s.atlasAction, { backgroundColor: withAlpha(c.ink, 0.06), borderColor: c.line }]}
            >
              <Text lineBreakStrategyIOS="hangul-word" style={[s.value, { color: c.link }]}>
                부위별 부하 보기
              </Text>
              <Icon name="chevron-right" size={16} color={c.link} />
            </View>
          </Atlas>
        </Press>
      ) : (
        <Panel
          title={r.hasRecentSets ? '남은 운동 부하가 거의 없어요' : '최근 7일간 부위별 운동 기록이 없어요'}
          copy={
            r.hasRecentSets
              ? '운동한 날로부터 시간이 지나 추정 부하가 줄었어요.'
              : '근력 운동 세트를 기록하면 부위별 부하를 볼 수 있어요.'
          }
        />
      )}
      <View style={{ backgroundColor: c.card, borderRadius: 20, paddingHorizontal: 16 }}>
        <Item
          icon="calendar-days"
          label={r.plan.custom ? '오늘 맞춤운동' : '오늘 운동'}
          value={r.plan.label}
          note={schedule(r)}
          onPress={() => open('plan')}
        />
        <Item
          icon="arrow-left-right"
          label="최근 7일 동작 균형"
          divider
          value={balanceText(r)}
          onPress={() => open('balance')}
        />
        {!pitchFirst ? (
          <Item
            icon="activity"
            label="투구 부하"
            divider
            level={pitch}
            value={r.pitch ? levels[pitch] : '7일 기록 없음'}
            onPress={() => open('pitch')}
          />
        ) : null}
      </View>
    </>
  );
}
export function TrainingLoadButton({
  report,
  refresh,
}: {
  report?: Report | null;
  refresh: () => Promise<void>;
}) {
  const c = usePalette();
  const reduce = useReducedMotion();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function retry() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await refresh();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const [page, set] = useState<Page | null>(null);
  const close = () => set(page === 'home' ? null : 'home');
  const level = report?.level ?? 'unknown';
  const title = page === 'plan' && report?.plan.custom ? '오늘 맞춤운동' : page ? titles[page] : '';
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel="훈련 부하"
        accessibilityValue={{ text: report ? levels[level] : '조회 필요' }}
        onPress={() => set('home')}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}
      >
        <View
          style={[
            s.row,
            {
              backgroundColor: withAlpha(c.ink, 0.075),
              borderRadius: 30,
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 6,
              minHeight: 32,
              boxShadow: 'inset 0 0 0 1px ' + withAlpha(c.ink, 0.095),
            },
          ]}
        >
          <Icon name="activity" color={colors[level]} size={18} strokeWidth={2.6} />
          <Text style={{ fontSize: 13, fontWeight: '700', color: c.ink }}>훈련 부하</Text>
        </View>
      </Press>
      {page ? (
        <Modal
          visible
          animationType={reduce ? 'none' : 'slide'}
          onRequestClose={close}
          presentationStyle="fullScreen"
        >
          {/* 탭 안은 공용 머리 때문에 위 여백이 0(app/index.tsx pagerInsets) — 창은 제 SafeAreaProvider 로 진짜 여백을 잰다 */}
          <SafeAreaProvider>
            <Sheet>
              {(inset) => (
                <View
                  onAccessibilityEscape={close}
                  style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top }}
                >
                  <View style={s.header}>
                    <Press
                      accessibilityRole="button"
                      accessibilityLabel={page === 'home' ? '훈련 부하 닫기' : '훈련 부하로 돌아가기'}
                      onPress={close}
                      style={s.headerControl}
                    >
                      <Icon name={page === 'home' ? 'x' : 'chevron-left'} size={23} color={c.link} />
                    </Press>
                    <Text
                      accessibilityRole="header"
                      lineBreakStrategyIOS="hangul-word"
                      style={[s.headerTitle, { color: c.ink }]}
                    >
                      {title}
                    </Text>
                    {page === 'home' ? (
                      <Press
                        accessibilityRole="button"
                        accessibilityLabel="부하 계산 기준"
                        onPress={() => set('about')}
                        style={s.headerControl}
                      >
                        <Icon name="info" size={20} color={c.link} />
                      </Press>
                    ) : (
                      <View style={s.headerControl} />
                    )}
                  </View>
                  <ScrollView
                    key={page}
                    contentContainerStyle={{
                      width: '100%',
                      maxWidth: 600,
                      alignSelf: 'center',
                      padding: 16,
                      gap: 14,
                      paddingBottom: inset.bottom + 24,
                    }}
                  >
                    {page === 'about' ? (
                      <About secondary={report?.secondary ?? 50} />
                    ) : !report ? (
                      <Panel title="부하를 불러오지 못했어요">
                        <Press
                          accessibilityRole="button"
                          accessibilityState={{ busy, disabled: busy }}
                          disabled={busy}
                          onPress={retry}
                          style={[
                            s.row,
                            {
                              minHeight: 44,
                              justifyContent: 'center',
                              backgroundColor: c.chip,
                              borderRadius: 12,
                            },
                          ]}
                        >
                          {busy ? <ActivityIndicator color={c.link} /> : null}
                          <Text style={[s.value, { color: c.link }]}>
                            {busy ? '불러오는 중' : '다시 불러오기'}
                          </Text>
                        </Press>
                      </Panel>
                    ) : page === 'home' ? (
                      <Home r={report} open={set} />
                    ) : page === 'parts' ? (
                      <Parts r={report} />
                    ) : page === 'pitch' ? (
                      <Pitch r={report} />
                    ) : page === 'balance' ? (
                      <Balance r={report} />
                    ) : (
                      <Plan r={report} />
                    )}
                  </ScrollView>
                </View>
              )}
            </Sheet>
          </SafeAreaProvider>
        </Modal>
      ) : null}
    </>
  );
}
/** 창 안의 안전 여백 — Modal 안 SafeAreaProvider 의 값 */
function Sheet({ children }: { children: (inset: ReturnType<typeof useSafeAreaInsets>) => ReactNode }) {
  return <>{children(useSafeAreaInsets())}</>;
}
const s = StyleSheet.create({
  panel: { borderRadius: 20, padding: 17, gap: 8 },
  head: { fontSize: 21, fontWeight: '800', letterSpacing: -0.6, flexShrink: 1 },
  label: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  caption: { fontSize: 14, lineHeight: 21, flexShrink: 1 },
  copy: { fontSize: 15, lineHeight: 23, letterSpacing: -0.22 },
  value: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 52, gap: 8 },
  headerControl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '700', paddingVertical: 8 },
  heroHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  status: { borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3, gap: 5, maxWidth: '100%' },
  atlasAction: {
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  item: { paddingVertical: 12, gap: 10 },
  itemText: { flex: 1, gap: 3 },
  source: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 3 },
});
