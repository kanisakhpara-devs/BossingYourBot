import { CadView } from './CadView';
import { robots } from './robots';
import type { Graphics } from './settings';
import type { Theme } from './theme/themes';

/** Between the home page and the field: every robot, slowly turning, over the button that drives it. */
export function RobotPicker(props: {
  forMatch: boolean;
  theme: Theme;
  graphics: Graphics;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <section
      className="robots picker"
      aria-labelledby="picker-title"
      style={{ background: props.theme.scene.background }} // the robots stand on the page, not in boxes
    >
      <button type="button" className="back" onClick={props.onBack}>
        Home
      </button>
      <h1 id="picker-title">{props.forMatch ? 'Pick your robot for the match' : 'Pick your robot'}</h1>
      <ul className="picker-list">
        {robots.map((r) => (
          <li key={r.id}>
            <div className="picker-cad">
              <CadView
                url={`${r.dir}robot.glb`}
                name={r.name}
                theme={props.theme}
                graphics={props.graphics}
                spin
              />
            </div>
            <button type="button" className="card-button" onClick={() => props.onPick(r.id)}>
              <b>{r.name}</b>
              {r.about}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
