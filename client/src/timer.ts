/** What is left of a question's time once `now − receivedAt` ms have passed since the server sent it. */
export function clientRemaining(remainingMs: number, receivedAt: number, now: number): number {
  return Math.max(0, remainingMs - (now - receivedAt));
}

export const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A countdown that renders into `el` and calls `onExpire` once when it reaches zero. */
export class Countdown {
  private end = 0;
  private handle = 0;
  constructor(private el: HTMLElement, private onExpire: () => void) {}
  start(remainingMs: number) {
    this.stop();
    this.stoppedAt = undefined;
    this.end = performance.now() + remainingMs;
    const tick = () => {
      const left = this.end - performance.now();
      this.el.textContent = fmt(left);
      this.el.classList.toggle('low', left <= 10_000);
      if (left <= 0) { this.stop(); this.onExpire(); return; }
      this.handle = window.setTimeout(tick, Math.min(250, left));
    };
    tick();
  }
  private stoppedAt: number | undefined;
  stop() { clearTimeout(this.handle); this.stoppedAt ??= Math.max(0, this.end - performance.now()); }
  /** What is left now, or when the clock was stopped. */
  left() { return this.stoppedAt ?? Math.max(0, this.end - performance.now()); }
}
