import type { ReactNode } from 'react';
import { CadView } from './CadView';
import { glbUrl, type SampleRobot } from './robots';
import { ROBOTS_LINK } from './route';
import { seenRobots, type Graphics } from './settings';
import { Specs } from './RobotSpecs';

/** The robot that was driven last, on the showroom floor, over the three ways in. */
export function Home(props: {
  robot: SampleRobot;
  graphics: Graphics;
  /** A polished floor: for dark themes, as reflected light does not show on a light page. */
  floor: boolean;
  version?: string;
  /** A match was left running: it waits, paused. */
  matchRunning: boolean;
  onDrive: () => void;
  onMatch: () => void;
  /** The Settings button. */
  children: ReactNode;
}) {
  return (
    <section className="home stage" aria-labelledby="home-title">
      <div className="home-robot">
        <CadView
          key={props.robot.id}
          url={glbUrl(props.robot)}
          name={props.robot.name}
          graphics={props.graphics}
          floor={props.floor}
          spin
          turnable
        />
      </div>
      <header className="home-top">
        <h1 id="home-title" className="name">
          <img src="bossbotix.svg" alt="" />
          BossingYourBot
        </h1>
        <p>Practice BIOBUZZ without a field</p>
        {props.children}
      </header>
      <div className="home-bot">
        <h2>{props.robot.name}</h2>
        <p>{props.robot.about}</p>
        <Specs robot={props.robot} />
      </div>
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
              <b>
                Robots to build
                {/* until they have been there */}
                {!seenRobots() && <span className="new-here">New</span>}
              </b>
              CAD, print files, parts and cost
            </a>
          </>
        )}
        <p className="home-team">
          Made by BossBotix, FTC 33829
          {props.version && <span>Version {props.version}</span>}
        </p>
      </nav>
    </section>
  );
}
