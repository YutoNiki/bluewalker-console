// One requestAnimationFrame for every animated module.
//
// When the open modules together cost more than a comfortable share of a 60fps frame, they take
// turns (each one every 2nd or 3rd frame) instead of slowing the whole desk, typing included.

type Tick = (now: number, dt: number) => void;

interface Subscriber {
  tick: Tick;
  last: number;
  /** Smoothed milliseconds per run */
  cost: number;
}

const FRAME_BUDGET_MS = 8;
const MAX_TURNS = 3;

const subscribers = new Set<Subscriber>();
let raf = 0;
let frame = 0;

function run(now: number) {
  raf = requestAnimationFrame(run);
  frame++;
  let total = 0;
  subscribers.forEach((s) => (total += s.cost));
  const turns = Math.min(MAX_TURNS, Math.max(1, Math.ceil(total / FRAME_BUDGET_MS)));

  let index = 0;
  subscribers.forEach((s) => {
    if ((frame + index++) % turns !== 0) return;
    const start = performance.now();
    s.tick(now, Math.min(100, now - s.last));
    s.last = now;
    s.cost += (performance.now() - start - s.cost) * 0.08;
  });
}

/** Calls `tick` on every (or every n-th, when busy) animation frame until the returned function is called */
export function onFrame(tick: Tick): () => void {
  const subscriber: Subscriber = { tick, last: performance.now(), cost: 0 };
  subscribers.add(subscriber);
  if (subscribers.size === 1) raf = requestAnimationFrame(run);
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) cancelAnimationFrame(raf);
  };
}
