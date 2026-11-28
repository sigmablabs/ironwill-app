/* The History and Summary tabs: the lifter's finished workouts and program, read through their Iron
   Will connector. Only inside Claude (the app as the lifter's own artifact); a workout link opens
   just that workout. Read-only: reviews and program changes happen in chat with the coach. */
import { GROUPS, type Group } from '../data/muscles';
import { muscleMapHtml } from '../ui/muscleMap';
import { dur, e1rm, esc, fmtNum } from '../util';
import { Store, volume, workSets, type Session } from './model';

export type Tab = 'today' | 'history' | 'summary';

export const Account = {
  tab: 'today' as Tab,
  sessions: null as Session[] | null,
  program: null as string | null,
  loading: false,
  error: '',
  at: 0,
  onChange: () => {},
  /** Set by the chat-host entry (widget.ts): switch to full screen, and tell the chat a workout ended. */
  fullscreen: null as null | (() => void),
  onFinished: null as null | ((title: string) => void),

  /** Fetch finished workouts and the program; cached for a minute. */
  async load(force = false) {
    const t = Store.t;
    if (!t?.sessions || !t.program || this.loading || (!force && Date.now() - this.at < 60000)) return;
    this.loading = true; this.error = ''; this.onChange();
    try {
      const [ss, p] = await Promise.all([t.sessions(), t.program()]);
      this.sessions = ss.filter(s => s.v === 1 && !s.test).sort((a, b) => b.date.localeCompare(a.date) || (b.end ?? 0) - (a.end ?? 0));
      this.program = p; this.at = Date.now();
    } catch (e) { this.error = (e as Error).message || 'Couldn’t load your history.'; }
    this.loading = false; this.onChange();
  },
};

const done = () => (Account.sessions ?? []).filter(s => s.status === 'done');
const day = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const best = (it: Session['items'][number]) => Math.max(0, ...workSets(it).map(x => e1rm(x.w || 0, x.r || 0)));

function state() {
  if (Account.error) return `<div class="card empty"><b>Couldn’t load</b>${esc(Account.error)}<button class="btn primary" data-act="acct-reload">Try again</button></div>`;
  if (!Account.sessions) return '<div class="card empty"><b>Loading…</b></div>';
  return '';
}

export function tabsHtml() {
  const t = (id: Tab, label: string, icon: string) =>
    `<button class="tab${Account.tab === id ? ' on' : ''}" data-act="tab" data-tab="${id}" aria-current="${Account.tab === id}"><svg class="i"><use href="#i-${icon}"/></svg><span>${label}</span></button>`;
  const fs = Account.fullscreen ? '<button class="tab fs" data-act="fullscreen" aria-label="Full screen"><svg class="i"><use href="#i-up"/></svg><span>Expand</span></button>' : '';
  return `<nav class="tabs" aria-label="Iron Will">${t('today', 'Today', 'weight')}${t('history', 'History', 'history')}${t('summary', 'Summary', 'bar')}${fs}</nav>`;
}

export function historyHtml() {
  const wait = state();
  const ss = done();
  const list = ss.map(s => {
    const sets = s.items.reduce((a, it) => a + workSets(it).length, 0);
    const lines = s.items.map(it => {
      const logged = it.sets.filter(x => x.done).map(x => `${x.t === 'w' ? 'w ' : ''}${x.w != null ? fmtNum(x.w) + '×' : ''}${x.r ?? ''}`);
      const skipped = it.sets.length - logged.length;
      const b = best(it);
      return `<li><b>${esc(it.name)}</b><span class="muted">${logged.length ? esc(logged.join(', ')) : 'not done'}${skipped && logged.length ? ` · ${skipped} skipped` : ''}${b ? ` · e1RM ${fmtNum(b)}` : ''}</span>${it.remark ? `<i>“${esc(it.remark)}”</i>` : ''}</li>`;
    }).join('');
    return `<details class="card hist"><summary><span><b>${esc(s.title)}</b><span class="muted small">${esc(day(s.date))}</span></span>
        <span class="hist-stats small muted">${s.start && s.end ? dur(s.end - s.start) + ' · ' : ''}${sets} sets · ${fmtNum(volume(s))} ${esc(s.unit)}</span></summary>
      <ul>${lines}</ul>${s.feedback ? `<p class="small"><span class="muted">Feedback:</span> ${esc(s.feedback)}</p>` : ''}</details>`;
  }).join('');
  return `<div class="wrap"><div class="topbar"><h1>History</h1></div>
    ${wait || (ss.length ? list : '<div class="card empty"><b>No workouts yet</b>Finished workouts show up here.</div>')}</div>`;
}

export function summaryHtml() {
  const wait = state();
  if (wait) return `<div class="wrap"><div class="topbar"><h1>Summary</h1></div>${wait}</div>`;
  const ss = done();
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const week = ss.filter(s => s.date > weekAgo);
  const sets = week.reduce((a, s) => a + s.items.reduce((b, it) => b + workSets(it).length, 0), 0);
  const groups = new Map<Group, number>();
  for (const s of week) for (const it of s.items) {
    const n = workSets(it).length;
    if (!n || !it.muscles) continue;
    for (const g of it.muscles.p) groups.set(g, (groups.get(g) ?? 0) + n);
    for (const g of it.muscles.s) groups.set(g, (groups.get(g) ?? 0) + n / 2);
  }
  // Each lift's best e1RM in its latest session against the session before.
  const lifts = new Map<string, { name: string; unit: string; vals: number[] }>();
  for (const s of [...ss].reverse()) for (const it of s.items) {
    const b = best(it);
    if (!b) continue;
    const l = lifts.get(it.ex) ?? { name: it.name, unit: s.unit, vals: [] };
    l.vals.push(b); lifts.set(it.ex, l);
  }
  const rows = [...lifts.values()].sort((a, b) => b.vals.at(-1)! - a.vals.at(-1)!).slice(0, 12).map(l => {
    const last = l.vals.at(-1)!, prev = l.vals.at(-2), d = prev ? last - prev : 0;
    return `<tr><td>${esc(l.name)}</td><td class="num">${fmtNum(last)} ${esc(l.unit)}</td><td class="num ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${prev ? (d > 0 ? '+' : '') + fmtNum(d) : '–'}</td></tr>`;
  }).join('');
  const lowSets = [...groups].filter(([g, n]) => GROUPS[g] && n > 0 && n < 10).map(([g]) => GROUPS[g].label);
  return `<div class="wrap"><div class="topbar"><h1>Summary</h1></div>
    <div><b class="dtitle">Last 7 days</b></div>
    <div class="big"><div><b>${week.length}</b><span>Workouts</span></div><div><b>${sets}</b><span>Sets</span></div><div><b>${fmtNum(week.reduce((a, s) => a + volume(s), 0))}</b><span>Volume ${esc(week[0]?.unit ?? 'kg')}</span></div></div>
    ${muscleMapHtml(groups) || '<div class="card empty"><b>No workouts this week</b>Your muscle map fills in as you train.</div>'}
    ${lowSets.length ? `<p class="muted small">Under 10 weekly sets: ${esc(lowSets.join(', '))}. Ask your coach whether that’s on purpose.</p>` : ''}
    ${rows ? `<div class="card lifts"><b class="mmap-title">Lifts · estimated 1-rep max</b><div class="tablewrap"><table><thead><tr><th>Lift</th><th class="num">Latest</th><th class="num">vs last</th></tr></thead><tbody>${rows}</tbody></table></div><p class="muted small">Best working set each session, by the Epley formula.</p></div>` : ''}
    ${Account.program ? `<details class="card program"><summary><b>Your program</b></summary><div class="ptext">${esc(Account.program)}</div></details>` : ''}
    <p class="muted small">For a review or changes, ask your coach in Claude.</p></div>`;
}
