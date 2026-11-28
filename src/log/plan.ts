/* Turning a coach's short draft into a full session, and checking edits to one. Shared by the coach
   CLI (scripts/coach.ts) and the MCP server (server/mcp.ts) so both plan and validate the same way. */
import type { Group } from '../data/muscles';
import type { LogItem, LogSet, Session, SetType } from './model';

export interface DraftItem { ex: string; name?: string; sets: string[]; [k: string]: unknown }
export interface Draft { id: string; title: string; date: string; unit?: 'kg' | 'lb'; rest?: number; note?: string; items: DraftItem[] }
export interface Library {
  exercise(id: string): { name: string; equip: string } | undefined;
  muscles(id: string): { p: Group[]; s: Group[] } | undefined;
}

export const SET_SPEC = '"[w|f|d ]<weight>x<reps>", "x<reps>" for bodyweight, "3*82.5x8" repeats a set';

export function parseSet(spec: string): LogSet[] {
  const m = spec.trim().match(/^(?:(\d+)\*)?(?:([wfd])\s+)?(?:(\d+(?:\.\d+)?))?x(\d+)$/i);
  if (!m) throw new Error(`Bad set spec "${spec}" (want ${SET_SPEC})`);
  const n = Number(m[1] || 1);
  return Array.from({ length: n }, () => ({ t: (m[2]?.toLowerCase() ?? '') as SetType, tw: m[3] != null ? Number(m[3]) : null, tr: Number(m[4]), w: null, r: null, done: false }));
}

export function buildSession(d: Draft, lib: Library, now = Date.now()): Session {
  for (const k of ['id', 'title', 'date'] as const) if (!d[k]) throw new Error(`Draft needs "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) throw new Error('date must be YYYY-MM-DD');
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(d.id) || !d.id.startsWith(d.date)) throw new Error('id must be "<date>-<slug>", e.g. "2026-11-28-legs"');
  if (!Array.isArray(d.items) || !d.items.length) throw new Error('Draft needs at least one item');
  const items: LogItem[] = d.items.map(it => {
    const e = lib.exercise(it.ex);
    if (!e && !it.name) throw new Error(`Unknown exercise id "${it.ex}": look it up first, or give a "name" for a custom one`);
    if (!Array.isArray(it.sets) || !it.sets.length) throw new Error(`"${it.ex}" needs sets`);
    const m = lib.muscles(it.ex);
    const item = { ...it, ex: it.ex, name: it.name ?? e!.name, sets: it.sets.flatMap(parseSet) } as LogItem;
    // Bodyweight exercises can be ticked without a weight; the draft can say otherwise.
    if (item.bw === undefined && e?.equip === 'Bodyweight') item.bw = true;
    if (m) item.muscles = { p: m.p, s: m.s };
    return item;
  });
  return {
    v: 1, id: d.id, title: d.title, status: 'planned', date: d.date, unit: d.unit ?? 'kg', rest: d.rest ?? 120,
    ...(d.note ? { note: d.note } : {}), items, updatedAt: now, by: 'coach',
  };
}

const logged = (s: Session) => s.items.flatMap(it => it.sets.filter(x => x.done).map(x => `${it.ex}|${x.t}|${x.w}|${x.r}|${x.at}`));

/** A coach edit may change the plan freely but must keep every set already logged. */
export function checkCoachEdit(before: Session, after: Session) {
  basic(after, before);
  const left = new Map<string, number>();
  for (const k of logged(after)) left.set(k, (left.get(k) ?? 0) + 1);
  for (const k of logged(before)) {
    const n = left.get(k) ?? 0;
    if (!n) throw new Error(`Edit drops or changes a logged set (${k.split('|').slice(0, 4).join(' ')}); keep every done set as it is`);
    left.set(k, n - 1);
  }
}

/** The log page records sets, set types, notes and status, and may remove a set; it never adds
    exercises or sets (those go through the coach). */
export function checkPageEdit(before: Session, after: Session) {
  basic(after, before);
  const exs = (s: Session) => s.items.map(it => it.ex).join(',');
  if (exs(before) !== exs(after) || after.items.some((it, i) => it.sets.length > before.items[i].sets.length))
    throw new Error('The log page can only record sets; plan changes go through the coach');
  const order = ['planned', 'active', 'done'];
  if (before.status === 'skipped' || (after.status !== before.status && order.indexOf(after.status) < order.indexOf(before.status)))
    throw new Error(`Can't move a session from ${before.status} to ${after.status}`);
}

function basic(s: Session, before: Session) {
  if (s.v !== 1) throw new Error('Unsupported session version');
  if (s.id !== before.id) throw new Error('id is fixed');
  if (!['planned', 'active', 'done', 'skipped'].includes(s.status)) throw new Error(`Bad status "${s.status}"`);
  if (!Array.isArray(s.items)) throw new Error('items must be a list');
}

/** Epley estimated one-rep max. */
export const e1rm = (w: number, r: number) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + r / 30)) : 0);
const fmt = (n: number) => String(Math.round(n * 10) / 10);

/** Sessions as compact text for a coach to read: every set as logged, against the plan. */
export function reportText(ss: Session[]) {
  const out: string[] = [];
  for (const s of ss) {
    const mins = s.start && s.end ? Math.round((s.end - s.start) / 60000) + ' min' : '';
    out.push(`\n## ${s.date} ${s.title} [${s.status}${s.test ? ', test' : ''}] ${mins}`);
    if (s.feedback) out.push(`feedback: ${s.feedback}`);
    for (const it of s.items) {
      const work = it.sets.filter(x => x.done && x.t !== 'w');
      const sets = it.sets.map(x => {
        const tag = x.t ? x.t + ' ' : '';
        const target = x.tr != null ? `${x.tw ?? ''}x${x.tr}` : '';
        return x.done ? `${tag}${x.w ?? ''}x${x.r}${target && target !== `${x.w ?? ''}x${x.r}` ? ` (plan ${target})` : ''}` : `${tag}${s.status === 'done' ? 'skipped' : 'to do'} ${target}`;
      }).join(', ');
      const best = Math.max(0, ...work.map(x => e1rm(x.w || 0, x.r || 0)));
      out.push(`- ${it.name}: ${sets}${best ? ` · e1RM ${fmt(best)}` : ''}`);
      if (it.remark) out.push(`  remark: ${it.remark}`);
    }
  }
  out.push(`\n${ss.length} session${ss.length === 1 ? '' : 's'}`);
  return out.join('\n');
}
