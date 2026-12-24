import { themes } from './theme/themes';
import type { Graphics, Settings } from './settings';

const GRAPHICS: [Graphics, string][] = [
  ['normal', 'Normal'],
  ['low', 'Low'],
];

/** Theme and graphics, in the browser's own popover (Esc and clicking outside close it). */
export function DisplayMenu({
  settings,
  graphics,
  onChange,
}: {
  settings: Settings;
  /** What is in use now; settings.graphics stays unset until the driver picks one, so the speed check can. */
  graphics: Graphics;
  onChange: (s: Settings) => void;
}) {
  return (
    <>
      <button type="button" className="quiet display-button" popoverTarget="display">
        Display
      </button>
      <div id="display" popover="auto" className="display" role="dialog" aria-label="Display">
        <h2 id="theme-label">Theme</h2>
        <div className="themes" role="group" aria-labelledby="theme-label">
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === settings.theme.id}
              onClick={() => onChange({ ...settings, theme: t })}
            >
              <span className="swatch" style={{ background: t.scene.background }} aria-hidden>
                <i style={{ background: t.ui.surface }} />
                <i style={{ background: t.ui.accent }} />
                <i style={{ background: t.ui.accent2 }} />
              </span>
              {t.name}
            </button>
          ))}
        </div>
        <h2 id="graphics-label">Graphics</h2>
        <div className="choice" role="group" aria-labelledby="graphics-label">
          {GRAPHICS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === graphics}
              onClick={() => onChange({ ...settings, graphics: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="hint">Low runs better on older laptops. The physics stays the same.</p>
      </div>
    </>
  );
}
