import React, { useEffect, useRef } from 'react';
import { ModuleSimulationState } from '../../types/console';

interface RadarModuleProps {
  state: ModuleSimulationState['radar'];
  onChangeMode: (mode: ModuleSimulationState['radar']['mode']) => void;
}

interface RadarTarget {
  id: string;
  angle: number;
  dist: number; // 0.15 .. 0.92
  speed: number;
  hostile: boolean;
}

const BASE_TARGETS: RadarTarget[] = [
  { id: 'TRK-01', angle: 0.45, dist: 0.68, speed: 0.0022, hostile: true },
  { id: 'TRK-02', angle: 1.35, dist: 0.44, speed: -0.0018, hostile: true },
  { id: 'TRK-03', angle: 2.25, dist: 0.77, speed: 0.0014, hostile: false },
  { id: 'TRK-04', angle: 3.1, dist: 0.52, speed: 0.0028, hostile: true },
  { id: 'TRK-05', angle: 4.18, dist: 0.33, speed: -0.0021, hostile: true },
  { id: 'TRK-06', angle: 5.05, dist: 0.84, speed: 0.0016, hostile: false },
  { id: 'BW-UAV', angle: 5.8, dist: 0.58, speed: 0.0031, hostile: false },
];

export const RadarModule: React.FC<RadarModuleProps> = ({ state, onChangeMode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let sweepAngle = 0;

    const render = (t: number) => {
      const parent = canvas.parentElement;
      const cw = Math.max(180, parent ? parent.clientWidth : 360);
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
        ctx.fillStyle = '#04080e';
        ctx.fillRect(0, 0, cw, ch);

        const mode = stateRef.current.mode;
        const cx = cw / 2;
        const cy = ch / 2;
        const radius = Math.min(cx, cy) * 0.84;

        const themeColor =
          mode === 'DRFM_JAMMING'
            ? '#ff2a4b'
            : mode === 'MASTER_OVERRIDE'
            ? '#00ff88'
            : mode === 'TRACK_LOCK'
            ? '#ffb020'
            : '#00f0ff';

        // Concentric range rings (75km, 150km, 225km, 300km)
        [0.25, 0.5, 0.75, 1].forEach((ratio, idx) => {
          ctx.strokeStyle =
            mode === 'DRFM_JAMMING'
              ? 'rgba(255, 42, 75, 0.24)'
              : mode === 'MASTER_OVERRIDE'
              ? 'rgba(0, 255, 136, 0.24)'
              : 'rgba(0, 240, 255, 0.2)';
          ctx.lineWidth = ratio === 1 ? 1.5 : 0.9;
          ctx.beginPath();
          ctx.arc(cx, cy, radius * ratio, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = 'rgba(170, 225, 245, 0.48)';
          ctx.font = '9px "JetBrains Mono", monospace';
          ctx.fillText(`${(idx + 1) * 75}km`, cx + 4, cy - radius * ratio + 11);
        });

        // Crosshairs & 30-deg azimuth spokes
        for (let deg = 0; deg < 360; deg += 30) {
          const rad = (deg * Math.PI) / 180;
          ctx.strokeStyle = 'rgba(0, 240, 255, 0.1)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
          ctx.stroke();

          if (deg % 90 === 0) {
            const lx = cx + Math.cos(rad) * (radius + 13) - 10;
            const ly = cy + Math.sin(rad) * (radius + 13) + 3;
            ctx.fillStyle = themeColor;
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.fillText(`${String(deg).padStart(3, '0')}°`, lx, ly);
          }
        }

        // Safe Extraction Corridor overlay when seized
        if (mode === 'MASTER_OVERRIDE') {
          ctx.fillStyle = 'rgba(0, 255, 136, 0.11)';
          ctx.strokeStyle = 'rgba(0, 255, 136, 0.65)';
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(cx - 26, cy + radius * 0.95);
          ctx.lineTo(cx + 38, cy - radius * 0.95);
          ctx.lineTo(cx + 76, cy - radius * 0.95);
          ctx.lineTo(cx + 12, cy + radius * 0.95);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // DRFM Jamming Radial ECM Interference Spokes
        if (mode === 'DRFM_JAMMING') {
          for (let j = 0; j < 14; j++) {
            const jAngle = ((t * 0.004 + j * 1.93) % (Math.PI * 2));
            ctx.strokeStyle = `rgba(255, 42, 75, ${0.15 + (j % 3) * 0.12})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(jAngle) * radius * 0.15, cy + Math.sin(jAngle) * radius * 0.15);
            ctx.lineTo(cx + Math.cos(jAngle) * radius, cy + Math.sin(jAngle) * radius);
            ctx.stroke();
          }
        }

        // Rotating Sweep Cone
        sweepAngle = (sweepAngle + (mode === 'DRFM_JAMMING' ? 0.048 : 0.026)) % (Math.PI * 2);
        const tailSteps = 22;
        for (let s = 0; s < tailSteps; s++) {
          const a1 = sweepAngle - (s / tailSteps) * 0.68;
          const a2 = sweepAngle - ((s + 1) / tailSteps) * 0.68;
          const alpha = (1 - s / tailSteps) * 0.22;
          ctx.fillStyle =
            mode === 'DRFM_JAMMING'
              ? `rgba(255, 42, 75, ${alpha})`
              : mode === 'MASTER_OVERRIDE'
              ? `rgba(0, 255, 136, ${alpha})`
              : `rgba(0, 240, 255, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, a2, a1);
          ctx.closePath();
          ctx.fill();
        }

        // Leading sweep line
        ctx.strokeStyle = themeColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(sweepAngle) * radius, cy + Math.sin(sweepAngle) * radius);
        ctx.stroke();

        // Render active radar target blips
        BASE_TARGETS.forEach((trk) => {
          const curAngle = trk.angle + t * 0.00025 * (trk.speed > 0 ? 1 : -1);
          const bx = cx + Math.cos(curAngle) * (radius * trk.dist);
          const by = cy + Math.sin(curAngle) * (radius * trk.dist);

          const blipColor =
            mode === 'MASTER_OVERRIDE'
              ? '#00ff88'
              : trk.hostile
              ? '#ff2a4b'
              : '#00f0ff';

          ctx.fillStyle = blipColor;
          ctx.beginPath();
          ctx.arc(bx, by, 3.3, 0, Math.PI * 2);
          ctx.fill();

          // Velocity vector
          ctx.strokeStyle = blipColor;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(curAngle + 1.4) * 13, by + Math.sin(curAngle + 1.4) * 13);
          ctx.stroke();

          // Lock-on diamond reticle
          if (mode === 'TRACK_LOCK' && trk.hostile) {
            ctx.strokeStyle = '#ffb020';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(bx, by - 9);
            ctx.lineTo(bx + 9, by);
            ctx.lineTo(bx, by + 9);
            ctx.lineTo(bx - 9, by);
            ctx.closePath();
            ctx.stroke();
          }

          ctx.font = '9px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(220, 244, 255, 0.85)';
          ctx.fillText(mode === 'MASTER_OVERRIDE' ? `IFF-FRIENDLY` : trk.id, bx + 7, by - 5);
        });

        // Spawn 18+ Phantom DRFM Ghost Targets when jamming!
        if (mode === 'DRFM_JAMMING') {
          for (let g = 0; g < 18; g++) {
            const ga = (g * 0.83 + Math.sin(t * 0.006 + g) * 0.35) % (Math.PI * 2);
            const gd = 0.2 + ((g * 0.19 + (t * 0.0004)) % 0.75);
            const gx = cx + Math.cos(ga) * radius * gd;
            const gy = cy + Math.sin(ga) * radius * gd;

            ctx.strokeStyle = '#ff2a4b';
            ctx.lineWidth = 1.1;
            ctx.strokeRect(gx - 4, gy - 4, 8, 8);
            if (g % 3 === 0) {
              ctx.fillStyle = '#ff7b93';
              ctx.font = '8px "JetBrains Mono", monospace';
              ctx.fillText(`GHOST-${g + 10}`, gx + 6, gy + 3);
            }
          }
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="bw-mod-radar">
      <div className="bw-radar-header">
        <div className="bw-radar-status">
          <span className={`bw-status-pill bw-mode-${state.mode.toLowerCase()}`}>
            MODE: {state.mode.replace('_', ' ')}
          </span>
          <span className="bw-radar-meta">BAND: X/C 9.45GHz • TRACKS: {state.threatCount}</span>
        </div>
        <div className="bw-radar-btns">
          {(['SCANNING', 'TRACK_LOCK', 'DRFM_JAMMING', 'MASTER_OVERRIDE'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`bw-mini-btn ${state.mode === m ? 'is-active' : ''}`}
              onClick={() => onChangeMode(m)}
            >
              {m === 'SCANNING'
                ? 'SCAN'
                : m === 'TRACK_LOCK'
                ? 'LOCK'
                : m === 'DRFM_JAMMING'
                ? 'JAM'
                : 'SEIZE'}
            </button>
          ))}
        </div>
      </div>
      <div className="bw-radar-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>
    </div>
  );
};
