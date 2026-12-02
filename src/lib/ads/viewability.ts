/**
 * Viewability clock (pure, browser-free so it can be tested).
 *
 *   rendered    the unit reached the page (sent once on mount)
 *   measurable  the browser can measure it (IntersectionObserver gave a reading)
 *   viewable    >= 50% of the unit on screen for >= 1 continuous second
 *               while the tab is visible
 *
 * A hidden tab pauses and resets the continuous-second clock. Each signal
 * fires at most once per timer; the server also dedupes per decision, so a
 * remount or a replayed request cannot count twice.
 */
export type ViewSignal = "measurable" | "viewable";

export class ViewabilityTimer {
  private ratio = 0;
  private visibleTab = true;
  private since: number | null = null;
  private sent = new Set<ViewSignal>();

  constructor(
    private readonly emit: (s: ViewSignal) => void,
    private readonly rule = { minVisibleRatio: 0.5, minMs: 1000 },
  ) {}

  /** An IntersectionObserver reading. */
  observe(ratio: number, now: number) {
    this.once("measurable");
    this.ratio = ratio;
    this.recompute(now);
  }

  /** document.visibilityState changed. */
  setTabVisible(visible: boolean, now: number) {
    this.visibleTab = visible;
    this.recompute(now);
  }

  /** Call from a timer while in view; fires viewable when the second is complete. */
  tick(now: number) {
    if (this.since !== null && now - this.since >= this.rule.minMs) this.once("viewable");
  }

  /** When the clock would complete, or null when it is not running. */
  dueAt(): number | null {
    return this.since === null || this.sent.has("viewable") ? null : this.since + this.rule.minMs;
  }

  has(s: ViewSignal) {
    return this.sent.has(s);
  }

  private recompute(now: number) {
    const inView = this.visibleTab && this.ratio >= this.rule.minVisibleRatio;
    if (!inView) this.since = null;
    else if (this.since === null) this.since = now;
    this.tick(now);
  }

  private once(s: ViewSignal) {
    if (this.sent.has(s)) return;
    this.sent.add(s);
    this.emit(s);
  }
}
