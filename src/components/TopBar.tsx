import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle,
  FolderKanban,
  LayoutGrid,
  Maximize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { Scenario } from '../types/console';

interface TopBarProps {
  activeScenario: Scenario;
  muted: boolean;
  onOpenLauncher: () => void;
  onSelectScenario: (id: Scenario['id']) => void;
  onTriggerTestAlert: () => void;
  onTriggerTestPassed: () => void;
  onResetLayout: () => void;
  onToggleMute: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeScenario,
  muted,
  onOpenLauncher,
  onSelectScenario,
  onTriggerTestAlert,
  onTriggerTestPassed,
  onResetLayout,
  onToggleMute,
}) => {
  const [clock, setClock] = useState('');

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const utc = d.toISOString().slice(11, 19);
      setClock(`${utc} UTC`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <header className="bw-topbar">
      <div className="bw-topbar-left">
        <button
          type="button"
          className="bw-brand-btn"
          onClick={onOpenLauncher}
          data-testid="open-launcher-btn"
          title="Open Mission Launcher"
        >
          <span className="bw-brand-dot" />
          <span className="bw-brand-name">BLUEWALKER</span>
          <span className="bw-brand-tag">OS // C2</span>
        </button>

        <div className="bw-scenario-switcher">
          <FolderKanban size={13} className="bw-txt-cyan" />
          <select
            aria-label="Active Mission Scenario"
            data-testid="topbar-scenario-select"
            className="bw-scenario-select"
            value={activeScenario.id}
            onChange={(e) => onSelectScenario(e.target.value as Scenario['id'])}
          >
            {SCENARIOS.map((s, idx) => (
              <option key={s.id} value={s.id}>
                0{idx + 1} // {s.codename}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="bw-top-btn"
            onClick={onOpenLauncher}
          >
            MISSIONS
          </button>
        </div>
      </div>

      <div className="bw-topbar-center">
        <span className="bw-top-telemetry">
          TUNNEL: <strong>WG-TOR-4HOP</strong>
        </span>
        <span className="bw-top-sep">|</span>
        <span className="bw-top-telemetry">
          REGION: <strong>{activeScenario.region}</strong>
        </span>
      </div>

      <div className="bw-topbar-right">
        {/* Manual Overlay Test Triggers as specified in Section 5 */}
        <button
          type="button"
          data-testid="test-alert-btn"
          className="bw-top-btn bw-top-btn-alert"
          onClick={onTriggerTestAlert}
          title="Test Fullscreen Intrusion Alert Overlay"
        >
          <AlertOctagon size={13} /> ALERT
        </button>
        <button
          type="button"
          data-testid="test-passed-btn"
          className="bw-top-btn bw-top-btn-passed"
          onClick={onTriggerTestPassed}
          title="Test Fullscreen Passed Overlay"
        >
          <CheckCircle size={13} /> PASSED
        </button>

        <button
          type="button"
          className="bw-top-btn"
          onClick={onResetLayout}
          title="Reset Floating Window Positions"
        >
          <LayoutGrid size={13} /> TILE
        </button>

        <button
          type="button"
          data-testid="mute-toggle-btn"
          className="bw-top-btn"
          onClick={onToggleMute}
          title={muted ? 'Unmute Procedural Audio' : 'Mute Procedural Audio'}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>

        <button
          type="button"
          className="bw-top-btn"
          onClick={toggleFullscreen}
          title="Toggle Fullscreen"
        >
          <Maximize2 size={13} />
        </button>

        <span className="bw-top-clock">{clock}</span>
      </div>
    </header>
  );
};
