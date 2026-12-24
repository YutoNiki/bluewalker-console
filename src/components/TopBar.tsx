import React, { memo, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle,
  Crosshair,
  FolderKanban,
  Layers,
  LayoutGrid,
  LayoutPanelLeft,
  LucideIcon,
  Maximize2,
  Move,
  RadioTower,
  ShieldCheck,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { LayoutMode, OverlayStyle, Scenario } from '../types/console';

interface TopBarProps {
  activeScenario: Scenario;
  muted: boolean;
  ambience: boolean;
  layoutMode: LayoutMode;
  onOpenLauncher: () => void;
  onSelectScenario: (id: Scenario['id']) => void;
  onTriggerTestOverlay: (style: OverlayStyle) => void;
  onSelectLayout: (mode: LayoutMode) => void;
  onToggleMute: () => void;
  onToggleAmbience: () => void;
}

const FX_TESTS: Array<{
  style: OverlayStyle;
  testId: string;
  label: string;
  tone: string;
  icon: LucideIcon;
}> = [
  { style: 'BREACH', testId: 'test-breach-btn', label: 'BREACH', tone: 'bw-top-btn-amber', icon: Zap },
  { style: 'SATELLITE_LOCK', testId: 'test-orbit-btn', label: 'ORBIT', tone: '', icon: Crosshair },
  { style: 'ALERT', testId: 'test-alert-btn', label: 'ALERT', tone: 'bw-top-btn-alert', icon: AlertOctagon },
  { style: 'PASSED', testId: 'test-passed-btn', label: 'PASSED', tone: 'bw-top-btn-passed', icon: CheckCircle },
  { style: 'TRACE_EVADED', testId: 'test-cloak-btn', label: 'CLOAK', tone: '', icon: ShieldCheck },
  { style: 'EMP_JAM', testId: 'test-emp-btn', label: 'EMP', tone: 'bw-top-btn-alert', icon: RadioTower },
];

// Order matches the Alt/Option + 1..4 shortcuts
const LAYOUTS: Array<{ mode: LayoutMode; label: string; hint: string; icon: LucideIcon }> = [
  { mode: 'grid', label: 'GRID', hint: 'Every window in its own tile', icon: LayoutGrid },
  { mode: 'focus', label: 'FOCUS', hint: 'One main stage, the rest as live thumbnails', icon: LayoutPanelLeft },
  { mode: 'cascade', label: 'CASCADE', hint: 'Fanned stack, every title bar readable', icon: Layers },
  { mode: 'free', label: 'FREE', hint: 'Windows stay where you put them', icon: Move },
];

const UtcClock: React.FC = () => {
  const [clock, setClock] = useState(() => new Date().toISOString().slice(11, 19));

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date().toISOString().slice(11, 19)), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="bw-top-clock">
      {clock} <small>UTC</small>
    </span>
  );
};

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

export const TopBar: React.FC<TopBarProps> = memo(function TopBar({
  activeScenario,
  muted,
  ambience,
  layoutMode,
  onOpenLauncher,
  onSelectScenario,
  onTriggerTestOverlay,
  onSelectLayout,
  onToggleMute,
  onToggleAmbience,
}) {
  const activeSlot = LAYOUTS.findIndex((l) => l.mode === layoutMode);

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
            name="active-mission"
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
          <button type="button" className="bw-top-btn" onClick={onOpenLauncher}>
            MISSIONS
          </button>
        </div>
      </div>

      <div className="bw-topbar-center">
        <span className="bw-top-telemetry">
          REGION <strong>{activeScenario.region}</strong>
        </span>
      </div>

      <div className="bw-topbar-right">
        <div className="bw-fx-tests" role="group" aria-label="Preview fullscreen effects">
          {FX_TESTS.map(({ style, testId, label, tone, icon: Icon }) => (
            <button
              key={style}
              type="button"
              data-testid={testId}
              className={`bw-top-btn ${tone}`}
              onClick={() => onTriggerTestOverlay(style)}
              title={`Preview ${label} fullscreen effect`}
              aria-label={`Preview ${label} fullscreen effect`}
            >
              <Icon size={13} />
              <span className="bw-top-btn-label">{label}</span>
            </button>
          ))}
        </div>

        <div
          className="bw-layout-switch"
          role="group"
          aria-label="Window layout"
          style={{ '--bw-seg-index': activeSlot } as React.CSSProperties}
        >
          <span className="bw-seg-thumb" aria-hidden="true" />
          {LAYOUTS.map(({ mode, label, hint, icon: Icon }, idx) => (
            <button
              key={mode}
              type="button"
              data-testid={`layout-${mode}-btn`}
              className={`bw-seg-btn ${layoutMode === mode ? 'is-active' : ''}`}
              aria-pressed={layoutMode === mode}
              title={`${label}: ${hint} [Alt/⌥ + ${idx + 1}]${layoutMode === mode && mode !== 'free' ? ' — click again to re-tile' : ''}`}
              onClick={() => onSelectLayout(mode)}
            >
              <Icon size={12} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="ambience-toggle-btn"
          className={`bw-top-btn bw-top-btn-icon ${ambience && !muted ? '' : 'is-off'}`}
          onClick={onToggleAmbience}
          aria-pressed={ambience}
          title={ambience ? 'Turn background ambience off' : 'Turn background ambience on'}
          aria-label="Background ambience"
        >
          <Waves size={14} />
        </button>

        <button
          type="button"
          data-testid="mute-toggle-btn"
          className={`bw-top-btn bw-top-btn-icon ${muted ? 'is-off' : ''}`}
          onClick={onToggleMute}
          aria-pressed={muted}
          title={muted ? 'Unmute Procedural Audio' : 'Mute Procedural Audio'}
          aria-label={muted ? 'Unmute Procedural Audio' : 'Mute Procedural Audio'}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>

        <button
          type="button"
          className="bw-top-btn bw-top-btn-icon"
          onClick={toggleFullscreen}
          title="Toggle Fullscreen"
          aria-label="Toggle Fullscreen"
        >
          <Maximize2 size={13} />
        </button>

        <UtcClock />
      </div>
    </header>
  );
});
