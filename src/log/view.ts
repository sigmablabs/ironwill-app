/* The log page: today's session as planned in chat, logged set by set. One screen, no navigation.
   States: no session yet, planned (Start, or tick a set to start), active, done (summary + feedback).
   Changing the plan itself (adding or swapping exercises, skipping a day) goes through Claude in chat. */
import { carryGroup, setGlyphs, typeName } from '../sets';
import { actions, onInput } from '../ui/actions';
import { muscleMapHtml } from '../ui/muscleMap';
import { pickSetType } from '../ui/setType';
import { ask, toast } from '../ui/shell';
import { startRest, stopRest, tick } from '../ui/timer';
import { wake } from '../ui/wake';
import type { Group } from '../data/muscles';
import { $, $$, dur, esc, fmtNum, ic, toNum } from '../util';
import BODY_LICENSE from '../data/body-LICENSE.txt?raw';
import { Account, historyHtml, summaryHtml, tabsHtml, type Tab } from './account';
import { Store, volume, workSets, type LogItem, type LogSet, type Problem, type Session } from './model';

const view = () => $('#view');
const S = () => Store.s!;

const openNotes = new Set<number>();

export function render() {
  const s = Store.s;
  const el = view(), scroll = el.scrollTop;
  // Tabs only inside Claude, where the app reads the whole account; a workout link opens one workout.
  const tabs = Store.t?.kind === 'mcp' && Store.conn === 'live';
  document.body.classList.toggle('has-tabs', tabs);
  $('#nav').innerHTML = tabs ? tabsHtml() : '';
  const tab = tabs ? Account.tab : 'today';
  if (tab !== 'today') void Account.load();
  el.innerHTML = (tab === 'history' ? historyHtml() : tab === 'summary' ? summaryHtml()
    : !s ? emptyHtml() : s.status === 'done' || s.status === 'skipped' ? doneHtml(s) : sessionHtml(s)) + creditsHtml();
  el.scrollTop = scroll;
  void wake(s?.status === 'active');
  tick();
}

/** What's wrong with the connection, and the one thing that fixes it. */
const PROBLEMS: Record<Problem, [title: string, text: string, button?: string]> = {
  'no-key': ['Open Iron Will in Claude', 'Open your Iron Will app in Claude, or the workout link your coach gave you.'],
  'not-found': ['Workout not found', 'This link doesn’t match a workout. Ask your coach in Claude for the current one.'],
  closed: ['This workout is closed', 'It was finished or skipped. Ask your coach in Claude to plan the next one.'],
  'no-claude': ['Open this in Claude', 'Your workouts load from your Iron Will account through Claude. Open this page from claude.ai or the Claude app.'],
  'no-connector': ['Connect Iron Will', 'Add the Iron Will connector in Claude: Settings → Connectors → Add custom connector, then reload this page.'],
  reauth: ['Sign in again', 'Your Iron Will connection expired. Reconnect Iron Will in Claude (Settings → Connectors), then reload this page.'],
  approve: ['Allow Iron Will', 'This page needs your OK to read and save your workouts through your Iron Will connector.', 'Allow'],
  denied: ['Iron Will is off for this page', 'Turn the Iron Will connector back on for this page in its Permissions menu, then reload.'],
  unreachable: ['Can’t reach Iron Will', 'Check your connection and try again. Anything you log is kept on this phone.', 'Try again'],
};

function syncLine() {
  if (Store.conn === 'connecting') return 'Connecting…';
  if (Store.conn === 'offline') return 'Offline: saved on this phone, it will sync when you’re back online.';
  if (Store.refused) return `Not saved: ${Store.refused} Your sets stay on this phone; tell your coach.`;
  if (Store.error) return 'Couldn’t save yet, retrying. Your sets are safe on this phone.';
  if (Store.dirty || Store.saving) return 'Saving…';
  return 'Saved. Your coach can see this.';
}

function problemHtml(p: Problem) {
  const [title, text, button] = PROBLEMS[p];
  return `<b>${esc(title)}</b>${esc(text)}${button ? `<button class="btn primary" data-act="connect">${esc(button)}</button>` : ''}`;
}

function emptyHtml() {
  const body = Store.conn === 'connecting'
    ? '<b>Loading your plan…</b>'
    : Store.problem
      ? problemHtml(Store.problem)
      : '<b>No workout planned</b>Tell your coach in Claude what you’re training today. Your plan appears here, ready to log.';
  return `<div class="wrap"><div class="topbar"><h1>Iron Will</h1></div><div class="card empty">${body}</div></div>`;
}

/** A connection problem while a session is on screen: a slim banner above it. */
function problemBanner() {
  return Store.conn === 'offline' && Store.problem ? `<div class="card empty problem">${problemHtml(Store.problem)}</div>` : '';
}

function sessionHtml(s: Session) {
  const active = s.status === 'active';
  return `<header class="lhead">
      <div class="lhead-in">
        <div class="lt"><b>${esc(s.title)}</b><span class="muted small">${active ? `<span class="num" data-elapsed>0:00</span>` : esc(dayLabel(s.date))}</span></div>
        ${active ? '<button class="btn primary sm" data-act="finish">Finish</button>' : '<button class="btn primary sm" data-act="start">Start</button>'}
      </div>
    </header>
    <div class="wrap">
      ${problemBanner()}
      ${s.note ? `<div class="coach card"><span class="muted small">From Claude</span><p>${esc(s.note)}</p></div>` : ''}
      ${s.items.map((it, ii) => exHtml(s, it, ii)).join('')}
      <p class="muted small sync">${esc(syncLine())}</p>
    </div>`;
}

/** Placeholder for one field of a set: its target, unless a set above in the same group was done
    differently, in which case that value carries down. */
function ghost(it: LogItem, si: number, f: 'w' | 'r'): number | null {
  const s = it.sets[si], target = f === 'w' ? s.tw : s.tr;
  for (let j = si - 1; j >= 0; j--) {
    const a = it.sets[j];
    if (carryGroup(a.t) !== carryGroup(s.t) || a[f] == null) continue;
    const aTarget = f === 'w' ? a.tw : a.tr;
    const deviated = aTarget != null && Math.abs(a[f]! - aTarget) > 0.001;
    return target != null && !deviated ? target : a[f];
  }
  return target;
}

function exHtml(s: Session, it: LogItem, ii: number) {
  const glyphs = setGlyphs(it.sets.map(x => ({ type: x.t })));
  const rows = it.sets.map((x, si) => {
    const gw = ghost(it, si, 'w'), gr = ghost(it, si, 'r');
    const target = x.tr != null ? `${x.tw != null ? fmtNum(x.tw) + ' × ' : ''}${x.tr}` : '–';
    return `<tr class="${x.done ? 'done' : ''}" data-ii="${ii}" data-si="${si}">
      <td><button class="setno ${x.t}" data-act="set-type" aria-label="Set type: ${typeName(x.t)}. Change">${glyphs[si]}</button></td>
      <td class="prev">${x.tr != null ? `<button data-act="set-fill">${target}</button>` : '<span>–</span>'}</td>
      <td><input class="cell" inputmode="decimal" enterkeyhint="next" data-f="w" value="${x.w ?? ''}" placeholder="${gw != null ? fmtNum(gw) : it.bw ? 'BW' : ''}" aria-label="${it.bw ? 'Added weight (optional)' : 'Weight'}"></td>
      <td><input class="cell" inputmode="numeric" enterkeyhint="done" data-f="r" value="${x.r ?? ''}" placeholder="${gr ?? ''}" aria-label="Reps"></td>
      <td><button class="chk" data-act="set-done" aria-label="${x.done ? 'Undo set' : 'Complete set'}">${ic('check')}</button></td>
      <td><button class="del" data-act="set-del" aria-label="Remove set">${ic('x')}</button></td>
    </tr>`;
  }).join('');
  const noteOpen = openNotes.has(ii) || !!it.remark;
  return `<section class="exblock">
    <div class="exhead"><b class="name">${esc(it.name)}</b>
      <button class="iconbtn" data-act="ex-note" data-ii="${ii}" aria-label="Note for Claude" aria-pressed="${noteOpen}">${ic('note')}</button></div>
    ${it.note ? `<p class="exnote">${esc(it.note)}</p>` : ''}
    ${it.last ? `<p class="muted small">Last time: ${esc(it.last)}</p>` : ''}
    <div class="scroll"><table class="sets"><thead><tr><th style="width:42px">Set</th><th class="l">Target</th><th>${s.unit}</th><th>Reps</th><th style="width:46px"></th><th style="width:30px"></th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    ${noteOpen ? `<textarea class="remark" data-ii="${ii}" rows="2" placeholder="Note for Claude: how it felt, pain, machine taken…" aria-label="Note for Claude on ${esc(it.name)}">${esc(it.remark ?? '')}</textarea>` : ''}
  </section>`;
}

function doneHtml(s: Session) {
  const sets = s.items.reduce((a, it) => a + workSets(it).length, 0);
  const groups = new Map<Group, number>();
  for (const it of s.items) {
    const n = workSets(it).length;
    if (!n || !it.muscles) continue;
    for (const g of it.muscles.p) groups.set(g, (groups.get(g) ?? 0) + n);
    for (const g of it.muscles.s) groups.set(g, (groups.get(g) ?? 0) + n / 2);
  }
  const skipped = s.status === 'skipped';
  return `<div class="wrap">
    <div class="topbar"><h1>${skipped ? 'Skipped' : 'Workout done'}</h1></div>
    ${problemBanner()}
    <div><b class="dtitle">${esc(s.title)}</b><div class="muted">${esc(dayLabel(s.date))}</div></div>
    ${skipped ? '' : `<div class="big"><div><b>${s.start && s.end ? dur(s.end - s.start) : '–'}</b><span>Time</span></div><div><b>${sets}</b><span>Sets</span></div><div><b>${fmtNum(volume(s))}</b><span>Volume ${s.unit}</span></div></div>
    ${muscleMapHtml(groups)}`}
    <label class="fb"><b>${skipped ? 'Why skip? (optional)' : 'How did it go?'}</b>
      <textarea id="feedback" rows="3" placeholder="${skipped ? 'Sick, no time, travelling…' : 'Energy, sleep, anything that hurt, what felt easy…'}">${esc(s.feedback ?? '')}</textarea></label>
    <p class="muted small sync">${esc(syncLine())}</p>
    <div class="card empty"><b>Next</b>Ask Claude in chat to review this session and plan the next one.</div>
  </div>`;
}

/** Licenses ask for visible credit: exercise names and muscle data in plans come from these
    libraries, and the muscle map's body outline ships in this page. */
function creditsHtml() {
  return `<div class="wrap"><details class="credits"><summary>Credits</summary>
    <p class="muted small">Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener nofollow">RepDB (repdb.co)</a>,
    <a href="https://github.com/harshvishu/free-exercise-db-with-videos" target="_blank" rel="noopener">Free Exercise DB with Videos</a> (MIT License) and
    <a href="https://github.com/everkinetic/data" target="_blank" rel="noopener">Everkinetic</a> by Greg Priday (CC BY-SA 4.0).</p>
    <p class="muted small">Muscle map body outline from <a href="https://github.com/giavinh79/react-body-highlighter" target="_blank" rel="noopener">react-body-highlighter</a>, MIT License:</p>
    <pre>${esc(BODY_LICENSE)}</pre>
  </details></div>`;
}

const dayLabel = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

function rowRef(el: Element): { tr: HTMLTableRowElement; it: LogItem; s: LogSet; si: number } | null {
  const tr = el.closest<HTMLTableRowElement>('tr[data-ii]');
  if (!tr || !Store.s) return null;
  const it = S().items[Number(tr.dataset.ii)], si = Number(tr.dataset.si);
  return it ? { tr, it, s: it.sets[si], si } : null;
}
const cells = (tr: HTMLElement) => ({ w: $<HTMLInputElement>('[data-f="w"]', tr), r: $<HTMLInputElement>('[data-f="r"]', tr) });

function start() {
  const s = S();
  if (s.status !== 'planned') return;
  s.status = 'active';
  s.start = Date.now();
  Store.touch();
}

function finish() {
  const s = S();
  const done = s.items.reduce((a, it) => a + it.sets.filter(x => x.done).length, 0);
  const left = s.items.reduce((a, it) => a + it.sets.filter(x => !x.done).length, 0);
  if (!done) { toast('Tick off at least one set first'); return; }
  ask('Finish workout?', left ? `${left} set${left > 1 ? 's' : ''} not ticked will be saved as skipped, so Claude sees what was left out.` : 'Everything is ticked off.', 'Finish', () => {
    s.status = 'done';
    s.end = Date.now();
    Account.at = 0;
    Account.onFinished?.(s.title);
    stopRest();
    Store.touch();
    void Store.flush();
    view().scrollTop = 0;
  }, false);
}

const changed = () => Store.touch();

actions({
  tab: el => { const t = (el as HTMLElement).dataset.tab as Tab; if (t === Account.tab) { view().scrollTop = 0; return; } Account.tab = t; render(); view().scrollTop = 0; },
  'acct-reload': () => { void Account.load(true); },
  fullscreen: () => { Account.fullscreen?.(); },
  connect: () => { Store.conn = 'connecting'; Store.problem = null; render(); void Store.load(); },
  'start': () => start(),
  'finish': () => finish(),
  'ex-note': el => { const ii = Number(el.dataset.ii); if (openNotes.has(ii)) openNotes.delete(ii); else openNotes.add(ii); render(); },
  'set-del': el => { const r = rowRef(el); if (r) { r.it.sets.splice(r.si, 1); changed(); } },
  'set-type': el => { const r = rowRef(el); if (r) pickSetType(r.s.t, t => { r.s.t = t; changed(); }); },
  'set-fill': el => { const r = rowRef(el); if (r) { r.s.w = r.s.tw; r.s.r = r.s.tr; changed(); } },
  'set-done': el => {
    const r = rowRef(el);
    if (!r) return;
    if (!r.s.done) {
      // Blank fields log what the placeholders show.
      const c = cells(r.tr);
      if (r.s.w == null && c.w.placeholder) r.s.w = toNum(c.w.placeholder);
      if (r.s.r == null && c.r.placeholder) r.s.r = toNum(c.r.placeholder);
      if (r.s.w == null && !r.it.bw) { c.w.focus(); toast('Enter weight first'); return; }
      if (!r.s.r) { c.r.focus(); toast('Enter reps first'); return; }
      if (S().status === 'planned') start();
      r.s.done = true;
      r.s.at = Date.now();
      // Warm-ups need no rest, and a drop set follows straight on.
      if (r.s.t !== 'w' && r.s.t !== 'd') startRest(r.it.rest ?? S().rest ?? 120);
      try { navigator.vibrate?.(15); } catch { /* unsupported */ }
    } else { r.s.done = false; delete r.s.at; }
    changed();
  },
});

onInput(t => {
  if (!Store.s) return false;
  if (t.id === 'feedback') { S().feedback = t.value; Store.touch(false); return true; }
  if (t.classList.contains('remark')) { S().items[Number(t.dataset.ii)].remark = t.value; Store.touch(false); return true; }
  if (!t.classList.contains('cell')) return false;
  const r = rowRef(t);
  if (!r) return true;
  const n = toNum(t.value);
  if (t.dataset.f === 'r') r.s.r = n != null ? Math.round(n) : null;
  else r.s.w = n;
  Store.touch(false);
  // Refresh the placeholders below in place, so focus and the keyboard stay put.
  $$<HTMLTableRowElement>('tr[data-si]', r.tr.closest('tbody')!).forEach(row => {
    const c = cells(row), si = Number(row.dataset.si);
    const gw = ghost(r.it, si, 'w'), gr = ghost(r.it, si, 'r');
    c.w.placeholder = gw != null ? fmtNum(gw) : '';
    c.r.placeholder = gr != null ? String(gr) : '';
  });
  return true;
});

/** Update just the save-status line. */
export function renderStatus() { const el = $('.sync'); if (el) el.textContent = syncLine(); }

export function installKeys() {
  // Enter on weight jumps to reps; Enter on reps completes the set.
  document.addEventListener('keydown', ev => {
    const t = ev.target as HTMLInputElement;
    if (ev.key !== 'Enter' || !t.classList?.contains('cell')) return;
    ev.preventDefault();
    const tr = t.closest('tr')!;
    if (t.dataset.f === 'w') cells(tr).r.focus();
    else { t.blur(); $('[data-act="set-done"]', tr)?.click(); }
  });
  document.addEventListener('focusin', ev => {
    const t = ev.target as HTMLInputElement;
    if (t.classList?.contains('cell')) setTimeout(() => t.select(), 0);
  });
}
