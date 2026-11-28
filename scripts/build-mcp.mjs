// Builds the Edge Functions for Supabase (Deno): the MCP server (server/mcp.ts → functions/mcp) and the
// per-workout log endpoint (server/log.ts → functions/log). Packages stay external as pinned `npm:` imports; the exercise library is bundled
// in. The output holds RepDB data, so it is git-ignored (RepDB free tier: no redistribution).
import { build } from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const pin = name => `npm:${name}@${JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version}`;
// The in-chat UI (MCP Apps) is built first and bundled into the MCP function as text. Its URI carries
// a hash of the content: hosts such as ChatGPT cache UI by URI.
execSync('npx vite build --mode widget', { stdio: ['ignore', 'ignore', 'inherit'] });
const WIDGET_HASH = createHash('sha256').update(readFileSync('dist-widget/widget.html')).digest('hex').slice(0, 12);

const PKGS = ['@supabase/server', '@supabase/middleware', '@modelcontextprotocol/server', 'zod'];

for (const fn of ['mcp', 'log']) await build({
  entryPoints: [`server/${fn}.ts`], bundle: true, format: 'esm', platform: 'neutral', target: 'es2022',
  outfile: `supabase/functions/${fn}/index.js`, logLevel: 'warning', legalComments: 'none', loader: { '.html': 'text' },
  define: { __WIDGET_HASH__: JSON.stringify(WIDGET_HASH) },
  banner: { js: `// Built by scripts/build-mcp.mjs from server/${fn}.ts. Do not edit.` },
  plugins: [{
    name: 'deno',
    setup(b) {
      b.onResolve({ filter: /.*/ }, a => {
        const pkg = PKGS.find(p => a.path === p || a.path.startsWith(p + '/'));
        return pkg ? { path: pin(pkg) + a.path.slice(pkg.length), external: true } : undefined;
      });
      b.onResolve({ filter: /^virtual:repdb$/ }, () => ({ path: 'repdb', namespace: 'repdb' }));
      b.onLoad({ filter: /.*/, namespace: 'repdb' }, () => existsSync('src/data/repdb.json')
        ? { contents: `export { default } from ${JSON.stringify(resolve('src/data/repdb.json'))};`, loader: 'js', resolveDir: '.' }
        : { contents: 'export default { source: "", homepage: "", items: [] };', loader: 'js' });
    },
  }],
});
console.log('built supabase/functions/{mcp,log}/index.js');
