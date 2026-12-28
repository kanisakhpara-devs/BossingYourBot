// Collects everything the installed app needs in apps/desktop/build/app, with no node_modules:
//   main.js (window), preload.cjs (its link to the page), backend.js (local server), web/ (the built UI), java/ (what runs a team's code; compiled on their computer). electron-builder packs that folder.
// With --dev it is Bossing Dev: its own name keeps its settings and window apart from the released app's.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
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
  // ws is CommonJS and calls require() for Node's own modules. The long name is because fflate imports createRequire too
  banner: {
    js: "import { createRequire as bundleRequire } from 'node:module'; const require = bundleRequire(import.meta.url);",
  },
  logLevel: 'info',
});
await cp(at('../dist/preload.cjs'), out + 'preload.cjs');
await cp(at('../../web/dist'), out + 'web', { recursive: true });
await cp(at('../../../packages/backend/java'), out + 'java', { recursive: true });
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
// two libraries can declare the same name, which only shows when the installed app starts
for (const f of ['main.js', 'backend.js'])
  execFileSync(process.execPath, ['--check', out + f], { stdio: 'inherit' });
