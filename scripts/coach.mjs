// Runs scripts/coach.ts: bundles it with the exercise library (esbuild, which Vite already ships)
// and runs the result. `virtual:repdb` is the git-ignored RepDB import, or empty when it's absent.
import { build } from 'esbuild';
import { existsSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const out = resolve('node_modules/.cache/coach.mjs');
mkdirSync('node_modules/.cache', { recursive: true });
await build({
  entryPoints: ['scripts/coach.ts'], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning',
  plugins: [{
    name: 'repdb',
    setup(b) {
      b.onResolve({ filter: /^virtual:repdb$/ }, () => ({ path: 'repdb', namespace: 'repdb' }));
      b.onLoad({ filter: /.*/, namespace: 'repdb' }, () => existsSync('src/data/repdb.json')
        ? { contents: `export { default } from ${JSON.stringify(resolve('src/data/repdb.json'))};`, loader: 'js', resolveDir: '.' }
        : { contents: 'export default { source: "", homepage: "", items: [] };', loader: 'js' });
    },
  }],
});
await import(pathToFileURL(out).href);
