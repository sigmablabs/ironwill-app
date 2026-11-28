// Claude's side of the loop (see COACHING.md). Run with `npm run coach -- <command>`:
//
//   find <words>                 exercise ids from the library, with body part, equipment and muscles
//   session <draft.json> [out]   fill a planned session from a short draft and check it (writes out,
//                                default <draft>.session.json), ready for ArtifactData `set`
//   report <dir>                 summarise logged sessions saved by an ArtifactData read with out_dir
//   export <dir> <outdir>        sets.json and sessions.json for the History dashboard (finished sessions)
//
// A draft lists exercises by library id with compact set specs; everything else is filled in:
//   { "id": "2026-11-28-push", "title": "Push A", "date": "2026-11-28", "unit": "kg", "rest": 120,
//     "note": "...", "items": [{ "ex": "bench-press", "note": "...", "last": "80×8 ×3", "rest": 180,
//     "sets": ["w 60x8", "82.5x8", "82.5x8", "82.5x8"] }] }
// Library exercises with Bodyweight equipment get `bw: true` (weight optional); set "bw" to override.
// Set specs: "[w|f|d ]<weight>x<reps>", or "x<reps>" for bodyweight. "3*82.5x8" repeats a set.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIB, MUSCLES } from '../src/data/exercises';
import { GROUPS } from '../src/data/muscles';
import type { Session } from '../src/log/model';
import { buildSession, e1rm, reportText } from '../src/log/plan';

const [cmd, ...args] = process.argv.slice(2);
const byId = new Map(LIB.map(e => [e.id, e]));
const groupsLabel = (id: string) => {
  const m = MUSCLES.get(id);
  return m ? [...m.p.map(g => GROUPS[g].label), ...m.s.map(g => GROUPS[g].label.toLowerCase())].join(', ') : '';
};

function find(q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = LIB.filter(e => words.every(w => `${e.id} ${e.name} ${e.equip}`.toLowerCase().includes(w)));
  for (const e of hits.slice(0, 40)) console.log(`${e.id.padEnd(40)} ${e.name} · ${e.part} · ${e.equip} · ${groupsLabel(e.id)}`);
  console.log(`${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > 40 ? ' (first 40 shown)' : ''}`);
}

function session(path: string, out = path.replace(/\.json$/, '') + '.session.json') {
  const s = buildSession(JSON.parse(readFileSync(path, 'utf8')), { exercise: id => byId.get(id), muscles: id => MUSCLES.get(id) });
  writeFileSync(out, JSON.stringify(s, null, 2));
  console.log(`${out}: ${s.title}, ${s.date}, ${s.items.length} exercises, ${s.items.reduce((a, i) => a + i.sets.length, 0)} sets`);
}


function loadSessions(dir: string): Session[] {
  const files: string[] = [];
  const walk = (p: string) => { for (const f of readdirSync(p)) { const q = join(p, f); if (statSync(q).isDirectory()) walk(q); else if (f.endsWith('.json')) files.push(q); } };
  walk(dir);
  return files.map(f => JSON.parse(readFileSync(f, 'utf8')) as Session).filter(s => s.v === 1).sort((a, b) => a.date.localeCompare(b.date));
}

/** Rows for the History dashboard: one per planned set, and one per workout. Only finished ones. */
function exportHistory(dir: string, outDir: string) {
  const ss = loadSessions(dir).filter(s => s.status === 'done' && !s.test);
  const label = (gs?: string[]) => (gs ?? []).map(g => GROUPS[g as keyof typeof GROUPS]?.label ?? g).join('|');
  const sets = ss.flatMap(s => s.items.flatMap(it => it.sets.map((x, i) => ({
    date: s.date, session: s.id, workout: s.title, exercise: it.name, ex: it.ex, set: i + 1,
    type: x.t === 'w' ? 'warm-up' : x.t === 'f' ? 'failure' : x.t === 'd' ? 'drop' : 'normal',
    done: x.done, weight: x.done ? x.w : null, reps: x.done ? x.r : null, target_weight: x.tw, target_reps: x.tr,
    e1rm: x.done && x.t !== 'w' && x.w && x.r ? Math.round(e1rm(x.w, x.r) * 10) / 10 : null,
    primary: label(it.muscles?.p), secondary: label(it.muscles?.s), unit: s.unit,
  }))));
  const sessions = ss.map(s => {
    const work = s.items.flatMap(it => it.sets.filter(x => x.t !== 'w'));
    const done = work.filter(x => x.done);
    return {
      id: s.id, date: s.date, workout: s.title,
      minutes: s.start && s.end ? Math.round((s.end - s.start) / 60000) : null,
      sets_done: done.length, sets_planned: work.length,
      volume: Math.round(done.reduce((a, x) => a + (x.w || 0) * (x.r || 0), 0)),
      unit: s.unit, feedback: s.feedback ?? '',
    };
  });
  const meta = [
    { label: 'Source', value: 'Iron Will log page database, finished sessions' },
    { label: 'Made by', value: 'npm run coach -- export (scripts/coach.ts in the ironwill-app repo)' },
    { label: 'e1RM', value: 'Epley: weight × (1 + reps / 30), working sets only' },
  ];
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'sets.json'), JSON.stringify({ rows: sets, meta }));
  writeFileSync(join(outDir, 'sessions.json'), JSON.stringify({ rows: sessions, meta }));
  console.log(`${sessions.length} sessions, ${sets.length} set rows → ${outDir}`);
}

function report(dir: string) { console.log(reportText(loadSessions(dir))); }

try {
  if (cmd === 'find') find(args.join(' '));
  else if (cmd === 'session') session(args[0], args[1]);
  else if (cmd === 'report') report(args[0]);
  else if (cmd === 'export') exportHistory(args[0], args[1]);
  else console.log('Commands: find <words> | session <draft.json> [out.json] | report <dir> | export <dir> <outdir>');
} catch (e) { console.error(String((e as Error).message)); process.exit(1); }
