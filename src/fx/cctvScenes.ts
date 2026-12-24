// The four camera feeds. Every scene lives in a 640x360 space: a static plate that is painted once,
// and actors on top of it. The module decides how the picture is framed and what the HUD says.

type Ctx = CanvasRenderingContext2D;

export interface Detection {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  /** The one the mission is after */
  target?: boolean;
}

/** Who is in the picture: the usual traffic, nobody (looped recording), or our own team */
export type Cast = 'normal' | 'empty' | 'ops';

export interface CameraScene {
  code: string;
  name: string;
  sensor: string;
  rate: string;
  tint: string;
  paint: (ctx: Ctx) => void;
  animate: (ctx: Ctx, sec: number, cast: Cast) => Detection[];
}

export const SCENE_W = 640;
export const SCENE_H = 360;

// ------------------------------------------------------------------ drawing helpers

function randomizer(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function poly(ctx: Ctx, points: number[], fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function stroke(ctx: Ctx, points: number[], color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

function vertical(ctx: Ctx, y1: number, y2: number, ...stops: string[]) {
  const g = ctx.createLinearGradient(0, y1, 0, y2);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

/** Walking figure, feet at (x, y). `heft` thickens the limbs (thermal bloom). */
function walker(ctx: Ctx, x: number, y: number, h: number, stride: number, color: string, heft = 1) {
  const swing = Math.sin(stride);
  const lift = Math.cos(stride);
  const hip = y - h * 0.47;
  const shoulder = y - h * 0.78;
  ctx.lineCap = 'round';
  stroke(ctx, [x, hip, x + swing * h * 0.08, y - h * 0.24, x + swing * h * 0.17, y - Math.max(0, lift) * h * 0.06], color, h * 0.12 * heft);
  stroke(ctx, [x, hip, x - swing * h * 0.08, y - h * 0.24, x - swing * h * 0.17, y - Math.max(0, -lift) * h * 0.06], color, h * 0.12 * heft);
  stroke(ctx, [x, hip, x, shoulder], color, h * 0.21 * heft);
  stroke(ctx, [x, shoulder, x - swing * h * 0.12, hip - h * 0.05], color, h * 0.085 * heft);
  stroke(ctx, [x, shoulder, x + swing * h * 0.12, hip - h * 0.05], color, h * 0.085 * heft);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y - h * 0.92, h * 0.085 * heft, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
}

const figureBox = (x: number, y: number, h: number, label: string, target = false): Detection => ({
  x: x - h * 0.27,
  y: y - h * 1.06,
  w: h * 0.54,
  h: h * 1.12,
  label,
  target,
});

/** Ping-pong 0..1..0 with a pause at both ends */
function patrol(sec: number, period: number): { at: number; moving: number } {
  const u = (sec / period) % 1;
  const leg = u < 0.5 ? u * 2 : 2 - u * 2;
  const at = Math.min(1, Math.max(0, (leg - 0.08) / 0.84));
  return { at, moving: at > 0 && at < 1 ? 1 : 0 };
}

// ------------------------------------------------------------------ CAM-01 night vision, perimeter gate

const nvgGate: CameraScene = {
  code: 'CAM-01',
  name: 'PERIMETER GATE',
  sensor: 'NVG-GEN3',
  rate: '29.97',
  tint: '#7dffab',

  paint(ctx) {
    const rand = randomizer(4711);
    ctx.fillStyle = vertical(ctx, 0, 150, '#06200f', '#1c5a30');
    ctx.fillRect(0, 0, 640, 360);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(190, 255, 210, ${0.15 + rand() * 0.6})`;
      ctx.fillRect(rand() * 640, rand() * 96, 1.2, 1.2);
    }
    poly(ctx, [0, 118, 70, 96, 150, 112, 240, 88, 330, 108, 420, 92, 520, 110, 600, 94, 640, 104, 640, 170, 0, 170], '#0c331a');
    ctx.fillStyle = vertical(ctx, 150, 360, '#1d5b31', '#0f3a1e');
    ctx.fillRect(0, 150, 640, 210);
    for (let i = 0; i < 260; i++) {
      const y = 156 + rand() ** 1.4 * 200;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(120, 255, 160, 0.10)' : 'rgba(0, 20, 6, 0.22)';
      ctx.fillRect(rand() * 640, y, 3 + (y - 150) * 0.12, 1.5);
    }
    // Access road up to the gate
    poly(ctx, [292, 172, 366, 172, 520, 360, 120, 360], '#174826');
    stroke(ctx, [292, 172, 120, 360], 'rgba(150, 255, 180, 0.35)', 1.5);
    stroke(ctx, [366, 172, 520, 360], 'rgba(150, 255, 180, 0.35)', 1.5);
    for (let k = 0; k < 6; k++) {
      const a = k / 6;
      const y1 = 180 + 180 * a ** 1.6;
      const y2 = y1 + 6 + a * 18;
      const mid = (y: number) => 329 - (y - 172) * 0.048;
      stroke(ctx, [mid(y1), y1, mid(y2), y2], 'rgba(170, 255, 195, 0.4)', 1.5 + a * 3);
    }
    // Chain-link fence with posts and razor wire, open at the gate
    [[0, 286], [372, 640]].forEach(([x1, x2]) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x1, 122, x2 - x1, 54);
      ctx.clip();
      for (let x = x1 - 60; x < x2 + 60; x += 6) {
        stroke(ctx, [x, 122, x + 54, 176], 'rgba(150, 255, 180, 0.13)', 0.8);
        stroke(ctx, [x + 54, 122, x, 176], 'rgba(150, 255, 180, 0.13)', 0.8);
      }
      ctx.restore();
      for (let x = x1; x <= x2; x += 41) stroke(ctx, [x, 114, x, 180], 'rgba(170, 255, 195, 0.6)', 2);
      [122, 148, 176].forEach((y) => stroke(ctx, [x1, y, x2, y], 'rgba(160, 255, 185, 0.4)', 1));
      ctx.strokeStyle = 'rgba(190, 255, 210, 0.45)';
      ctx.lineWidth = 0.8;
      for (let x = x1; x < x2; x += 9) {
        ctx.beginPath();
        ctx.arc(x, 115, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    // Gate: pillars, sliding leaf, striped barrier
    ['286', '366'].forEach((x) => {
      ctx.fillStyle = '#2c7a45';
      ctx.fillRect(Number(x), 108, 8, 74);
      ctx.fillStyle = '#b8ffd0';
      ctx.fillRect(Number(x), 106, 8, 3);
    });
    for (let x = 298; x < 366; x += 7) stroke(ctx, [x, 124, x, 176], 'rgba(170, 255, 195, 0.45)', 1.6);
    stroke(ctx, [294, 124, 366, 124], 'rgba(190, 255, 210, 0.7)', 2);
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? '#0d3a1d' : '#c9ffdc';
      ctx.fillRect(292 + i * 10, 188, 10, 5);
    }
    // Guard booth
    ctx.fillStyle = '#174d29';
    ctx.fillRect(392, 116, 58, 74);
    poly(ctx, [386, 116, 456, 116, 450, 108, 392, 108], '#2a7743');
    ctx.fillStyle = '#d4ffe2';
    ctx.fillRect(400, 126, 42, 22);
    ctx.fillStyle = '#1c5a30';
    ctx.fillRect(420, 126, 2, 22);
    glow(ctx, 421, 138, 60, 'rgba(120, 255, 160, 0.5)', 0.7);
    // Watchtower
    stroke(ctx, [92, 176, 106, 74, 142, 74, 156, 176], '#2a7743', 4);
    stroke(ctx, [96, 146, 152, 116], '#246a3a', 2);
    stroke(ctx, [152, 146, 98, 116], '#246a3a', 2);
    ctx.fillStyle = '#1a5630';
    ctx.fillRect(100, 48, 48, 28);
    poly(ctx, [94, 48, 154, 48, 124, 34], '#2a7743');
    ctx.fillStyle = '#c9ffdc';
    ctx.fillRect(106, 54, 36, 9);
  },

  animate(ctx, sec, cast) {
    // Searchlight from the tower
    const aim = 330 + Math.sin(sec * 0.42) * 250;
    const g = ctx.createLinearGradient(124, 60, aim, 300);
    g.addColorStop(0, 'rgba(200, 255, 215, 0.50)');
    g.addColorStop(1, 'rgba(120, 255, 160, 0.03)');
    ctx.globalCompositeOperation = 'lighter';
    poly(ctx, [122, 58, 126, 58, aim + 74, 318, aim - 74, 318], g);
    ctx.globalCompositeOperation = 'source-over';
    glow(ctx, 124, 58, 20, 'rgba(230, 255, 238, 0.9)');
    ctx.save();
    ctx.translate(aim, 306);
    ctx.scale(1, 0.24);
    glow(ctx, 0, 0, 92, 'rgba(170, 255, 195, 0.55)');
    ctx.restore();

    if (cast === 'empty') return [];
    if (cast === 'ops') {
      const x = 236 + ((sec * 21) % 190);
      walker(ctx, x, 224, 44, sec * 7, '#e6ffee');
      walker(ctx, x - 30, 230, 44, sec * 7 + 1.4, '#e6ffee');
      return [figureBox(x, 224, 44, 'BW-OPS-1'), figureBox(x - 30, 230, 44, 'BW-OPS-2')];
    }
    const found: Detection[] = [];
    const guard = patrol(sec, 34);
    const gx = 60 + guard.at * 200;
    walker(ctx, gx, 214, 46, guard.moving * sec * 5.2, '#cfffe0');
    found.push(figureBox(gx, 214, 46, 'PERSON 0.94'));
    // Sentry in front of the booth
    walker(ctx, 470, 206, 42, Math.sin(sec * 0.6) * 0.18, '#bdf7cf');
    found.push(figureBox(470, 206, 42, 'PERSON 0.91'));
    // Patrol car every now and then
    const u = (sec / 17) % 1;
    if (u < 0.62) {
      const x = 700 - (u / 0.62) * 780;
      glow(ctx, x - 44, 246, 46, 'rgba(230, 255, 238, 0.85)');
      poly(ctx, [x - 40, 254, x - 40, 240, x - 22, 238, x - 12, 226, x + 26, 226, x + 36, 239, x + 40, 254], '#9af5b6');
      poly(ctx, [x - 17, 238, x - 9, 229, x + 4, 229, x + 4, 238], '#174826');
      poly(ctx, [x + 8, 229, x + 24, 229, x + 31, 238, x + 8, 238], '#174826');
      ctx.fillStyle = '#0a2a14';
      [x - 24, x + 24].forEach((wx) => {
        ctx.beginPath();
        ctx.arc(wx, 254, 7.5, 0, Math.PI * 2);
        ctx.fill();
      });
      found.push({ x: x - 48, y: 218, w: 96, h: 46, label: 'VEHICLE 0.97' });
    }
    return found;
  },
};

// ------------------------------------------------------------------ CAM-02 thermal, server vault

const IRON: Array<[number, number, number]> = [
  [10, 3, 34], [44, 8, 110], [128, 14, 140], [214, 36, 110], [250, 98, 32], [255, 186, 24], [255, 250, 214],
];

/** Ironbow palette, 0 = cold, 1 = hot */
export function ironbow(heat: number): [number, number, number] {
  const u = Math.min(0.999, Math.max(0, heat)) * (IRON.length - 1);
  const i = Math.floor(u);
  const mix = (c: number) => Math.round(IRON[i][c] + (IRON[i + 1][c] - IRON[i][c]) * (u - i));
  return [mix(0), mix(1), mix(2)];
}

export const thermalColor = (heat: number, alpha = 1): string => `rgba(${ironbow(heat).join(', ')}, ${alpha})`;

const VAULT = { x: 320, y: 150 };
const RACK_DEPTHS = [1, 1.42, 1.95, 2.65, 3.6, 5];

/** Four corners of a patch on the left (-1) or right (1) wall, between two depths */
function wallPatch(side: number, z1: number, z2: number, y1: number, y2: number, half = 262): number[] {
  const at = (z: number, y: number) => [VAULT.x + (side * half) / z, VAULT.y + y / z];
  return [...at(z1, y1), ...at(z2, y1), ...at(z2, y2), ...at(z1, y2)];
}

const SLOTS = 11;
const slotTop = (slot: number) => -170 + (slot / SLOTS) * 350;

const flirVault: CameraScene = {
  code: 'CAM-02',
  name: 'CORE VAULT RACK',
  sensor: 'FLIR-IR',
  rate: '60.00',
  tint: '#ffd27a',

  paint(ctx) {
    const rand = randomizer(90210);
    ctx.fillStyle = thermalColor(0.06);
    ctx.fillRect(0, 0, 640, 360);
    // Floor of the hot aisle and cold ceiling
    poly(ctx, [VAULT.x - 52, 190, VAULT.x + 52, 190, 640, 392, 0, 392], vertical(ctx, 186, 360, thermalColor(0.42), thermalColor(0.2)));
    for (let k = 1; k < 9; k++) {
      const z = 1 + k * 0.5;
      stroke(ctx, [VAULT.x - 262 / z, VAULT.y + 212 / z, VAULT.x + 262 / z, VAULT.y + 212 / z], thermalColor(0.12, 0.7), 1);
    }
    for (let i = -2; i <= 2; i++) {
      stroke(ctx, [VAULT.x + i * 13, 112, VAULT.x + i * 110, -20], thermalColor(0.2 + (i % 2 ? 0.1 : 0)), 5);
    }
    // Racks on both sides, every unit with its own temperature
    [-1, 1].forEach((side) => {
      for (let r = RACK_DEPTHS.length - 2; r >= 0; r--) {
        const z1 = RACK_DEPTHS[r] * 1.03;
        const z2 = RACK_DEPTHS[r + 1] * 0.985;
        poly(ctx, wallPatch(side, z1, z2, -182, 206), thermalColor(0.13));
        const load = 0.35 + rand() * 0.35;
        for (let slot = 0; slot < SLOTS; slot++) {
          const heat = load + (rand() - 0.4) * 0.5;
          const y = slotTop(slot);
          poly(ctx, wallPatch(side, z1 * 1.015, z2 * 0.985, y, y + 24), thermalColor(heat));
          poly(ctx, wallPatch(side, z1 * 1.015, z2 * 0.985, y, y + 6), thermalColor(heat + 0.16));
        }
      }
    });
    // Far wall with the cross aisle
    ctx.fillStyle = thermalColor(0.24);
    ctx.fillRect(VAULT.x - 52, 114, 104, 78);
    ctx.fillStyle = thermalColor(0.1);
    ctx.fillRect(VAULT.x - 30, 126, 60, 66);
  },

  animate(ctx, sec, cast) {
    // Load moves through the cluster
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      const tick = Math.floor(sec * 1.6 + i * 0.37);
      const pick = Math.abs(Math.sin(tick * 12.9898 + i * 78.233)) * 43758.5453;
      const slot = Math.floor((pick % 1) * SLOTS);
      const rack = i % (RACK_DEPTHS.length - 1);
      const fade = Math.sin((((sec * 1.6 + i * 0.37) % 1) + 0.001) * Math.PI);
      const y = slotTop(slot);
      poly(
        ctx,
        wallPatch(i % 2 ? 1 : -1, RACK_DEPTHS[rack] * 1.045, RACK_DEPTHS[rack + 1] * 0.97, y, y + 24),
        thermalColor(0.72, 0.5 * fade)
      );
    }
    ctx.globalCompositeOperation = 'source-over';

    const body = (x: number, y: number, h: number, stride: number) => {
      glow(ctx, x, y - h * 0.5, h * 0.75, 'rgba(255, 110, 30, 0.45)');
      walker(ctx, x, y, h, stride, thermalColor(0.7), 1.25);
      walker(ctx, x, y, h, stride, thermalColor(0.88), 0.75);
      glow(ctx, x, y - h * 0.92, h * 0.13, 'rgba(255, 255, 230, 1)');
    };
    if (cast === 'empty') return [];
    if (cast === 'ops') {
      body(248, 318, 150, Math.sin(sec * 2.4) * 0.4);
      return [figureBox(248, 318, 150, 'BW-OPS-3')];
    }
    // A technician crosses at the far end from time to time; aisle 4 itself stays clear
    const u = (sec / 13) % 1;
    if (u > 0.45) return [];
    const x = VAULT.x - 26 + (u / 0.45) * 52;
    ctx.save();
    ctx.beginPath();
    ctx.rect(VAULT.x - 30, 120, 60, 74);
    ctx.clip();
    body(x, 189, 52, sec * 6);
    ctx.restore();
    return [figureBox(x, 189, 52, 'PERSON 36.4°C')];
  },
};

// ------------------------------------------------------------------ CAM-03 highway with plate reader

const ROAD = { x: 320, y: 96 };

interface Car {
  lane: number;
  period: number;
  phase: number;
  approaching: boolean;
  label: string;
  tall?: number;
}

const TRAFFIC: Car[] = [
  { lane: -330, period: 7.5, phase: 0.15, approaching: true, label: 'SEDAN 0.91' },
  { lane: -205, period: 6.2, phase: 0.55, approaching: true, label: 'VAN 0.88', tall: 1.35 },
  { lane: -330, period: 7.5, phase: 0.72, approaching: true, label: 'SEDAN 0.93' },
  { lane: 80, period: 5.4, phase: 0.1, approaching: false, label: 'SEDAN 0.90' },
  { lane: 205, period: 6.6, phase: 0.4, approaching: false, label: 'TRUCK 0.95', tall: 1.8 },
  { lane: 330, period: 8.2, phase: 0.8, approaching: false, label: 'SEDAN 0.87' },
];

function drawCar(ctx: Ctx, x: number, y: number, w: number, car: Car, hvt: boolean) {
  const h = w * 0.7 * (car.tall ?? 1);
  const body = hvt ? '#0b0f14' : car.tall ? '#8f9aa5' : '#6f7b86';
  poly(ctx, [x - w * 0.56, y + w * 0.05, x + w * 0.56, y + w * 0.05, x + w * 0.5, y - w * 0.06, x - w * 0.5, y - w * 0.06], 'rgba(0, 0, 0, 0.55)');
  poly(ctx, [x - w * 0.5, y, x - w * 0.5, y - h * 0.5, x - w * 0.42, y - h * 0.56, x + w * 0.42, y - h * 0.56, x + w * 0.5, y - h * 0.5, x + w * 0.5, y], body);
  poly(ctx, [x - w * 0.42, y - h * 0.55, x - w * 0.31, y - h, x + w * 0.31, y - h, x + w * 0.42, y - h * 0.55], body);
  poly(ctx, [x - w * 0.36, y - h * 0.57, x - w * 0.27, y - h * 0.93, x + w * 0.27, y - h * 0.93, x + w * 0.36, y - h * 0.57], hvt ? '#26313c' : '#1a222a');
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(x - w * 0.42, y - h * 0.57, w * 0.84, Math.max(0.6, h * 0.03));
  // Plate
  ctx.fillStyle = '#e8eef3';
  ctx.fillRect(x - w * 0.13, y - h * 0.17, w * 0.26, h * 0.1);
  const lamp = car.approaching ? 'rgba(255, 255, 255, 0.95)' : 'rgba(190, 190, 190, 0.6)';
  [-1, 1].forEach((side) => {
    ctx.fillStyle = car.approaching ? '#ffffff' : '#9aa4ad';
    ctx.fillRect(x + side * w * 0.38 - w * 0.08, y - h * 0.4, w * 0.16, h * 0.12);
    glow(ctx, x + side * w * 0.38, y - h * 0.34, w * (car.approaching ? 0.5 : 0.2), lamp, 0.8);
  });
}

const anprHighway: CameraScene = {
  code: 'CAM-03',
  name: 'E119 OVERPASS',
  sensor: 'MONO-ANPR',
  rate: '30.00',
  tint: '#dfeaf2',

  paint(ctx) {
    const rand = randomizer(1190);
    ctx.fillStyle = vertical(ctx, 0, 100, '#10151b', '#2a323b');
    ctx.fillRect(0, 0, 640, 360);
    // City on the horizon, with three flame-shaped towers
    for (let x = 0; x < 640; x += 13) {
      const h = 10 + rand() * 30 * (1 - Math.abs(x - 320) / 520);
      ctx.fillStyle = '#171d24';
      ctx.fillRect(x, 96 - h, 12, h);
      for (let k = 0; k < 5; k++) {
        if (rand() > 0.55) {
          ctx.fillStyle = `rgba(235, 242, 248, ${0.2 + rand() * 0.5})`;
          ctx.fillRect(x + 2 + rand() * 8, 96 - rand() * h, 1.6, 1.6);
        }
      }
    }
    [[446, 52], [466, 62], [488, 48]].forEach(([x, h]) => {
      ctx.fillStyle = '#39434d';
      ctx.beginPath();
      ctx.moveTo(x - 9, 96);
      ctx.quadraticCurveTo(x - 13, 96 - h * 0.6, x + 2, 96 - h);
      ctx.quadraticCurveTo(x + 13, 96 - h * 0.5, x + 9, 96);
      ctx.fill();
    });
    ctx.fillStyle = vertical(ctx, 96, 360, '#1b2128', '#0f1318');
    ctx.fillRect(0, 96, 640, 264);
    poly(ctx, [ROAD.x - 14, 104, ROAD.x + 14, 104, ROAD.x + 420, 360, ROAD.x - 420, 360], vertical(ctx, 96, 360, '#333c45', '#20262d'));
    // Lane markings, median and guard rails in real perspective
    const at = (lane: number, z: number) => [ROAD.x + lane / z, ROAD.y + 268 / z];
    [-392, 392].forEach((lane) => stroke(ctx, [...at(lane, 14), ...at(lane, 0.95)], 'rgba(235, 242, 248, 0.75)', 2));
    [-267, -142, 142, 267].forEach((lane) => {
      for (let z = 1; z < 12; z += 1) {
        const [x1, y1] = at(lane, z);
        const [x2, y2] = at(lane, z + 0.45);
        poly(ctx, [x1 - 4 / z, y1, x1 + 4 / z, y1, x2 + 3 / z, y2, x2 - 3 / z, y2], 'rgba(235, 242, 248, 0.6)');
      }
    });
    poly(ctx, [...at(-16, 14), ...at(16, 14), ...at(16, 0.95), ...at(-16, 0.95)], '#59646f');
    for (let z = 1; z < 10; z += 0.8) {
      const [x, y] = at(0, z);
      ctx.fillStyle = '#aeb9c3';
      ctx.fillRect(x - 2 / z, y - 30 / z, 4 / z, 30 / z);
    }
    // Lamp posts
    [1.5, 2.3, 3.6, 5.8, 9].forEach((z) => {
      [-1, 1].forEach((side) => {
        const [x, y] = at(side * 440, z);
        stroke(ctx, [x, y, x, y - 250 / z, x - (side * 70) / z, y - 266 / z], '#6d7883', Math.max(0.8, 5 / z));
        glow(ctx, x - (side * 70) / z, y - 262 / z, 130 / z, 'rgba(240, 246, 250, 0.75)', 0.8);
      });
    });
    // Gantry sign
    stroke(ctx, [212, 150, 212, 66, 428, 66, 428, 150], '#7f8a95', 3);
    ctx.fillStyle = '#4b565f';
    ctx.fillRect(238, 54, 164, 28);
    ctx.strokeStyle = '#c6d0d8';
    ctx.lineWidth = 1;
    ctx.strokeRect(240, 56, 160, 24);
    ctx.fillStyle = '#eef4f8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('E119 ↑ GATE-07 2km', 320, 72);
    ctx.textAlign = 'left';
  },

  animate(ctx, sec, cast) {
    const hvt: Car = { lane: -80, period: 9.5, phase: 0.3, approaching: true, label: 'ROI #9941 [HVT]' };
    const cars = (cast === 'empty' ? TRAFFIC : [...TRAFFIC, hvt])
      .map((car) => {
        const u = (sec / car.period + car.phase) % 1;
        const z = car.approaching ? 13 - u * 12.2 : 0.8 + u * 12.2;
        return { car, z };
      })
      .sort((a, b) => b.z - a.z);
    const found: Detection[] = [];
    cars.forEach(({ car, z }) => {
      const x = ROAD.x + car.lane / z;
      const y = ROAD.y + 268 / z;
      const w = 104 / z;
      drawCar(ctx, x, y, w, car, car === hvt);
      const h = w * 0.7 * (car.tall ?? 1);
      if (w > (car === hvt ? 10 : 26)) {
        found.push({
          x: x - w * 0.6,
          y: y - h * 1.12,
          w: w * 1.2,
          h: h * 1.22,
          label: car === hvt && cast === 'ops' ? 'AZ-CD-009' : car.label,
          target: car === hvt,
        });
      }
    });
    return found;
  },
};

// ------------------------------------------------------------------ CAM-04 bunker corridor

const HALL = { x: 320, y: 158 };
const hall = (x: number, y: number, z: number) => [HALL.x + x / z, HALL.y + y / z];
const LAMPS = [1.25, 1.75, 2.45, 3.5, 5.2];

const bunkerHall: CameraScene = {
  code: 'CAM-04',
  name: 'SUB-LEVEL B2',
  sensor: 'CCTV-HD',
  rate: '25.00',
  tint: '#a8dcff',

  paint(ctx) {
    const far = 9;
    const near = 0.8;
    const face = (a: number[], b: number[]) => [...hall(a[0], a[1], near), ...hall(b[0], b[1], near), ...hall(b[0], b[1], far), ...hall(a[0], a[1], far)];
    ctx.fillStyle = '#0a1016';
    ctx.fillRect(0, 0, 640, 360);
    poly(ctx, face([-270, -170], [270, -170]), vertical(ctx, 0, 158, '#141d26', '#26333f'));
    poly(ctx, face([-270, 210], [270, 210]), vertical(ctx, 158, 360, '#33424f', '#19222b'));
    const wall = (side: number) => {
      const g = ctx.createLinearGradient(side > 0 ? 640 : 0, 0, HALL.x, 0);
      g.addColorStop(0, '#1d2933');
      g.addColorStop(1, '#3a4b59');
      return g;
    };
    poly(ctx, face([-270, -170], [-270, 210]), wall(-1));
    poly(ctx, face([270, -170], [270, 210]), wall(1));
    // Painted dado, floor tiles
    [-1, 1].forEach((side) => {
      poly(ctx, [...hall(side * 270, 90, near), ...hall(side * 270, 210, near), ...hall(side * 270, 210, far), ...hall(side * 270, 90, far)], 'rgba(20, 60, 84, 0.5)');
      stroke(ctx, [...hall(side * 270, 90, near), ...hall(side * 270, 90, far)], 'rgba(150, 205, 235, 0.35)', 1);
    });
    for (let z = 0.9; z < 9; z *= 1.24) stroke(ctx, [...hall(-270, 210, z), ...hall(270, 210, z)], 'rgba(150, 190, 215, 0.16)', 1);
    [-162, -54, 54, 162].forEach((x) => stroke(ctx, [...hall(x, 210, near), ...hall(x, 210, far)], 'rgba(150, 190, 215, 0.14)', 1));
    // Pipes and cable tray
    [[-240, -150, 9, '#51636f'], [-216, -156, 6, '#3f505c'], [236, -148, 11, '#4a5b67']].forEach(([x, y, w, color]) => {
      const [x1, y1] = hall(x as number, y as number, near);
      const [x2, y2] = hall(x as number, y as number, far);
      const width = w as number;
      poly(ctx, [x1 - width, y1, x1 + width, y1, x2 + width / 9, y2, x2 - width / 9, y2], color as string);
    });
    // Doors
    [[-1, 1.3, 1.62], [1, 1.5, 1.88], [-1, 2.4, 3], [1, 2.9, 3.6]].forEach(([side, z1, z2]) => {
      const p = [...hall(side * 270, -92, z1), ...hall(side * 270, -92, z2), ...hall(side * 270, 210, z2), ...hall(side * 270, 210, z1)];
      poly(ctx, p, '#141c23');
      stroke(ctx, [...p, p[0], p[1]], 'rgba(170, 205, 225, 0.45)', 1.4);
    });
    // Blast door at the end
    const [x1, y1] = hall(-270, -170, far);
    const [x2, y2] = hall(270, 210, far);
    ctx.fillStyle = '#56697a';
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    ctx.fillStyle = '#26323c';
    ctx.fillRect(x1 + 14, y1 + 9, x2 - x1 - 28, y2 - y1 - 9);
    // Ceiling lamps and their pools of light
    LAMPS.forEach((z) => {
      poly(ctx, [...hall(-46, -170, z), ...hall(46, -170, z), ...hall(46, -170, z * 1.16), ...hall(-46, -170, z * 1.16)], '#e8f6ff');
      const [gx, gy] = hall(0, -165, z);
      glow(ctx, gx, gy, 150 / z, 'rgba(190, 226, 250, 0.42)');
      const [fx, fy] = hall(0, 210, z);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1, 0.3);
      glow(ctx, 0, 0, 190 / z, 'rgba(190, 226, 250, 0.36)');
      ctx.restore();
    });
  },

  animate(ctx, sec, cast) {
    // One tube is about to give up
    const noise = Math.sin(sec * 31) * Math.sin(sec * 47.3) * Math.sin(sec * 5.1);
    if (noise > 0.12) {
      poly(ctx, [...hall(-46, -170, LAMPS[1]), ...hall(46, -170, LAMPS[1]), ...hall(46, -170, LAMPS[1] * 1.16), ...hall(-46, -170, LAMPS[1] * 1.16)], 'rgba(20, 30, 38, 0.85)');
    }
    // Keypad next to the first door on the right
    const [kx, ky] = hall(270, 26, 1.44);
    ctx.fillStyle = '#0a0f14';
    ctx.fillRect(kx - 4, ky - 6, 6, 10);
    const open = cast === 'ops';
    ctx.fillStyle = open ? '#00ff88' : '#ff2a4b';
    ctx.fillRect(kx - 3, ky - 5, 4, 2);
    glow(ctx, kx - 1, ky - 4, 14, open ? 'rgba(0, 255, 136, 0.8)' : 'rgba(255, 42, 75, 0.8)');

    if (cast === 'empty') return [];
    const person = (lane: number, z: number, stride: number, label: string): Detection => {
      const [x, y] = hall(lane, 208, z);
      const h = 262 / z;
      walker(ctx, x, y, h, stride, cast === 'ops' ? '#0b1218' : '#121a21');
      ctx.fillStyle = 'rgba(200, 228, 245, 0.5)';
      ctx.fillRect(x - h * 0.05, y - h * 0.74, h * 0.1, h * 0.05);
      return figureBox(x, y, h, label);
    };
    if (cast === 'ops') {
      const z = 1.7 + ((sec * 0.55) % 5);
      return [person(40, z + 0.7, sec * 6 + 1, 'BW-OPS-2'), person(-30, z, sec * 6, 'BW-OPS-1')];
    }
    const { at, moving } = patrol(sec, 26);
    return [person(-60, 2 + at * 5, moving * sec * 5.4, 'GUARD 0.93')];
  },
};

export const CAMERA_SCENES: CameraScene[] = [nvgGate, flirVault, anprHighway, bunkerHall];

const plates: HTMLCanvasElement[] = [];

/** Static background of a feed, painted on first use at twice the scene size */
export function scenePlate(index: number): HTMLCanvasElement {
  if (!plates[index]) {
    const canvas = document.createElement('canvas');
    canvas.width = SCENE_W * 2;
    canvas.height = SCENE_H * 2;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(2, 2);
    CAMERA_SCENES[index].paint(ctx);
    plates[index] = canvas;
  }
  return plates[index];
}
