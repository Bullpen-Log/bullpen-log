'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { areaOfMuscle, type ArmcareAreaKey } from '@/lib/armcare/anatomy';
import type { MapSelection, MapStatus } from '@/app/(app)/training/muscle-map-3d';

/** 3D 는 이 화면에서만 받는다(웹 근육 설명 창과 같은 부품) */
const MuscleMap3D = dynamic(() => import('@/app/(app)/training/muscle-map-3d').then((m) => m.MuscleMap3D), { ssr: false });

/**
 * 앱 근육 설명 창과 3D 칸 사이의 말(앱 native/src/armcare/muscle-info.tsx 와 같은 모양) — 웹뷰 → 앱 postMessage JSON,
 * 앱 → 웹뷰 window.__musclePick(근육).
 *   - status: 그림 상태(ready · unavailable — WebGL 이 없으면 앱이 칸을 접는다)
 *   - pick: 3D 에서 누른 근육(앱이 그 근육 설명으로 바꾼다)
 */
type ToApp = { t: 'muscle'; kind: 'status'; status: MapStatus } | { t: 'muscle'; kind: 'pick'; muscle: string };
type Bridge = { ReactNativeWebView?: { postMessage(s: string): void }; __musclePick?: (name: string) => void };
const post = (msg: ToApp) => (window as unknown as Bridge).ReactNativeWebView?.postMessage(JSON.stringify(msg));

export function MuscleEmbed({ muscle, area, side, bg }: { muscle: string | null; area: ArmcareAreaKey | null; side: 'right' | 'left'; bg: string | null }) {
  /* 웹 근육 설명(armcare-info-body InfoGraphic)과 같은 고름 — 그 근육의 부위 · 근육 · 누른 갈래 */
  const [shownSide, setShownSide] = useState(side);
  const [pick, setPick] = useState<{ name: string | null; part: string | null }>({ name: muscle, part: null });
  const selection = useMemo<MapSelection>(
    () => ({ area: area ?? (pick.name ? (areaOfMuscle(pick.name)?.key ?? null) : null), muscle: pick.name, part: pick.part }),
    [pick, area]
  );

  useEffect(() => {
    const w = window as unknown as Bridge;
    w.__musclePick = (n) => setPick({ name: n, part: null });
    return () => {
      delete w.__musclePick;
    };
  }, []);

  return (
    /* data-safe-area: 앱 안 웹 화면이 몸에 주는 시계 · 홈 막대 여백(globals.css)을 뺀다 — 이 웹뷰는 창 가운데의 작은 칸이다 */
    <div data-safe-area className="h-dvh w-full" style={{ background: bg ?? 'transparent' }}>
      <style>{'html,body{background:transparent!important}'}</style>
      {/* 팔 고르기 — 앱 칩과 같은 색(싱커 앱은 네이비 고정) */}
      <div style={{ position: 'absolute', zIndex: 2, top: 8, left: 8, display: 'flex', gap: 4 }}>
        {(['right', 'left'] as const).map((value) => <button key={value} aria-pressed={shownSide === value} onClick={() => setShownSide(value)} style={{ minHeight: 44, padding: '8px 12px', borderRadius: 22, background: shownSide === value ? '#0070c9' : '#1e293b', color: shownSide === value ? 'white' : '#e8eef7', fontWeight: 600 }}>{value === 'right' ? '오른팔' : '왼팔'}</button>)}
      </div>
      <MuscleMap3D
        bare
        side={shownSide}
        selection={selection}
        onPick={(next) => {
          /* 부위만 고르거나 빈 곳을 누르면 그대로 — 창은 근육 하나의 설명이다 */
          if (next.muscle) {
            setPick({ name: next.muscle, part: next.part });
            post({ t: 'muscle', kind: 'pick', muscle: next.muscle });
          }
        }}
        onStatus={(status) => post({ t: 'muscle', kind: 'status', status })}
      />
    </div>
  );
}
