import { FieldScene } from './FieldScene';
import { defaultTheme } from './theme/themes';
import { useBackend } from './useBackend';

export function App() {
  const backend = useBackend();
  const theme = defaultTheme;

  const label =
    backend.state === 'connected'
      ? `Backend connected · v${backend.version}${backend.rttMs !== undefined ? ` · ${backend.rttMs.toFixed(1)} ms` : ''}`
      : backend.state === 'offline'
        ? 'Backend offline, retrying…'
        : 'Connecting to backend…';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◆
          </span>
          <span className="title">SimBot</span>
          <span className="by">by BossBotix · FTC #33829</span>
        </div>
        <div className={`status status-${backend.state}`} role="status">
          <span className="dot" aria-hidden />
          {label}
        </div>
      </header>
      <main className="viewport">
        <FieldScene theme={theme} />
      </main>
    </div>
  );
}
