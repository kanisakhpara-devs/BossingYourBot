import { useEffect, useRef } from 'react';
import type { MatchState } from '@bossingyourbot/physics';
import type { Sound } from './settings';

const VOLUME: Record<Sound, number> = { off: 0, quiet: 0.3, normal: 1 };

/** One tone: start and length in s, pitch in Hz (sliding to `to`), and its waveform. */
type Tone = { at: number; len: number; hz: number; to?: number; wave: OscillatorType };
const repeat = (n: number, every: number, t: Omit<Tone, 'at'>): Tone[] =>
  Array.from({ length: n }, (_, i) => ({ ...t, at: i * every }));

/** Our own stand-ins for the cues of manual Table 9-1 (FIRST's recordings are not ours to ship). */
const CUES = {
  start: [392, 523, 659, 784].map((hz, i): Tone => ({
    at: i * 0.13,
    len: i === 3 ? 0.5 : 0.12,
    hz,
    wave: 'square',
  })),
  autoEnds: repeat(3, 0.45, { len: 0.3, hz: 175, wave: 'sawtooth' }),
  countdown: repeat(1, 0, { len: 0.15, hz: 660, wave: 'sine' }),
  teleop: repeat(3, 0.4, { len: 0.7, hz: 988, wave: 'sine' }),
  lastMinute: [1047, 784].map((hz, i): Tone => ({ at: i * 0.35, len: 0.8, hz, wave: 'sine' })),
  last20: [740, 932].map((hz): Tone => ({ at: 0, len: 1.2, hz, to: hz * 0.97, wave: 'triangle' })),
  end: repeat(1, 0, { len: 3, hz: 165, wave: 'sawtooth' }),
};

/** Which cue, if any, belongs to the step from one match state to the next. */
export function cueBetween(
  a: MatchState | undefined,
  b: MatchState | undefined,
): keyof typeof CUES | undefined {
  if (!b) return undefined;
  if (b.period !== a?.period) {
    if (b.period === 'auto') return 'start';
    if (b.period === 'transition') return 'autoEnds';
    if (b.period === 'teleop') return 'teleop';
    // straight to "final" when everything is already still
    return a?.period === 'teleop' ? 'end' : undefined;
  }
  const passed = (s: number) => a.clock > s && b.clock <= s;
  if (b.period === 'transition' && [3, 2, 1].some(passed)) return 'countdown';
  if (b.period !== 'teleop') return undefined;
  return passed(60) ? 'lastMinute' : passed(20) ? 'last20' : undefined;
}

export function useMatchSounds(match: MatchState | undefined, sound: Sound) {
  const last = useRef<MatchState | undefined>(undefined);
  const audio = useRef<AudioContext | undefined>(undefined);
  useEffect(() => {
    const cue = cueBetween(last.current, match);
    last.current = match;
    if (!cue || sound === 'off') return;
    // created on the first cue, which follows the click or key that started the match, so browsers allow it
    const ctx = (audio.current ??= new AudioContext());
    for (const t of CUES[cue]) {
      const from = ctx.currentTime + 0.02 + t.at;
      const osc = new OscillatorNode(ctx, { type: t.wave, frequency: t.hz });
      if (t.to) osc.frequency.linearRampToValueAtTime(t.to, from + t.len);
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(VOLUME[sound] * (t.wave === 'sine' ? 0.2 : 0.07), from + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, from + t.len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(from);
      osc.stop(from + t.len);
    }
  }, [match, sound]);
}
