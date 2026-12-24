// Design tokens. Every screen reads CSS variables made from `ui`; the 3D view reads `scene`.
// Milestone 1 ships one theme; the other five from PLAN.md §6 arrive in the themes milestone.

export interface Theme {
  id: string;
  name: string;
  mode: 'dark' | 'light';
  ui: {
    bg: string;
    surface: string;
    border: string;
    text: string;
    textMuted: string;
    accent: string;
    /** Only for things happening right now: a held key, a wheel at speed. */
    accent2: string;
    /** Text drawn on top of an accent-coloured button. */
    onAccent: string;
    danger: string;
  };
  scene: {
    background: string;
    /** Venue floor around the field; fades into the background with distance. */
    surround: string;
    floor: string;
    grid: string;
    gridMajor: string;
    highlight: string;
    allianceRed: string;
    allianceBlue: string;
  };
}

export const bossbotix: Theme = {
  id: 'bossbotix',
  name: 'BossBotix',
  mode: 'dark',
  ui: {
    bg: '#143C2A',
    surface: '#0D2B1E',
    border: '#2A5A43',
    text: '#F4F1E3',
    textMuted: '#A8C4B0',
    accent: '#4DB872',
    accent2: '#F5B82E',
    onAccent: '#08170F',
    danger: '#FF8A80',
  },
  scene: {
    background: '#1D4634',
    surround: '#123325',
    floor: '#2B2F2C', // grey foam tiles
    grid: '#46524A', // tile seams, must read against the grey floor
    gridMajor: '#4F8A5C', // every 3 tiles: red half / blue half
    highlight: '#E3B341',
    allianceRed: '#D9363E',
    allianceBlue: '#2F6FDE',
  },
};

export const themes: readonly Theme[] = [bossbotix];
export const defaultTheme = bossbotix;

/** Writes a theme's UI tokens as CSS variables (--sb-bg, --sb-text, ...). */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  for (const [key, value] of Object.entries(theme.ui)) {
    root.style.setProperty(`--sb-${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, value);
  }
  root.style.colorScheme = theme.mode;
}
