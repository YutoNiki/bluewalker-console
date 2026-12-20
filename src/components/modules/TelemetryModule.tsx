import React, { useEffect, useRef } from 'react';
import { ModuleSimulationState } from '../../types/console';

interface TelemetryModuleProps {
  state: ModuleSimulationState['telemetry'];
}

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

export const TelemetryModule: React.FC<TelemetryModuleProps> = ({ state }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;

    const render = (t: number) => {
      const parent = canvas.parentElement;
      const cw = Math.max(180, parent ? parent.clientWidth : 380);
      const ch = Math.max(75, parent ? parent.clientHeight : 110);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = '#050a12';
        ctx.fillRect(0, 0, cw, ch);

        // Background grid lines
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < cw; gx += 28) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, ch);
          ctx.stroke();
        }

        const spike = stateRef.current.signalSpike ? 1.35 : 0.85;
        const bars = 42;
        const barW = cw / bars;

        // Real-time FFT Spectrum Bars
        for (let i = 0; i < bars; i++) {
          const wave1 = Math.sin(t * 0.006 + i * 0.38) * 0.5 + 0.5;
          const wave2 = Math.cos(t * 0.011 - i * 0.72) * 0.5 + 0.5;
          const amp = Math.min(0.95, (wave1 * 0.55 + wave2 * 0.45) * spike);
          const bh = amp * (ch - 14);

          const grad = ctx.createLinearGradient(0, ch, 0, ch - bh);
          if (stateRef.current.signalSpike && amp > 0.72) {
            grad.addColorStop(0, 'rgba(0, 240, 255, 0.25)');
            grad.addColorStop(1, '#ff2a4b');
          } else {
            grad.addColorStop(0, 'rgba(0, 240, 255, 0.15)');
            grad.addColorStop(1, '#00f0ff');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(i * barW + 1, ch - bh, Math.max(2, barW - 2.5), bh);
        }

        // High-speed Oscilloscope Time-Domain Waveform overlay
        ctx.strokeStyle = stateRef.current.signalSpike ? '#ffb020' : '#00ff88';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = 0; x <= cw; x += 4) {
          const y =
            ch * 0.42 +
            Math.sin(x * 0.055 + t * 0.015) * (ch * 0.22 * spike) +
            Math.cos(x * 0.13 - t * 0.023) * (ch * 0.11);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.restore();
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="bw-mod-telemetry">
      {/* FFT Spectrum Analyzer */}
      <div className="bw-tele-fft-box">
        <div className="bw-tele-section-hdr">
          <span>RF / PACKET FFT SPECTRUM (20Hz - 24GHz)</span>
          <span className={state.signalSpike ? 'bw-txt-crimson' : 'bw-txt-cyan'}>
            {state.signalSpike ? 'ANOMALY SPIKE +14.8dB' : 'NOMINAL -42.1dBm'}
          </span>
        </div>
        <div className="bw-tele-canvas-holder">
          <canvas ref={canvasRef} className="bw-full-canvas" />
        </div>
      </div>

      {/* Bottom Split: Firewall Port Matrix & Crypto Hash Engine */}
      <div className="bw-tele-bottom">
        <div className="bw-tele-ports">
          <div className="bw-tele-section-hdr">
            <span>FIREWALL PORT MATRIX</span>
            <span>{state.breachedPorts.length}/12 OPEN</span>
          </div>
          <div className="bw-port-grid">
            {FIREWALL_PORTS.map((item) => {
              const isBreached = state.breachedPorts.includes(item.port);
              return (
                <div
                  key={item.port}
                  className={`bw-port-cell ${isBreached ? 'is-breached' : ''}`}
                >
                  <span className="bw-port-num">{item.port}</span>
                  <span className="bw-port-svc">{item.svc}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bw-tele-crypto">
          <div className="bw-tele-section-hdr">
            <span>AES-256 / KRB5 DECRYPTOR</span>
            <span>4.92 GH/s</span>
          </div>
          <div className="bw-progress-track">
            <div
              className={`bw-progress-fill ${state.decryptProgress >= 100 ? 'is-emerald' : ''}`}
              style={{ width: `${state.decryptProgress}%` }}
            />
          </div>
          <div className="bw-crypto-stats">
            <span>KEYSPACE: {state.decryptProgress}%</span>
            <span>{state.decryptProgress >= 100 ? 'KEY RECOVERED' : state.decryptActive ? 'CRACKING...' : 'STANDBY'}</span>
          </div>
          <div className="bw-crypto-hex">
            0x9F4A..E81C..77B0..3D29 [CUDA-TENSOR-OK]
          </div>
        </div>
      </div>
    </div>
  );
};
