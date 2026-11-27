import { DRAWINGS } from '../data/exercises';
import { $, esc } from '../util';
import { drawFront, drawSide, lerpPose } from './draw';
import { demoFor } from './patterns';

/* An exercise's demo is an Everkinetic drawing when one exists (two positions, alternating), else
   our stick-figure animation. Both share the card, the tap-to-pause stage and the state label. */

const DRAWING_MS = 1100; // time on each position

/** Demo card markup for an exercise, or '' when it has neither a drawing nor a stick figure.
    `withCues` false leaves out the short cue list when fuller written guidance is shown below. */
export function demoHtml(exId: string, withCues = true) {
  const P = demoFor(exId), drawing = DRAWINGS.has(exId);
  if (!P && !drawing) return '';
  return `<div class="card demo" id="demoCard">
    <div class="stage ${drawing ? 'ek' : ''}" data-act="demo-toggle" role="button" tabindex="0" aria-label="Pause or play the demo">
      ${drawing
        ? '<div class="ekart" id="demoArt" role="img" aria-label="Start and end positions of the movement, alternating"></div>'
        : '<svg id="demoSvg" viewBox="0 0 160 120" role="img" aria-label="Animated demonstration of the movement"></svg>'}
      <span class="state" id="demoState"></span>
    </div>
    ${drawing ? '<p class="credit" id="demoCredit">Illustration: Everkinetic, CC BY-SA 4.0 (recolored and animated)</p>' : ''}
    ${P && withCues ? `<div class="muscles">Works <b>${esc(P.muscles)}</b></div>
    <ol>${P.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    ${P?.note ? `<div class="muted small">${esc(P.note)}</div>` : ''}
  </div>`;
}

const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();

let demo: { paused: boolean; stop: () => void } | null = null;

/** Animate the demo rendered by demoHtml. Stops by itself once `sheet` closes or is re-rendered. */
export function startDemo(exId: string, sheet: HTMLElement) {
  demo?.stop();
  demo = null;
  if (DRAWINGS.has(exId)) startDrawing(exId, sheet);
  else startStick(exId, sheet);
  renderState();
}

function startStick(exId: string, sheet: HTMLElement) {
  const P = demoFor(exId), svg = $<SVGSVGElement>('#demoSvg');
  if (!P || !svg) return;
  const draw = P.view === 'front' ? drawFront : drawSide;
  const b = { ...P.a, ...P.b };
  let phase = 0, last = performance.now(), raf = 0;
  const d = demo = { paused: reduceMotion, stop: () => cancelAnimationFrame(raf) };
  const frame = (now: number) => {
    if (demo !== d || !svg.isConnected || !sheet.classList.contains('open')) { if (demo === d) demo = null; return; }
    const dt = Math.min(100, now - last);
    last = now;
    if (!d.paused) phase = (phase + dt / (P.dur || 2600)) % 1;
    svg.innerHTML = draw(P, lerpPose(P.a, b, 0.5 - 0.5 * Math.cos(2 * Math.PI * phase)));
    raf = requestAnimationFrame(frame);
  };
  svg.innerHTML = draw(P, P.a);
  // The sheet opens on the next frame, so wait a beat before the open check runs.
  setTimeout(() => { if (demo === d) raf = requestAnimationFrame(frame); }, 50);
}

function startDrawing(exId: string, sheet: HTMLElement) {
  const art = $('#demoArt');
  if (!art) return;
  let timer = 0;
  const d = demo = { paused: reduceMotion, stop: () => clearInterval(timer) };
  // The drawing is one of the page's own published files, fetched on first view (and then cached).
  fetch(`ek/${encodeURIComponent(exId)}.svg`)
    .then(r => r.ok ? r.text() : Promise.reject(new Error(String(r.status))))
    .then(svg => {
      if (demo !== d || !art.isConnected) return;
      if (!svg.trimStart().startsWith('<svg')) throw new Error('not an svg');
      art.innerHTML = svg;
      cropToFigure(art.querySelector('svg')!);
      timer = window.setInterval(() => {
        if (demo !== d || !art.isConnected || !sheet.classList.contains('open')) { d.stop(); if (demo === d) demo = null; return; }
        if (!d.paused) art.classList.toggle('alt');
      }, DRAWING_MS);
    })
    .catch(() => {
      if (demo !== d || !art.isConnected) return;
      demo = null;
      // Fall back to the stick figure where we have one; otherwise drop the card.
      const P = demoFor(exId), card = $('#demoCard');
      if (!P) { card?.remove(); return; }
      art.outerHTML = '<svg id="demoSvg" viewBox="0 0 160 120" role="img" aria-label="Animated demonstration of the movement"></svg>';
      card?.querySelector('.stage')?.classList.remove('ek');
      $('#demoCredit')?.remove();
      startStick(exId, sheet);
      renderState();
    });
}

/** The source drawings carry wide empty margins. Shrink the outer viewBox to the union of both
    positions' line art (plus a little padding), so the figure fills the stage without the frames
    shifting against each other. Each position is a nested <svg> scaled into the outer box with
    the default xMidYMid meet, so its bounds map across by that scale and centering offset. */
function cropToFigure(outer: SVGSVGElement) {
  try {
    const [, , W, H] = outer.getAttribute('viewBox')!.split(/\s+/).map(Number);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const inner of outer.querySelectorAll<SVGSVGElement>(':scope > svg')) {
      const [, , w, h] = inner.getAttribute('viewBox')!.split(/\s+/).map(Number);
      const s = Math.min(W / w, H / h), ox = (W - w * s) / 2, oy = (H - h * s) / 2;
      const b = inner.querySelector('g')!.getBBox();
      if (!b.width || !b.height) continue;
      x0 = Math.min(x0, ox + b.x * s); y0 = Math.min(y0, oy + b.y * s);
      x1 = Math.max(x1, ox + (b.x + b.width) * s); y1 = Math.max(y1, oy + (b.y + b.height) * s);
    }
    if (!isFinite(x0)) return;
    const pad = Math.max(x1 - x0, y1 - y0) * 0.04;
    outer.setAttribute('viewBox', `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`);
  } catch { /* keep the original framing */ }
}

function renderState() {
  const el = $('#demoState');
  if (el) el.textContent = demo?.paused ? 'Tap to play' : '';
}

export function toggleDemo() {
  if (!demo) return;
  demo.paused = !demo.paused;
  renderState();
}
