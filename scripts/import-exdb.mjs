// Imports the exercise library from free-exercise-db-with-videos (MIT, Arham Wani) into
// src/data/exdb.json: names, categories, target muscles and written guidance. The project's
// demo videos are left out: its video host answers 401 for every file (checked 2026-11-26).
// Run with `npm run import:exdb`. The output is committed so builds never need the network, and
// the source is pinned to one commit so re-running gives the same result.
//
// Our own 58 exercises keep their ids (workout history refers to them). Where one of them is the
// same movement as a dataset entry, it gains that entry's instructions (OURS below). The
// remaining dataset entries are added as new built-in exercises.
import { readFileSync, writeFileSync } from 'node:fs';

const REPO = 'harshvishu/free-exercise-db-with-videos';
const COMMIT = '8df685fb8ed07dc2e35f6f81da9dcdc7219109c6';
const RAW = `https://raw.githubusercontent.com/${REPO}/${COMMIT}`;

/** Our exercise id → dataset name, only where the movement is genuinely the same. */
const OURS = {
  'bench-press': 'Barbell Bench Press',
  'incline-bench-press': 'Barbell Incline Bench Press',
  'incline-dumbbell-press': 'Dumbbell Incline Bench Press',
  'chest-fly': 'Dumbbell Fly',
  'cable-crossover': 'Cable Standing Fly',
  'chest-dip': 'Chest Dips',
  'push-up': 'Push-Up',
  'pull-up': 'Shoulder-Width Pull-Up',
  'chin-up': 'Close Grip Chin-Up',
  'lat-pulldown': 'Wide Grip Cable Lat Pulldown',
  'seated-cable-row': 'Seated Cable Row (V-Grip)',
  'dumbbell-row': 'Dumbbell Bent-Over Row',
  't-bar-row': 'Lever T-Bar Row',
  'back-extension': '45 Degree Hyperextension',
  'squat': 'Barbell Back Squat',
  'front-squat': 'Barbell Front Squat',
  'leg-extension': 'Lever Leg Extension',
  'lying-leg-curl': 'Lever Lying Leg Curl',
  'seated-leg-curl': 'Lever Seated Leg Curl',
  'goblet-squat': 'Dumbbell Goblet Squat',
  'standing-calf-raise': 'Lever Standing Calf Raise',
  'seated-calf-raise': 'Lever Seated Calf Raise',
  'hack-squat': 'Sled Hack Squat',
  'overhead-press': 'Military Press',
  'seated-dumbbell-press': 'Seated Dumbbell Shoulder Press',
  'lateral-raise': 'Dumbbell Lateral Raise',
  'cable-lateral-raise': 'Cable Lateral Raise',
  'arnold-press': 'Dumbbell Arnold Press',
  'shrug': 'Dumbbell Shrug',
  'barbell-curl': 'Barbell Curl',
  'dumbbell-curl': 'Dumbbell Biceps Curl',
  'triceps-pushdown': 'Cable Triceps Pushdown',
  'skull-crusher': 'EZ Bar Lying Triceps Extension',
  'overhead-triceps-extension': 'Cable Rope Overhead Triceps Extension',
  'close-grip-bench-press': 'Barbell Close Grip Bench Press',
  'triceps-dip': 'Triceps Dips',
  'hanging-leg-raise': 'Hanging Straight Leg Raise',
  'cable-crunch': 'Cable Kneeling Crunch',
  'crunch': 'Floor Crunch',
};

const PART = {
  back: 'Back', chest: 'Chest', shoulders: 'Shoulders', 'upper arms': 'Arms', 'lower arms': 'Arms',
  'upper legs': 'Legs', 'lower legs': 'Legs', hips: 'Legs', waist: 'Core', cardio: 'Cardio',
};
const EQUIP = {
  'body weight': 'Bodyweight', 'leverage machine': 'Machine', 'sled machine': 'Machine', 'smith machine': 'Smith Machine',
  'ez barbell': 'EZ Bar', 'stability ball': 'Stability Ball', band: 'Band', barbell: 'Barbell', cable: 'Cable',
  dumbbell: 'Dumbbell', kettlebell: 'Kettlebell', rope: 'Rope', weighted: 'Weighted',
};

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const clean = a => (a || []).map(s => String(s).trim()).filter(Boolean);

// Our ids and names, read from the library source so collisions are caught.
const ours = [...readFileSync('src/data/exercises.ts', 'utf8').matchAll(/\['([^']+)', '(\w+)', '([^']+)'\]/g)]
  .map(m => ({ id: slug(m[1]), name: m[1] }));
const ourIds = new Set(ours.map(o => o.id));
for (const id of Object.keys(OURS)) if (!ourIds.has(id)) throw new Error(`OURS names unknown id ${id}`);

const res = await fetch(`${RAW}/data/exercises.json`);
if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
const data = await res.json();
const license = await (await fetch(`${RAW}/LICENSE`)).text();

const byName = new Map();
for (const x of data) if (!byName.has(x.name)) byName.set(x.name, x); // three names repeat; keep the first
for (const [id, n] of Object.entries(OURS)) if (!byName.has(n)) throw new Error(`OURS ${id} → unknown dataset name "${n}"`);
const mappedNames = new Map(Object.entries(OURS).map(([id, n]) => [n, id]));

const usedIds = new Set(ourIds), usedNames = new Set(ours.map(o => o.name.toLowerCase()));
const items = [];
for (const x of byName.values()) {
  const equip = EQUIP[x.equipment] ?? x.equipment;
  let id = mappedNames.get(x.name), name = x.name;
  if (!id) {
    id = slug(x.name);
    if (usedIds.has(id)) id = `${id}-${slug(equip)}`;
    for (let n = 2; usedIds.has(id); n++) id = `${slug(x.name)}-${n}`;
    if (usedNames.has(name.toLowerCase())) name = `${name} (${equip})`;
    usedIds.add(id);
    usedNames.add(name.toLowerCase());
  }
  items.push({
    id, ours: mappedNames.has(x.name) || undefined,
    n: name, p: PART[x.bodyPart] ?? 'Core', e: equip,
    t: x.target, s2: clean(x.secondaryMuscles),
    st: clean(x.steps), fc: clean(x.formCues), cm: clean(x.commonMistakes), br: (x.breathing || '').trim(),
  });
}

const out = { source: `https://github.com/${REPO}`, commit: COMMIT, license: 'MIT', items };
writeFileSync('src/data/exdb.json', JSON.stringify(out));
writeFileSync('src/data/exdb-LICENSE.txt', license);
const added = items.filter(i => !i.ours).length;
console.log(`exdb.json: ${items.length} entries (${items.length - added} matched to ours, ${added} new), ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
