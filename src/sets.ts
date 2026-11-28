/* Set types and the carry-down rule for the log page. */
import type { SetType } from './log/model';

export interface SetTypeInfo { key: SetType; name: string; glyph: string; cls: string; help: string }

export const SET_TYPES: SetTypeInfo[] = [
  { key: 'w', name: 'Warm-up set', glyph: 'W', cls: 'w', help: 'A lighter set to get ready. Left out of volume and personal records, and no rest timer starts after it.' },
  { key: '', name: 'Normal set', glyph: '1', cls: '', help: 'A regular working set. Counts toward volume and personal records.' },
  { key: 'f', name: 'Failure set', glyph: 'F', cls: 'f', help: 'A working set taken until you can’t do another clean rep. Counts like a normal set.' },
  { key: 'd', name: 'Drop set', glyph: 'D', cls: 'd', help: 'Done straight after the set above with less weight. Counts toward volume; the rest timer is skipped.' },
];

/** The number shown for a set: normal sets are numbered among themselves, others show a letter. */
export function setGlyphs(sets: { type: SetType }[]): string[] {
  let n = 0;
  return sets.map(s => s.type === '' ? String(++n) : SET_TYPES.find(t => t.key === s.type)!.glyph);
}

/** Which sets share values when carrying down: normal and failure sets copy each other;
    warm-ups and drop sets only copy their own kind. */
export const carryGroup = (t: SetType) => t === 'f' ? '' : t;

export const typeName = (t: SetType) => SET_TYPES.find(x => x.key === t)!.name.toLowerCase();
