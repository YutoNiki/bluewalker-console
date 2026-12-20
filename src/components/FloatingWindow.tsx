import React, { useRef } from 'react';
import { Minus, X } from 'lucide-react';
import { WindowId, WindowState } from '../types/console';

interface FloatingWindowProps {
  win: WindowState;
  isFocused: boolean;
  icon: React.ReactNode;
  headerBadge?: React.ReactNode;
  onFocus: (id: WindowId) => void;
  onClose: (id: WindowId) => void;
  onMinimize: (id: WindowId) => void;
  onMove: (id: WindowId, x: number, y: number) => void;
  onResize: (id: WindowId, x: number, y: number, width: number, height: number) => void;
  children: React.ReactNode;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  win,
  isFocused,
  icon,
  headerBadge,
  onFocus,
  onClose,
  onMinimize,
  onMove,
  onResize,
  children,
}) => {
  const dragOrigin = useRef<{
    startX: number;
    startY: number;
    winX: number;
    winY: number;
  } | null>(null);

  const resizeOrigin = useRef<{
    dir: ResizeDir;
    startX: number;
    startY: number;
    winX: number;
    winY: number;
    winW: number;
    winH: number;
  } | null>(null);

  if (!win.isOpen || win.isMinimized) {
    return null;
  }

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore button clicks inside titlebar
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    onFocus(win.id);

    dragOrigin.current = {
      startX: e.clientX,
      startY: e.clientY,
      winX: win.x,
      winY: win.y,
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!dragOrigin.current) return;
      const dx = ev.clientX - dragOrigin.current.startX;
      const dy = ev.clientY - dragOrigin.current.startY;
      const maxX = Math.max(200, window.innerWidth - 120);
      const maxY = Math.max(120, window.innerHeight - 96);
      const nextX = Math.min(maxX, Math.max(-win.width + 140, dragOrigin.current.winX + dx));
      const nextY = Math.min(maxY, Math.max(46, dragOrigin.current.winY + dy));
      onMove(win.id, Math.round(nextX), Math.round(nextY));
    };

    const onPointerUp = () => {
      dragOrigin.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onFocus(win.id);

    resizeOrigin.current = {
      dir,
      startX: e.clientX,
      startY: e.clientY,
      winX: win.x,
      winY: win.y,
      winW: win.width,
      winH: win.height,
    };

    const onPointerMove = (ev: PointerEvent) => {
      const orig = resizeOrigin.current;
      if (!orig) return;
      const dx = ev.clientX - orig.startX;
      const dy = ev.clientY - orig.startY;

      let nextX = orig.winX;
      let nextY = orig.winY;
      let nextW = orig.winW;
      let nextH = orig.winH;

      if (orig.dir.includes('e')) {
        nextW = Math.max(win.minWidth, orig.winW + dx);
      }
      if (orig.dir.includes('s')) {
        nextH = Math.max(win.minHeight, orig.winH + dy);
      }
      if (orig.dir.includes('w')) {
        const candidateW = orig.winW - dx;
        if (candidateW >= win.minWidth) {
          nextW = candidateW;
          nextX = orig.winX + dx;
        } else {
          nextW = win.minWidth;
          nextX = orig.winX + (orig.winW - win.minWidth);
        }
      }
      if (orig.dir.includes('n')) {
        const candidateH = orig.winH - dy;
        const candidateY = orig.winY + dy;
        if (candidateH >= win.minHeight && candidateY >= 46) {
          nextH = candidateH;
          nextY = candidateY;
        }
      }

      onResize(
        win.id,
        Math.round(nextX),
        Math.round(nextY),
        Math.round(nextW),
        Math.round(nextH)
      );
    };

    const onPointerUp = () => {
      resizeOrigin.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return (
    <div
      data-window-id={win.id}
      data-pulse-tick={win.pulseTick || 0}
      className={`bw-window bw-accent-${win.accent} ${isFocused ? 'is-focused' : ''} ${(win.pulseTick || 0) > 0 ? 'has-pulsed' : ''}`}
      style={{
        left: `${win.x}px`,
        top: `${win.y}px`,
        width: `${win.width}px`,
        height: `${win.height}px`,
        zIndex: win.zIndex,
      }}
      onPointerDown={() => onFocus(win.id)}
    >
      {/* Dynamic command-sync pulse flash keyed to pulseTick */}
      {(win.pulseTick || 0) > 0 && (
        <span key={win.pulseTick} className="bw-win-pulse-ring" aria-hidden="true" />
      )}
      {/* Corner tactical brackets */}
      <span className="bw-corner bw-corner-tl" />
      <span className="bw-corner bw-corner-tr" />
      <span className="bw-corner bw-corner-bl" />
      <span className="bw-corner bw-corner-br" />

      {/* Title Bar */}
      <div
        className="bw-window-titlebar"
        data-testid={`titlebar-${win.id}`}
        onPointerDown={handleTitlePointerDown}
      >
        <div className="bw-window-title-left">
          <span className="bw-window-icon">{icon}</span>
          <div className="bw-window-titles">
            <span className="bw-window-title">{win.title}</span>
            <span className="bw-window-subtitle">{win.subtitle}</span>
          </div>
        </div>
        <div className="bw-window-title-right">
          {headerBadge}
          <button
            type="button"
            className="bw-win-btn bw-win-btn-min"
            title="Minimize"
            aria-label={`Minimize ${win.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onMinimize(win.id);
            }}
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="bw-win-btn bw-win-btn-close"
            title="Close"
            aria-label={`Close ${win.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onClose(win.id);
            }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Window Content */}
      <div className="bw-window-body">{children}</div>

      {/* 8-way Edge & Corner Resize Handles */}
      <div className="bw-resize-handle bw-resize-n" onPointerDown={startResize('n')} />
      <div className="bw-resize-handle bw-resize-s" onPointerDown={startResize('s')} />
      <div className="bw-resize-handle bw-resize-e" onPointerDown={startResize('e')} />
      <div className="bw-resize-handle bw-resize-w" onPointerDown={startResize('w')} />
      <div className="bw-resize-handle bw-resize-ne" onPointerDown={startResize('ne')} />
      <div className="bw-resize-handle bw-resize-nw" onPointerDown={startResize('nw')} />
      <div
        className="bw-resize-handle bw-resize-se"
        data-testid={`resize-se-${win.id}`}
        onPointerDown={startResize('se')}
      />
      <div className="bw-resize-handle bw-resize-sw" onPointerDown={startResize('sw')} />
    </div>
  );
};
