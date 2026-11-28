// Imports the RepDB free-tier exercise dataset (https://repdb.co, github.com/RepDB/exercise-dataset):
// colour illustrations (a start and a peak pose, or one pose for holds and stretches) plus names,
// muscles and written guides. Run with `npm run import:repdb`; the source is pinned to one commit.
//
// LICENSE (RepDB Free Tier v1.0): free inside apps with a visible "Exercise data by RepDB (repdb.co)"
// credit, but NOT redistributable as a dataset or dataset repository. This repo is public, so the
// output is git-ignored (src/data/repdb.json, public/rx/) and every checkout runs this script itself.
// The paid-tier previews in the source's premium-samples/ folder are evaluation-only: never import them.
//
// Pictures attach to our exercises where the movement is the same (MAP below, plus exact id or name
// matches). RepDB exercises with no counterpart are added as new exercises with their guides.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const REPO = 'RepDB/exercise-dataset';
const COMMIT = '240f80216db18050f19d9cd8402ca126476d2b96';
const RAW = `https://raw.githubusercontent.com/${REPO}/${COMMIT}`;

/** RepDB id → our exercise id, for the same movement under a different name. */
const MAP = {
  'db-fly': 'chest-fly', 'cable-fly': 'cable-crossover', 'barbell-row': 'bent-over-row', 'single-arm-db-row': 'dumbbell-row',
  'ohp': 'overhead-press', 'seated-db-press': 'seated-dumbbell-press', 'bicep-curl': 'dumbbell-curl',
  'tricep-pushdown': 'triceps-pushdown', 'cable-overhead-tricep-extension': 'overhead-triceps-extension',
  'cable-pallof-press': 'pallof-press',
};

const PART = {
  chest: 'Chest', back: 'Back', shoulders: 'Shoulders', upper_arms: 'Arms', lower_arms: 'Arms',
  upper_legs: 'Legs', lower_legs: 'Legs', core: 'Core',
};
const MUSCLE_PART = [
  [/pectoral/, 'Chest'], [/latissimus|rhomboid|trapez|erector|infraspinatus/, 'Back'], [/deltoid/, 'Shoulders'],
  [/biceps|triceps|brachi|forearm/, 'Arms'], [/glute|quadri|hamstring|adductor|abductor|gastroc|soleus|tibialis|hip_flexor/, 'Legs'],
  [/abdomin|oblique|quadratus/, 'Core'],
];
const EQUIP = [
  [/^smith/, 'Smith Machine'], [/^(barbell|trap_bar)$/, 'Barbell'], [/^ez_bar$/, 'EZ Bar'], [/^dumbbell$/, 'Dumbbell'],
  [/^kettlebell$/, 'Kettlebell'], [/^cable$/, 'Cable'], [/band$/, 'Band'], [/^(stability|bosu)_ball$/, 'Stability Ball'],
  [/^plates$/, 'Weighted'], [/^battle_rope$/, 'Rope'],
  [/machine|^leg_|^hack_squat$|^sled$|^treadmill$|bike$|^bicycle$|^elliptical$/, 'Machine'],
];

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const SYN = [[/fly'?s|flyes|flys/g, 'fly'], [/dumbell/g, 'dumbbell'], [/push ?-?ups?/g, 'push up'], [/pull ?-?ups?/g, 'pull up'],
  [/chin ?-?ups?/g, 'chin up'], [/\b(crunch|press)es\b/g, '$1'], [/\bdead ?lifts?\b/g, 'deadlift'], [/\bbiceps?\b/g, 'bicep'],
  [/\b(row|raise|shrug|curl|extension|squat|lunge|dip|kickback|dumbbell)s\b/g, '$1']];
const norm = s => {
  s = s.toLowerCase().replace(/’/g, "'");
  for (const [a, b] of SYN) s = s.replace(a, b);
  return [...new Set(s.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !['with', 'a', 'the', 'and', 'on', 'of'].includes(w)))].sort().join(' ');
};
const human = s => s.replace(/_/g, ' ');

// Our library: hand-written exercises plus the Free Exercise DB and Everkinetic imports.
const ours = [...readFileSync('src/data/exercises.ts', 'utf8').matchAll(/\['([^']+)', '(\w+)', '([^']+)'\]/g)].map(m => ({ id: slug(m[1]), name: m[1] }));
const exdb = JSON.parse(readFileSync('src/data/exdb.json', 'utf8')).items.filter(x => !x.ours).map(x => ({ id: x.id, name: x.n }));
const ek = JSON.parse(readFileSync('src/data/everkinetic.json', 'utf8')).items.filter(x => x.n).map(x => ({ id: x.id, name: x.n }));
const lib = [...ours, ...exdb, ...ek];
const libIds = new Set(lib.map(e => e.id));
for (const [k, id] of Object.entries(MAP)) if (!libIds.has(id)) throw new Error(`MAP ${k} → unknown id ${id}`);
const byNorm = new Map(lib.map(e => [norm(e.name), e.id]));

const get = async path => { const r = await fetch(`${RAW}/${path}`); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r; };
const data = await (await get('exercises.json')).json();
const license = await (await get('LICENSE-DATA.md')).text();

rmSync('public/rx', { recursive: true, force: true });
mkdirSync('public/rx', { recursive: true });

const items = [], used = new Set(libIds), attached = new Set(), jobs = [];
// Mapped entries go first so they claim their exercise before any name match does.
const ordered = [...data.exercises].sort((a, b) => (b.id in MAP) - (a.id in MAP));
for (const x of ordered) {
  const flat = x.images?.flat ?? {};
  const poses = flat.start && flat.peak ? [flat.start, flat.peak] : flat.main ? [flat.main] : [];
  if (!poses.length || poses.some(p => !p.startsWith('images/flat/'))) continue; // free flat stills only
  let id = MAP[x.id] ?? (libIds.has(x.id) ? x.id : byNorm.get(norm(x.name_en)));
  if (id && attached.has(id)) id = undefined; // one picture set per exercise; later matches become their own entry
  const guide = {
    t: (x.primary_muscles || []).map(human).join(', '),
    s2: (x.secondary_muscles || []).map(human),
    d: x.description_en || '',
    st: x.instructions_en || [],
    fc: x.tips_en || [],
    i: poses.length,
  };
  let entry;
  if (id) entry = { id, ...guide };
  else {
    id = x.id;
    for (let n = 2; used.has(id); n++) id = `${x.id}-${n}`;
    const part = x.category === 'cardio' ? 'Cardio'
      : PART[x.body_part] ?? (x.primary_muscles || []).map(m => MUSCLE_PART.find(([re]) => re.test(m))?.[1]).find(Boolean) ?? 'Core';
    entry = { id, n: x.name_en, p: part, e: x.equipment ? EQUIP.find(([re]) => re.test(x.equipment))?.[1] ?? 'Bodyweight' : 'Bodyweight', ...guide };
  }
  used.add(id);
  attached.add(id);
  items.push(entry);
  poses.forEach((p, k) => jobs.push([p, `public/rx/${id}-${k}.webp`]));
}

// Download the pictures, a few at a time.
let done = 0;
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let j; (j = jobs.shift());) {
    writeFileSync(j[1], Buffer.from(await (await get(j[0])).arrayBuffer()));
    if (++done % 200 === 0) console.log(`${done} pictures`);
  }
}));

const out = { source: `https://github.com/${REPO}`, homepage: 'https://repdb.co', commit: COMMIT, items };
writeFileSync('src/data/repdb.json', JSON.stringify(out));
writeFileSync('src/data/repdb-LICENSE.md', license);
const added = items.filter(i => i.n).length;
console.log(`${items.length} RepDB exercises: ${items.length - added} matched ours, ${added} new; ${done} pictures in public/rx/`);
