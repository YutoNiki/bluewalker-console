import React, { useEffect, useRef } from 'react';
import { ModuleSimulationState } from '../../types/console';

interface VoiceModuleProps {
  state: ModuleSimulationState['voice'];
}

export const VoiceModule: React.FC<VoiceModuleProps> = ({ state }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const render = (t: number) => {
      const parent = canvas.parentElement;
      const cw = Math.max(200, parent ? parent.clientWidth : 440);
      const ch = Math.max(70, parent ? parent.clientHeight : 96);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = '#040911';
        ctx.fillRect(0, 0, cw, ch);

        const active = stateRef.current.interceptActive;
        const ampScale = active ? 1.0 : 0.25;

        // Channel A Waveform (Cyan - Target Uplink)
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let x = 0; x <= cw; x += 3) {
          const envelope = Math.sin(x * 0.02 + t * 0.005) * Math.cos(t * 0.008 + x * 0.01);
          const formant = Math.sin(x * 0.18 - t * 0.032) * (ch * 0.26) * envelope * ampScale;
          const y = ch * 0.34 + formant;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Channel B Waveform (Amber - Remote Handler Downlink)
        ctx.strokeStyle = '#ffb020';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = 0; x <= cw; x += 3) {
          const envelope = Math.cos(x * 0.024 - t * 0.006) * Math.sin(t * 0.004 + x * 0.008);
          const formant = Math.cos(x * 0.21 + t * 0.027) * (ch * 0.24) * envelope * ampScale;
          const y = ch * 0.7 + formant;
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
    <div className="bw-mod-voice">
      <div className="bw-voice-header">
        <div>
          <span className="bw-hud-tag">SRTP VOICE TAP // {state.frequencyMhz}</span>
        </div>
        <span className={`bw-status-pill ${state.interceptActive ? 'bw-mode-master_override' : ''}`}>
          {state.interceptActive ? `LIVE DECODE ${state.decryptPct}%` : 'STANDBY'}
        </span>
      </div>

      <div className="bw-voice-channels">
        <span className="bw-txt-cyan">CH-A: {state.callerA}</span>
        <span className="bw-voice-amber">CH-B: {state.callerB}</span>
      </div>

      <div className="bw-voice-wave-box">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>

      <div className="bw-voice-transcript">
        {state.transcriptLines.map((line, i) => (
          <div key={i} className="bw-voice-line">
            <span className="bw-voice-lang">[{line.lang}]</span>{' '}
            <span className="bw-voice-spk">{line.speaker}:</span>{' '}
            <span className="bw-voice-txt">{line.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
