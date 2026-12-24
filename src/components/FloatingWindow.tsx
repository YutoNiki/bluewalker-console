import React, { memo, useLayoutEffect, useRef } from 'react';
import { Maximize2, Minus, Pin, X } from 'lucide-react';
import { WORKSPACE_TOP } from '../layout/layoutEngine';
import { WindowId, WindowState } from '../types/console';

interface FloatingWindowProps {
  win: WindowState;
  isFocused: boolean;
  icon: React.ReactNode;
  badge?: string;
  /** True while an auto-layout is active: hand-placed windows then show a pin */
  autoLayout: boolean;
  onFocus: (id: WindowId) => void;
  onClose: (id: WindowId) => void;
  onMinimize: (id: WindowId) => void;
  onMove: (id: WindowId, x: number, y: number) => void;
  onResize: (id: WindowId, x: number, y: number, width: number, height: number) => void;
  onToggleStage: (id: WindowId) => void;
  onUnpin: (id: WindowId) => void;
  children: React.ReactNode;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const DRAG_THRESHOLD = 3;

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Tracks one pointer gesture until release; also survives pointercancel so drags never get stuck */
function trackPointer(
  e: React.PointerEvent,
  onDelta: (dx: number, dy: number) => void,
  onEnd?: () => void
) {
  const { clientX, clientY, pointerId } = e;
  let active = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const dx = ev.clientX - clientX;
    const dy = ev.clientY - clientY;
    if (!active && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    active = true;
    onDelta(dx, dy);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    onEnd?.();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

export const FloatingWindow: React.FC<FloatingWindowProps> = memo(function FloatingWindow({
  win,
  isFocused,
  icon,
  badge,
  autoLayout,
  onFocus,
  onClose,
  onMinimize,
  onMove,
  onResize,
  onToggleStage,
  onUnpin,
  children,
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const glideRef = useRef<Animation | null>(null);
  const lastRef = useRef<{ tick: number; x: number; y: number; width: number; height: number } | null>(null);

  const visible = win.isOpen && !win.isMinimized;
  const { x, y, width, height } = win;
  const layoutTick = win.layoutTick ?? 0;

  // Layout-engine moves glide (FLIP): geometry is final immediately, so canvases resize only once,
  // and the travel itself is a compositor-only transform.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!visible || !el) {
      lastRef.current = null;
      return;
    }
    const prev = lastRef.current;
    if (prev && prev.tick !== layoutTick && !prefersReducedMotion()) {
      let fromX = prev.x;
      let fromY = prev.y;
      let fromW = prev.width;
      let fromH = prev.height;
      if (glideRef.current?.playState === 'running') {
        // Interrupted mid-flight: continue from what is on screen right now
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
        fromX += m.e;
        fromY += m.f;
        fromW *= m.a;
        fromH *= m.d;
      }
      glideRef.current?.cancel();
      glideRef.current = el.animate(
        [
          {
            transformOrigin: '0 0',
            transform: `translate(${fromX - x}px, ${fromY - y}px) scale(${fromW / width}, ${fromH / height})`,
          },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
    lastRef.current = { tick: layoutTick, x, y, width, height };
  }, [visible, layoutTick, x, y, width, height]);

  if (!visible) {
    return null;
  }

  const setGesture = (on: boolean) => rootRef.current?.classList.toggle('is-manipulating', on);

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore button clicks inside titlebar
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    onFocus(win.id);

    trackPointer(
      e,
      (dx, dy) => {
        setGesture(true);
        const maxX = Math.max(200, window.innerWidth - 120);
        const maxY = Math.max(WORKSPACE_TOP + 40, window.innerHeight - 96);
        const nextX = Math.min(maxX, Math.max(-win.width + 140, win.x + dx));
        const nextY = Math.min(maxY, Math.max(WORKSPACE_TOP, win.y + dy));
        onMove(win.id, Math.round(nextX), Math.round(nextY));
      },
      () => setGesture(false)
    );
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(win.id);

    // Auto-layout tiles may already be smaller than the manual minimum: never jump on grab
    const minW = Math.min(win.minWidth, win.width);
    const minH = Math.min(win.minHeight, win.height);

    trackPointer(
      e,
      (dx, dy) => {
        setGesture(true);
        let nextX = win.x;
        let nextY = win.y;
        let nextW = win.width;
        let nextH = win.height;

        if (dir.includes('e')) nextW = Math.max(minW, win.width + dx);
        if (dir.includes('s')) nextH = Math.max(minH, win.height + dy);
        if (dir.includes('w')) {
          nextW = Math.max(minW, win.width - dx);
          nextX = win.x + win.width - nextW;
        }
        if (dir.includes('n')) {
          nextH = Math.min(win.y + win.height - WORKSPACE_TOP, Math.max(minH, win.height - dy));
          nextY = win.y + win.height - nextH;
        }

        onResize(
          win.id,
          Math.round(nextX),
          Math.round(nextY),
          Math.round(nextW),
          Math.round(nextH)
        );
      },
      () => setGesture(false)
    );
  };

  const isRail = win.role === 'rail';

  return (
    <div
      ref={rootRef}
      data-window-id={win.id}
      data-pulse-tick={win.pulseTick || 0}
      data-role={win.role}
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
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onToggleStage(win.id);
        }}
      >
        <div className="bw-window-title-left">
          <span className="bw-window-icon">{icon}</span>
          <div className="bw-window-titles">
            <span className="bw-window-title">{win.title}</span>
            <span className="bw-window-subtitle">{win.subtitle}</span>
          </div>
        </div>
        <div className="bw-window-title-right">
          {badge && <span className="bw-win-pill">{badge}</span>}
          {autoLayout && win.userPlaced && (
            <button
              type="button"
              className="bw-win-btn bw-win-btn-pin"
              title="Placed by hand — click to return it to the layout"
              aria-label={`Return ${win.title} to the layout`}
              onClick={(e) => {
                e.stopPropagation();
                onUnpin(win.id);
              }}
            >
              <Pin size={11} />
            </button>
          )}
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
      <div className="bw-window-body">
        {children}
        {isRail && (
          <button
            type="button"
            className="bw-rail-shield"
            aria-label={`Bring ${win.title} to the main stage`}
            title="Bring to main stage"
            onClick={() => onToggleStage(win.id)}
          >
            <Maximize2 size={15} />
          </button>
        )}
      </div>

      {/* 8-way Edge & Corner Resize Handles */}
      {RESIZE_DIRS.map((dir) => (
        <div
          key={dir}
          className={`bw-resize-handle bw-resize-${dir}`}
          data-testid={`resize-${dir}-${win.id}`}
          onPointerDown={startResize(dir)}
        />
      ))}
    </div>
  );
});
