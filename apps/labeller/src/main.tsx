import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Labels, PartBox } from '../../../packages/cad-import/src/label';
import { applyTheme, bossbotix } from '../../web/src/theme/themes';
import '@fontsource-variable/archivo/wdth.css';
import '../../web/src/styles.css';
import './labeller.css';
import logo from '../../web/public/bossbotix.svg';
import { api, blank } from './api';
import { Editor } from './Editor';

applyTheme(bossbotix);

interface Project {
  id: string;
  name: string;
  /** Day its zip was made. */
  sent?: string;
  status?: { line: string; failed: boolean };
}

/** What the request form promises teams (docs/REQUEST_FORM.md). */
const KEEP_DAYS = 30;
function keepNote(sent: string) {
  const due = new Date(Date.parse(sent) + KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const over = due < new Date().toISOString().slice(0, 10);
  return `Zip made ${sent}. ${over ? 'Its CAD should be deleted now.' : `Delete its CAD by ${due}.`}`;
}

function Projects({ open }: { open: (id: string) => void }) {
  const [list, setList] = useState<Project[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api('')
        .then((r) => r.json())
        .then(setList, (e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 1500);
    return () => clearInterval(id);
  }, [load]);
  const run = (p: Promise<unknown>) => {
    setError('');
    p.catch((e: Error) => setError(e.message)).finally(() => void load());
  };
  return (
    <main className="robots picker lab-home">
      <p className="name">
        <img src={logo} alt="" />
        BossingYourBot
      </p>
      <h1>Label a robot</h1>
      <ul className="lab-list">
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" disabled={p.status !== undefined} onClick={() => open(p.id)}>
              <b>{p.name}</b>
              {p.status?.line ?? (p.sent ? keepNote(p.sent) : 'No zip yet.')}
            </button>
            {(!p.status || p.status.failed) && (
              <button
                type="button"
                aria-label={`Delete ${p.name}`}
                onClick={() => {
                  if (
                    confirm(`Delete ${p.name}, its CAD and everything marked on it? This cannot be undone.`)
                  )
                    run(api(p.id, { method: 'DELETE' }));
                }}
              >
                Delete
              </button>
            )}
          </li>
        ))}
        {!list.length && <li className="hint">Robots you add show up here.</li>}
      </ul>
      <div className="picker-add">
        <label className="add-button">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2v20M2 12h20" />
          </svg>
          <b>Add a STEP file</b>
          <span>Then mark what moves, and send the team the zip it makes.</span>
          <input
            type="file"
            accept=".step,.stp,.glb"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) run(api(`?file=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }));
            }}
          />
        </label>
        {error && (
          <p className="notice notice-problem" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}

function App() {
  const [open, setOpen] = useState<{ id: string; parts: PartBox[]; labels: Labels }>();
  const [error, setError] = useState('');
  const show = (id: string) =>
    Promise.all(['parts.json', 'labels.json'].map((f) => api(`${id}/${f}`).then((r) => r.json()))).then(
      ([parts, labels]) => setOpen({ id, parts, labels: labels ?? blank(id) }),
      (e: Error) => setError(e.message),
    );
  if (open) return <Editor key={open.id} {...open} close={() => setOpen(undefined)} />;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <Projects open={(id) => void show(id)} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
