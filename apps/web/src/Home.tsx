import type { ReactNode } from 'react';
import { CadView } from './CadView';
import type { SampleRobot } from './robots';
import { ROBOTS_LINK } from './route';
import { seenRobots, type Graphics } from './settings';
import type { Theme } from './theme/themes';

/** The robot that was driven last, slowly turning, beside the three ways in. */
export function Home(props: {
  robot: SampleRobot;
  theme: Theme;
  graphics: Graphics;
  version?: string;
  /** A match was left running: it waits, paused. */
  matchRunning: boolean;
  onDrive: () => void;
  onMatch: () => void;
  /** The Display button. */
  children: ReactNode;
}) {
  return (
    <section
      className="home"
      aria-labelledby="home-title"
      style={{ background: props.theme.scene.background }} // the robot stands on the page, not in a box
    >
      <div className="home-robot">
        <CadView
          key={props.robot.id}
          url={`${props.robot.dir}robot.glb`}
          name={props.robot.name}
          theme={props.theme}
          graphics={props.graphics}
          spin
          turnable
        />
      </div>
      <div className="home-display">{props.children}</div>
      <h1 id="home-title" className="name">
        Bossing
        <br />
        YourBot
      </h1>
      <p className="home-about">Practice BIOBUZZ without a field.</p>
      <nav className="home-ways" aria-label="Start">
        <button type="button" className="main-button" onClick={props.onDrive}>
          <b>{props.matchRunning ? 'Back to the match' : 'Drive'}</b>
          {props.matchRunning ? 'It is paused where you left it' : 'Practice with no clock'}
        </button>
        {/* another match, or the robots page closing the field, would end the one that is waiting */}
        {!props.matchRunning && (
          <>
            <button type="button" onClick={props.onMatch}>
              <b>Play a match</b>
              With the clock and the score
            </button>
            <a href={ROBOTS_LINK}>
              <b>Robots to build</b>
              CAD, print files, parts and cost
              {!seenRobots() && <span className="new-here">New: bots you can build</span>}
            </a>
          </>
        )}
      </nav>
      <p className="home-team">
        <img src="bossbotix.png" alt="" />
        <span>
          <b>Made by BossBotix</b>
          <br />
          FTC 33829.{props.version && ` Version ${props.version}.`}
        </span>
      </p>
    </section>
  );
}
