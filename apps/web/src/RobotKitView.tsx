import { useEffect, useState, type ReactNode } from 'react';
import { kitCost, type RobotKit } from '@bossingyourbot/protocol';

const usd = (n: number, decimals = 2) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
const rupees = (n: number) =>
  // to the nearest hundred: the total is too rough for more
  (Math.round(n / 100) * 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
const day = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Everything a team needs to build one robot: cost, downloads and lists (build-robot-kit.ts writes them). */
export function RobotKitView({ dir, id }: { dir: string; id: string }) {
  const [kit, setKit] = useState<RobotKit>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    (async () => {
      const res = await fetch(`${dir}kit.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const k = (await res.json()) as RobotKit;
      if (current) setKit(k);
    })().catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [dir]);

  if (failed)
    return (
      <p role="alert">
        The parts list could not be loaded. Check that the window where you ran npm start is still open, then
        refresh this page.
      </p>
    );
  if (!kit) return <p role="status">Loading the parts list…</p>;

  const cost = kitCost(kit);
  const pieces = kit.prints.reduce((n, p) => n + p.count, 0);
  return (
    <>
      <section className="kit-cost" aria-labelledby="kit-cost">
        <h2 id="kit-cost">
          ~{usd(cost.total, 0)} (~{rupees(cost.total * kit.rupeesPerDollar)})
        </h2>
        <p>
          {usd(cost.read, 0)} is shop prices read on {day(kit.pricesRead)}. The other ~{usd(cost.guessed, 0)}{' '}
          is a guess, marked ~ below. Rupees are at {kit.rupeesPerDollar} to the dollar that day. Shipping,
          customs and tax come on top.
        </p>
        <div className="kit-downloads">
          <a href={`${dir}prints.zip`} download={`${id}-prints.zip`}>
            Print files (STL)
          </a>
          {kit.make.length > 0 && (
            <a href={`${dir}cut.zip`} download={`${id}-cut.zip`}>
              Cutting files (STEP, DXF)
            </a>
          )}
          <a href={`${dir}parts.csv`} download={`${id}-parts.csv`}>
            Parts list (CSV)
          </a>
          <a href={`${dir}robot.glb`} download={`${id}.glb`}>
            3D model (GLB)
          </a>
        </div>
      </section>

      <section aria-labelledby="kit-problems">
        <h2 id="kit-problems">Before you spend money</h2>
        <ul className="kit-problems">
          <li>Have someone who builds robots check it first.</li>
          {kit.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>

      <Table
        id="kit-print"
        title={`Print: ${pieces} pieces`}
        head={['Part', 'How many', 'Material', 'Walls', 'Infill', 'Size (mm)']}
        rows={kit.prints.map((p) => [
          p.name,
          p.count,
          p.material,
          p.walls,
          `${p.infill}%`,
          <>
            {p.size.join(' × ')}
            {Math.max(...p.size) > 250 && <small>Check it fits your printer</small>}
          </>,
        ])}
      />
      <Table
        id="kit-buy"
        title="Buy"
        head={['Part', 'How many', 'Each', 'Total']}
        rows={kit.buy.map((b) => [
          <>
            {b.url ? (
              <a href={b.url} target="_blank" rel="noreferrer">
                {b.name}
              </a>
            ) : (
              b.name
            )}
            {b.note && <small>{b.note}</small>}
          </>,
          b.count,
          `${b.guess ? '~' : ''}${usd(b.price)}`,
          <>
            {b.guess && '~'}
            {usd(b.count * b.price)}
            {b.guess && <small>guess</small>}
          </>,
        ])}
      />
      {kit.make.length > 0 && (
        <Table
          id="kit-make"
          title="Have cut or machined"
          head={['Part', 'How many', 'Material', 'How', 'Total']}
          rows={kit.make.map((m) => [
            m.name,
            m.count,
            m.material,
            m.by,
            <>
              ~{usd(m.price, 0)}
              <small>guess</small>
            </>,
          ])}
        />
      )}
    </>
  );
}

function Table(props: { id: string; title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <section aria-labelledby={props.id}>
      <h2 id={props.id}>{props.title}</h2>
      <div className="kit-table">
        <table>
          <thead>
            <tr>
              {props.head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((cells, i) => (
              <tr key={i}>
                {cells.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
