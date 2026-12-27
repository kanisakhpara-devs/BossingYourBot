import { useEffect } from 'react';
import { CadView } from './CadView';
import { ConceptDialog } from './ConceptDialog';
import { RobotKitView } from './RobotKitView';
import { robots } from './robots';
import { robotLink, ROBOTS_LINK } from './route';
import { loadSettings, sawRobots } from './settings';

const conceptBots = robots.filter((r) => r.id.startsWith('concept-bot-'));

/** The concept bots a team can look at and build: a list, or one robot. */
export function RobotsPage({ id }: { id?: string }) {
  const { theme } = loadSettings();
  useEffect(sawRobots, []);
  const robot = conceptBots.find((r) => r.id === id);
  if (robot)
    return (
      <main className="robots robot-page" key={robot.id}>
        <ConceptDialog />
        <a className="back" href={ROBOTS_LINK}>
          All robots
        </a>
        <div className="robot-cad" style={{ background: theme.scene.background }}>
          <CadView url={`${robot.dir}robot.glb`} name={robot.name} theme={theme} turnable />
          <p className="hint">Drag to turn it, scroll to zoom, right-drag to move it.</p>
        </div>
        <h1>{robot.name}</h1>
        <p>{robot.about}</p>
        <RobotKitView dir={robot.dir} id={robot.id} />
      </main>
    );
  return (
    <main className="robots" style={{ background: theme.scene.background }}>
      <a className="back" href="#">
        Home
      </a>
      <h1>Robots to build</h1>
      <p>Three concept bots for BIOBUZZ. Pick one for its CAD, print files, parts list and cost.</p>
      <ul className="picker-list">
        {conceptBots.map((r) => (
          <li key={r.id}>
            <div className="picker-cad">
              <CadView url={`${r.dir}robot.glb`} name={r.name} theme={theme} />
            </div>
            <a className="card-button" href={robotLink(r.id)}>
              <b>{r.name}</b>
              {r.about}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
