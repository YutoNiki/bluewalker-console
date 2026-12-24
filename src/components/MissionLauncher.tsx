import React, { memo } from 'react';
import { ShieldAlert, Terminal, Crosshair, ChevronRight } from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { Scenario } from '../types/console';

interface MissionLauncherProps {
  isOpen: boolean;
  activeScenarioId: Scenario['id'];
  onSelectScenario: (id: Scenario['id']) => void;
  onClose?: () => void;
  canDismiss: boolean;
}

export const MissionLauncher: React.FC<MissionLauncherProps> = memo(function MissionLauncher({
  isOpen,
  activeScenarioId,
  onSelectScenario,
  onClose,
  canDismiss,
}) {
  if (!isOpen) return null;

  return (
    <div className="bw-launcher-backdrop" data-testid="mission-launcher">
      <div className="bw-launcher-panel">
        <div className="bw-launcher-header">
          <div className="bw-launcher-brand">
            <div className="bw-brand-emblem">BW</div>
            <div>
              <div className="bw-launcher-kicker">
                BLUEWALKER TACTICAL CYBER-OPERATIONS CONSOLE // v4.9.2
              </div>
              <h1 className="bw-launcher-title">SELECT ACTIVE MISSION PROFILE</h1>
            </div>
          </div>
          {canDismiss && onClose && (
            <button
              type="button"
              className="bw-mini-btn"
              onClick={onClose}
            >
              RESUME CURRENT OP [ESC]
            </button>
          )}
        </div>

        <div className="bw-launcher-grid">
          {SCENARIOS.map((sc, index) => {
            const isCurrent = sc.id === activeScenarioId;
            return (
              <div
                key={sc.id}
                data-testid={`scenario-card-${sc.id}`}
                className={`bw-mission-card ${isCurrent ? 'is-selected' : ''}`}
                style={{ '--card-accent': sc.accentColor } as React.CSSProperties}
                onClick={() => onSelectScenario(sc.id)}
              >
                <div className="bw-card-topline">
                  <span className="bw-card-idx">OP-0{index + 1}</span>
                  <span className="bw-card-region">{sc.region}</span>
                  <span className={`bw-threat-tag bw-threat-${sc.threatLevel.toLowerCase()}`}>
                    <ShieldAlert size={11} /> {sc.threatLevel}
                  </span>
                </div>

                <h2 className="bw-card-codename">{sc.codename}</h2>
                <div className="bw-card-jptitle">{sc.jpTitle}</div>
                <p className="bw-card-summary">{sc.summary}</p>

                <div className="bw-card-objectives">
                  {sc.objectives.map((obj, i) => (
                    <div key={i} className="bw-card-obj-row">
                      <Crosshair size={11} />
                      <span>{obj}</span>
                    </div>
                  ))}
                </div>

                <div className="bw-card-footer">
                  <span className="bw-card-clearance">
                    <Terminal size={12} /> {sc.commands.length} STAGED PAYLOADS • {sc.clearance}
                  </span>
                  <button
                    type="button"
                    className="bw-card-launch-btn"
                    data-testid={`launch-btn-${sc.id}`}
                  >
                    INITIALIZE <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bw-launcher-footer">
          <span>STRICT KEYSTROKE ENGINE: 1 KEY = 1 CHAR • ZERO GHOST SPOILERS • [ENTER] EXECUTE</span>
          <span>ENCRYPTION: CHACHA20-POLY1305 // ZERO-LOG RAMDISK</span>
        </div>
      </div>
    </div>
  );
});
