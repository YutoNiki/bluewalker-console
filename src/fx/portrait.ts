// Surveillance portraits for the face matcher, sculpted from a height field and lit once per subject.
// They show nobody: average textbook proportions plus a few settings per subject code.

type Ctx = CanvasRenderingContext2D;
export type Point = [number, number];

export interface Portrait {
  /** One picture per enhancement pass, RAW first */
  passes: HTMLCanvasElement[];
  /** iBUG 68-point layout, 0..1 across the picture */
  landmarks: Point[];
  /** Delaunay triangles as landmark indices */
  mesh: Array<[number, number, number]>;
  /** Degrees */
  pose: { yaw: number; pitch: number; roll: number };
}

interface Look {
  seed: number;
  yaw: number;
  pitch: number;
  roll: number;
  jaw: number;
  brow: number;
  age: number;
  hair: 'parted' | 'swept' | 'cropped';
  hairTone: number;
  stubble: number;
  glasses: boolean;
  beret: boolean;
  collar: 'suit' | 'field' | 'coat';
  skin: [number, number, number];
}

const SIZE = 768;
const SHADE = 256;
/** Picture widths per face unit (half the width of the head) */
const SCALE = 0.212;
const EYE_LINE = 0.47;

const SKINS: Look['skin'][] = [
  [0.47, 0.345, 0.275],
  [0.4, 0.28, 0.215],
  [0.52, 0.395, 0.325],
  [0.3, 0.2, 0.15],
];

const KNOWN_LOOKS: Record<string, Partial<Look>> = {
  'BPN-JP-7741-ALPHA': { yaw: -11, pitch: 4, roll: -2.5, hair: 'swept', hairTone: 0.02, brow: 1, stubble: 0, glasses: false, beret: false, collar: 'suit', skin: SKINS[0], jaw: 0.98, age: 0.35 },
  'HVT-STEPPE-009': { yaw: 9, pitch: 2, roll: 2, hair: 'cropped', hairTone: 0.05, brow: 1.35, stubble: 0.9, glasses: false, beret: true, collar: 'field', skin: SKINS[1], jaw: 1.07, age: 0.8 },
  'BIO-TRACK-0419': { yaw: 8, pitch: 5, roll: 1.5, hair: 'parted', hairTone: 0.05, brow: 0.9, stubble: 0.25, glasses: true, beret: false, collar: 'coat', skin: SKINS[2], jaw: 0.95, age: 0.5 },
};

// ------------------------------------------------------------------ small maths

function randomizer(seed: number) {
  let s = (seed % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const sq = (x: number) => x * x;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const bump = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) =>
  Math.exp(-sq((u - cu) / ru) - sq((v - cv) / rv));

/** Smooth curve through the points, constant outside */
function curve(points: Point[]): (x: number) => number {
  const slope = (i: number) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
  const last = points.length - 1;
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[last][0]) return points[last][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const d = points[i + 1][0] - points[i][0];
    const u = (x - points[i][0]) / d;
    const m1 = i > 0 ? (slope(i - 1) + slope(i)) / 2 : slope(i);
    const m2 = i < last - 1 ? (slope(i) + slope(i + 1)) / 2 : slope(i);
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * points[i][1] + (u3 - 2 * u2 + u) * d * m1 + (3 * u2 - 2 * u3) * points[i + 1][1] + (u3 - u2) * d * m2;
  };
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function lookFor(code: string): Look {
  const seed = hashText(code);
  const rand = randomizer(seed);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const side = rand() > 0.5 ? 1 : -1;
  return {
    seed,
    yaw: side * (6 + rand() * 7),
    pitch: 1 + rand() * 5,
    roll: (rand() - 0.5) * 6,
    jaw: 0.93 + rand() * 0.15,
    brow: 0.8 + rand() * 0.6,
    age: rand(),
    hair: pick(['parted', 'swept', 'cropped']),
    hairTone: pick([0.02, 0.04, 0.09, 0.2]),
    stubble: pick([0, 0, 0.3, 0.8]),
    glasses: rand() > 0.68,
    beret: false,
    collar: pick(['suit', 'field', 'coat']),
    skin: pick(SKINS),
    ...KNOWN_LOOKS[code],
  };
}

// ------------------------------------------------------------------ the head
// Face units: x to the right, y down, origin between the eyes, 1 = half the width of the head

const half = (points: Point[]): Point[] => points.map(([x, y]) => [-x, y]);

function canonicalLandmarks(outline: (v: number) => number): Point[] {
  const jaw = [-0.07, 0.18, 0.42, 0.66, 0.89, 1.11, 1.31, 1.47].map((v): Point => [-outline(v) * 0.985, v]);
  const brow: Point[] = [[-0.823, -0.262], [-0.699, -0.352], [-0.531, -0.385], [-0.354, -0.366], [-0.186, -0.305]];
  const eye: Point[] = [[-0.655, -0.012], [-0.545, -0.078], [-0.385, -0.082], [-0.257, 0.012], [-0.39, 0.05], [-0.54, 0.046]];
  const mouth: Point[] = [[-0.375, 0.996], [-0.25, 0.945], [-0.1, 0.915], [0, 0.93], [0.1, 0.915], [0.25, 0.945], [0.375, 0.996], [0.262, 1.085], [0.124, 1.135], [0, 1.146], [-0.124, 1.135], [-0.262, 1.085]];
  const inner: Point[] = [[-0.33, 0.999], [-0.115, 1.0], [0, 1.01], [0.115, 1.0], [0.33, 0.999], [0.115, 1.024], [0, 1.032], [-0.115, 1.024]];
  const [e0, e1, e2, e3, e4, e5] = half(eye);
  return [
    ...jaw, [0, 1.535], ...half(jaw).reverse(),
    ...brow, ...half(brow).reverse(),
    [0, -0.07], [0, 0.124], [0, 0.31], [0, 0.5],
    [-0.235, 0.637], [-0.124, 0.68], [0, 0.712], [0.124, 0.68], [0.235, 0.637],
    ...eye, e3, e2, e1, e0, e5, e4,
    ...mouth, ...inner,
  ];
}

const HAIRLINE = curve([[0, -0.84], [0.42, -0.82], [0.7, -0.7], [0.83, -0.5], [0.9, -0.28], [0.95, 0.06], [1.2, 0.12]]);
const NOSE_RIDGE = curve([[-0.36, 0], [-0.16, 0.06], [0.1, 0.135], [0.34, 0.235], [0.5, 0.3], [0.6, 0.235], [0.69, 0.05], [0.76, 0]]);
const NOSE_WIDTH = curve([[-0.3, 0.115], [0.1, 0.115], [0.38, 0.15], [0.52, 0.185], [0.7, 0.19]]);
const PROFILE = curve([[-1.6, 0.2], [-1.35, 0.66], [-1, 0.9], [-0.5, 1.02], [0, 0.98], [0.5, 1], [1, 1.02], [1.3, 0.98], [1.54, 0.72]]);

function sculpt(look: Look) {
  const j = look.jaw;
  const outline = curve([
    [-1.6, 0], [-1.54, 0.38], [-1.38, 0.72], [-1.1, 0.95], [-0.75, 1.06], [-0.35, 1.07], [0, 1.02],
    [0.35, 0.965], [0.7, 0.885 * j], [1, 0.735 * j], [1.25, 0.53 * j], [1.43, 0.315 * j], [1.545, 0],
  ]);

  const height = (u: number, v: number): number => {
    const w = outline(v);
    const a = Math.abs(u);
    if (w <= 0 || a >= w) return 0;
    let z = PROFILE(v) * Math.sqrt(1 - Math.pow(a / w, 2.35));
    if (v > -0.62) {
      z += NOSE_RIDGE(v) * Math.exp(-sq(u / NOSE_WIDTH(v)));
      z += 0.1 * bump(a, v, 0.172, 0.585, 0.08, 0.085);
      z -= 0.165 * bump(a, v, 0.43, -0.045, 0.26, 0.16);
      z -= 0.05 * bump(a, v, 0.16, -0.04, 0.07, 0.13);
      z += 0.09 * bump(a, v, 0.45, -0.005, 0.18, 0.1);
      z += 0.062 * bump(a, v, 0.44, -0.3, 0.32, 0.1);
      z += 0.055 * bump(a, v, 0.6, 0.34, 0.25, 0.2);
      z -= (0.035 + 0.045 * look.age) * bump(a, v, 0.64, 0.86, 0.19, 0.27);
      z += 0.075 * bump(u, v, 0, 0.98, 0.42, 0.28);
      z += 0.036 * bump(u, v, 0, 0.94, 0.25, 0.05);
      z -= 0.05 * bump(u, v, 0, 1.015, 0.36, 0.022);
      z += 0.044 * bump(u, v, 0, 1.085, 0.21, 0.05);
      z -= 0.045 * bump(u, v, 0, 1.21, 0.25, 0.05);
      z += 0.06 * bump(u, v, 0, 1.39, 0.23, 0.12);
      z -= 0.013 * bump(u, v, 0, 0.82, 0.032, 0.08);
      // Crease from the nose to the corner of the mouth, bags under the eyes
      const crease = clamp01((v - 0.58) / 0.5);
      z -= (0.012 + 0.024 * look.age) * Math.exp(-sq((a - 0.27 - crease * 0.17) / 0.045)) * Math.sin(Math.PI * clamp01((v - 0.5) / 0.62));
      z -= (0.01 + 0.014 * look.age) * bump(a, v, 0.43, 0.14, 0.2, 0.03);
    }
    z -= 0.045 * bump(a, v, 0.93, -0.35, 0.15, 0.3);
    z += 0.055 * smooth(0.0, 0.07, HAIRLINE(a) - v);
    return z;
  };
  return { outline, height };
}

// ------------------------------------------------------------------ rendering

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

function renderPortrait(code: string): Portrait {
  const look = lookFor(code);
  const rand = randomizer(look.seed);
  const { outline, height } = sculpt(look);

  const yaw = (look.yaw * Math.PI) / 180;
  const pitch = (look.pitch * Math.PI) / 180;
  const roll = (look.roll * Math.PI) / 180;
  const [sy, cy, sp, cp, sr, cr] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch), Math.sin(roll), Math.cos(roll)];
  const pivot = 0.62;

  // Height field on a grid, so that the picture can sample it cheaply
  const cells = 232;
  const range = 1.72;
  const field = new Float32Array(cells * cells);
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) field[y * cells + x] = height((x / (cells - 1)) * 2 * range - range, (y / (cells - 1)) * 2 * range - range);
  }
  const sample = (u: number, v: number): number => {
    const x = ((u + range) / (2 * range)) * (cells - 1);
    const y = ((v + range) / (2 * range)) * (cells - 1);
    if (x < 0 || y < 0 || x >= cells - 1 || y >= cells - 1) return 0;
    const ix = x | 0;
    const iy = y | 0;
    const fx = x - ix;
    const fy = y - iy;
    const i = iy * cells + ix;
    return (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy) + (field[i + cells] * (1 - fx) + field[i + cells + 1] * fx) * fy;
  };

  /** Face units to picture coordinates (0..1) */
  const project = (u: number, v: number, lift = 0): Point => {
    const z = sample(u, v) + lift - pivot;
    const x = u * cy + z * sy;
    const y = v * cp + z * sp;
    return [0.5 + (x * cr - y * sr) * SCALE, EYE_LINE + (x * sr + y * cr) * SCALE];
  };
  const at = (u: number, v: number, lift = 0): Point => {
    const [x, y] = project(u, v, lift);
    return [x * SIZE, y * SIZE];
  };

  // Depth and material of every pixel: 0 background, 1 skin, 2 hair, 3 neck, 4 cloth
  const n = SHADE * SHADE;
  const depth = new Float32Array(n).fill(-1.4);
  const kind = new Uint8Array(n);
  const faceU = new Float32Array(n);
  const faceV = new Float32Array(n);
  for (let py = 0; py < SHADE; py++) {
    for (let px = 0; px < SHADE; px++) {
      const i = py * SHADE + px;
      const sx = ((px + 0.5) / SHADE - 0.5) / SCALE;
      const syy = ((py + 0.5) / SHADE - EYE_LINE) / SCALE;
      const x = sx * cr + syy * sr;
      const y = -sx * sr + syy * cr;
      let u = x;
      let v = y;
      let z = 0;
      for (let k = 0; k < 7; k++) {
        z = sample(u, v);
        u += ((x - (z - pivot) * sy) / cy - u) * 0.8;
        v += ((y - (z - pivot) * sp) / cp - v) * 0.8;
      }
      faceU[i] = u;
      faceV[i] = v;
      if (Math.abs(u) < outline(v) - 0.004) {
        depth[i] = z * cy - u * sy;
        kind[i] = v < HAIRLINE(Math.abs(u)) + Math.sin(u * 41 + look.seed) * 0.012 ? 2 : 1;
        continue;
      }
      const shoulder = 1.74 + 0.24 * Math.pow(Math.abs(sx), 1.6);
      if (syy > shoulder) {
        kind[i] = 4;
        depth[i] = -0.62 + 0.42 * Math.sqrt(Math.max(0, 1 - sq(sx / 2.6))) + (syy - shoulder) * 0.35;
      } else if (Math.abs(sx) < 0.63 + 0.5 * sq(Math.max(0, syy - 1.35)) && syy > 0.9) {
        const reach = 0.63 + 0.5 * sq(Math.max(0, syy - 1.35));
        kind[i] = 3;
        depth[i] = -0.55 + 0.6 * Math.sqrt(1 - sq(sx / reach)) + 0.05 * bump(sx, syy, 0, 1.72, 0.09, 0.1);
      } else {
        // Ears
        const side = Math.sign(sx);
        const ear = sq((sx - side * 1.0 + sy * 0.5) / 0.13) + sq((syy - 0.1) / 0.27);
        if (ear < 1) {
          kind[i] = 1;
          depth[i] = -0.12 + 0.12 * Math.sqrt(1 - ear) - 0.09 * bump(ear, 0, 0.3, 0, 0.18, 1);
          faceU[i] = side * 1.2;
          faceV[i] = 0.5;
        }
      }
    }
  }

  // Broad blur of the depth: whatever lies below its surroundings gets less ambient light
  const blurred = new Float32Array(depth);
  const pass = new Float32Array(n);
  const radius = 9;
  for (let axis = 0; axis < 2; axis++) {
    const [step, line] = axis ? [SHADE, 1] : [1, SHADE];
    for (let l = 0; l < SHADE; l++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += Math.max(-0.7, blurred[l * line + Math.min(SHADE - 1, Math.max(0, k)) * step]);
      for (let k = 0; k < SHADE; k++) {
        pass[l * line + k * step] = sum / (radius * 2 + 1);
        sum += Math.max(-0.7, blurred[l * line + Math.min(SHADE - 1, k + radius + 1) * step]) - Math.max(-0.7, blurred[l * line + Math.max(0, k - radius) * step]);
      }
    }
    blurred.set(pass);
  }

  // Key light from the upper left, cool fill from the right, city glow from behind.
  // Plain numbers only in here: this runs for 65,000 pixels before the engine has warmed up
  const kx = -0.52;
  const ky = -0.46;
  const kz = 0.72;
  const halfLen = Math.sqrt(kx * kx + ky * ky + (kz + 1) * (kz + 1));
  const cell = 1 / (SHADE * SCALE);
  const [shade, shadeCtx] = makeCanvas(SHADE);
  const image = shadeCtx.createImageData(SHADE, SHADE);
  const [core, coreCtx] = makeCanvas(SHADE);
  const outlineAt = (i: number) => {
    for (const d of [1, 2, SHADE, SHADE * 2, SHADE + 1, SHADE - 1]) {
      for (const j of [i - d, i + d]) {
        if (!(kind[j] ?? 0) || Math.abs(depth[j] - depth[i]) > 0.3) return true;
      }
    }
    return false;
  };
  const near = (j: number, z: number) => (kind[j] && Math.abs(depth[j] - z) < 0.35 ? depth[j] : z);
  const slope = (d: number) => Math.min(2.4, Math.max(-2.4, d / (2 * cell)));
  const tone = look.hairTone;
  const cloth = look.collar === 'field' ? [0.05, 0.06, 0.045] : [0.026, 0.032, 0.042];
  for (let py = 1; py < SHADE - 1; py++) {
    for (let px = 1; px < SHADE - 1; px++) {
      const i = py * SHADE + px;
      const type = kind[i];
      if (!type) continue;
      const z = depth[i];
      const dx = slope(near(i + 1, z) - near(i - 1, z));
      const dy = slope(near(i + SHADE, z) - near(i - SHADE, z));
      const nz = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx * nz;
      const ny = -dy * nz;

      let lit = 1;
      for (let s = 0.05; s < 1.1; s *= 1.28) {
        const qx = Math.round(px + (kx * s) / cell);
        const qy = Math.round(py + (ky * s) / cell);
        if (qx < 0 || qy < 0 || qx >= SHADE || qy >= SHADE) break;
        lit = Math.min(lit, smooth(-0.16, 0.1, (z + kz * s - depth[qy * SHADE + qx]) / s));
      }
      const wrap = type === 1 || type === 3 ? 0.12 : 0.04;
      const diffuse = (Math.max(0, nx * kx + ny * ky + nz * kz + wrap) / (1 + wrap)) * (0.08 + 0.92 * lit);
      const fill = Math.max(0, nx * 0.75 - ny * 0.1 + nz * 0.4) * 0.16;
      const open = clamp01(1 - Math.max(0, blurred[i] - z) * 3.4);
      const rim = Math.pow(1 - nz, 2.2) * Math.max(0, nx) * (type === 4 ? 0.25 : 1.1);
      const gloss = Math.pow(Math.max(0, (nx * kx + ny * ky + nz * (kz + 1)) / halfLen), type === 2 ? 14 : 26) * lit;

      let r = look.skin[0];
      let g = look.skin[1];
      let b = look.skin[2];
      let shine = 0.05;
      if (type === 2) {
        r = tone * 0.8 + 0.004;
        g = tone * 0.72 + 0.005;
        b = tone * 0.68 + 0.007;
        shine = 0.02;
      } else if (type === 4) {
        [r, g, b] = cloth;
        shine = 0.015;
      } else if (type === 1) {
        // A little blood in nose and cheeks; beard shadow
        const u = Math.abs(faceU[i]);
        const v = faceV[i];
        const flush = 0.35 * bump(u, v, 0.55, 0.42, 0.25, 0.22) + 0.3 * bump(u, v, 0, 0.5, 0.2, 0.15);
        const beard = look.stubble * smooth(0.62, 0.95, v + u * 0.12) * (1 - bump(u, v, 0, 1.04, 0.36, 0.13)) + look.stubble * 0.8 * bump(u, v, 0, 0.82, 0.32, 0.07);
        const mix = Math.min(0.72, 0.12 * smooth(0.8, 1.1, v) + beard * 0.62);
        r += (0.1 - r) * mix;
        g = g * (1 - 0.12 * flush) + (0.1 - g) * mix;
        b = b * (1 - 0.14 * flush) + (0.105 - b) * mix;
      }
      const ambient = 0.04 * open * open;
      const direct = Math.pow(diffuse, 1.25) * (0.35 + 0.65 * open) * 0.8;
      const o = i * 4;
      image.data[o] = 255 * Math.pow(clamp01(r * (direct + fill * 0.4 + ambient * 0.7) + gloss * shine + rim * 0.05), 1 / 2.2);
      image.data[o + 1] = 255 * Math.pow(clamp01(g * (direct + fill * 0.9 + ambient) + gloss * shine + rim * 0.15), 1 / 2.2);
      image.data[o + 2] = 255 * Math.pow(clamp01(b * (direct * 0.97 + fill * 1.35 + ambient * 1.3) + gloss * shine * 0.95 + rim * 0.22), 1 / 2.2);
      image.data[o + 3] = 255;
    }
  }
  // The outlines come from a blurred copy, everything inside them from the sharp one: no stair steps
  shadeCtx.putImageData(image, 0, 0);
  for (let i = 0; i < n; i++) if (kind[i] && outlineAt(i)) image.data[i * 4 + 3] = 0;
  coreCtx.putImageData(image, 0, 0);

  const [full, ctx] = makeCanvas(SIZE);
  paintBackdrop(ctx, rand);
  ctx.imageSmoothingQuality = 'high';
  const [blur, blurCtx] = makeCanvas(SIZE);
  blurCtx.globalCompositeOperation = 'lighter';
  blurCtx.globalAlpha = 1 / 24;
  for (let k = 0; k < 24; k++) {
    const r = 3.4 * Math.sqrt((k + 0.5) / 24);
    blurCtx.drawImage(shade, Math.cos(k * 2.4) * r, Math.sin(k * 2.4) * r, SIZE, SIZE);
  }
  ctx.drawImage(blur, 0, 0);
  ctx.drawImage(core, 0, 0, SIZE, SIZE);
  const points = canonicalLandmarks(outline).map(([u, v]) => project(u, v));
  const px = points.map(([x, y]): Point => [x * SIZE, y * SIZE]);
  paintCollar(ctx, look);
  paintNostrils(ctx, at);
  paintMouth(ctx, px);
  paintEyes(ctx, px, look);
  paintBrows(ctx, px, look, rand);
  if (look.stubble) paintStubble(ctx, at, outline, look, rand);
  paintHair(ctx, at, outline, look, rand);
  if (look.beret) paintBeret(ctx, at, rand);
  if (look.glasses) paintGlasses(ctx, px);
  paintGlass(ctx, rand);

  return {
    passes: degrade(full, rand),
    landmarks: points,
    mesh: delaunay(points),
    pose: { yaw: look.yaw, pitch: look.pitch, roll: look.roll },
  };
}

// ------------------------------------------------------------------ paint on top of the sculpture

function path(ctx: Ctx, points: Point[], close = false) {
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (!i) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (close) ctx.closePath();
}

/** Rounded path through the points */
function soft(ctx: Ctx, points: Point[], close = false) {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  if (close) {
    const start = mid(points[points.length - 1], points[0]);
    ctx.moveTo(...start);
    points.forEach((p, i) => ctx.quadraticCurveTo(...p, ...mid(p, points[(i + 1) % points.length])));
    ctx.closePath();
    return;
  }
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    ctx.quadraticCurveTo(...points[i], ...(i === points.length - 2 ? points[i + 1] : mid(points[i], points[i + 1])));
  }
}

function paintBackdrop(ctx: Ctx, rand: () => number) {
  const g = ctx.createRadialGradient(SIZE * 0.42, SIZE * 0.36, 40, SIZE / 2, SIZE / 2, SIZE * 0.78);
  g.addColorStop(0, '#1c313d');
  g.addColorStop(0.55, '#0d1a23');
  g.addColorStop(1, '#04090e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // City lights, out of focus
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const x = rand() * SIZE;
    const y = SIZE * (0.12 + rand() * 0.5);
    const r = 10 + rand() * 30;
    const tint = rand() > 0.45 ? '120, 190, 215' : '225, 176, 108';
    ctx.fillStyle = `rgba(${tint}, ${0.05 + rand() * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function paintCollar(ctx: Ctx, look: Look) {
  const p = (x: number, y: number): Point => [SIZE * (0.5 + x), SIZE * (y - 0.04)];
  ctx.lineJoin = 'round';
  if (look.collar === 'suit') {
    path(ctx, [p(-0.115, 0.862), p(0, 0.975), p(0.115, 0.862), p(0.15, 1.06), p(-0.15, 1.06)], true);
    ctx.fillStyle = '#6f7d86';
    ctx.fill();
    [-1, 1].forEach((s) => {
      path(ctx, [p(s * 0.128, 0.848), p(s * 0.012, 0.955), p(s * 0.075, 1.06), p(s * 0.165, 0.905)], true);
      ctx.fillStyle = s < 0 ? '#a3b0b8' : '#5f6d77';
      ctx.fill();
      path(ctx, [p(s * 0.15, 0.862), p(s * 0.07, 1.06), p(s * 0.27, 1.06), p(s * 0.24, 0.905)], true);
      ctx.fillStyle = s < 0 ? '#1b2630' : '#10171e';
      ctx.fill();
    });
    path(ctx, [p(-0.02, 0.95), p(0.02, 0.95), p(0.032, 1.06), p(-0.032, 1.06)], true);
    ctx.fillStyle = '#1d3444';
    ctx.fill();
  } else if (look.collar === 'field') {
    [-1, 1].forEach((s) => {
      path(ctx, [p(s * 0.145, 0.83), p(s * 0.02, 0.945), p(s * 0.03, 1.06), p(s * 0.19, 1.06), p(s * 0.185, 0.89)], true);
      ctx.fillStyle = s < 0 ? '#4a5140' : '#2b3126';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#b79a4b';
      ctx.fillRect(...p(s * 0.112 - 0.012, 0.93), SIZE * 0.024, SIZE * 0.008);
      ctx.fillRect(...p(s * 0.112 - 0.012, 0.945), SIZE * 0.024, SIZE * 0.008);
    });
  } else {
    path(ctx, [p(-0.138, 0.85), p(0, 0.895), p(0.138, 0.85), p(0.15, 1.06), p(-0.15, 1.06)], true);
    const g = ctx.createLinearGradient(SIZE * 0.36, 0, SIZE * 0.64, 0);
    g.addColorStop(0, '#39454d');
    g.addColorStop(1, '#171d22');
    ctx.fillStyle = g;
    ctx.fill();
    [-1, 1].forEach((s) => {
      path(ctx, [p(s * 0.145, 0.86), p(s * 0.06, 1.06), p(s * 0.3, 1.06), p(s * 0.27, 0.9)], true);
      ctx.fillStyle = s < 0 ? '#232b31' : '#12171b';
      ctx.fill();
    });
  }
}

function paintNostrils(ctx: Ctx, at: (u: number, v: number, lift?: number) => Point) {
  [-1, 1].forEach((s) => {
    const [x, y] = at(s * 0.092, 0.665);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 15);
    g.addColorStop(0, 'rgba(12, 6, 6, 0.85)');
    g.addColorStop(1, 'rgba(12, 6, 6, 0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.5);
    ctx.translate(-x, -y);
    ctx.fillStyle = g;
    ctx.fillRect(x - 15, y - 15, 30, 30);
    ctx.restore();
  });
}

function paintMouth(ctx: Ctx, px: Point[]) {
  soft(ctx, [px[48], px[49], px[50], px[51], px[52], px[53], px[54], px[64], px[63], px[62], px[61], px[60]], true);
  ctx.fillStyle = 'rgba(70, 30, 30, 0.42)';
  ctx.fill();
  soft(ctx, [px[60], px[67], px[66], px[65], px[64], px[54], px[55], px[56], px[57], px[58], px[59], px[48]], true);
  ctx.fillStyle = 'rgba(112, 58, 55, 0.3)';
  ctx.fill();
  soft(ctx, [px[48], px[60], px[61], px[62], px[63], px[64], px[54]]);
  ctx.strokeStyle = 'rgba(30, 12, 12, 0.75)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function paintEyes(ctx: Ctx, px: Point[], look: Look) {
  [36, 42].forEach((first) => {
    const eye = px.slice(first, first + 6);
    const [left, , , right] = eye;
    const cx = (left[0] + right[0]) / 2;
    const cy = (eye[1][1] + eye[2][1] + eye[4][1] + eye[5][1]) / 4;
    const width = right[0] - left[0];
    const almond = () => {
      ctx.beginPath();
      ctx.moveTo(...left);
      ctx.bezierCurveTo(eye[1][0], eye[1][1] - 2.5, eye[2][0], eye[2][1] - 2.5, ...right);
      ctx.bezierCurveTo(eye[4][0], eye[4][1] + 2, eye[5][0], eye[5][1] + 2, ...left);
      ctx.closePath();
    };
    almond();
    ctx.save();
    ctx.clip();
    const white = ctx.createLinearGradient(0, cy - 12, 0, cy + 9);
    white.addColorStop(0, '#3f494e');
    white.addColorStop(0.5, '#98a3a7');
    white.addColorStop(1, '#6d777b');
    ctx.fillStyle = white;
    ctx.fillRect(left[0] - 4, cy - 30, width + 8, 60);
    const r = width * 0.215;
    const gaze = cx + (look.yaw > 0 ? 1 : -1) * width * 0.045;
    const iris = ctx.createRadialGradient(gaze, cy + r * 0.3, r * 0.2, gaze, cy, r);
    iris.addColorStop(0, '#5d4636');
    iris.addColorStop(0.78, '#2c1f19');
    iris.addColorStop(1, '#0c0909');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(gaze, cy - 1, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#050404';
    ctx.beginPath();
    ctx.arc(gaze, cy - 1, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
    // Shadow of the lid, catch light
    const lid = ctx.createLinearGradient(0, eye[1][1] - 4, 0, cy + 1);
    lid.addColorStop(0, 'rgba(5, 5, 8, 0.85)');
    lid.addColorStop(1, 'rgba(5, 5, 8, 0)');
    ctx.fillStyle = lid;
    ctx.fillRect(left[0] - 4, cy - 30, width + 8, 32);
    ctx.fillStyle = 'rgba(240, 250, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(gaze - r * 0.38, cy - r * 0.42, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(left[0] - 1, left[1]);
    ctx.bezierCurveTo(eye[1][0], eye[1][1] - 4, eye[2][0], eye[2][1] - 4, right[0], right[1]);
    ctx.strokeStyle = 'rgba(14, 9, 9, 0.9)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left[0] + 2, left[1] - 6);
    ctx.bezierCurveTo(eye[1][0], eye[1][1] - 12, eye[2][0], eye[2][1] - 12, right[0] - 3, right[1] - 8);
    ctx.strokeStyle = 'rgba(40, 22, 20, 0.42)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...left);
    ctx.bezierCurveTo(eye[5][0], eye[5][1] + 3, eye[4][0], eye[4][1] + 3, ...right);
    ctx.strokeStyle = 'rgba(50, 26, 24, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  });
}

function paintBrows(ctx: Ctx, px: Point[], look: Look, rand: () => number) {
  const tone = Math.round(14 + look.hairTone * 190);
  [px.slice(17, 22), px.slice(22, 27).reverse()].forEach((brow, side) => {
    // From the outer end to the inner end
    for (let i = 0; i < 420; i++) {
      const s = rand() * 3.98;
      const k = Math.floor(s);
      const f = s - k;
      const x = brow[k][0] + (brow[k + 1][0] - brow[k][0]) * f;
      const y = brow[k][1] + (brow[k + 1][1] - brow[k][1]) * f;
      const inner = s / 4;
      const thick = (3 + 8 * Math.sin(Math.min(1, inner * 1.2 + 0.1) * Math.PI * 0.62)) * look.brow;
      const oy = (rand() - 0.42) * thick;
      const lean = (side ? 1 : -1) * (8 - inner * 6);
      ctx.strokeStyle = `rgba(${tone}, ${tone - 3}, ${tone - 4}, ${0.16 + rand() * 0.3})`;
      ctx.lineWidth = 1 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y + oy + 2);
      ctx.quadraticCurveTo(x + lean * 0.5, y + oy - 1 - inner * 3, x + lean, y + oy - 1 - inner * 4);
      ctx.stroke();
    }
  });
}

function paintStubble(ctx: Ctx, at: (u: number, v: number, lift?: number) => Point, outline: (v: number) => number, look: Look, rand: () => number) {
  const count = Math.round(2600 * look.stubble);
  for (let i = 0; i < count; i++) {
    const v = 0.68 + rand() * 0.84;
    const u = (rand() * 2 - 1) * outline(v) * 0.96;
    const a = Math.abs(u);
    const lips = sq(u / 0.4) + sq((v - 1.04) / 0.115) < 1;
    const cheek = v < 1.0 - a * 0.1 && a < 0.62 && !(v > 0.74 && a < 0.36);
    if (lips || cheek) continue;
    const [x, y] = at(u, v);
    ctx.strokeStyle = `rgba(16, 13, 13, ${0.16 + rand() * 0.34})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + u * 3 + (rand() - 0.5) * 2, y + 3.5 + rand() * 3);
    ctx.stroke();
  }
}

function paintHair(ctx: Ctx, at: (u: number, v: number, lift?: number) => Point, outline: (v: number) => number, look: Look, rand: () => number) {
  const partU = look.hair === 'parted' ? 0.34 : look.hair === 'swept' ? -0.42 : 0.05;
  const count = look.hair === 'cropped' ? 2600 : 1900;
  const long = look.hair === 'cropped' ? 0.09 : look.hair === 'swept' ? 0.5 : 0.42;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const v0 = -1.56 + rand() * 1.62;
    const w = outline(v0);
    let u = (rand() * 2 - 1) * w * 0.985;
    let v = v0;
    if (v > HAIRLINE(Math.abs(u)) + rand() * rand() * 0.07) continue;
    const line: Point[] = [at(u, v, 0.02)];
    const steps = 6;
    for (let s = 0; s < steps; s++) {
      // Away from the parting, bending along the skull towards the sides
      let du = u - partU;
      let dv = v + 0.66;
      const len = Math.hypot(du, dv) || 1;
      du /= len;
      dv /= len;
      const turn = smooth(0.35, 1.05, Math.abs(u) / 1.02);
      du = du * (1 - turn) + Math.sign(u) * 0.1 * turn;
      dv = dv * (1 - turn) + turn;
      if (look.hair === 'cropped') {
        du = (rand() - 0.5) * 0.7 + u * 0.4;
        dv = -0.7;
      }
      const move = (long / steps) * (0.6 + rand() * 0.6);
      const nu = u + du * move;
      const nv = v + dv * move;
      if (Math.abs(nu) > outline(nv) * 1.01 || nv > HAIRLINE(Math.abs(nu)) + 0.03) break;
      u = nu;
      v = nv;
      line.push(at(u, v, 0.02));
    }
    if (line.length < 2) continue;
    const light = clamp01(0.75 - (line[0][0] / SIZE - 0.36) * 2.6 - Math.abs(line[0][1] / SIZE - 0.2) * 2.4);
    const tone = 6 + look.hairTone * 190 + light * light * (52 + look.hairTone * 260) * rand();
    ctx.strokeStyle = `rgba(${tone * 1.0}, ${tone * 0.96}, ${tone * 0.95}, ${0.25 + rand() * 0.4})`;
    ctx.lineWidth = 1 + rand() * 1.5;
    soft(ctx, line.length > 2 ? line : [line[0], line[0], line[1]]);
    ctx.stroke();
  }
  if (look.hair !== 'swept') return;
  // Fringe across the forehead
  for (let i = 0; i < 260; i++) {
    const f = rand();
    const start = -0.36 + f * 0.95;
    const reach = 0.16 + rand() * 0.2;
    const line = [
      at(start, -0.86 - rand() * 0.1, 0.05),
      at(start + 0.09, -0.8 + reach * 0.35, 0.07),
      at(start + 0.17, -0.82 + reach, 0.05),
      at(start + 0.21, -0.8 + reach * 1.25, 0.03),
    ];
    const tone = 7 + look.hairTone * 190 + rand() * 24 * (1 - f);
    ctx.strokeStyle = `rgba(${tone}, ${tone * 0.96}, ${tone * 0.95}, ${0.35 + rand() * 0.45})`;
    ctx.lineWidth = 1 + rand() * 1.9;
    soft(ctx, line);
    ctx.stroke();
  }
}

function paintBeret(ctx: Ctx, at: (u: number, v: number, lift?: number) => Point, rand: () => number) {
  const rim: Point[] = [];
  for (let k = 0; k <= 12; k++) {
    const u = -1.06 + (k / 12) * 2.12;
    rim.push(at(u, -0.68 - 0.13 * Math.cos(u * 1.3), 0.06));
  }
  const [x1, y1] = rim[0];
  const [x2, y2] = rim[12];
  const top = SIZE * 0.115;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(x1 - 34, y1 - 96, x1 + 62, top - 14, SIZE * 0.52, top);
  ctx.bezierCurveTo(x2 + 24, top + 14, x2 + 118, y2 - 96, x2 + 62, y2 - 4);
  ctx.quadraticCurveTo(x2 + 34, y2 + 18, x2, y2);
  for (let k = 11; k >= 0; k--) ctx.lineTo(...rim[k]);
  ctx.closePath();
  const g = ctx.createRadialGradient(SIZE * 0.36, SIZE * 0.17, 20, SIZE * 0.5, SIZE * 0.25, SIZE * 0.36);
  g.addColorStop(0, '#434c3a');
  g.addColorStop(0.45, '#232a1e');
  g.addColorStop(1, '#0b0e09');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 230, 0.05)' : 'rgba(0, 0, 0, 0.1)';
    ctx.fillRect(rand() * SIZE, rand() * SIZE * 0.45, 2, 1.4);
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(SIZE * 0.42, top + 26);
  ctx.quadraticCurveTo(SIZE * 0.62, top + 66, x2 + 50, y2 - 24);
  ctx.stroke();
  ctx.restore();
  path(ctx, rim);
  ctx.strokeStyle = '#141810';
  ctx.lineWidth = 15;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150, 165, 130, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Cap badge
  const [bx, by] = at(-0.42, -0.95, 0.12);
  ctx.fillStyle = '#c9ab58';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 6 : 14;
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(bx + Math.cos(a) * r, by + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function paintGlasses(ctx: Ctx, px: Point[]) {
  const lens = [36, 42].map((first) => {
    const eye = px.slice(first, first + 6);
    const cx = (eye[0][0] + eye[3][0]) / 2;
    const cy = (eye[1][1] + eye[4][1]) / 2 + 5;
    return { x: cx, y: cy, w: (eye[3][0] - eye[0][0]) * 0.86, h: (eye[3][0] - eye[0][0]) * 0.56 };
  });
  lens.forEach(({ x, y, w, h }) => {
    ctx.beginPath();
    ctx.roundRect(x - w, y - h, w * 2, h * 2, h * 0.7);
    const g = ctx.createLinearGradient(x - w, y - h, x + w, y + h);
    g.addColorStop(0, 'rgba(190, 230, 245, 0.26)');
    g.addColorStop(0.38, 'rgba(190, 230, 245, 0.05)');
    g.addColorStop(0.4, 'rgba(190, 230, 245, 0.16)');
    g.addColorStop(0.56, 'rgba(190, 230, 245, 0.02)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#12171b';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(210, 230, 240, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
  ctx.strokeStyle = '#12171b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(lens[0].x + lens[0].w, lens[0].y - 6);
  ctx.quadraticCurveTo((lens[0].x + lens[1].x) / 2, lens[0].y - 18, lens[1].x - lens[1].w, lens[1].y - 6);
  ctx.moveTo(lens[0].x - lens[0].w, lens[0].y - 8);
  ctx.lineTo(px[0][0] - 2, px[0][1] - 4);
  ctx.moveTo(lens[1].x + lens[1].w, lens[1].y - 8);
  ctx.lineTo(px[16][0] + 2, px[16][1] - 4);
  ctx.stroke();
}

/** Everything was filmed through a car window: soft reflection, film grain, vignette */
function paintGlass(ctx: Ctx, rand: () => number) {
  ctx.globalCompositeOperation = 'screen';
  [[0.1, 0.16, 0.05], [0.34, 0.05, 0.035]].forEach(([x, w, alpha]) => {
    path(ctx, [[SIZE * x, 0], [SIZE * (x + w), 0], [SIZE * (x + w - 0.42), SIZE], [SIZE * (x - 0.42), SIZE]], true);
    ctx.fillStyle = `rgba(160, 215, 235, ${alpha})`;
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'overlay';
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.09)';
    ctx.fillRect(rand() * SIZE, rand() * SIZE, 2, 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(SIZE / 2, SIZE * 0.45, SIZE * 0.3, SIZE / 2, SIZE / 2, SIZE * 0.74);
  g.addColorStop(0, 'rgba(2, 6, 10, 0)');
  g.addColorStop(1, 'rgba(2, 6, 10, 0.8)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

// ------------------------------------------------------------------ what each pass has to work with

function degrade(full: HTMLCanvasElement, rand: () => number): HTMLCanvasElement[] {
  const speckle = (ctx: Ctx, size: number, strength: number) => {
    const data = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < data.data.length; i += 4) {
      const d = (rand() - 0.5) * strength;
      for (let c = 0; c < 3; c++) data.data[i + c] += d;
    }
    ctx.putImageData(data, 0, 0);
  };
  // The source was moving: smear it sideways before it hits the coarse sensor
  const [raw, rctx] = makeCanvas(48);
  rctx.fillRect(0, 0, 48, 48);
  rctx.imageSmoothingQuality = 'high';
  for (let k = 0; k < 9; k++) {
    rctx.globalAlpha = 1 / (k + 1);
    rctx.drawImage(full, (k - 4) * 0.62, (k - 4) * 0.12, 48, 48);
  }
  speckle(rctx, 48, 34);

  const [first, fctx] = makeCanvas(96);
  fctx.imageSmoothingQuality = 'high';
  fctx.fillRect(0, 0, 96, 96);
  for (let k = 0; k < 3; k++) {
    fctx.globalAlpha = 1 / (k + 1);
    fctx.drawImage(full, (k - 1) * 0.6, 0, 96, 96);
  }
  speckle(fctx, 96, 20);

  const [second, sctx] = makeCanvas(256);
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(full, 0, 0, 256, 256);
  speckle(sctx, 256, 9);
  return [raw, first, second, full];
}

// ------------------------------------------------------------------ Delaunay triangulation (Bowyer-Watson)

function delaunay(points: Point[]): Array<[number, number, number]> {
  const count = points.length;
  // Mirror-perfect rows make cocircular quads; a tiny nudge settles them
  const all: Point[] = points.map(([x, y], i): Point => [x + ((i * 7919) % 97) * 1e-6, y + ((i * 104729) % 89) * 1e-6]);
  all.push([-9, -9], [10, -9], [0.5, 12]);
  let triangles: Array<[number, number, number]> = [[count, count + 1, count + 2]];
  const inCircle = ([a, b, c]: [number, number, number], [x, y]: Point) => {
    const [ax, ay] = [all[a][0] - x, all[a][1] - y];
    const [bx, by] = [all[b][0] - x, all[b][1] - y];
    const [dx, dy] = [all[c][0] - x, all[c][1] - y];
    const det =
      (ax * ax + ay * ay) * (bx * dy - dx * by) - (bx * bx + by * by) * (ax * dy - dx * ay) + (dx * dx + dy * dy) * (ax * by - bx * ay);
    const turn = (all[b][0] - all[a][0]) * (all[c][1] - all[a][1]) - (all[c][0] - all[a][0]) * (all[b][1] - all[a][1]);
    return turn > 0 ? det > 0 : det < 0;
  };
  for (let i = 0; i < count; i++) {
    const bad = triangles.filter((t) => inCircle(t, all[i]));
    const edges = bad.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]]);
    const rim = edges.filter(([a, b], k) => !edges.some(([x, y], m) => m !== k && ((x === a && y === b) || (x === b && y === a))));
    triangles = triangles.filter((t) => !bad.includes(t));
    rim.forEach(([a, b]) => triangles.push([a, b, i]));
  }
  return triangles
    .filter((t) => t.every((i) => i < count))
    .sort((a, b) => Math.min(...a) - Math.min(...b));
}

const cache = new Map<string, Portrait>();

/** Takes some 100 ms for a new face, nothing after that */
export function getPortrait(code: string): Portrait {
  let portrait = cache.get(code);
  if (!portrait) {
    portrait = renderPortrait(code);
    // LIVE-OPS keeps bringing new subjects; only the last few are worth keeping
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(code, portrait);
  }
  return portrait;
}
