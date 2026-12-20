import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { OverlayPayload } from '../types/console';

interface FullscreenOverlayProps {
  overlay: OverlayPayload | null;
  onDismiss: () => void;
}

const CASCADE_POPUPS = [
  { id: 1, top: '14%', left: '10%', code: 'IDS_RULE_0x91', msg: 'SIEM CORRELATION ENGINE ALERT: UNAUTHORIZED PRIVILEGE TOKEN' },
  { id: 2, top: '21%', left: '56%', code: 'FW_TRACE_0x4B', msg: 'ACTIVE COUNTER-PROBE DEPLOYED ON EGRESS SOCKET 443' },
  { id: 3, top: '58%', left: '14%', code: 'MEM_GUARD_0xE2', msg: 'KERNEL AUDITD NETLINK INTEGRITY VIOLATION DETECTED' },
  { id: 4, top: '64%', left: '58%', code: 'SOC_TIER3_0x7C', msg: 'EMERGENCY CONTAINMENT PROTOCOL INITIATED — ISOLATING VLAN' },
  { id: 5, top: '38%', left: '66%', code: 'HSM_TAMPER_0x19', msg: 'ANOMALOUS PKCS#11 SIGNATURE SEQUENCE DETECTED' },
];

export const FullscreenOverlay: React.FC<FullscreenOverlayProps> = ({ overlay, onDismiss }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!overlay) {
      setFading(false);
      return;
    }
    setFading(false);

    // Start fade-out at 1.15s, completely dismiss at 1.42s (within 1.2~1.5s spec)
    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 1150);

    const removeTimer = window.setTimeout(() => {
      onDismiss();
    }, 1420);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [overlay, onDismiss]);

  if (!overlay) return null;

  const isAlert = overlay.type === 'ALERT';

  return (
    <div
      data-testid={`fullscreen-overlay-${overlay.type.toLowerCase()}`}
      className={`bw-fs-overlay ${isAlert ? 'is-alert' : 'is-passed'} ${fading ? 'is-fading' : ''}`}
      onClick={onDismiss}
    >
      {/* Cascading Red Warning Popups for ALERT */}
      {isAlert &&
        CASCADE_POPUPS.map((pop, idx) => (
          <div
            key={`${overlay.id}-${pop.id}`}
            className="bw-cascade-popup"
            style={{
              top: pop.top,
              left: pop.left,
              animationDelay: `${idx * 75}ms`,
            }}
          >
            <div className="bw-cascade-hdr">
              <span>⚠ WARNING // {pop.code}</span>
              <span>CRITICAL</span>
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
          {isAlert ? <AlertTriangle size={46} /> : <CheckCircle2 size={46} />}
          <span>{overlay.title}</span>
        </div>

        <div className="bw-fs-subtitle">{overlay.subtitle}</div>
      </div>
    </div>
  );
};
