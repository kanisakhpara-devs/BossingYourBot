import type { UpdateStatus } from '@bossingyourbot/protocol';
import { robots } from './robots';
import { Update } from './update';

/** The start panel. It sits where the controls appear once you drive, with the real field above it. */
export function Home(props: {
  robot: string;
  onRobot: (id: string) => void;
  /** A match was left running: it waits, paused. */
  matchRunning: boolean;
  onDrive: () => void;
  /** Absent until a match can start. */
  onMatch?: () => void;
  update?: UpdateStatus;
}) {
  return (
    <footer className="deck home">
      <section aria-labelledby="home-robot">
        <h2 id="home-robot">Pick a robot</h2>
        <div className="home-robots">
          {robots.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r.id === props.robot}
              onClick={() => r.id !== props.robot && props.onRobot(r.id)}
            >
              <b>{r.name}</b>
              {r.about}
            </button>
          ))}
        </div>
      </section>
      <section className="home-go" aria-label="Start">
        <button type="button" className="home-drive" onClick={props.onDrive}>
          {props.matchRunning ? 'Back to the match' : 'Drive'}
        </button>
        {!props.matchRunning && (
          <button type="button" className="home-match" disabled={!props.onMatch} onClick={props.onMatch}>
            Play a match
          </button>
        )}
        {props.update && <Update status={props.update} />}
      </section>
    </footer>
  );
}
