import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LoadLevel, TrainingLoadReport as Report } from '@/lib/report/training-load-report';
import { usePalette } from '~/lib/ui';
import { Icon } from '~/shell/icon';
import { Press } from '~/shell/press';
import { loadColors as colors } from './load-body';

export const levels = { normal: '보통', elevated: '주의', high: '높음', unknown: '기록 부족' };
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

export function Dot({ level }: { level: LoadLevel }) {
  return <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors[level] }} />;
}
export function Panel({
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
      {copy ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.copy, { color: c.muted }]}>
          {copy}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
export function Fact({ label, value }: { label: string; value: string }) {
  const c = usePalette();
  return (
    <View style={[s.row, s.fact, { borderColor: c.line }]}>
      <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
      <Text style={[s.value, { color: c.ink }]}>{value}</Text>
    </View>
  );
}
type Comparison = Report['balance'][number];

function movementLabel(name: string) {
  if (name === '무릎 중심') return '스쿼트 계열';
  if (name === '엉덩이 중심') return '데드리프트 계열';
  return name;
}

function comparisonTitle(b: Comparison) {
  if (b.left === '무릎 중심') return '하체 운동';
  return b.left === '위로 밀기' ? '위아래 방향' : '앞뒤 방향';
}

export function balanceText({ balance, pushPercent }: Report) {
  if (!balance.length) return '비교할 동작 기록이 없어요';
  if (pushPercent == null) {
    return balance.every((b) => b.left === '무릎 중심')
      ? '하체 운동만 비교할 수 있어요'
      : '방향별 운동 비율 보기';
  }
  const summary =
    pushPercent === 50
      ? '밀기와 당기기 운동량이 비슷해요.'
      : pushPercent > 50
        ? '밀기 운동이 더 많아요.'
        : '당기기 운동이 더 많아요.';
  return '밀기 ' + pushPercent + '% · 당기기 ' + (100 - pushPercent) + '%\n' + summary;
}

export function Balance({ r }: { r: Report }) {
  const c = usePalette();
  if (!r.balance.length) {
    return (
      <Panel
        title="비교할 동작 기록이 없어요"
        copy="벤치 프레스나 덤벨 로우처럼 비교할 수 있는 운동을 기록하면 비율을 볼 수 있어요."
      />
    );
  }
  return (
    <>
      <Text style={[s.copy, { color: c.muted }]} lineBreakStrategyIOS="hangul-word">
        최근 7일 동안의 세트 수와 평소 대비 중량, 목표 대비 반복 횟수로 운동량을 계산해요.
        {r.pushPercent != null ? ' 밀기와 당기기 비율은 앞뒤와 위아래 방향의 운동량을 합쳐서 계산해요.' : null}
      </Text>
      {r.balance.map((b) => (
        <Panel key={b.left} title={comparisonTitle(b)}>
          <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 6 }]}>
            <Text style={[s.value, { color: c.link }]}>
              {movementLabel(b.left)} {b.percent}%
            </Text>
            <Text style={[s.value, { color: c.ink }]}>
              {movementLabel(b.right)} {100 - b.percent}%
            </Text>
          </View>
          <View style={{ height: 10, flexDirection: 'row', borderRadius: 5, overflow: 'hidden' }}>
            <View style={{ width: (b.percent + '%') as `${number}%`, backgroundColor: c.link }} />
            <View style={{ flex: 1, backgroundColor: c.muted }} />
          </View>
          {b.busy ? (
            <Text lineBreakStrategyIOS="hangul-word" style={[s.caption, { color: c.muted }]}>
              {movementLabel(b.dominant)} 운동량이 많아요. 맞춤운동을 만들 때 이 동작을 덜 추천해요.
            </Text>
          ) : null}
        </Panel>
      ))}
    </>
  );
}

type PitchData = NonNullable<Report['pitch']>;
function pitchReason(pitch: PitchData) {
  const reason = pitch.reason;
  if (reason?.kind === 'repeated')
    return '최근 3일 중 ' + reason.count + '일은 투구 수와 강도를 합친 부하가 컸어요.';
  if (reason?.kind === 'nearMax')
    return '최근 3일 동안 여러 날에 걸쳐 높은 강도로 총 ' + reason.count + '구를 던졌어요.';
  if (reason?.kind === 'day') {
    const day = pitch.recent?.find((d) => d.ago === reason.ago);
    if (day)
      return (
        day.when + ' 평균 강도 ' + day.intensity + '%로 던진 ' + day.count + '구가 영향을 줬어요.'
      );
  }
  if (pitch.level === 'normal') return '최근 3일 동안 주의 기준에 이른 날이 없어요.';
  return '최근 3일의 투구 수와 강도를 함께 반영했어요.';
}

export function Pitch({ r }: { r: Report }) {
  const { pitch } = r;
  if (!pitch)
    return (
      <Panel
        title="최근 7일 투구 기록이 없어요"
        copy="투구 수와 강도를 기록하면 투구 부하를 확인할 수 있어요."
      />
    );
  const latest = pitch.recent?.length ? pitch.recent : [pitch];
  return (
    <>
      <Panel title={'투구 부하 ' + levels[pitch.level]} copy={pitchReason(pitch)} hero>
        {latest.map((day) => (
          <Fact
            key={day.when}
            label={day.when + ' · ' + day.count + '구'}
            value={'평균 강도 ' + day.intensity + '%'}
          />
        ))}
        <Fact label="최근 7일 합계" value={pitch.total + '구'} />
      </Panel>
      <Panel
        title="맞춤운동에 미치는 영향"
        copy={
          pitch.level === 'high'
            ? '맞춤운동을 만들 때 오버헤드 프레스는 자동으로 추천하지 않아요. 직접 추가한 운동은 유지해요.'
            : '현재 투구 부하로 제외하는 운동은 없어요.'
        }
      />
      <Panel
        title="인체 그림과 다른 이유"
        copy="인체 그림은 운동 세트로 부하를 계산해요. 투구 기록은 이 화면에서 따로 볼 수 있어요."
      />
    </>
  );
}

function planCopy(p: Report['plan']) {
  if (p.before) return '맞춤운동을 만들 때 최근 부위별 부하와 동작 균형을 반영해요.';
  if (p.direct && p.changes?.length) return '직접 고른 운동에서 동의한 종목만 한 세트 줄였어요.';
  if (p.direct) return '직접 고른 운동은 훈련 부하에 따라 자동으로 바뀌지 않아요.';
  if (p.program) return '프로그램에서 정한 운동 구성을 따라요.';
  if (p.label === '운동 중') return '운동을 시작한 뒤에는 부하가 달라져도 구성을 자동으로 바꾸지 않아요.';
  if (p.label === '운동 완료') return '완료한 세트는 다음 맞춤운동에 반영해요.';
  if (p.label === '휴식') return '오늘은 쉬는 날이에요.';
  if (!p.custom) return '오늘 운동에서 일정과 진행 상태를 확인해 주세요.';
  if (!p.changes) return '일정을 만들 때 저장한 조정 내역을 확인할 수 없어요.';
  if (p.adjustment || p.removed?.length || p.changes.length)
    return '오늘 맞춤운동에 반영한 변경 사항이에요.';
  return '오늘 운동은 추가 조정 없이 진행해요.';
}

export function schedule(r: Report) {
  const p = r.plan;
  if (p.removed?.length) return '투구 부하로 오버헤드 프레스 제외';
  if (p.adjustment) return p.adjustment.group + (p.adjustment.to ? ' 운동 교체' : ' 보조 운동 제외');
  if (p.direct && p.changes?.length) return '코치와 조정 · ' + p.changes[0].before + '세트 → ' + p.changes[0].after + '세트';
  if (p.changes?.length) return p.changes.length + '개 운동의 세트 수 조정';
  if (p.before) return '맞춤운동에 최근 부하를 반영해요';
  if (p.custom && p.changes) return '추가 조정 없음';
  return '';
}

export function Plan({ r }: { r: Report }) {
  const p = r.plan;
  const edit = p.adjustment;
  return (
    <>
      <Panel hero title={p.label} copy={planCopy(p)}>
        {p.custom && p.overlap ? <Fact label="운동 구성" value={p.overlap} /> : null}
      </Panel>
      {p.changes?.length ? (
        <Panel title={p.direct ? '코치와 조정한 운동' : '세트 수 조정'} copy={p.direct ? undefined : p.why ?? undefined}>
          {p.changes.map((item) => (
            <Fact key={item.title} label={item.title} value={item.before + '세트 → ' + item.after + '세트'} />
          ))}
        </Panel>
      ) : null}
      {edit ? (
        <Panel title={edit.to ? '운동 교체' : '보조 운동 제외'} copy={edit.group + ' 부하를 고려했어요.'}>
          <Fact label={edit.to ? '교체 전' : '제외한 운동'} value={edit.from} />
          {edit.to ? <Fact label="교체 후" value={edit.to} /> : null}
        </Panel>
      ) : null}
      {p.removed?.length ? <Panel title="투구 부하로 제외한 운동" copy={p.removed.join(' · ')} /> : null}
    </>
  );
}

function Explanation({ title, text }: { title: string; text: string }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[s.row, { minHeight: 44, justifyContent: 'space-between' }]}
      >
        <Text style={[s.value, { color: c.link }]}>{title}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.link} />
      </Press>
      {open ? (
        <Text lineBreakStrategyIOS="hangul-word" style={[s.copy, { color: c.muted }]}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

const meanings: Record<LoadLevel, string> = {
  normal: '최근 기록으로 추정한 부담이 적어요.',
  elevated: '최근 운동이나 투구로 인한 부담이 남아 있어요.',
  high: '최근 운동이나 투구로 인한 부담이 커요.',
  unknown: '현재 부하를 표시할 기록이 부족해요.',
};

export function About({ secondary }: { secondary: number }) {
  const c = usePalette();
  return (
    <>
      <Panel
        hero
        title="훈련 부하란?"
        copy="운동과 투구 기록으로 몸에 남아 있는 부담을 추정해요. 실제 회복 상태나 통증은 기록만으로 알 수 없어요."
      />
      <Panel
        title="색상과 단계"
        copy="트레이닝 탭의 훈련 부하 버튼에는 운동과 투구 중 더 높은 단계를 표시해요."
      >
        {(['normal', 'elevated', 'high', 'unknown'] as const).map((level) => (
          <View key={level} style={{ gap: 3, marginTop: 6 }}>
            <View style={s.row}>
              <Dot level={level} />
              <Text style={[s.value, { color: c.ink }]}>{levels[level]}</Text>
            </View>
            <Text lineBreakStrategyIOS="hangul-word" style={[s.caption, { color: c.muted }]}>
              {meanings[level]}
            </Text>
          </View>
        ))}
      </Panel>
      <Panel
        title="부위별 운동 부하"
        copy="최근 7일의 운동 강도와 세트 수, 중량, 반복 횟수, 마지막 세트의 반복 여유를 반영해요. 운동한 날이 오래될수록 영향이 줄어요. 회색은 현재 표시할 부하가 없는 부위예요."
      >
        <Explanation
          title="부위별 단계 기준"
          text="그날 운동한 양과 강도에 따라 2~5일에 걸쳐 부하가 줄어드는 것으로 계산해요. 날짜별로 남은 부하를 더한 값이 100점 만점에 50점 이하면 보통, 51~70점은 주의, 71점 이상은 높음이에요."
        />
        <Explanation
          title="주로 쓴 부위와 보조 부위"
          text={
            '같은 세트에서 보조로 쓴 부위에는 기본 부하의 ' +
            secondary +
            '%를 반영해요. 마지막 세트의 반복 여유는 주로 쓴 부위에만 반영해요.'
          }
        />
        <Explanation
          title="평소 중량"
          text="운동한 날을 기준으로 이전 28일 동안 같은 운동을 한 날 중 최근 3일까지 살펴봐요. 날짜별 최고 중량의 중앙값을 기준으로 삼아요. 목표 횟수의 75% 미만인 세트는 기준에서 빼요."
        />
        <Explanation
          title="반복 여유"
          text="세트를 마치고 같은 자세로 더 할 수 있었던 횟수예요. 0회는 한 번 더 하기 어려웠다는 뜻이고, 4+는 4회 이상을 뜻해요."
        />
      </Panel>
      <Panel
        title="투구 부하"
        copy="최근 7일의 투구 기록을 보여주고, 오늘을 포함한 3일의 투구 수와 강도로 단계를 정해요. 경기는 강도 100%로 계산해요."
      >
        <Explanation
          title="주의와 높음의 기준"
          text="투구 기록마다 공 개수에 강도(%)를 곱한 뒤 하루 단위로 더해요. 2,700 이상이거나 높은 강도(85% 이상)로 30구 이상 던진 날이 있으면 주의예요. 오늘이나 어제 하루 합이 5,400 이상이면 높음이에요. 최근 3일 중 주의 기준을 채운 날이 이틀 이상이거나, 여러 날에 걸쳐 높은 강도로 60구 이상 던져도 높음이에요."
        />
      </Panel>
      <Panel
        title="오늘 운동에 어떻게 반영되나요?"
        copy="맞춤운동을 만들 때 부위별 부하와 동작 균형에 따라 운동 선택이나 세트 수를 조정할 수 있어요. 투구 부하가 높으면 오버헤드 프레스는 자동 추천에서 빠져요. 직접 선택한 일정과 프로그램은 각자의 구성을 따라요."
      />
      <ModelCredits />
    </>
  );
}

const s = StyleSheet.create({
  panel: { borderRadius: 20, padding: 17, gap: 8 },
  head: { fontSize: 21, fontWeight: '800', letterSpacing: -0.6, flexShrink: 1 },
  label: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  caption: { fontSize: 14, lineHeight: 21, flexShrink: 1 },
  copy: { fontSize: 15, lineHeight: 23, letterSpacing: -0.22 },
  value: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fact: {
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 5,
    paddingTop: 13,
  },
});
