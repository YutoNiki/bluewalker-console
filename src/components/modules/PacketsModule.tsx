import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { ModuleSimulationState } from '../../types/console';

interface PacketsModuleProps {
  state: ModuleSimulationState['packets'];
  onTriggerInject: () => void;
}

interface HexRow {
  id: number;
  offset: string;
  hex: string;
  ascii: string;
  isInjected: boolean;
}

const GADGET_ASCII = [
  'NOP_SLED_x86_64.',
  'POP_RDI;RET_0x0F',
  'SYS_BPF_HOOK_INJ',
  'KRB5_PAC_FORGE!!',
  'MOV_CR0_RAX_ROOT',
  'COMMIT_CREDS_000',
  'SWAPGS_SYSRET_OK',
  'SHELLCODE_EXEC..',
];

function makeHexRow(seq: number, injected: boolean): HexRow {
  const addr = (0x7fff94a0c000 + seq * 16).toString(16);
  const bytes: string[] = [];
  for (let i = 0; i < 12; i++) {
    if (injected && i < 4) {
      bytes.push('90');
    } else {
      bytes.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase());
    }
  }
  const ascii = injected
    ? GADGET_ASCII[seq % GADGET_ASCII.length]
    : 'e8.4f.1a..libssl';
  return {
    id: seq,
    offset: `0x${addr}`,
    hex: bytes.join(' '),
    ascii,
    isInjected: injected,
  };
}

export const PacketsModule: React.FC<PacketsModuleProps> = ({ state, onTriggerInject }) => {
  const [rows, setRows] = useState<HexRow[]>(() =>
    Array.from({ length: 12 }, (_, i) => makeHexRow(i, i % 4 === 0))
  );

  // Monotonic across interval restarts so React keys never collide
  const seqRef = useRef<number>(20);

  useEffect(() => {
    const interval = window.setInterval(
      () => {
        const seq = ++seqRef.current;
        const injectChance = state.exploitActive ? Math.random() > 0.32 : Math.random() > 0.85;
        setRows((prev) => [...prev.slice(-13), makeHexRow(seq, injectChance)]);
      },
      state.exploitActive ? 115 : 320
    );
    return () => clearInterval(interval);
  }, [state.exploitActive]);

  return (
    <div className="bw-mod-packets">
      <div className="bw-ledger-top">
        <div className="bw-packets-hdr-left">
          <span className="bw-hud-tag">PAYLOAD // {state.payloadName}</span>
          <span className={`bw-status-pill ${state.exploitActive ? 'bw-mode-drfm_jamming' : ''}`}>
            RIP: {state.ropAddress}
          </span>
        </div>
        <button
          type="button"
          className="bw-mini-btn bw-btn-amber"
          onClick={() => {
            soundEngine.playBreachGlitch();
            onTriggerInject();
          }}
        >
          {state.exploitActive ? '⚡ INJECTING ROP' : 'FIRE ROP CHAIN'}
        </button>
      </div>

      <div className="bw-hex-stream">
        {rows.map((r) => (
          <div
            key={r.id}
            className={`bw-hex-row ${r.isInjected ? 'is-injected' : ''}`}
          >
            <span className="bw-hex-addr">{r.offset}</span>
            <span className="bw-hex-bytes">{r.hex}</span>
            <span className="bw-hex-ascii">{r.ascii}</span>
          </div>
        ))}
      </div>

      <div className="bw-packets-footer">
        <span>INJECTED: {state.injectedBytes.toLocaleString()} BYTES</span>
        <span>ASLR BYPASS: KPTI_LEAK_OK</span>
        <span className={state.exploitActive ? 'bw-txt-crimson' : 'bw-txt-cyan'}>
          {state.exploitActive ? 'RING-0 HOOK ACTIVE' : 'MONITORING SOCKET'}
        </span>
      </div>
    </div>
  );
};
