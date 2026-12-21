import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const game = resolve(dirname(fileURLToPath(import.meta.url)), '..');
await build({
  stdin: { contents: "import RAPIER from '@dimforge/rapier3d-deterministic-compat'; window.RAPIER = RAPIER;", resolveDir: game },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'inline',
  outfile: resolve(game, 'assets/vendor/rapier.min.js'),
});
console.log('Prepared local Rapier vendor bundle. No downloads performed.');
