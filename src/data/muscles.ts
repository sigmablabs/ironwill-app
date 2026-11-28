import type { Region } from './body';

/* One muscle vocabulary for every exercise source. The imports name muscles freely ("gluteus
   maximus", "glutes", "gluts", "rear deltoids", "lats", ...); groupOf folds each name into one of the
   groups below, which is what search, stats and the muscle map count by. */

export const GROUPS = {
  chest: { label: 'Chest', regions: ['chest'] },
  shoulders: { label: 'Shoulders', regions: ['front-deltoids', 'back-deltoids'] },
  biceps: { label: 'Biceps', regions: ['biceps'] },
  triceps: { label: 'Triceps', regions: ['triceps'] },
  forearms: { label: 'Forearms', regions: ['forearm'] },
  abs: { label: 'Abs', regions: ['abs'] },
  obliques: { label: 'Obliques', regions: ['obliques'] },
  traps: { label: 'Traps', regions: ['trapezius', 'neck'] },
  lats: { label: 'Lats', regions: ['upper-back'] },
  upperBack: { label: 'Upper Back', regions: ['upper-back'] },
  lowerBack: { label: 'Lower Back', regions: ['lower-back'] },
  glutes: { label: 'Glutes', regions: ['gluteal'] },
  hipFlexors: { label: 'Hip Flexors', regions: ['abductors'] }, // the body art's front hip/groin region
  adductors: { label: 'Adductors', regions: ['adductor', 'abductors'] },
  quads: { label: 'Quads', regions: ['quadriceps'] },
  hamstrings: { label: 'Hamstrings', regions: ['hamstring'] },
  calves: { label: 'Calves', regions: ['calves', 'left-soleus', 'right-soleus'] },
  neck: { label: 'Neck', regions: ['neck'] },
} satisfies Record<string, { label: string; regions: Region[] }>;

export type Group = keyof typeof GROUPS;

/** Name patterns, checked in order: the first match wins. Names that name no muscle ("full body",
    "cardiovascular system", "varies by machine") match nothing and are left out. */
const RULES: [RegExp, Group][] = [
  [/\b(lower|middle) trap/, 'upperBack'],
  [/trap/, 'traps'],
  [/sternocleido|scalene|neck/, 'neck'],
  [/pector|chest|serratus/, 'chest'],
  [/delt|should|rotator|supraspinatus/, 'shoulders'],
  [/bicep|bicpe|\bbrachialis/, 'biceps'],
  [/tricep|anconeus/, 'triceps'],
  [/forearm|brachioradialis|carpi|wrist|grip/, 'forearms'],
  [/oblique/, 'obliques'],
  [/abdomin|\babs\b|core|intercostal/, 'abs'],
  [/lat(s|issimus)\b|teres major/, 'lats'],
  [/rhomboid|rhoboid|middle back|upper back|infraspinatus|teres minor|^back$/, 'upperBack'],
  [/erector|lower back|lumborum|spin/, 'lowerBack'],
  [/hip flexor|iliopsoas|psoas|rectus femoris/, 'hipFlexors'],
  [/abductor|glut|piriformis|tensor fasciae/, 'glutes'],
  [/adductor|groin|gracilis/, 'adductors'],
  [/quad|vastus/, 'quads'],
  [/hamstring/, 'hamstrings'],
  [/calf|calves|gastrocnemius|soleus|tibialis|peroneal|ankle|achilles/, 'calves'],
];

export function groupOf(name: string): Group | null {
  const s = name.toLowerCase().replace(/_/g, ' ').trim();
  if (s.startsWith('varies')) return null; // "varies by machine (legs, glutes, arms)" names no one muscle
  return RULES.find(([re]) => re.test(s))?.[1] ?? null;
}

/** Groups for a list of muscle names, without repeats, in first-seen order. */
export function groupsOf(names: string[]): Group[] {
  return [...new Set(names.flatMap(n => n.split(/,\s*/)).map(groupOf).filter((g): g is Group => !!g))];
}
