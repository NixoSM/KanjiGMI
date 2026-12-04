import type { QuestionView } from '../../shared/types';

/** What a correct answer is worth with `remainingMs` left: the server's curve, from the numbers it sent. */
export function worthNow(w: QuestionView['worth'], limitSec: number, remainingMs: number): number {
  const elapsed = limitSec * 1000 - remainingMs, span = limitSec * 1000 - w.flatMs;
  const frac = span > 0 ? Math.min(1, Math.max(0, elapsed - w.flatMs) / span) : 1;
  return Math.round(w.full - (w.full - w.base) * frac);
}

/** Counts `set` from `from` to `to` over `ms`, ending exactly on `to`. */
export function countUp(from: number, to: number, ms: number, set: (n: number) => void, done?: () => void) {
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    set(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step); else done?.();
  };
  requestAnimationFrame(step);
}
