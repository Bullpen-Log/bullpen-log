import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  REPORT_STATUS_TEXT,
  REPORT_CRITERIA,
  prescriptionMessage,
  rxAction,
  type ElementRx,
  type FocusProgress,
  type PitchReport,
  type ReportGauge,
  type ReportStatus,
} from '@/lib/pitch-3d/v2/report';
import { focusLabel } from '@/lib/exercise-meta';
import { DrillSheet } from './drill-sheet';
import Svg, { Path } from 'react-native-svg';
import { nextStepsOf, reportGrade, type ReportNextStep } from '@/lib/pitch-3d/v2/report-view';
import { TYPE, type Palette } from '~/lib/ui';
import { type Href, router } from 'expo-router';
import { leaveTo } from '~/shell/web-nav';
import { canOpen, noticeLocked, pushOpen } from '~/shell/release';

/**
 * 투구 진단 리포트 조각(앱) — 종합 등급 · 동작 여섯 타일 · 추천 훈련(2026-12-04 김민 확정 시안 A: [결과 | 드릴] 두 칸, 아래로 길게 굴리지 않게).
 * 동작 하나의 자세한 정보는 타일을 누르면 뜨는 창(./element-sheet.tsx). 고르기 · 쉬운 말 · 등급 계산은 lib/pitch-3d/v2/report-view.ts.
 * 3D 무대 · 원본 영상 · 칸 고르기는 app/lab/[id].tsx. 색은 sky · warn · ok 셋, 상태는 색 · 모양 · 글 셋으로 가른다.
 */

/** 3D 무대 판 — embed 화면 바탕과 같다 */
export const STAGE_BG = '#151722';

/* ───────────────────────────── 상태 표시 ───────────────────────────── */

export const toneOf = (c: Palette, st: ReportStatus) => (st === 'improve' || st === 'edge' ? c.warn : st === 'good' ? c.ok : c.muted);

function dotStyle(c: Palette, st: ReportStatus) {
  switch (st) {
    case 'improve':
      return { backgroundColor: c.warn };
    case 'edge':
      return { borderWidth: 2, borderColor: c.warn };
    case 'fair':
      return { backgroundColor: c.lineStrong };
    case 'good':
      return { backgroundColor: c.ok };
    /* 참고 = 실선 고리, 확인 못 함 = 점선 고리 — 색만으로 가르지 않는다 */
    case 'note':
      return { borderWidth: 1.5, borderColor: c.muted };
    default:
      return { borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: c.lineStrong };
  }
}

function Dot({ c, status }: { c: Palette; status: ReportStatus }) {
  return <View style={[s.dot, dotStyle(c, status)]} />;
}

export function StatusTag({ c, status }: { c: Palette; status: ReportStatus }) {
  const box =
    status === 'improve'
      ? { backgroundColor: c.warnBg }
      : status === 'edge'
        ? { borderWidth: 1, borderColor: c.warn }
        : status === 'good'
          ? { backgroundColor: `${c.ok}22` }
          : status === 'fair'
            ? { backgroundColor: c.chip }
            : status === 'note'
              ? { borderWidth: 1, borderColor: c.muted }
              : { borderWidth: 1, borderStyle: 'dashed' as const, borderColor: c.lineStrong };
  return (
    <View style={[s.pill, box]}>
      <Text style={[TYPE.sub, { color: toneOf(c, status), fontWeight: '600' }]}>{REPORT_STATUS_TEXT[status]}</Text>
    </View>
  );
}

/** 기준 띠 — 고칠 점 · 경계 · 보통 · 좋아요 네 칸 + 내 값 점, 양 끝에 어느 쪽이 좋은지. 평가한 칸에만 그린다(report-view showsGauge) */
export function Gauge({ c, g }: { c: Palette; g: ReportGauge }) {
  const x = (v: number) => Math.max(0, Math.min(100, ((v - g.lo) / (g.hi - g.lo)) * 100));
  const a = x(g.cut);
  const b = x(g.edgeEnd);
  const cc = x(g.fairEnd);
  const seg = (from: number, to: number, color: string) => (
    <View
      style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(from, to)}%`, width: `${Math.abs(to - from)}%`, backgroundColor: color }}
    />
  );
  const bad = `${c.warn}70`;
  const edge = `${c.warn}26`;
  const good = `${c.ok}66`;
  return (
    <View style={{ gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ height: 20, justifyContent: 'center' }}>
        <View style={[s.track, { backgroundColor: c.line }]}>
          {g.up ? (
            <>
              {seg(0, a, bad)}
              {seg(a, b, edge)}
              {seg(b, cc, c.line)}
              {seg(cc, 100, good)}
            </>
          ) : (
            <>
              {seg(a, 100, bad)}
              {seg(b, a, edge)}
              {seg(cc, b, c.line)}
              {seg(0, cc, good)}
            </>
          )}
        </View>
        <View style={[s.marker, { left: `${x(g.value)}%`, backgroundColor: c.ink, borderColor: c.card }]} />
      </View>
      <View style={s.row}>
        <Text style={[s.cap, { color: g.up ? c.warn : c.ok }]}>{g.up ? '고칠 점' : '좋아요'}</Text>
        <Text style={[s.cap, { color: g.up ? c.ok : c.warn }]}>{g.up ? '좋아요' : '고칠 점'}</Text>
      </View>
    </View>
  );
}

/* ───────────────────────────── 종합 등급 ───────────────────────────── */

/** 등급 띠 한 칸 — 밑 타일과 같은 차례 · 같은 색 */
function segStyle(c: Palette, st: ReportStatus) {
  if (st === 'improve' || st === 'edge') return { backgroundColor: c.warn };
  if (st === 'good') return { backgroundColor: c.ok };
  if (st === 'fair') return { backgroundColor: c.lineStrong };
  return { borderWidth: 1, borderColor: c.lineStrong };
}

/* 인증 마크(톱니 테두리) — 72 칸, 톱니 14개(바깥 35 · 안 32) */
const SEAL_PATH = (() => {
  let d = '';
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = i % 2 ? 32 : 35;
    d += `${i ? 'L' : 'M'}${(36 + r * Math.cos(a)).toFixed(2)} ${(36 + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
})();

/**
 * 등급 도장 — 톱니 테두리 씰(옅게 칠 + 가는 테) 안에 등급 글자(2026-12-05 김민: 시안 6번 '인증 마크', 안쪽 고리 없이).
 * B+ 의 '+' 는 글자의 55% 크기로 위로 올린다 — 같은 크기면 대문자 옆에서 낮고 무거워 보였다.
 */
function GradeSeal({ letter, color }: { letter: string | null; color: string }) {
  const two = letter != null && letter.length > 1;
  const fs = two ? 26 : 30;
  return (
    <View style={s.seal}>
      <Svg width={72} height={72} viewBox="0 0 72 72" style={StyleSheet.absoluteFill}>
        <Path d={SEAL_PATH} fill={color} fillOpacity={0.16} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      </Svg>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <Text style={[TYPE.num, { fontSize: fs, lineHeight: fs * 1.15, fontWeight: '800', color }]}>{letter ? letter[0] : '–'}</Text>
        {two ? <Text style={[TYPE.num, { fontSize: fs * 0.55, lineHeight: fs * 0.7, fontWeight: '800', color, marginTop: 1 }]}>{letter.slice(1)}</Text> : null}
      </View>
    </View>
  );
}

/**
 * 맨 위 한 장 — 등급 고리 · 총평 한 줄 · 여섯 칸 띠. 점수는 보이지 않는다(2026-12-04 김민). 누르지 않는 카드 — 자세한 건 밑 타일.
 * 판정한 동작이 적으면 등급 없이 그 사실과 촬영 안내.
 */
export function GradeCard({ c, report }: { c: Palette; report: PitchReport }) {
  const g = reportGrade(report);
  const col = g.tone === 'good' ? c.ok : g.tone === 'mid' ? c.link : g.tone === 'low' ? c.warn : c.lineStrong;
  return (
    <View style={[s.card, { backgroundColor: c.card, boxShadow: c.floatHero, gap: 14 }]}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
        accessible
        accessibilityLabel={g.letter ? `종합 등급 ${g.letter}. ${g.line}` : `종합 등급 없음. ${g.line}`}
      >
        <GradeSeal letter={g.letter} color={g.letter ? col : c.muted} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[TYPE.sub, { color: c.muted }]}>종합 등급</Text>
          <Text style={[TYPE.section, { color: c.ink, lineHeight: 26 }]}>{g.line}</Text>
        </View>
      </View>
      {g.letter ? (
        <View style={s.segs} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {report.items.map((i) => (
            <View key={i.element} style={[s.seg, segStyle(c, i.status)]} />
          ))}
        </View>
      ) : (
        <Pressable onPress={() => router.push('/lab/guide?s=frame' as Href)} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>촬영 방법 보기 ›</Text>
        </Pressable>
      )}
    </View>
  );
}

/* ───────────────────────────── 동작 여섯 타일 ───────────────────────────── */

/** 3×2 타일 — 이름 · 내 숫자 · 상태. 누르면 그 동작의 정보 창(onOpen). 값이 없으면 0 이 아니라 '–' */
export function ElementTiles({ c, report, onOpen }: { c: Palette; report: PitchReport; onOpen: (item: PitchReport['items'][number]) => void }) {
  if (report.items.length === 0) return null;
  return (
    <View style={s.tiles}>
      {report.items.map((it) => {
        const bad = it.status === 'improve' || it.status === 'edge';
        return (
          <Pressable
            key={it.element}
            accessibilityRole="button"
            accessibilityLabel={`${focusLabel(it.element)}, ${it.value ?? '측정값 없음'}, ${REPORT_STATUS_TEXT[it.status]}`}
            onPress={() => {
              void Haptics.selectionAsync();
              onOpen(it);
            }}
            style={({ pressed }) => [
              s.tile,
              { backgroundColor: bad ? c.warnBg : c.card, boxShadow: bad ? `0 0 0 1px ${c.warnLine}` : c.float, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text numberOfLines={1} style={[TYPE.sub, { color: c.muted }]}>
              {focusLabel(it.element)}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[TYPE.num, { fontSize: 22, color: it.value != null ? c.ink : c.lineStrong }]}>
              {it.value ?? '–'}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Dot c={c} status={it.status} />
              <Text numberOfLines={1} style={[TYPE.sub, { color: toneOf(c, it.status), fontWeight: '600', flexShrink: 1 }]}>
                {REPORT_STATUS_TEXT[it.status]}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ───────────────────────────── 처방 ───────────────────────────── */

type RxDrill = ElementRx['weeks'][number]['drills'][number] & { stage: string; element: string };

/** 요소의 드릴 — 단계 차례(기초 → 연결 → 통합), 같은 이름은 한 번 */
function drillsOf(rx: ElementRx) {
  const all = rx.weeks.flatMap((w) => w.drills.map((d) => ({ ...d, stage: w.stage, element: rx.element })));
  return all.filter((d, n) => all.findIndex((x) => (x.guideId ?? x.title) === (d.guideId ?? d.title)) === n);
}

/** 추천 훈련 한 요소(펼친 카드) — 느낌 신호 한 줄 · 드릴(누르면 그 자리에 창) · 이 요소로 드릴 찾기 */
function RxBlock({
  c,
  rx,
  drills,
  find,
  onDrill,
}: {
  c: Palette;
  rx: ElementRx;
  drills: RxDrill[];
  find: (() => void) | null;
  onDrill: (d: RxDrill) => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={s.row}>
        <Text style={[TYPE.section, { color: c.ink }]}>{focusLabel(rx.element)}</Text>
        <StatusTag c={c} status={rx.level === 'improve' ? 'improve' : 'edge'} />
      </View>
      <Text style={[TYPE.reading, { color: c.ink, fontWeight: '600' }]}>“{rx.cue}”</Text>
      {drills.map((d) => (
        <Pressable
          key={d.guideId ?? d.title}
          accessibilityRole="button"
          accessibilityLabel={`${d.title}, ${d.stage}, ${d.tool ? d.tool + ', ' : ''}드릴 보기`}
          onPress={() => {
            void Haptics.selectionAsync();
            onDrill(d);
          }}
          style={({ pressed }) => [s.drill, { borderTopColor: c.line, opacity: pressed ? 0.7 : 1 }]}
        >
          {d.thumbUrl ? (
            <Image source={{ uri: d.thumbUrl }} style={[s.thumb, { backgroundColor: c.chip }]} contentFit="cover" />
          ) : (
            <View style={[s.thumb, { backgroundColor: c.chip }]} />
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[TYPE.card, { color: c.ink }]}>{d.title}</Text>
            <Text style={[TYPE.sub, { color: c.muted }]}>{[d.stage, d.tool].filter(Boolean).join(' · ')}</Text>
          </View>
          <Text style={[s.chev, { color: c.muted }]}>›</Text>
        </Pressable>
      ))}
      {find ? (
        <Pressable onPress={find} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
          <Text style={[TYPE.sub, { color: c.link, fontWeight: '600' }]}>투구 드릴에서 ‘{focusLabel(rx.element)}’ 드릴 더 찾기 ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** 개선 드릴 카드 단추가 갈 곳(앱) — 무엇을 할지는 lib/pitch-3d/v2/report.ts rxAction(웹과 같은 판단). 메카닉은 앱 화면(training-mechanics) */
function goRx(kind: ReturnType<typeof rxAction>['kind'], elementKey: string) {
  if (kind === 'progress') return pushOpen('/training-mechanics' as Href);
  if (kind === 'retake') return pushOpen('/lab/new' as Href);
  const href = `/training?view=mechanics&tab=elements&el=${elementKey}`;
  if (!canOpen(href)) return noticeLocked();
  leaveTo(href);
}

/** 처방이 없을 때 이어 갈 길(앱) — 촬영 안내는 앱 화면, 요소 설명은 요소별 드릴과 같은 곳(goRx 'drills') */
function goStep(st: ReportNextStep) {
  if (st.kind === 'guide') return pushOpen('/lab/guide?s=frame' as Href);
  const href = `/training?view=mechanics&tab=elements&el=${st.elementKey}`;
  if (!canOpen(href)) return noticeLocked();
  leaveTo(href);
}

/**
 * 드릴 칸 — 먼저 고칠 요소는 펼친 카드, 다음 요소는 한 줄(누르면 그 요소를 편다). openElement 를 주면 그 요소부터 편다(동작 창의 '처방 드릴 보기').
 * 출시 전 베타에도 훈련으로 가는 길은 그대로 보인다 — 잠겼으면 누를 때 안내만(2026-11-01 금윤호: "문이 잠긴 것처럼").
 */
export function RxCard({
  c,
  report,
  mine,
  focus,
  resultId,
  openElement = null,
}: {
  c: Palette;
  report: PitchReport;
  mine: boolean;
  focus: FocusProgress;
  /** 이 결과 화면의 번호 — 투구 드릴에서 찾은 뒤 같은 결과로 돌아온다 */
  resultId: string;
  openElement?: string | null;
}) {
  const [open, setOpen] = useState(() => report.rx.find((r) => r.element === openElement)?.element ?? report.rx[0]?.element ?? null);
  const [drill, setDrill] = useState<RxDrill | null>(null);
  if (report.criteria !== REPORT_CRITERIA || report.rx.length === 0) {
    const steps = report.criteria === REPORT_CRITERIA && report.coverage ? nextStepsOf(report) : [];
    const judged = report.items.some((i) => i.status === 'improve' || i.status === 'edge' || i.status === 'fair' || i.status === 'good');
    return (
      <View style={[s.card, { backgroundColor: c.card, boxShadow: c.float, gap: 10 }]}>
        <Text style={[TYPE.body, { color: c.ink }]}>{prescriptionMessage(report)}</Text>
        {steps.map((st) => (
          <Pressable
            key={st.kind}
            onPress={() => {
              void Haptics.selectionAsync();
              goStep(st);
            }}
            accessibilityRole="link"
            style={({ pressed }) => [s.step, { backgroundColor: c.page, opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.buttonCompact, { color: c.ink }]}>{st.label}</Text>
              <Text style={[TYPE.sub, { color: c.muted }]}>{st.note}</Text>
            </View>
            <Text style={[s.chev, { color: c.muted }]}>›</Text>
          </Pressable>
        ))}
        {/* 판정 어려움(평가한 요소가 하나도 없음) — 측정 · 처방을 만들지 않고 다시 찍을 길만 */}
        {!judged ? (
          <>
            {!steps.some((st) => st.kind === 'guide') ? (
              <Pressable onPress={() => router.push('/lab/guide?s=frame' as Href)} accessibilityRole="link" style={({ pressed }) => [s.step, { backgroundColor: c.page, opacity: pressed ? 0.7 : 1 }]}>
                <Text style={[TYPE.buttonCompact, { color: c.ink, flex: 1 }]}>촬영 방법 보기</Text>
                <Text style={[s.chev, { color: c.muted }]}>›</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push('/lab/new' as Href)} accessibilityRole="button" style={({ pressed }) => [s.cta, { backgroundColor: c.action, opacity: pressed ? 0.85 : 1 }]}>
              <Text style={s.ctaText}>영상 다시 골라 분석</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    );
  }
  const main = report.rx[0];
  const cta = rxAction(mine, focus);
  return (
    <View style={{ gap: 10 }}>
      {report.rx.map((rx) =>
        rx.element === open ? (
          <View key={rx.element} style={[s.card, { backgroundColor: c.card, boxShadow: c.floatHero }]}>
            <RxBlock
              c={c}
              rx={rx}
              drills={drillsOf(rx).slice(0, 3).flatMap(({ videoOptions, ...d }) => [
                d,
                ...(videoOptions ?? []).map((v) => ({ ...v, stage: d.stage, element: d.element })),
              ])}
              onDrill={setDrill}
              find={() => {
                void Haptics.selectionAsync();
                pushOpen({ pathname: '/library/mechanics', params: { from: 'analysis', result: resultId, el: rx.element } });
              }}
            />
          </View>
        ) : (
          <Pressable
            key={rx.element}
            accessibilityRole="button"
            accessibilityState={{ expanded: false }}
            onPress={() => {
              void Haptics.selectionAsync();
              setOpen(rx.element);
            }}
            style={({ pressed }) => [s.fold, { backgroundColor: c.card, boxShadow: c.float, opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.card, { color: c.ink }]}>{focusLabel(rx.element)}</Text>
              <Text style={[TYPE.sub, { color: c.muted }]}>드릴 {drillsOf(rx).length}개</Text>
            </View>
            <StatusTag c={c} status={rx.level === 'improve' ? 'improve' : 'edge'} />
            <Text style={[s.chev, { color: c.muted }]}>›</Text>
          </Pressable>
        )
      )}
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          goRx(cta.kind, main.key);
        }}
        accessibilityRole="button"
        style={({ pressed }) => [s.cta, { backgroundColor: c.action, opacity: pressed ? 0.85 : 1, marginTop: 2 }]}
      >
        <Text style={s.ctaText}>{cta.label}</Text>
      </Pressable>
      <DrillSheet c={c} drill={drill} onClose={() => setDrill(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  card: { borderRadius: 20, padding: 16 },
  chev: { fontSize: 20, width: 12, textAlign: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  seal: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  segs: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 6, borderRadius: 3 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '30%', flexGrow: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 12, gap: 4 },
  cap: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  marker: { position: 'absolute', top: 1, width: 18, height: 18, marginLeft: -9, borderRadius: 9, borderWidth: 3 },
  drill: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  cta: { minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  ctaText: { ...TYPE.button, color: '#fff' },
});
