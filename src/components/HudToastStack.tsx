import React from 'react';
import { HudNotification } from '../types/console';

interface HudToastStackProps {
  toasts: HudNotification[];
  onDismissToast: (id: number) => void;
}

export const HudToastStack: React.FC<HudToastStackProps> = ({ toasts, onDismissToast }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="bw-hud-toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`bw-hud-toast bw-toast-${t.accent}`}
          onClick={() => onDismissToast(t.id)}
        >
          <div className="bw-toast-tag">{t.tag}</div>
          <div className="bw-toast-msg">{t.message}</div>
        </div>
      ))}
    </div>
  );
};
