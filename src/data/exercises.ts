import type { Exercise, ExerciseInfo, Template } from '../types';
import { slug } from '../util';
import everkinetic from './everkinetic.json';
import exdb from './exdb.json';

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

export const LIB: Exercise[] = RAW.map(([name, part, equip]) => ({ id: slug(name), name, part, equip }))
  .concat(DB.items.filter(x => !x.ours).map(x => ({ id: x.id, name: x.n, part: x.p, equip: x.e })))
  .concat(EK.items.filter(x => x.n).map(x => ({ id: x.id, name: x.n!, part: x.p!, equip: x.e! })));

/** Written guidance for an exercise. Free Exercise DB's is fuller (cues, mistakes, breathing), so it
    wins; Everkinetic's steps fill in where it has none. */
export const EXINFO: ReadonlyMap<string, ExerciseInfo> = new Map<string, ExerciseInfo>([
  ...EK.items.filter(x => x.st.length).map((x): [string, ExerciseInfo] => [x.id, {
    target: x.t, secondary: x.s2, steps: x.st, cues: [], mistakes: [], breathing: '', source: 'Everkinetic, CC BY-SA 4.0',
  }]),
  ...DB.items.map((x): [string, ExerciseInfo] => [x.id, {
    target: x.t, secondary: x.s2, steps: x.st, cues: x.fc, mistakes: x.cm, breathing: x.br, source: 'Free Exercise DB, MIT License',
  }]),
]);

/** Example templates, shown until the user edits or deletes them. */
export const SAMPLE_TEMPLATES: Template[] = ([
  ['t-push', 'Push', [['bench-press', 4], ['overhead-press', 3], ['incline-dumbbell-press', 3], ['lateral-raise', 3], ['triceps-pushdown', 3]]],
  ['t-pull', 'Pull', [['deadlift', 3], ['pull-up', 3], ['bent-over-row', 3], ['face-pull', 3], ['dumbbell-curl', 3]]],
  ['t-legs', 'Legs', [['squat', 4], ['romanian-deadlift', 3], ['leg-press', 3], ['lying-leg-curl', 3], ['standing-calf-raise', 4]]],
] as [string, string, [string, number][]][]).map(([id, name, items]) => ({
  id, name, sample: true, updatedAt: 0,
  items: items.map(([ex, n]) => ({ ex, sets: Array.from({ length: n }, () => ({ w: null, r: null, type: '' as const })) })),
}));
