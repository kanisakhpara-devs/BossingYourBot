// The driver's choices, kept in this browser.
import type { CameraMode } from './RobotView';
import { defaultTheme, themes, type Theme } from './theme/themes';

export type Graphics = 'normal' | 'low';
export type Sound = 'off' | 'quiet' | 'normal';
export interface Settings {
  theme: Theme;
  /** Undefined until the driver, or the speed check on a slow computer, picks one. */
  graphics?: Graphics;
  /** Id of the robot to drive (robots.ts); undefined or unknown means the first one. */
  robot?: string;
  /** The match cues. */
  sound: Sound;
  /** The one the app opens with; the driver can still switch while driving. */
  camera: CameraMode;
}

export const SETTINGS_KEY = 'bossingyourbot.display';

export function parseSettings(text: string | null): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> | null | undefined;
  try {
    saved = JSON.parse(text ?? 'null') as typeof saved;
  } catch {
    // damaged entry: fall back to the defaults
  }
  const oneOf = <T extends string>(v: unknown, all: readonly T[]) => all.find((x) => x === v);
  return {
    theme: themes.find((t) => t.id === saved?.theme) ?? defaultTheme,
    graphics: oneOf(saved?.graphics, ['normal', 'low']),
    robot: typeof saved?.robot === 'string' ? saved.robot : undefined,
    sound: oneOf(saved?.sound, ['off', 'quiet', 'normal']) ?? 'normal',
    camera: oneOf(saved?.camera, ['chase', 'top', 'driver', 'orbit']) ?? 'chase',
  };
}

// Storage can be blocked by the browser; BossingYourBot then just forgets the choice.
export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

export function saveSettings({ theme, ...rest }: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ theme: theme.id, ...rest }));
  } catch {
    // see above
  }
}

const SEEN_KEY = 'bossingyourbot.seenRobots';

/** Whether this person has opened Robots to build; until then the home page points at it. */
export function seenRobots(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return true; // storage is blocked: it would point at every start
  }
}

export function sawRobots() {
  try {
    localStorage.setItem(SEEN_KEY, 'yes');
  } catch {
    // see above
  }
}
