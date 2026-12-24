import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { getPortrait, Point, Portrait } from '../../fx/portrait';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';
import { Counter } from '../Counter';

type Pass = ModuleSimulationState['biometrics']['passLevel'];

interface BiometricsModuleProps {
  state: ModuleSimulationState['biometrics'];
  onSetPass: (pass: Pass) => void;
}

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const CYAN = '#00f0ff';
const EMERALD = '#00ff88';
const AMBER = '#ffb020';

const PASSES = [
  { label: 'RAW ROI // 48x48', psnr: 14.2, zoom: 1, score: 18.4 },
  { label: 'PASS 1 // MOTION DEBLUR', psnr: 24.8, zoom: 1.12, score: 51.2 },
  { label: 'PASS 2 // REAL-ESRGAN x4', psnr: 31.6, zoom: 1.26, score: 84.7 },
  { label: 'PASS 3 // ARCFACE LOCK', psnr: 39.4, zoom: 1.4, score: 0 },
];

/** Super-resolution works through the picture tile by tile */
const TILES = 8;
const TILE_MS = 10;
const STEP_MS = 760;
/** Points a head pose is solved from: nose, chin, eye corners, mouth corners */
const POSE_POINTS = [30, 8, 36, 45, 48, 54];

/** Where the landmark fit starts before it converges on the face */
function meanShape(points: Point[]): Point[] {
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  return points.map(([x, y]) => [cx + (x - cx) * 1.3 + (y - cy) * 0.12 + 0.035, cy + (y - cy) * 1.18 - (x - cx) * 0.12 - 0.03]);
}

interface Stage {
  pass: Pass;
  before: Pass;
  /** When `pass` came on screen */
  since: number;
  zoom: number;
}

export const BiometricsModule: React.FC<BiometricsModuleProps> = ({ state, onSetPass }) => {
  const { passLevel, subjectCode } = state;
  const portrait = useMemo(() => getPortrait(subjectCode), [subjectCode]);
  const start = useMemo(() => meanShape(portrait.landmarks), [portrait]);

  // The pass on screen climbs one step at a time, also when a command jumps straight to the match
  const [shown, setShown] = useState<Pass>(0);
  const shownRef = useRef(shown);
  const subjectRef = useRef(subjectCode);
  useEffect(() => {
    const show = (pass: Pass) => {
      shownRef.current = pass;
      setShown(pass);
    };
    const newFace = subjectRef.current !== subjectCode;
    subjectRef.current = subjectCode;
    if (newFace) show(0);
    if (passLevel <= shownRef.current) {
      if (passLevel < shownRef.current) soundEngine.playBiometricPass(passLevel);
      show(passLevel);
      return;
    }
    let timer = 0;
    const climb = () => {
      const next = (shownRef.current + 1) as Pass;
      show(next);
      soundEngine.playBiometricPass(next);
      if (next < passLevel) timer = window.setTimeout(climb, STEP_MS);
    };
    timer = window.setTimeout(climb, newFace ? 420 : 60);
    return () => window.clearTimeout(timer);
  }, [passLevel, subjectCode]);

  const stage = useRef<Stage>({ pass: 0, before: 0, since: -9999, zoom: 1 });
  const comparing = useRef(false);

  const canvasRef = useCanvasLoop((frame) => {
    const s = stage.current;
    if (s.pass !== shown) {
      s.before = s.pass;
      s.pass = shown;
      s.since = frame.t;
    }
    s.zoom += (PASSES[shown].zoom - s.zoom) * (1 - Math.exp(-frame.dt / 190));
    drawFace(frame, portrait, start, s, comparing.current);
  });

  const matched = shown === 3;
  const score = matched ? state.matchScore : PASSES[shown].score;

  return (
    <div className="bw-mod-biometrics">
      <div className="bw-bio-viewport">
        <canvas
          ref={canvasRef}
          className="bw-full-canvas"
          title="Hold and drag to compare with the raw crop"
          onPointerDown={(e) => {
            comparing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={() => (comparing.current = false)}
          onPointerCancel={() => (comparing.current = false)}
        />
        <div className={`bw-bio-badge-overlay ${matched ? 'is-matched' : ''}`}>{PASSES[shown].label}</div>
      </div>

      <div className="bw-bio-sidebar">
        <div className="bw-bio-section">
          <div className="bw-bio-label">SUBJECT DOSSIER</div>
          <div className="bw-bio-value-lg">{matched ? state.subjectName : 'UNRESOLVED ROI #9941'}</div>
          <div className="bw-bio-sub">{matched ? subjectCode : 'PENDING DECONVOLUTION'}</div>
        </div>

        <div className="bw-bio-section">
          <div className="bw-bio-label">ARCFACE SIMILARITY</div>
          <div className={`bw-bio-score ${matched ? 'is-matched' : ''}`}>
            <Counter value={score} format={(n) => `${n.toFixed(1)}%`} />
          </div>
          <div className="bw-progress-track">
            <div className={`bw-progress-fill ${matched ? 'is-emerald' : ''}`} style={{ width: `${score}%` }} />
          </div>
        </div>

        <div className="bw-bio-section bw-bio-embedding">
          <div className="bw-bio-label">EMBEDDING // PROBE : GALLERY</div>
          <EmbeddingStrips code={subjectCode} similarity={score / 100} />
        </div>

        <div className="bw-bio-metrics-grid">
          <div>PSNR <span><Counter value={PASSES[shown].psnr} format={(n) => `${n.toFixed(1)} dB`} /></span></div>
          <div>ZOOM <span>{PASSES[shown].zoom.toFixed(2)}x</span></div>
          <div>MESH <span>{shown >= 2 ? '68 / 68' : '0 / 68'}</span></div>
          <div>STATE <span>{matched ? 'VERIFIED' : 'ENHANCING'}</span></div>
        </div>

        <div className="bw-bio-controls">
          <div className="bw-bio-pass-row">
            {([0, 1, 2, 3] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`bw-mini-btn ${passLevel === p ? 'is-active' : ''}`}
                onClick={() => onSetPass(p)}
              >
                {p === 0 ? 'RAW' : `P${p}`}
              </button>
            ))}
          </div>
          <button type="button" className="bw-action-btn" onClick={() => onSetPass(((passLevel + 1) % 4) as Pass)}>
            {passLevel < 3 ? 'ENHANCE NEXT PASS ➔' : 'RESET TO RAW CROP'}
          </button>
        </div>
      </div>
    </div>
  );
};

function drawFace({ ctx, w, h, t, pointer }: CanvasFrame, portrait: Portrait, start: Point[], stage: Stage, comparing: boolean) {
  const { pass, before, since, zoom } = stage;
  const color = pass === 3 ? EMERALD : CYAN;
  const age = t - since;

  // The picture fills the window; very wide or flat windows get a blurred border instead of a cropped chin
  const side = Math.max(Math.min(w, h), Math.min(Math.max(w, h), Math.min(w, h) * 1.3)) * zoom;
  const place = (lens: number, focus: number) => {
    const at = lens / 2 - focus * side;
    return side >= lens ? Math.min(0, Math.max(lens - side, at)) : (lens - side) / 2;
  };
  const ox = place(w, 0.5);
  const oy = place(h, 0.515);
  const at = ([x, y]: Point): Point => [ox + x * side, oy + y * side];

  const picture = (p: number) => {
    ctx.imageSmoothingEnabled = p > 0;
    ctx.drawImage(portrait.passes[p], ox, oy, side, side);
    ctx.imageSmoothingEnabled = true;
  };
  ctx.fillStyle = '#04090e';
  ctx.fillRect(0, 0, w, h);
  if (side < Math.max(w, h)) {
    const cover = Math.max(w, h) * 1.2;
    ctx.globalAlpha = 0.45;
    ctx.drawImage(portrait.passes[1], (w - cover) / 2, (h - cover) / 2, cover, cover);
    ctx.globalAlpha = 1;
  }

  const upgrading = pass > before && age < TILES * TILES * TILE_MS + 260;
  if (upgrading) {
    picture(before);
    const size = side / TILES;
    const done = age / TILE_MS;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < Math.min(TILES * TILES, done); i++) {
      ctx.rect(ox + (i % TILES) * size, oy + Math.floor(i / TILES) * size, size + 0.5, size + 0.5);
    }
    ctx.clip();
    picture(pass);
    ctx.restore();
    for (let i = Math.max(0, Math.floor(done) - 22); i < Math.min(TILES * TILES, done); i++) {
      const fresh = 1 - (done - i) / 22;
      ctx.globalAlpha = fresh;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + (i % TILES) * size + 0.5, oy + Math.floor(i / TILES) * size + 0.5, size - 1, size - 1);
      ctx.globalAlpha = fresh * fresh * 0.22;
      ctx.fillStyle = color;
      ctx.fillRect(ox + (i % TILES) * size, oy + Math.floor(i / TILES) * size, size, size);
    }
    ctx.globalAlpha = 1;
  } else {
    picture(pass);
  }

  // Landmark fit: the mean shape converges on the face in ten rounds
  const fitted = pass < 2 ? 0 : before >= 2 && pass > before ? 10 : Math.max(0, (age - 420) / 75);
  if (pass >= 2 && fitted > 0) {
    const round = Math.floor(fitted) + Math.min(1, (fitted % 1) * 2.2);
    const off = fitted >= 10 ? 0 : 0.56 ** round;
    const points = portrait.landmarks.map(([x, y], i) => at([x + (start[i][0] - x) * off, y + (start[i][1] - y) * off]));
    drawMesh(ctx, points, portrait, color, Math.min(1, fitted / 7), side, t);
    if (pass === 3 && Math.min(w, h) > 200) drawPose(ctx, points, portrait, side, Math.min(1, age / 700));
  }

  // Detection box, still searching on the raw passes
  const xs = portrait.landmarks.map((p) => p[0]);
  const ys = portrait.landmarks.map((p) => p[1]);
  const wobble = pass === 0 ? 0.012 : pass === 1 ? 0.005 : 0;
  const shake = (k: number) => Math.sin(Math.floor(t / 130) * 12.9 + k * 78.2) * wobble;
  const [x1, y1] = at([Math.min(...xs) - 0.05 + shake(1), Math.min(...ys) - 0.15 + shake(2)]);
  const [x2, y2] = at([Math.max(...xs) + 0.05 + shake(3), Math.max(...ys) + 0.045 + shake(4)]);
  const arm = side * 0.05;
  ctx.strokeStyle = pass < 2 ? AMBER : color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]].forEach(([x, y, dx, dy]) => {
    ctx.moveTo(x + dx * arm, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * arm);
  });
  ctx.stroke();
  if (w > 170) {
    ctx.font = `600 9.5px ${FONT}`;
    ctx.fillStyle = pass < 2 ? AMBER : color;
    // On the right: the head pose takes the upper left corner
    ctx.textAlign = 'right';
    ctx.fillText(['ROI #9941', 'FACE 0.71', 'FACE 0.98', 'FACE 0.998'][pass], Math.min(w - 6, x2), Math.max(12, y1 - 6));
    ctx.textAlign = 'left';
  }
  if (pass === 3 && fitted > 0 && side > 300 && Math.min(w, h) > 200) drawPoseReadout(ctx, portrait);

  // Slow scan line
  const scan = ((t * 0.09) % (h + 90)) - 30;
  const beam = ctx.createLinearGradient(0, scan - 26, 0, scan);
  beam.addColorStop(0, 'rgba(0, 240, 255, 0)');
  beam.addColorStop(1, pass === 3 ? 'rgba(0, 255, 136, 0.2)' : 'rgba(0, 240, 255, 0.2)');
  ctx.fillStyle = beam;
  ctx.fillRect(0, scan - 26, w, 26);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, scan, w, 0.8);
  ctx.globalAlpha = 1;

  // Raw crop on the left of the pointer
  if (comparing && pass > 0) {
    const x = Math.min(w - 1, Math.max(1, pointer.x));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, x, h);
    ctx.clip();
    picture(0);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 0.75, 0, 1.5, h);
    ctx.beginPath();
    ctx.arc(x, h / 2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#04090e';
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('↔', x, h / 2 + 4);
    [['RAW', x - 28, AMBER], [`P${pass}`, x + 28, color]].forEach(([label, lx, tint]) => {
      ctx.fillStyle = 'rgba(3, 9, 16, 0.85)';
      ctx.fillRect((lx as number) - 15, 8, 30, 15);
      ctx.fillStyle = tint as string;
      ctx.fillText(label as string, lx as number, 19.5);
    });
    ctx.textAlign = 'left';
  }
}

function drawMesh(ctx: CanvasRenderingContext2D, points: Point[], portrait: Portrait, color: string, grown: number, side: number, t: number) {
  const { mesh } = portrait;
  const count = Math.floor(mesh.length * grown);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const [a, b, c] = mesh[i];
    ctx.moveTo(...points[a]);
    ctx.lineTo(...points[b]);
    ctx.lineTo(...points[c]);
    ctx.closePath();
  }
  ctx.stroke();
  // A facet lights up now and then
  ctx.fillStyle = color;
  for (let k = 0; k < 4; k++) {
    const phase = t / 900 + k * 0.25;
    const [a, b, c] = mesh[Math.floor(Math.abs(Math.sin(Math.floor(phase) * 91.7 + k * 17.3)) * count)] ?? mesh[0];
    ctx.globalAlpha = 0.18 * Math.sin((phase % 1) * Math.PI);
    ctx.beginPath();
    ctx.moveTo(...points[a]);
    ctx.lineTo(...points[b]);
    ctx.lineTo(...points[c]);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const dot = Math.min(1.7, side * 0.0036);
  ctx.beginPath();
  points.forEach(([x, y]) => ctx.rect(x - dot, y - dot, dot * 2, dot * 2));
  ctx.fill();
}

function drawPose(ctx: CanvasRenderingContext2D, points: Point[], portrait: Portrait, side: number, grown: number) {
  const { yaw, pitch, roll } = portrait.pose;
  ctx.font = `600 8.5px ${FONT}`;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 1;
  POSE_POINTS.forEach((i) => {
    const [x, y] = points[i];
    ctx.globalAlpha = 0.85 * grown;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText(`P${i + 1}`, x + 7, y - 5);
  });
  // Head axes out of the tip of the nose
  const rad = Math.PI / 180;
  const [sy, cy] = [Math.sin(yaw * rad), Math.cos(yaw * rad)];
  const [sp, cp] = [Math.sin(pitch * rad), Math.cos(pitch * rad)];
  const [sr, cr] = [Math.sin(roll * rad), Math.cos(roll * rad)];
  const [nx, ny] = points[30];
  const len = side * 0.11 * grown;
  const axis = (x: number, y: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + (x * cr - y * sr) * len, ny + (x * sr + y * cr) * len);
    ctx.stroke();
  };
  ctx.globalAlpha = 0.95 * grown;
  axis(cy, -sy * sp, '#ff5a72');
  axis(0, -cp, '#5dff9b');
  axis(sy * 2.6, sp * 2.6, '#58c8ff');
  ctx.globalAlpha = 1;
}

function drawPoseReadout(ctx: CanvasRenderingContext2D, portrait: Portrait) {
  const { yaw, pitch, roll } = portrait.pose;
  ctx.font = `600 8.5px ${FONT}`;
  ctx.fillStyle = 'rgba(3, 9, 16, 0.86)';
  ctx.fillRect(8, 8, 104, 40);
  [['YAW', yaw, '#58c8ff'], ['PITCH', pitch, '#ff5a72'], ['ROLL', roll, '#5dff9b']].forEach(([name, value, color], i) => {
    ctx.fillStyle = color as string;
    ctx.fillText(name as string, 14, 20 + i * 11.5);
    ctx.fillStyle = '#e4f6ff';
    const v = value as number;
    ctx.fillText(`${v < 0 ? '-' : '+'}${Math.abs(v).toFixed(1).padStart(4, '0')}°`, 60, 20 + i * 11.5);
  });
}

/** Two rows of the embedding: the closer the match, the more the rows look alike */
const EmbeddingStrips: React.FC<{ code: string; similarity: number }> = ({ code, similarity }) => {
  const cells = 56;
  const vectors = useMemo(() => {
    let seed = 7;
    for (const ch of code) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };
    return Array.from({ length: cells }, () => ({ gallery: next(), noise: next() }));
  }, [code]);
  const current = useRef(similarity);
  const canvasRef = useCanvasLoop(({ ctx, w, h, dt }) => {
    current.current += (similarity - current.current) * (1 - Math.exp(-dt / 220));
    const c = current.current;
    const cell = w / cells;
    const row = (h - 3) / 2;
    ctx.clearRect(0, 0, w, h);
    vectors.forEach(({ gallery, noise }, i) => {
      const probe = gallery * c + noise * Math.sqrt(Math.max(0, 1 - c * c));
      [probe, gallery].forEach((v, k) => {
        ctx.fillStyle = v < 0 ? `rgba(0, 200, 255, ${0.1 + Math.min(1, -v) * 0.85})` : `rgba(255, 176, 32, ${0.1 + Math.min(1, v) * 0.85})`;
        ctx.fillRect(i * cell, k * (row + 3), Math.max(1, cell - 0.6), row);
      });
    });
  });
  return <canvas ref={canvasRef} className="bw-bio-strips" />;
};
