import { useEffect, useState } from 'react';

/** Below this many frames a second the driving feels bad. */
const TOO_SLOW = 35;

/** Counts frames for 3 s once `check` turns true; true if this computer cannot keep up. */
export function useSlowComputer(check: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!check || slow) return;
    let frames = 0;
    let since = 0;
    let id = 0;
    const tick = (now: number) => {
      // start over after a hidden tab, where the browser stops drawing
      if (document.hidden || !since) [frames, since] = [0, document.hidden ? 0 : now];
      else if (now - since < 3000) frames++;
      else return setSlow((frames * 1000) / (now - since) < TOO_SLOW);
      id = requestAnimationFrame(tick);
    };
    // the first moments go to loading models and compiling shaders
    const wait = setTimeout(() => (id = requestAnimationFrame(tick)), 2500);
    const restart = () => (since = 0);
    document.addEventListener('visibilitychange', restart);
    return () => {
      clearTimeout(wait);
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [check, slow]);
  return slow;
}
