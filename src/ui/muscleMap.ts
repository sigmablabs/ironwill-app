/* Muscle map: the body, front and back, with each worked muscle lit in the accent colour (brighter for
   more sets), and a sets-per-muscle list under it. */
import { BACK, FRONT, type Region } from '../data/body';
import { GROUPS, type Group } from '../data/muscles';
import { esc } from '../util';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Muscle map card for per-group set counts, or '' when nothing has muscle data. */
export function muscleMapHtml(sets: Map<Group, number>) {
  // Unknown groups (custom data) are skipped.
  const rows = [...sets].filter(([g, n]) => n > 0 && GROUPS[g]).sort((a, b) => b[1] - a[1] || GROUPS[a[0]].label.localeCompare(GROUPS[b[0]].label));
  if (!rows.length) return '';
  const max = rows[0][1];
  // A region shows its busiest group (the upper back region is both lats and upper back, say).
  const lit = new Map<Region, number>();
  for (const [g, n] of rows) for (const r of GROUPS[g].regions) lit.set(r, Math.max(lit.get(r) ?? 0, n / max));
  const view = (data: [Region, string[]][], dx: number) => data.map(([r, pts]) => {
    const k = lit.get(r);
    const style = k ? ` class="on" style="fill-opacity:${(0.35 + 0.65 * k).toFixed(2)}"` : '';
    return pts.map(p => `<polygon points="${p}"${style} transform="translate(${dx} 0)"/>`).join('');
  }).join('');
  return `<div class="card mmap">
    <b class="mmap-title">Muscle map</b>
    <svg class="body" viewBox="0 0 2100 2000" role="img" aria-label="Muscles worked: ${esc(rows.map(([g]) => GROUPS[g].label).join(', '))}">
      ${view(FRONT, 0)}${view(BACK, 1100)}
    </svg>
    <div class="mmap-head">Sets per muscle</div>
    <div class="mmap-rows">${rows.map(([g, n]) => `<span>${esc(GROUPS[g].label)}</span>
      <span class="bar"><i style="width:${(100 * n / max).toFixed(1)}%"></i></span><span class="num">${fmt(n)}</span>`).join('')}</div>
    <p class="muted small">Primary muscles count each working set in full, secondary muscles count half. Warm-ups are left out.</p>
  </div>`;
}
