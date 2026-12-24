import React, { useMemo, useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import {
  bearingOf,
  Contact,
  contactsFor,
  CORRIDOR,
  CORRIDOR_KM,
  RANGE_KM,
  rangeRate,
  rawVideo,
  Side,
  sincePainted,
  SWEEP_S,
  sweepAt,
} from '../../fx/radarScope';
import { along } from '../../fx/satelliteSites';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

type RadarState = ModuleSimulationState['radar'];
type Mode = RadarState['mode'];
type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

interface RadarModuleProps {
  state: RadarState;
  onChangeMode: (mode: Mode) => void;
}

const TURN = Math.PI * 2;
/** Canvas angles start at east, bearings at north */
const NORTH = -Math.PI / 2;
const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const PAPER = '#e6f8ff';
const PLATE = 'rgba(3, 9, 16, 0.8)';

const MODES: Array<{ id: Mode; button: string; color: string; rgb: string; status: string }> = [
  { id: 'SCANNING', button: 'SCAN', color: '#00f0ff', rgb: '0, 240, 255', status: 'TRACK WHILE SCAN' },
  { id: 'TRACK_LOCK', button: 'LOCK', color: '#ffb020', rgb: '255, 176, 32', status: 'FCR LOCK // HT-233' },
  { id: 'DRFM_JAMMING', button: 'JAM', color: '#ff2a4b', rgb: '255, 42, 75', status: 'RECEIVER SATURATED' },
  { id: 'MASTER_OVERRIDE', button: 'SEIZE', color: '#00ff88', rgb: '0, 255, 136', status: 'WEAPONS HOLD' },
];

const SIDE_COLORS: Record<Side, string> = { hostile: '#ff5a72', neutral: '#ffc65c', own: '#00ff88', ghost: '#ff2a4b' };

interface View {
  mode: Mode;
  /** When the mode was entered */
  since: number;
  selected: string | null;
  hover: string | null;
}

interface Scope {
  cx: number;
  cy: number;
  r: number;
  /** Pixels per kilometre */
  km: number;
  at: (p: Point) => Point;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const degrees = (bearing: number) => String(Math.round((bearing / TURN) * 360) % 360).padStart(3, '0');

export const RadarModule: React.FC<RadarModuleProps> = ({ state, onChangeMode }) => {
  const { mode, threatCount } = state;
  const contacts = useMemo(() => contactsFor(mode, threatCount), [mode, threatCount]);
  const view = useRef<View>({ mode, since: -1e6, selected: null, hover: null });

  const canvasRef = useCanvasLoop((frame) => {
    const v = view.current;
    if (v.mode !== mode) Object.assign(v, { mode, since: frame.t, selected: null });
    drawRadar(frame, v, contacts);
  });

  const select = () => {
    const v = view.current;
    if (v.hover) soundEngine.playUiClick();
    v.selected = v.hover === v.selected ? null : v.hover;
  };

  const jamming = mode === 'DRFM_JAMMING';
  return (
    <div className="bw-mod-radar">
      <div className="bw-mod-toolbar">
        <div className="bw-radar-status">
          <span className={`bw-status-pill bw-mode-${mode.toLowerCase()}`}>{mode.replace('_', ' ')}</span>
          <span className="bw-radar-meta">
            X-BAND 9.45GHz • TRACKS: {jamming ? contacts.length - threatCount : contacts.length}
            {jamming && ` • FALSE: ${threatCount}`}
          </span>
        </div>
        <div className="bw-btn-group">
          {MODES.map(({ id, button }) => (
            <button
              key={id}
              type="button"
              className={`bw-mini-btn ${mode === id ? 'is-active' : ''}`}
              onClick={() => onChangeMode(id)}
            >
              {button}
            </button>
          ))}
        </div>
      </div>
      <div className="bw-radar-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas bw-aim-canvas" onClick={select} title="Click a track to select it" />
      </div>
    </div>
  );
};

function drawRadar(frame: CanvasFrame, v: View, contacts: Contact[]) {
  const { ctx, w, h, t, pointer } = frame;
  const { color, rgb, status } = MODES.find((m) => m.id === v.mode)!;
  const sec = t / 1000;
  const age = (t - v.since) / 1000;
  const jamming = v.mode === 'DRFM_JAMMING';

  // The scope is round: a wide window has room for the track file next to it
  const side = w > 430 && h > 200 && w > h * 1.22 ? clamp(w - h, 178, 236) : 0;
  const span = Math.min(w - side, h);
  const r = Math.max(20, span / 2 - (span > 190 ? 20 : 6));
  const km = r / RANGE_KM;
  const [cx, cy] = [(w - side) / 2, h / 2];
  const scope: Scope = { cx, cy, r, km, at: ([x, y]) => [cx + x * km, cy - y * km] };

  ctx.fillStyle = '#03070c';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TURN);
  ctx.clip();
  drawVideo(ctx, scope, contacts, sec, color, rgb);
  if (jamming) drawStrobes(ctx, scope, bearingOf(contacts[0].at(sec)), t, age);
  if (v.mode === 'MASTER_OVERRIDE') drawCorridor(ctx, scope, t, age);
  ctx.restore();
  const gridLabels = drawGrid(ctx, scope, color, rgb, v.mode === 'TRACK_LOCK');

  // Under fire control the beam stays on one contact: ours, unless another one is picked
  const locked = v.mode === 'TRACK_LOCK' ? (contacts.find((c) => c.id === v.selected) ?? contacts[0]) : undefined;
  if (locked) drawBeam(ctx, scope, locked.at(sec), t, age, color, rgb);

  // False targets come up one after the other
  const visible = jamming ? contacts.slice(0, contacts.length - Math.round(contacts.length * 0.8 * (1 - clamp(age / 1.6, 0, 1)))) : contacts;
  const spots = drawContacts(frame, v, scope, visible, sec, locked, gridLabels);

  let hover: string | null = null;
  if (pointer.inside) {
    const near = spots
      .map(({ contact, x, y }) => ({ id: contact.id, d: Math.hypot(x - pointer.x, y - pointer.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 15) hover = near.id;
  }

  if (span > 190) {
    text(ctx, status, 8, 13, color, 'left', 600);
    text(ctx, `${Math.round(60 / SWEEP_S)} RPM`, w - side - 8, 13, 'rgba(200, 225, 240, 0.6)', 'right');
    text(ctx, 'PRF 3.2kHz', 8, h - 6, 'rgba(200, 225, 240, 0.6)');
    text(ctx, jamming ? `J/S +${(23.6 + Math.sin(sec * 3) * 0.8).toFixed(1)}dB` : `S/N ${(18.2 + Math.sin(sec) * 0.6).toFixed(1)}dB`, w - side - 8, h - 6, jamming ? color : 'rgba(200, 225, 240, 0.6)', 'right');
  }
  if (side) hover = drawTrackFile(frame, v, contacts, sec, w - side, side, color, locked, jamming) ?? hover;
  v.hover = hover;
}

function text(ctx: Ctx, value: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left', weight = 500, size = 9) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.textAlign = 'left';
}

/** Raw returns, fading since the beam last lit them */
function drawVideo(ctx: Ctx, { cx, cy, r, at }: Scope, contacts: Contact[], sec: number, color: string, rgb: string) {
  const [x, y, size] = [cx - r, cy - r, r * 2];
  const glass = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  glass.addColorStop(0, `rgba(${rgb}, 0.15)`);
  glass.addColorStop(1, `rgba(${rgb}, 0.035)`);
  ctx.fillStyle = glass;
  ctx.fillRect(x, y, size, size);
  ctx.globalAlpha = 0.8;
  ctx.drawImage(rawVideo('clutter', color), x, y, size, size);
  ctx.globalAlpha = 1;

  ctx.lineCap = 'round';
  contacts.forEach((c) => {
    const [px, py] = at(c.at(sec - sincePainted(c, sec)));
    const range = Math.hypot(px - cx, py - cy);
    const angle = Math.atan2(py - cy, px - cx);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = clamp(r * 0.022, 1.6, 4.5);
    ctx.beginPath();
    ctx.arc(cx, cy, range, angle - 0.035, angle + 0.035);
    ctx.stroke();
  });
  ctx.lineCap = 'butt';

  const sweep = sweepAt(sec) + NORTH;
  const phosphor = ctx.createConicGradient(sweep, cx, cy);
  phosphor.addColorStop(0, 'rgba(3, 7, 12, 0.88)');
  phosphor.addColorStop(0.55, 'rgba(3, 7, 12, 0.62)');
  phosphor.addColorStop(1, 'rgba(3, 7, 12, 0)');
  ctx.fillStyle = phosphor;
  ctx.fillRect(x, y, size, size);
  const beam = ctx.createConicGradient(sweep, cx, cy);
  beam.addColorStop(0, `rgba(${rgb}, 0)`);
  beam.addColorStop(0.8, `rgba(${rgb}, 0)`);
  beam.addColorStop(1, `rgba(${rgb}, 0.4)`);
  ctx.fillStyle = beam;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweep) * r, cy + Math.sin(sweep) * r);
  ctx.stroke();
}

/** Jamming noise enters through the main lobe, and weaker through the side lobes */
function drawStrobes(ctx: Ctx, { cx, cy, r }: Scope, bearing: number, t: number, age: number) {
  const noise = rawVideo('noise', '#ff2a4b');
  const piece = Math.floor(t / 60) * 2.4;
  [[0, 0.17, 1], [-0.7, 0.09, 0.6], [0.7, 0.09, 0.6], [1.5, 0.06, 0.4], [-1.5, 0.06, 0.4], [Math.PI, 0.05, 0.35]].forEach(([offset, half, level], i) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(bearing + NORTH + offset);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -half, half);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = level * clamp(age * 2, 0, 1) * (0.75 + 0.25 * Math.sin(t * 0.021 + i * 2));
    ctx.fillStyle = 'rgba(255, 42, 75, 0.2)';
    ctx.fillRect(0, -r, r, r * 2);
    ctx.rotate(piece + i);
    ctx.drawImage(noise, -r, -r, r * 2, r * 2);
    ctx.restore();
  });
}

function drawCorridor(ctx: Ctx, { km, at, r }: Scope, t: number, age: number) {
  const open = 1 - (1 - clamp(age / 1.1, 0, 1)) ** 3;
  const edge = (hand: number) =>
    CORRIDOR.map((p, i) => {
      const [a, b] = [CORRIDOR[Math.max(0, i - 1)], CORRIDOR[Math.min(CORRIDOR.length - 1, i + 1)]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const off = (hand * open * CORRIDOR_KM) / 2 / Math.hypot(dx, dy);
      return at([p[0] - dy * off, p[1] + dx * off]);
    });
  const [left, right] = [edge(1), edge(-1)];
  ctx.fillStyle = 'rgba(0, 255, 136, 0.13)';
  ctx.beginPath();
  [...left, ...right.slice().reverse()].forEach((p) => ctx.lineTo(...p));
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([7, 5]);
  ctx.lineDashOffset = -t * 0.02;
  [left, right].forEach((line) => {
    ctx.beginPath();
    line.forEach((p) => ctx.lineTo(...p));
    ctx.stroke();
  });
  ctx.setLineDash([]);
  // Chevrons run along the way out
  const size = CORRIDOR_KM * km * 0.2;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 11; i++) {
    const u = (i / 11 + t * 0.00007) % 1;
    const p = along(CORRIDOR, u);
    ctx.save();
    ctx.translate(...at([p.x, p.y]));
    ctx.rotate(-p.turn);
    ctx.globalAlpha = Math.sin(u * Math.PI) * 0.6 * open;
    ctx.beginPath();
    ctx.moveTo(-size, -size);
    ctx.lineTo(0, 0);
    ctx.lineTo(-size, size);
    ctx.stroke();
    ctx.restore();
  }
  if (r > 110) {
    const [x, y] = at([-160, -118]);
    text(ctx, 'IFF SAFE CORRIDOR', x - 6, y - 14, 'rgba(0, 255, 136, 0.85)', 'right', 600, 8.5);
  }
}

/** Rings, bearings and the battery; returns where the captions stand */
function drawGrid(ctx: Ctx, { cx, cy, r, km }: Scope, color: string, rgb: string, engage: boolean): Box[] {
  const captions: Box[] = [];
  const caption = (value: string, x: number, y: number, tint: string, weight = 600) => {
    text(ctx, value, x, y, tint, 'center', weight, 8.5);
    captions.push({ x: x - value.length * 2.6 - 2, y: y - 9, w: value.length * 5.2 + 4, h: 12 });
  };
  const ring = (radius: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TURN);
    ctx.stroke();
  };
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = `rgba(${rgb}, 0.24)`;
  [0.25, 0.5, 0.75].forEach((k) => ring(r * k));
  ctx.strokeStyle = `rgba(${rgb}, 0.12)`;
  ctx.beginPath();
  for (let deg = 0; deg < 360; deg += 30) {
    const a = (deg / 360) * TURN;
    ctx.moveTo(cx + Math.cos(a) * r * 0.05, cy + Math.sin(a) * r * 0.05);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ring(r);

  if (r > 60) {
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 10) {
      const a = (deg / 360) * TURN;
      const inner = r - (deg % 30 ? 4 : 8);
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  if (engage && r > 60) {
    ctx.setLineDash([3, 5]);
    ring(200 * km);
    ctx.setLineDash([]);
    if (r > 110) caption('WEZ 200km', cx, cy + 200 * km + 10, color);
  }
  if (r > 72) {
    for (let deg = 0; deg < 360; deg += r > 120 ? 30 : 90) {
      const a = (deg / 360) * TURN + NORTH;
      const [x, y] = [cx + Math.cos(a) * (r + 11), cy + Math.sin(a) * (r + 11) + 3];
      caption(String(deg).padStart(3, '0'), x, y, deg % 90 ? `rgba(${rgb}, 0.5)` : color);
    }
    [75, 150, 225].forEach((range) => caption(`${range}`, cx + 12, cy - range * km - 3, 'rgba(200, 225, 240, 0.55)', 500));
  }
  // The battery
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx + 4.5, cy + 3.5);
  ctx.lineTo(cx - 4.5, cy + 3.5);
  ctx.closePath();
  ctx.fill();
  return captions;
}

/** Pencil beam of the engagement radar and the brackets closing on its target */
function drawBeam(ctx: Ctx, { cx, cy, r, at }: Scope, target: Point, t: number, age: number, color: string, rgb: string) {
  const [x, y] = at(target);
  const angle = bearingOf(target) + NORTH;
  const reach = Math.hypot(x - cx, y - cy);
  const grow = 1 - (1 - clamp(age / 0.6, 0, 1)) ** 3;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, `rgba(${rgb}, 0.1)`);
  g.addColorStop(clamp(reach / r, 0.02, 0.98), `rgba(${rgb}, ${0.4 + Math.sin(t * 0.012) * 0.1})`);
  g.addColorStop(1, `rgba(${rgb}, 0.02)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r * grow, angle - 0.045, angle + 0.045);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([5, 6]);
  ctx.lineDashOffset = -t * 0.06;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + (x - cx) * grow, cy + (y - cy) * grow);
  ctx.stroke();
  ctx.setLineDash([]);

  const size = clamp(r * 0.075, 7, 13) * (1 + (1 - clamp(age / 0.9, 0, 1)) ** 3 * 5) + Math.sin(t * 0.008);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
    ctx.moveTo(x + sx * size, y + sy * size * 0.45);
    ctx.lineTo(x + sx * size, y + sy * size);
    ctx.lineTo(x + sx * size * 0.45, y + sy * size);
  });
  ctx.stroke();
}

interface Spot {
  contact: Contact;
  x: number;
  y: number;
}

function drawContacts({ ctx, w, h }: CanvasFrame, v: View, scope: Scope, contacts: Contact[], sec: number, locked: Contact | undefined, captions: Box[]): Spot[] {
  const { cx, cy, r, at } = scope;
  const roomy = r > 62;
  const spots = contacts.map((contact) => {
    const live = contact === locked;
    const since = live ? 0 : sincePainted(contact, sec);
    const when = sec - since;
    const [x, y] = at(contact.at(when));
    const [nx, ny] = at(contact.at(when + 0.5));
    const length = 7 + contact.knots * 0.02;
    const step = Math.hypot(nx - x, ny - y) || 1;
    return { contact, x, y, when, since, dx: ((nx - x) / step) * length, dy: ((ny - y) / step) * length, light: live ? 1 : Math.max(0.34, Math.exp((-since / SWEEP_S) * 1.3)) };
  });

  spots.forEach(({ contact, x, y, when, since, dx, dy, light }) => {
    const ghost = contact.side === 'ghost';
    const color = SIDE_COLORS[contact.side];
    ctx.fillStyle = color;
    if (roomy && !ghost) {
      // Where the last passes saw it
      let last: Point = [x, y];
      for (let k = 1; k <= 6; k++) {
        const p = at(contact.at(when - k * SWEEP_S));
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > r * 0.3) break;
        ctx.globalAlpha = light * (0.75 - k * 0.1);
        ctx.fillRect(p[0] - 1, p[1] - 1, 2, 2);
        last = p;
      }
    }
    ctx.globalAlpha = light;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    drawSymbol(ctx, contact.side, x, y, roomy ? 5 : 3);
    ctx.stroke();
    if (!ghost) ctx.fillRect(x - 1, y - 1, 2, 2);
    if (roomy && !ghost) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    if (since < 0.32 && contact !== locked) {
      ctx.globalAlpha = 1 - since / 0.32;
      ctx.beginPath();
      ctx.arc(x, y, 5 + since * 34, 0, TURN);
      ctx.stroke();
    }
    if (contact.id === v.hover || contact.id === v.selected) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, TURN);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });

  if (r > 78) {
    // Labels go where nothing else is, the interesting ones first; the rest waits for the pointer
    const taken = [...captions, ...spots.map(({ x, y }): Box => ({ x: x - 6, y: y - 6, w: 12, h: 12 }))];
    const rank = ({ contact }: Spot) =>
      contact.id === v.hover || contact.id === v.selected || contact === locked ? 0 : contact.side === 'own' ? 1 : contact.side === 'ghost' ? 3 : 2;
    [...spots].sort((a, b) => rank(a) - rank(b)).forEach(({ contact, x, y, light }, i) => {
      const first = rank({ contact, x, y }) === 0;
      const ghost = contact.side === 'ghost';
      if (ghost && !first && (r < 120 || i % 4)) return;
      const lines = [contact === locked ? `${contact.id} LOCK` : contact.id];
      if (first || (r > 190 && !ghost)) lines.push(`${contact.type} FL${String(contact.level).padStart(3, '0')} ${contact.knots}kt`);
      placeLabel(ctx, lines, x, y, SIDE_COLORS[contact.side], first ? 1 : Math.max(0.6, light), first, taken, { x: 2, y: 18, w: 2 * cx - 4, h: Math.min(h, 2 * cy) - 34 }, w);
    });
  }
  return spots;
}

/** NTDS symbols: hostile under a tent, friend under an arch, unknown under a bracket */
function drawSymbol(ctx: Ctx, side: Side, x: number, y: number, s: number) {
  if (side === 'hostile') {
    ctx.moveTo(x - s, y + s * 0.4);
    ctx.lineTo(x, y - s);
    ctx.lineTo(x + s, y + s * 0.4);
  } else if (side === 'own') {
    ctx.arc(x, y, s, Math.PI, 0);
  } else if (side === 'neutral') {
    ctx.moveTo(x - s, y + s * 0.4);
    ctx.lineTo(x - s, y - s * 0.8);
    ctx.lineTo(x + s, y - s * 0.8);
    ctx.lineTo(x + s, y + s * 0.4);
  } else {
    ctx.rect(x - s * 0.7, y - s * 0.7, s * 1.4, s * 1.4);
  }
}

function placeLabel(ctx: Ctx, lines: string[], x: number, y: number, color: string, alpha: number, force: boolean, taken: Box[], area: Box, limit: number) {
  ctx.font = `600 9px ${FONT}`;
  const w = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 8;
  const h = lines.length * 11 + 3;
  const spots = [[11, -10 - h], [11, 8], [-11 - w, -10 - h], [-11 - w, 8]].map(([dx, dy]): Box => ({ x: x + dx, y: y + dy, w, h }));
  const fits = (b: Box) => b.x > area.x && b.y > area.y && b.x + b.w < Math.min(limit, area.x + area.w) && b.y + b.h < area.y + area.h;
  const free = (b: Box) => taken.every((o) => b.x > o.x + o.w || b.x + b.w < o.x || b.y > o.y + o.h || b.y + b.h < o.y);
  const box = spots.find((b) => fits(b) && free(b)) ?? (force ? (spots.find(fits) ?? spots[0]) : undefined);
  if (!box) return;
  taken.push(box);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + Math.sign(box.x - x) * 5, y + Math.sign(box.y - y) * 4);
  ctx.lineTo(box.x > x ? box.x : box.x + w, box.y > y ? box.y : box.y + h);
  ctx.stroke();
  ctx.fillStyle = PLATE;
  ctx.fillRect(box.x, box.y, w, h);
  lines.forEach((line, i) => text(ctx, line, box.x + 4, box.y + 10 + i * 11, i ? 'rgba(225, 242, 250, 0.85)' : color, 'left', 600));
  ctx.globalAlpha = 1;
}

/** Table of tracks and the echo strength along the beam. Returns the row under the pointer. */
function drawTrackFile({ ctx, h, pointer }: CanvasFrame, v: View, contacts: Contact[], sec: number, left: number, width: number, color: string, locked: Contact | undefined, jamming: boolean): string | null {
  const [x, right] = [left + 8, left + width - 10];
  const columns = [0.52, 0.71, 0.86, 1].map((k) => x + (right - x) * k);
  const strip = h > 300 ? clamp(h * 0.26, 84, 130) : 0;
  let hover: string | null = null;

  ctx.fillStyle = 'rgba(0, 240, 255, 0.025)';
  ctx.fillRect(left, 0, width, h);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
  ctx.fillRect(left, 0, 1, h);
  text(ctx, 'TRACK FILE', x, 16, color, 'left', 700);
  ['BRG', 'KM', 'FL', 'KT'].forEach((name, i) => text(ctx, name, columns[i], 16, 'rgba(200, 225, 240, 0.45)', 'right'));

  const rows = contacts.filter((c) => c.side !== 'ghost').slice(0, Math.floor((h - strip - 34) / 17));
  rows.forEach((c, i) => {
    const y = 34 + i * 17;
    const p = c.at(sec - (c === locked ? 0 : sincePainted(c, sec)));
    if (pointer.inside && pointer.x > left && Math.abs(pointer.y - y + 3) < 8.5) hover = c.id;
    if (c.id === v.selected || c.id === v.hover || c === locked) {
      ctx.fillStyle = c === locked ? 'rgba(255, 176, 32, 0.16)' : 'rgba(0, 240, 255, 0.12)';
      ctx.fillRect(left + 3, y - 11, width - 6, 16);
    }
    ctx.fillStyle = SIDE_COLORS[c.side];
    ctx.fillRect(left + 3, y - 11, 2, 16);
    text(ctx, c.id, x + 1, y, SIDE_COLORS[c.side], 'left', 600);
    [degrees(bearingOf(p)), Math.hypot(...p).toFixed(0), String(c.level).padStart(3, '0'), String(c.knots)].forEach((value, k) =>
      text(ctx, value, columns[k], y, jamming && c.side !== 'own' ? 'rgba(225, 242, 250, 0.4)' : 'rgba(225, 242, 250, 0.9)', 'right')
    );
  });
  if (jamming) {
    const y = 34 + rows.length * 17;
    if (y < h - strip - 8) {
      ctx.fillStyle = `rgba(255, 42, 75, ${0.2 + 0.12 * Math.sin(sec * 9)})`;
      ctx.fillRect(left + 3, y - 11, width - 6, 16);
      text(ctx, `${contacts.filter((c) => c.side === 'ghost').length} FALSE TARGETS`, x + 1, y, '#ff8a9c', 'left', 700);
    }
  }

  const mapTop = 34 + (rows.length + (jamming ? 1 : 0)) * 17 + 6;
  if (strip && h - strip - mapTop > 110) {
    drawRangeDoppler(ctx, { x, y: mapTop, w: right - x, h: Math.min(230, h - strip - mapTop - 14) }, contacts, sec, color, locked, jamming);
  }

  if (strip) {
    const top = h - strip;
    const [bottom, tall] = [h - 16, strip - 36];
    const bearing = locked ? bearingOf(locked.at(sec)) : sweepAt(sec);
    text(ctx, 'A-SCOPE', x, top + 6, color, 'left', 700);
    text(ctx, `AZ ${degrees(bearing)}°`, right, top + 6, 'rgba(225, 242, 250, 0.8)', 'right');
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const gx = x + ((right - x) * i) / 4;
      ctx.moveTo(gx, bottom - tall);
      ctx.lineTo(gx, bottom);
    }
    ctx.stroke();
    const echo = contacts
      .map((c) => ({ range: Math.hypot(...c.at(sec)) / RANGE_KM, gain: locked ? (c === locked ? 0.95 : 0) : Math.exp(-sincePainted(c, sec) * 2.6) }))
      .filter(({ gain }) => gain > 0.06);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let px = x; px <= right; px += 1.5) {
      const u = (px - x) / (right - x);
      const clutter = Math.exp(-u * 26) * 0.8;
      const peaks = echo.reduce((top, { range, gain }) => Math.max(top, gain * Math.exp(-(((u - range) / 0.014) ** 2))), 0);
      const level = Math.max(clutter, peaks) + Math.random() * (jamming ? 0.42 : 0.1);
      ctx.lineTo(px, bottom - Math.min(1, level) * tall);
    }
    ctx.stroke();
    if (locked) {
      const gate = x + (Math.hypot(...locked.at(sec)) / RANGE_KM) * (right - x);
      ctx.strokeStyle = PAPER;
      ctx.beginPath();
      [-5, 5].forEach((o) => {
        ctx.moveTo(gate + o, bottom - tall - 3);
        ctx.lineTo(gate + o, bottom);
      });
      ctx.stroke();
    }
    ['0', '150', '300km'].forEach((label, i) => text(ctx, label, x + ((right - x) * i) / 2, h - 5, 'rgba(200, 225, 240, 0.5)', (['left', 'center', 'right'] as const)[i], 500, 8));
  }
  return hover;
}

/** Every contact by distance and closing speed: jamming shows here before anywhere else */
function drawRangeDoppler(ctx: Ctx, { x, y, w, h }: Box, contacts: Contact[], sec: number, color: string, locked: Contact | undefined, jamming: boolean) {
  const [top, bottom] = [y + 16, y + h - 4];
  const middle = (top + bottom) / 2;
  text(ctx, 'RANGE-DOPPLER', x, y + 8, color, 'left', 700);
  text(ctx, '±600kt', x + w, y + 8, 'rgba(225, 242, 250, 0.8)', 'right');
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, top, w, bottom - top);
  ctx.clip();
  ctx.fillStyle = 'rgba(4, 16, 26, 0.9)';
  ctx.fillRect(x, top, w, bottom - top);
  // Receiver noise, one resolution cell per dot
  ctx.fillStyle = color;
  for (let i = jamming ? 260 : 90; i > 0; i--) {
    ctx.globalAlpha = Math.random() * (jamming ? 0.34 : 0.2);
    ctx.fillRect(x + Math.floor((Math.random() * w) / 4) * 4, top + Math.floor((Math.random() * (bottom - top)) / 4) * 4, 4, 4);
  }
  // The ground does not move
  ctx.globalAlpha = 1;
  const ground = ctx.createLinearGradient(x, 0, x + w, 0);
  ground.addColorStop(0, 'rgba(230, 248, 255, 0.75)');
  ground.addColorStop(0.7, 'rgba(230, 248, 255, 0.12)');
  ctx.fillStyle = ground;
  ctx.fillRect(x, middle - 1.5, w, 3);
  contacts.forEach((c) => {
    const px = x + (Math.hypot(...c.at(sec)) / RANGE_KM) * w;
    const py = middle - (rangeRate(c, sec) / 600) * ((bottom - top) / 2);
    const g = ctx.createRadialGradient(px, py, 0, px, py, 9);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.25, SIDE_COLORS[c.side]);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.globalAlpha = c === locked ? 1 : 0.8;
    ctx.fillRect(px - 9, py - 5, 18, 10);
    if (c === locked) {
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 11, py - 8, 22, 16);
    }
  });
  ctx.restore();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x, top, w, bottom - top);
}
