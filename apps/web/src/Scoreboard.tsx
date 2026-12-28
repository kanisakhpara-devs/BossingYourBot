import {
  LAST_MINUTE,
  POLLINATOR,
  type Alliance,
  type AllianceScore,
  type MatchState,
} from '@bossingyourbot/physics';

/** The FIELD timer: m:ss, rounded up like a countdown. */
const timer = (s: number) => {
  const whole = Math.ceil(s - 1e-6);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

function headline({ period, clock }: MatchState): string {
  if (period === 'auto') return 'Auto';
  if (period === 'transition') return 'Get ready for TeleOp';
  if (period === 'settling') return 'Waiting for everything to stop';
  if (period === 'final') return 'Final score';
  return clock <= 20 ? 'Last 20 seconds' : clock <= LAST_MINUTE ? 'FLOWERS are open' : 'TeleOp';
}

const ROWS: [keyof AllianceScore, string][] = [
  ['leave', 'Left the wall in auto'],
  ['autoPark', 'Parked in auto'],
  ['teleopPark', 'Parked at the end'],
  ['hiveTips', 'HIVE tips'],
  ['cell', 'Left in the CELL'],
  ['flowerBottom', 'Bottom NECTAR in a FLOWER'],
  ['flowerOwned', 'Owned FLOWERS'],
  ['garden', 'GARDEN'],
];

function Side({ alliance, score }: { alliance: Alliance; score: AllianceScore }) {
  return (
    <div className={`side side-${alliance}`}>
      <span className="side-name">{alliance === 'red' ? 'Red' : 'Blue'}</span>
      <output aria-live="off">{score.total}</output>
    </div>
  );
}

export function Scoreboard({
  match,
  problems,
  placing,
  stuck,
  code,
  onStart,
  onLeave,
  onPlace,
  onPlaced,
}: {
  match?: MatchState;
  /** Why the chosen start position is not legal (G304). */
  problems: string[];
  placing: boolean;
  /** The robot overlaps something there, so not even practice can start. */
  stuck: boolean;
  /** A team's own auto is picked for the match; arming: it is getting ready, so the match waits. */
  code?: 'auto' | 'arming';
  onStart: () => void;
  onLeave: () => void;
  onPlace: () => void;
  onPlaced: () => void;
}) {
  if (!match)
    return (
      <section className="score" aria-label="Match">
        <div className="score-strip">
          <button type="button" onClick={placing ? onPlaced : onPlace} disabled={placing && stuck}>
            {placing ? 'Done' : 'Move start position'}
          </button>
          <button
            type="button"
            className="main-button"
            onClick={onStart}
            disabled={problems.length > 0 || code === 'arming'}
          >
            {code === 'arming' ? 'Getting your auto ready' : 'Start match'} <kbd className="key">M</kbd>
          </button>
        </div>
        {(placing || problems.length > 0) && (
          <div className="score-more">
            {placing && <p>Drag the robot to where it should start. Q and E turn it.</p>}
            <div role="status">
              {problems.length ? (
                problems.map((p) => (
                  <p key={p} className="illegal">
                    {p}
                  </p>
                ))
              ) : (
                <p className="legal">This is a legal start.</p>
              )}
            </div>
          </div>
        )}
      </section>
    );
  const { red, blue } = match.score;
  const next = POLLINATOR.find((n) => red.tips < n);
  return (
    <section className="score" aria-label="Match">
      <div className="score-strip">
        <Side alliance="red" score={red} />
        <div className="timer">
          <output aria-live="off">{timer(match.clock)}</output>
          <p role="status">{headline(match)}</p>
        </div>
        <Side alliance="blue" score={blue} />
        {match.period !== 'final' && (
          <button type="button" className="stop-match" onClick={onLeave}>
            Stop match <kbd className="key">M</kbd>
          </button>
        )}
      </div>
      {match.period === 'auto' && !code && (
        <p className="score-more score-tip">Drive it yourself, or run your own auto with Team code.</p>
      )}
      {match.period === 'final' && (
        <div className="score-more score-final">
          <table>
            <thead>
              <tr>
                <th scope="col">Points</th>
                <th scope="col">Red</th>
                <th scope="col">Blue</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([key, label]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{red[key]}</td>
                  <td>{blue[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            Red tipped its HIVE {red.tips} {red.tips === 1 ? 'time' : 'times'}.{' '}
            {next
              ? `${next} tips earn ${next === POLLINATOR[0] ? 'a' : 'another'} ranking point.`
              : 'That earns both POLLINATOR ranking points.'}
          </p>
          <div className="score-actions">
            <button type="button" className="main-button" onClick={onStart}>
              Play again <kbd className="key">M</kbd>
            </button>
            <button type="button" onClick={onLeave}>
              Back to practice
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
