import React from 'react';
import {
  Activity,
  Camera,
  Database,
  Globe,
  Radar,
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
  { id: 'terminal', label: 'Tactical Shell', shortCode: 'TTY-0', icon: <TerminalSquare size={16} /> },
  { id: 'globe', label: '3D Threat Globe', shortCode: 'GEO-3D', icon: <Globe size={16} /> },
  { id: 'cctv', label: '4ch CCTV Matrix', shortCode: 'CCTV-4', icon: <Camera size={16} /> },
  { id: 'biometrics', label: 'Super-Res Face ID', shortCode: 'BIO-68', icon: <ScanFace size={16} /> },
  { id: 'radar', label: 'HQ-9 EW Radar', shortCode: 'FCR-EW', icon: <Radar size={16} /> },
  { id: 'ledger', label: 'SWIFT Ledger Diff', shortCode: 'MT103', icon: <Database size={16} /> },
  { id: 'telemetry', label: 'Crypto / FFT / FW', shortCode: 'SYS-RF', icon: <Activity size={16} /> },
];

export const DockBar: React.FC<DockBarProps> = ({
  windows,
  focusedWindowId,
  onSummonWindow,
}) => {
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
              className={`bw-dock-item ${isVisible ? 'is-open' : ''} ${w.isMinimized ? 'is-minimized' : ''} ${isFocused ? 'is-focused' : ''}`}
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
};
