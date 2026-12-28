import { themes } from './theme/themes';
import type { CameraMode } from './RobotView';
import type { Graphics, Settings, Sound } from './settings';

const GRAPHICS: [Graphics, string][] = [
  ['normal', 'Normal'],
  ['low', 'Low'],
];

const SOUNDS: [Sound, string][] = [
  ['off', 'Off'],
  ['quiet', 'Quiet'],
  ['normal', 'Normal'],
];
const CAMERAS: [CameraMode, string][] = [
  ['chase', 'Chase'],
  ['top', 'Top'],
  ['driver', 'Driver'],
  ['orbit', 'Orbit'],
];

/** One question with a few answers, side by side. */
function Choice<T extends string>(props: {
  title: string;
  options: [T, string][];
  value: T;
  onPick: (v: T) => void;
  hint?: string;
}) {
  const label = `setting-${props.title}`.replaceAll(' ', '-');
  return (
    <section>
      <h2 id={label}>{props.title}</h2>
      <div className="choice" role="group" aria-labelledby={label}>
        {props.options.map(([id, text]) => (
          <button key={id} type="button" aria-pressed={id === props.value} onClick={() => props.onPick(id)}>
            {text}
          </button>
        ))}
      </div>
      {props.hint && <p className="hint">{props.hint}</p>}
    </section>
  );
}

/** What the driver chooses for the whole app, in the browser's own popover (Esc and clicking outside close it). */
export function SettingsMenu({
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
      <button type="button" popoverTarget="settings">
        Settings
      </button>
      <div id="settings" popover="auto" className="settings" role="dialog" aria-label="Settings">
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
        <Choice
          title="Graphics"
          options={GRAPHICS}
          value={graphics}
          onPick={(g) => onChange({ ...settings, graphics: g })}
          hint="Low runs better on older laptops. The physics stays the same."
        />
        <Choice
          title="Match sounds"
          options={SOUNDS}
          value={settings.sound}
          onPick={(sound) => onChange({ ...settings, sound })}
        />
        <Choice
          title="Camera to start with"
          options={CAMERAS}
          value={settings.camera}
          onPick={(camera) => onChange({ ...settings, camera })}
        />
      </div>
    </>
  );
}
