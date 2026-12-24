// What flies around the HQ-9 battery. Positions are pure functions of time, so the scope can ask
// where a contact was when the beam last went over it, and on the passes before that.

import { ModuleSimulationState } from '../types/console';
import { along } from './satelliteSites';

type Point = [number, number];
type RadarState = ModuleSimulationState['radar'];

export type Side = 'hostile' | 'neutral' | 'own' | 'ghost';

export interface Contact {
  id: string;
  side: Side;
  type: string;
  /** Flight level (hundreds of feet) */
  level: number;
  knots: number;
  /** Kilometres east and north of the radar */
  at(sec: number): Point;
}

/** Radius of the scope */
export const RANGE_KM = 300;
/** One turn of the antenna (15 rpm) */
export const SWEEP_S = 4;
const TURN = Math.PI * 2;

/** Compass bearing in radians, clockwise from north */
export const bearingOf = ([x, y]: Point) => (Math.atan2(x, y) + TURN) % TURN;
export const sweepAt = (sec: number) => ((sec / SWEEP_S) % 1) * TURN;

/** Seconds since the beam was last on this contact */
export function sincePainted(contact: Contact, sec: number): number {
  return (((sweepAt(sec) - bearingOf(contact.at(sec)) + TURN) % TURN) / TURN) * SWEEP_S;
}

/** Closing speed in knots, positive when it comes nearer */
export function rangeRate(contact: Contact, sec: number): number {
  const [x, y] = contact.at(sec);
  const [nx, ny] = contact.at(sec + 0.2);
  const step = Math.hypot(nx - x, ny - y) || 1;
  return (contact.knots * (Math.hypot(x, y) - Math.hypot(nx, ny))) / step;
}

/** Holding pattern */
const racetrack =
  (cx: number, cy: number, rx: number, ry: number, tilt: number, seconds: number) =>
  (sec: number): Point => {
    const a = (sec / seconds) * TURN;
    const [x, y] = [Math.cos(a) * rx, Math.sin(a) * ry];
    return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)];
  };

/** Airliner that crosses the scope and comes back as the next one */
const airway =
  (from: Point, to: Point, seconds: number, phase: number) =>
  (sec: number): Point => {
    const u = (sec / seconds + phase) % 1;
    return [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u];
  };

export const OWN_ID = 'BW-UAV';

const TRAFFIC: Contact[] = [
  { id: OWN_ID, side: 'own', type: 'LO-UAV', level: 410, knots: 210, at: racetrack(-138, -112, 44, 22, 0.5, 86) },
  { id: 'TRK-01', side: 'hostile', type: 'J-16', level: 290, knots: 480, at: racetrack(142, 96, 58, 24, 0.6, 66) },
  { id: 'TRK-02', side: 'hostile', type: 'J-16', level: 270, knots: 470, at: racetrack(-96, 122, 54, 22, -0.4, 72) },
  { id: 'TRK-03', side: 'neutral', type: 'A332', level: 360, knots: 455, at: airway([-296, 30], [292, -96], 150, 0.62) },
  { id: 'TRK-04', side: 'hostile', type: 'KJ-500', level: 250, knots: 300, at: racetrack(18, 226, 76, 18, 0.1, 118) },
  { id: 'TRK-05', side: 'hostile', type: 'Z-10', level: 20, knots: 130, at: racetrack(78, -62, 26, 14, 1.1, 54) },
  { id: 'TRK-06', side: 'neutral', type: 'B77L', level: 340, knots: 470, at: airway([236, 186], [-120, -274], 170, 0.86) },
];

/** Way out through the battery once its interlock is ours */
export const CORRIDOR: Point[] = [[-232, -190], [-104, -76], [34, 74], [112, 278]];
export const CORRIDOR_KM = 40;

const FRIENDS: Contact[] = [
  ['EXFIL-01', 'C-2', 240, 390],
  [OWN_ID, 'LO-UAV', 410, 210],
  ['KITE-02', 'F-15J', 300, 460],
  ['KITE-03', 'F-15J', 300, 460],
].map(([id, type, level, knots], i) => ({
  id: id as string,
  side: 'own',
  type: type as string,
  level: level as number,
  knots: knots as number,
  at: (sec) => {
    const p = along(CORRIDOR, (sec / 78 + 0.62 - i * 0.15 + 1) % 1);
    return [p.x, p.y];
  },
}));

/** False targets of a DRFM jammer: copies of one echo, evenly spaced along a bearing, walking in or out */
function ghosts(count: number): Contact[] {
  return Array.from({ length: count }, (_, g): Contact => {
    const string = Math.floor(g / 4);
    const way = string % 2 ? -1 : 1;
    return {
      id: `GHOST-${g + 10}`,
      side: 'ghost',
      type: 'DRFM',
      level: 210 + ((g * 37) % 190),
      knots: 300 + ((g * 71) % 320),
      at: (sec) => {
        const bearing = 0.42 + string * 1.045 + sec * (0.03 + string * 0.006) * way;
        const range = 48 + (g % 4) * 62 + ((((sec * 5.5 + string * 23) * way) % 62) + 62) % 62;
        return [Math.sin(bearing) * range, Math.cos(bearing) * range];
      },
    };
  });
}

/** Everything on the scope in this mode; `count` is what the storyline says */
export function contactsFor(mode: RadarState['mode'], count: number): Contact[] {
  if (mode === 'MASTER_OVERRIDE') return FRIENDS.slice(0, Math.max(1, count));
  if (mode === 'DRFM_JAMMING') return [...TRAFFIC, ...ghosts(count)];
  return TRAFFIC.slice(0, Math.max(1, count));
}

// ------------------------------------------------------------------ raw video

const PLATE = 720;
const plates = new Map<string, HTMLCanvasElement>();

/** Short arcs, the shape every echo has on a scope */
function echoes(count: number, place: (rand: () => number) => { bearing: number; range: number; width: number; level: number }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PLATE;
  const ctx = canvas.getContext('2d')!;
  let seed = 90210;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.strokeStyle = '#fff';
  for (let i = 0; i < count; i++) {
    const { bearing, range, width, level } = place(rand);
    ctx.globalAlpha = level;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.arc(PLATE / 2, PLATE / 2, (range * PLATE) / 2, bearing, bearing + width);
    ctx.stroke();
  }
  return canvas;
}

/** Ground clutter with mountain ridges, or receiver noise, in the colour of the scope */
export function rawVideo(kind: 'clutter' | 'noise', color: string): HTMLCanvasElement {
  const key = `${kind}|${color}`;
  const cached = plates.get(key);
  if (cached) return cached;
  const canvas =
    kind === 'noise'
      ? echoes(3200, (rand) => ({ bearing: rand() * TURN, range: 0.04 + Math.sqrt(rand()) * 0.95, width: 0.015 + rand() * 0.05, level: 0.15 + rand() * 0.7 }))
      : echoes(2100, (rand) => {
          const i = rand();
          if (i < 0.42) {
            const range = 0.02 + rand() ** 2 * 0.2;
            return { bearing: rand() * TURN, range, width: 0.03 + rand() * 0.09, level: 0.55 * (1 - range * 4) + 0.12 };
          }
          if (i < 0.9) {
            const ridge = Math.floor(rand() * 6);
            const u = rand();
            const bearing = ridge * 1.17 + u * (0.45 + (ridge % 3) * 0.22);
            const range = 0.34 + ((ridge * 0.23) % 0.5) + Math.sin(u * 9 + ridge) * 0.035 + Math.sin(u * 23) * 0.014 + rand() ** 2 * 0.06;
            return { bearing, range, width: 0.01 + rand() * 0.035, level: 0.16 + rand() * 0.5 };
          }
          return { bearing: rand() * TURN, range: 0.2 + rand() * 0.78, width: 0.008 + rand() * 0.014, level: 0.1 + rand() * 0.3 };
        });
  const ctx = canvas.getContext('2d')!;
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, PLATE, PLATE);
  plates.set(key, canvas);
  return canvas;
}
