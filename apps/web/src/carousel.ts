import { useEffect, useRef, type RefObject } from 'react';
import { isNotch } from './glide';

/** One robot goes by in this time while nobody touches it. */
const DRIFT = 9000; // ms
/** It starts to drift this long after the last touch. */
const REST = 3000; // ms
/** A touchpad or finger that has been still for this long has let go. */
const LET_GO = 140; // ms

/** Where number `i` of `n` stands when the loop is at `at`: 0 is the middle, 1 the next one down. The nearest way round. */
export const placeOf = (i: number, at: number, n: number) => ((((i - at + n / 2) % n) + n) % n) - n / 2;

/** Where a loop that was pushed that way comes to rest: it need not get halfway to reach the next one. */
export const restAt = (to: number, push: number) => Math.round(to + Math.sign(push) * 0.25);

/** Every robot pulls: the loop is slow near one and quick between two. Whole numbers stay where they are. */
export const pull = (to: number) => to - Math.sin(2 * Math.PI * to) / (2 * Math.PI);

/** How much of the light a robot gets, 0 to 1: all of it in the middle, and none from halfway to the next. */
export function litAt(place: number): number {
  const c = Math.max(1 - Math.abs(place) * 1.7, 0);
  return c * c * (3 - 2 * c);
}

const STIFF = 13; // 1/s
/** Under 1 it goes a little too far and comes back, which is what makes it land. */
const DAMPED = 0.7;

/** A spring that pulls `at` to `to`, `ms` later. In small steps, so a slow computer gets the same landing. */
export function spring(at: number, speed: number, to: number, ms: number): [at: number, speed: number] {
  const steps = Math.ceil(ms / 4);
  const dt = ms / 1000 / steps;
  for (let i = 0; i < steps; i++) {
    speed += (STIFF * STIFF * (to - at) - 2 * DAMPED * STIFF * speed) * dt;
    at += speed * dt;
  }
  return Math.abs(to - at) < 0.0005 && Math.abs(speed) < 0.005 ? [to, 0] : [at, speed];
}

/**
 * An endless loop of the list's children, one in the middle: they are placed from here, so nothing is there twice. The
 * wheel, a touchpad, a finger and the arrow keys (all within `area`) turn it, and otherwise it drifts.
 */
export function useCarousel(area: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>) {
  const s = useRef({ at: 0, speed: 0, to: 0, push: 0, touched: 0, drifting: false });

  useEffect(() => {
    const box = area.current!;
    const ul = list.current!;
    const now = s.current;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const touch = () => {
      now.touched = performance.now();
      now.drifting = false;
    };
    const step = (by: number) => {
      now.to = Math.round(now.to) + by;
      now.push = 0;
      touch();
    };
    const drag = (px: number) => {
      const one = ul.firstElementChild?.clientHeight;
      if (!one || !px) return;
      now.to += px / one;
      now.push = px;
      touch();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      if (isNotch(e)) step(Math.sign(e.deltaY));
      else drag(e.deltaY);
    };
    const onKey = (e: KeyboardEvent) => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      step(by);
    };
    let finger: { id: number; y: number; moved: boolean } | undefined;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') finger = { id: e.pointerId, y: e.clientY, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (finger?.id !== e.pointerId || (!finger.moved && Math.abs(e.clientY - finger.y) < 8)) return;
      finger.moved = true;
      drag(finger.y - e.clientY);
      finger.y = e.clientY;
    };
    const onUp = () => {
      // the click that ends a swipe is not a pick
      if (finger?.moved) {
        const swallow = (e: Event) => e.stopPropagation();
        ul.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => ul.removeEventListener('click', swallow, { capture: true }), 50);
      }
      finger = undefined;
    };

    let id = 0;
    let held = 0; // when the pointer or the keyboard was last on it
    let last = performance.now();
    const frame = (t: number) => {
      const ms = Math.min(Math.max(t - last, 0), 50);
      last = t;
      if (now.push && t - now.touched > LET_GO && !finger) {
        now.to = restAt(now.to, now.push);
        now.push = 0;
      }
      if (ul.matches(':hover') || ul.querySelector(':focus-visible')) {
        if (now.drifting) now.to = Math.round(now.to);
        now.drifting = false;
        held = t;
      } else if (!still.matches && !finger && t - Math.max(now.touched, held) > REST) {
        now.drifting = true;
        now.to += ms / DRIFT;
      }
      if (still.matches) now.at = now.to;
      else if (ms) [now.at, now.speed] = spring(now.at, now.speed, pull(now.to), ms);
      const all = ul.children;
      for (let i = 0; i < all.length; i++) {
        const d = placeOf(i, now.at, all.length);
        const { style } = all[i] as HTMLElement;
        style.transform = `translateY(${(d * 100 - 50).toFixed(3)}%)`;
        style.setProperty('--lit', litAt(d).toFixed(3));
      }
      id = requestAnimationFrame(frame);
    };
    now.touched = last;
    id = requestAnimationFrame(frame);

    box.addEventListener('wheel', onWheel, { passive: false });
    ul.addEventListener('keydown', onKey);
    ul.addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
    return () => {
      cancelAnimationFrame(id);
      box.removeEventListener('wheel', onWheel);
      ul.removeEventListener('keydown', onKey);
      ul.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
    };
  }, [area, list]);

  /** Brings number `i` of `n` to the middle, the short way round. False if it was there, or on its way, already. */
  return (i: number, n: number): boolean => {
    const now = s.current;
    const by = placeOf(i, Math.round(now.to), n);
    if (!by) return false;
    now.to = Math.round(now.to) + by;
    now.push = 0;
    now.drifting = false;
    now.touched = performance.now();
    return true;
  };
}
