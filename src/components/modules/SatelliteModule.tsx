import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { ironbow } from '../../fx/cctvScenes';
import {
  drawMovers,
  getSite,
  MAP,
  Mover,
  moversAt,
  PASS_SECONDS,
  PROBE,
  Sensor,
  SITE_MARKS,
  SITE_METRES,
  siteFor,
  targetOn,
  SiteImage,
  SiteKind,
} from '../../fx/satelliteSites';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface SatelliteModuleProps {
  state: ModuleSimulationState['satellite'];
  onChangeMode: (mode: Sensor) => void;
  onZoomChange: (zoom: number) => void;
}

type Ctx = CanvasRenderingContext2D;
type Project = (x: number, y: number) => [number, number];

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const CYAN = '#00f0ff';
const EMERALD = '#00ff88';
const AMBER = '#ffb020';
const CRIMSON = '#ff2a4b';
const PAPER = '#e6f8ff';
const PLATE = 'rgba(3, 9, 16, 0.78)';

const SENSORS: Array<{ id: Sensor; label: string; short: string; craft: string; data: string }> = [
  { id: 'SAR_SYNTHETIC', label: 'SAR-RADAR', short: 'SAR', craft: 'SAR-03 [LEO 560km', data: 'X-BAND 9.65GHz • HH • INC 34°' },
  { id: 'OPTICAL_KH11', label: 'KH-11 OPTIC', short: 'OPT', craft: 'USA-314 [LEO 412km', data: 'PAN 0.31m • SUN EL 38°' },
  { id: 'THERMAL_IR', label: 'THERMAL-IR', short: 'IR', craft: 'USA-314 [LEO 412km', data: 'LWIR 10.8µm • NEΔT 50mK' },
];
const ZOOMS = [1.2, 2.4, 3.8];
/** Time one pass needs to scan the picture */
const SWATH_MS = 1500;

interface View {
  x: number;
  y: number;
  zoom: number;
  panX: number;
  panY: number;
  /** Pixels per map unit in the last frame */
  scale: number;
  key: string;
  since: number;
  before: SiteImage | null;
  current: SiteImage | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "47.6373°N, 106.4857°E [SILO #3]" → degrees */
function parseCoords(text: string): { lat: number; lon: number } {
  const [, lat = '0', ns, lon = '0', ew] = text.match(/([\d.]+)°([NS]),\s*([\d.]+)°([EW])/) ?? [];
  return { lat: Number(lat) * (ns === 'S' ? -1 : 1), lon: Number(lon) * (ew === 'W' ? -1 : 1) };
}

export const SatelliteModule: React.FC<SatelliteModuleProps> = ({ state, onChangeMode, onZoomChange }) => {
  const { orbitMode, zoomLevel, lockedCoords, targetLabel } = state;
  const kind = siteFor(targetLabel);
  const view = useRef<View>({
    x: MAP / 2, y: MAP / 2, zoom: 1, panX: 0, panY: 0, scale: 1, key: '', since: 0, before: null, current: null,
  });
  const zoomRef = useRef(zoomLevel);
  zoomRef.current = zoomLevel;
  const onZoomRef = useRef(onZoomChange);
  onZoomRef.current = onZoomChange;

  // A new target starts centred
  useEffect(() => {
    view.current.panX = 0;
    view.current.panY = 0;
  }, [targetLabel]);

  const canvasRef = useCanvasLoop((frame) => {
    const v = view.current;
    const pass = kind === 'convoy' ? Math.floor(frame.t / 1000 / PASS_SECONDS) : 0;
    const key = `${kind}|${orbitMode}|${lockedCoords}|${pass}`;
    if (v.key !== key) {
      v.before = v.current;
      v.current = getSite(kind, orbitMode, lockedCoords);
      v.key = key;
      v.since = frame.t;
    }
    drawPass(frame, v, state, kind);
  });

  // Drag to look around, wheel or pinch to zoom, double click to go back to the target
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const v = view.current;
    let last: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      last = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if (!last) return;
      v.panX -= (e.clientX - last.x) / v.scale;
      v.panY -= (e.clientY - last.y) / v.scale;
      last = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => {
      last = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = clamp(zoomRef.current * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), 1, 4.5);
      // Keep the spot under the pointer where it is
      const box = canvas.getBoundingClientRect();
      const keep = 1 - zoomRef.current / next;
      v.panX += ((e.clientX - box.left - box.width / 2) / v.scale) * keep;
      v.panY += ((e.clientY - box.top - box.height / 2) / v.scale) * keep;
      zoomRef.current = next;
      onZoomRef.current(next);
    };
    const onCentre = () => {
      v.panX = 0;
      v.panY = 0;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onCentre);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onCentre);
    };
  }, [canvasRef]);

  return (
    <div className="bw-mod-satellite">
      <div className="bw-mod-toolbar">
        <div className="bw-btn-group">
          {SENSORS.map(({ id, label, short }) => (
            <button
              key={id}
              type="button"
              className={`bw-mini-btn ${orbitMode === id ? 'is-active' : ''}`}
              onClick={() => {
                soundEngine.playLayoutShift();
                onChangeMode(id);
              }}
              title={label}
            >
              <span className="bw-wide-only">{label}</span>
              <span className="bw-narrow-only">{short}</span>
            </button>
          ))}
        </div>
        <div className="bw-btn-group">
          {ZOOMS.map((z) => (
            <button
              key={z}
              type="button"
              className={`bw-mini-btn ${Math.abs(zoomLevel - z) < 0.3 ? 'is-active' : ''}`}
              onClick={() => {
                soundEngine.playUiClick();
                onZoomChange(z);
              }}
            >
              {z}x
            </button>
          ))}
        </div>
      </div>
      <div className="bw-cctv-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas bw-aim-canvas" title="Drag to pan, wheel to zoom, double-click to recentre" />
      </div>
    </div>
  );
};

function drawPass(frame: CanvasFrame, v: View, state: ModuleSimulationState['satellite'], kind: SiteKind) {
  const { ctx, w, h, t, dt, pointer } = frame;
  const { orbitMode, lockedCoords, targetLabel, scanning } = state;
  const sec = t / 1000;
  const movers = moversAt(kind, sec);
  const hvt = movers.find((m) => m.label === 'HVT');

  // Camera: follows the target plus whatever the user dragged, but never leaves the picture
  v.zoom += (state.zoomLevel - v.zoom) * (1 - Math.exp(-dt / 170));
  v.scale = ((Math.max(w, h) * 1.03) / MAP) * v.zoom;
  const [fixedX, fixedY] = targetOn(targetLabel);
  const target = hvt ?? { x: fixedX, y: fixedY };
  const halfW = w / 2 / v.scale;
  const halfH = h / 2 / v.scale;
  const wantX = clamp(target.x + v.panX, halfW, MAP - halfW);
  const wantY = clamp(target.y + v.panY, halfH, MAP - halfH);
  v.panX = wantX - target.x;
  v.panY = wantY - target.y;
  const glide = hvt ? 1 : 1 - Math.exp(-dt / 110);
  v.x = clamp(v.x + (wantX - v.x) * glide, halfW, MAP - halfW);
  v.y = clamp(v.y + (wantY - v.y) * glide, halfH, MAP - halfH);
  // The platform is never perfectly steady
  const swayX = Math.sin(sec * 0.35) * 2.2;
  const swayY = Math.cos(sec * 0.28) * 1.8;
  const screen: Project = (x, y) => [w / 2 + (x - v.x + swayX) * v.scale, h / 2 + (y - v.y + swayY) * v.scale];

  ctx.fillStyle = '#04080c';
  ctx.fillRect(0, 0, w, h);
  const paint = (site: SiteImage) => {
    ctx.imageSmoothingEnabled = v.zoom < 3;
    ctx.drawImage(site.picture, ...screen(-6, -6), (MAP + 12) * v.scale, (MAP + 12) * v.scale);
    ctx.imageSmoothingEnabled = true;
  };

  // Push-broom: the new pass comes in line by line, below it is still the old one
  const age = t - v.since;
  const line = Math.min(h, Math.floor(((age / SWATH_MS) * h) / 6) * 6);
  if (line < h && v.before) {
    ctx.globalAlpha = 0.4;
    paint(v.before);
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, line);
  ctx.clip();
  if (v.current) paint(v.current);
  ctx.translate(...screen(0, 0));
  ctx.scale(v.scale, v.scale);
  drawMovers(ctx, kind, orbitMode, sec, movers);
  ctx.restore();

  if (line < h) {
    const g = ctx.createLinearGradient(0, line - 46, 0, line);
    g.addColorStop(0, 'rgba(0, 240, 255, 0)');
    g.addColorStop(1, 'rgba(0, 240, 255, 0.32)');
    ctx.fillStyle = g;
    ctx.fillRect(0, line - 46, w, 46);
    ctx.fillStyle = '#d8fbff';
    ctx.fillRect(0, line - 1, w, 1.6);
    if (h > 150) tag(ctx, `SWATH ${String(Math.floor((line / h) * 100)).padStart(2, '0')}%`, w - 8, Math.max(70, line - 6), CYAN, 'right');
  }

  const roomy = w > 300 && h > 170;
  if (roomy) drawAnnotations(ctx, kind, movers, v, screen, w, h, line);
  drawReticle(frame, screen(target.x, target.y), age, scanning);
  if (roomy) drawCollar(ctx, w, h, v, orbitMode, kind);
  if (pointer.inside && line >= h && v.current && w > 200) {
    drawProbe(frame, v, kind, orbitMode, v.current, parseCoords(lockedCoords), swayX, swayY);
  }

  // Who is looking, and where
  if (w > 200 && h > 110) {
    const sensor = SENSORS.find((s) => s.id === orbitMode)!;
    const lines: Array<[string, string]> = [[`SAT: ${sensor.craft} // ${v.zoom.toFixed(1)}x]`, CYAN], [`LOC: ${lockedCoords}`, EMERALD]];
    if (roomy && h > 260) lines.push([sensor.data, 'rgba(200, 225, 240, 0.8)']);
    ctx.font = `600 ${w > 330 ? 10 : 8.5}px ${FONT}`;
    const width = Math.max(...lines.map(([text]) => ctx.measureText(text).width));
    ctx.fillStyle = PLATE;
    ctx.fillRect(6, 6, Math.min(w - 12, width + 14), lines.length * 14 + 7);
    lines.forEach(([text, tint], i) => {
      ctx.fillStyle = tint;
      ctx.fillText(text, 13, 19 + i * 14);
    });
    tag(ctx, `TARGET: ${targetLabel}`, 8, h - 10, AMBER, 'left', w - 16);
  }
}

function tag(ctx: Ctx, text: string, x: number, y: number, color: string, align: 'left' | 'right' = 'left', max = 999) {
  ctx.font = `600 9.5px ${FONT}`;
  const width = Math.min(max, ctx.measureText(text).width + 10);
  const left = align === 'left' ? x : x - width;
  ctx.fillStyle = PLATE;
  ctx.fillRect(left, y - 11, width, 15);
  ctx.fillStyle = color;
  ctx.fillText(text, left + 5, y, width - 8);
}

function drawAnnotations(ctx: Ctx, kind: SiteKind, movers: Mover[], v: View, screen: Project, w: number, h: number, line: number) {
  if (v.zoom > 1.8) {
    ctx.font = `600 9.5px ${FONT}`;
    const taken: Array<{ left: number; right: number; y: number }> = [];
    SITE_MARKS[kind].forEach(([x, y, text], i) => {
      const [sx, sy] = screen(x, y);
      const rise = 10 * v.zoom;
      if (sy > line - 20 || sy < 60 + rise || sy > h - 30) return;
      // Left and right in turn, unless the name would be cut or cover another one
      const width = ctx.measureText(text).width + 10;
      const out = 16 + 9 * v.zoom;
      const reach = [i % 2 ? out : -out, i % 2 ? -out : out].find((r) => {
        const left = r > 0 ? sx + r : sx + r - width;
        const free = !taken.some((b) => Math.abs(b.y - (sy - rise)) < 16 && left < b.right && b.left < left + width);
        return free && left > 4 && left + width < w - 4;
      });
      if (!reach) return;
      const left = reach > 0 ? sx + reach : sx + reach - width;
      taken.push({ left, right: left + width, y: sy - rise });
      ctx.strokeStyle = 'rgba(230, 248, 255, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(sx, sy, 2, 0, Math.PI * 2);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + reach, sy - rise);
      ctx.stroke();
      tag(ctx, text, sx + reach, sy - rise, PAPER, reach > 0 ? 'left' : 'right');
    });
  }
  movers.forEach((m) => {
    if (!m.label) return;
    const [x, y] = screen(m.x, m.y);
    if (y > line) return;
    const r = Math.max(7, m.size * v.scale * 0.8);
    ctx.strokeStyle = m.hostile ? CRIMSON : m.label === 'HVT' ? EMERALD : 'rgba(0, 240, 255, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    if (v.zoom > 1.8 && m.label !== 'HVT') tag(ctx, m.label, x + r + 3, y + 3, m.hostile ? '#ff8596' : '#b9f6ff');
  });
}

/** Brackets close in on the target, then breathe */
function drawReticle({ ctx, w, h, t }: CanvasFrame, [x, y]: [number, number], age: number, locked: boolean) {
  const size = Math.min(34, Math.min(w, h) * 0.17);
  const closing = Math.min(1, Math.max(0, 1 - Math.max(0, age - SWATH_MS * 0.4) / 800));
  const r = size * (1 + closing ** 3 * 5) + Math.sin(t * 0.005) * (locked ? 1.5 : 3);
  const arm = r * 0.34;
  ctx.strokeStyle = locked ? EMERALD : CYAN;
  ctx.globalAlpha = Math.min(1, 1.15 - closing);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
    ctx.moveTo(x + sx * r, y + sy * (r - arm));
    ctx.lineTo(x + sx * r, y + sy * r);
    ctx.lineTo(x + sx * (r - arm), y + sy * r);
  });
  [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => {
    ctx.moveTo(x + dx * r * 0.45, y + dy * r * 0.45);
    ctx.lineTo(x + dx * (r + size * 0.6), y + dy * (r + size * 0.6));
  });
  ctx.stroke();
  // Range ticks turning around the lock
  ctx.setLineDash([2, 7]);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.52, t * 0.0004, t * 0.0004 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** Edge of the map: scale bar, north arrow, colour scale */
function drawCollar(ctx: Ctx, w: number, h: number, v: View, sensor: Sensor, kind: SiteKind) {
  const perPixel = SITE_METRES[kind] / MAP / v.scale;
  const metres = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((m) => m / perPixel > 54) ?? 5000;
  const bar = metres / perPixel;
  const x = w - 12;
  const y = h - 12;
  ctx.fillStyle = PLATE;
  ctx.fillRect(x - bar - 8, y - 19, bar + 14, 25);
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - bar, y - 4);
  ctx.lineTo(x - bar, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y - 4);
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.font = `600 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, x - bar / 2, y - 7);

  const nx = w - 22;
  const ny = 26;
  ctx.fillStyle = PLATE;
  ctx.fillRect(sensor === 'SAR_SYNTHETIC' ? nx - 56 : nx - 14, ny - 18, sensor === 'SAR_SYNTHETIC' ? 70 : 28, 38);
  ctx.strokeStyle = CYAN;
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(nx, ny - 12);
  ctx.lineTo(nx + 5, ny + 4);
  ctx.lineTo(nx, ny);
  ctx.lineTo(nx - 5, ny + 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillText('N', nx, ny + 15);
  if (sensor === 'SAR_SYNTHETIC') {
    // Radar shadows only make sense with the direction it looks from
    ctx.beginPath();
    ctx.moveTo(nx - 48, ny - 4);
    ctx.lineTo(nx - 20, ny - 4);
    ctx.lineTo(nx - 25, ny - 8);
    ctx.moveTo(nx - 20, ny - 4);
    ctx.lineTo(nx - 25, ny);
    ctx.stroke();
    ctx.fillText('LOOK', nx - 34, ny + 15);
  }
  if (sensor === 'THERMAL_IR' && h > 230) {
    const top = 58;
    const tall = Math.min(110, h - 140);
    for (let i = 0; i < tall; i += 2) {
      ctx.fillStyle = `rgb(${ironbow(1 - i / tall).join(',')})`;
      ctx.fillRect(w - 18, top + i, 8, 2);
    }
    ctx.fillStyle = '#ffe7b8';
    ctx.textAlign = 'right';
    ctx.fillText('+52°C', w - 22, top + 7);
    ctx.fillText('-8°C', w - 22, top + tall);
  }
  ctx.textAlign = 'left';
}

/** What the sensor reads under the pointer */
function drawProbe({ ctx, w, h, pointer }: CanvasFrame, v: View, kind: SiteKind, sensor: Sensor, site: SiteImage, origin: { lat: number; lon: number }, swayX: number, swayY: number) {
  const mx = v.x - swayX + (pointer.x - w / 2) / v.scale;
  const my = v.y - swayY + (pointer.y - h / 2) / v.scale;
  if (mx < 0 || my < 0 || mx >= MAP || my >= MAP) return;
  const metres = SITE_METRES[kind] / MAP;
  const lat = origin.lat - ((my - MAP / 2) * metres) / 111320;
  const lon = origin.lon + ((mx - MAP / 2) * metres) / (111320 * Math.cos((origin.lat * Math.PI) / 180));
  const level = site.probe[Math.floor((my / MAP) * PROBE) * PROBE + Math.floor((mx / MAP) * PROBE)] / 255;
  const celsius = level * 60 - 8;
  const reading =
    sensor === 'THERMAL_IR'
      ? `${celsius < 0 ? '' : '+'}${celsius.toFixed(1)}°C`
      : sensor === 'SAR_SYNTHETIC'
        ? `σ0 ${(level * 34 - 26).toFixed(1)} dB`
        : `REFL ${(level * 0.72).toFixed(2)}`;
  const { x, y } = pointer;
  ctx.strokeStyle = 'rgba(230, 248, 255, 0.4)';
  ctx.lineWidth = 0.8;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, h);
  ctx.moveTo(0, y);
  ctx.lineTo(w, y);
  ctx.stroke();
  ctx.setLineDash([]);
  const flip = x > w - 170;
  const side = flip ? x - 8 : x + 8;
  const top = y < 44 ? y + 18 : y - 22;
  tag(ctx, reading, side, top, AMBER, flip ? 'right' : 'left');
  tag(ctx, `${Math.abs(lat).toFixed(5)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(5)}°${lon < 0 ? 'W' : 'E'}`, side, top + 15, PAPER, flip ? 'right' : 'left');
}
