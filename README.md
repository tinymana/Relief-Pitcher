# RELIEF

**Every pitch matters.** A baseball pitching career game by Tiny Mana Studios. Start as a high school freshman and see how far the arm goes.

Play: https://tinymana.github.io/Relief-Pitcher/

| Mode | What it is |
| --- | --- |
| Career | Four years of high school, college or the draft, six professional levels, free agency, retirement, Hall of Fame voting |
| Classic Relief | Walk into a jam, get out, face a worse one. Arcade scoring, streaks, high scores |
| Daily Challenge | One seeded jam a day, identical for everyone |
| Exhibition | Any of 30 clubs, any ballpark, any role |
| Bullpen | All sixteen pitches, no consequences |

## Controls

| | Touch | Keyboard and mouse | Xbox / PlayStation |
| --- | --- | --- | --- |
| Aim | Drag above the controls, or tap a spot | Drag, or arrows / WASD | Left stick or d-pad |
| Throw, set, release | Hold Throw, let go on the line (or tap twice) | Hold and release Space | A / ✕, or right trigger |
| Pick a pitch | Tap it | 1 to 7, Q and E | Bumpers |
| Take the sign / shake off | Buttons | F / G | X, Y / □, △ |
| Camera / pause | Buttons | C / Esc | View, Menu / Share, Options |
| Advanced Analog | Pull down, flick along the arrow | Drag the pad | Right stick down, then flick |

## Work on it

```
npm install
npm run dev            # local server
npm test               # rules, pitching, input, career, saves
npm run build          # type-check and build to dist/
npm run sim:balance    # pitch-engine numbers by level
npm run sim:careers -- 100 1 out.jsonl   # audit complete careers
```

Pushing to `main` runs the tests and deploys to GitHub Pages (Settings > Pages > Source must be "GitHub Actions").

More: [architecture](docs/ARCHITECTURE.md), [feature status](docs/STATUS.md), [assets and licences](docs/ASSETS.md), [changelog](CHANGELOG.md).
