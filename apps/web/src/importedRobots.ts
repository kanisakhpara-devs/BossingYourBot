// Robots someone imported, kept in this browser (or the installed app) with IndexedDB.
import { readPack, type RobotPack } from './robotPack';
import type { SampleRobot } from './robots';

const STORE = 'robots';
const PREFIX = 'imported:';

/** Storage goes by address; the app only leaves its usual one when another program has its port (desktop main.ts). */
export const usualAddress = ['47821', '47822', '5173', '8000'].includes(location.port);

const open = () =>
  new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open('bossingyourbot', 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error ?? new Error('storage'));
  });

async function use<T>(mode: IDBTransactionMode, go: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, fail) => {
      const t = db.transaction(STORE, mode);
      const r = go(t.objectStore(STORE));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => fail(t.error ?? new Error('storage'));
    });
  } finally {
    db.close();
  }
}

const entry = (id: string, { robot, glb, shell }: RobotPack): SampleRobot => ({
  id,
  name: robot.name,
  about: robot.notes || 'Imported robot.',
  dir: '',
  preload: robot.preload,
  imported: { robot, shell, glb: URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })) },
});

/** Every imported robot that this version can still read. The zips are kept, so an update reads them afresh. */
export async function importedRobots(): Promise<SampleRobot[]> {
  const ids = await use('readonly', (s) => s.getAllKeys());
  const zips = await use('readonly', (s) => s.getAll() as IDBRequest<Uint8Array[]>);
  return zips.flatMap((zip, i) => {
    try {
      return [entry(String(ids[i]), readPack(zip))];
    } catch {
      return [];
    }
  });
}

/** Checks a zip and keeps it. A robot with the same id is replaced: that is how a team gets a corrected one. */
export async function importRobot(file: Blob): Promise<SampleRobot> {
  const zip = new Uint8Array(await file.arrayBuffer());
  const pack = readPack(zip);
  const id = PREFIX + pack.robot.id;
  try {
    await use('readwrite', (s) => s.put(zip, id));
  } catch {
    throw new Error('The robot could not be saved on this computer. Free up some space, then try again.');
  }
  return entry(id, pack);
}

export async function removeRobot(r: SampleRobot) {
  await use('readwrite', (s) => s.delete(r.id));
  if (r.imported) URL.revokeObjectURL(r.imported.glb);
}
