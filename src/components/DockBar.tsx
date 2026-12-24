import React, { memo } from 'react';
import {
  Activity,
  Binary,
  Camera,
  Database,
  Globe,
  Network,
  Orbit,
  Radar,
  Radio,
  ScanFace,
  TerminalSquare,
} from 'lucide-react';
import { WindowId, WindowState } from '../types/console';

interface DockBarProps {
  windows: Record<WindowId, WindowState>;
  focusedWindowId: WindowId | null;
  onSummonWindow: (id: WindowId) => void;
}

export const DOCK_ITEMS: Array<{
  id: WindowId;
  label: string;
  shortCode: string;
  icon: React.ReactNode;
}> = [
  { id: 'terminal', label: 'Shell', shortCode: 'TTY-0', icon: <TerminalSquare size={15} /> },
  { id: 'globe', label: '3D Globe', shortCode: 'GEO-3D', icon: <Globe size={15} /> },
  { id: 'topology', label: 'Node Graph', shortCode: 'TOPO-7', icon: <Network size={15} /> },
  { id: 'packets', label: 'Hex Stream', shortCode: 'HEX-64', icon: <Binary size={15} /> },
  { id: 'cctv', label: '4ch CCTV', shortCode: 'CCTV-4', icon: <Camera size={15} /> },
  { id: 'biometrics', label: 'Face SR', shortCode: 'BIO-68', icon: <ScanFace size={15} /> },
  { id: 'satellite', label: 'SAR Orbit', shortCode: 'KH-11', icon: <Orbit size={15} /> },
  { id: 'voice', label: 'Voice Tap', shortCode: 'SRTP', icon: <Radio size={15} /> },
  { id: 'radar', label: 'HQ-9 Radar', shortCode: 'FCR-EW', icon: <Radar size={15} /> },
  { id: 'ledger', label: 'MT103 Diff', shortCode: 'SWIFT', icon: <Database size={15} /> },
  { id: 'telemetry', label: 'FFT / FW', shortCode: 'SYS-RF', icon: <Activity size={15} /> },
];

/** Dragging a window changes `windows` on every pointer move; the dock only cares about open/minimized */
const sameDockState = (a: DockBarProps, b: DockBarProps) =>
  a.focusedWindowId === b.focusedWindowId &&
  a.onSummonWindow === b.onSummonWindow &&
  DOCK_ITEMS.every(
    ({ id }) =>
      a.windows[id].isOpen === b.windows[id].isOpen &&
      a.windows[id].isMinimized === b.windows[id].isMinimized
  );

export const DockBar: React.FC<DockBarProps> = memo(function DockBar({
  windows,
  focusedWindowId,
  onSummonWindow,
}) {
  return (
    <nav className="bw-dockbar" aria-label="Tactical Module Dock">
      <div className="bw-dock-inner">
        {DOCK_ITEMS.map((item) => {
          const w = windows[item.id];
          const isVisible = w.isOpen && !w.isMinimized;
          const isFocused = isVisible && focusedWindowId === item.id;

          return (
            <button
              key={item.id}
              type="button"
              data-testid={`dock-btn-${item.id}`}
              className={`bw-dock-item bw-accent-${w.accent} ${isVisible ? 'is-open' : ''} ${w.isMinimized ? 'is-minimized' : ''} ${isFocused ? 'is-focused' : ''}`}
              onClick={() => onSummonWindow(item.id)}
              title={`${item.label} (Click to open / bring to front)`}
            >
              <span className="bw-dock-icon">{item.icon}</span>
              <span className="bw-dock-text">
                <span className="bw-dock-code">{item.shortCode}</span>
                <span className="bw-dock-label">{item.label}</span>
              </span>
              <span className="bw-dock-indicator" />
            </button>
          );
        })}
      </div>
    </nav>
  );
}, sameDockState);
