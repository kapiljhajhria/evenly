const WINDOW_MS = 60_000;
/** Forget finished windows once this many people are remembered. */
const SWEEP_AT = 5_000;

/** Allows each key so many calls a minute, counted in memory. */
export class CallLimiter {
  private readonly windows = new Map<string, { startMs: number; calls: number }>();

  allow(key: string, perMinute: number, nowMs: number): boolean {
    const current = this.windows.get(key);
    if (current && nowMs - current.startMs < WINDOW_MS) {
      current.calls += 1;
      return current.calls <= perMinute;
    }
    if (this.windows.size >= SWEEP_AT) {
      for (const [k, w] of this.windows) if (nowMs - w.startMs >= WINDOW_MS) this.windows.delete(k);
    }
    this.windows.set(key, { startMs: nowMs, calls: 1 });
    return perMinute >= 1;
  }
}
