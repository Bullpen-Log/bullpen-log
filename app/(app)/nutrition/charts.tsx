'use client';


import Link from 'next/link';

import type { DaySummary } from '@/lib/nutrition/load';

import { kcalText } from '@/lib/nutrition/meta';

import { EASE } from './shared';

/**
 * 영양 탭의 작은 그래프 둘 — 7일 칼로리, 8주 체중.
 *
 * 그림을 그리는 라이브러리(chart.js)를 쓰지 않는다. 막대 일곱 개와 선 하나라
 * 직접 그리는 편이 가볍고, 무엇보다 앱의 색·글꼴과 어긋나지 않는다.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const weekday = (date: string) =>
  WEEKDAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()];

/** 막대 = 먹은 칼로리, 가로 점선 = 그날 목표. 막대를 누르면 그날로 간다. */
export function WeekChart({
  week,
  selected,
}: {
  week: DaySummary[];
  selected: string;
}) {
  const max = Math.max(1, ...week.map((d) => Math.max(d.kcal, d.target)));
  const logged = week.filter((d) => d.kcal > 0);
  const avg = (key: 'kcal' | 'protein') =>
    logged.length
      ? Math.round(logged.reduce((s, d) => s + d[key], 0) / logged.length)
      : 0;

  return (
    <div className="space-y-2">
      {/* 세로가 낮은 PC(노트북)에서는 막대를 낮춘다 — 영양 탭이 한 화면에 들어오게 */}
      <div className="flex h-20 items-end gap-1.5 desk-low:h-14">
        {week.map((d) => {
          const sel = d.date === selected;
          const over = d.kcal > d.target;
          return (
            <Link
              key={d.date}
              href={`/nutrition?date=${d.date}`}
              scroll={false}
              data-nav="none"
              aria-label={`${d.date}, ${kcalText(d.kcal)}kcal 먹음, 목표 ${kcalText(d.target)}kcal`}
              className="group relative flex h-full flex-1 items-end rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky"
            >
              <span
                className={`block w-full rounded-t-md motion-safe:transition-[height,background-color] duration-500 ${EASE} ${
                  sel
                    ? over
                      ? 'bg-warn'
                      : 'bg-sky'
                    : 'bg-sky/30 group-hover:bg-sky/50'
                }`}
                style={{ height: `${(d.kcal / max) * 100}%` }}
              />
              {/* 그날 목표 — 막대보다 조금 넓은 짧은 실선(건강 · 피트니스 앱의 목표 표시처럼, 2026-10-04 김민 '앱 느낌').
                  예전 점선은 막대마다 끊긴 점들이라 지저분했다 */}
              <span
                aria-hidden
                className="absolute -inset-x-0.5 h-0.5 translate-y-1/2 rounded-full bg-ink/35"
                style={{ bottom: `${(d.target / max) * 100}%` }}
              />
            </Link>
          );
        })}
      </div>
      <div className="flex gap-1.5">
        {week.map((d) => (
          <span
            key={d.date}
            className={`flex-1 text-center text-caption ${
              d.date === selected ? 'font-semibold text-ink' : 'text-muted'
            }`}
          >
            {weekday(d.date)}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted tabular-nums">
        {logged.length === 0
          ? '아직 이번 주 기록이 없어요.'
          : `기록한 ${logged.length}일 평균 ${kcalText(avg('kcal'))}kcal · 단백질 ${avg('protein')}g`}
      </p>
    </div>
  );
}
