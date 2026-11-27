// Imports Everkinetic's exercise illustrations (CC BY-SA 4.0, Greg Priday, everkinetic.com) as
// motion demos. Run with `npm run import:everkinetic`; the source is pinned to one commit and the
// output is committed, so builds never need the network.
//
// Each Everkinetic exercise has two drawings: the relaxed (start) and tensed (end) position. They are
// combined into one SVG per exercise in public/ek/<exercise id>.svg, with the white background layer
// removed and the lines drawn in currentColor so they follow the app's theme. These are modified
// versions of the originals and stay under CC BY-SA 4.0.
//
// Drawings attach to our exercises where the movement is the same (MAP below, plus exact name
// matches). Everkinetic exercises with no counterpart are added as new exercises, with their steps.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const REPO = 'everkinetic/data';
const COMMIT = '6f3ce86eb79b17e7bbaf588b7960149725bc8fc7';
const RAW = `https://raw.githubusercontent.com/${REPO}/${COMMIT}`;

/** Everkinetic id_num → our exercise id, for the same movement under a different name. */
const MAP = {
  '0099': 'deadlift', '0118': 'romanian-deadlift', '0122': 'squat', '0138': 'front-squat', '0123': 'hack-squat',
  '0130': 'dumbbell-squat', '0018': 'lateral-raise', '0014': 'upright-row', '0005': 'shrug',
  '0026': 'barbell-underhand-bent-over-row', '0024': 'dumbbell-rear-delt-row', '0032': 'rear-delt-fly',
  '0049': 'close-grip-bench-press', '0056': 'chest-fly', '0066': 'machine-chest-press', '0059': 'dumbbell-incline-hammer-press',
  '0093': 'reverse-grip-cable-lat-pulldown', '0092': 'cable-straight-arm-pulldown', '0091': 'pull-up-wide-grip',
  '0096': 'cable-close-grip-lat-pulldown', '0100': 'smith-machine-deadlift', '0107': 'dumbbell-deadlift',
  '0103': 'back-extension', '0109': 'glute-bridge', '0117': 'lying-leg-curl', '0143': 'close-feet-leg-press',
  '0152': 'dumbbell-sumo-squat', '0156': 'lever-seated-hip-abduction', '0157': 'lever-seated-hip-adduction',
  '0158': 'weighted-sissy-squat', '0172': 'triceps-dip', '0171': 'lever-seated-dip', '0183': 'skull-crusher',
  '0188': 'close-grip-push-up', '0205': 'triceps-pushdown', '0204': 'dumbbell-kickback',
  '0192': 'dumbbell-seated-triceps-extension', '0165': 'cable-lying-triceps-extension',
  '0166': 'cable-standing-one-arm-triceps-extension', '0210': 'lever-triceps-extension',
  '0211': 'barbell-curl', '0212': 'cable-curl', '0224': 'dumbbell-curl', '0227': 'hammer-curl', '0226': 'ez-bar-biceps-curl',
  '0239': 'preacher-curl', '0236': 'lever-preacher-curl', '0214': 'dumbbell-incline-curl', '0225': 'dumbbell-prone-incline-curl',
  '0215': 'barbell-prone-incline-curl', '0235': 'supine-dumbbell-biceps-curl', '0252': 'dumbbell-one-arm-zottman-preacher-curl',
  '0247': 'cable-one-arm-curl', '0279': 'seated-calf-raise', '0282': 'standing-calf-raise', '0276': 'dumbbell-seated-calf-raise',
  '0274': 'band-standing-calf-raise', '0273': 'sled-45-degree-calf-press', '0286': 'ab-wheel-rollout',
};

/** Entries whose number belongs to another exercise, so their drawings would be wrong.
    'Tate Press' is listed as 0020, which is Back Flys with Exercise Band's number. */
const SKIP = new Set(['Tate Press']);

const PART = [
  [/chest/, 'Chest'], [/biceps|triceps|forearm/, 'Arms'], [/shoulder|delt|trapez|neck/, 'Shoulders'],
  [/lats|back/, 'Back'], [/quad|hamstring|glut|calves|calf|adduct|abduct/, 'Legs'], [/abdom|oblique/, 'Core'],
];
const EQUIP = [
  [/smith/, 'Smith Machine'], [/barbell|bar$|olympic|ez bar/, 'Barbell'], [/dumb+el/, 'Dumbbell'], [/cable/, 'Cable'],
  [/machine/, 'Machine'], [/band/, 'Band'], [/ball|bosu|dome/, 'Stability Ball'], [/plate|weight/, 'Weighted'],
];

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const tidy = t => t.replace(/[’']s\b/g, 's').replace(/\bFly's\b/g, 'Flys').replace(/\s+/g, ' ').trim();
const SYN = [[/fly'?s|flyes|flys/g, 'fly'], [/dumbell/g, 'dumbbell'], [/push ?ups?/g, 'push up'], [/pull ?ups?/g, 'pull up'],
  [/chin ?ups?/g, 'chin up'], [/\b(crunch|press)es\b/g, '$1'], [/\bdead ?lifts?\b/g, 'deadlift'],
  [/\b(row|raise|shrug|curl|extension|squat|lunge|dip|kickback|dumbbell)s\b/g, '$1']];
const norm = s => {
  s = s.toLowerCase().replace(/’/g, "'");
  for (const [a, b] of SYN) s = s.replace(a, b);
  return [...new Set(s.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !['with', 'a', 'the', 'and', 'on', 'of'].includes(w)))].sort().join(' ');
};

// Our library: the hand-written exercises plus the imported ones (src/data/exdb.json).
const ours = [...readFileSync('src/data/exercises.ts', 'utf8').matchAll(/\['([^']+)', '(\w+)', '([^']+)'\]/g)].map(m => ({ id: slug(m[1]), name: m[1] }));
const exdb = JSON.parse(readFileSync('src/data/exdb.json', 'utf8')).items.filter(x => !x.ours).map(x => ({ id: x.id, name: x.n }));
const lib = [...ours, ...exdb];
const libIds = new Set(lib.map(e => e.id));
for (const [k, id] of Object.entries(MAP)) if (!libIds.has(id)) throw new Error(`MAP ${k} → unknown id ${id}`);
const byNorm = new Map(lib.map(e => [norm(e.name), e.id]));

const get = async path => { const r = await fetch(`${RAW}/${path}`); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.text(); };
const ek = JSON.parse(await get('exercises.json'));
const license = await get('LICENSE.md');

/** Pull the viewBox and the line-art out of one Everkinetic SVG: every group that isn't the white
    background layer (the lines are #333 in most drawings, other dark grays in a few). */
function frame(svg) {
  const vb = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const lines = [...svg.matchAll(/<g fill="([^"]+)">([\s\S]*?)<\/g>/g)]
    .filter(m => !/^(#fff|#ffffff|white)$/i.test(m[1])).map(m => m[2]).join('');
  if (!lines) throw new Error('no line-art group');
  return { w: vb[2], h: vb[3], body: lines };
}

/** Both positions in one SVG; the app shows one at a time by class. */
function combine(a, b) {
  const W = Math.max(a.w, b.w), H = Math.max(a.h, b.h);
  const nest = (f, cls) => `<svg class="${cls}" viewBox="0 0 ${f.w} ${f.h}" width="${W}" height="${H}"><g fill="currentColor">${f.body}</g></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${nest(a, 'f0')}${nest(b, 'f1')}</svg>`;
}

rmSync('public/ek', { recursive: true, force: true });
mkdirSync('public/ek', { recursive: true });

const attached = new Map(), items = [], used = new Set(libIds);
let missing = 0;
for (const x of ek) {
  if (SKIP.has(x.title)) continue;
  let a, b;
  try { [a, b] = await Promise.all([get(`dist/svg/${x.id_num}-relaxation.svg`), get(`dist/svg/${x.id_num}-tension.svg`)]); }
  catch { missing++; continue; }
  let id = MAP[x.id_num] ?? byNorm.get(norm(x.title));
  if (id && attached.has(id)) continue; // one drawing per exercise; the first match wins
  // Written steps travel with every drawing; the app uses them where it has no other guide.
  const guide = { t: x.primary || '', s2: (x.secondary || []).filter(Boolean), st: (x.steps || []).map(s => String(s).trim()).filter(Boolean) };
  if (id) items.push({ id, ...guide });
  else {
    const name = tidy(x.title);
    id = slug(name);
    for (let n = 2; used.has(id); n++) id = `${slug(name)}-${n}`;
    used.add(id);
    // Body part from the primary muscle; secondary muscles only decide when there is no primary.
    const partOf = m => PART.find(([re]) => re.test(String(m || '').toLowerCase()))?.[1];
    const equip = (x.equipment || []).join(' ').toLowerCase();
    items.push({
      id, n: name,
      p: partOf(x.primary) ?? (x.secondary || []).map(partOf).find(Boolean) ?? 'Core',
      e: EQUIP.find(([re]) => re.test(equip))?.[1] ?? 'Bodyweight',
      ...guide,
    });
  }
  attached.set(id, x.id_num);
  writeFileSync(`public/ek/${id}.svg`, combine(frame(a), frame(b)));
}

// Entries with a name (`n`) are new exercises; the rest add a drawing to an existing one.
const out = { source: `https://github.com/${REPO}`, commit: COMMIT, license: 'CC-BY-SA-4.0', items };
const added = items.filter(i => i.n);
writeFileSync('src/data/everkinetic.json', JSON.stringify(out));
writeFileSync('src/data/everkinetic-LICENSE.md', license);
console.log(`${attached.size} drawings (${attached.size - added.length} on existing exercises, ${added.length} new exercises), ${missing} skipped without both drawings`);
