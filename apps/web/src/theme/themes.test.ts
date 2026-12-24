import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import { themes } from './themes';

describe('contrastRatio', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});

// AA: 4.5:1 for normal text, 3:1 for large text and UI components (accents, borders of controls).
describe.each(themes.map((t) => [t.name, t] as const))('theme %s meets WCAG AA', (_name, t) => {
  it.each([
    ['text on bg', t.ui.text, t.ui.bg, 4.5],
    ['text on surface', t.ui.text, t.ui.surface, 4.5],
    ['muted text on bg', t.ui.textMuted, t.ui.bg, 4.5],
    ['muted text on surface', t.ui.textMuted, t.ui.surface, 4.5],
    ['button text on accent', t.ui.onAccent, t.ui.accent, 4.5],
    ['text on a held key', t.ui.onAccent, t.ui.accent2, 4.5],
    ['score on red', t.ui.onAlliance, t.ui.red, 4.5],
    ['score on blue', t.ui.onAlliance, t.ui.blue, 4.5],
    ['legal start on surface', t.ui.accent, t.ui.surface, 4.5],
    ['launcher state on surface', t.ui.accent2, t.ui.surface, 4.5],
    ['name over the sky', t.ui.text, t.scene.background, 4.5],
    ['team over the sky', t.ui.textMuted, t.scene.background, 4.5],
    ['team over the venue floor', t.ui.textMuted, t.scene.surround, 4.5],
    ['key label', t.ui.text, t.ui.border, 4.5],
    ['accent on bg', t.ui.accent, t.ui.bg, 3],
    ['accent2 on bg', t.ui.accent2, t.ui.bg, 3],
    ['danger on surface', t.ui.danger, t.ui.surface, 4.5],
  ])('%s', (_label, fg, bg, min) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});
