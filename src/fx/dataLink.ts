import type { Rect } from '../layout/layoutEngine';
import type { WindowState } from '../types/console';

// Imperative overlay renderer (same idea as soundEngine): data streams that leave the shell when a
// command runs and hit the popups it drives, plus zoom frames between windows and the dock.
// The rAF loop only exists while something is in flight.

type Accent = WindowState['accent'];
type Pt = { x: number; y: number };

const RGB: Record<Accent, string> = {
  cyan: '0, 240, 255',
  amber: '255, 176, 32',
  crimson: '255, 42, 75',
  emerald: '0, 255, 136',
};

export interface LinkTarget {
  rect: Rect;
  accent: Accent;
  title: string;
  /** The window is not on screen yet: draw a lock-on frame where it is going to open */
  isNew: boolean;
}

const SAMPLES = 56;
const TAIL_MS = 460;
const ZOOM_MS = 230;

interface Link extends LinkTarget {
  t0: number;
  travel: number;
  path: Pt[];
  words: string[];
}

interface Zoom {
  t0: number;
  from: Rect;
  to: Rect;
  accent: Accent;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Cubic from the prompt to the target's title bar, resampled so equal steps are equal distances */
function buildPath(from: Pt, to: Pt, spread: number): Pt[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const sideways = Math.abs(dx) > Math.abs(dy) * 0.8;
  const c1 = sideways ? { x: from.x + dx * 0.42, y: from.y + spread } : { x: from.x + spread, y: from.y + dy * 0.42 };
  const c2 = sideways ? { x: to.x - dx * 0.38, y: to.y + spread * 0.4 } : { x: to.x + spread * 0.4, y: to.y - dy * 0.38 };
  const raw: Pt[] = [];
  const len: number[] = [0];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const m = 1 - t;
    raw.push({
      x: m * m * m * from.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * to.x,
      y: m * m * m * from.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * to.y,
    });
    if (i > 0) len.push(len[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  }
  const total = len[90] || 1;
  const out: Pt[] = [];
  let j = 1;
  for (let i = 0; i <= SAMPLES; i++) {
    const want = (i / SAMPLES) * total;
    while (j < 90 && len[j] < want) j++;
    const f = (want - len[j - 1]) / (len[j] - len[j - 1] || 1);
    out.push({
      x: raw[j - 1].x + (raw[j].x - raw[j - 1].x) * f,
      y: raw[j - 1].y + (raw[j].y - raw[j - 1].y) * f,
    });
  }
  return out;
}

/** Position plus unit normal at u in 0..1 */
function at(path: Pt[], u: number): { x: number; y: number; nx: number; ny: number } {
  const f = clamp01(u) * SAMPLES;
  const i = Math.min(SAMPLES - 1, Math.floor(f));
  const a = path[i];
  const b = path[i + 1];
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return {
    x: a.x + (b.x - a.x) * (f - i),
    y: a.y + (b.y - a.y) * (f - i),
    nx: -(b.y - a.y) / d,
    ny: (b.x - a.x) / d,
  };
}

class DataLinkRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private links: Link[] = [];
  private zooms: Zoom[] = [];
  private raf = 0;

  attach(canvas: HTMLCanvasElement | null) {
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d') ?? null;
    if (!canvas) this.clear();
  }

  clear() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.links = [];
    this.zooms = [];
    if (this.canvas) this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** `payload` is the command that was just executed: its own words are what flies across */
  launch(from: Pt, targets: LinkTarget[], payload: string, travel: number) {
    if (!this.ctx || this.reduced()) return;
    const words = payload.split(/\s+/).filter((w) => w.length > 1).map((w) => w.slice(0, 16));
    const t0 = performance.now();
    targets.forEach((target, i) => {
      const to = { x: target.rect.x + 17, y: target.rect.y + 16 };
      const spread = (i - (targets.length - 1) / 2) * 46 + (to.y < from.y ? -34 : 34);
      this.links.push({
        ...target,
        t0: t0 + i * 24,
        travel: travel - i * 24,
        path: buildPath(from, to, spread),
        words: words.filter((_, w) => w % targets.length === i % Math.max(1, words.length)).slice(0, 7),
      });
    });
    this.start();
  }

  /** Classic zoom rectangles, so the eye can follow a window into the dock and back */
  zoom(from: Rect, to: Rect, accent: Accent) {
    if (!this.ctx || this.reduced()) return;
    this.zooms.push({ t0: performance.now(), from, to, accent });
    this.start();
  }

  private reduced() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private start() {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = () => {
    const { canvas, ctx } = this;
    this.raf = 0;
    if (!canvas || !ctx) return;
    const now = performance.now();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.links = this.links.filter((l) => now - l.t0 < l.travel + TAIL_MS);
    this.zooms = this.zooms.filter((z) => now - z.t0 < ZOOM_MS);
    ctx.globalCompositeOperation = 'lighter';
    this.links.forEach((l) => this.drawLink(ctx, l, now));
    this.zooms.forEach((z) => this.drawZoom(ctx, z, now));
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    if (this.links.length || this.zooms.length) this.start();
    else ctx.clearRect(0, 0, w, h);
  };

  private drawLink(ctx: CanvasRenderingContext2D, l: Link, now: number) {
    const t = now - l.t0;
    if (t < 0) return;
    const rgb = RGB[l.accent];
    const p = clamp01(t / l.travel);
    const after = clamp01((t - l.travel) / TAIL_MS);
    const head = p * p * (1.9 - 0.9 * p);
    const tail = after > 0 ? smooth(0, 0.75, after) : Math.max(0, head - 0.62);
    const fade = 1 - after;

    // Guide line
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(${rgb}, ${0.2 * fade})`;
    ctx.lineWidth = 1;
    this.strand(ctx, l, 0, head, 0, 0);

    // Three braided strands, brightest at the front
    if (head > tail) {
      const spin = now * 0.012;
      [0, 1, 2].forEach((s) => {
        const from = tail + (head - tail) * 0.25;
        ctx.strokeStyle = `rgba(${rgb}, ${(s === 0 ? 0.85 : 0.4) * fade})`;
        ctx.lineWidth = s === 0 ? 2 : 1;
        this.strand(ctx, l, s === 0 ? from : tail, head, s === 0 ? 0 : 7, spin + s * Math.PI);
      });
      ctx.strokeStyle = `rgba(${rgb}, ${0.14 * fade})`;
      ctx.lineWidth = 9;
      this.strand(ctx, l, tail + (head - tail) * 0.45, head, 0, 0);
    }

    // Words of the executed command ride along
    ctx.font = "600 10px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textBaseline = 'middle';
    l.words.forEach((word, i) => {
      const u = clamp01(head - 0.05 - i * 0.085);
      if (u <= 0.02 || (after > 0 && u >= 0.94)) return;
      const q = at(l.path, u + after * 0.4);
      const side = i % 2 ? 1 : -1;
      const alpha = Math.sin(Math.PI * clamp01(u)) * fade;
      ctx.fillStyle = `rgba(${rgb}, ${0.95 * alpha})`;
      ctx.fillText(word, q.x + q.nx * 12 * side + 4, q.y + q.ny * 12 * side);
      ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3);
    });

    // Head
    if (p < 1) {
      const q = at(l.path, head);
      const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 16);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      g.addColorStop(0.25, `rgba(${rgb}, 0.7)`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(q.x - 16, q.y - 16, 32, 32);
    }

    if (l.isNew && after === 0) this.drawLockOn(ctx, l, p, rgb);
    if (after > 0) this.drawImpact(ctx, l, after, rgb);
  }

  private strand(ctx: CanvasRenderingContext2D, l: Link, from: number, to: number, amp: number, phase: number) {
    if (to - from < 0.004) return;
    ctx.beginPath();
    const steps = Math.max(2, Math.ceil((to - from) * SAMPLES));
    for (let i = 0; i <= steps; i++) {
      const u = from + ((to - from) * i) / steps;
      const q = at(l.path, u);
      const off = amp ? Math.sin(u * 26 - phase) * amp * Math.sin(Math.PI * u) : 0;
      if (i === 0) ctx.moveTo(q.x + q.nx * off, q.y + q.ny * off);
      else ctx.lineTo(q.x + q.nx * off, q.y + q.ny * off);
    }
    ctx.stroke();
  }

  /** Brackets close in on the exact spot where the popup is about to open */
  private drawLockOn(ctx: CanvasRenderingContext2D, l: Link, p: number, rgb: string) {
    const a = smooth(0.12, 0.55, p);
    if (a <= 0) return;
    const grow = (1 - smooth(0.12, 0.95, p)) * 26;
    const { x, y, width, height } = l.rect;
    const left = x - grow;
    const top = y - grow;
    const right = x + width + grow;
    const bottom = y + height + grow;
    const arm = 20;
    ctx.strokeStyle = `rgba(${rgb}, ${0.9 * a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, top + arm); ctx.lineTo(left, top); ctx.lineTo(left + arm, top);
    ctx.moveTo(right - arm, top); ctx.lineTo(right, top); ctx.lineTo(right, top + arm);
    ctx.moveTo(right, bottom - arm); ctx.lineTo(right, bottom); ctx.lineTo(right - arm, bottom);
    ctx.moveTo(left + arm, bottom); ctx.lineTo(left, bottom); ctx.lineTo(left, bottom - arm);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${rgb}, ${0.22 * a})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 7]);
    ctx.strokeRect(x + 0.5, y + 0.5, width, height);
    ctx.setLineDash([]);
    ctx.font = "600 10px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(${rgb}, ${0.75 * a})`;
    ctx.fillText(`UPLINK ${Math.round(p * 100)}% // ${l.title}`.slice(0, Math.floor((width - 40) / 6.1)), x + 34, y + 17);
  }

  /** Ring + a charge that runs along the title bar from the point of contact */
  private drawImpact(ctx: CanvasRenderingContext2D, l: Link, after: number, rgb: string) {
    const end = l.path[SAMPLES];
    const out = 1 - (1 - after) ** 3;
    ctx.strokeStyle = `rgba(${rgb}, ${0.8 * (1 - after)})`;
    ctx.lineWidth = 2.5 * (1 - after) + 0.5;
    ctx.beginPath();
    ctx.arc(end.x, end.y, 5 + out * 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r = 9 + out * 40;
      ctx.moveTo(end.x + Math.cos(a) * r, end.y + Math.sin(a) * r);
      ctx.lineTo(end.x + Math.cos(a) * (r + 9 * (1 - after)), end.y + Math.sin(a) * (r + 9 * (1 - after)));
    }
    ctx.stroke();
    const front = l.rect.x + l.rect.width * out;
    const back = l.rect.x + l.rect.width * smooth(0.15, 1, after);
    const g = ctx.createLinearGradient(back, 0, front, 0);
    g.addColorStop(0, `rgba(${rgb}, 0)`);
    g.addColorStop(1, `rgba(${rgb}, ${1 - after * 0.6})`);
    ctx.fillStyle = g;
    ctx.fillRect(back, l.rect.y - 1, Math.max(0, front - back), 2);
    ctx.fillRect(back, l.rect.y + 31, Math.max(0, front - back), 1.5);
  }

  private drawZoom(ctx: CanvasRenderingContext2D, z: Zoom, now: number) {
    const rgb = RGB[z.accent];
    const t = clamp01((now - z.t0) / ZOOM_MS);
    [0, 0.12, 0.24, 0.36].forEach((lag, i) => {
      const p = clamp01((t - lag) / (1 - lag));
      if (p <= 0 || p >= 1) return;
      const e = p * p * (3 - 2 * p);
      const mix = (a: number, b: number) => a + (b - a) * e;
      ctx.strokeStyle = `rgba(${rgb}, ${(0.8 - i * 0.18) * (1 - p * 0.35)})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        mix(z.from.x, z.to.x),
        mix(z.from.y, z.to.y),
        mix(z.from.width, z.to.width),
        mix(z.from.height, z.to.height)
      );
    });
  }
}

export const dataLink = new DataLinkRenderer();
