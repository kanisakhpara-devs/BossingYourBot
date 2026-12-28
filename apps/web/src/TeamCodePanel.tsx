import { useState } from 'react';
import type { DesktopBridge, OpModeInfo, Robot, TeamCodeState } from '@bossingyourbot/protocol';
import type { HardwareMatch, HardwareUse } from '@bossingyourbot/physics';
import { teamCode, useCodeLog, useTeamCode, useTelemetry, type TeamCodeChoice } from './teamCode';

const desktop = (globalThis as { desktop?: DesktopBridge }).desktop;
const folderName = (path: string) => path.split(/[/\\]/).filter(Boolean).at(-1) ?? path;

/** The team's own code: pick the project, then Init, Start and Stop like on the Driver Station. */
export function TeamCodePanel(props: {
  choice: TeamCodeChoice;
  onChoice: (c: TeamCodeChoice) => void;
  robot?: Robot;
  uses: HardwareUse[];
  names: HardwareMatch;
  onNames: (m: HardwareMatch) => void;
  /** A match decides by itself what runs. */
  inMatch: boolean;
}) {
  const code = useTeamCode();
  const { choice } = props;
  const [changing, setChanging] = useState(false);
  const open = (path: string) => {
    setChanging(false);
    props.onChoice(path === choice.path ? choice : { path });
    teamCode.open(path);
  };
  return (
    <section className="panel hud-drive team" aria-label="Team code">
      <h2>
        {code.path ? folderName(code.path) : 'Team code'}
        {code.project !== 'closed' && !changing && code.running === 'no' && (
          <button type="button" onClick={() => setChanging(true)}>
            Change
          </button>
        )}
      </h2>
      {code.project === 'closed' || changing ? (
        <OpenProject
          path={choice.path}
          onOpen={open}
          onCancel={changing ? () => setChanging(false) : undefined}
        />
      ) : code.project === 'busy' ? (
        <div role="status">
          <span className="loading-line" />
          <p className="hint">{code.step}…</p>
        </div>
      ) : code.project === 'broken' ? (
        <Broken code={code} onRetry={() => open(code.path!)} />
      ) : (
        <>
          <OpModes code={code} {...props} />
          {/* the names of the last OpMode, so none before the first */}
          {code.opMode && <Names {...props} />}
          {props.robot?.mechanisms.some((m) => m.type === 'drivetrain' && m.kind === 'swerve') && (
            <p className="hint">
              This robot steers each wheel, so code for mecanum or tank wheels cannot drive it.
            </p>
          )}
          <Output />
        </>
      )}
    </section>
  );
}

function OpenProject(props: { path?: string; onOpen: (path: string) => void; onCancel?: () => void }) {
  const [path, setPath] = useState(props.path ?? '');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (path.trim()) props.onOpen(path.trim().replace(/^"|"$/g, ''));
      }}
    >
      <p>
        Run your own Java autos and TeleOps on this robot. Pick your FTC project, the folder you open in
        Android Studio.
      </p>
      <input
        aria-label="Project folder"
        placeholder="C:\Users\you\StudioProjects\FtcRobotController"
        value={path}
        spellCheck={false}
        onChange={(e) => setPath(e.target.value)}
      />
      <div className="team-row">
        <button className="main-button">Open</button>
        {desktop && (
          <button
            type="button"
            onClick={() => void desktop.pickFolder().then((p) => p && (setPath(p), props.onOpen(p)))}
          >
            Browse
          </button>
        )}
        {props.onCancel && (
          <button type="button" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
      <p className="hint">
        Its code runs on this computer with full access to it, like in Android Studio. Only open code you
        trust.
      </p>
    </form>
  );
}

function Broken({ code, onRetry }: { code: TeamCodeState; onRetry: () => void }) {
  return (
    <div role="alert">
      <p>{code.trouble ?? 'Your code does not compile. It tries again when you save a change.'}</p>
      {code.problems.length > 0 && (
        <ul className="team-problems">
          {code.problems.map((p, i) => (
            <li key={i}>
              <b>
                {p.file.split('/').at(-1)}, line {p.line}
              </b>
              {p.message}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

const STATE = {
  no: '',
  init: 'Getting ready',
  waiting: 'Ready to start',
  running: 'Running',
  stopping: 'Stopping',
};

function OpModes(props: {
  code: TeamCodeState;
  choice: TeamCodeChoice;
  onChoice: (c: TeamCodeChoice) => void;
  inMatch: boolean;
}) {
  const { code, choice, onChoice, inMatch } = props;
  const now = code.opModes.find((o) => o.id === code.opMode);
  if (!code.opModes.length)
    return (
      <p>
        There is no OpMode in this project. One needs @TeleOp or @Autonomous above its class, and no
        @Disabled.
      </p>
    );
  if (code.running !== 'no')
    return (
      <div className="team-now">
        <p role="status">
          <b>{now?.name}</b>
          {STATE[code.running]}
        </p>
        {!inMatch && code.running !== 'running' && code.running !== 'stopping' && (
          <button
            type="button"
            className="main-button"
            disabled={code.running === 'init'}
            onClick={teamCode.start}
          >
            Start
          </button>
        )}
        <button type="button" disabled={code.running === 'stopping'} onClick={teamCode.stop}>
          Stop
        </button>
      </div>
    );
  const row = (key: 'auto' | 'teleop', label: string, list: OpModeInfo[]) => {
    const id = list.some((o) => o.id === choice[key]) ? choice[key]! : '';
    const pick = (v: string) => {
      const next = code.opModes.find((o) => o.id === v)?.next;
      // an auto can say which TeleOp comes after it
      const after = next && code.opModes.find((o) => !o.auto && o.name === next)?.id;
      onChoice({ ...choice, [key]: v || undefined, ...(after && { teleop: after }) });
    };
    return (
      <div className="team-row">
        <label>
          {label}
          <select value={id} onChange={(e) => (pick(e.target.value), e.target.blur())}>
            <option value="">{list.length ? 'None' : 'None in this project'}</option>
            {list.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!id || inMatch}
          onClick={(e) => (e.currentTarget.blur(), teamCode.init(id))}
        >
          Init
        </button>
      </div>
    );
  };
  return (
    <>
      {row(
        'auto',
        'Auto',
        code.opModes.filter((o) => o.auto),
      )}
      {row(
        'teleop',
        'TeleOp',
        code.opModes.filter((o) => !o.auto),
      )}
      {code.crash ? (
        <p className="notice notice-problem team-crash" role="alert">
          {now?.name} stopped. {code.crash}
        </p>
      ) : (
        <p className="hint">Init one to try it. A match runs both by itself.</p>
      )}
    </>
  );
}

/** Which motor of this robot each name in the code moves. The code was written for another one, maybe. */
function Names({
  uses,
  robot,
  names,
  onNames,
}: {
  uses: HardwareUse[];
  robot?: Robot;
  names: HardwareMatch;
  onNames: (m: HardwareMatch) => void;
}) {
  if (!uses.length || !robot) return null;
  const lost = uses.filter((u) => !u.to.length).length;
  return (
    <details className="team-names">
      <summary>
        Motors and servos
        {lost > 0 && (
          <span>
            {lost} {lost === 1 ? 'does' : 'do'} nothing here
          </span>
        )}
      </summary>
      {uses.map((u) => {
        const own = robot.actuators.filter((a) => a.kind === u.kind);
        const id = own.find((a) => a.hwName === u.to[0])?.id ?? '';
        return (
          <label key={u.name}>
            {u.name}
            <select
              value={u.to.length > 1 ? 'both' : id}
              onChange={(e) => {
                onNames({ ...names, [u.name]: e.target.value ? [e.target.value] : [] });
                e.target.blur();
              }}
            >
              <option value="">Nothing on this robot</option>
              {u.to.length > 1 && <option value="both">{u.to.join(' and ')}</option>}
              {own.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.hwName}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      {Object.keys(names).length > 0 && (
        <button type="button" onClick={() => onNames({})}>
          Match them by name again
        </button>
      )}
    </details>
  );
}

function Output() {
  const telemetry = useTelemetry();
  const log = useCodeLog();
  if (!telemetry.length && !log.length) return null;
  return (
    <div className="team-output" tabIndex={0} role="region" aria-label="Telemetry and messages">
      {telemetry.length > 0 && <pre>{telemetry.join('\n')}</pre>}
      {log.length > 0 && <pre className="hint">{log.join('\n')}</pre>}
    </div>
  );
}
