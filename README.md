# Iron Will: Workout

A workout log that isn't another app. You plan, adjust and review your training with Claude in chat;
the only screen is the log you fill in at the gym.

1. **Plan in chat.** Goals, split, progression, swaps: agreed with Claude and kept as the program.
2. **Start a workout.** Claude writes today's session (exercises, sets, targets, rest, cues, last
   time's numbers) to the log page's database.
3. **Log.** Open the page on your phone: tick sets, adjust weights and reps, leave notes. Everything
   saves as you go.
4. **Review.** Claude reads the logged session back and adjusts the program.

The page is a published Claude artifact (`dist/ironlog.html`), private to you. How Claude plans,
writes and reads sessions, and the data schema, are in [COACHING.md](COACHING.md).

Vanilla TypeScript with Vite, no UI framework: the view renders HTML strings and controls use
`data-act` attributes.

## Develop

```bash
npm install
npm run dev          # the page, at localhost (no database outside Claude: it says so)
npm run typecheck
npm run build        # dist/ironlog.html, in the shape the artifact host publishes
npm run coach -- find bench press      # Claude's planning tools, see COACHING.md
```

## Layout

```
index.html            page shell: view, rest bar, dialog, toast, icon sprite
src/
  main.ts             entry
  log/model.ts        session schema and sync with the artifact database
  log/view.ts         the log page: planned, active and done states
  sets.ts             set types (warm-up, failure, drop) and carry-down
  ui/                 event delegation, dialog and toasts, rest timer, wake lock, pull to refresh,
                      set-type picker, muscle map
  data/exercises.ts   exercise library (used by `npm run coach`, not shipped in the page)
  data/muscles.ts     muscle groups and the mapping from every source's muscle names
  data/body.ts        body outline for the muscle map
scripts/
  coach.ts            Claude's CLI: find exercises, build sessions, report on logged ones
  artifact.mjs        converts the build to the artifact page shape
  import-*.mjs        exercise library imports
```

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

Exercise data by [RepDB](https://repdb.co): colour exercise pictures (start and peak poses), names,
target muscles, steps and tips from the [RepDB free tier](https://github.com/RepDB/exercise-dataset),
pinned to commit `240f802`, used under the RepDB Free Tier License. That license allows use inside the
app with this credit but forbids republishing the dataset, so it is **not committed here**: run
`npm run import:repdb` to download it into `src/data/repdb.json` and `public/rx/` (both git-ignored).
Without it the app builds and runs, just without those exercises and pictures.

The muscle map's body outline (`src/data/body.ts`) is the polygon data from
[react-body-highlighter](https://github.com/giavinh79/react-body-highlighter) (MIT License,
Copyright (c) 2020 GV79), commit `28035c2`. The license text ships in `src/data/body-LICENSE.txt`
and is shown under Settings → Credits.
