import { useEffect, useRef, useState } from 'react';
import { CadView } from './CadView';
import { useCarousel } from './carousel';
import { importRobot, removeRobot, usualAddress } from './importedRobots';
import { glbUrl, type SampleRobot } from './robots';
import type { Graphics } from './settings';
import { Specs } from './RobotSpecs';

/** The questions on it are in docs/REQUEST_FORM.md. */
const REQUEST_FORM =
  'https://docs.google.com/forms/d/e/1FAIpQLSfWrxjhaDLEODdjJ6Bbrwezm_HoSPl906-cLCGZR7yW_IxtYw/viewform';

/** Between the home page and the field: every robot in an endless loop, beside a big plus that adds your own. */
export function RobotPicker(props: {
  robots: SampleRobot[];
  onRobots: (change: (old: SampleRobot[]) => SampleRobot[]) => void;
  forMatch: boolean;
  graphics: Graphics;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  const [status, setStatus] = useState<{ text: string; bad?: boolean; added?: string }>();
  const list = useRef<HTMLUListElement>(null);
  const page = useRef<HTMLElement>(null);
  const bring = useCarousel(page, list);
  // a team's own robot is the one they came for
  const robots = [...props.robots.filter((r) => r.imported), ...props.robots.filter((r) => !r.imported)];
  const added = robots.findIndex((r) => r.id === status?.added);
  useEffect(() => {
    if (added >= 0) bring(added, robots.length);
    // only when one was added, not at every change of the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const add = async (file: File) => {
    setStatus({ text: 'Opening the robot…' });
    try {
      const r = await importRobot(file);
      props.onRobots((old) => [...old.filter((x) => x.id !== r.id), r]);
      setStatus({ text: `${r.name} is ready. Pick it to drive it.`, added: r.id });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : String(e), bad: true });
    }
  };
  const remove = async (r: SampleRobot) => {
    if (!confirm(`Remove ${r.name} from this computer? You need its zip to get it back.`)) return;
    try {
      await removeRobot(r);
      props.onRobots((old) => old.filter((x) => x.id !== r.id));
      setStatus({ text: `${r.name} was removed.` });
    } catch {
      setStatus({ text: `${r.name} could not be removed. Try again.`, bad: true });
    }
  };
  return (
    <section className="robots picker" aria-labelledby="picker-title" ref={page}>
      <button type="button" className="back" onClick={props.onBack}>
        Home
      </button>
      <h1 id="picker-title">{props.forMatch ? 'Pick your robot for the match' : 'Pick your robot'}</h1>
      <ul className="picker-list" ref={list}>
        {robots.map((r, i) => (
          <li key={r.id}>
            <div className="picker-cad">
              <CadView url={glbUrl(r)} name={r.name} graphics={props.graphics} spin />
            </div>
            <button
              type="button"
              className="card-button"
              onFocus={(e) => e.target.matches(':focus-visible') && bring(i, robots.length)}
              // one that only peeks in comes to the middle first
              onClick={() => bring(i, robots.length) || props.onPick(r.id)}
            >
              <b>{r.name}</b>
              {r.about}
              <Specs robot={r} />
            </button>
            {r.imported && (
              <button
                type="button"
                className="picker-remove"
                aria-label={`Remove ${r.name}`}
                onClick={() => void remove(r)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="picker-add">
        <label className="add-button">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2v20M2 12h20" />
          </svg>
          <b>Add your robot</b>
          <span>Pick the zip BossBotix sent your team.</span>
          <input
            type="file"
            accept=".zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // so the same file can be picked again
              if (file) void add(file);
            }}
          />
        </label>
        <p className={status?.bad ? 'notice notice-problem' : 'hint'} role="status">
          {status?.text}
        </p>
        <a className="main-button ask-button" href={REQUEST_FORM} target="_blank" rel="noreferrer">
          <b>No zip yet?</b>
          Send us your robot’s CAD and we make one for you, for free.
        </a>
        {!usualAddress && (
          <p className="hint">
            Another program is using BossingYourBot’s usual address, so robots you imported before are hidden.
            Close that program and restart the app to see them.
          </p>
        )}
      </div>
    </section>
  );
}
