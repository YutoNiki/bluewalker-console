import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';
import { Odometer } from '../Odometer';

interface LedgerModuleProps {
  state: ModuleSimulationState['ledger'];
  onToggleTamper: () => void;
}

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';

/** The digest is recomputed digit by digit */
const REHASH_MS = 1150;

const BATCH = [
  { id: 'TX-MRB-2026-0889', beneficiary: 'KAZAKH MINERAL TRANSIT JSC', bic: 'KZMNKZKA', amount: 2_450_000, status: 'CLEARED' },
  { id: 'TX-MRB-2026-0890', beneficiary: 'CASPIAN LOGISTICS HOLDING', bic: 'CSPNAZ20', amount: 4_120_000, status: 'CLEARED' },
  { id: 'TX-MRB-2026-0891', beneficiary: 'GFL ENERGY DEVELOPMENT LLC', bic: 'BALKBGS0', amount: 0, status: '' },
  { id: 'TX-MRB-2026-0892', beneficiary: 'TOKYO MARINE UNDERWRITERS', bic: 'MRTKJPJ0', amount: 1_800_000, status: 'PENDING' },
];

const dollars = (value: number) => `$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
/** SWIFT writes a comma for the decimal point and no separators */
const swiftAmount = (value: number) => `261221USD${value.toFixed(2).replace('.', ',')}`;

export const LedgerModule: React.FC<LedgerModuleProps> = ({ state, onToggleTamper }) => {
  const { tampered, amountBefore, amountAfter, txId, hashBefore, hashAfter } = state;
  const [signing, setSigning] = useState(false);
  const wasTampered = useRef(tampered);

  useEffect(() => {
    if (wasTampered.current === tampered) return;
    wasTampered.current = tampered;
    setSigning(true);
    const timer = window.setTimeout(() => setSigning(false), REHASH_MS);
    return () => clearTimeout(timer);
  }, [tampered]);

  const amount = tampered ? amountAfter : amountBefore;
  const badge = signing ? 'RE-SIGNING DIGEST' : tampered ? 'TAMPERED x10' : 'ORIGINAL';

  return (
    <div className="bw-mod-ledger">
      <div className="bw-mod-toolbar">
        <span className="bw-hud-tag">MT103 OUTBOX</span>
        <div className="bw-btn-group">
          <span className={`bw-status-pill ${tampered || signing ? 'bw-mode-track_lock' : ''}`}>{badge}</span>
          <button
            type="button"
            className="bw-mini-btn bw-btn-amber"
            onClick={() => {
              soundEngine.playUiClick();
              onToggleTamper();
            }}
          >
            {tampered ? 'RESTORE $10M' : 'REWRITE $100M'}
          </button>
        </div>
      </div>

      <table className="bw-ledger-table">
        <thead>
          <tr>
            <th className="bw-col-tx">TX</th>
            <th>BENEFICIARY</th>
            <th className="bw-col-bic">BIC</th>
            <th className="bw-col-amt">AMOUNT USD</th>
            <th className="bw-col-state">STATE</th>
          </tr>
        </thead>
        <tbody>
          {BATCH.map((row) => {
            const target = row.id === txId;
            const value = target ? amount : row.amount;
            return (
              <tr key={row.id} className={target ? (tampered ? 'is-target is-tampered' : 'is-target') : ''}>
                <td className="bw-col-tx" title={row.id}>
                  <span className="bw-ledger-tx-prefix">{row.id.slice(0, -4)}</span>
                  {row.id.slice(-4)}
                </td>
                <td title={row.beneficiary}>{row.beneficiary}</td>
                <td className="bw-col-bic">{row.bic}</td>
                <td className="bw-col-amt">
                  <span className="bw-ledger-share" style={{ width: `${(value / amountAfter) * 100}%` }} />
                  {target ? <Odometer text={dollars(value)} /> : dollars(value)}
                </td>
                <td className="bw-col-state">{target ? (tampered ? 'MODIFIED' : 'INTERCEPTED') : row.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="bw-ledger-lower">
        <div className="bw-ledger-diff">
          <div className="bw-tele-section-hdr">
            <span>MT103 FIN // {txId.slice(-4)}</span>
            <span>HSM SLOT-0</span>
          </div>
          <pre className="bw-diff-code">
            <div className="bw-diff-minor">{'{3:{121:8a94c2e0-5b11-4d98-9c31-0094f82e11a7}}{4:'}</div>
            <div>{`:20:${txId}`}</div>
            <div className="bw-diff-minor">:23B:CRED</div>
            {tampered ? (
              <>
                <div className="bw-diff-del">{`-:32A:${swiftAmount(amountBefore)}`}</div>
                <div className="bw-diff-add">{`+:32A:${swiftAmount(amountAfter)}`}</div>
              </>
            ) : (
              <div className="bw-diff-neutral">{`:32A:${swiftAmount(amountBefore)}`}</div>
            )}
            <div>:50K:/0110442201 MARUBISHI CORPORATION</div>
            <div>:57A:BALKBGS0</div>
            <div>:59:GFL ENERGY DEVELOPMENT LLC</div>
            <div>:71A:OUR -{'}'}</div>
          </pre>
        </div>
        <Digest before={hashBefore} after={hashAfter} tampered={tampered} />
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ digest

const bitsOf = (digit: string) => parseInt(digit, 16);
const flips = (a: string, b: string) =>
  [...a].reduce((sum, digit, i) => sum + (bitsOf(digit) ^ bitsOf(b[i])).toString(2).replace(/0/g, '').length, 0);

/** All 256 bits of the signature. One changed amount flips about half of them: that is what the audit would see. */
const Digest: React.FC<{ before: string; after: string; tampered: boolean }> = ({ before, after, tampered }) => {
  const view = useRef({ tampered, since: -1e9 });
  const canvasRef = useCanvasLoop((frame) => {
    const v = view.current;
    if (v.tampered !== tampered) Object.assign(v, { tampered, since: frame.t });
    drawDigest(frame, tampered ? before : after, tampered ? after : before, tampered, frame.t - v.since);
  });
  const changed = flips(before, after);
  return (
    <div className="bw-ledger-digest">
      <div className="bw-tele-section-hdr">
        <span>HMAC-SHA256</span>
        <span className={tampered ? 'bw-txt-amber' : 'bw-txt-cyan'}>
          {tampered ? `${changed}/256 BITS FLIPPED` : 'SIGNATURE VALID'}
        </span>
      </div>
      <div className="bw-ledger-bits">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>
    </div>
  );
};

function drawDigest({ ctx, w, h, t }: CanvasFrame, from: string, to: string, tampered: boolean, since: number) {
  ctx.clearRect(0, 0, w, h);
  const cols = w / h > 3.4 ? 32 : 16;
  const rows = 64 / cols;
  const cellW = w / cols;
  const cellH = h / rows;
  const font = Math.min(22, cellW * 0.86, cellH * 0.46);
  const bitH = Math.max(1.5, Math.min(cellW / 4 - 1.5, cellH * 0.3));
  const tick = Math.floor(t / 48);
  ctx.font = `700 ${font}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < 64; i++) {
    const x = (i % cols) * cellW;
    const y = Math.floor(i / cols) * cellH;
    const settled = since - (i / 64) * REHASH_MS * 0.9;
    const rolling = settled < 0 && since < REHASH_MS;
    const value = rolling ? (tick * 7 + i * 11 + ((tick * i) % 13)) & 15 : bitsOf(to[i]);
    const flash = settled > 0 && settled < 260 ? 1 - settled / 260 : 0;
    const changed = tampered && !rolling && to[i] !== from[i];
    ctx.fillStyle = rolling ? 'rgba(255, 176, 32, 0.55)' : flash ? '#ffffff' : changed ? '#ffc65c' : tampered ? '#6f93aa' : '#bfefff';
    ctx.fillText(value.toString(16), x + cellW / 2, y + cellH * 0.5);
    const flipped = value ^ bitsOf(from[i]);
    for (let b = 0; b < 4; b++) {
      const mask = 8 >> b;
      const on = (value & mask) !== 0;
      const hot = tampered && !rolling && (flipped & mask) !== 0;
      ctx.fillStyle = hot
        ? on ? 'rgb(255, 42, 75)' : 'rgba(255, 42, 75, 0.4)'
        : on ? 'rgba(0, 240, 255, 0.85)' : 'rgba(0, 240, 255, 0.16)';
      const bit = (cellW - 3) / 4;
      ctx.fillRect(x + 1.5 + b * bit, y + cellH * 0.5 + 4, bit - 0.8, bitH + flash * 2);
    }
  }
}
