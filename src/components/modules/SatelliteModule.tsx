import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { ModuleSimulationState } from '../../types/console';

interface SatelliteModuleProps {
  state: ModuleSimulationState['satellite'];
  onChangeMode: (mode: ModuleSimulationState['satellite']['orbitMode']) => void;
  onZoomChange: (zoom: number) => void;
}

export const SatelliteModule: React.FC<SatelliteModuleProps> = ({
  state,
  onChangeMode,
  onZoomChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const smoothZoomRef = useRef(state.zoomLevel);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const render = (t: number) => {
      const parent = canvas.parentElement;
      const cw = Math.max(200, parent ? parent.clientWidth : 440);
      const ch = Math.max(180, parent ? parent.clientHeight : 300);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);

        const cur = stateRef.current;
        smoothZoomRef.current += (cur.zoomLevel - smoothZoomRef.current) * 0.08;
        const z = smoothZoomRef.current;
        const sec = t * 0.001;

        // Palette based on sensor mode
        const isSar = cur.orbitMode === 'SAR_SYNTHETIC';
        const isThermal = cur.orbitMode === 'THERMAL_IR';

        ctx.fillStyle = isThermal ? '#11031e' : isSar ? '#040d14' : '#061017';
        ctx.fillRect(0, 0, cw, ch);

        const cx = cw / 2;
        const cy = ch / 2;

        // Transform for orbital zoom & slight satellite drift
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(z, z);
        const driftX = Math.sin(sec * 0.35) * 6;
        const driftY = Math.cos(sec * 0.28) * 5;
        ctx.translate(driftX, driftY);

        // Topographic contour lines
        for (let ring = 1; ring <= 7; ring++) {
          ctx.strokeStyle = isThermal
            ? `rgba(255, 110, 40, ${0.12 + (ring % 2) * 0.08})`
            : isSar
            ? `rgba(0, 240, 255, ${0.12 + (ring % 2) * 0.08})`
            : `rgba(110, 220, 180, ${0.12 + (ring % 2) * 0.06})`;
          ctx.lineWidth = 0.8 / z;
          ctx.beginPath();
          for (let a = 0; a <= Math.PI * 2 + 0.2; a += 0.22) {
            const rad =
              ring * 24 +
              Math.sin(a * 3 + ring) * 9 +
              Math.cos(a * 5 - ring * 0.7) * 5;
            const px = Math.cos(a) * rad * 1.3;
            const py = Math.sin(a) * rad * 0.85;
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Roadway / Facility Compound Vector Blueprint
        ctx.strokeStyle = isThermal ? 'rgba(255, 180, 32, 0.45)' : 'rgba(0, 240, 255, 0.35)';
        ctx.lineWidth = 1.3 / z;
        ctx.beginPath();
        ctx.moveTo(-220, 38);
        ctx.lineTo(220, -24);
        ctx.moveTo(-45, -160);
        ctx.lineTo(28, 160);
        ctx.stroke();

        // Compound Buildings / Structures (Thermal or SAR radar backscatter)
        const structures = [
          [-26, -18, 32, 22],
          [14, -26, 24, 34],
          [-38, 14, 22, 18],
          [12, 18, 28, 16],
          [-4, -4, 12, 12],
        ];
        structures.forEach(([bx, by, bw, bh], idx) => {
          ctx.fillStyle = isThermal
            ? idx === 4
              ? 'rgba(255, 235, 130, 0.85)'
              : 'rgba(245, 66, 108, 0.55)'
            : isSar
            ? 'rgba(0, 240, 255, 0.28)'
            : 'rgba(130, 230, 195, 0.25)';
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = isThermal ? '#ffb020' : '#00f0ff';
          ctx.lineWidth = 1 / z;
          ctx.strokeRect(bx, by, bw, bh);
        });

        // Moving Convoy Dots along highway
        for (let c = 0; c < 3; c++) {
          const prog = ((sec * 0.12 + c * 0.14) % 1) - 0.5;
          const vx = prog * 320;
          const vy = 7 - prog * 45;
          ctx.fillStyle = isThermal ? '#ffffff' : '#00ff88';
          ctx.fillRect(vx - 2.5 / z, vy - 2.5 / z, 5 / z, 5 / z);
        }

        ctx.restore();

        // Synthetic Aperture Radar Vertical Sweep Beam
        const sweepX = ((t * 0.16) % (cw + 60)) - 30;
        const sGrad = ctx.createLinearGradient(sweepX - 35, 0, sweepX + 4, 0);
        sGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
        sGrad.addColorStop(1, isThermal ? 'rgba(255, 176, 32, 0.35)' : 'rgba(0, 240, 255, 0.36)');
        ctx.fillStyle = sGrad;
        ctx.fillRect(sweepX - 35, 0, 39, ch);

        // Converging Orbital Target Lock Reticle
        const pulse = Math.sin(sec * 5) * 3;
        const boxR = 34 + pulse;
        ctx.strokeStyle = cur.scanning ? '#00ff88' : '#00f0ff';
        ctx.lineWidth = 1.5;

        // Outer crosshair lines
        ctx.beginPath();
        ctx.moveTo(cx - boxR - 22, cy); ctx.lineTo(cx - 10, cy);
        ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + boxR + 22, cy);
        ctx.moveTo(cx, cy - boxR - 22); ctx.lineTo(cx, cy - 10);
        ctx.moveTo(cx, cy + 10); ctx.lineTo(cx, cy + boxR + 22);
        ctx.stroke();

        // Corner brackets around target
        const cLen = 11;
        ctx.beginPath();
        ctx.moveTo(cx - boxR, cy - boxR + cLen); ctx.lineTo(cx - boxR, cy - boxR); ctx.lineTo(cx - boxR + cLen, cy - boxR);
        ctx.moveTo(cx + boxR - cLen, cy - boxR); ctx.lineTo(cx + boxR, cy - boxR); ctx.lineTo(cx + boxR, cy - boxR + cLen);
        ctx.moveTo(cx - boxR, cy + boxR - cLen); ctx.lineTo(cx - boxR, cy + boxR); ctx.lineTo(cx - boxR + cLen, cy + boxR);
        ctx.moveTo(cx + boxR - cLen, cy + boxR); ctx.lineTo(cx + boxR, cy + boxR); ctx.lineTo(cx + boxR, cy + boxR - cLen);
        ctx.stroke();

        // HUD Telemetry text
        ctx.fillStyle = 'rgba(3, 9, 16, 0.78)';
        ctx.fillRect(8, 8, 225, 38);
        ctx.fillStyle = '#00f0ff';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(`SAT: USA-314 [LEO 412km // ${z.toFixed(1)}x]`, 14, 22);
        ctx.fillStyle = '#00ff88';
        ctx.fillText(`LOC: ${cur.lockedCoords}`, 14, 37);

        ctx.fillStyle = 'rgba(3, 9, 16, 0.78)';
        ctx.fillRect(8, ch - 28, Math.min(cw - 16, 280), 20);
        ctx.fillStyle = '#ffb020';
        ctx.fillText(`TARGET: ${cur.targetLabel}`, 14, ch - 14);

        ctx.restore();
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="bw-mod-satellite">
      <div className="bw-cctv-toolbar">
        <div className="bw-cctv-tabs">
          {(['SAR_SYNTHETIC', 'OPTICAL_KH11', 'THERMAL_IR'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`bw-mini-btn ${state.orbitMode === m ? 'is-active' : ''}`}
              onClick={() => {
                soundEngine.playOrbitalLock();
                onChangeMode(m);
              }}
            >
              {m === 'SAR_SYNTHETIC' ? 'SAR-RADAR' : m === 'OPTICAL_KH11' ? 'KH-11 OPTIC' : 'THERMAL-IR'}
            </button>
          ))}
        </div>
        <div className="bw-cctv-tabs">
          {[1.2, 2.4, 3.8].map((z) => (
            <button
              key={z}
              type="button"
              className={`bw-mini-btn ${Math.abs(state.zoomLevel - z) < 0.3 ? 'is-active' : ''}`}
              onClick={() => {
                soundEngine.playKeystroke(200);
                onZoomChange(z);
              }}
            >
              {z}x
            </button>
          ))}
        </div>
      </div>
      <div className="bw-cctv-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>
    </div>
  );
};
