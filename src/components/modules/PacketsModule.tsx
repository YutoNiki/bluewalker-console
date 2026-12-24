import React, { useMemo, useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { chainFor, Gadget, getPayload, MAP_COLS, Payload, PAYLOAD_SIZE } from '../../fx/payloads';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';
import { Counter } from '../Counter';

interface PacketsModuleProps {
  state: ModuleSimulationState['packets'];
  onTriggerInject: () => void;
}

type Ctx = CanvasRenderingContext2D;

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const PAPER = '#e6f8ff';
const MUTED = '#5f8299';
const CRIMSON = '255, 42, 75';
const CYAN = '0, 240, 255';

/** The chain is written in blocks of sixteen bytes: so many rows of it, then the real stream again */
const BLOCK = 16;
const CHAIN_PERIOD = 12;
/** Bytes per second */
const RATE = { idle: 46, active: 170, burst: 1500 };
/** The file header stays readable for a moment before the stream runs on */
const HOLD_MS = 1500;

interface View {
  payload: Payload | null;
  active: boolean;
  /** Bytes on screen so far; keeps counting when the file starts over */
  head: number;
  holdUntil: number;
  /** First row on screen, eased */
  top: number;
  cols: number;
  /** Blocks written while the chain was running */
  runs: Array<{ from: number; to: number }>;
}

export const PacketsModule: React.FC<PacketsModuleProps> = ({ state, onTriggerInject }) => {
  const { exploitActive: active, payloadName, ropAddress, injectedBytes } = state;
  const payload = useMemo(() => getPayload(payloadName), [payloadName]);
  const chain = useMemo(() => chainFor(ropAddress), [ropAddress]);
  const view = useRef<View>({ payload: null, active: false, head: 0, holdUntil: 0, top: 0, cols: 0, runs: [] });

  const canvasRef = useCanvasLoop((frame) => {
    const v = view.current;
    if (v.payload !== payload) Object.assign(v, { payload, active: false, head: 0, holdUntil: 0, top: 0, runs: [] });
    if (v.active !== active) {
      v.active = active;
      const block = Math.ceil(v.head / BLOCK);
      if (active) v.runs = [...v.runs.slice(-7), { from: v.head ? block + 1 : 7, to: Infinity }];
      else v.runs.forEach((run) => (run.to = Math.min(run.to, block)));
    }
    drawStream(frame, v, payload, chain);
  });

  return (
    <div className="bw-mod-packets">
      <div className="bw-mod-toolbar">
        <span className="bw-hud-tag">PAYLOAD // {payloadName}</span>
        <div className="bw-btn-group">
          <span className={`bw-status-pill bw-wide-only ${active ? 'bw-mode-drfm_jamming' : ''}`}>RIP {ropAddress}</span>
          <button
            type="button"
            className="bw-mini-btn bw-btn-amber"
            onClick={() => {
              if (active) soundEngine.playWindowClose(0);
              else soundEngine.playBreachGlitch();
              onTriggerInject();
            }}
          >
            {active ? 'HALT CHAIN' : 'FIRE ROP CHAIN'}
          </button>
        </div>
      </div>

      <div className="bw-hex-stream">
        <canvas ref={canvasRef} className="bw-full-canvas bw-aim-canvas" />
      </div>

      <div className="bw-packets-footer">
        <span>
          INJECTED <Counter value={injectedBytes} format={(v) => Math.round(v).toLocaleString('en-US')} /> B
        </span>
        <span>{payload.format}</span>
        <span className={active ? 'bw-txt-crimson' : 'bw-txt-cyan'}>{active ? 'RING-0 HOOK ACTIVE' : 'MONITORING SOCKET'}</span>
      </div>
    </div>
  );
};

/** The two gadgets that overwrite this block, if any */
function gadgetsIn(block: number, v: View, chain: Gadget[]): [Gadget, Gadget] | null {
  const run = v.runs.find((r) => block >= r.from && block < r.to);
  if (!run) return null;
  const k = (block - run.from) % CHAIN_PERIOD;
  return chain[k * 2] ? [chain[k * 2], chain[k * 2 + 1]] : null;
}

function classColor(byte: number): string {
  if (byte === 0) return '#2c4254';
  if (byte >= 32 && byte < 127) return '#a9cfe0';
  return '#6d92aa';
}

function drawStream(frame: CanvasFrame, v: View, payload: Payload, chain: Gadget[]) {
  const { ctx, w, h, t, dt, pointer } = frame;
  ctx.fillStyle = '#02060c';
  ctx.fillRect(0, 0, w, h);

  // --- layout: columns are dropped from the right as the window gets narrower
  const bare = w < 240 || h < 100;
  const size = bare ? 8 : w >= 620 ? 11 : w >= 430 ? 10 : 9;
  const rowH = Math.round(size * 1.58);
  ctx.font = `500 ${size}px ${FONT}`;
  const cw = ctx.measureText('0').width;
  const pad = 7;
  const strip = w >= 312 || (bare && w >= 180) ? Math.min(74, Math.max(30, h * 0.24)) : 0;
  const area = w - pad * 2 - (strip ? strip + 10 : 0);
  const cols = area >= 76 * cw ? 16 : 8;
  const hexX = pad + (bare ? 0 : 10 * cw);
  const hexW = (cols * 3 + (cols === 16 ? 1 : 0)) * cw;
  const textX = hexX + hexW + cw;
  const showText = !bare && textX + cols * cw <= pad + area + 1;
  const noteX = textX + (cols + 2) * cw;
  const showNote = showText && noteX + 17 * cw <= pad + area + 1;
  const visible = h / rowH;
  const colX = (c: number) => hexX + (c * 3 + (c >= 8 ? 1 : 0)) * cw;

  // --- the stream runs on
  const full = v.head >= (visible - 1) * cols;
  if (!full) v.holdUntil = t + HOLD_MS;
  const rate = !full ? RATE.burst : t < v.holdUntil ? 0 : v.active ? RATE.active : RATE.idle;
  v.head += (rate * dt) / 1000;
  const head = Math.floor(v.head);
  const goal = Math.max(0, Math.floor(head / cols) - visible + 1.9);
  if (v.cols !== cols) Object.assign(v, { cols, top: goal });
  v.top += (goal - v.top) * (1 - Math.exp(-dt / 70));
  const ratio = ctx.canvas.width / w;
  const rowY = (r: number) => Math.round((4 + (r - v.top) * rowH) * ratio) / ratio;

  // --- what the pointer is on
  let aim = -1;
  if (pointer.inside) {
    const r = Math.floor((pointer.y - 4) / rowH + v.top);
    for (let c = 0; c < cols; c++) {
      const overHex = pointer.x >= colX(c) - cw * 0.5 && pointer.x < colX(c) + cw * 2.5;
      const overText = showText && pointer.x >= textX + c * cw && pointer.x < textX + (c + 1) * cw;
      if ((overHex || overText) && r >= 0 && r * cols + c < head) aim = r * cols + c;
    }
  }
  const aimField = aim >= 0 && !gadgetsIn(Math.floor(aim / BLOCK), v, chain) ? payload.fieldAt[aim % PAYLOAD_SIZE] : -1;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let r = Math.max(0, Math.floor(v.top)); r * cols < head && rowY(r) < h; r++) {
    const start = r * cols;
    const y = rowY(r);
    const mid = y + rowH / 2;
    const gadgets = gadgetsIn(Math.floor(start / BLOCK), v, chain);
    const here = gadgets && (cols === 16 ? gadgets : [gadgets[(start / 8) % 2]]);
    const count = Math.min(cols, head - start);

    if (here) {
      const fresh = Math.max(0, 1 - (head - start) / 260);
      ctx.fillStyle = `rgba(${CRIMSON}, ${0.15 + fresh * 0.3})`;
      ctx.fillRect(pad - 3, y, textX + cols * cw - pad + 6, rowH - 1);
      ctx.fillStyle = `rgb(${CRIMSON})`;
      ctx.fillRect(pad - 5, y, 2, rowH - 1);
    }
    if (!bare) {
      ctx.fillStyle = here ? '#ff8fa1' : 'rgba(0, 240, 255, 0.55)';
      ctx.fillText((start % PAYLOAD_SIZE).toString(16).padStart(8, '0'), pad, mid);
    }

    // Neighbouring bytes of one colour go out as one string: a tenth of the draw calls
    let hexRun = '';
    let textRun = '';
    let runAt = 0;
    let runColor = '';
    const flush = () => {
      if (!hexRun) return;
      ctx.fillStyle = runColor;
      ctx.fillText(hexRun, colX(runAt), mid);
      if (showText) ctx.fillText(textRun, textX + runAt * cw, mid);
      hexRun = textRun = '';
    };
    for (let c = 0; c < count; c++) {
      const i = (start + c) % PAYLOAD_SIZE;
      const byte = here ? here[Math.floor(c / 8)].bytes[c % 8] : payload.bytes[i];
      const field = here ? -1 : payload.fieldAt[i];
      if (field >= 0 && field === aimField) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(colX(c) - cw * 0.4, y, cw * 2.9, rowH - 1);
      }
      const color = here ? (byte ? '#ffffff' : '#a8425a') : field >= 0 ? payload.fields[field].color : classColor(byte);
      if (color !== runColor || c === 8) {
        flush();
        runAt = c;
        runColor = color;
      }
      hexRun += byte.toString(16).padStart(2, '0') + ' ';
      textRun += byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '.';
    }
    flush();

    if (showNote) {
      const first = payload.fields[payload.fieldAt[start % PAYLOAD_SIZE]] ?? payload.fields[payload.fieldAt[(start + 8) % PAYLOAD_SIZE]];
      const note = here ? here.map((g) => g.note).join(' | ') : first ? `${first.name}: ${first.value}` : '';
      const room = Math.floor((pad + area - noteX) / cw);
      ctx.fillStyle = here ? '#ff8fa1' : MUTED;
      ctx.fillText(note.slice(0, room), noteX, mid);
    }
  }

  // --- write head
  const headRow = Math.floor(head / cols);
  const headY = rowY(headRow);
  if (t % 520 < 340 || rate > RATE.idle) {
    ctx.fillStyle = v.active ? `rgb(${CRIMSON})` : `rgb(${CYAN})`;
    ctx.fillRect(colX(head % cols), headY + 2, cw * 1.9, rowH - 5);
  }

  if (strip) drawMap(ctx, v, payload, chain, { x: w - strip - pad, y: 5, w: strip, h: h - 10 }, head, cols, bare);
  if (aim >= 0) drawTip(frame, payload, chain, v, aim, aimField, size);
  ctx.textBaseline = 'alphabetic';
}

/** The whole file at a glance, one cell per byte, with the part on screen framed */
function drawMap(
  ctx: Ctx,
  v: View,
  payload: Payload,
  chain: Gadget[],
  box: { x: number; y: number; w: number; h: number },
  head: number,
  cols: number,
  bare: boolean
) {
  const label = bare ? 0 : 14;
  const height = box.h - label;
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 0.9;
  ctx.drawImage(payload.map, box.x, box.y, box.w, height);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  const yOf = (i: number) => box.y + (((i % PAYLOAD_SIZE) + PAYLOAD_SIZE) % PAYLOAD_SIZE / PAYLOAD_SIZE) * height;

  // Blocks the chain has overwritten during the last pass
  const cell = box.w / (MAP_COLS / BLOCK);
  const tall = Math.max(1, (height * MAP_COLS) / PAYLOAD_SIZE);
  ctx.fillStyle = `rgb(${CRIMSON})`;
  const last = Math.floor(head / BLOCK);
  v.runs.forEach((run) => {
    for (let b = Math.max(run.from, last - PAYLOAD_SIZE / BLOCK + 1); b <= Math.min(run.to - 1, last); b++) {
      if (gadgetsIn(b, v, chain)) ctx.fillRect(box.x + (b % 2) * cell, yOf(b * BLOCK - (b % 2) * BLOCK), cell, tall);
    }
  });

  const from = Math.max(0, Math.floor(v.top) * cols);
  const top = yOf(from);
  const tallView = Math.max(3, ((head - from) / PAYLOAD_SIZE) * height);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x - 3, box.y - 1, box.w + 6, height + 2);
  ctx.clip();
  [0, -height].forEach((wrap) => ctx.strokeRect(box.x - 1.5, top + wrap, box.w + 3, tallView));
  ctx.restore();
  ctx.fillStyle = `rgb(${CYAN})`;
  ctx.fillRect(box.x - 3, yOf(head), box.w + 6, 1.4);

  if (bare) return;
  ctx.font = `600 9px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.fillText(`${entropy(payload, head).toFixed(2)} b/B`, box.x + box.w, box.y + box.h - 5);
  ctx.textAlign = 'left';
}

/** Shannon entropy of the last 512 bytes: text is low, ciphertext close to eight */
function entropy(payload: Payload, head: number): number {
  const counts = new Uint16Array(256);
  const n = Math.min(512, head);
  for (let i = head - n; i < head; i++) counts[payload.bytes[i % PAYLOAD_SIZE]]++;
  return counts.reduce((sum, c) => (c ? sum - (c / n) * Math.log2(c / n) : sum), 0);
}

function drawTip(frame: CanvasFrame, payload: Payload, chain: Gadget[], v: View, aim: number, field: number, size: number) {
  const { ctx, w, h, pointer } = frame;
  const i = aim % PAYLOAD_SIZE;
  const gadgets = gadgetsIn(Math.floor(aim / BLOCK), v, chain);
  const gadget = gadgets?.[Math.floor((aim % BLOCK) / 8)];
  const byte = gadget ? gadget.bytes[aim % 8] : payload.bytes[i];
  const f = payload.fields[field];
  const lines = [
    `0x${i.toString(16).padStart(4, '0')}  ${byte.toString(16).padStart(2, '0')}  ${byte.toString(2).padStart(8, '0')}`,
    gadget ? gadget.note : f ? f.name : 'opaque data',
    ...(f && !gadget ? [f.value.length > 34 ? `${f.value.slice(0, 33)}…` : f.value] : []),
  ];
  ctx.font = `600 ${Math.max(9, size - 0.5)}px ${FONT}`;
  const wide = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
  const tall = lines.length * 13 + 7;
  const x = Math.min(w - wide - 3, pointer.x + 12);
  const y = pointer.y + tall + 16 < h ? pointer.y + 14 : pointer.y - tall - 8;
  ctx.fillStyle = 'rgba(3, 9, 16, 0.96)';
  ctx.fillRect(x, y, wide, tall);
  ctx.strokeStyle = gadget ? `rgb(${CRIMSON})` : `rgba(${CYAN}, 0.8)`;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, wide - 1, tall - 1);
  lines.forEach((line, k) => {
    ctx.fillStyle = k === 0 ? MUTED : k === 1 ? (gadget ? '#ff8fa1' : `rgb(${CYAN})`) : PAPER;
    ctx.fillText(line, x + 7, y + 11 + k * 13);
  });
}
