// Collects everything the installed app needs in apps/desktop/build/app, with no node_modules:
//   main.js (window), preload.cjs (its link to the page), backend.js (local server), web/ (the built UI). electron-builder packs that folder.
// With --dev it is Bossing Dev: its own name keeps its settings and window apart from the released app's.
import { build } from 'esbuild';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = at('../build/app/');
const dev = process.argv.includes('--dev');
const { version } = JSON.parse(await readFile(at('../package.json'), 'utf8'));

await rm(out, { recursive: true, force: true });
await build({
  entryPoints: { main: at('../dist/main.js'), backend: at('../../../packages/backend/dist/index.js') },
  outdir: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['electron'],
  // ws is CommonJS and calls require() for Node's own modules
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
await cp(at('../dist/preload.cjs'), out + 'preload.cjs');
await cp(at('../../web/dist'), out + 'web', { recursive: true });
await writeFile(
  out + 'package.json',
  JSON.stringify({
    name: dev ? 'bossing-dev' : 'bossing-your-bot',
    productName: dev ? 'Bossing Dev' : 'BossingYourBot',
    version,
    description: 'FTC robot simulator',
    author: 'BossBotix, FTC 33829',
    type: 'module',
    main: 'main.js',
  }),
);
