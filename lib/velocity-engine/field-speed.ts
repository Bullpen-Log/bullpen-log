/** Local Sinker early-flight trial. All image coordinates here are at a portrait 720x1280 scale.
 * The network seeds a search only. Its box size is never used as a measured diameter. */
import { diameter as net, overlap } from './field-weights.ts';

type Hit = { t: number; x: number; y: number; d: number; score: number };
type Frame = { t: number; seek: number };
type Crop = { cx: number; cy: number; half: number };
type Reader = {
  crops(wants: { seek: number; crops: Crop[] }[]): Promise<Map<number, Float32Array[]>>;
};
const HALF = 144,
  SIDE = 2 * HALF + 1;
type Disc = { x: number; y: number; d: number; q: number; error: number };
type Point = Disc & { t: number; shift: number; hand: number; support: number };
type Sample = (x: number, y: number) => number;
export type FieldSpeed = {
  kmh: number;
  frames: number;
  spanMs: number;
} & (
  | { version: '3.0.0-field.1'; spread: number }
  | { version: '3.0.0-research.23'; spread?: never }
);
const K = 0.006,
  BALL = 0.07315;
const asc = (a: number, b: number) => a - b;
function median(v: number[]) {
  if (!v.length) return NaN;
  const s = v.slice().sort(asc),
    i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const clamp = (a: number, l: number, h: number) => Math.min(h, Math.max(l, a));
function directions(n: number) {
  return Array.from({ length: n }, (_, i) => [
    Math.cos((2 * Math.PI * i) / n),
    Math.sin((2 * Math.PI * i) / n),
  ]);
}
const rays = directions(40),
  handRays = directions(64);
function sampler(a: ArrayLike<number>, left: number, top: number): Sample {
  return (x, y) => {
    x = x * 1.5 - left;
    y = y * 1.5 - top;
    const u = Math.floor(x),
      v = Math.floor(y),
      i = SIDE * v + u,
      dx = x - u,
      dy = y - v;
    if (u < 0 || v < 0 || u >= SIDE - 1 || v >= SIDE - 1) return 0;
    return (
      16 +
      (219 / 255) *
        ((a[i] * (1 - dx) + a[i + 1] * dx) * (1 - dy) +
          (a[i + SIDE] * (1 - dx) + a[i + SIDE + 1] * dx) * dy)
    );
  };
}
function solve(rows: number[][]) {
  const a = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  for (const r of rows)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) a[i][j] += r[i] * r[j];
  for (let i = 0; i < 3; i++) {
    const k = a[i][i];
    if (Math.abs(k) < 1e-8) return null;
    for (let j = i; j < 4; j++) a[i][j] /= k;
    for (let h = 0; h < 3; h++)
      if (h !== i) {
        const c = a[h][i];
        for (let j = i; j < 4; j++) a[h][j] -= c * a[i][j];
      }
  }
  return [a[0][3], a[1][3], a[2][3]];
}

// Fit the first spatial harmonic of the 40 radial edge transitions and reject partial arcs.
function ring(s: Sample, x: number, y: number, d: number): Disc | null {
  const r = d / 2;
  if (!(r >= 3 && r <= 36 && x > 65 && x < 654 && y > 65 && y < 1214)) return null;
  let lines: number[][] = [];
  const start = r * 0.5,
    step = 1 / 6,
    end = r * 1.65 + 2 / 3,
    count = Math.ceil((end - start) / step);
  const profile = new Float64Array(count);
  for (const [u, v] of rays) {
    for (let i = 0; i < count; i++) {
      const z = start + i * step;
      profile[i] = s(x + u * z, y + v * z);
    }
    if (profile[0] + profile[1] + profile[2] < 435) continue;
    let best = 30,
      peak = -1;
    for (let i = 4; i < count - 4; i++) {
      const gradient =
        (profile[i - 4] - profile[i + 4]) / (1 + 2 * ((start + i * step - r) / r) ** 2);
      if (gradient > best) {
        best = gradient;
        peak = i;
      }
    }
    if (peak < 0) continue;
    let w = 0,
      sw = 0;
    for (let i = Math.max(4, peak - 6); i <= Math.min(count - 5, peak + 6); i++) {
      const g = Math.max(0, profile[i - 1] - profile[i + 1]);
      w += g;
      sw += g * (start + i * step);
    }
    if (w > 1) lines.push([u, v, 1, sw / w]);
  }
  let fit: number[] | null = null,
    err = 0;
  for (let iter = 0; iter < 3; iter++) {
    if (lines.length < 20) return null;
    fit = solve(lines);
    if (!fit) return null;
    const [a, b, c] = fit;
    const delta = lines.map(([u, v, , z]) => Math.abs(u * a + v * b + c - z));
    err = median(delta);
    lines = lines.filter((_, i) => delta[i] < Math.max(0.57, 2.8 * err));
  }
  if (
    !fit ||
    lines.length < 20 ||
    Math.hypot(fit[0], fit[1]) > 0.43 * r ||
    Math.abs(r - fit[2]) > 0.38 * r
  )
    return null;
  return { x: x + fit[0], y: y + fit[1], d: 2 * fit[2], q: lines.length, error: err };
}

function handScore(s: Sample, p: Disc) {
  const a = handRays.map(([u, v]) =>
    [0.2, 0.42, 0.62, 0.78, 0.88, 1.05, 1.15, 1.29, 1.4].map((z) =>
      s(p.x + (u * z * p.d) / 2, p.y + (v * z * p.d) / 2)
    )
  );
  const w = Math.max(100, a.flatMap((x) => x.slice(0, 4)).sort(asc)[217]);
  const inside = a.map((x) => avg(x.slice(1, 4)) / w),
    outside = a.map((x) => avg(x.slice(6)) / w);
  const edge = inside.map((x, i) => x - outside[i]),
    dip = inside.map((x) => 1 - x),
    features: number[] = [];
  for (const vec of [inside, outside, edge, a.map((x) => x[4] / w)]) {
    const m = avg(vec),
      sorted = vec.slice().sort(asc);
    features.push(Math.sqrt(avg(vec.map((x) => (x - m) ** 2))));
    for (const q of [0.1, 0.5, 0.9]) {
      const f = q * 63,
        j = Math.floor(f);
      features.push(sorted[j] + (sorted[j + 1] - sorted[j]) * (f - j));
    }
  }
  for (let n = 1; n <= 3; n++)
    for (const vec of [dip, outside]) {
      let x = 0,
        y = 0;
      for (let i = 0; i < 64; i++) {
        const [a, b] = handRays[(i * n) % 64];
        x += vec[i] * a;
        y += vec[i] * b;
      }
      features.push(Math.hypot(x, y) / 64);
    }
  features.push(
    outside.filter((x, i) => x > 0.48 && edge[i] < 0.3).length / 64,
    dip.filter((x, i) => x > 0.15 && outside[i] > 0.5).length / 64
  );
  let z = overlap.w[0];
  for (let i = 0; i < features.length; i++)
    z += overlap.w[i + 1] * clamp((features[i] - overlap.mu[i]) / overlap.sd[i], -4, 4);
  return 1 / (1 + Math.exp(-z));
}

function layer(x: number[], w: number[], bias: number[]) {
  const out = bias.slice();
  for (let j = 0; j < x.length; j++)
    for (let i = 0; i < out.length; i++) out[i] += x[j] * w[j * out.length + i];
  return out;
}
function shift(s: Sample, p: Disc) {
  const a = rays.map(([u, v]) =>
    Array.from({ length: 21 }, (_, i) => {
      const d = p.d / 2 + (i - 10) / 3;
      return s(p.x + u * d, p.y + v * d);
    })
  );
  const rows = a
    .map((v) => {
      const bg = avg(v.slice(-4)),
        contrast = avg(v.slice(0, 4)) - bg;
      return { v, bg, contrast };
    })
    .sort((a, b) => b.contrast - a.contrast)
    .slice(0, 28);
  const x: number[] = [];
  const levels = a[0].map((_, j) => a.map((v) => v[j]).sort(asc));
  for (const i of [6, 19, 33]) for (const col of levels) x.push(col[i] / 255);
  const norm = levels
    .slice(4, -4)
    .map((_, j) =>
      rows.map((r) => (r.v[j + 4] - r.bg) / Math.max(40, r.contrast)).sort(asc)
    );
  for (const i of [4, 13, 23]) for (const col of norm) x.push(col[i]);
  x.push(p.d / 40, 8 / p.d);
  const h = layer(
    x.map((v, i) => clamp((v - net.mu[i]) / net.sd[i], -4, 4)),
    net.W,
    net.b
  ).map(Math.tanh);
  const t = layer(h, net.V, net.c).map(Math.tanh);
  return clamp(layer(t, net.U, net.o)[0], -1.2, 1.6) / 1.5;
}

// Small connected components in a bounded window around the model prediction.
function locate(t: number, h: Hit, luma: Float32Array): Point | null {
  const x0 = Math.round(h.x * 1.5) - HALF,
    y0 = Math.round(h.y * 1.5) - HALF;
  const s = sampler(luma, x0, y0),
    cx = Math.round(h.x),
    cy = Math.round(h.y);
  if (cx < 65 || cx > 654 || cy < 65 || cy > 1214) return null;
  const side = 112,
    left = cx - 56,
    top = cy - 56,
    area = side * side,
    mask = new Uint8Array(area),
    stack = new Int32Array(area);
  const guesses: number[][] = [];
  for (const level of [145, 175, 202]) {
    for (let i = 0; i < area; i++)
      mask[i] = +(s(left + (i % side), top + Math.floor(i / side)) >= level);
    for (let i = 0; i < area; i++) {
      if (!mask[i]) continue;
      let n = 1,
        j = 0,
        sx = 0,
        sy = 0,
        l = side,
        r = 0,
        t = side,
        b = 0;
      mask[i] = 0;
      stack[0] = i;
      while (j < n) {
        const k = stack[j++],
          x = k % side,
          y = Math.floor(k / side);
        sx += x;
        sy += y;
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
        if (x > 0 && mask[k - 1]) {
          mask[k - 1] = 0;
          stack[n++] = k - 1;
        }
        if (x < side - 1 && mask[k + 1]) {
          mask[k + 1] = 0;
          stack[n++] = k + 1;
        }
        if (y > 0 && mask[k - side]) {
          mask[k - side] = 0;
          stack[n++] = k - side;
        }
        if (y < side - 1 && mask[k + side]) {
          mask[k + side] = 0;
          stack[n++] = k + side;
        }
      }
      const w = r - l + 1,
        height = b - t + 1;
      if (
        n < 25 ||
        l === 0 ||
        r === side - 1 ||
        t === 0 ||
        b === side - 1 ||
        Math.min(w, height) < 0.55 * Math.max(w, height) ||
        n < 0.46 * w * height
      )
        continue;
      const x = left + sx / n,
        y = top + sy / n,
        d = 2 * Math.sqrt(n / Math.PI);
      if (
        d < 0.4 * h.d ||
        d > 1.85 * h.d ||
        Math.hypot(x - cx, y - cy) > Math.max(12, h.d * 0.7)
      )
        continue;
      guesses.push([x, y, d]);
    }
  }
  guesses.push([h.x, h.y, h.d], [h.x, h.y, 0.8 * h.d]);
  let best: Disc | null = null,
    score = -Infinity;
  for (const [x, y, d] of guesses.slice(0, 10)) {
    const a = ring(s, x, y, d);
    if (!a) continue;
    const p = ring(s, a.x, a.y, a.d) ?? a;
    if (p.q < 22 || p.error > 0.55 || p.d < 7 || p.d > 55) continue;
    const rank =
      p.q -
      12 * p.error -
      1.5 * Math.hypot(p.x - h.x, p.y - h.y) -
      6 * Math.abs(Math.log(p.d / h.d));
    if (rank > score) {
      score = rank;
      best = p;
    }
  }
  if (!best) return null;
  return {
    ...best,
    t,
    shift: shift(s, best),
    hand: handScore(s, best),
    support: h.score,
  };
}

function hint(t: number, hits: Hit[]): Hit | null {
  const near = hits
    .filter((h) => Math.abs(h.t - t) < 0.075)
    .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t));
  if (!near.length) return null;
  const a = near[0];
  if (Math.abs(t - a.t) < 0.008) return a;
  const b = near.find(
    (h) =>
      (h.t - t) * (a.t - t) < 0 &&
      Math.hypot(h.x - a.x, h.y - a.y) < Math.max(38, 2.5 * a.d)
  );
  if (!b) return Math.abs(t - a.t) < 0.028 ? a : null;
  const q = (t - a.t) / (b.t - a.t);
  return {
    t,
    x: a.x + q * (b.x - a.x),
    y: a.y + q * (b.y - a.y),
    d: a.d + q * (b.d - a.d),
    score: 0,
  };
}

function linked(pts: Point[]) {
  const paths: Point[][] = [];
  let best: Point[] = [];
  for (const p of pts) {
    let chain: Point[] = p.d >= 15 ? [p] : [];
    for (const a of paths) {
      if (!a.length || a.length + 1 <= chain.length) continue;
      const last = a[a.length - 1],
        dt = p.t - last.t;
      if (
        dt <= 0.005 ||
        dt > 0.075 ||
        p.t - a[0].t > 0.36 ||
        p.d > last.d * 1.12 ||
        p.d < last.d * 0.36
      )
        continue;
      if (Math.hypot(p.x - last.x, p.y - last.y) > 2 * last.d * dt * 60 + 5) continue;
      if (a.length >= 2) {
        const pre = a[a.length - 2],
          q = ((dt / (last.t - pre.t)) * p.d) / pre.d;
        if (
          Math.hypot(
            p.x - last.x - (last.x - pre.x) * q,
            p.y - last.y - (last.y - pre.y) * q
          ) > Math.max(7, 0.55 * p.d + dt * 50)
        )
          continue;
      }
      chain = [...a, p];
    }
    paths.push(chain);
    if (chain.length > best.length) best = chain;
  }
  while (best.length && best[0].hand >= 0.5) best = best.slice(1);
  return best;
}

function fit(rows: Point[], f: number, cut: number) {
  const a = rows.filter((p) => p.d >= cut && p.q >= 24);
  if (a.length < 7 || a[a.length - 1].t - a[0].t < 0.12) return null;
  const t = a.map((p) => p.t - a[0].t);
  const d = a.map(
    (p) =>
      p.d + median(rows.filter((q) => Math.abs(q.t - p.t) <= 0.034).map((q) => q.shift))
  );
  const h = a.map(
    (p, i) =>
      Math.expm1(
        (K * f * BALL * (1 + (0.25 * ((p.x - 360) ** 2 + (p.y - 640) ** 2)) / f ** 2)) /
          d[i]
      ) / K
  );
  const slopes: number[] = [];
  for (let i = 0; i < t.length; i++)
    for (let j = 0; j < i; j++)
      if (t[i] - t[j] > 0.08) slopes.push((h[i] - h[j]) / (t[i] - t[j]));
  let v = median(slopes),
    b = median(t.map((z, i) => h[i] - v * z));
  for (let iter = 0; iter < 7; iter++) {
    let s = 0,
      x = 0,
      y = 0,
      xx = 0,
      xy = 0;
    for (let i = 0; i < t.length; i++) {
      const err = ((h[i] - v * t[i] - b) * d[i] ** 2) / (f * BALL);
      const w = d[i] ** 4 / (1 + (err / 0.4) ** 2);
      s += w;
      x += w * t[i];
      y += w * h[i];
      xx += w * t[i] * t[i];
      xy += w * t[i] * h[i];
    }
    v = (s * xy - x * y) / (s * xx - x * x);
    b = (y - v * x) / s;
  }
  const good = t.filter(
    (z, i) => Math.abs(((h[i] - v * z - b) * d[i] ** 2) / (f * BALL)) < 0.7
  );
  if (good.length < 7 || !(b > 1 && b < 9 && v > 10 && v < 55)) return null;
  const span = good[good.length - 1] - good[0];
  if (span < 0.12) return null;
  return { kmh: v * 3.6 * Math.exp(-K), frames: good.length, span };
}

export async function earlySpeed(
  dec: Reader,
  frames: Frame[],
  hits: Hit[],
  focal: number,
  seed: number,
  sourceW = 1080
): Promise<FieldSpeed | null> {
  if (
    !(focal >= 900 && focal <= 2600 && Number.isFinite(seed)) ||
    frames.length < 10 ||
    hits.length > 400
  )
    return null;
  const points: Point[] = [];
  // 4K at 1x has a wider field. Use the central 1080x1920 pixels at native sampling.
  if (sourceW !== 1080 && sourceW !== 2160) return null;
  const wide = sourceW === 2160;
  if (wide)
    hits = hits.map((h) => ({ ...h, x: h.x * 2 - 0.5, y: h.y * 2 - 0.5, d: h.d * 2 }));
  // Motion triggers can precede the first visible disc by several hundred ms.
  const ordered = hits
    .filter(
      (h) =>
        h.score >= 0.16 &&
        h.t >= seed - 0.24 &&
        h.t <= seed + 0.85 &&
        h.d > 0.007 &&
        h.d < 0.1
    )
    .sort((a, b) => a.t - b.t);
  const anchor = ordered.find(
    (a) =>
      a.d * 720 >= 16 &&
      ordered.filter(
        (b) =>
          b.t > a.t &&
          b.t - a.t < 0.25 &&
          b.d < a.d * 1.12 &&
          Math.hypot((b.x - a.x) * 720, (b.y - a.y) * 1280) <
            Math.max(70, 5 * a.d * 720)
      ).length >= 3
  );
  if (anchor) seed = anchor.t;
  const netHits = hits
    .filter(
      (h) =>
        h.score >= 0.13 &&
        h.t >= seed - 0.18 &&
        h.t <= seed + 0.48 &&
        h.d > 0.007 &&
        h.d < 0.1
    )
    .map((h) => ({ ...h, x: h.x * 720, y: h.y * 1280, d: h.d * 720 }));
  if (netHits.length < 3) return null;
  let previous = -Infinity;
  const wants: { t: number; seek: number; h: Hit; crops: Crop[] }[] = [];
  for (const frame of frames) {
    if (
      !Number.isFinite(frame.t) ||
      frame.t <= previous ||
      !Number.isFinite(frame.seek)
    )
      return null;
    previous = frame.t;
    if (frame.t < seed - 0.13 || frame.t > seed + 0.5) continue;
    const h = hint(frame.t, netHits);
    if (!h) continue;
    if (![h.x, h.y, h.d].every(Number.isFinite)) continue;
    wants.push({
      t: frame.t,
      seek: frame.seek,
      h,
      crops: [
        {
          cx: h.x * 1.5 + (wide ? 540 : 0),
          cy: h.y * 1.5 + (wide ? 960 : 0),
          half: HALF,
        },
      ],
    });
    if (wants.length > 42) return null;
  }
  if (wants.length < 10) return null;
  const images = await dec.crops(wants);
  for (const w of wants) {
    const luma = images.get(w.seek)?.[0];
    if (!luma || luma.length !== SIDE * SIDE) continue;
    const p = locate(w.t, w.h, luma);
    if (p) points.push(p);
  }
  const path = linked(points);
  if (path.length < 10 || path.filter((p) => p.support >= 0.2).length < 3) return null;
  const a = fit(path, focal, 8);
  if (!a || a.span < 0.16 || a.frames < 9) return null;
  const tests = [
    a,
    fit(path, focal, 10),
    fit(path, focal, 12),
    fit(path.slice(1), focal, 8),
    fit(path.slice(0, -1), focal, 8),
  ];
  const values = tests.flatMap((r) => (r ? [r.kmh] : []));
  const spread = Math.max(...values) - Math.min(...values);
  const kmh = median(values);
  if (values.length < 3 || spread > 7 || !(kmh >= 45 && kmh <= 180)) return null;
  return {
    kmh: Math.round(kmh * 10) / 10,
    frames: a.frames,
    spanMs: Math.round(1000 * a.span),
    spread: Math.round(spread * 10) / 10,
    version: '3.0.0-field.1',
  };
}
