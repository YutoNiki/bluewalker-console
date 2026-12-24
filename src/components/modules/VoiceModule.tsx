import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { channelOf, energyAt, record, Recording, TOP_HZ, Voicing, voicingAt } from '../../fx/speech';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface VoiceModuleProps {
  state: ModuleSimulationState['voice'];
}

type Ctx = CanvasRenderingContext2D;

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const MUTED = '#6f93aa';
const TURN = Math.PI * 2;
/** One spectrogram column per step */
const STEP_S = 1 / 90;
const BANDS = 72;
const HISTORY = 1024;
/** Silence before the recording starts over */
const PAUSE_S = 3.2;

const LANES = [
  { name: 'CH-A', rgb: '0, 240, 255', ramp: [[2, 6, 12], [0, 44, 92], [0, 178, 214], [226, 252, 255]] },
  { name: 'CH-B', rgb: '255, 176, 32', ramp: [[2, 6, 12], [84, 34, 8], [240, 146, 24], [255, 244, 214]] },
];

function rampColor(ramp: number[][], v: number): [number, number, number] {
  const x = Math.min(0.999, Math.max(0, v)) * (ramp.length - 1);
  const i = Math.floor(x);
  return [0, 1, 2].map((c) => ramp[i][c] + (ramp[i + 1][c] - ramp[i][c]) * (x - i)) as [number, number, number];
}

interface Tape {
  /** Ring buffers, one pixel column per step */
  pictures: HTMLCanvasElement[];
  levels: Float32Array[];
  head: number;
  recording: Recording | null;
  startedAt: number;
  /** Seconds of the recording already turned into columns */
  written: number;
  /** Lines whose squelch has been heard */
  opened: number;
}

function blankTape(): Tape {
  const pictures = LANES.map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = HISTORY;
    canvas.height = BANDS;
    return canvas;
  });
  return { pictures, levels: LANES.map(() => new Float32Array(HISTORY)), head: 0, recording: null, startedAt: 0, written: 0, opened: 0 };
}

const CIPHER = '░▒▓█▞▚▛▜#%&$§';

export const VoiceModule: React.FC<VoiceModuleProps> = ({ state }) => {
  const { interceptActive: live, frequencyMhz, callerA, callerB, decryptPct, transcriptLines } = state;
  const recording = useMemo(() => record(transcriptLines, callerA, callerB), [transcriptLines, callerA, callerB]);
  const tape = useRef<Tape | null>(null);
  /** How far the transcript has been decoded, and where the recording is now */
  const [clock, setClock] = useState({ seen: 0, now: 0 });
  const shown = useRef(clock);
  const listRef = useRef<HTMLDivElement | null>(null);

  const canvasRef = useCanvasLoop((frame) => {
    const tp = (tape.current ??= blankTape());
    if (tp.recording !== recording) {
      Object.assign(tp, { recording, startedAt: frame.t, written: 0, opened: 0 });
      shown.current = { seen: 0, now: 0 };
    }
    const elapsed = (frame.t - tp.startedAt) / 1000;
    const now = elapsed % (recording.total + PAUSE_S);
    writeTape(tp, recording, elapsed, live);
    drawCall(frame, tp, live, now, [callerA, callerB]);

    const speaking = recording.utterances.filter((u) => now >= u.at).length;
    if (live && elapsed < recording.total && speaking > tp.opened) {
      tp.opened = speaking;
      soundEngine.playSquelch(recording.utterances[speaking - 1].channel);
    }
    const seen = Math.max(shown.current.seen, now);
    // Text moves at 20 steps a second, and not at all once everything is decoded
    if (Math.floor(now * 20) !== Math.floor(shown.current.now * 20) && (seen < recording.total + 0.2 || speaking !== countAt(recording, shown.current.now))) {
      shown.current = { seen, now };
      setClock(shown.current);
    }
  });

  const current = countAt(recording, clock.now) - 1;
  useEffect(() => {
    const list = listRef.current;
    const line = list?.children[current] as HTMLElement | undefined;
    if (list && line) list.scrollTop = line.offsetTop + line.offsetHeight - list.clientHeight + 6;
  }, [current]);

  const replay = (index: number) => {
    if (!tape.current) return;
    soundEngine.playUiClick();
    tape.current.startedAt = performance.now() - recording.utterances[index].at * 1000;
    tape.current.written = recording.utterances[index].at;
  };

  return (
    <div className="bw-mod-voice">
      <div className="bw-mod-toolbar">
        <span className="bw-hud-tag">{live ? 'VOICE TAP' : 'CARRIER'} // {frequencyMhz}</span>
        <span className={`bw-status-pill ${live ? 'bw-mode-master_override' : ''}`}>
          {live ? `DECODE ${decryptPct}%` : 'STANDBY'}
        </span>
      </div>

      <div className="bw-voice-wave-box">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>

      <div className="bw-voice-transcript" ref={listRef}>
        {transcriptLines.map((line, i) => {
          const u = recording.utterances[i];
          const channel = channelOf(line.speaker, callerA, callerB);
          const chars = [...line.text];
          const shownChars = Math.floor(((clock.seen - u.at) / u.dur) * chars.length);
          if (shownChars < 0) return null;
          const done = shownChars >= chars.length;
          return (
            <button
              key={i}
              type="button"
              className={`bw-voice-line is-ch${channel} ${i === current ? 'is-live' : ''}`}
              onClick={() => replay(i)}
              title="Replay from here"
            >
              <span className="bw-voice-meta">
                <span className="bw-voice-time">{u.at.toFixed(1).padStart(4, '0')}</span>
                <span className="bw-voice-spk">{line.speaker}</span>
                <span className="bw-voice-lang">{line.lang}</span>
              </span>
              <span className="bw-voice-txt">
                {chars.slice(0, shownChars).join('')}
                {!done && (
                  <span className="bw-voice-cipher">
                    {chars.slice(shownChars, shownChars + 5).map((_, k) => CIPHER[(shownChars * 5 + k * 7) % CIPHER.length])}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const countAt = (recording: Recording, sec: number) => recording.utterances.filter((u) => sec >= u.at).length;

/** Adds the columns that are due since the last frame */
function writeTape(tp: Tape, recording: Recording, elapsed: number, live: boolean) {
  // After a pause (hidden tab) skip ahead instead of catching up
  if (elapsed - tp.written > 0.5) tp.written = elapsed - 0.5;
  while (tp.written < elapsed) {
    const sec = tp.written % (recording.total + PAUSE_S);
    LANES.forEach((lane, ch) => {
      const ctx = tp.pictures[ch].getContext('2d')!;
      const column = ctx.createImageData(1, BANDS);
      const voicing = voicingAt(recording, ch as 0 | 1, sec);
      // The decoder's own messages go down the line as a burst of tones
      const burst = recording.utterances.some((u) => u.channel === 2 && sec >= u.at && sec < u.at + u.dur * 0.7);
      for (let band = 0; band < BANDS; band++) {
        const hz = ((band + 0.5) / BANDS) * TOP_HZ;
        const row = BANDS - 1 - band;
        let v = Math.random() ** 3 * 0.13;
        if (!live) v = 0.12 + Math.random() * 0.34;
        else if (burst) v += dtmf(sec, hz);
        else v += energyAt(voicing, hz) * 0.95;
        const [r, g, b] = rampColor(lane.ramp, v);
        column.data.set([r, g, b, 255], row * 4);
      }
      ctx.putImageData(column, tp.head, 0);
      const level = !live ? 0.16 : burst ? 0.3 : voicing.level * 0.9 + voicing.hiss * 0.25;
      tp.levels[ch][tp.head] = level * (0.7 + Math.random() * 0.3) + 0.015;
    });
    tp.head = (tp.head + 1) % HISTORY;
    tp.written += STEP_S;
  }
}

/** Keypad tones: one from the low group, one from the high group */
function dtmf(sec: number, hz: number): number {
  const slot = Math.floor(sec * 9);
  if ((sec * 9) % 1 > 0.6) return 0;
  const low = [697, 770, 852, 941][(slot * 7) % 4];
  const high = [1209, 1336, 1477][(slot * 5) % 3];
  return Math.abs(hz - low) < 36 || Math.abs(hz - high) < 36 ? 0.85 : 0;
}

function drawCall(frame: CanvasFrame, tp: Tape, live: boolean, now: number, callers: string[]) {
  const { ctx, w, h } = frame;
  ctx.fillStyle = '#02060c';
  ctx.fillRect(0, 0, w, h);
  const side = w >= 560 && h >= 110 ? Math.min(190, h) : 0;
  const wide = w - side - 1;
  const laneH = h / 2;
  LANES.forEach((lane, ch) => {
    const top = ch * laneH;
    const voicing = live && tp.recording ? voicingAt(tp.recording, ch as 0 | 1, now) : null;
    drawLane(ctx, tp, ch, top, wide, laneH - (ch ? 0 : 1), 1 / (STEP_S * 90));
    ctx.fillStyle = `rgba(${lane.rgb}, 0.25)`;
    if (ch) ctx.fillRect(0, top - 1, w, 1);
    drawLabel(ctx, lane, callers[ch], voicing, live, top, wide, laneH);
  });
  if (side) drawVoiceprint(frame, tp, live, now, w - side, side);
}

function drawLane(ctx: Ctx, tp: Tape, ch: number, top: number, w: number, h: number, scale: number) {
  // Newest column on the right edge, one pixel per step
  const span = Math.min(HISTORY - 2, Math.ceil(w / scale));
  const from = (tp.head - span + HISTORY) % HISTORY;
  const first = Math.min(span, HISTORY - from);
  const x0 = w - span * scale;
  ctx.drawImage(tp.pictures[ch], from, 0, first, BANDS, x0, top, first * scale, h);
  if (first < span) ctx.drawImage(tp.pictures[ch], 0, 0, span - first, BANDS, x0 + first * scale, top, (span - first) * scale, h);

  // Envelope over it
  const mid = top + h * 0.5;
  ctx.fillStyle = `rgba(${LANES[ch].rgb}, 0.2)`;
  ctx.beginPath();
  for (let i = 0; i < span; i += 3) {
    const level = tp.levels[ch][(from + i) % HISTORY];
    const half = Math.max(0.5, level * h * 0.42);
    ctx.rect(x0 + i * scale, mid - half, 1.4, half * 2);
  }
  ctx.fill();
  const fade = ctx.createLinearGradient(0, 0, Math.min(90, w * 0.3), 0);
  fade.addColorStop(0, 'rgba(2, 6, 12, 0.95)');
  fade.addColorStop(1, 'rgba(2, 6, 12, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, top, Math.min(90, w * 0.3), h);
}

function drawLabel(
  ctx: Ctx,
  lane: (typeof LANES)[number],
  caller: string,
  voicing: Voicing | null,
  live: boolean,
  top: number,
  w: number,
  h: number
) {
  // The whole line, not each syllable: pauses between sounds would make the label flicker
  const speaking = !!voicing && voicing.pitch > 0;
  // Level meter on the edge
  const level = voicing ? Math.min(1, voicing.level + voicing.hiss * 0.4) : 0.1;
  const cells = Math.max(4, Math.floor((h - 6) / 4));
  for (let i = 0; i < cells; i++) {
    const lit = i / cells < level;
    ctx.fillStyle = lit ? (i / cells > 0.82 ? '#ff2a4b' : `rgb(${lane.rgb})`) : 'rgba(120, 160, 180, 0.14)';
    ctx.fillRect(3, top + h - 4 - (i + 1) * 4, 4, 2.6);
  }
  if (w < 200 || h < 26) return;
  ctx.font = `700 9px ${FONT}`;
  ctx.textAlign = 'left';
  const text = `${lane.name}  ${caller}`;
  const wide = ctx.measureText(text).width + 10;
  ctx.fillStyle = speaking ? `rgb(${lane.rgb})` : 'rgba(3, 9, 16, 0.86)';
  ctx.fillRect(12, top + 4, wide, 13);
  ctx.fillStyle = speaking ? '#02060c' : `rgb(${lane.rgb})`;
  ctx.fillText(text, 17, top + 13.5);
  if (w < 330 || h < 40) return;
  const status = !live ? 'SRTP ENCRYPTED' : speaking ? `F0 ${Math.round(voicing!.pitch)} Hz` : 'SILENCE';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(3, 9, 16, 0.8)';
  ctx.fillRect(w - ctx.measureText(status).width - 12, top + h - 17, ctx.measureText(status).width + 8, 13);
  ctx.fillStyle = speaking ? '#ffffff' : MUTED;
  ctx.fillText(status, w - 8, top + h - 7);
  ctx.textAlign = 'left';
}

/** Whoever is speaking, as a ring of formants around the pitch */
function drawVoiceprint(frame: CanvasFrame, tp: Tape, live: boolean, now: number, x: number, side: number) {
  const { ctx, h, t } = frame;
  const voices = [0, 1].map((ch) => (live && tp.recording ? voicingAt(tp.recording, ch as 0 | 1, now) : null));
  const ch = voices[1]?.pitch ? 1 : 0;
  const voicing = voices[ch];
  const active = !!voicing && voicing.pitch > 0;
  const rgb = active ? LANES[ch].rgb : '111, 147, 170';
  ctx.fillStyle = 'rgba(4, 10, 18, 0.92)';
  ctx.fillRect(x, 0, side, h);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
  ctx.fillRect(x, 0, 1, h);
  const cx = x + side / 2;
  const cy = h * 0.46;
  const r = Math.min(side, h) * 0.2;
  const spokes = 72;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < spokes; i++) {
    const hz = 150 + (i / spokes) * 3000;
    const e = active ? Math.min(1, energyAt({ ...voicing!, pitch: 1e6 }, hz)) : 0.05 + 0.04 * Math.sin(t * 0.002 + i);
    const a = (i / spokes) * TURN - Math.PI / 2;
    ctx.strokeStyle = `rgba(${rgb}, ${0.35 + e * 0.65})`;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.lineTo(cx + Math.cos(a) * r * (1.12 + e * 0.95), cy + Math.sin(a) * r * (1.12 + e * 0.95));
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${rgb}, 0.6)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, 0, TURN);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#ffffff' : MUTED;
  ctx.font = `700 ${Math.max(10, r * 0.5)}px ${FONT}`;
  ctx.fillText(active ? String(Math.round(voicing!.pitch)) : '--', cx, cy + 3);
  ctx.font = `600 8px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText('Hz', cx, cy + r * 0.62);
  ctx.fillText(active ? `VOICEPRINT ${LANES[ch].name}` : live ? 'NO SPEECH' : 'KEY REQUIRED', cx, h - 8);
  ctx.textAlign = 'left';
}
