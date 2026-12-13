import { useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';
import type { LoadLevel, TrainingLoadReport as Report } from '@/lib/report/training-load-report';
import { usePalette, useTheme, withAlpha } from '~/lib/ui';
import { Icon, type IconName } from '~/shell/icon';
import { Press } from '~/shell/press';
import { LoadBody } from './load-body';

const levels = { normal: '보통', elevated: '주의', high: '높음', unknown: '기록 부족' };
const colors = { normal: '#7dd3fc', elevated: '#ffab53', high: '#ff817a', unknown: '#8194a9' };
const titles = {
  home: '훈련 부하',
  parts: '부위별 부하',
  plan: '오늘 운동',
  balance: '최근 7일 동작 균형',
  pitch: '투구 부하',
  about: '부하 계산 기준',
};
type Page = keyof typeof titles;
type Part = Report['parts'][number];

function change(p: Part) {
  if (p.delta === null) return '';
  if (!p.delta) return '평소와 같은 중량';
  return '평소보다 ' + Math.abs(p.delta) + '% ' + (p.delta > 0 ? '증량' : '감량');
}
function summary(p: Part) {
  const title = p.when + ' ' + p.exercise;
  const detail = !p.primary
    ? '보조 근육으로 사용'
    : p.rir === 0
      ? '마지막 세트에서 추가 반복 여유 없음'
      : p.rir !== null
        ? '마지막 세트 반복 여유 ' + p.rir + '회'
        : p.met
          ? '목표 세트와 반복 횟수 달성'
          : '최근 운동 강도와 경과 시간 반영';
  return title + (change(p) ? ', ' + change(p) : '') + '\n' + detail;
}
function balanceText(item: Report['balance'][number] | undefined) {
  if (!item) return '비교 기록 없음';
  const { left, dominant, ratio } = item;
  if (!ratio) return dominant + '만 기록';
  if (ratio < 1.1) return '두 방향 비슷';
  const [a, b] = left === '무릎 중심' ? ['무릎 중심', '엉덩이 중심'] : ['밀기', '당기기'];
  const [large, small] = dominant === left ? [a, b] : [b, a];
  return large + (large.endsWith('심') ? '이 ' : '가 ') + small + '의 ' + ratio + '배';
}
function schedule(r: Report) {
  const p = r.plan;
  if (p.direct) return '직접 선택한 운동 구성 유지';
  if (p.before) return '맞춤운동 생성 시 최근 부하 반영';
  if (p.program) return '프로그램 일정 기준';
  if (!p.custom) return '현재 운동 기록 기준';
  if (p.delta === -1) return '세트 수 조정 반영';
  if (p.delta === 1) return '세트 수 증가 반영';
  if (p.overlap) return p.overlap;
  if (p.omit && !p.overhead) return '오버헤드 프레스 제외 기준 적용';
  return '부위별 부하와 최근 동작 균형 반영';
}
function ModelCredits() {
  const c = usePalette();
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[s.row, { minHeight: 44, justifyContent: 'space-between' }]}
      >
        <Text style={[s.caption, { color: c.muted }]}>인체 모형 출처 및 라이선스</Text>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
      </Press>
      {expanded ? (
        <Text selectable style={[s.caption, { color: c.muted }]}>
          {'Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0\nhttps://github.com/Z-Anatomy/Models-of-human-anatomy\n\n' +
            'BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan\nhttps://creativecommons.org/licenses/by-sa/2.1/jp/\n\n' +
            'BodyParts3D, (c) The Database Center for Life Science licensed under CC Attribution 4.0 International\nhttps://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html\n\n' +
            'Fit Mit With anatomy atlas (CC BY-SA 4.0)\nhttps://github.com/slfresh/fitmitwith-anatomy-atlas\n\n' +
            '싱커에서 모형을 경량화하고 머리와 손발의 형태, 근육 분류, 조명 및 색상을 조정해 앞·뒷면을 렌더링했습니다. 인체 이미지에 CC BY-SA 4.0을 적용합니다.\nhttps://creativecommons.org/licenses/by-sa/4.0/'}
        </Text>
      ) : null}
    </View>
  );
}

function Dot({ level }: { level: LoadLevel }) {
  return <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors[level] }} />;
}
function Panel({
  title,
  copy,
  children,
  hero = false,
}: {
  title: string;
  copy?: string;
  children?: ReactNode;
  hero?: boolean;
}) {
  const c = usePalette();
  return (
    <View style={[s.panel, { backgroundColor: c.card }]}>
      <Text style={[hero ? s.head : s.label, { color: c.ink }]}>{title}</Text>
      {copy ? <Text lineBreakStrategyIOS="hangul-word" style={[s.copy, { color: c.muted }]}>{copy}</Text> : null}
      {children}
    </View>
  );
}
function Fact({ label, value }: { label: string; value: string }) {
  const c = usePalette();
  return (
    <View style={[s.row, s.fact, { borderColor: c.line }]}>
      <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
      <Text style={[s.value, { color: c.ink }]}>{value}</Text>
    </View>
  );
}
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
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  level?: LoadLevel;
  note?: string;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      style={[
        s.row,
        { paddingVertical: 16, borderTopWidth: note ? 0 : StyleSheet.hairlineWidth, borderColor: c.line },
      ]}
    >
      <Icon name={icon} size={18} color={note ? c.link : c.muted} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[s.row, s.wrap]}>
          <Text style={[s.label, { color: c.ink }]}>{label}</Text>
          <View style={[s.row, { flexShrink: 1 }]}>
            {level ? <Dot level={level} /> : null}
            <Text lineBreakStrategyIOS="hangul-word" style={[s.value, { color: note ? c.link : c.ink }]}>{value}</Text>
          </View>
        </View>
        {note ? <Text lineBreakStrategyIOS="hangul-word" style={[s.caption, { color: c.muted }]}>{note}</Text> : null}
      </View>
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Press>
  );
}
function Parts({ r }: { r: Report }) {
  const c = usePalette();
  const [selected, set] = useState('');
  const p = r.parts.find((x) => x.name === selected) ?? r.parts[0];
  if (!p)
    return (
      <Panel
        title="최근 부위별 부하 없음"
      />
    );
  const role = p.primary ? '주로 사용한 부위' : '보조로 사용한 부위';
  return (
    <>
      <Atlas>
        <LoadBody parts={r.parts} focus={p.name} />
        <View style={[s.row, { flexWrap: 'wrap', gap: 4 }]}>
          {r.parts.map((part) => (
            <Press
              key={part.name}
              accessibilityRole="button"
              accessibilityState={{ selected: p === part }}
              onPress={() => set(part.name)}
              style={[
                s.row,
                {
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
      <Panel
        hero
        title={p.name + ' 부하 ' + levels[p.level]}
        copy={p.when + ' ' + p.exercise + ' · ' + role + (p.met ? '\n목표 세트와 반복 횟수 달성' : '')}
      >
        {!p.primary ? <Fact label="보조 부위 기본 반영 비율" value={r.secondary + '%'} /> : null}
        {p.delta !== null ? (
          <Fact label="평소 대비 마지막 세트 중량" value={p.delta ? (p.delta > 0 ? '+' : '') + p.delta + '%' : '같음'} />
        ) : null}
        {p.rir !== null ? (
          <Fact
            label="마지막 세트 반복 여유"
            value={(p.prior === null ? '' : p.prior + '회 → ') + p.rir + '회'}
          />
        ) : null}
        {p.primary && p.met && p.rir === 0 && p.delta !== null ? (
          <Fact label="다음 중량" value="증량 보류" />
        ) : null}
      </Panel>
    </>
  );
}
function Detail({ page, r }: { page: Page; r: Report }) {
  const { pitch, plan } = r;
  if (page === 'parts') return <Parts r={r} />;
  if (page === 'balance')
    return r.balance.length ? (
      r.balance.map((b) => (
        <Panel
          key={b.left}
          hero
          title={
            b.left === '무릎 중심'
              ? '하체 동작 균형'
              : b.left === '위로 밀기'
                ? '수직 밀기와 당기기'
                : '수평 밀기와 당기기'
          }
          copy={
            b.busy
              ? b.dominant + ' 동작에 부하가 몰렸어요. 다음 맞춤 근력 운동에서는 이 동작을 뒤로 미뤄요.'
              : '최근 7일 두 방향의 세트 수를 견줬어요.'
          }
        >
          <Fact label={b.left} value={b.percent + '%'} />
          <Fact label={b.right} value={100 - b.percent + '%'} />
        </Panel>
      ))
    ) : (
      <Panel
        title="비교할 운동 기록 없음"
      />
    );
  if (page === 'pitch')
    return pitch ? (
      <>
        <Panel
          hero
          title={pitch.when + ' 투구 ' + pitch.count + '구'}
          copy={'최근 7일 ' + pitch.total + '구 중 ' + pitch.share + '%예요.'}
        >
          <Fact label="당일 평균 투구 강도" value={pitch.intensity + '%'} />
          <Fact label="현재 투구 부하" value={levels[pitch.level]} />
        </Panel>
        <Panel
          title="맞춤운동 반영"
          copy={
            pitch.level === 'high'
              ? '지금 맞춤운동을 만들면 오버헤드 프레스만 빼요. 다른 운동량은 그대로예요.'
              : '오버헤드 프레스를 뺄 만큼 높지 않아요.'
          }
        />
        <Panel
          title="어깨 부하와의 차이"
          copy="인체 그림은 운동 부하만 보여요. 투구 부하는 투구 수와 강도로 따로 계산해요."
        />
      </>
    ) : (
      <Panel
        title="최근 7일 투구 기록 없음"
      />
    );
  const p = plan;
  return (
    <>
      <Panel
        hero
        title={p.label}
        copy={
          p.direct
            ? '직접 고른 웨이트 · 파워 · 회복 일정은 부하로 바꾸지 않아요.'
            : p.before
              ? '맞춤운동을 만들 때 주로 쓰는 부위와 보조 부위의 부하를 함께 반영해요.'
              : p.custom
                ? p.delta
                  ? '운동별로 조정한 세트예요.'
                  : '오늘 일정에서 조정한 세트는 없어요.'
                : '부하를 봐도 일정은 그대로예요.'
        }
      >
        {p.custom && p.overlap ? <Fact label="운동 구성" value={p.overlap} /> : null}
        {p.custom && p.delta !== 0 ? (
          <Fact label="세트 수 조정" value={p.delta > 0 ? '+1세트' : '−1세트'} />
        ) : null}
      </Panel>
      {p.custom && p.omit && !p.overhead ? (
        <Panel
          title="투구 부하 반영"
          copy="투구 부하가 높아 오늘은 오버헤드 프레스를 뺐어요. 다른 운동량은 그대로예요."
        />
      ) : (
        <Panel
          title="투구 부하 반영 기준"
          copy="투구 부하가 높으면 새 맞춤운동에서 오버헤드 프레스만 빼요."
        />
      )}
    </>
  );
}
function Home({ r, open }: { r: Report; open: (p: Page) => void }) {
  const c = usePalette();
  const p = r.parts[0];
  const show: LoadLevel[] = ['high', 'elevated', 'normal', 'unknown'];
  const present = show.filter((l) => l === 'unknown' || r.parts.some((x) => x.level === l));
  const pitch = r.pitch?.level ?? 'unknown';
  return (
    <>
      {p ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={p.name + ' 부하 ' + levels[p.level] + '. ' + summary(p) + '. 부위별 보기'}
          onPress={() => open('parts')}
        >
          <Atlas>
            <View style={[s.row, s.wrap]}>
              <Text style={[s.head, { color: c.ink }]}>
                {p.name} 부하 {levels[p.level]}
              </Text>
              <View style={[s.row, { gap: 0 }]}>
                <Text style={[s.caption, { color: c.link, fontWeight: '600' }]}>부위별 보기</Text>
                <Icon name="chevron-right" size={15} color={c.link} />
              </View>
            </View>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.copy, { color: withAlpha(c.ink, 0.84) }]}>{summary(p)}</Text>
            <LoadBody parts={r.parts} />
            <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'center', columnGap: 15 }]}>
              {present.map((l) => (
                <View key={l} style={[s.row, { gap: 5 }]}>
                  <Dot level={l} />
                  <Text style={{ fontSize: 13, color: c.muted }}>{levels[l]}</Text>
                </View>
              ))}
            </View>
          </Atlas>
        </Press>
      ) : (
        <Panel
          hero
          title="최근 부위별 부하 없음"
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
          label="7일 동작 균형"
          value={balanceText(r.balance[0])}
          onPress={() => open('balance')}
        />
        <Item
          icon="activity"
          label="투구 부하"
          level={pitch}
          value={r.pitch ? levels[pitch] : '7일 기록 없음'}
          onPress={() => open('pitch')}
        />
      </View>
    </>
  );
}
export function TrainingLoadButton({ report, refresh }: { report?: Report | null; refresh: () => void }) {
  const c = usePalette();
  const reduce = useReducedMotion();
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
          <Icon
            name="activity"
            color={colors[level]}
            size={18}
            strokeWidth={2.6}
          />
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
          <Sheet>{(inset) => (
          <View
            onAccessibilityEscape={close}
            style={{ flex: 1, backgroundColor: c.page, paddingTop: inset.top }}
          >
            <View style={[s.row, { paddingHorizontal: 12, minHeight: 52 }]}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={page === 'home' ? '훈련 부하 닫기' : '훈련 부하로 돌아가기'}
                onPress={close}
                style={[s.row, { width: 44, height: 44, justifyContent: 'center' }]}
              >
                <Icon name={page === 'home' ? 'x' : 'chevron-left'} size={23} color={c.link} />
              </Press>
              <Text
                accessibilityRole="header"
                style={{
                  fontSize: page === 'home' ? 29 : 24,
                  fontWeight: '800',
                  color: c.ink,
                  letterSpacing: -0.8,
                  flexShrink: 1,
                }}
              >
                {title}
              </Text>
              {page === 'home' ? (
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="부하 계산 기준"
                  onPress={() => set('about')}
                  style={[s.row, { width: 44, height: 44, justifyContent: 'center', marginLeft: 'auto' }]}
                >
                  <Icon name="info" size={19} color={c.muted} />
                </Press>
              ) : null}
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
                <>
                  <Panel
                    hero
                    title="평소 중량"
                    copy="지난 28일 중 같은 방식으로 운동한 최근 3일과 견줘요. 날짜별 최고 중량의 중앙값이 기준이에요."
                  />
                  <Panel
                    title="부위별 부하"
                    copy="중량, 반복 횟수, 마지막 세트의 반복 여유와 운동 뒤 지난 시간을 반영해요. 보조로 쓴 근육도 넣어요."
                  />
                  <Panel
                    title="버튼 색상"
                    copy="부위별 부하와 투구 부하 중 가장 높은 단계예요. 파란색은 보통, 주황색은 주의, 빨간색은 높음, 회색은 기록 부족이에요."
                  />
                  <Panel
                    title="반복 여유"
                    copy="세트를 마친 뒤 같은 자세로 더 할 수 있었던 횟수예요. 0회는 한 번 더 하기 어려웠다는 뜻이에요."
                  />
                  <Panel
                    title="회색 표시"
                    copy="최근 기록으로는 남은 부하를 말하기 어려운 부위예요. 회복이 끝났다는 뜻은 아니에요."
                  />
                  <Panel
                    title="투구 부하"
                    copy="최근 투구 수와 강도, 세게 던진 날 수로 따로 계산해요. 훈련 부하는 기록으로 어림한 값이라 실제 회복이나 통증은 알 수 없어요."
                  />
                  <ModelCredits />
                </>
              ) : !report ? (
                <Panel title="부하를 불러오지 못했어요">
                  <Press
                    accessibilityRole="button"
                    onPress={refresh}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <Text style={{ color: c.link, fontSize: 16 }}>다시 불러오기</Text>
                  </Press>
                </Panel>
              ) : page === 'home' ? (
                <Home r={report} open={set} />
              ) : (
                <Detail page={page} r={report} />
              )}
            </ScrollView>
          </View>
          )}</Sheet>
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
  wrap: { flexWrap: 'wrap', justifyContent: 'space-between' },
  fact: {
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 5,
    paddingTop: 13,
  },
});
