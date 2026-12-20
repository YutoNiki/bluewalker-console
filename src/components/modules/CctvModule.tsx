import React, { useEffect, useRef } from 'react';
import { ModuleSimulationState } from '../../types/console';

interface CctvModuleProps {
  state: ModuleSimulationState['cctv'];
  onSelectChannel: (ch: number | null) => void;
  onToggleLoop: () => void;
}

const CHANNELS = [
  { id: 0, code: 'CAM-01 // PERIMETER GATE', mode: 'NVG-GEN3', fps: '29.97' },
  { id: 1, code: 'CAM-02 // CORE VAULT RACK', mode: 'FLIR-IR', fps: '60.00' },
  { id: 2, code: 'CAM-03 // E119 OVERPASS', mode: 'MONO-ANPR', fps: '30.00' },
  { id: 3, code: 'CAM-04 // SUB-LEVEL B2', mode: 'CCTV-HD', fps: '25.00' },
];

export const CctvModule: React.FC<CctvModuleProps> = ({
  state,
  onSelectChannel,
  onToggleLoop,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    let rafId = 0;

    const drawSingleFeed = (
      ctx: CanvasRenderingContext2D,
      ch: number,
      x: number,
      y: number,
      w: number,
      h: number,
      t: number,
      looped: boolean,
      isAlert: boolean
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();

      // Effective time (loops tightly every 3s if loop-injected for subtle stutter realism)
      const effT = looped ? (t % 3000) : t;
      const sec = effT * 0.001;

      if (ch === 0) {
        // CAM-01: Night Vision Phosphor Green Perimeter Gate
        const grad = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, w * 0.08, x + w * 0.5, y + h * 0.5, w * 0.72);
        grad.addColorStop(0, '#133a1e');
        grad.addColorStop(1, '#030d06');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);

        // Ground perspective horizon & chain-link fence grid
        const horizon = y + h * 0.45;
        ctx.strokeStyle = 'rgba(72, 255, 128, 0.16)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 10; i++) {
          const px = x + (w / 10) * i;
          ctx.beginPath();
          ctx.moveTo(px, horizon - 18);
          ctx.lineTo(px, horizon + 26);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(x, horizon);
        ctx.lineTo(x + w, horizon);
        ctx.stroke();

        // Sweeping guard tower searchlight
        const beamX = x + w * (0.5 + Math.sin(sec * 0.9) * 0.34);
        const beamGrad = ctx.createLinearGradient(x + w * 0.85, y + 10, beamX, y + h);
        beamGrad.addColorStop(0, 'rgba(130, 255, 165, 0.28)');
        beamGrad.addColorStop(1, 'rgba(80, 255, 120, 0.02)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.85, y + 8);
        ctx.lineTo(beamX - 38, y + h);
        ctx.lineTo(beamX + 38, y + h);
        ctx.closePath();
        ctx.fill();

        // Patrolling guard / patrol SUV silhouette
        if (!looped) {
          const gx = x + ((sec * 26) % (w + 40)) - 20;
          ctx.fillStyle = 'rgba(155, 255, 180, 0.65)';
          ctx.fillRect(gx, horizon + 12, 24, 11);
          ctx.strokeStyle = '#5eff96';
          ctx.strokeRect(gx - 3, horizon + 9, 30, 17);
        }
      } else if (ch === 1) {
        // CAM-02: Thermal FLIR IR Heatmap Server Vault
        ctx.fillStyle = '#120428';
        ctx.fillRect(x, y, w, h);

        // Server racks emitting thermal plumes
        const rackCount = 5;
        const rw = (w - 30) / rackCount;
        for (let r = 0; r < rackCount; r++) {
          const rx = x + 15 + r * rw;
          const ry = y + h * 0.22;
          const rh = h * 0.6;
          const heat = 0.5 + 0.35 * Math.sin(sec * 1.7 + r * 1.3);
          const rGrad = ctx.createLinearGradient(rx, ry + rh, rx, ry);
          rGrad.addColorStop(0, '#3a0ca3');
          rGrad.addColorStop(0.5, `rgba(247, 37, 133, ${0.55 + heat * 0.3})`);
          rGrad.addColorStop(1, `rgba(255, 186, 8, ${0.45 + heat * 0.4})`);
          ctx.fillStyle = rGrad;
          ctx.fillRect(rx + 4, ry, rw - 10, rh);
        }

        // Moving human thermal signature
        if (!looped) {
          const hx = x + w * (0.5 + Math.cos(sec * 1.1) * 0.28);
          const hy = y + h * 0.62;
          const hGrad = ctx.createRadialGradient(hx, hy, 2, hx, hy, 24);
          hGrad.addColorStop(0, '#ffffff');
          hGrad.addColorStop(0.35, '#ffbe0b');
          hGrad.addColorStop(0.7, '#fb5607');
          hGrad.addColorStop(1, 'rgba(131, 56, 236, 0)');
          ctx.fillStyle = hGrad;
          ctx.beginPath();
          ctx.arc(hx, hy, 24, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ch === 2) {
        // CAM-03: Urban Highway E119 Monochrome ANPR Feed
        ctx.fillStyle = '#0c1015';
        ctx.fillRect(x, y, w, h);

        // Perspective highway lanes converging toward top center
        const vx = x + w * 0.5;
        const vy = y + h * 0.18;
        ctx.strokeStyle = 'rgba(200, 215, 230, 0.24)';
        ctx.lineWidth = 1.2;
        [-0.45, -0.15, 0.15, 0.45].forEach((offset) => {
          ctx.beginPath();
          ctx.moveTo(vx + offset * 24, vy);
          ctx.lineTo(vx + offset * w * 1.1, y + h);
          ctx.stroke();
        });

        // Moving vehicles + HVT tracking bounding box
        for (let v = 0; v < 3; v++) {
          const prog = ((sec * (0.38 + v * 0.11) + v * 0.33) % 1);
          const lane = v - 1;
          const cyPos = vy + prog * (h * 0.78);
          const cxPos = vx + lane * (14 + prog * w * 0.26);
          const vw = 10 + prog * 24;
          const vh = 7 + prog * 15;

          ctx.fillStyle = 'rgba(215, 228, 240, 0.75)';
          ctx.fillRect(cxPos - vw / 2, cyPos - vh / 2, vw, vh);

          // Target HVT ROI highlight on vehicle #1
          if (v === 1) {
            ctx.strokeStyle = isAlert ? '#ff2a4b' : '#00f0ff';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(cxPos - vw * 0.8, cyPos - vh * 0.9, vw * 1.6, vh * 1.8);
            ctx.fillStyle = isAlert ? '#ff2a4b' : '#00f0ff';
            ctx.font = '9px "JetBrains Mono", monospace';
            ctx.fillText('ROI #9941 [HVT]', cxPos - vw * 0.8, cyPos - vh * 0.9 - 3);
          }
        }
      } else {
        // CAM-04: Underground Bunker Corridor Perspective
        ctx.fillStyle = '#080e16';
        ctx.fillRect(x, y, w, h);

        const cx = x + w * 0.5 + Math.sin(sec * 0.45) * 8;
        const cy = y + h * 0.46;
        ctx.strokeStyle = 'rgba(0, 220, 255, 0.22)';
        ctx.lineWidth = 1;
        // Corridor perspective lines
        [
          [x, y],
          [x + w, y],
          [x, y + h],
          [x + w, y + h],
        ].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        });

        for (let d = 1; d <= 4; d++) {
          const s = d / 5;
          const rw = w * (1 - s * 0.72);
          const rh = h * (1 - s * 0.72);
          ctx.strokeRect(cx - rw / 2, cy - rh / 2, rw, rh);
        }
      }

      // Procedural CRT Scanlines & light noise speckles
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let sy = y; sy < y + h; sy += 3) {
        ctx.fillRect(x, sy, w, 1);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      for (let n = 0; n < 18; n++) {
        const nx = x + ((Math.sin(t * 0.013 + n * 97.3) * 0.5 + 0.5) * w);
        const ny = y + ((Math.cos(t * 0.017 + n * 53.7) * 0.5 + 0.5) * h);
        ctx.fillRect(nx, ny, 2, 1.5);
      }

      // Channel Header Overlay
      const meta = CHANNELS[ch];
      ctx.fillStyle = 'rgba(4, 9, 16, 0.72)';
      ctx.fillRect(x + 6, y + 6, Math.min(w - 12, 195), 20);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#d7f4ff';
      ctx.fillText(meta.code, x + 11, y + 19);

      // REC or LOOP SPOOF badge
      const blink = Math.floor(t / 480) % 2 === 0;
      if (looped) {
        ctx.fillStyle = 'rgba(255, 176, 32, 0.2)';
        ctx.fillRect(x + w - 122, y + 6, 116, 20);
        ctx.fillStyle = '#ffb020';
        ctx.fillText('⟳ LOOP SPOOFING', x + w - 116, y + 19);
      } else {
        if (blink) {
          ctx.fillStyle = '#ff2a4b';
          ctx.beginPath();
          ctx.arc(x + w - 50, y + 16, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ff6b81';
        ctx.fillText('REC', x + w - 41, y + 19);
      }

      // Live SMPTE Timecode bottom-left
      const now = new Date();
      const ff = String(Math.floor((now.getMilliseconds() / 1000) * 30)).padStart(2, '0');
      const tc = `${now.toTimeString().slice(0, 8)}:${ff} [${meta.mode}]`;
      ctx.fillStyle = 'rgba(4, 9, 16, 0.68)';
      ctx.fillRect(x + 6, y + h - 24, Math.min(w - 12, 190), 18);
      ctx.fillStyle = '#7bdff2';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(tc, x + 11, y + h - 11);

      // Alert border
      ctx.strokeStyle = isAlert ? '#ff2a4b' : 'rgba(0, 240, 255, 0.22)';
      ctx.lineWidth = isAlert ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.restore();
    };

    const render = (t: number) => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(160, Math.floor(rect.width));
      const ch = Math.max(140, Math.floor(rect.height));

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cw, ch);

        const sel = stateRef.current.selectedChannel;
        const looped = stateRef.current.loopInjected;
        const alertCh = stateRef.current.alertChannel;

        if (sel !== null) {
          drawSingleFeed(ctx, sel, 0, 0, cw, ch, t, looped, alertCh === sel);
        } else {
          const hw = Math.floor(cw / 2);
          const hh = Math.floor(ch / 2);
          drawSingleFeed(ctx, 0, 0, 0, hw, hh, t, looped, alertCh === 0);
          drawSingleFeed(ctx, 1, hw, 0, cw - hw, hh, t, looped, alertCh === 1);
          drawSingleFeed(ctx, 2, 0, hh, hw, ch - hh, t, looped, alertCh === 2);
          drawSingleFeed(ctx, 3, hw, hh, cw - hw, ch - hh, t, looped, alertCh === 3);
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (state.selectedChannel !== null) {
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
      <div className="bw-cctv-toolbar">
        <div className="bw-cctv-tabs">
          <button
            type="button"
            className={`bw-mini-btn ${state.selectedChannel === null ? 'is-active' : ''}`}
            onClick={() => onSelectChannel(null)}
          >
            4-SPLIT
          </button>
          {CHANNELS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`bw-mini-btn ${state.selectedChannel === c.id ? 'is-active' : ''}`}
              onClick={() => onSelectChannel(c.id)}
            >
              CH-0{c.id + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`bw-mini-btn bw-btn-amber ${state.loopInjected ? 'is-active' : ''}`}
          onClick={onToggleLoop}
        >
          {state.loopInjected ? '⟳ LOOP ACTIVE' : 'INJECT 60s LOOP'}
        </button>
      </div>
      <div className="bw-cctv-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="bw-full-canvas"
          onClick={handleCanvasClick}
          title="Click any feed to toggle 1CH full zoom"
        />
      </div>
    </div>
  );
};
