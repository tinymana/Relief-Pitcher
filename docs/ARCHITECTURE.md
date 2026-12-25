# Architecture

The rule that holds everything together: **simulation decides, rendering performs.** Nothing under `src/sim` or `src/career` touches the DOM, WebGL or audio, so the same code runs in the game, the tests and the 1,000-career audit.

| Folder | Job |
| --- | --- |
| `src/sim` | Pitch and batted-ball physics, batter AI, fielding, scoring rules, appearances |
| `src/career` | The universe (`world`), the player (`hero`), the calendar and decisions (`career`), one team game (`usergame`) |
| `src/modes` | Classic, Daily, Exhibition and Bullpen setups, arcade scoring |
| `src/input` | Keyboard and controller mapping, the three release mechanics |
| `src/render` | Athletes, ballparks, cameras, replays |
| `src/audio` | Synthesised sound, commentary |
| `src/ui` | Screens and the match overlay |
| `src/save` | IndexedDB, with a backup copy of every career |

## How a pitch happens

1. `Mechanic` turns taps, a drag or a stick into an `Execution`: power, accuracy, timing.
2. `throwPitch` combines it with ratings, fatigue, confidence and pressure to get a target at the plate, then solves for the release that puts the ball there. Late misses low to the glove side, early misses high to the arm side.
3. `flyPitch` integrates gravity, drag and spin at 240 Hz. The drawn ball is that path.
4. `batterReact` gives the hitter a noisy read, a decision, and a swing with timing and placement error. `Memory` holds what he has seen today; repeating a pitch and spot raises his read.
5. On contact, `flyBall` integrates the batted ball and `resolveContact` walks its path to find who can get there and whether the throw beats the runner.
6. `Game.apply` updates outs, runs, responsibility and decisions.

Simulated appearances use steps 2 to 6 with a computer execution, so simulated and played results come from one engine. Games the player is not pitching in use a plate-appearance model (`fast.ts`) with the same rules class.

## Difficulty

It changes two things: the release window, and hitter intelligence (`iq`), which drives recognition and adaptation. It never edits results.

## Ratings

One absolute 0 to 99 scale from junior varsity (17) to the majors (63). `heroOvr` weights were fitted by regression against the pitch engine.

## The universe

About 4,500 professionals in 30 organisations and six levels, 64 high schools, 64 universities, 24 junior colleges. Big-league games are simulated plate appearance by plate appearance. Each winter: ageing, retirement, free agency, trades, a 600-pick draft, roster assignment. `lift` nudges incoming talent so the majors hold steady over decades.

## Saves

A career is plain JSON including RNG state, written after each stop. Loading mid-season continues identically (tested). Leaving a live appearance simulates the rest of it.

## Athletes

`tools/assets` builds the meshes and retargets motion capture offline. At runtime one shader colours uniforms, numbers, faces and stripes in rest space, so 180 teams need no textures.

## Defense on screen

`src/sim/fielding.ts` decides each play. `src/render/plan.ts` turns it into timed legs for all nine defenders (pure, tested in `tests/fielding.test.ts`), and `view.ts` performs them.
