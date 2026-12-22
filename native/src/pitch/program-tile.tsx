import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { MECHANICS_LEVELS, SESSIONS_PER_LEVEL } from '@/lib/mechanics/levels';
import { throwingProgram } from '@/lib/mechanics/throwing-catalog';
import { usePalette, withAlpha } from '~/lib/ui';
import { Press } from '~/shell/press';
import { Wordmark } from '~/shell/wordmark';
import { LEVEL_CAPTIONS } from './program-copy';

type Cover = [mark: string, start: string, end: string, accent: string, badge: string, description?: string];
const covers: Record<string, Cover> = {
  'intro': ['01', '#132B4B', '#030E20', '#A9E3FF', '기초'],
  'beginner': ['02', '#0565B0', '#003F92', '#F6FDFF', '기초 · 연결'],
  'intermediate': ['03', '#148F9A', '#003749', '#BCFFF3', '연결 · 통합'],
  'advanced': ['04', '#4356BD', '#101338', '#C7D9FF', '연결 · 통합'],
  'youth-preseason': ['9–18', '#007C8D', '#032B48', '#A4FFE5', '만 9~18세', '캐치볼부터 마운드 투구까지 단계별로 준비합니다.'],
  'first-outing-ramp': ['GAME', '#145891', '#070F28', '#A2DEFF', '만 15세 이상', '첫 경기 날짜에 맞춰 불펜과 타자 상대 투구를 준비합니다.'],
  'offseason-velocity': ['16W', '#195BC4', '#061844', '#8BE9FF', '만 18세 이상', '구속을 훈련한 뒤 마운드에서 제구를 점검합니다.'],
  'weighted-ball-intro': ['4W', '#204058', '#041421', '#80F0DC', '만 18세 이상', '가벼운 드릴로 무게가 다른 공에 적응합니다.'],
  'in-season-starter': ['SP', '#166FA3', '#0C1935', '#C7E8FF', '선발 투수', '등판 간격에 맞춰 회복과 불펜 일정을 정합니다.'],
  'in-season-reliever': ['RP', '#115869', '#021D39', '#9BF8FD', '불펜 투수', '등판 가능성에 따라 오늘 할 루틴을 선택합니다.'],
  'count-command-bullpen': ['0–2', '#3F52AD', '#151539', '#C8D2FF', '실전 제구', '초구와 결정구를 원하는 코스에 던지는 연습을 합니다.'],
};

/** 홀수 개일 때도 마지막 카드는 첫 열 너비를 유지합니다. */
export function ProgramGrid({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  return (
    <View style={{ gap: 18 }}>
      {items.map((item, i) => i % 2 ? null : (
        <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
          {item}
          {items[i + 1] ?? <View style={{ flex: 1 }} />}
        </View>
      ))}
    </View>
  );
}

export function ProgramTile({ id, active, onPress, width }: { id: string; active?: boolean; onPress: () => void; width?: number }) {
  const c = usePalette();
  const level = MECHANICS_LEVELS.find(l => l.key === id);
  const p = throwingProgram(id);
  const [mark, start, end, accent, badge, line] = covers[id];
  const title = level?.name ?? p!.name;
  const detail = level ? LEVEL_CAPTIONS[level.key] : line;
  const duration = level ? SESSIONS_PER_LEVEL + '회 투구 레슨' : p!.length;
  return (
    <Press card accessibilityRole="button" accessibilityLabel={`${title} 프로그램, ${duration}, ${detail}, ${badge}${active ? ', 진행 중' : ''}`}
      onPress={onPress} style={[width ? { width } : { flex: 1 }, { borderRadius: 12, boxShadow: c.float, backgroundColor: c.card }]}>
      <View style={[st.art, { backgroundColor: end }]}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 140 }}>
          <Svg viewBox="0 0 180 165" style={StyleSheet.absoluteFill} preserveAspectRatio="none" pointerEvents="none">
            <Defs>
              <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={start} /><Stop offset="1" stopColor={end} />
              </LinearGradient>
            </Defs>
            <Rect width="180" height="165" fill="url(#wash)" />
            {[0, 6, 12, 18].map(d => <Path key={d} d={`M-12 ${117+d} Q92 ${110+d} 158 43`} fill="none" stroke={accent} strokeWidth={d ? 1 : 2.5} opacity={d ? 0.17 : 0.62} />)}
            <Circle cx="158" cy="43" r="12" fill={accent} />
            <Path d="M149 36Q162 35 164 53 M147 43Q155 44 156 55" stroke={start} strokeWidth="1.4" fill="none" />
          </Svg>
        </View>
        <View style={st.lockup} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Wordmark onDark size={14} allowFontScaling={false} />
          <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={[st.mark, { color: accent, fontSize: mark.length >= 4 ? 42 : mark.length === 3 ? 49 : 55 }]}>{mark}</Text>
        </View>
        <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.4} style={st.name}>{title}</Text>
      </View>
      <View style={st.body}>
        <Text lineBreakStrategyIOS="hangul-word" style={[st.duration, { color: c.ink }]}>{duration}</Text>
        <Text lineBreakStrategyIOS="hangul-word" style={[st.description, { color: c.muted }]}>{detail}</Text>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Text style={[st.tag, { color: c.muted, backgroundColor: c.chip }]}>{badge}</Text>
          {active ? <Text style={[st.tag, { color: c.link, backgroundColor: withAlpha(c.link, 0.12) }]}>진행 중</Text> : null}
        </View>
      </View>
    </Press>
  );
}

const st = StyleSheet.create({
  art: { overflow: 'hidden', borderTopLeftRadius: 12, borderTopRightRadius: 12, padding: 12, minHeight: 164, justifyContent: 'space-between' },
  lockup: { gap: 3, paddingRight: 27, minHeight: 110 },
  mark: { fontWeight: '900', letterSpacing: -2.5, transform: [{ skewX: '-10deg' }] },
  name: { fontSize: 19, lineHeight: 23, fontWeight: '700', color: '#fff', letterSpacing: -0.5 },
  body: { flexGrow: 1, padding: 12, gap: 6 },
  duration: { fontWeight: '700', fontSize: 14, lineHeight: 19 },
  description: { fontSize: 14, lineHeight: 20 },
  tag: { fontSize: 12, fontWeight: '600', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden' },
});
