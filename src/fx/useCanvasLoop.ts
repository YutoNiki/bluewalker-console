import { RefObject, useEffect, useRef } from 'react';
import { onFrame } from './frameLoop';

export interface CanvasPointer {
  /** CSS pixels inside the canvas */
  x: number;
  y: number;
  inside: boolean;
}

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D;
  /** CSS pixels; the context is already scaled for the display density */
  w: number;
  h: number;
  /** Milliseconds */
  t: number;
  dt: number;
  pointer: CanvasPointer;
}

/** Sharper than 2x costs four times the fill rate and cannot be seen */
export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);

/**
 * Animated 2D canvas that always matches its element: right aspect ratio, right density, and
 * repainted in the same frame it is resized (no blank flash while a window is being dragged).
 * `draw` may close over props and state; the latest one is used.
 */
export function useCanvasLoop(draw: (frame: CanvasFrame) => void): RefObject<HTMLCanvasElement | null> {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    const pointer: CanvasPointer = { x: 0, y: 0, inside: false };

    const paint = (t: number, dt: number) => {
      if (w < 2 || h < 2) return;
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      drawRef.current({ ctx, w, h, t, dt, pointer });
    };

    const ro = new ResizeObserver(([entry]) => {
      w = entry.contentRect.width;
      h = entry.contentRect.height;
      canvas.width = Math.max(1, Math.round(w * pixelRatio()));
      canvas.height = Math.max(1, Math.round(h * pixelRatio()));
      paint(performance.now(), 0);
    });
    ro.observe(canvas);

    const onMove = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = e.clientX - box.left;
      pointer.y = e.clientY - box.top;
      pointer.inside = true;
    };
    const onLeave = () => {
      pointer.inside = false;
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    const stop = onFrame(paint);
    return () => {
      stop();
      ro.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return canvasRef;
}
