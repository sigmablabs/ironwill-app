# Iron Will: Workout

A distraction-free, mobile-first workout tracker.

- Log sets with weight, reps and the previous session's numbers, with a rest timer after each set
- Routines with planned kg and reps per set (Push / Pull / Legs examples included), shareable as links
- History with duration, volume and PRs
- 503 built-in exercises, 496 with written guides (steps, plus form cues and common mistakes for most); 268 have two-position illustrated demos, and the rest of the original 58 keep stick-figure animations. Custom exercises too.
- kg / lb, light and dark themes

Vanilla TypeScript with Vite. No UI framework: screens render HTML strings and controls use `data-act` attributes. In code, routines are called templates (`Template`, `src/ui/templates.ts`).

## Develop

```bash
npm install
npm run dev
```

`npm run typecheck` runs the TypeScript compiler. `npm run build` typechecks, bundles everything into one file (`dist/index.html`), and writes `dist/ironlog.html`, the same page in the shape the Claude artifact host publishes.

## Layout

```
index.html            page markup: shell, sheets, icon sprite
src/
  main.ts             entry: wires events and boots
  styles.css          design tokens (light and dark) and all styles
  types.ts            data model
  state.ts            app state, local persistence, unit conversion
  cloud.ts            per-person sync through the artifact `db` capability
  stats.ts            previous sets, volume, best sets, PRs
  data/exercises.ts   exercise library and example templates
  demo/               form demos: movement patterns, stick-figure renderer, player
  ui/
    actions.ts        data-act click and input delegation
    shell.ts          sheets, toasts, confirm dialog
    app.ts            tabs and top-level rendering
    live.ts           in-progress workout
    history.ts, exercises.ts, templates.ts, picker.ts, settings.ts, workoutTab.ts
    timer.ts, wake.ts rest timer, workout clock, screen wake lock
scripts/artifact.mjs  converts the build to the artifact page shape
```

### Adding a feature

1. Render a control with `data-act="my-action"` (and any `data-*` it needs).
2. Register the handler in that screen's module: `actions({ 'my-action': el => { ... } })`.
3. Change state through `S`, then call `touch(key)` so it saves locally and syncs.

### Adding an exercise demo

Add a pose pair to `PAT` in `src/demo/patterns.ts` (or reuse one), then map the exercise id to it in `DEMO`.

## Data

Data is saved in the browser's local storage. When the page runs as a Claude artifact it also syncs to the viewer's account, privately under `data/users/<id>/`.

## Credits

Exercise names, categories, target muscles and written guides are imported from
[free-exercise-db-with-videos](https://github.com/harshvishu/free-exercise-db-with-videos)
(MIT License, Copyright (c) 2026 Arham Wani) by `npm run import:exdb`, pinned to commit `8df685f`.
The license text ships in `src/data/exdb-LICENSE.txt` and is shown under Settings → Credits.
The project's demo videos are not included: its video host returns 401 for every file.

Exercise illustrations (`public/ek/`) and some guides come from [Everkinetic](https://github.com/everkinetic/data)
by Greg Priday, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), imported by
`npm run import:everkinetic` from commit `6f3ce86`. The drawings are modified (white background removed,
lines recolored to follow the theme, start and end positions combined into one SVG) and remain under
CC BY-SA 4.0. The license text ships in `src/data/everkinetic-LICENSE.md`.
