import React, { useEffect, useMemo, useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { ModuleSimulationState } from '../../types/console';

interface BiometricsModuleProps {
  state: ModuleSimulationState['biometrics'];
  onSetPass: (pass: 0 | 1 | 2 | 3) => void;
}

// Generate exact 68 canonical facial landmark normalized coordinates around center (0, 0) in [-1, 1]
function build68Landmarks(): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  // 1..17: Jawline contour (17 pts)
  for (let i = 0; i < 17; i++) {
    const t = (i / 16) * Math.PI; // 0 to PI
    const x = -Math.cos(t) * 0.56;
    const y = -0.06 + Math.sin(t) * 0.72;
    pts.push([x, y]);
  }
  // 18..22: Left eyebrow (5 pts)
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    pts.push([-0.42 + u * 0.27, -0.26 - Math.sin(u * Math.PI) * 0.06]);
  }
  // 23..27: Right eyebrow (5 pts)
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    pts.push([0.15 + u * 0.27, -0.26 - Math.sin(u * Math.PI) * 0.06]);
  }
  // 28..31: Nose bridge (4 pts)
  for (let i = 0; i < 4; i++) {
    pts.push([0, -0.18 + i * 0.1]);
  }
  // 32..36: Lower nose base (5 pts)
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) / 2;
    pts.push([u * 0.13, 0.17 - Math.abs(u) * 0.03]);
  }
  // 37..42: Left eye (6 pts)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push([-0.26 + Math.cos(a) * 0.11, -0.14 + Math.sin(a) * 0.045]);
  }
  // 43..48: Right eye (6 pts)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push([0.26 + Math.cos(a) * 0.11, -0.14 + Math.sin(a) * 0.045]);
  }
  // 49..60: Outer lip loop (12 pts)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    pts.push([Math.cos(a) * 0.2, 0.36 + Math.sin(a) * 0.075]);
  }
  // 61..68: Inner lip loop (8 pts)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pts.push([Math.cos(a) * 0.13, 0.36 + Math.sin(a) * 0.035]);
  }
  return pts; // Total = 17 + 5 + 5 + 4 + 5 + 6 + 6 + 12 + 8 = 68 landmarks
}

const PASS_META: Record<0 | 1 | 2 | 3, { label: string; psnr: string; zoom: number; pixelBlock: number; score: number }> = {
  0: { label: 'RAW ROI [48x48 MOSAIC]', psnr: '14.2 dB', zoom: 1.0, pixelBlock: 16, score: 18.4 },
  1: { label: 'PASS 1 // MOTION DEBLUR', psnr: '24.8 dB', zoom: 1.16, pixelBlock: 8, score: 51.2 },
  2: { label: 'PASS 2 // ESRGAN HALLUCINATE', psnr: '31.6 dB', zoom: 1.32, pixelBlock: 3, score: 84.7 },
  3: { label: 'PASS 3 // ARCFACE BIOMETRIC LOCK', psnr: '39.4 dB', zoom: 1.46, pixelBlock: 1, score: 99.4 },
};

export const BiometricsModule: React.FC<BiometricsModuleProps> = ({ state, onSetPass }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarks = useMemo(() => build68Landmarks(), []);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef({ zoom: 1.0, currentPass: state.passLevel });

  useEffect(() => {
    // Draw clean high-resolution procedural subject portrait onto offscreen 260x260 buffer once
    const off = document.createElement('canvas');
    off.width = 260;
    off.height = 260;
    const octx = off.getContext('2d');
    if (octx) {
      // Tactical surveillance dark background with urban bokeh
      const bg = octx.createRadialGradient(130, 120, 20, 130, 130, 150);
      bg.addColorStop(0, '#1e3545');
      bg.addColorStop(0.65, '#0c1824');
      bg.addColorStop(1, '#04080e');
      octx.fillStyle = bg;
      octx.fillRect(0, 0, 260, 260);

      // Shoulders / Coat silhouette
      octx.fillStyle = '#101b26';
      octx.beginPath();
      octx.moveTo(25, 260);
      octx.quadraticCurveTo(60, 198, 130, 198);
      octx.quadraticCurveTo(200, 198, 235, 260);
      octx.closePath();
      octx.fill();

      // Neck
      octx.fillStyle = '#8299a8';
      octx.fillRect(108, 172, 44, 34);

      // Head shaded volume
      const skin = octx.createRadialGradient(122, 112, 12, 130, 126, 78);
      skin.addColorStop(0, '#d8e8f2');
      skin.addColorStop(0.55, '#9ab2c2');
      skin.addColorStop(1, '#4b6272');
      octx.fillStyle = skin;
      octx.beginPath();
      octx.ellipse(130, 122, 54, 68, 0, 0, Math.PI * 2);
      octx.fill();

      // Hair silhouette
      octx.fillStyle = '#16222c';
      octx.beginPath();
      octx.ellipse(130, 82, 56, 36, 0, Math.PI, Math.PI * 2);
      octx.lineTo(185, 115);
      octx.quadraticCurveTo(165, 84, 130, 86);
      octx.quadraticCurveTo(92, 84, 75, 115);
      octx.closePath();
      octx.fill();

      // Eyebrows
      octx.strokeStyle = '#1c2b38';
      octx.lineWidth = 4.2;
      octx.beginPath();
      octx.moveTo(92, 102);
      octx.quadraticCurveTo(106, 97, 118, 103);
      octx.moveTo(142, 103);
      octx.quadraticCurveTo(154, 97, 168, 102);
      octx.stroke();

      // Eyes (iris + pupil + catchlight)
      [105, 155].forEach((ex) => {
        octx.fillStyle = '#eef7fc';
        octx.beginPath();
        octx.ellipse(ex, 114, 11, 5.2, 0, 0, Math.PI * 2);
        octx.fill();

        octx.fillStyle = '#1b3142';
        octx.beginPath();
        octx.arc(ex, 114, 4.4, 0, Math.PI * 2);
        octx.fill();

        octx.fillStyle = '#ffffff';
        octx.fillRect(ex - 2, 112, 2, 2);
      });

      // Nose shadow & bridge
      octx.strokeStyle = 'rgba(42, 64, 80, 0.7)';
      octx.lineWidth = 2.2;
      octx.beginPath();
      octx.moveTo(130, 112);
      octx.lineTo(127, 142);
      octx.lineTo(136, 145);
      octx.stroke();

      // Lips
      octx.fillStyle = '#5d7586';
      octx.beginPath();
      octx.ellipse(130, 162, 18, 5.5, 0, 0, Math.PI * 2);
      octx.fill();
      octx.strokeStyle = '#2d4150';
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.moveTo(112, 162);
      octx.quadraticCurveTo(130, 164, 148, 162);
      octx.stroke();
    }
    offscreenRef.current = off;
  }, []);

  // Auto-step passes smoothly when triggered to Pass 3 from command
  const prevPassRef = useRef(state.passLevel);
  useEffect(() => {
    if (state.passLevel === 3 && prevPassRef.current === 0) {
      // Stage animated cascade Pass 1 -> Pass 2 -> Pass 3
      animRef.current.currentPass = 1;
      soundEngine.playBiometricPass(1);
      const t1 = window.setTimeout(() => {
        animRef.current.currentPass = 2;
        soundEngine.playBiometricPass(2);
      }, 460);
      const t2 = window.setTimeout(() => {
        animRef.current.currentPass = 3;
        soundEngine.playBiometricPass(3);
      }, 940);
      prevPassRef.current = state.passLevel;
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    animRef.current.currentPass = state.passLevel;
    prevPassRef.current = state.passLevel;
  }, [state.passLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pixelTemp = document.createElement('canvas');
    let raf = 0;

    const render = (time: number) => {
      const pass = animRef.current.currentPass;
      const meta = PASS_META[pass];
      animRef.current.zoom += (meta.zoom - animRef.current.zoom) * 0.1;

      const parent = canvas.parentElement;
      const cw = Math.max(180, parent ? parent.clientWidth : 260);
      const ch = Math.max(180, parent ? parent.clientHeight : 260);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      const src = offscreenRef.current;
      if (ctx && src) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = '#050a11';
        ctx.fillRect(0, 0, cw, ch);

        const size = Math.min(cw, ch) * 0.86;
        const drawSize = size * animRef.current.zoom;
        const dx = (cw - drawSize) / 2;
        const dy = (ch - drawSize) / 2;

        // Mosaic / Super-Resolution down-up sampling based on pass block size
        const block = meta.pixelBlock;
        const lowResW = Math.max(16, Math.floor(260 / block));
        pixelTemp.width = lowResW;
        pixelTemp.height = lowResW;
        const pctx = pixelTemp.getContext('2d');
        if (pctx) {
          pctx.imageSmoothingEnabled = pass >= 2;
          pctx.drawImage(src, 0, 0, lowResW, lowResW);
        }

        ctx.imageSmoothingEnabled = pass >= 2;
        ctx.drawImage(pixelTemp, 0, 0, lowResW, lowResW, dx, dy, drawSize, drawSize);

        // Overlay 68-point facial landmarks on Pass 2 & Pass 3
        if (pass >= 2) {
          const faceScale = drawSize * 0.37;
          const fcx = cw / 2;
          const fcy = ch / 2 - drawSize * 0.015;

          // Subtle biometric mesh connections
          ctx.strokeStyle = pass === 3 ? 'rgba(0, 255, 136, 0.32)' : 'rgba(0, 240, 255, 0.25)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const [x1, y1] = landmarks[i];
            const [x2, y2] = landmarks[i + 1];
            ctx.moveTo(fcx + x1 * faceScale, fcy + y1 * faceScale);
            ctx.lineTo(fcx + x2 * faceScale, fcy + y2 * faceScale);
          }
          ctx.stroke();

          // Draw all 68 landmark nodes
          landmarks.forEach(([lx, ly], idx) => {
            const px = fcx + lx * faceScale;
            const py = fcy + ly * faceScale;
            ctx.fillStyle = pass === 3 ? '#00ff88' : '#00f0ff';
            ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
            if (pass === 3 && idx % 11 === 0) {
              ctx.font = '8px "JetBrains Mono", monospace';
              ctx.fillStyle = 'rgba(0, 255, 136, 0.8)';
              ctx.fillText(`P${idx + 1}`, px + 4, py - 2);
            }
          });
        }

        // Scanning laser sweep
        const scanY = ((time * 0.14) % ch);
        const laserGrad = ctx.createLinearGradient(0, scanY - 18, 0, scanY + 4);
        laserGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
        laserGrad.addColorStop(1, pass === 3 ? 'rgba(0, 255, 136, 0.55)' : 'rgba(0, 240, 255, 0.5)');
        ctx.fillStyle = laserGrad;
        ctx.fillRect(0, scanY - 18, cw, 22);

        // Tactical reticle brackets
        const rPad = 16;
        ctx.strokeStyle = pass === 3 ? '#00ff88' : '#00f0ff';
        ctx.lineWidth = 1.5;
        const bLen = 18;
        // TL, TR, BL, BR
        ctx.beginPath();
        ctx.moveTo(rPad, rPad + bLen); ctx.lineTo(rPad, rPad); ctx.lineTo(rPad + bLen, rPad);
        ctx.moveTo(cw - rPad - bLen, rPad); ctx.lineTo(cw - rPad, rPad); ctx.lineTo(cw - rPad, rPad + bLen);
        ctx.moveTo(rPad, ch - rPad - bLen); ctx.lineTo(rPad, ch - rPad); ctx.lineTo(rPad + bLen, ch - rPad);
        ctx.moveTo(cw - rPad - bLen, ch - rPad); ctx.lineTo(cw - rPad, ch - rPad); ctx.lineTo(cw - rPad, ch - rPad - bLen);
        ctx.stroke();

        ctx.restore();
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [landmarks]);

  const activeMeta = PASS_META[state.passLevel];

  const handleAdvancePass = () => {
    const next = ((state.passLevel + 1) % 4) as 0 | 1 | 2 | 3;
    soundEngine.playBiometricPass(next);
    onSetPass(next);
  };

  return (
    <div className="bw-mod-biometrics">
      <div className="bw-bio-viewport">
        <canvas ref={canvasRef} className="bw-full-canvas" />
        <div className="bw-bio-badge-overlay">{activeMeta.label}</div>
      </div>

      <div className="bw-bio-sidebar">
        <div className="bw-bio-section">
          <div className="bw-bio-label">SUBJECT DOSSIER</div>
          <div className="bw-bio-value-lg">
            {state.passLevel === 3 ? state.subjectName : 'UNRESOLVED ROI #9941'}
          </div>
          <div className="bw-bio-sub">
            ID: {state.passLevel === 3 ? state.subjectCode : 'PENDING DECONVOLUTION'}
          </div>
        </div>

        <div className="bw-bio-section">
          <div className="bw-bio-label">68-PT ARCFACE SIMILARITY</div>
          <div className={`bw-bio-score ${state.passLevel === 3 ? 'is-matched' : ''}`}>
            {activeMeta.score.toFixed(1)}%
          </div>
          <div className="bw-progress-track">
            <div
              className={`bw-progress-fill ${state.passLevel === 3 ? 'is-emerald' : ''}`}
              style={{ width: `${activeMeta.score}%` }}
            />
          </div>
          <div className="bw-bio-metrics-grid">
            <div>PSNR: <span>{activeMeta.psnr}</span></div>
            <div>ZOOM: <span>{activeMeta.zoom.toFixed(2)}x</span></div>
            <div>MESH: <span>{state.passLevel >= 2 ? '68 / 68 PTS' : '0 / 68 PTS'}</span></div>
            <div>STATUS: <span>{state.passLevel === 3 ? 'VERIFIED' : 'ENHANCING'}</span></div>
          </div>
        </div>

        <div className="bw-bio-controls">
          <div className="bw-bio-pass-row">
            {([0, 1, 2, 3] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`bw-mini-btn ${state.passLevel === p ? 'is-active' : ''}`}
                onClick={() => {
                  soundEngine.playBiometricPass(p);
                  onSetPass(p);
                }}
              >
                {p === 0 ? 'RAW' : `P${p}`}
              </button>
            ))}
          </div>
          <button type="button" className="bw-action-btn" onClick={handleAdvancePass}>
            {state.passLevel < 3 ? 'ENHANCE SUPER-RES PASS ➔' : 'RESET TO RAW MOSAIC'}
          </button>
        </div>
      </div>
    </div>
  );
};
