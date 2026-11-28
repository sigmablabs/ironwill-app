// Builds the Iron Will artifact app: dist-app/app.js, dist-app/app.css, and dist-app/shell.html, the
// few-line page each lifter's Claude publishes (get_app returns the same shell). Publish shell.html as
// the page with app.js and app.css as its files; the template artifact holds the canonical copies.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

execSync('npx vite build --mode app', { stdio: 'inherit' });
rmSync('dist-app/index.html', { force: true });
const shell = readFileSync('server/app-shell.html', 'utf8');
writeFileSync('dist-app/shell.html', shell);
const kb = f => (readFileSync(`dist-app/${f}`).length / 1024).toFixed(1) + ' KB';
console.log(`dist-app: app.js ${kb('app.js')}, app.css ${kb('app.css')}, shell.html ${kb('shell.html')}`);
