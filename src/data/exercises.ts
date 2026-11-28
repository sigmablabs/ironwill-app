/* The exercise library: ids, names, body parts, equipment, muscle groups and written guides. The log
   page doesn't load it; Claude uses it (npm run coach) to plan sessions with consistent ids. */
import { slug } from '../util';
import { groupsOf, type Group } from './muscles';

export interface Exercise { id: string; name: string; part: string; equip: string }

/** Written guidance from the imported exercise library. */
export interface ExerciseInfo {
  target: string;
  secondary: string[];
  steps: string[];
  cues: string[];
  mistakes: string[];
  breathing: string;
  /** Credit line for where the guide comes from. */
  source: string;
}
import everkinetic from './everkinetic.json';
import exdb from './exdb.json';
import repdb from 'virtual:repdb';

export const PARTS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio'] as const;

const RAW: [name: string, part: string, equip: string][] = [
  ['Bench Press', 'Chest', 'Barbell'], ['Incline Bench Press', 'Chest', 'Barbell'], ['Dumbbell Bench Press', 'Chest', 'Dumbbell'],
  ['Incline Dumbbell Press', 'Chest', 'Dumbbell'], ['Chest Fly', 'Chest', 'Dumbbell'], ['Cable Crossover', 'Chest', 'Cable'],
  ['Chest Dip', 'Chest', 'Bodyweight'], ['Push Up', 'Chest', 'Bodyweight'], ['Machine Chest Press', 'Chest', 'Machine'],
  ['Deadlift', 'Back', 'Barbell'], ['Bent Over Row', 'Back', 'Barbell'], ['Pull Up', 'Back', 'Bodyweight'], ['Chin Up', 'Back', 'Bodyweight'],
  ['Lat Pulldown', 'Back', 'Cable'], ['Seated Cable Row', 'Back', 'Cable'], ['Dumbbell Row', 'Back', 'Dumbbell'],
  ['T-Bar Row', 'Back', 'Barbell'], ['Face Pull', 'Back', 'Cable'], ['Rack Pull', 'Back', 'Barbell'], ['Back Extension', 'Back', 'Bodyweight'],
  ['Squat', 'Legs', 'Barbell'], ['Front Squat', 'Legs', 'Barbell'], ['Romanian Deadlift', 'Legs', 'Barbell'], ['Leg Press', 'Legs', 'Machine'],
  ['Bulgarian Split Squat', 'Legs', 'Dumbbell'], ['Walking Lunge', 'Legs', 'Dumbbell'], ['Leg Extension', 'Legs', 'Machine'],
  ['Lying Leg Curl', 'Legs', 'Machine'], ['Seated Leg Curl', 'Legs', 'Machine'], ['Hip Thrust', 'Legs', 'Barbell'],
  ['Goblet Squat', 'Legs', 'Dumbbell'], ['Standing Calf Raise', 'Legs', 'Machine'], ['Seated Calf Raise', 'Legs', 'Machine'], ['Hack Squat', 'Legs', 'Machine'],
  ['Overhead Press', 'Shoulders', 'Barbell'], ['Seated Dumbbell Press', 'Shoulders', 'Dumbbell'], ['Lateral Raise', 'Shoulders', 'Dumbbell'],
  ['Cable Lateral Raise', 'Shoulders', 'Cable'], ['Rear Delt Fly', 'Shoulders', 'Dumbbell'], ['Arnold Press', 'Shoulders', 'Dumbbell'],
  ['Upright Row', 'Shoulders', 'Barbell'], ['Shrug', 'Shoulders', 'Dumbbell'],
  ['Barbell Curl', 'Arms', 'Barbell'], ['Dumbbell Curl', 'Arms', 'Dumbbell'], ['Hammer Curl', 'Arms', 'Dumbbell'], ['Preacher Curl', 'Arms', 'EZ Bar'],
  ['Cable Curl', 'Arms', 'Cable'], ['Triceps Pushdown', 'Arms', 'Cable'], ['Skull Crusher', 'Arms', 'EZ Bar'],
  ['Overhead Triceps Extension', 'Arms', 'Cable'], ['Close Grip Bench Press', 'Arms', 'Barbell'], ['Triceps Dip', 'Arms', 'Bodyweight'],
  ['Hanging Leg Raise', 'Core', 'Bodyweight'], ['Cable Crunch', 'Core', 'Cable'], ['Ab Wheel Rollout', 'Core', 'Bodyweight'],
  ['Russian Twist', 'Core', 'Bodyweight'], ['Crunch', 'Core', 'Bodyweight'], ['Pallof Press', 'Core', 'Cable'],
];

/* Imported library (scripts/import-exdb.mjs). Entries marked `ours` add instructions to one of the
   exercises above; the rest are new exercises. */
interface ExdbItem { id: string; ours?: boolean; n: string; p: string; e: string; t: string; s2: string[]; st: string[]; fc: string[]; cm: string[]; br: string }
const DB = exdb as { source: string; items: ExdbItem[] };
export const EXDB_SOURCE = DB.source;

/* Everkinetic drawings (scripts/import-everkinetic.mjs), one SVG per exercise in public/ek/.
   Entries with a name are new exercises; the rest add a drawing to an existing one. */
interface EkItem { id: string; n?: string; p?: string; e?: string; t: string; s2: string[]; st: string[] }
const EK = everkinetic as { source: string; items: EkItem[] };
export const EK_SOURCE = EK.source;
/** Exercises with a two-position drawing at ek/<id>.svg. */
export const DRAWINGS: ReadonlySet<string> = new Set(EK.items.map(x => x.id));

/* RepDB free tier (scripts/import-repdb.mjs): colour pictures, a start and a peak pose (or one pose
   for holds), at rx/<id>-<n>.webp. Entries with a name are new exercises; the rest add pictures to
   an existing one. Its license requires the visible "Exercise data by RepDB (repdb.co)" credit. */
export const REPDB_HOME = repdb.homepage || 'https://repdb.co';
/** Exercise id → number of RepDB pictures (1 or 2). */
export const PICTURES: ReadonlyMap<string, number> = new Map(repdb.items.map(x => [x.id, x.i]));

export const LIB: Exercise[] = RAW.map(([name, part, equip]) => ({ id: slug(name), name, part, equip }))
  .concat(DB.items.filter(x => !x.ours).map(x => ({ id: x.id, name: x.n, part: x.p, equip: x.e })))
  .concat(EK.items.filter(x => x.n).map(x => ({ id: x.id, name: x.n!, part: x.p!, equip: x.e! })))
  .concat(repdb.items.filter(x => x.n).map(x => ({ id: x.id, name: x.n!, part: x.p!, equip: x.e! })));

/** Written guidance for an exercise. Free Exercise DB's is fuller (cues, mistakes, breathing), so it
    wins; then RepDB's (steps and tips); Everkinetic's steps fill in where neither has one. */
export const EXINFO: ReadonlyMap<string, ExerciseInfo> = new Map<string, ExerciseInfo>([
  ...EK.items.filter(x => x.st.length).map((x): [string, ExerciseInfo] => [x.id, {
    target: x.t, secondary: x.s2, steps: x.st, cues: [], mistakes: [], breathing: '', source: 'Everkinetic, CC BY-SA 4.0',
  }]),
  ...repdb.items.filter(x => x.st.length).map((x): [string, ExerciseInfo] => [x.id, {
    target: x.t, secondary: x.s2, steps: x.st, cues: x.fc, mistakes: [], breathing: '', source: 'RepDB (repdb.co)',
  }]),
  ...DB.items.map((x): [string, ExerciseInfo] => [x.id, {
    target: x.t, secondary: x.s2, steps: x.st, cues: x.fc, mistakes: x.cm, breathing: x.br, source: 'Free Exercise DB, MIT License',
  }]),
]);

/** Muscle groups an exercise works: `p` primary, `s` secondary (never repeating a primary one).
    RepDB's muscle data is the most consistent, so it wins; then Free Exercise DB, then Everkinetic. */
export const MUSCLES: ReadonlyMap<string, { p: Group[]; s: Group[] }> = new Map(
  [...EK.items, ...DB.items, ...repdb.items].map(x => {
    const p = groupsOf([x.t]);
    return [x.id, { p, s: groupsOf(x.s2).filter(g => !p.includes(g)) }] as const;
  }).filter(([, m]) => m.p.length),
);
