import React, { useRef } from 'react';
import {
  CAMERA_SCENES,
  Cast,
  Detection,
  SCENE_H,
  SCENE_W,
  scenePlate,
  thermalColor,
} from '../../fx/cctvScenes';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface CctvModuleProps {
  state: ModuleSimulationState['cctv'];
  onSelectChannel: (ch: number | null) => void;
  onToggleLoop: () => void;
}

interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const LOOP_MS = 3000;
const CRIMSON = '#ff2a4b';
const AMBER = '#ffb020';
const CYAN = '#00f0ff';
const EMERALD = '#00ff88';

const quadrant = (i: number, w: number, h: number): Tile => ({
  x: (i % 2) * (w / 2),
  y: Math.floor(i / 2) * (h / 2),
  w: w / 2,
  h: h / 2,
});

let texture: { grain: HTMLCanvasElement; lines: HTMLCanvasElement } | null = null;

function getTexture() {
  if (texture) return texture;
  const grain = document.createElement('canvas');
  grain.width = grain.height = 160;
  const gctx = grain.getContext('2d')!;
  const image = gctx.createImageData(160, 160);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.random() * 255;
    image.data.set([v, v, v, 255], i);
  }
  gctx.putImageData(image, 0, 0);
  const lines = document.createElement('canvas');
  lines.width = 4;
  lines.height = 3;
  const lctx = lines.getContext('2d')!;
  lctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  lctx.fillRect(0, 0, 4, 1);
  texture = { grain, lines };
  return texture;
}

/** Picture only: background, actors, sensor texture. Returns the boxes in screen coordinates. */
function drawPicture(ctx: CanvasRenderingContext2D, ch: number, tile: Tile, sec: number, cast: Cast): Detection[] {
  const scene = CAMERA_SCENES[ch];
  // Fill the tile like a video wall does: crop, never squash
  const scale = Math.max(tile.w / SCENE_W, tile.h / SCENE_H);
  const sway = Math.sin(sec * 0.23 + ch * 2) * 0.012;
  const ox = tile.x + (tile.w - SCENE_W * scale) * (0.5 + sway);
  const oy = tile.y + (tile.h - SCENE_H * scale) / 2;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.drawImage(scenePlate(ch), 0, 0, SCENE_W, SCENE_H);
  const found = scene.animate(ctx, sec, cast);
  ctx.restore();

  const { grain, lines } = getTexture();
  ctx.save();
  ctx.globalAlpha = ch === 0 ? 0.13 : 0.07;
  ctx.globalCompositeOperation = 'overlay';
  ctx.translate(tile.x - Math.random() * 60, tile.y - Math.random() * 60);
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')!;
  ctx.fillRect(0, 0, tile.w + 60, tile.h + 60);
  ctx.restore();
  ctx.fillStyle = ctx.createPattern(lines, 'repeat')!;
  ctx.fillRect(tile.x, tile.y, tile.w, tile.h);

  const cx = tile.x + tile.w / 2;
  const cy = tile.y + tile.h / 2;
  const vignette = ctx.createRadialGradient(cx, cy, Math.min(tile.w, tile.h) * 0.35, cx, cy, Math.hypot(tile.w, tile.h) * 0.56);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, `rgba(0, 0, 0, ${ch === 0 ? 0.82 : 0.6})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(tile.x, tile.y, tile.w, tile.h);

  return found.map((d) => ({ ...d, x: ox + d.x * scale, y: oy + d.y * scale, w: d.w * scale, h: d.h * scale }));
}

/** Tape-style tearing: shifts a few horizontal bands of what is already on the canvas */
function tear(ctx: CanvasRenderingContext2D, tile: Tile, strength: number) {
  const density = ctx.getTransform().a;
  for (let i = 0; i < 6; i++) {
    const y = tile.y + Math.random() * tile.h;
    const h = Math.min(tile.y + tile.h - y, 2 + Math.random() * tile.h * 0.09);
    const dx = (Math.random() - 0.5) * tile.w * 0.16 * strength;
    if (h < 1) continue;
    ctx.drawImage(ctx.canvas, tile.x * density, y * density, tile.w * density, h * density, tile.x + dx, y, tile.w, h);
  }
  ctx.fillStyle = `rgba(210, 240, 255, ${0.16 * strength})`;
  ctx.fillRect(tile.x, tile.y + Math.random() * tile.h, tile.w, 2);
}

function drawDetections(ctx: CanvasRenderingContext2D, tile: Tile, boxes: Detection[], alert: boolean, tint: string) {
  boxes.forEach((b) => {
    const color = b.target ? (alert ? CRIMSON : CYAN) : tint;
    const arm = Math.min(9, b.w * 0.28, b.h * 0.28);
    ctx.strokeStyle = color;
    ctx.globalAlpha = b.target ? 1 : 0.75;
    ctx.lineWidth = b.target ? 1.6 : 1;
    ctx.beginPath();
    [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]].forEach(([x, y, dx, dy]) => {
      ctx.moveTo(x + dx * arm, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * arm);
    });
    ctx.stroke();
    if (tile.w > 190 && tile.h > 105 && (b.target || b.h > 16)) {
      ctx.font = `600 ${tile.w > 420 ? 10 : 8.5}px ${FONT}`;
      const width = ctx.measureText(b.label).width;
      const x = Math.min(tile.x + tile.w - width - 7, Math.max(tile.x + 7, b.x + 3));
      const y = Math.max(tile.y + 36, b.y - 5);
      ctx.fillStyle = 'rgba(3, 8, 14, 0.72)';
      ctx.fillRect(x - 3, y - 9.5, width + 6, 12.5);
      ctx.fillStyle = color;
      ctx.fillText(b.label, x, y);
    }
    ctx.globalAlpha = 1;
  });
}

function drawHud(ctx: CanvasRenderingContext2D, ch: number, tile: Tile, t: number, looped: boolean, alert: boolean, count: number) {
  const scene = CAMERA_SCENES[ch];
  const { x, y, w, h } = tile;
  const small = w < 240;
  const size = small ? 8.5 : 10;
  const line = size + 7;
  ctx.font = `600 ${size}px ${FONT}`;

  // Right first: the status always fits, the name takes what is left
  const status = looped ? (small ? '⟳ LOOP' : '⟳ LOOP SPOOFING') : 'REC';
  const statusW = ctx.measureText(status).width + (looped ? 10 : 20);
  ctx.fillStyle = looped ? 'rgba(60, 36, 0, 0.82)' : 'rgba(4, 9, 16, 0.66)';
  ctx.fillRect(x + w - statusW - 5, y + 5, statusW, line);
  ctx.fillStyle = looped ? AMBER : '#ff8596';
  ctx.fillText(status, x + w - statusW + (looped ? 0 : 10), y + 5 + size + 2);
  if (!looped && Math.floor(t / 480) % 2 === 0) {
    ctx.fillStyle = CRIMSON;
    ctx.beginPath();
    ctx.arc(x + w - statusW + 2, y + 5 + line / 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const full = `${scene.code} // ${scene.name}`;
  const title = ctx.measureText(full).width + statusW + 26 < w ? full : scene.code;
  ctx.fillStyle = 'rgba(4, 9, 16, 0.66)';
  ctx.fillRect(x + 5, y + 5, ctx.measureText(title).width + 10, line);
  ctx.fillStyle = '#e4f6ff';
  ctx.fillText(title, x + 10, y + 5 + size + 2);

  if (h < 74) return;
  const now = new Date();
  const frame = String(Math.floor((now.getMilliseconds() / 1000) * Number(scene.rate))).padStart(2, '0');
  const code = `${now.toTimeString().slice(0, 8)}:${frame}${w > 170 ? ` [${scene.sensor}]` : ''}`;
  ctx.fillStyle = 'rgba(4, 9, 16, 0.62)';
  ctx.fillRect(x + 5, y + h - line - 5, ctx.measureText(code).width + 10, line);
  ctx.fillStyle = scene.tint;
  ctx.fillText(code, x + 10, y + h - 9);

  if (w > 420) {
    const info = `${scene.rate} FPS • ${count ? `${count} OBJ` : 'NO MOTION'}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(200, 225, 240, 0.75)';
    ctx.fillText(info, x + w - 10, y + h - 9);
    ctx.textAlign = 'left';
  }
  // Temperature scale of the thermal camera
  if (ch === 1 && h > 130) {
    const top = y + 34;
    const height = Math.min(120, h - 80);
    for (let i = 0; i < height; i += 2) {
      ctx.fillStyle = thermalColor(1 - i / height);
      ctx.fillRect(x + w - 13, top + i, 7, 2);
    }
    ctx.font = `500 8px ${FONT}`;
    ctx.fillStyle = '#ffe7b8';
    ctx.textAlign = 'right';
    ctx.fillText('48°', x + w - 16, top + 7);
    ctx.fillText('12°', x + w - 16, top + height);
    ctx.textAlign = 'left';
  }
  if (alert) {
    const label = 'MOTION ALERT';
    ctx.font = `700 ${size}px ${FONT}`;
    const width = ctx.measureText(label).width + 12;
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 0.012);
    ctx.fillStyle = CRIMSON;
    ctx.fillRect(x + 5, y + 9 + line, width, line);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + 11, y + 9 + line + size + 2);
  }
}

export const CctvModule: React.FC<CctvModuleProps> = ({ state, onSelectChannel, onToggleLoop }) => {
  const { selectedChannel, loopInjected, alertChannel } = state;
  // Which feed is (or was last) enlarged, how far it is open, and when the picture last switched
  const zoom = useRef({ front: selectedChannel ?? 0, open: selectedChannel === null ? 0 : 1, cutAt: -9999, wasLooped: loopInjected });

  const draw = ({ ctx, w, h, t, dt, pointer }: CanvasFrame) => {
    const z = zoom.current;
    if (selectedChannel !== null && selectedChannel !== z.front) {
      if (z.open > 0.5) z.cutAt = t;
      z.front = selectedChannel;
    }
    if (loopInjected !== z.wasLooped) {
      z.wasLooped = loopInjected;
      z.cutAt = t;
    }
    z.open += ((selectedChannel === null ? 0 : 1) - z.open) * (1 - Math.exp(-dt / 65));
    if (Math.abs(z.open - Math.round(z.open)) < 0.004) z.open = Math.round(z.open);

    const drawFeed = (ch: number, tile: Tile) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(tile.x, tile.y, tile.w, tile.h);
      ctx.clip();
      const alert = alertChannel === ch && !loopInjected;
      const time = loopInjected ? t % LOOP_MS : t;
      const boxes = drawPicture(ctx, ch, tile, time / 1000, loopInjected ? 'empty' : 'normal');
      const sinceCut = t - z.cutAt;
      if (loopInjected && time < 110) tear(ctx, tile, 0.8);
      if (sinceCut < 260) tear(ctx, tile, 2 * (1 - sinceCut / 260));
      drawDetections(ctx, tile, boxes, alert, CAMERA_SCENES[ch].tint);
      drawHud(ctx, ch, tile, t, loopInjected, alert, boxes.length);

      // What the guards do not get to see
      if (loopInjected && tile.w > 270 && tile.h > 150) {
        const pw = Math.min(210, tile.w * 0.36);
        const pip = { w: pw, h: pw * 0.5625, x: tile.x + tile.w - pw - 8, y: tile.y + tile.h - pw * 0.5625 - 26 };
        ctx.save();
        ctx.beginPath();
        ctx.rect(pip.x, pip.y, pip.w, pip.h);
        ctx.clip();
        const team = drawPicture(ctx, ch, pip, t / 1000, 'ops');
        drawDetections(ctx, { ...pip, w: 200, h: 120 }, team, false, EMERALD);
        ctx.restore();
        ctx.strokeStyle = EMERALD;
        ctx.lineWidth = 1;
        ctx.strokeRect(pip.x + 0.5, pip.y + 0.5, pip.w - 1, pip.h - 1);
        ctx.font = `700 8.5px ${FONT}`;
        ctx.fillStyle = 'rgba(0, 30, 16, 0.88)';
        ctx.fillRect(pip.x, pip.y - 13, 72, 13);
        ctx.fillStyle = EMERALD;
        ctx.fillText('TRUE FEED', pip.x + 6, pip.y - 3.5);
      }

      const hovered = pointer.inside && pointer.x >= tile.x && pointer.x < tile.x + tile.w && pointer.y >= tile.y && pointer.y < tile.y + tile.h;
      ctx.strokeStyle = alert ? CRIMSON : hovered ? CYAN : 'rgba(0, 240, 255, 0.24)';
      ctx.lineWidth = alert ? 2 : 1;
      ctx.strokeRect(tile.x + 0.5, tile.y + 0.5, tile.w - 1, tile.h - 1);
      ctx.restore();
    };

    if (z.open < 1) {
      CAMERA_SCENES.forEach((_, ch) => {
        if (ch !== z.front || z.open === 0) drawFeed(ch, quadrant(ch, w, h));
      });
    }
    if (z.open > 0) {
      const q = quadrant(z.front, w, h);
      const k = z.open;
      drawFeed(z.front, { x: q.x * (1 - k), y: q.y * (1 - k), w: q.w + (w - q.w) * k, h: q.h + (h - q.h) * k });
    }
  };
  const canvasRef = useCanvasLoop(draw);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (selectedChannel !== null) {
      onSelectChannel(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const col = e.clientX - rect.left < rect.width / 2 ? 0 : 1;
    const row = e.clientY - rect.top < rect.height / 2 ? 0 : 1;
    onSelectChannel(row * 2 + col);
  };

  return (
    <div className="bw-mod-cctv">
      <div className="bw-mod-toolbar">
        <div className="bw-btn-group">
          <button
            type="button"
            className={`bw-mini-btn ${selectedChannel === null ? 'is-active' : ''}`}
            onClick={() => onSelectChannel(null)}
          >
            4-SPLIT
          </button>
          {CAMERA_SCENES.map((scene, ch) => (
            <button
              key={scene.code}
              type="button"
              className={`bw-mini-btn ${selectedChannel === ch ? 'is-active' : ''}`}
              onClick={() => onSelectChannel(ch)}
              title={`${scene.code} // ${scene.name}`}
            >
              <span className="bw-wide-only">CH-0</span>
              {ch + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`bw-mini-btn bw-btn-amber ${loopInjected ? 'is-active' : ''}`}
          onClick={onToggleLoop}
        >
          {loopInjected ? '⟳ LOOP ACTIVE' : 'INJECT LOOP'}
        </button>
      </div>
      <div className="bw-cctv-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="bw-full-canvas"
          onClick={handleCanvasClick}
          title="Click a feed to enlarge it, click again for all four"
        />
      </div>
    </div>
  );
};
