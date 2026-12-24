// Display choices, kept in this browser.
import { defaultTheme, themes, type Theme } from './theme/themes';

export type Graphics = 'normal' | 'low';
export interface Settings {
  theme: Theme;
  /** Undefined until the driver, or the speed check on a slow computer, picks one. */
  graphics?: Graphics;
}

const KEY = 'bossingyourbot.display';

export function parseSettings(text: string | null): Settings {
  let saved: { theme?: unknown; graphics?: unknown } | null | undefined;
  try {
    saved = JSON.parse(text ?? 'null') as typeof saved;
  } catch {
    // damaged entry: fall back to the defaults
  }
  const graphics = saved?.graphics;
  return {
    theme: themes.find((t) => t.id === saved?.theme) ?? defaultTheme,
    graphics: graphics === 'low' || graphics === 'normal' ? graphics : undefined,
  };
}

// Storage can be blocked by the browser; BossingYourBot then just forgets the choice.
export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return parseSettings(null);
  }
}

export function saveSettings({ theme, graphics }: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme: theme.id, graphics }));
  } catch {
    // see above
  }
}
