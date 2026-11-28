import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Three builds of the same page:
// - default: one self-contained HTML file (the web log page, site/log/index.html);
// - `--mode app`: app.js + app.css for the Iron Will artifact app (get_app; scripts/build-app.mjs);
// - `--mode widget`: one self-contained widget.html that the MCP server serves as its MCP Apps UI
//   (ui://…), shown inside ChatGPT and Claude conversations (src/widget.ts).
export default defineConfig(({ mode }) => mode === 'app'
  ? {
      publicDir: false,
      base: './',
      build: {
        target: 'es2020', outDir: 'dist-app', cssCodeSplit: false, modulePreload: false,
        rollupOptions: { output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]', inlineDynamicImports: true } },
      },
    }
  : mode === 'widget'
    ? { plugins: [viteSingleFile()], publicDir: false, build: { target: 'es2020', outDir: 'dist-widget', rollupOptions: { input: 'widget.html' } } }
    : { plugins: [viteSingleFile()], publicDir: false, build: { target: 'es2020' } });
