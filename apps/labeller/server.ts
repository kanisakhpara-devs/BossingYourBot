// The labelling tool, for BossBotix only: it runs on this computer and is not part of the app people download.
// A team's CAD stays in .cache/labeller, which git ignores.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { buildPack } from '../../packages/cad-import/src/pack.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(here, '../../.cache/labeller');
const CONVERT = join(here, '../../packages/cad-import/scripts/convert-step.ts');
const PORT = 5180;

/** Files being converted now, and ones that failed: the last thing the converter said. */
const converting = new Map<string, { line: string; failed: boolean }>();

const file = (id: string, name: string) => join(ROOT, id, name);
const read = (id: string, name: string) => readFile(file(id, name)).catch(() => undefined);
const today = () => new Date().toISOString().slice(0, 10);

async function projects() {
  const out = [];
  for (const id of await readdir(ROOT)) {
    const ready = await read(id, 'parts.json');
    const labels = await read(id, 'labels.json');
    const name = labels && (JSON.parse(labels.toString()) as { name: string }).name;
    if (ready || converting.has(id))
      out.push({
        id,
        name: name || id,
        sent: (await read(id, 'sent.txt'))?.toString(),
        status: converting.get(id),
      });
  }
  return out;
}

async function add(fileName: string, req: IncomingMessage) {
  const ext = /\.(step|stp|glb)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (!ext) throw new Error('Pick a STEP file (.step or .stp).');
  const slug =
    fileName
      .slice(0, -ext.length - 1)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'robot';
  const taken = new Set(await readdir(ROOT));
  let id = slug;
  for (let n = 2; taken.has(id); n++) id = `${slug}-${n}`;
  const dir = join(ROOT, id);
  const input = join(dir, `input.${ext}`);
  await mkdir(dir);
  converting.set(id, { line: 'Copying the file…', failed: false });
  try {
    await pipeline(req, createWriteStream(input));
  } catch (e) {
    converting.delete(id);
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
  const tsx = fileURLToPath(import.meta.resolve('tsx/cli'));
  const child = spawn(process.execPath, [tsx, '--conditions=source', CONVERT, input, dir]);
  let errors = '';
  child.stdout.on('data', (d: Buffer) => {
    const line = d.toString().trim().split('\n').pop();
    if (line && !/^\w+: /.test(line)) converting.set(id, { line, failed: false });
  });
  child.stderr.on('data', (d: Buffer) => void (errors = (errors + d.toString()).slice(-4000)));
  child.on('close', (code) => {
    if (code) {
      console.error(errors);
      const why = /^\w*Error: (.+)$/m.exec(errors)?.[1] ?? 'see the terminal';
      converting.set(id, { line: `This file could not be read: ${why}`, failed: true });
    } else {
      converting.delete(id);
      void rm(input, { force: true }); // the parts are all the tool needs
    }
  });
  return { id };
}

async function api(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url!, 'http://localhost');
  const [, id, what] = url.pathname.split('/').map(decodeURIComponent);
  const send = (type: string, body: string | Uint8Array) => {
    res.setHeader('Content-Type', type);
    res.end(body);
  };
  // another website open in the same browser must not be able to change or delete anything
  if (req.method !== 'GET' && req.headers.origin !== `http://${req.headers.host}`)
    throw new Error('Not allowed');
  if (!id)
    return send(
      'application/json',
      JSON.stringify(
        req.method === 'POST' ? await add(url.searchParams.get('file') ?? '', req) : await projects(),
      ),
    );
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('No such robot');
  if (req.method === 'DELETE') {
    const now = converting.get(id);
    if (now && !now.failed) throw new Error('This robot is still being read. Wait until it is done.');
    converting.delete(id);
    await rm(join(ROOT, id), { recursive: true, force: true });
    return send('application/json', '{}');
  }
  if (req.method === 'GET' && (what === 'parts.json' || what === 'parts.glb' || what === 'labels.json')) {
    const body = await read(id, what);
    if (!body && what !== 'labels.json') throw new Error('No such robot');
    return send(what.endsWith('glb') ? 'model/gltf-binary' : 'application/json', body ?? 'null');
  }
  if (req.method === 'PUT' && what === 'labels.json') {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const text = Buffer.concat(chunks).toString();
    JSON.parse(text); // half a file must not replace a good one
    await writeFile(file(id, what), text);
    return send('application/json', '{}');
  }
  if (req.method === 'POST' && what === 'zip') {
    const parse = async (name: string) => JSON.parse((await readFile(file(id, name))).toString());
    const zip = await buildPack(
      await readFile(file(id, 'parts.glb')),
      await parse('parts.json'),
      await parse('labels.json'),
      today(),
    );
    await writeFile(file(id, 'sent.txt'), today());
    return send('application/zip', zip);
  }
  throw new Error('Not found');
}

await mkdir(ROOT, { recursive: true });
const server = await createServer({
  configFile: false,
  root: here,
  resolve: { conditions: ['source'] },
  server: { host: '127.0.0.1', port: PORT, strictPort: true, open: !process.env.NO_OPEN },
  plugins: [
    react(),
    {
      name: 'labeller-api',
      configureServer: (s) =>
        void s.middlewares.use('/api', (req, res) => {
          api(req, res).catch((e: unknown) => {
            res.statusCode = 400;
            res.end(e instanceof Error ? e.message : String(e));
          });
        }),
    },
  ],
});
await server.listen();
console.log(`Labelling tool: http://127.0.0.1:${PORT}  (Ctrl+C stops it)`);
