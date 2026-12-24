import React, { useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface TelemetryModuleProps {
  state: ModuleSimulationState['telemetry'];
}

type Telemetry = ModuleSimulationState['telemetry'];
type Ctx = CanvasRenderingContext2D;

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const MUTED = '#6f93aa';

const FIREWALL_PORTS = [
  { port: 22, svc: 'SSH' },
  { port: 53, svc: 'DNS' },
  { port: 88, svc: 'KRB5' },
  { port: 179, svc: 'BGP' },
  { port: 389, svc: 'LDAP' },
  { port: 443, svc: 'TLS' },
  { port: 502, svc: 'MODBUS' },
  { port: 554, svc: 'RTSP' },
  { port: 5060, svc: 'SIP' },
  { port: 5432, svc: 'PGSQL' },
  { port: 8443, svc: 'SWIFT' },
  { port: 9100, svc: 'PLC' },
];

// ------------------------------------------------------------------ spectrum

/** Logarithmic axis from 20 Hz to 24 GHz. Up to 20 kHz it shows what this console is playing right now. */
const LOW_HZ = 20;
const DECADES = Math.log10(24e9 / LOW_HZ);
const axis = (hz: number) => Math.log10(hz / LOW_HZ) / DECADES;
const hzAt = (u: number) => LOW_HZ * 10 ** (u * DECADES);
const AUDIO_END = axis(20_000);

const BINS = 200;
const AUDIO_BINS = Math.floor(BINS * AUDIO_END);
const ROWS = 90;
const ROW_MS = 42;

const TICKS: Array<[number, string]> = [
  [20, '20'], [1e3, '1k'], [20e3, '20k'], [1e6, '1M'], [30e6, '30M'], [300e6, '300M'], [3e9, '3G'],
];

/** Stations on the air: where, how wide, and how they are keyed. Level 0..1 */
const CARRIERS: Array<{ hz: number; wide: number; level: (sec: number) => number }> = [
  { hz: 60e3, wide: 0.004, level: (s) => (s % 1 < 0.8 ? 0.62 : 0.3) }, // time signal
  { hz: 1.13e6, wide: 0.009, level: (s) => 0.5 + 0.12 * Math.sin(s * 5.1) * Math.sin(s * 1.7) }, // broadcast
  { hz: 14e6, wide: 0.006, level: (s) => (s % 0.9 < 0.45 ? 0.46 : 0.18) }, // over-the-horizon radar
  { hz: 92e6, wide: 0.012, level: (s) => 0.55 + 0.05 * Math.sin(s * 11) },
  { hz: 412.825e6, wide: 0.005, level: (s) => ((s * 17.6) % 4 < 1 ? 0.7 : 0.42) }, // TETRA time slots
  { hz: 1.575e9, wide: 0.007, level: () => 0.24 }, // GPS L1
  { hz: 5.8e9, wide: 0.009, level: (s) => (Math.sin(s * 23) > 0.5 ? 0.5 : 0.2) },
  { hz: 9.45e9, wide: 0.005, level: (s) => (s % 1.25 < 0.09 ? 0.86 : 0.22) }, // radar sweeping past
];
const ANOMALY = { at: axis(2.44e9), wide: 0.034 };

const RAMP = [[2, 7, 14], [0, 48, 92], [0, 196, 224], [255, 190, 70], [255, 255, 255]];

function rampColor(v: number): number[] {
  const x = Math.min(0.999, Math.max(0, v)) * (RAMP.length - 1);
  const i = Math.floor(x);
  return [0, 1, 2].map((c) => RAMP[i][c] + (RAMP[i + 1][c] - RAMP[i][c]) * (x - i));
}

interface Analyzer {
  levels: Float32Array;
  peaks: Float32Array;
  audio: Float32Array;
  waterfall: HTMLCanvasElement;
  row: number;
  rowDue: number;
  spike: number;
}

function createAnalyzer(): Analyzer {
  const waterfall = document.createElement('canvas');
  waterfall.width = BINS;
  waterfall.height = ROWS;
  return {
    levels: new Float32Array(BINS),
    peaks: new Float32Array(BINS),
    audio: new Float32Array(AUDIO_BINS),
    waterfall,
    row: 0,
    rowDue: 0,
    spike: 0,
  };
}

function listen(a: Analyzer, t: number, dt: number, signalSpike: boolean) {
  const sec = t / 1000;
  const audible = soundEngine.readSpectrum(a.audio);
  a.spike += ((signalSpike ? 1 : 0) - a.spike) * (1 - Math.exp(-dt / 180));
  const rise = 1 - Math.exp(-dt / 24);
  const fall = 1 - Math.exp(-dt / 160);
  for (let i = 0; i < BINS; i++) {
    const u = i / (BINS - 1);
    let goal = 0.06 + Math.random() * 0.06;
    if (i < AUDIO_BINS) goal = Math.max(goal, audible ? a.audio[i] * 1.05 : 0);
    else {
      goal += 0.05;
      for (const c of CARRIERS) {
        const off = (u - axis(c.hz)) / c.wide;
        if (Math.abs(off) < 4) goal = Math.max(goal, c.level(sec) * Math.exp(-off * off * 0.5) + Math.random() * 0.03);
      }
      if (a.spike > 0.01) {
        const off = (u - ANOMALY.at) / ANOMALY.wide;
        goal += a.spike * (0.72 * Math.exp(-off * off * 0.5) * (0.8 + Math.random() * 0.25) + 0.07);
      }
    }
    goal = Math.min(1, goal);
    a.levels[i] += (goal - a.levels[i]) * (goal > a.levels[i] ? rise : fall);
    a.peaks[i] = Math.max(a.levels[i], a.peaks[i] - dt * 0.00016);
  }
  if (t < a.rowDue) return;
  a.rowDue = t + ROW_MS;
  const ctx = a.waterfall.getContext('2d')!;
  const line = ctx.createImageData(BINS, 1);
  a.levels.forEach((v, i) => line.data.set([...rampColor(v * 1.08), 255], i * 4));
  ctx.putImageData(line, 0, a.row);
  a.row = (a.row + 1) % ROWS;
}

const formatHz = (hz: number) =>
  hz >= 1e9 ? `${(hz / 1e9).toFixed(2)} GHz` : hz >= 1e6 ? `${(hz / 1e6).toFixed(1)} MHz` : hz >= 1e3 ? `${(hz / 1e3).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
const formatDb = (level: number) => `${Math.round(level * 90 - 110)} dBm`;

function drawSpectrum(frame: CanvasFrame, a: Analyzer) {
  const { ctx, w, h, pointer, t } = frame;
  ctx.fillStyle = '#02070d';
  ctx.fillRect(0, 0, w, h);
  const scaleH = h >= 84 ? 12 : 0;
  const traceH = Math.round((h - scaleH) * 0.56);
  const fallTop = traceH + scaleH;
  const barW = w / BINS;

  // Grid
  ctx.fillStyle = 'rgba(0, 240, 255, 0.09)';
  for (let k = 1; k < 4; k++) ctx.fillRect(0, (traceH * k) / 4, w, 1);
  TICKS.forEach(([hz]) => ctx.fillRect(axis(hz) * w, 0, 1, traceH));
  ctx.fillStyle = 'rgba(0, 255, 136, 0.05)';
  ctx.fillRect(0, 0, AUDIO_END * w, traceH);

  // Bars, in three batches by how hot they are
  const y = (v: number) => traceH - v * (traceH - 6);
  const bands: Array<[number, number, string]> = [
    [0, 0.58, 'rgba(0, 214, 240, 0.72)'],
    [0.58, 0.76, 'rgba(255, 176, 32, 0.9)'],
    [0.76, 2, 'rgba(255, 42, 75, 0.95)'],
  ];
  bands.forEach(([lo, hi, color]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    a.levels.forEach((v, i) => {
      if (v >= lo && v < hi) ctx.rect(i * barW, y(v), Math.max(0.8, barW - 0.7), traceH - y(v));
    });
    ctx.fill();
  });

  ctx.strokeStyle = 'rgba(230, 248, 255, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  a.peaks.forEach((v, i) => ctx.lineTo((i + 0.5) * barW, y(v) - 1));
  ctx.stroke();

  // Waterfall, newest line on top
  ctx.imageSmoothingEnabled = false;
  const rowH = (h - fallTop) / ROWS;
  const older = a.row;
  for (const [from, count, at] of [[0, older, ROWS - older], [older, ROWS - older, 0]]) {
    if (!count) continue;
    // The ring is written downwards and shown upwards
    ctx.save();
    ctx.translate(0, h - at * rowH);
    ctx.scale(1, -1);
    ctx.drawImage(a.waterfall, 0, from, BINS, count, 0, 0, w, count * rowH);
    ctx.restore();
  }
  ctx.imageSmoothingEnabled = true;

  ctx.font = `600 8.5px ${FONT}`;
  if (scaleH) {
    ctx.fillStyle = '#050d16';
    ctx.fillRect(0, traceH, w, scaleH);
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'left';
    let edge = 0;
    TICKS.forEach(([hz, label]) => {
      const x = axis(hz) * w + 3;
      const right = x + ctx.measureText(label).width;
      if (x < edge || right > w) return;
      ctx.fillText(label, x, traceH + 9);
      edge = right + 4;
    });
  }
  if (traceH > 44 && w > 250) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0, 255, 136, 0.75)';
    ctx.fillText('CONSOLE AUDIO', 5, 11);
    if (a.spike > 0.3) {
      const x = ANOMALY.at * w;
      const flash = t % 500 < 300 ? 1 : 0.45;
      ctx.strokeStyle = ctx.fillStyle = `rgba(255, 42, 75, ${flash})`;
      const half = ANOMALY.wide * 2.1 * w;
      ctx.strokeRect(x - half, 3.5, half * 2, traceH - 6);
      ctx.textAlign = 'right';
      ctx.fillText('ANOMALY +14.8 dB', x - half - 5, 11);
    } else {
      ctx.fillStyle = MUTED;
      ctx.fillText('RF', AUDIO_END * w + 5, 11);
    }
  }

  if (pointer.inside && w > 200) {
    const u = Math.min(1, Math.max(0, pointer.x / w));
    const level = a.levels[Math.round(u * (BINS - 1))];
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillRect(pointer.x, 0, 1, h);
    const text = `${formatHz(hzAt(u))}  ${formatDb(level)}`;
    const wide = ctx.measureText(text).width + 10;
    const x = Math.min(w - wide - 2, Math.max(2, pointer.x + 6));
    ctx.fillStyle = 'rgba(3, 9, 16, 0.94)';
    ctx.fillRect(x, traceH - 18, wide, 14);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + 5, traceH - 8);
  }
}

// ------------------------------------------------------------------ key recovery

const KEY = '9f4ac03d51e81c2b77b0a96e3d29f1840c6b5ad2e7384f91b85e26d30a71cc4f'.match(/../g)!;

interface Cracker {
  /** Bytes recovered, eased */
  found: number;
  foundAt: number[];
}

/** The 32 bytes of an AES-256 key: found ones stand still, the rest are still being tried */
function drawKey({ ctx, w, h, t, dt }: CanvasFrame, c: Cracker, { decryptProgress, decryptActive }: Telemetry) {
  ctx.clearRect(0, 0, w, h);
  const goal = (decryptProgress / 100) * KEY.length;
  c.found += (goal - c.found) * (1 - Math.exp(-dt / 260));
  if (Math.abs(goal - c.found) < 0.02) c.found = goal;
  const cols = w / h > 4 ? 16 : 8;
  const rows = KEY.length / cols;
  const cellW = w / cols;
  const cellH = h / rows;
  const solved = Math.floor(c.found + 1e-6);
  const running = decryptActive && decryptProgress < 100;
  const tick = Math.floor(t / 55);
  drawCells(ctx, c, { cols, cellW, cellH, solved, running, tick, t, done: decryptProgress >= 100 });
}

function drawCells(
  ctx: Ctx,
  c: Cracker,
  o: { cols: number; cellW: number; cellH: number; solved: number; running: boolean; tick: number; t: number; done: boolean }
) {
  ctx.font = `700 ${Math.min(11, o.cellH * 0.72, o.cellW * 0.62)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  KEY.forEach((byte, i) => {
    const x = (i % o.cols) * o.cellW;
    const y = Math.floor(i / o.cols) * o.cellH;
    const known = i < o.solved;
    if (known) c.foundAt[i] ??= o.t;
    else delete c.foundAt[i];
    const flash = known ? Math.max(0, 1 - (o.t - c.foundAt[i]) / 420) : 0;
    const current = i === o.solved && o.running;
    ctx.fillStyle = known
      ? `rgba(${o.done ? '0, 255, 136' : '0, 240, 255'}, ${0.14 + flash * 0.7})`
      : current
        ? 'rgba(255, 176, 32, 0.32)'
        : 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(x + 0.5, y + 0.5, o.cellW - 1.5, o.cellH - 1.5);
    const guess = ((o.tick * 73 + i * 151 + ((o.tick * i) % 97)) & 255).toString(16).padStart(2, '0');
    ctx.fillStyle = known ? (o.done ? '#8dffc6' : '#c8f8ff') : current ? '#ffcf7a' : 'rgba(130, 165, 185, 0.5)';
    ctx.fillText((known ? byte : o.running ? guess : '··').toUpperCase(), x + o.cellW / 2, y + o.cellH / 2 + 0.5);
  });
}

// ------------------------------------------------------------------ module

export const TelemetryModule: React.FC<TelemetryModuleProps> = ({ state }) => {
  const { signalSpike, breachedPorts, decryptProgress, decryptActive } = state;
  const analyzer = useRef<Analyzer | null>(null);
  const cracker = useRef<Cracker>({ found: 0, foundAt: [] });

  const spectrumRef = useCanvasLoop((frame) => {
    const a = (analyzer.current ??= createAnalyzer());
    listen(a, frame.t, frame.dt, signalSpike);
    drawSpectrum(frame, a);
  });
  const keyRef = useCanvasLoop((frame) => drawKey(frame, cracker.current, state));

  return (
    <div className="bw-mod-telemetry">
      <div className="bw-tele-fft-box">
        <div className="bw-tele-section-hdr">
          <span>
            SPECTRUM<span className="bw-wide-only"> 20 Hz - 24 GHz</span>
          </span>
          <span className={signalSpike ? 'bw-txt-crimson' : 'bw-txt-cyan'}>
            {signalSpike ? 'ANOMALY SPIKE' : 'NOMINAL'}
          </span>
        </div>
        <div className="bw-tele-canvas-holder">
          <canvas ref={spectrumRef} className="bw-full-canvas bw-aim-canvas" />
        </div>
      </div>

      <div className="bw-tele-bottom">
        <div className="bw-tele-ports">
          <div className="bw-tele-section-hdr">
            <span>FIREWALL</span>
            <span>
              {FIREWALL_PORTS.filter(({ port }) => breachedPorts.includes(port)).length}/{FIREWALL_PORTS.length} OPEN
            </span>
          </div>
          <div className="bw-port-grid">
            {FIREWALL_PORTS.map(({ port, svc }) => (
              <div key={port} className={`bw-port-cell ${breachedPorts.includes(port) ? 'is-breached' : ''}`}>
                <span className="bw-port-num">{port}</span>
                <span className="bw-port-svc">{svc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bw-tele-crypto">
          <div className="bw-tele-section-hdr">
            <span>AES-256 KEY</span>
            <span className={decryptProgress >= 100 ? 'bw-txt-emerald' : 'bw-txt-amber'}>
              {decryptProgress >= 100 ? 'RECOVERED' : `${decryptProgress}% ${decryptActive ? '4.92 GH/s' : 'STANDBY'}`}
            </span>
          </div>
          <div className="bw-tele-key">
            <canvas ref={keyRef} className="bw-full-canvas" />
          </div>
          <div className="bw-progress-track">
            <div
              className={`bw-progress-fill ${decryptProgress >= 100 ? 'is-emerald' : ''}`}
              style={{ width: `${decryptProgress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
