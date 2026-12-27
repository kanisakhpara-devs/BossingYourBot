// Writes what a team needs to build a concept bot, from its exported CAD meshes (docs/samples/README.md), how each part is
// made (made.json beside them, taken from the design's own notes) and what to buy (robot-kits.ts):
//   kit.json     everything the robot's page shows
//   prints.zip   an STL for each printed part, in mm, with a read-me
//   cut.zip      the workshop's files from the cut folder beside bot.json, with a read-me; only if a workshop is needed
//   parts.csv    the same lists for a spreadsheet
// Usage: tsx --conditions=source scripts/build-robot-kit.ts <bot.json> <outDir>; the last folder of outDir names the bot
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { strToU8, zipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { kitCost, type RobotKit } from '@bossingyourbot/protocol';
import { KITS, PRICES_READ, PROBLEMS, RUPEES_PER_DOLLAR } from './robot-kits.js';

const [input, outDir] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: build-robot-kit <bot.json> <outDir>');
const bot = basename(outDir);
const shopping = KITS[bot];
const problems = PROBLEMS[bot];
if (!shopping || !problems) throw new Error(`no shopping list for ${bot}`);

interface Built {
  bodies: {
    id: string;
    path: string[];
    file?: string;
    original?: string;
    shape: string;
    material: string;
    grams: number;
  }[];
  shapes: Record<string, { positions: string; indices: string }>;
}
type Made = Record<string, { by: string; walls?: number; infill?: number }>;
const built = JSON.parse(await readFile(input, 'utf8')) as Built;
// parts too big for most printers, drawn again as pieces that are glued together
const splitFile = join(dirname(input), 'split.json');
if (existsSync(splitFile)) {
  const split = JSON.parse(await readFile(splitFile, 'utf8')) as Built;
  const whole = new Set(split.bodies.map((b) => b.file));
  built.bodies = [...built.bodies.filter((b) => !whole.has(b.file)), ...split.bodies];
  Object.assign(built.shapes, split.shapes);
}
const made = JSON.parse(await readFile(join(dirname(input), 'made.json'), 'utf8')) as Made;

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64')).buffer;

/** A binary STL sitting on the print bed in the middle of it. Throws if the surface has a hole. */
function stl(shape: { positions: string; indices: string }, name: string) {
  const p = new Float32Array(bytes(shape.positions));
  const index = new Uint32Array(bytes(shape.indices));
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  p.forEach((v, i) => {
    lo[i % 3] = Math.min(lo[i % 3]!, v);
    hi[i % 3] = Math.max(hi[i % 3]!, v);
  });
  const shift = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, lo[2]!];

  // CAD faces do not share vertices, so corners are matched by place. Every edge must be used once in each direction.
  const corners = new Map<string, number>();
  const corner = (i: number) => {
    const key = [0, 1, 2].map((a) => Math.round(p[3 * i + a]! * 1e4)).join();
    if (!corners.has(key)) corners.set(key, corners.size);
    return corners.get(key)!;
  };
  const edges = new Map<string, number>();
  const out = new DataView(new ArrayBuffer(84 + (index.length / 3) * 50));
  out.setUint32(80, index.length / 3, true);
  for (let t = 0; t < index.length / 3; t++) {
    const tri = [index[3 * t]!, index[3 * t + 1]!, index[3 * t + 2]!];
    const ids = tri.map(corner);
    ids.forEach((a, k) => {
      const b = ids[(k + 1) % 3]!;
      const key = `${Math.min(a, b)} ${Math.max(a, b)}`;
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    });
    // the normal stays zero: slicers work it out from the corner order
    tri.forEach((i, k) => {
      for (let a = 0; a < 3; a++)
        out.setFloat32(84 + 50 * t + 12 + 12 * k + 4 * a, p[3 * i + a]! - shift[a]!, true);
    });
  }
  if ([...edges.values()].some((n) => n !== 0)) throw new Error(`${name}: its mesh is not closed`);
  const size = hi.map((h, a) => Math.round(h - lo[a]!)) as [number, number, number];
  return { data: new Uint8Array(out.buffer), size };
}

/** Rough US prices of a workshop job, for all copies. A guess: nobody has quoted for these parts. */
function workshop(by: string, count: number, grams: number) {
  const [first, more] = by.startsWith('laser') ? [15, 8] : [50, 12];
  return Math.round((first + more * (count - 1) + (grams / 1000) * 25) / 5) * 5;
}

const groups = new Map<string, Built['bodies']>();
for (const b of built.bodies) {
  const file = b.file ?? b.original;
  const how = file && made[file];
  if (!how) continue; // bought
  // one STL per shape, but one line per workshop part
  const key = how.by === 'print' ? b.shape : `${file} ${b.material}`;
  groups.set(key, [...(groups.get(key) ?? []), b]);
}

const files: Record<string, Uint8Array> = {};
const prints: RobotKit['prints'] = [];
const make: RobotKit['make'] = [];
const names = [...groups.values()].map((g) => g[0]!.path.at(-1)!);
for (const group of groups.values()) {
  const first = group[0]!;
  const how = made[(first.file ?? first.original)!]!;
  const part = first.path.at(-1)!;
  const count = group.length;
  if (how.by !== 'print') {
    const grams = group.reduce((t, b) => t + b.grams, 0);
    make.push({
      name: part,
      count,
      material: first.material,
      by: how.by,
      price: workshop(how.by, count, grams),
    });
    continue;
  }
  // parts that share a name (left and right, or different sizes) also carry the CAD's name for the first of them
  const place = first.id
    .replace(/^main\.asm#/, '')
    .replace(/\[\d+\]$/, '')
    .replace(/[._]/g, ' ');
  const name = names.filter((n) => n === part).length > 1 ? `${part} (${place})` : part;
  const file = `${count}x ${name}, ${first.material}.stl`;
  if (files[file]) throw new Error(`two parts would be called ${file}`);
  const { data, size } = stl(built.shapes[first.shape]!, name);
  files[file] = data;
  prints.push({
    name,
    count,
    material: first.material,
    walls: how.walls!,
    infill: how.infill!,
    grams: Math.round(first.grams * 10) / 10,
    size,
    file,
  });
}
prints.sort((a, b) => a.name.localeCompare(b.name));
make.sort((a, b) => a.name.localeCompare(b.name));

const SPOOL: Record<string, [name: string, price: number]> = {
  PETG: ['PETG filament, 1 kg', 25],
  'TPU 85A': ['TPU 85A filament, 1 kg', 45],
  'TPU 95A': ['TPU 95A filament, 1 kg', 35],
  PA12: ['Nylon (PA12) filament, 1 kg', 60],
};
const filament = [...new Set(prints.map((p) => p.material))].map((m): RobotKit['buy'][number] => {
  const spool = SPOOL[m];
  if (!spool) throw new Error(`no filament price for ${m}`);
  const grams = prints.filter((p) => p.material === m).reduce((t, p) => t + p.count * p.grams, 0);
  return {
    name: spool[0],
    count: Math.ceil(grams / 1000),
    price: spool[1],
    note: `${Math.round(grams)} g if printed solid, without supports`,
    guess: true,
  };
});

const kit: RobotKit = {
  pricesRead: PRICES_READ,
  rupeesPerDollar: RUPEES_PER_DOLLAR,
  problems,
  prints,
  buy: [...shopping, ...filament],
  make,
};
const cost = kitCost(kit);
const usd = (n: number) => n.toFixed(2);

const row = (...cells: (string | number | undefined)[]) =>
  cells.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(',');
// in the Price column, because a ~ in the amounts would stop a spreadsheet adding them up
const GUESS = '~ guess';
const GUESS_IN_TOTAL = '~ partly guessed';
const csv = [
  row('List', 'Part', 'How many', 'USD each', 'USD total', 'Price', 'Material', 'Notes', 'Link'),
  ...kit.buy.map((b) =>
    row(
      'Buy',
      b.name,
      b.count,
      usd(b.price),
      usd(b.count * b.price),
      b.guess ? GUESS : `read ${PRICES_READ}`,
      '',
      b.note,
      b.url,
    ),
  ),
  ...make.map((m) => row('Workshop', m.name, m.count, '', usd(m.price), GUESS, m.material, m.by)),
  ...prints.map((p) =>
    row(
      'Print',
      p.name,
      p.count,
      '',
      '',
      '',
      p.material,
      `${p.walls} walls, ${p.infill}% infill, ${p.size.join(' x ')} mm`,
    ),
  ),
  row('Total', 'Before shipping, customs and tax', '', '', usd(cost.total), GUESS_IN_TOTAL),
  row(
    'Total in rupees',
    `At ${RUPEES_PER_DOLLAR} rupees to the dollar on ${PRICES_READ}`,
    '',
    '',
    Math.round(cost.total * RUPEES_PER_DOLLAR),
    GUESS_IN_TOTAL,
  ),
];

files['READ ME FIRST.txt'] = strToU8(
  [
    `${bot}: parts to print`,
    '',
    'This robot is only a concept and nobody has built it. Have someone who builds robots check the design',
    'before you spend money, and wear safety glasses around the flywheel.',
    '',
    'Files are in millimetres. The number at the start of each name is how many to print.',
    'Parts lie the way the CAD drew them, so turn each one to its best side in your slicer and add supports where needed.',
    '',
    ...prints.map(
      (p) =>
        `${p.file}\r\n    ${p.walls} walls, ${p.infill}% infill, ${p.size.join(' x ')} mm, up to ${p.grams} g each`,
    ),
    '',
    'Before you start:',
    ...problems.map((p) => `- ${p}`),
    '',
  ].join('\r\n'),
);

if (make.length > 0) {
  const dir = join(dirname(input), 'cut');
  const cut: Record<string, Uint8Array> = {};
  for (const f of await readdir(dir)) cut[f] = await readFile(join(dir, f));
  // each name starts with how many to make: together they must be every workshop part of the robot
  for (const m of make) {
    const found = Object.keys(cut)
      .map((f) => /^(\d+)x (.+?)(?: \([^)]*\))?, ([^,]+)\.step$/.exec(f))
      .filter((r) => r?.[2] === m.name && r[3] === m.material)
      .reduce((n, r) => n + Number(r![1]), 0);
    if (found !== m.count) throw new Error(`${m.name}: ${found} in the STEP files, ${m.count} in the robot`);
  }
  cut['READ ME FIRST.txt'] = strToU8(
    [
      `${bot}: parts for a workshop`,
      '',
      'This robot is only a concept and nobody has built it. Have someone qualified check the design and these files',
      'before any metal is cut.',
      '',
      'Files are in millimetres. The number at the start of each name is how many to make.',
      '- STEP is the whole part. Every part has one.',
      '- DXF is the flat outline for a laser or waterjet. Its name gives the sheet thickness and material.',
      '- A part with no DXF has a bend, a pocket or a flange, or is machined. Send its STEP, even if the list below says laser.',
      '- Where the STEP has softened edges, the DXF leaves them out. File them after cutting: about 0.5 mm.',
      '- A DXF layer called ENGRAVE is only lettering. Tell the shop not to cut through it.',
      '- Some inside corners are drawn sharp. A round cutter leaves a radius, so ask the shop if it still fits.',
      '- The files give no tolerances. Agree the fits for bearings, shafts and gears with the shop.',
      '',
      ...make.map((m) => `${m.count}x ${m.name}, ${m.material}: ${m.by}`),
      '',
      'Before you start:',
      ...problems.map((p) => `- ${p}`),
      '',
    ].join('\r\n'),
  );
  await writeFile(join(outDir, 'cut.zip'), zipSync(cut, { level: 9, mtime: new Date(2026, 0, 1) }));
}
await writeFile(join(outDir, 'kit.json'), `${JSON.stringify(kit, null, 1)}\n`);
// a fixed date, so the same CAD always gives the same file
await writeFile(join(outDir, 'prints.zip'), zipSync(files, { level: 9, mtime: new Date(2026, 0, 1) }));
await writeFile(join(outDir, 'parts.csv'), `\uFEFF${csv.join('\r\n')}\r\n`); // the mark makes Excel read it as UTF-8
console.log(
  `${bot}: ${prints.length} shapes to print, ${kit.buy.length} lines to buy, ${make.length} parts for a workshop,`,
  `$${usd(cost.read)} read + $${usd(cost.guessed)} guessed`,
);
