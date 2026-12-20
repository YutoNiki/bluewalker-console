import React, { useEffect, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { ModuleSimulationState } from '../../types/console';

interface LedgerModuleProps {
  state: ModuleSimulationState['ledger'];
  onToggleTamper: () => void;
}

const STATIC_BATCH = [
  { id: 'TX-MRB-2026-0889', beneficiary: 'KAZAKH MINERAL TRANSIT JSC', bic: 'KZMNKZKA', amount: '$2,450,000.00', status: 'CLEARED' },
  { id: 'TX-MRB-2026-0890', beneficiary: 'CASPIAN LOGISTICS HOLDING', bic: 'AZEBAZ22', amount: '$4,120,000.00', status: 'CLEARED' },
  { id: 'TX-MRB-2026-0891', beneficiary: 'GFL ENERGY DEVELOPMENT LLC', bic: 'BALKBGSS', amount: 'TARGET', status: 'QUEUED' },
  { id: 'TX-MRB-2026-0892', beneficiary: 'TOKYO MARINE UNDERWRITERS', bic: 'BOTKJPJT', amount: '$1,800,000.00', status: 'PENDING' },
];

export const LedgerModule: React.FC<LedgerModuleProps> = ({ state, onToggleTamper }) => {
  const [displayAmount, setDisplayAmount] = useState<number>(
    state.tampered ? state.amountAfter : state.amountBefore
  );
  const [rollingHash, setRollingHash] = useState<string>(
    state.tampered ? state.hashAfter : state.hashBefore
  );
  const [isRecalculating, setIsRecalculating] = useState(false);

  useEffect(() => {
    if (!state.tampered) {
      setDisplayAmount(state.amountBefore);
      setRollingHash(state.hashBefore);
      setIsRecalculating(false);
      return;
    }

    // Animate $10,000,000 -> $100,000,000 digit surge & cryptographic HMAC-SHA256 recalculation
    setIsRecalculating(true);
    let step = 0;
    const totalSteps = 18;
    const hexChars = '0123456789abcdef';

    const timer = window.setInterval(() => {
      step++;
      const progress = step / totalSteps;
      const interpolated = Math.round(
        state.amountBefore + (state.amountAfter - state.amountBefore) * Math.pow(progress, 0.75)
      );
      setDisplayAmount(interpolated);

      // Scramble suffix while locking prefix progressively
      const lockedCount = Math.floor(progress * state.hashAfter.length);
      let scrambled = state.hashAfter.slice(0, lockedCount);
      for (let i = lockedCount; i < state.hashAfter.length; i++) {
        scrambled += hexChars[Math.floor(Math.random() * 16)];
      }
      setRollingHash(scrambled);

      if (step >= totalSteps) {
        clearInterval(timer);
        setDisplayAmount(state.amountAfter);
        setRollingHash(state.hashAfter);
        setIsRecalculating(false);
      }
    }, 45);

    return () => clearInterval(timer);
  }, [state.tampered, state.amountBefore, state.amountAfter, state.hashBefore, state.hashAfter]);

  const formattedTarget =
    '$' + displayAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="bw-mod-ledger">
      <div className="bw-ledger-top">
        <div>
          <span className="bw-hud-tag">SWIFT ALLIANCE GATEWAY // MT103 OUTBOX</span>
          <span className={`bw-ledger-badge ${state.tampered ? 'is-tampered' : ''}`}>
            {isRecalculating
              ? 'RE-SIGNING HSM DIGEST...'
              : state.tampered
              ? 'PAYLOAD TAMPERED (10x MULTIPLIER)'
              : 'ORIGINAL ERP SETTLEMENT'}
          </span>
        </div>
        <button
          type="button"
          className="bw-mini-btn bw-btn-amber"
          onClick={() => {
            soundEngine.playCommandExec();
            onToggleTamper();
          }}
        >
          {state.tampered ? 'RESTORE $10M' : 'SIMULATE $100M REWRITE'}
        </button>
      </div>

      {/* Settlement Queue Table */}
      <div className="bw-ledger-table-wrap">
        <table className="bw-ledger-table">
          <thead>
            <tr>
              <th>TX_ID</th>
              <th>BENEFICIARY</th>
              <th>BIC</th>
              <th>AMOUNT (USD)</th>
              <th>STATE</th>
            </tr>
          </thead>
          <tbody>
            {STATIC_BATCH.map((row) => {
              const isTarget = row.id === state.txId;
              return (
                <tr
                  key={row.id}
                  className={isTarget ? (state.tampered ? 'is-target-tampered' : 'is-target-row') : ''}
                >
                  <td>{row.id}</td>
                  <td>{row.beneficiary}</td>
                  <td>{row.bic}</td>
                  <td className="bw-ledger-amt">
                    {isTarget ? formattedTarget : row.amount}
                  </td>
                  <td>
                    {isTarget
                      ? state.tampered
                        ? 'MODIFIED ✓'
                        : 'INTERCEPTED'
                      : row.status}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* JSON / SWIFT Field :32A: Live Diff Viewer */}
      <div className="bw-ledger-diff">
        <div className="bw-diff-header">
          <span>RAW MT103 PAYLOAD DIFF // {state.txId}</span>
          <span>PKCS#11 HSM SLOT-0</span>
        </div>
        <pre className="bw-diff-code">
          <div>{`{ "uetr": "8a94c2e0-5b11-4d98-9c31-0094f82e11a7", "beneficiary": "GFL_ENERGY_LLC",`}</div>
          {state.tampered ? (
            <>
              <div className="bw-diff-del">{`- "field_32A_usd": 10000000.00,  // ORIGINAL CONTRACT VALUE ($10,000,000)`}</div>
              <div className="bw-diff-add">{`+ "field_32A_usd": ${displayAmount.toFixed(2)}, // INJECTED OVERRIDE ($100,000,000)`}</div>
            </>
          ) : (
            <div className="bw-diff-neutral">{`  "field_32A_usd": 10000000.00,  // AWAITING SQL INJECTION`}</div>
          )}
          <div className="bw-diff-hash">{`  "hmac_sha256"  : "${rollingHash}" }`}</div>
        </pre>
      </div>
    </div>
  );
};
