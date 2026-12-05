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
    accent2: string;
    /** Text drawn on top of an accent-coloured button. */
    onAccent: string;
    danger: string;
  };
  scene: {
    background: string;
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
    bg: '#0E1510',
    surface: '#17221A',
    border: '#2A3B2E',
    text: '#E8F0E6',
    textMuted: '#9FB3A2',
    accent: '#2FA84F',
    accent2: '#E3B341',
    onAccent: '#06120A',
    danger: '#F06A6A',
  },
  scene: {
    background: '#0B110D',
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
