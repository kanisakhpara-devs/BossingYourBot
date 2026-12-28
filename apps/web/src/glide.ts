/** Time in which a glide covers about two thirds of what is left. */
const EASE = 90; // ms

/** Where a glide is after `ms` more. */
export function glideStep(at: number, to: number, ms: number): number {
  const next = to + (at - to) * Math.exp(-ms / EASE);
  return Math.abs(to - next) < 0.5 ? to : next;
}

/** Whether this comes from a mouse wheel, which turns in notches of 120. A touchpad glides by itself, in small steps. */
export const isNotch = (e: { deltaY: number; wheelDeltaY?: number }) =>
  Math.abs(e.deltaY) >= 40 && !!e.wheelDeltaY && e.wheelDeltaY % 120 === 0;

/** What scrolls under the pointer and still has room to go that way. */
function scroller(from: EventTarget | null, dy: number): HTMLElement | undefined {
  for (let el = from instanceof Element ? from : null; el; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight) continue;
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop < el.scrollHeight - el.clientHeight - 1 : el.scrollTop > 0) return el;
  }
  return undefined;
}

/** A mouse wheel moves a page 120 px at once in the app; this makes every page glide there. Returns what stops it. */
export function glideWheel(): () => void {
  let run: { el: HTMLElement; at: number; to: number; id: number } | undefined;
  const stop = () => {
    if (run) cancelAnimationFrame(run.id);
    run = undefined;
  };
  const onWheel = (e: WheelEvent) => {
    // the 3D views zoom with the wheel, and say so by taking the event
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || !isNotch(e)) return stop();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = scroller(e.target, e.deltaY);
    if (!el) return;
    e.preventDefault();
    if (run?.el !== el) stop();
    const max = el.scrollHeight - el.clientHeight;
    const to = Math.min(Math.max((run?.to ?? el.scrollTop) + e.deltaY, 0), max);
    if (run) {
      run.to = to;
      return;
    }
    let last = performance.now();
    const frame = (now: number) => {
      if (!run) return;
      run.at = glideStep(run.at, run.to, Math.max(now - last, 0));
      last = now;
      el.scrollTop = run.at;
      if (run.at === run.to) run = undefined;
      else run.id = requestAnimationFrame(frame);
    };
    run = { el, at: el.scrollTop, to, id: requestAnimationFrame(frame) };
  };
  // keys and clicks take over
  addEventListener('wheel', onWheel, { passive: false });
  addEventListener('keydown', stop);
  addEventListener('pointerdown', stop);
  return () => {
    stop();
    removeEventListener('wheel', onWheel);
    removeEventListener('keydown', stop);
    removeEventListener('pointerdown', stop);
  };
}
