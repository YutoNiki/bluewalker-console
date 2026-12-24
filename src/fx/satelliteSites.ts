// What the satellite sees. Each site is laid out once in map units (1000 x 1000, target in the middle)
// and painted the way the chosen sensor would record it: sunlight and shadow, radar echo and
// layover, or heat. Things that move are drawn on top, frame by frame.

import { ModuleSimulationState } from '../types/console';
import { ironbow } from './cctvScenes';

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

export type Sensor = ModuleSimulationState['satellite']['orbitMode'];
export type SiteKind = 'wide' | 'vsat' | 'silo' | 'sam' | 'convoy' | 'airbase';
type Biome = 'fields' | 'steppe' | 'desert' | 'city';

export interface SiteImage {
  picture: HTMLCanvasElement;
  /** Brightness on a PROBE x PROBE grid (0..255) for the read-out at the cursor */
  probe: Uint8ClampedArray;
}

export const MAP = 1000;
export const PROBE = 160;
const PX = 1280;

/** Width of the map on the ground */
export const SITE_METRES: Record<SiteKind, number> = {
  wide: 14000, vsat: 420, silo: 760, sam: 1150, convoy: 640, airbase: 2100,
};

export function siteFor(label: string): SiteKind {
  if (/VSAT|UPLINK/.test(label)) return 'vsat';
  if (/SILO|LWIR|PLUME/.test(label)) return 'silo';
  if (/HT-233|RADAR|SAM/.test(label)) return 'sam';
  if (/CONVOY/.test(label)) return 'convoy';
  if (/AIRBASE|APRON/.test(label)) return 'airbase';
  return 'wide';
}

/** Where on the map the target of the command is */
export const targetOn = (label: string): Point => (/PLUME|EXHAUST/.test(label) ? [577, 440] : [MAP / 2, MAP / 2]);

/** E119 across the convoy map */
export const HIGHWAY: Point[] = [[-60, 905], [240, 730], [500, 560], [760, 330], [1060, 60]];

// ------------------------------------------------------------------ helpers

function randomizer(seed: number) {
  let s = (seed % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

/** Point and heading at `u` (0..1) of a polyline */
export function along(line: Point[], u: number): { x: number; y: number; turn: number } {
  const lengths = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  let rest = Math.min(1, Math.max(0, u)) * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];
  const k = rest / lengths[i];
  const [a, b] = [line[i], line[i + 1]];
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** Grey fractal noise, made from enlarged random dots. The dots come straight from the browser's
 *  random generator: a loop over so many pixels would stall the first picture. */
function fractal(first: number, octaves: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  ctx.imageSmoothingQuality = 'high';
  for (let o = 0; o < octaves; o++) {
    const n = first * 2 ** o;
    const [cell, cctx] = makeCanvas(n);
    const image = cctx.createImageData(n, n);
    for (let i = 0; i < image.data.length; i += 65536) crypto.getRandomValues(image.data.subarray(i, i + 65536));
    cctx.putImageData(image, 0, 0);
    ctx.globalAlpha = o ? 0.6 : 1;
    ctx.drawImage(cell, 0, 0, 512, 512);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillRect(0, 0, 512, 512);
  return canvas;
}

/** Radar speckle, three looks averaged */
function speckleTile(size: number, rand: () => number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = -Math.log(rand() * rand() * rand() + 1e-9) * 44;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// ------------------------------------------------------------------ painting kit

type Material = 'soil' | 'grass' | 'asphalt' | 'dirt' | 'concrete' | 'roof' | 'metal' | 'tree' | 'water' | 'canvas';

/** Colour in sunlight, radar echo (0..255), heat (0..1) */
const MATERIALS: Record<Material, [[number, number, number], number, number]> = {
  soil: [[138, 121, 88], 78, 0.15],
  grass: [[84, 94, 62], 92, 0.13],
  asphalt: [[74, 78, 80], 20, 0.42],
  dirt: [[165, 146, 108], 46, 0.17],
  concrete: [[152, 151, 143], 40, 0.29],
  roof: [[158, 154, 145], 108, 0.33],
  metal: [[196, 201, 203], 220, 0.3],
  tree: [[45, 58, 38], 140, 0.22],
  water: [[22, 44, 54], 6, 0.05],
  canvas: [[108, 104, 78], 96, 0.4],
};

class Kit {
  constructor(readonly ctx: Ctx, readonly sensor: Sensor, readonly rand: () => number) {}

  get optical() {
    return this.sensor === 'OPTICAL_KH11';
  }
  get sar() {
    return this.sensor === 'SAR_SYNTHETIC';
  }
  get thermal() {
    return this.sensor === 'THERMAL_IR';
  }

  tint(material: Material, shade = 1): string {
    const [rgb, echo, heat] = MATERIALS[material];
    if (this.optical) return `rgb(${rgb.map((c) => Math.min(255, c * shade)).join(',')})`;
    const v = this.sar ? echo * shade : 255 * Math.min(1, heat * (0.7 + shade * 0.3));
    return `rgb(${v},${v},${v})`;
  }

  fill(points: Point[], color: string) {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    points.forEach((p) => this.ctx.lineTo(...p));
    this.ctx.closePath();
    this.ctx.fill();
  }

  line(points: Point[], color: string, width: number, dash: number[] = []) {
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const end: Point = i === points.length - 2 ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ctx.quadraticCurveTo(...a, ...end);
    }
    if (points.length === 2) ctx.lineTo(...points[1]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  corners(x: number, y: number, w: number, h: number, turn: number): Point[] {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Point => {
      const [dx, dy] = [(a * w) / 2, (b * h) / 2];
      return [x + dx * c - dy * s, y + dx * s + dy * c];
    });
  }

  /** Area a flat shape covers while it is pushed along a vector */
  extrude(points: Point[], dx: number, dy: number, color: string) {
    const moved = points.map(([x, y]): Point => [x + dx, y + dy]);
    this.fill(points, color);
    points.forEach((p, i) => {
      const j = (i + 1) % points.length;
      this.fill([p, points[j], moved[j], moved[i]], color);
    });
    this.fill(moved, color);
  }

  hot(x: number, y: number, r: number, heat: number) {
    if (!this.thermal) return;
    const { ctx } = this;
    const v = heat * 255;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    g.addColorStop(0.35, `rgba(${v},${v},${v},0.55)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.globalCompositeOperation = 'lighten';
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Corner reflector: a bright point with the side lobes of the antenna */
  glint(x: number, y: number, size: number) {
    if (!this.sar) return;
    const { ctx } = this;
    ctx.globalCompositeOperation = 'lighter';
    [[1, 0.07], [0.07, 1]].forEach(([sx, sy]) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 4.4);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.3, 'rgba(255,255,255,0.4)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-size * 4.4, -size * 4.4, size * 8.8, size * 8.8);
      ctx.restore();
    });
    const g = ctx.createRadialGradient(x, y, 0, x, y, size);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  road(points: Point[], width: number, material: Material = 'asphalt', marks = false) {
    if (this.optical) this.line(points, this.tint('dirt', 0.82), width + 5);
    if (this.sar) this.line(points, this.tint('soil', 1.25), width + 4);
    this.line(points, this.tint(material), width);
    if (marks && this.optical) this.line(points, 'rgba(225, 222, 205, 0.55)', 1, [9, 9]);
  }

  building(x: number, y: number, w: number, h: number, turn: number, height: number, vents = 0, material: Material = 'roof') {
    const { ctx, rand } = this;
    const foot = this.corners(x, y, w, h, turn);
    const shade = 0.78 + rand() * 0.42;
    if (this.sar) {
      // Shadow behind, layover in front, double bounce along the wall that faces the radar (left)
      this.extrude(foot, height * 1.3, 0, 'rgb(3,3,3)');
      this.extrude(foot, -height * 0.5, 0, this.tint('roof', 1.25));
      this.fill(foot, this.tint(material, 0.75 * shade));
      foot.forEach((p, i) => {
        const q = foot[(i + 1) % 4];
        const [nx, len] = [q[1] - p[1], Math.hypot(q[0] - p[0], q[1] - p[1])];
        if (nx / len > -0.25) return;
        this.line([[p[0] - height * 0.5, p[1]], [q[0] - height * 0.5, q[1]]], `rgba(255,255,255,${Math.min(1, -nx / len + 0.25)})`, 3);
      });
      this.glint(foot[3][0] - height * 0.5, foot[3][1], 7);
    } else {
      const lean: Point = [-height * 0.12, -height * 0.3];
      if (this.optical) this.extrude(foot, height * 0.95, height * 0.62, 'rgb(17,21,22)');
      this.extrude(foot, ...lean, this.optical ? this.tint(material, 0.52) : 'rgb(118,118,118)');
      const top = foot.map(([px, py]): Point => [px + lean[0], py + lean[1]]);
      this.fill(top, this.tint(material, shade));
      if (this.optical) {
        ctx.strokeStyle = 'rgba(255, 250, 235, 0.3)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < vents; i++) {
      const dx = (((i + 0.5) / vents) * 2 - 1) * w * 0.4;
      const dy = (i % 2 ? 0.2 : -0.2) * h;
      const [vx, vy] = [x + dx * c - dy * s - height * 0.12, y + dx * s + dy * c - height * 0.3];
      if (this.optical) {
        this.extrude(this.corners(vx, vy, 9, 9, turn), 4, 3, 'rgb(40,44,46)');
        this.fill(this.corners(vx, vy, 9, 9, turn), 'rgb(205,208,206)');
        ctx.fillStyle = 'rgb(70,74,76)';
        ctx.beginPath();
        ctx.arc(vx, vy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      this.glint(vx - height * 0.4, vy, 4);
      this.hot(vx, vy, 15, 0.86);
    }
  }

  vehicle(x: number, y: number, turn: number, length = 16, color = 'rgb(210,212,208)', engine = 0.8) {
    const width = length * 0.44;
    const body = this.corners(x, y, length, width, turn);
    if (this.optical) {
      this.extrude(body, 4, 3, 'rgb(20,24,25)');
      this.fill(body, color);
      const glass = this.corners(x + Math.cos(turn) * length * 0.14, y + Math.sin(turn) * length * 0.14, length * 0.16, width * 0.8, turn);
      this.fill(glass, 'rgb(28,36,42)');
    } else if (this.sar) {
      this.extrude(body, 6, 0, 'rgb(4,4,4)');
      this.fill(body, 'rgb(190,190,190)');
      this.glint(x - 2, y, length * 0.42);
    } else {
      this.fill(body, 'rgb(96,96,96)');
      this.hot(x + Math.cos(turn) * length * 0.3, y + Math.sin(turn) * length * 0.3, length * 0.7, engine);
    }
  }

  dish(x: number, y: number, r: number, turn: number) {
    const { ctx } = this;
    const oval = (cx: number, cy: number, k: number, color: string | CanvasGradient) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * k, r * k * 0.82, turn, 0, Math.PI * 2);
      ctx.fill();
    };
    if (this.optical) {
      oval(x + r * 0.62, y + r * 0.42, 1, 'rgb(16,20,21)');
      const g = ctx.createRadialGradient(x + r * 0.45, y + r * 0.4, r * 0.1, x, y, r * 1.1);
      g.addColorStop(0, 'rgb(246,247,244)');
      g.addColorStop(1, 'rgb(150,156,158)');
      oval(x, y, 1, g);
      [0.4, 2.5, 4.6].forEach((a) => this.line([[x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.7], [x - r * 0.12, y - r * 0.18]], 'rgb(74,80,84)', 1.4));
      oval(x - r * 0.12, y - r * 0.18, 0.13, 'rgb(48,54,58)');
    } else if (this.sar) {
      oval(x + r, y, 1, 'rgb(3,3,3)');
      oval(x, y, 1, 'rgb(150,150,150)');
      this.glint(x - r * 0.4, y, r * 0.75);
      this.glint(x + r * 0.2, y + r * 0.3, r * 0.3);
    } else {
      oval(x, y, 1, 'rgb(70,70,70)');
      this.hot(x - r * 0.1, y - r * 0.15, r * 0.7, 0.72);
    }
  }

  tree(x: number, y: number, r: number) {
    const { ctx, rand } = this;
    const dot = (dx: number, dy: number, k: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r * k, 0, Math.PI * 2);
      ctx.fill();
    };
    if (this.optical) dot(r * 0.7, r * 0.5, 1, 'rgb(20,25,22)');
    if (this.sar) dot(r * 1.1, 0, 0.95, 'rgb(8,8,8)');
    dot(0, 0, 1, this.tint('tree', 0.85 + rand() * 0.3));
    if (!this.thermal) dot(-r * 0.25, -r * 0.28, 0.55, this.tint('tree', 1.3 + rand() * 0.35));
  }

  /** Scattered bushes, none next to the target */
  scrub(count: number) {
    for (let i = 0; i < count; i++) {
      const [x, y, r] = [this.rand() * MAP, this.rand() * MAP, 1.4 + this.rand() * 2];
      if (Math.hypot(x - 530, y - 480) > 150) this.tree(x, y, r);
    }
  }

  fence(points: Point[]) {
    if (this.thermal) return;
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      this.line([a, b], this.sar ? 'rgba(235,235,235,0.75)' : 'rgba(214,212,196,0.6)', this.sar ? 2 : 1.2, this.sar ? [2, 6] : []);
    }
  }

  /** Bulldozed wall around a position, open towards `gap` */
  berm(x: number, y: number, r: number, gap: number) {
    const { ctx } = this;
    const arc = (dx: number, dy: number, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, gap + 0.75, gap + Math.PI * 2 - 0.75);
      ctx.stroke();
    };
    if (this.optical) {
      arc(4, 4, 'rgb(66,56,40)', 11);
      arc(-1, -1, this.tint('dirt', 1.12), 8);
    } else if (this.sar) {
      arc(5, 0, 'rgb(8,8,8)', 11);
      arc(-3, 0, 'rgb(215,215,215)', 5);
    } else {
      arc(0, 0, 'rgb(84,84,84)', 9);
    }
  }
}

// ------------------------------------------------------------------ ground

const GROUND: Record<Biome, { base: Material; spread: number }> = {
  fields: { base: 'grass', spread: 1 },
  steppe: { base: 'soil', spread: 0.85 },
  desert: { base: 'dirt', spread: 0.8 },
  city: { base: 'concrete', spread: 0.5 },
};

function paintGround(kit: Kit, biome: Biome) {
  const { ctx, rand } = kit;
  const { base } = GROUND[biome];
  const spread = GROUND[biome].spread * (kit.thermal ? 0.62 : 1);
  ctx.fillStyle = kit.tint(base, biome === 'city' ? 0.62 : 0.92);
  ctx.fillRect(0, 0, MAP, MAP);
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = kit.optical ? 'soft-light' : 'overlay';
  ctx.globalAlpha = spread;
  ctx.drawImage(fractal(3, 7), 0, 0, MAP, MAP);
  ctx.globalAlpha = spread * 0.6;
  ctx.drawImage(fractal(24, 5), 0, 0, MAP, MAP);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (biome === 'steppe' || biome === 'desert') {
    // Dry gullies
    for (let i = 0; i < 16; i++) {
      let [x, y, a] = [rand() * MAP, rand() * MAP, rand() * 6.28];
      const line: Point[] = [[x, y]];
      for (let k = 0; k < 9; k++) {
        a += (rand() - 0.5) * 0.9;
        x += Math.cos(a) * 26;
        y += Math.sin(a) * 26;
        line.push([x, y]);
      }
      kit.line(line, kit.optical ? 'rgba(74, 60, 40, 0.28)' : kit.sar ? 'rgba(190,190,190,0.25)' : 'rgba(20,20,20,0.3)', 2 + rand() * 3);
    }
  }
}

function paintFields(kit: Kit) {
  const { ctx, rand } = kit;
  const [stripe, sctx] = makeCanvas(9);
  sctx.fillStyle = 'rgb(20,22,14)';
  sctx.fillRect(0, 0, 9, 2.5);
  const furrows = ctx.createPattern(stripe, 'repeat')!;
  for (let gy = -1; gy < 6; gy++) {
    for (let gx = -1; gx < 6; gx++) {
      const [x, y] = [gx * 190 + (gy % 2) * 70, gy * 178];
      const field = kit.corners(x + 90, y + 84, 176, 164, 0.12);
      ctx.globalAlpha = 0.55;
      kit.fill(field, kit.tint(rand() > 0.6 ? 'soil' : 'grass', 0.7 + rand() * 0.6));
      // Furrows
      furrows.setTransform(new DOMMatrix().rotate(7 + (rand() > 0.5 ? 90 : 0)));
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = furrows;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

// ------------------------------------------------------------------ the sites

const SITES: Record<SiteKind, (kit: Kit, biome: Biome) => void> = {
  wide(kit, biome) {
    const { rand } = kit;
    const river: Point[] = [[-40, 260], [160, 330], [300, 480], [520, 520], [690, 690], [820, 720], [1040, 900]];
    if (biome === 'city') {
      // Caspian shore
      kit.fill([[620, -10], [660, 150], [610, 320], [690, 470], [820, 560], [860, 760], [1010, 830], [1010, -10]], kit.tint('water'));
    } else {
      kit.line(river, kit.tint('dirt', 0.9), 26);
      kit.line(river, kit.tint('water'), 13);
    }
    const roads: Point[][] = [[[-20, 640], [300, 600], [500, 430], [640, 200], [660, -20]], [[500, 430], [330, 240], [210, -20]], [[300, 600], [340, 820], [300, 1020]]];
    roads.forEach((r) => kit.road(r, 4));
    const towns: Array<[number, number, number]> = biome === 'city' ? [[470, 430, 190], [330, 620, 110], [560, 190, 90], [200, 330, 70]] : [[500, 430, 70], [310, 600, 50], [330, 235, 36], [650, 190, 30]];
    towns.forEach(([tx, ty, r]) => {
      for (let i = 0; i < r * 3; i++) {
        const [a, d] = [rand() * 6.28, Math.sqrt(rand()) * r];
        const [x, y] = [tx + Math.cos(a) * d, ty + Math.sin(a) * d * 0.8];
        if (biome === 'city' && x > 600 && y < 560) continue;
        kit.fill(kit.corners(x, y, 3 + rand() * 5, 3 + rand() * 4, 0.3), kit.tint('roof', 0.7 + rand() * 0.8));
        if (rand() > 0.85) kit.glint(x, y, 4);
        if (rand() > 0.8) kit.hot(x, y, 7, 0.62);
      }
    });
  },

  vsat(kit) {
    const { rand } = kit;
    paintFields(kit);
    for (let i = 0; i < 90; i++) {
      const edge = rand() * 760;
      kit.tree(...(rand() > 0.5 ? [150 + edge, 238 + rand() * 40] as Point : [762 + rand() * 60, 230 + edge * 0.5] as Point), 9 + rand() * 7);
    }
    kit.road([[-20, 792], [380, 742], [1020, 664]], 27, 'asphalt', true);
    kit.road([[560, 720], [552, 660], [540, 610]], 15);
    kit.fill([[326, 322], [704, 322], [704, 628], [326, 628]], kit.tint('concrete', 0.8));
    kit.fill([[336, 332], [694, 332], [694, 500], [336, 500]], kit.tint('concrete', 0.95));
    kit.fence([[326, 322], [704, 322], [704, 628], [326, 628]]);
    kit.building(410, 424, 118, 86, 0, 15, 7);
    kit.building(388, 566, 76, 40, 0, 9, 2);
    kit.building(480, 356, 46, 26, 0, 7);
    kit.hot(480, 356, 34, 0.95);
    kit.dish(500, 500, 36, 0.5);
    kit.dish(606, 424, 25, 0.5);
    kit.dish(626, 520, 20, 0.5);
    kit.dish(560, 582, 13, 0.5);
    ['rgb(28,32,36)', 'rgb(214,214,208)', 'rgb(120,34,30)', 'rgb(214,214,208)', 'rgb(52,66,84)'].forEach((color, i) =>
      kit.vehicle(612 + i * 17, 600, Math.PI / 2, 18, color, i === 1 ? 0.85 : 0.36)
    );
  },

  silo(kit) {
    const { ctx } = kit;
    kit.road([[-20, 940], [240, 830], [420, 700], [520, 560]], 12, 'dirt');
    kit.road([[420, 700], [560, 690], [690, 640]], 10, 'dirt');
    kit.road([[1020, 300], [840, 220], [600, 330], [520, 440]], 8, 'dirt');
    kit.road([[180, 226], [320, 330], [470, 460]], 7, 'dirt');
    // Warm band above the tunnel between silo and bunker
    if (kit.thermal) kit.line([[500, 500], [600, 560], [690, 628]], 'rgba(130,130,130,0.55)', 16);
    const apron = (x: number, y: number, r: number) => {
      ctx.fillStyle = kit.tint('concrete', 0.95);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (kit.optical) kit.extrude(Array.from({ length: 8 }, (_, i): Point => [x + Math.cos(i * 0.785 + 0.39) * r * 0.54, y + Math.sin(i * 0.785 + 0.39) * r * 0.54]), 7, 5, 'rgb(38,40,38)');
      kit.fill(Array.from({ length: 8 }, (_, i): Point => [x + Math.cos(i * 0.785 + 0.39) * r * 0.54, y + Math.sin(i * 0.785 + 0.39) * r * 0.54]), kit.tint('metal', kit.optical ? 0.8 : 0.6));
      [-1, 1].forEach((s) => kit.line([[x, y + s * r * 0.4], [x + r * 2.4, y + s * r * 0.4]], kit.sar ? 'rgb(230,230,230)' : kit.tint('metal', 0.55), 2.4));
      kit.glint(x - r * 0.5, y, r * 0.34);
    };
    apron(180, 226, 26);
    apron(846, 216, 26);
    apron(500, 500, 52);
    kit.hot(500, 500, 60, 0.5);
    const ring = (r: number) => Array.from({ length: 10 }, (_, i): Point => [510 + Math.cos(i * 0.628) * r * 1.14, 540 + Math.sin(i * 0.628) * r]);
    kit.fence(ring(268));
    kit.fence(ring(288));
    // Exhaust shafts
    [[566, 424], [592, 440], [574, 456]].forEach(([x, y]) => {
      kit.building(x, y, 15, 15, 0.3, 6);
      kit.hot(x, y, 46, 1);
    });
    kit.building(700, 640, 96, 46, 0.42, 9, 2, 'canvas');
    kit.building(372, 716, 26, 22, 0.5, 8);
    kit.building(334, 520, 44, 26, 0.1, 7);
    if (kit.optical) kit.line([[418, 372], [486, 416]], 'rgb(30,32,30)', 2.5);
    kit.glint(418, 372, 10);
    kit.vehicle(664, 700, 0.42, 24, 'rgb(82,86,62)', 0.7);
    kit.vehicle(636, 688, 0.42, 24, 'rgb(82,86,62)', 0.4);
    kit.vehicle(402, 690, 1.2, 18, 'rgb(90,92,70)', 0.75);
    kit.scrub(130);
  },

  sam(kit) {
    const { rand } = kit;
    const posts = Array.from({ length: 6 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      return { a, x: 500 + Math.cos(a) * 262, y: 500 + Math.sin(a) * 238 };
    });
    const ring = Array.from({ length: 25 }, (_, i): Point => [500 + Math.cos((i / 24) * 6.283) * 176, 500 + Math.sin((i / 24) * 6.283) * 158]);
    kit.road(ring, 13, 'dirt');
    posts.forEach(({ x, y }) => kit.road([[500, 500], [(500 + x) / 2 + 8, (500 + y) / 2], [x, y]], 11, 'dirt'));
    kit.road([[540, 540], [720, 790], [1020, 960]], 17, 'dirt');
    posts.forEach(({ a, x, y }) => {
      kit.berm(x, y, 44, a + Math.PI);
      // Launcher with four canisters
      const turn = a + 0.35;
      kit.vehicle(x, y, turn, 46, 'rgb(112,106,74)', 0.5);
      [-6, -2, 2, 6].forEach((o) => {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const p = (d: number): Point => [x + c * d - s * o, y + s * d + c * o];
        kit.line([p(-20), p(10)], kit.sar ? 'rgb(250,250,250)' : kit.tint('canvas', 1.2), 2.6);
      });
      kit.glint(x, y, 12);
    });
    // Engagement radar on its mound, command van, generators
    kit.berm(500, 500, 56, 0.9);
    kit.vehicle(500, 500, 0.35, 54, 'rgb(120,114,82)', 0.95);
    kit.fill(kit.corners(488, 495, 24, 30, 0.35), kit.tint('metal', kit.optical ? 0.62 : 0.9));
    kit.glint(486, 494, 24);
    kit.vehicle(552, 548, 0.35, 36, 'rgb(108,102,74)', 0.75);
    kit.vehicle(452, 556, 1.9, 22, 'rgb(108,102,74)', 0.98);
    if (kit.optical) kit.line([[452, 556], [480, 530], [500, 506]], 'rgb(38,34,28)', 1.6);
    // Camp
    for (let i = 0; i < 8; i++) kit.building(720 + (i % 4) * 46, 660 + Math.floor(i / 4) * 40, 34, 20, 0.1, 5, 0, 'canvas');
    for (let i = 0; i < 6; i++) kit.vehicle(740 + i * 28, 768 + i * 9, 1.4, 24, 'rgb(112,106,78)', rand() > 0.5 ? 0.7 : 0.35);
    kit.scrub(60);
  },

  convoy(kit) {
    const { rand, ctx } = kit;
    // Distance to the motorway keeps the blocks off the road
    const clear = (x: number, y: number) =>
      Math.min(...Array.from({ length: 40 }, (_, i) => along(HIGHWAY, i / 39)).map((p) => Math.hypot(p.x - x, p.y - y)));
    const turn = -0.64;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let i = -9; i < 10; i++) {
      const o = i * 96;
      kit.line([[500 + o * c - 900 * -s, 500 + o * s - 900 * c], [500 + o * c + 900 * -s, 500 + o * s + 900 * c]], kit.tint('asphalt', 1.05), 12);
      if (i % 2) kit.line([[500 - o * s - 900 * c, 500 + o * c - 900 * s], [500 - o * s + 900 * c, 500 + o * c + 900 * s]], kit.tint('asphalt', 1.05), 9);
    }
    for (let gy = -9; gy < 10; gy++) {
      for (let gx = -9; gx < 10; gx++) {
        const [u, v] = [gx * 96 + 48, gy * 64 + 32];
        const [x, y] = [500 + u * c - v * s, 500 + u * s + v * c];
        const gap = clear(x, y);
        if (x < -60 || y < -60 || x > 1060 || y > 1060 || gap < 78) continue;
        if (rand() > 0.84) {
          for (let k = 0; k < 9; k++) kit.tree(x + (rand() - 0.5) * 60, y + (rand() - 0.5) * 40, 6 + rand() * 6);
          continue;
        }
        kit.building(x, y, 46 + rand() * 24, 28 + rand() * 14, turn, 8 + rand() * 24, rand() > 0.55 ? 2 + Math.floor(rand() * 3) : 0);
      }
    }
    kit.line(HIGHWAY, kit.tint('grass', 0.8), 116);
    for (let i = 0; i < 70; i++) {
      const p = along(HIGHWAY, rand());
      const side = rand() > 0.5 ? 1 : -1;
      kit.tree(p.x - Math.sin(p.turn) * side * 51, p.y + Math.cos(p.turn) * side * 51, 5 + rand() * 3);
    }
    [-22, 22].forEach((o) => {
      const lane = HIGHWAY.map(([x, y]): Point => [x + 0.57 * o, y + 0.82 * o]);
      kit.line(lane, kit.tint('asphalt', 0.9), 36);
      if (!kit.optical) return;
      kit.line(lane.map(([x, y]): Point => [x - 9.6, y - 13.8]), 'rgba(236,234,220,0.6)', 1.4);
      kit.line(lane.map(([x, y]): Point => [x + 9.6, y + 13.8]), 'rgba(236,234,220,0.6)', 1.4);
      kit.line(lane, 'rgba(236,234,220,0.7)', 1.2, [10, 12]);
    });
    // Overpass
    ctx.save();
    const deck: Point[] = [[560, 250], [672, 440], [780, 600]];
    if (kit.optical) kit.line(deck.map(([x, y]): Point => [x + 13, y + 9]), 'rgb(18,21,22)', 26);
    if (kit.sar) kit.line(deck.map(([x, y]): Point => [x + 16, y]), 'rgb(3,3,3)', 26);
    kit.line(deck, kit.sar ? 'rgb(235,235,235)' : kit.tint('concrete', 0.8), 27);
    kit.line(deck, kit.tint('asphalt', 1.1), 20);
    ctx.restore();
    for (let i = 0; i < 26; i++) {
      const p = along(HIGHWAY, rand());
      kit.vehicle(p.x + 0.57 * (31 - (i % 2) * 17), p.y + 0.82 * (31 - (i % 2) * 17), p.turn + Math.PI, 15, ['rgb(214,214,208)', 'rgb(56,62,68)', 'rgb(130,40,34)'][i % 3], 0.75);
    }
  },

  airbase(kit) {
    const { rand } = kit;
    kit.fill(kit.corners(470, 700, 1160, 46, -0.12), kit.tint('asphalt', 0.8));
    if (kit.optical) {
      kit.line([[-40, 762], [980, 639]], 'rgba(236,234,222,0.7)', 2, [18, 14]);
      for (let k = -3; k < 4; k++) kit.fill(kit.corners(60 + k * 0.8, 750 + k * 5.4, 40, 2.6, -0.12), 'rgba(240,238,226,0.8)');
    }
    kit.fill(kit.corners(520, 590, 860, 20, -0.12), kit.tint('asphalt', 0.95));
    [[180, 640], [500, 640], [820, 590]].forEach(([x, y]) => kit.fill(kit.corners(x, y, 20, 130, -0.12 + 0.1), kit.tint('asphalt', 0.95)));
    kit.fill(kit.corners(500, 480, 460, 180, -0.12), kit.tint('concrete', 1));
    const plane = (x: number, y: number, turn: number, size: number, engines: number) => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const p = (a: number, b: number): Point => [x + (a * c - b * s) * size, y + (a * s + b * c) * size];
      const shapes: Point[][] = [
        [p(1, 0), p(0.9, 0.07), p(-0.85, 0.06), p(-0.98, 0), p(-0.85, -0.06), p(0.9, -0.07)],
        [p(0.24, 0), p(-0.1, 0.95), p(-0.24, 0.95), p(-0.16, 0), p(-0.24, -0.95), p(-0.1, -0.95)],
        [p(-0.72, 0), p(-0.9, 0.36), p(-1, 0.36), p(-0.92, 0), p(-1, -0.36), p(-0.9, -0.36)],
      ];
      if (kit.optical) shapes.forEach((shape) => kit.fill(shape.map(([a, b]): Point => [a + 7, b + 5]), 'rgb(26,29,29)'));
      shapes.forEach((shape) => kit.fill(shape, kit.sar ? 'rgb(205,205,205)' : kit.optical ? 'rgb(206,210,209)' : 'rgb(88,88,88)'));
      kit.glint(x, y, size * 0.24);
      kit.glint(...p(0.2, 0.1), size * 0.14);
      [0.34, -0.34, 0.62, -0.62].forEach((b) => kit.hot(...p(0.08, b), size * 0.2, engines));
    };
    plane(500, 500, -0.12 - Math.PI / 2, 52, 0.98);
    plane(366, 516, -0.12 - Math.PI / 2, 52, 0.42);
    plane(634, 484, -0.12 - Math.PI / 2, 40, 0.42);
    kit.building(360, 352, 120, 74, -0.12, 20, 2);
    kit.building(504, 334, 120, 74, -0.12, 20, 2);
    kit.building(650, 330, 60, 44, -0.12, 12, 1);
    kit.building(742, 410, 22, 22, -0.12, 34);
    kit.road([[1020, 380], [820, 440], [720, 470]], 14);
    for (let i = 0; i < 7; i++) kit.vehicle(590 + i * 20, 412 - i * 2, -0.12 + Math.PI / 2, 14, 'rgb(214,214,208)', rand() > 0.6 ? 0.8 : 0.35);
    kit.fence([[240, 260], [900, 210], [960, 520], [250, 610]]);
    for (let i = 0; i < 80; i++) kit.tree(rand() * MAP, rand() * 230, 4 + rand() * 4);
  },
};

const SITE_BIOME: Record<SiteKind, Biome> = { wide: 'steppe', vsat: 'fields', silo: 'steppe', sam: 'desert', convoy: 'city', airbase: 'steppe' };

function biomeFor(kind: SiteKind, coords: string): Biome {
  if (kind !== 'wide') return SITE_BIOME[kind];
  return /BAKU/.test(coords) ? 'city' : /SECTOR/.test(coords) ? 'desert' : 'steppe';
}

function develop(kind: SiteKind, sensor: Sensor, coords: string): SiteImage {
  const [canvas, ctx] = makeCanvas(PX);
  // Same seed for every sensor: the layout must not change when the sensor does
  const rand = randomizer(kind.length * 7919 + kind.charCodeAt(0) * 131);
  const kit = new Kit(ctx, sensor, rand);
  const biome = biomeFor(kind, coords);
  ctx.save();
  ctx.scale(PX / MAP, PX / MAP);
  paintGround(kit, biome);
  SITES[kind](kit, biome);
  ctx.restore();

  if (kit.sar) {
    const noise = randomizer(99);
    [211, 157].forEach((size, i) => {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = i ? 0.45 : 0.85;
      ctx.fillStyle = ctx.createPattern(speckleTile(size, noise), 'repeat')!;
      ctx.fillRect(0, 0, PX, PX);
    });
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85;
    ctx.drawImage(canvas, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#b4e6f4';
    ctx.fillRect(0, 0, PX, PX);
  } else if (kit.optical) {
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = ctx.createPattern(speckleTile(193, randomizer(7)), 'repeat')!;
    ctx.fillRect(0, 0, PX, PX);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#a9b6ba';
    ctx.fillRect(0, 0, PX, PX);
  }
  ctx.globalCompositeOperation = 'source-over';

  const [small, sctx] = makeCanvas(PROBE);
  sctx.drawImage(canvas, 0, 0, PROBE, PROBE);
  const data = sctx.getImageData(0, 0, PROBE, PROBE).data;
  const probe = new Uint8ClampedArray(PROBE * PROBE);
  for (let i = 0; i < probe.length; i++) probe[i] = data[i * 4 + 1];

  if (!kit.thermal) return { picture: canvas, probe };
  // Microbolometers are coarser than cameras: half the size, a little noise, false colours
  const size = PX / 2;
  const [heat, hctx] = makeCanvas(size);
  hctx.imageSmoothingQuality = 'high';
  hctx.drawImage(canvas, 0, 0, size, size);
  const image = hctx.getImageData(0, 0, size, size);
  const palette = Array.from({ length: 256 }, (_, i) => ironbow(i / 255));
  for (let i = 0; i < image.data.length; i += 4) {
    const [r, g, b] = palette[Math.max(0, Math.min(255, Math.round(image.data[i] + (rand() - 0.5) * 9)))];
    image.data[i] = r;
    image.data[i + 1] = g;
    image.data[i + 2] = b;
  }
  hctx.putImageData(image, 0, 0);
  small.width = 0;
  return { picture: heat, probe };
}

const cache = new Map<string, SiteImage>();

export function getSite(kind: SiteKind, sensor: Sensor, coords: string): SiteImage {
  const key = `${kind}|${sensor}|${biomeFor(kind, coords)}`;
  let image = cache.get(key);
  if (!image) {
    image = develop(kind, sensor, coords);
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
  } else {
    cache.delete(key);
  }
  // Most recently used last
  cache.set(key, image);
  return image;
}

// ------------------------------------------------------------------ things that move

/** What an analyst would write on the print: x, y, label */
export const SITE_MARKS: Record<SiteKind, Array<[number, number, string]>> = {
  wide: [],
  vsat: [[500, 500, 'VSAT-1 // 9.3m'], [606, 424, 'VSAT-2'], [626, 520, 'VSAT-3'], [410, 424, 'DATA HALL'], [480, 356, 'GENSET']],
  silo: [[500, 500, 'SILO #3'], [578, 440, 'EXHAUST SHAFTS'], [700, 640, 'BUNKER'], [180, 226, 'SILO #1'], [846, 216, 'SILO #2']],
  sam: [[500, 500, 'HT-233'], [552, 548, 'CMD VAN'], [500, 262, 'TEL-1'], [727, 381, 'TEL-2'], [727, 619, 'TEL-3'], [500, 738, 'TEL-4'], [273, 619, 'TEL-5'], [273, 381, 'TEL-6'], [790, 680, 'CAMP']],
  convoy: [],
  airbase: [[500, 500, 'HEAVY-1 // ENGINES HOT'], [366, 516, 'HEAVY-2'], [634, 484, 'MEDIUM-1'], [504, 334, 'HANGAR B'], [742, 410, 'TOWER']],
};

/** Seconds a convoy stays inside one satellite pass */
export const PASS_SECONDS = 26;
const CONVOY = [
  { gap: 0, label: 'LEAD' },
  { gap: 0.034, label: 'HVT' },
  { gap: 0.066, label: 'TAIL' },
  { gap: 0.205, label: 'PURSUIT-1', hostile: true },
  { gap: 0.245, label: 'PURSUIT-2', hostile: true },
  { gap: 0.3, label: 'PURSUIT-3', hostile: true },
];

export interface Mover {
  x: number;
  y: number;
  turn: number;
  label?: string;
  hostile?: boolean;
  size: number;
}

export function moversAt(kind: SiteKind, sec: number): Mover[] {
  const wrap = (v: number) => ((v % 1) + 1) % 1;
  if (kind === 'convoy') {
    const lead = 0.36 + ((sec % PASS_SECONDS) / PASS_SECONDS) * 0.5;
    return CONVOY.map(({ gap, label, hostile }) => {
      // The pursuit is slowly catching up
      const p = along(HIGHWAY, lead - gap + (hostile ? ((sec % PASS_SECONDS) / PASS_SECONDS) * 0.05 : 0));
      return { x: p.x - 0.57 * 14, y: p.y - 0.82 * 14, turn: p.turn, label, hostile, size: 17 };
    });
  }
  if (kind === 'vsat') {
    const road: Point[] = [[-20, 786], [380, 736], [1020, 658]];
    return [0, 0.4, 0.72].map((o) => ({ ...along(road, wrap(sec / 19 + o)), size: 17 }));
  }
  if (kind === 'sam') {
    const a = sec * 0.09;
    return [{ x: 500 + Math.cos(a) * 176, y: 500 + Math.sin(a) * 158, turn: Math.atan2(Math.cos(a) * 158, -Math.sin(a) * 176), size: 26 }];
  }
  if (kind === 'silo') {
    return [0, 2.3].map((o) => {
      const a = sec * 0.035 + o;
      return { x: 510 + Math.cos(a) * 316, y: 540 + Math.sin(a) * 277, turn: a, label: 'SENTRY', size: 6 };
    });
  }
  if (kind === 'airbase') {
    const p = along([[960, 536], [90, 641]], wrap(sec / 60));
    return [{ ...p, size: 20 }];
  }
  return [];
}

export function drawMovers(ctx: Ctx, kind: SiteKind, sensor: Sensor, sec: number, movers: Mover[]) {
  movers.forEach(({ x, y, turn, size, label, hostile }) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    if (sensor === 'OPTICAL_KH11') {
      ctx.fillStyle = 'rgba(10, 13, 14, 0.7)';
      ctx.fillRect(-size / 2 + 3, -size * 0.2 + 3, size, size * 0.44);
      ctx.fillStyle = hostile ? '#c9d0d2' : label ? '#14181b' : '#b8bdbc';
      ctx.fillRect(-size / 2, -size * 0.22, size, size * 0.44);
      ctx.fillStyle = 'rgba(120, 150, 165, 0.85)';
      ctx.fillRect(size * 0.08, -size * 0.18, size * 0.16, size * 0.36);
    } else {
      const heat = sensor === 'THERMAL_IR';
      const g = ctx.createRadialGradient(size * 0.2, 0, 0, size * 0.2, 0, size * 0.9);
      g.addColorStop(0, heat ? 'rgba(255, 250, 214, 1)' : 'rgba(235, 252, 255, 1)');
      g.addColorStop(0.35, heat ? 'rgba(255, 170, 24, 0.75)' : 'rgba(180, 235, 250, 0.6)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(-size, -size, size * 2.2, size * 2);
    }
    ctx.restore();
  });
  if (kind === 'silo' && sensor === 'THERMAL_IR') {
    // Warm air drifting away from the shafts
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const u = (sec * 0.16 + i / 16) % 1;
      const r = 14 + u * 46;
      const x = 577 + u * 150 + Math.sin(i * 2.4 + sec) * 9;
      const y = 440 - u * 74 + Math.cos(i * 1.7 + sec * 0.8) * 9;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255, 120, 40, ${0.24 * (1 - u)})`);
      g.addColorStop(1, 'rgba(120, 10, 90, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
