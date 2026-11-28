/* Iron Will inside the chat (MCP Apps: ChatGPT, Claude). The coach shows this with show_workout,
   show_progress or plan_session; it runs in the conversation and calls the Iron Will tools through
   the host as the signed-in lifter. Same app as main.ts: Today, History, Summary. */
import './ui/skeleton';
import './styles.css';
import { App } from '@modelcontextprotocol/ext-apps';
import { Account, type Tab } from './log/account';
import { Store } from './log/model';
import { hostTransport } from './log/transport';
import { installKeys, render, renderStatus } from './log/view';
import { installDelegation } from './ui/actions';
import './ui/timer';

document.body.classList.add('widget');
installDelegation();
installKeys();
Account.onChange = render;
render();

const app = new App({ name: 'Iron Will', version: '1.0.0' }, {}, { autoResize: true });

const VIEWS: Record<string, Tab> = { today: 'today', history: 'history', summary: 'summary' };
app.ontoolresult = r => {
  const view = (r.structuredContent as { view?: string } | undefined)?.view;
  if (view && VIEWS[view] && VIEWS[view] !== Account.tab) { Account.tab = VIEWS[view]; render(); }
};

function theme() {
  const ctx = app.getHostContext();
  if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme;
  const modes = ctx?.availableDisplayModes ?? [];
  Account.fullscreen = modes.includes('fullscreen') && ctx?.displayMode !== 'fullscreen'
    ? () => { void app.requestDisplayMode({ mode: 'fullscreen' }).catch(() => {}); }
    : null;
}
app.onhostcontextchanged = () => { theme(); render(); };

// Finishing in the app tells the coach in the same conversation, so the review starts right there.
Account.onFinished = title => {
  void app.sendMessage({ role: 'user', content: [{ type: 'text', text: `I just finished "${title}" in the Iron Will app. Please review it.` }] }).catch(() => {});
};

void (async () => {
  try { await app.connect(); theme(); } catch { /* no host: the transport reports it */ }
  await Store.init(render, renderStatus, hostTransport(app));
})();
