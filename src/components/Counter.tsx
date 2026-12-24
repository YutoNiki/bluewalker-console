import React, { useEffect, useRef } from 'react';
import { onFrame } from '../fx/frameLoop';

interface CounterProps {
  value: number;
  format: (value: number) => string;
  /** Milliseconds from the old to the new value */
  ms?: number;
}

/** Number that runs to its new value. Writes the text itself, so nothing around it re-renders. */
export const Counter: React.FC<CounterProps> = ({ value, format, ms = 700 }) => {
  const elRef = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(value);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const from = shown.current;
    if (from === value) return;
    const start = performance.now();
    const stop = onFrame((now) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      shown.current = k === 1 ? value : from + (value - from) * (1 - (1 - k) ** 3);
      if (elRef.current) elRef.current.textContent = formatRef.current(shown.current);
      if (k === 1) stop();
    });
    return stop;
  }, [value, ms]);

  return <span ref={elRef}>{format(shown.current)}</span>;
};
