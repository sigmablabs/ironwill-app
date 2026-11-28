/* The workout session: planned by Claude in chat, logged on this page, read back by Claude.
   Sessions live in the Iron Will backend, reached either through the lifter's own Iron Will connector
   (inside Claude) or a workout link's key (on the web); see transport.ts.
   Claude writes a session with status "planned"; the page turns it "active" on Start and "done" on
   Finish, saving every change as it happens. The schema is documented for both sides in COACHING.md. */
import type { Group } from '../data/muscles';
import { linkTransport, mcpTransport, type Problem, type Transport, TransportError } from './transport';
export type { Problem } from './transport';

export type SetType = '' | 'w' | 'f' | 'd';
export type Unit = 'kg' | 'lb';
export type Status = 'planned' | 'active' | 'done' | 'skipped';

export interface LogSet {
  /** '' normal, 'w' warm-up, 'f' to failure, 'd' drop set. */
  t: SetType;
  /** Targets from the plan (weight in the session's unit, reps). */
  tw: number | null;
  tr: number | null;
  /** What was done. */
  w: number | null;
  r: number | null;
  done: boolean;
  /** When the set was ticked (ms), for rest and pacing analysis. */
  at?: number;
}

export interface LogItem {
  /** Exercise id from the library (src/data/exercises.ts). */
  ex: string;
  name: string;
  /** Coach's cue for this exercise ("pause 1s on the chest", "8–10 reps, RIR 2"). */
  note?: string;
  /** Last time's sets, as a hint ("80×8, 80×8, 80×7"). */
  last?: string;
  /** Bodyweight exercise: a set can be ticked without a weight (type one to log added load). */
  bw?: boolean;
  /** Rest after a working set, seconds; falls back to the session's. */
  rest?: number;
  /** Muscle groups for the finish screen's muscle map. */
  muscles?: { p: Group[]; s: Group[] };
  /** The lifter's own remark, for Claude ("left shoulder pinched on the last set"). */
  remark?: string;
  sets: LogSet[];
}

export interface Session {
  v: 1;
  /** A trial run, not training: left out of history and reviews. */
  test?: boolean;
  id: string;
  title: string;
  status: Status;
  /** Planned day, YYYY-MM-DD. */
  date: string;
  unit: Unit;
  /** Default rest after a working set, seconds. */
  rest: number;
  /** Coach's note for the whole session. */
  note?: string;
  items: LogItem[];
  start?: number;
  end?: number;
  /** The lifter's note on finishing ("felt strong, gym was busy"). */
  feedback?: string;
  updatedAt: number;
  /** Who wrote this version: Claude ("coach") or this page. */
  by: 'coach' | 'page';
}

/* Local copy: the session on this phone, so logging survives a bad signal or a closed tab. One copy
   per way in (the link's key, or "mcp" for the Claude app), so a stale copy never syncs elsewhere. */
const LS = 'ironwill.log';
try { localStorage.removeItem('ironwill.session'); localStorage.removeItem('ironwill.mcp.session'); } catch { /* storage unavailable */ }

/** The workout's key from a link (#k=…). */
function keyFromLink(): string | null {
  const m = location.hash.match(/(?:^#|&)k=([0-9a-f]{64})/);
  return m ? m[1] : null;
}

/** The session on screen, its sync state, and who to tell when it changes. */
export const Store = {
  t: null as Transport | null,
  /** Which local copy is ours: the link key, or 'mcp'. */
  slot: null as string | null,
  s: null as Session | null,
  /** Backend version of `s` this page last read or wrote; sent with every save. */
  version: null as number | null,
  /** 'connecting' until the backend answers; 'offline' when it can't (see `problem`). */
  conn: 'connecting' as 'connecting' | 'live' | 'offline',
  problem: null as Problem | null,
  /** Last save refusal that retrying won't fix. */
  refused: '' as string,
  dirty: false,
  saving: false,
  error: false,
  onChange: () => {},
  /** Only the save status changed; don't re-render (a field may have focus). */
  onStatus: () => {},

  /** `via`: a transport chosen by the entry point (the chat host's bridge); else link or connector. */
  async init(onChange: () => void, onStatus: () => void, via?: Transport) {
    this.onChange = onChange;
    this.onStatus = onStatus;
    const local = readLocal(), link = via ? null : keyFromLink();
    if (via) { this.t = via; this.slot = 'host'; }
    else if (link) {
      this.t = linkTransport(link); this.slot = link;
      history.replaceState(null, '', location.pathname + location.search + '#k=' + link);
    } else {
      const mcp = (await window.claude?.use('mcp').catch(() => null)) as Parameters<typeof mcpTransport>[0] | null;
      if (mcp) { this.t = mcpTransport(mcp); this.slot = 'mcp'; }
      else if (local.slot && local.slot !== 'mcp' && local.slot !== 'host') { this.t = linkTransport(local.slot); this.slot = local.slot; } // home-screen launch
    }
    if (local.slot && local.slot !== this.slot && local.dirty && local.s && local.slot !== 'mcp' && local.slot !== 'host') {
      // Unsaved logging from another workout link on this phone: send it before switching.
      await linkTransport(local.slot).save(local.s, local.version ?? 0).catch(() => {});
    }
    if (local.slot === this.slot) { this.s = local.s; this.version = local.version; this.dirty = local.dirty; }
    if (!this.t) return this.fail(window.claude ? 'no-claude' : 'no-key');
    this.save();
    this.onChange();
    await this.load();
    setInterval(() => { if (!document.hidden) void this.load(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.load(); });
  },

  /** Read the workout. Also how the coach's edits arrive: on open, every 30 s, and on return to the page.
      Inside Claude the first call is where claude.ai asks to allow the connector. */
  async load() {
    if (!this.t || this.saving) return;
    try {
      const r = await this.t.get();
      this.live();
      this.apply(r.session, r.version);
      if (this.dirty) this.flushSoon(0);
    } catch (err) {
      const e = err as TransportError;
      if (e.problem === 'closed' && this.s) { this.dirty = false; this.live(); this.save(); this.onChange(); }
      else if (e.problem) this.fail(e.problem);
      else if (this.conn !== 'live') this.fail('unreachable');
    }
  },

  live() { if (this.conn !== 'live') { this.conn = 'live'; this.problem = null; this.onChange(); } },
  fail(p: Problem) { this.conn = 'offline'; this.problem = p; this.onChange(); },

  /** Take the backend's copy, keeping anything logged here that it doesn't have yet. */
  apply(remote: Session | null, version: number | null) {
    const cur = this.s;
    remote = remote ? structuredClone(remote) : null;
    if (!remote) {
      // Nothing open on the backend: keep a finished summary or unsaved logging, else clear.
      if (cur && (cur.status === 'done' || this.dirty)) return;
      if (!cur) return;
      this.replace(null, null);
    } else if (!cur || cur.id !== remote.id) {
      // Unsaved logging of another session wins over a new plan until it is saved.
      if (cur && this.dirty && cur.status === 'active') return;
      this.replace(remote, version);
    } else if ((version ?? 0) > (this.version ?? 0)) {
      if (this.dirty) { this.s = rebase(remote, cur); this.version = version; this.save(); }
      else this.replace(remote, version);
    } else return;
    this.onChange();
  },

  replace(s: Session | null, version: number | null) { this.s = s; this.version = version; this.dirty = false; this.refused = ''; this.save(); },
  save() { writeLocal(this.slot, this.s, this.version, this.dirty); },

  /** Record a change made on this page; saved on the phone now, to the backend shortly after.
      `rerender` false while typing, so the field keeps focus. */
  touch(rerender = true) {
    if (!this.s) return;
    this.s.updatedAt = Date.now();
    this.s.by = 'page';
    this.dirty = true;
    this.save();
    this.flushSoon();
    if (rerender) this.onChange(); else this.onStatus();
  },

  timer: 0 as ReturnType<typeof setTimeout> | 0,
  flushSoon(ms = 800) { clearTimeout(this.timer || undefined); this.timer = setTimeout(() => void this.flush(), ms); },

  async flush() {
    if (!this.t || !this.s || !this.dirty || this.saving || this.version == null) return;
    const s = this.s, stamp = s.updatedAt;
    this.saving = true;
    let retry = 0;
    try {
      const v = await this.t.save(JSON.parse(JSON.stringify(s)), this.version);
      if (this.s === s) this.version = v;
      if (this.s === s && s.updatedAt === stamp) this.dirty = false;
      this.error = false; this.refused = '';
      this.live();
      this.save();
    } catch (err) {
      const e = err as TransportError;
      if (e.code === 'conflict') {
        // The coach changed the workout meanwhile: take theirs, put this page's logging back on top.
        // (The version check also makes a retried save safe: a duplicate can only conflict.)
        try {
          const r = await this.t.get();
          if (this.s === s && r.session?.id === s.id) { this.s = rebase(structuredClone(r.session), s); this.version = r.version; this.save(); this.onChange(); retry = 50; }
          else this.refused = 'This workout was replaced by a new plan.';
        } catch { this.error = true; retry = 5000; }
      } else if (e.code === 'refused' || e.problem === 'closed' || e.problem === 'not-found') {
        this.refused = e.message;
      } else if (e.code === 'problem' && e.problem) {
        this.fail(e.problem);
      } else { this.error = true; retry = 5000; }
    } finally {
      this.saving = false;
      if (retry) this.flushSoon(retry);
      else if (this.dirty && !this.error && !this.refused && this.conn === 'live') this.flushSoon();
      this.onStatus();
    }
  },
};

/** The coach's newer copy with this page's logging laid back on top: sets ticked here (matched by
    exercise and position), notes, feedback, and the furthest status. */
export function rebase(remote: Session, local: Session): Session {
  const used = new Set<number>();
  for (const li of local.items) {
    const ri = remote.items.findIndex((x, i) => !used.has(i) && x.ex === li.ex);
    if (ri < 0) continue;
    used.add(ri);
    const it = remote.items[ri];
    li.sets.forEach((ls, i) => { const rs = it.sets[i]; if (ls.done && rs && !rs.done) Object.assign(rs, { t: ls.t, w: ls.w, r: ls.r, done: true, at: ls.at }); });
    if (li.remark && !it.remark) it.remark = li.remark;
  }
  const order = ['planned', 'active', 'done'];
  if (remote.status !== 'skipped' && order.indexOf(local.status) > order.indexOf(remote.status)) remote.status = local.status;
  remote.start ??= local.start; remote.end ??= local.end;
  if (local.feedback && !remote.feedback) remote.feedback = local.feedback;
  remote.updatedAt = Date.now(); remote.by = 'page';
  return remote;
}

function readLocal(): { slot: string | null; s: Session | null; version: number | null; dirty: boolean } {
  const none = { slot: null, s: null, version: null, dirty: false };
  try {
    const x = JSON.parse(localStorage.getItem(LS) || 'null');
    const slot = x?.slot ?? x?.key;
    return slot ? { slot, s: x.s?.v === 1 ? x.s : null, version: x.version ?? null, dirty: !!x.dirty } : none;
  } catch { return none; }
}
function writeLocal(slot: string | null, s: Session | null, version: number | null, dirty: boolean) {
  try { if (slot) localStorage.setItem(LS, JSON.stringify({ slot, s, version, dirty })); } catch { /* storage unavailable */ }
}

window.addEventListener('pagehide', () => { void Store.flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) void Store.flush(); });

/** Working sets ticked off (warm-ups excluded). */
export const workSets = (it: LogItem) => it.sets.filter(s => s.done && s.t !== 'w');
export const volume = (s: Session) => s.items.reduce((v, it) => v + workSets(it).reduce((a, x) => a + (x.w || 0) * (x.r || 0), 0), 0);
