import { useId, type ReactNode } from 'react';
import { motors, servos } from '@bossingyourbot/parts-library';
import type { Direction, Drive } from '../../../packages/cad-import/src/label';

export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="lab-field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

export function Text(props: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={props.label}>
      {(id) => <input id={id} value={props.value} onChange={(e) => props.onChange(e.target.value)} />}
    </Field>
  );
}

/** `scale`: what is stored × scale = what is typed, so metres can be typed as mm. */
export function Num(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  scale?: number;
  step?: number;
  min?: number;
}) {
  const k = props.scale ?? 1;
  return (
    <Field label={props.label}>
      {(id) => (
        <input
          id={id}
          type="number"
          step={props.step ?? 'any'}
          min={props.min}
          defaultValue={Number((props.value * k).toFixed(4))}
          // a new value from elsewhere (a button) must show; typing must not be rounded under the cursor
          key={document.activeElement?.id === id ? 'typing' : props.value}
          onChange={(e) => {
            if (Number.isFinite(e.target.valueAsNumber)) props.onChange(e.target.valueAsNumber / k);
          }}
        />
      )}
    </Field>
  );
}

export function Pick<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <Field label={props.label}>
      {(id) => (
        <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
          {props.options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Check(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="lab-check">
      <input type="checkbox" checked={props.value} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  );
}

const MOTORS = motors.map((m) => [m.id, m.name] as const);
const SERVOS = servos.map((m) => [m.id, m.name] as const);

export function DriveFields(props: {
  drive: Drive;
  kind: 'motor' | 'servo' | 'both';
  onChange: (d: Drive) => void;
}) {
  const { drive, onChange, kind } = props;
  const set = (d: Partial<Drive>) => onChange({ ...drive, ...d });
  return (
    <>
      <Pick
        label="Motor or servo (guessed from the CAD, so check it)"
        value={drive.model}
        options={kind === 'motor' ? MOTORS : kind === 'servo' ? SERVOS : [...MOTORS, ...SERVOS]}
        onChange={(model) => set({ model })}
      />
      <Text label="Name in their code" value={drive.hwName} onChange={(hwName) => set({ hwName })} />
      <Num
        label="Motor turns for one turn of this"
        value={drive.ratio}
        onChange={(ratio) => set({ ratio })}
        min={0}
      />
      <Check
        label="Their code reverses it"
        value={drive.reversed}
        onChange={(reversed) => set({ reversed })}
      />
    </>
  );
}

const ALONG = [
  ['up', 'Up'],
  ['front', 'Forward'],
  ['left', 'Left'],
] as const;
export function DirectionFields(props: {
  label: string;
  value: Direction;
  onChange: (d: Direction) => void;
}) {
  return (
    <>
      <Pick
        label={props.label}
        value={props.value.along}
        options={ALONG}
        onChange={(along) => props.onChange({ ...props.value, along })}
      />
      <Num
        label={props.value.along === 'up' ? 'Leaning forward (°)' : 'Leaning up (°)'}
        value={props.value.tilt}
        onChange={(tilt) => props.onChange({ ...props.value, tilt })}
      />
    </>
  );
}
