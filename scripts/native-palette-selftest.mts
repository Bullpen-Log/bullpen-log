/**
 * 앱 색(native/src/lib/design-tokens.ts) 글자 대비 시험. 실행: npm run native-palette:test
 * 2026-10-27 HIG 검토: 글자는 바탕 · 카드 · 칩 위 4.5:1(accessibility.md › Vision), '대비 높이기' 팔레트는 보통보다 낮아지지 않게.
 * 채움색 sky · action 은 글자로 쓰지 않으니(글자는 link) 견주지 않는다 — 대신 흰 글자를 얹은 대비만 본다.
 */
import assert from 'node:assert/strict';
import { calendarCellColors, calendarLabelColor } from '~/shell/calendar-colors';
import { homeCardLightStrength, PALETTES, PALETTES_HIGH_CONTRAST, type Palette } from '~/lib/design-tokens';

const lum = (hex: string) =>
  [0, 2, 4]
    .map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT = ['ink', 'muted', 'link', 'danger', 'ok'] as const;
const SURFACES = ['page', 'card', 'chip'] as const;
function litCard(p: Palette) {
  const alpha = homeCardLightStrength(p);
  const channels = [1, 3, 5].map(start => {
    const channel = (hex: string) => parseInt(hex.slice(start, start + 2), 16);
    return Math.round(channel(p.link) * alpha + channel(p.card) * (1 - alpha)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}
const pairs = (p: Palette): [string, number][] => [
  ...TEXT.flatMap((t) => SURFACES.map((s) => [`${t}/${s}`, ratio(p[t], p[s])] as [string, number])),
  ['warn/warnBg', ratio(p.warn, p.warnBg)],
  ['skyStrong/skyTint', ratio(p.skyStrong, p.skyTint)],
  ['onAction/action', ratio(p.onAction, p.action)],
  ...(['ink', 'muted', 'link'] as const).map((t): [string, number] => [`${t}/litCard`, ratio(p[t], litCard(p))]),
];

let n = 0;
for (const theme of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
  const base = new Map(pairs(PALETTES[theme]));
  for (const [k, v] of base) {
    assert.ok(v >= 4.5, `${theme} ${k} ${v.toFixed(2)} < 4.5`);
    n++;
  }
  for (const [k, v] of pairs(PALETTES_HIGH_CONTRAST[theme])) {
    assert.ok(v >= 4.5 && v >= base.get(k)! - 0.01, `${theme} 대비 높이기 ${k} ${v.toFixed(2)} (보통 ${base.get(k)!.toFixed(2)})`);
    n++;
  }
}
let calendarMinimum = Infinity;
const calendarTones = ['normal', 'blue', 'red'] as const;
for (const [Mode, palettes] of [['default', PALETTES], ['high contrast', PALETTES_HIGH_CONTRAST]] as const) {
  for (const [theme, palette] of Object.entries(palettes)) {
    const verify = (name: string, color: string, background: string, minimum = 4.5) => {
      const value = ratio(color, background);
      assert.ok(value >= minimum, `${Mode} ${theme}: calendar ${name} ${value.toFixed(2)} < ${minimum}`);
      if (minimum === 4.5) calendarMinimum = Math.min(calendarMinimum, value);
      n++;
    };
    verify('today button', palette.link, palette.skyTint);
    for (const tone of calendarTones) {
      verify('column label', calendarLabelColor(palette, tone), palette.card);
      for (const selected of [false, true]) {
        for (const marked of [false, true]) {
          for (const today of [false, true]) {
            for (const future of today ? [false] : [false, true]) {
              const cell = calendarCellColors(palette, tone, { selected, marked, today, future });
              verify('date number', cell.number, cell.background);
              verify('weekday', cell.weekday, cell.background);
              if (marked) verify('record check', cell.marker, cell.background, 3);
              if (today) verify('today mark', cell.todayMark, cell.background, 3);
            }
          }
        }
      }
    }
    const plain = calendarCellColors(palette, 'normal', { selected: false, marked: false, today: false, future: false });
    const today = calendarCellColors(palette, 'normal', { selected: false, marked: false, today: true, future: false });
    const selected = calendarCellColors(palette, 'normal', { selected: true, marked: false, today: false, future: false });
    const marked = calendarCellColors(palette, 'normal', { selected: false, marked: true, today: false, future: false });
    assert.equal(today.background, plain.background, '오늘은 밑줄로 구분');
    assert.equal(plain.todayMark, 'transparent', '오늘이 아니면 밑줄 없음');
    assert.notEqual(today.todayMark, 'transparent', '오늘 밑줄');
    assert.equal(marked.background, plain.background, '기록 있는 날은 점만, 칠하지 않음');
    assert.equal(plain.background, palette.page, '달력은 화면 바탕 위에');
    assert.notEqual(selected.background, plain.background, '선택 날짜는 채움으로 구분');
  }
}
console.log(`앱 색·캘린더 대비 ${n}개 통과 · 캘린더 글자 최저 ${calendarMinimum.toFixed(2)}:1`);
