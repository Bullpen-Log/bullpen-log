// A lack of visible seams or a blurry contour is not evidence against a pitch.
// Veto only a moving, shrinking object that repeatedly has four straight sides.
type Hit = { t: number; x: number; y: number; d: number; score: number };
type Box = { t: number; x: number; y: number; size: number };
type Read = (x: number, y: number) => number;

function rectangle(read: Read, h: Hit): Box | null {
  const x = Math.round(h.x * 1080), y = Math.round(h.y * 1920);
  const radius = Math.min(128, Math.ceil(h.d * 1080));
  if (radius < 16 || x < radius || y < radius || x + radius >= 1080 || y + radius >= 1920) return null;
  const center = read(x, y);
  const bg = Math.max(read(x - radius, y), read(x + radius, y), read(x, y - radius), read(x, y + radius));
  if (center - bg < 45) return null;
  const threshold = (center + bg) / 2;
  const edge = (dx: number, dy: number) => {
    let n = 1;
    while (n < radius && read(x + n * dx, y + n * dy) > threshold) n++;
    return n;
  };
  const left = x - edge(-1, 0), right = x + edge(1, 0);
  const top = y - edge(0, -1), bottom = y + edge(0, 1);
  const w = right - left - 1, height = bottom - top - 1;
  if (Math.min(w, height) < 16 || Math.max(w, height) > radius * 1.5) return null;
  // A disk or motion-blurred ellipse loses the corners. At each corner both
  // adjacent edges must still be present at the same position as at the center.
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const a = dx === -1 ? left : right, b = dy === -1 ? top : bottom;
    const insideX = a - 2 * dx, insideY = b - 2 * dy;
    if (read(insideX, insideY) <= threshold || read(a, insideY) > threshold || read(insideX, b) > threshold) return null;
  }
  return { t: h.t, x: (left + right) / 2, y: (top + bottom) / 2, size: Math.sqrt(w * height) };
}

export class ShapeCheck {
  private boxes: Box[] = [];
  rejected = false;

  constructor(private hits: Hit[], private event: number) {}

  observe(t: number, buf: Uint8Array, offset: number, stride: number, rot: number) {
    if (this.rejected || t < this.event - 0.15 || t > this.event + 0.55) return;
    const h = this.hits.find(p => Math.abs(p.t - t) < 0.004 && p.score >= 0.2 && p.d > 0 && p.d < 0.2);
    if (!h) return;
    const read: Read = (x, y) => {
      if (rot === 90) return buf[offset + (1079 - x) * stride + y];
      if (rot === 180) return buf[offset + (1919 - y) * stride + 1079 - x];
      if (rot === 270) return buf[offset + x * stride + 1919 - y];
      return buf[offset + y * stride + x];
    };
    const box = rectangle(read, h);
    if (!box) return;
    this.boxes = this.boxes.filter(b => t - b.t <= 0.25);
    const prev = this.boxes.at(-1);
    if (prev && (t <= prev.t || t - prev.t > 0.085 || box.size > prev.size * 1.1)) this.boxes = [];
    this.boxes.push(box);
    const first = this.boxes[0];
    if (this.boxes.length >= 3 && box.size < first.size * 0.85 &&
        Math.hypot(box.x - first.x, box.y - first.y) > first.size * 0.6) this.rejected = true;
  }
}
