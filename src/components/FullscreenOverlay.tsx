import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Radio,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { OverlayPayload } from '../types/console';

interface FullscreenOverlayProps {
  overlay: OverlayPayload | null;
  /** Its time is up */
  onExpire: () => void;
  /** Clicked away */
  onSkip: () => void;
}

const ALERT_POPUPS = [
  { id: 1, top: '13%', left: '8%', code: 'IDS_RULE_0x91', msg: 'SIEM CORRELATION ENGINE ALERT: UNAUTHORIZED PRIVILEGE TOKEN' },
  { id: 2, top: '19%', left: '61%', code: 'FW_TRACE_0x4B', msg: 'ACTIVE COUNTER-PROBE DEPLOYED ON EGRESS SOCKET 443' },
  { id: 3, top: '60%', left: '11%', code: 'MEM_GUARD_0xE2', msg: 'KERNEL AUDITD NETLINK INTEGRITY VIOLATION DETECTED' },
  { id: 4, top: '66%', left: '60%', code: 'SOC_TIER3_0x7C', msg: 'EMERGENCY CONTAINMENT PROTOCOL INITIATED — ISOLATING VLAN' },
  { id: 5, top: '30%', left: '68%', code: 'HSM_TAMPER_0x19', msg: 'ANOMALOUS PKCS#11 SIGNATURE SEQUENCE DETECTED' },
];

const BREACH_POPUPS = [
  { id: 1, top: '15%', left: '11%', code: 'ROP_GADGET_01', msg: '0x7fff94a0c110: POP RDI ; RET -> KPTI BYPASS LANDED' },
  { id: 2, top: '22%', left: '62%', code: 'RING0_HOOK_02', msg: 'commit_creds(prepare_kernel_cred(0)) -> UID=0 EUID=0' },
  { id: 3, top: '63%', left: '13%', code: 'EBPF_STEALTH', msg: 'sys_bpf PROG_LOAD INJECTED — HIDING PID & TCP SOCKETS' },
  { id: 4, top: '65%', left: '59%', code: 'LSASS_KRB5', msg: 'AES256-CTS-HMAC-SHA1-96 MASTER TICKET DUMPED TO RAM' },
];

const TRACE_POPUPS = [
  { id: 1, top: '16%', left: '12%', code: 'HOP-01 SCRUB', msg: 'WG-TOKYO-GW -> MAC SPOOFED & EPHEMERAL KEY DESTROYED' },
  { id: 2, top: '24%', left: '60%', code: 'HOP-02 REROUTE', msg: 'TOR-BUCHAREST-RELAY -> CIRCUIT ROTATED IN 18ms' },
  { id: 3, top: '62%', left: '15%', code: 'HOP-03 CLOAK', msg: 'BGP AS-PATH PREPEND DECOY -> HONEYPOT DEFLECTED' },
  { id: 4, top: '64%', left: '58%', code: 'ZERO-FORENSICS', msg: 'HOSTILE SS7 TRACEBACK TERMINATED AT DEAD DROP' },
];

export const FullscreenOverlay: React.FC<FullscreenOverlayProps> = ({ overlay, onExpire, onSkip }) => {
  const [fading, setFading] = useState(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const overlayId = overlay?.id ?? null;

  // Keyed to the overlay id only: unrelated App re-renders (toasts, glitch, drags) must never
  // restart these timers, otherwise the overlay outlives its 1.2-1.5s budget.
  useEffect(() => {
    setFading(false);
    if (overlayId === null) return;

    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 1150);

    const removeTimer = window.setTimeout(() => {
      onExpireRef.current();
    }, 1420);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [overlayId]);

  if (!overlay) return null;

  const styleClass = `is-${overlay.type.toLowerCase()}`;

  const renderIcon = () => {
    switch (overlay.type) {
      case 'ALERT':
        return <AlertTriangle size={46} />;
      case 'PASSED':
        return <CheckCircle2 size={46} />;
      case 'BREACH':
        return <Zap size={46} />;
      case 'SATELLITE_LOCK':
        return <Crosshair size={46} />;
      case 'TRACE_EVADED':
        return <ShieldCheck size={46} />;
      case 'EMP_JAM':
        return <Radio size={46} />;
    }
  };

  const popups =
    overlay.type === 'ALERT'
      ? ALERT_POPUPS
      : overlay.type === 'BREACH'
      ? BREACH_POPUPS
      : overlay.type === 'TRACE_EVADED'
      ? TRACE_POPUPS
      : [];

  return (
    <div
      data-testid={`fullscreen-overlay-${overlay.type.toLowerCase()}`}
      className={`bw-fs-overlay ${styleClass} ${fading ? 'is-fading' : ''}`}
      onClick={onSkip}
    >
      {/* Orbital Crosshair Converging Lines for SATELLITE_LOCK */}
      {overlay.type === 'SATELLITE_LOCK' && (
        <div className="bw-orbital-reticle-fx" aria-hidden="true">
          <div className="bw-orb-ring bw-orb-ring-1" />
          <div className="bw-orb-ring bw-orb-ring-2" />
          <div className="bw-orb-axis-h" />
          <div className="bw-orb-axis-v" />
        </div>
      )}

      {/* RF Static Waveform Bars for EMP_JAM */}
      {overlay.type === 'EMP_JAM' && (
        <div className="bw-emp-bars-fx" aria-hidden="true">
          {Array.from({ length: 14 }).map((_, i) => (
            <div
              key={i}
              className="bw-emp-glitch-bar"
              style={{
                top: `${6 + i * 6.8}%`,
                animationDelay: `${(i % 4) * 35}ms`,
              }}
            />
          ))}
        </div>
      )}

      {/* Cascading Tactical Sub-Popups */}
      {popups.map((pop, idx) => (
        <div
          key={`${overlay.id}-${pop.id}`}
          className={`bw-cascade-popup bw-cascade-${overlay.type.toLowerCase()}`}
          style={{
            top: pop.top,
            // Card width plus a margin: stays on screen however narrow the window is
            left: `min(${pop.left}, 100% - 317px)`,
            animationDelay: `${idx * 65}ms`,
          }}
        >
          <div className="bw-cascade-hdr">
            <span>⚡ {pop.code}</span>
            <span>{overlay.type}</span>
          </div>
          <div className="bw-cascade-body">{pop.msg}</div>
        </div>
      ))}

      {/* Center Hero Banner */}
      <div className="bw-fs-center-box">
        <div className="bw-fs-code-line">
          <span>{overlay.code}</span>
          <span>//</span>
          <span>CLICK OR PRESS ANY KEY TO DISMISS</span>
        </div>

        <div className="bw-fs-main-title">
          {renderIcon()}
          <span>{overlay.title}</span>
        </div>

        <div className="bw-fs-subtitle">{overlay.subtitle}</div>
      </div>
    </div>
  );
};
