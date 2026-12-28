// Design tokens. Every screen reads CSS variables made from `ui`; the 3D view reads `scene`.
// Accents are never red or blue: those two only mean the alliances.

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
    /** Alliance colours, only ever for the alliances themselves. */
    red: string;
    blue: string;
    onAlliance: string;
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

/** The same in every theme, like the real field. */
const ALLIANCE = { red: '#B3262E', blue: '#1F55C0', onAlliance: '#FFFFFF' };
const FIELD = {
  floor: '#2B2F2C', // grey foam tiles
  grid: '#46524A', // tile seams, must read against the grey floor
  gridMajor: '#4F8A5C', // every 3 tiles: red half / blue half
  highlight: '#E3B341',
  allianceRed: '#D9363E',
  allianceBlue: '#2F6FDE',
};

export const bossbotix: Theme = {
  id: 'bossbotix',
  name: 'BossBotix',
  mode: 'dark',
  ui: {
    ...ALLIANCE,
    bg: '#06140E',
    surface: '#081A12',
    border: '#1C3B2D',
    text: '#F2EFE6',
    textMuted: '#93A99C',
    accent: '#54BC79',
    accent2: '#D8B06A',
    onAccent: '#08170F',
    danger: '#FF8A80',
  },
  scene: { ...FIELD, background: '#0E2A1D', surround: '#081C13' },
};

export const graphite: Theme = {
  id: 'graphite',
  name: 'Graphite',
  mode: 'dark',
  ui: {
    ...ALLIANCE,
    bg: '#23272D',
    surface: '#2D3239',
    border: '#474E58',
    text: '#F0F2F4',
    textMuted: '#B4BBC4',
    accent: '#D3D9E0',
    accent2: '#FFB547',
    onAccent: '#15181C',
    danger: '#FF9A90',
  },
  scene: { ...FIELD, background: '#3A4049', surround: '#262A30' },
};

export const midnight: Theme = {
  id: 'midnight',
  name: 'Midnight',
  mode: 'dark',
  ui: {
    ...ALLIANCE,
    bg: '#0F1838',
    surface: '#18224A',
    border: '#36437A',
    text: '#EDF0FB',
    textMuted: '#AEB9DC',
    accent: '#A79BFF',
    accent2: '#FFC44D',
    onAccent: '#0D1230',
    danger: '#FF9C9C',
  },
  scene: { ...FIELD, background: '#1D2A5C', surround: '#111A3E' },
};

export const nightShift: Theme = {
  id: 'nightShift',
  name: 'Night shift',
  mode: 'dark',
  ui: {
    ...ALLIANCE,
    bg: '#2A1F19',
    surface: '#362921',
    border: '#5A463A',
    text: '#F3E6D6',
    textMuted: '#CBB49F',
    accent: '#EF9550',
    accent2: '#A9D77F',
    onAccent: '#1D120B',
    danger: '#FF9F8F',
  },
  scene: { ...FIELD, background: '#3F3027', surround: '#2A1F19' },
};

export const classroom: Theme = {
  id: 'classroom',
  name: 'Classroom',
  mode: 'light',
  ui: {
    ...ALLIANCE,
    bg: '#E3E8EE',
    surface: '#FFFFFF',
    border: '#D3DAE3',
    text: '#101820',
    textMuted: '#4A5663',
    accent: '#0B6E69',
    accent2: '#A84300',
    onAccent: '#FFFFFF',
    danger: '#B3201A',
  },
  scene: { ...FIELD, background: '#DCE5EE', surround: '#C3CFDB' },
};

export const paper: Theme = {
  id: 'paper',
  name: 'Paper',
  mode: 'light',
  ui: {
    ...ALLIANCE,
    bg: '#E6DCC6',
    surface: '#F7F0E0',
    border: '#DACDB0',
    text: '#241D12',
    textMuted: '#574B38',
    accent: '#1F6B3A',
    accent2: '#8A5200',
    onAccent: '#FFFFFF',
    danger: '#A62A1C',
  },
  scene: { ...FIELD, background: '#E9DDC2', surround: '#D2C3A2' },
};

export const meadow: Theme = {
  id: 'meadow',
  name: 'Meadow',
  mode: 'light',
  ui: {
    ...ALLIANCE,
    bg: '#E3F0E4',
    surface: '#FFFFFF',
    border: '#C6DCC9',
    text: '#0F3322',
    textMuted: '#40614F',
    accent: '#0F6B3F',
    accent2: '#945000',
    onAccent: '#FFFFFF',
    danger: '#B3201A',
  },
  scene: { ...FIELD, background: '#E3F0E4', surround: '#C9DFCC' },
};

export const themes: readonly Theme[] = [bossbotix, graphite, midnight, nightShift, classroom, paper, meadow];
export const defaultTheme = bossbotix;

/** Writes a theme's UI tokens as CSS variables (--sb-bg, --sb-text, ...). */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  for (const [key, value] of Object.entries(theme.ui)) {
    root.style.setProperty(`--sb-${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, value);
  }
  root.style.setProperty('--sb-stage', theme.scene.background);
  root.style.colorScheme = theme.mode;
}
