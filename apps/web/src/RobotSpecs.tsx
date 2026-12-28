import type { SampleRobot } from './robots';
import { useSpecs } from './specs';

/** Spans, because it also sits inside buttons and links. */
export function Specs({ robot }: { robot: SampleRobot }) {
  return (
    <span className="specs">
      {useSpecs(robot)?.map(([value, label]) => (
        <span key={label}>
          <b>{value}</b> {label}
        </span>
      ))}
    </span>
  );
}
