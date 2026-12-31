# Spatial HUD: hand-over

Update of 2026-12-31: the HUD is merged into the current main line on branch `aiw/hud`. Closed since the text below was
written: the inspector badges are one Tab stop (arrows, Home and End move), Settings says why "Name tags here" shows
nothing while the HUD draws its own names, and the HUD's own texts are in all 21 language files, so "Physik" and
"Schwerkraft" find entries. The option names and effects inside the catalogue are still mostly English.
Still never run in a browser after the merge.

Written by the lead on 2026-12-31. Everything here is in an isolated copy. The game the owner plays, its saves and
its models were not touched, and nothing was deployed.

## Where it is

- Folder: `D:\LeoNia-scratch\day0\wt\HUDX` (its own clone of the repository), branch `day0/hud-all`.
- It holds the tested bug-fix candidate plus the HUD. The original project `E:\Leo-and-Nia` has none of it.
- HUD code: `egg/web/hud/` (21 files). Its hook lines in the Studio page are tagged `// dock`, `// look`, `// bench`.
  Writes go through `settings-client.js`, `settings-transaction.js` and `settings-validation.js`.
- Tools: `tools/hud/` (catalogue builder, benchmark kit). Papers: `docs/hud/`.

## How to start it

It runs beside the real game: its own port, its own empty data folder, no language model.

```powershell
Set-Location D:\LeoNia-scratch\day0\wt\HUDX; py -3.11 -X utf8 egg\server.py --port 18971 --data D:\LeoNia-scratch\day0\hud-data --model none
```

The Studio window opens. The HUD is off. The button **HUD** in the top bar switches it on.
With `--model none` the two residents follow a demo script: they obey no chat orders.
Closing the window ends it.

Know before you start it:

- Started like this it is a second game on your PC. Its hidden engine page draws on your graphics card, as the
  real game does. Start it while the real game is closed, or accept the extra load.
- It does not connect to the real game (port 18960) or to LM Studio (port 1234): in the lead's four picture runs
  the copy made no request to any foreign address, and a guard that forbids both ports never had to act.
- Like the game, it lists the WSL systems once at start (`wsl.exe -l -q`). The lead's picture tool refused that call.
- The lead's own runs never used your card: they drew on the processor (`D:\LeoNia-scratch\day0\tools\viz.py`),
  which is far too slow to use by hand (about one picture in 30 seconds).

## What it does

- **Labels in the scene**: a bracket and name on each resident, hidden when the head is covered.
- **Roster strip**: Nobody, Leo, Nia, and what kind of mind is connected.
- **Inspector** for the selected resident: eye, events, current operation, request, outcome, body, face, hands,
  world position. Every reading carries a badge: observed, declared, derived or not measured, with its age.
  A badge opens the source of the number.
- **Layers**: labels, inspector, dock, diagnostics, legend, each on or off.
- **Diagnostics**: pictures per second, time between pictures, link state.
- **Control dock**: a search over the game's real options and commands. A change is sent as one transaction:
  checked, applied at a named tick by the part of the game that owns it, acknowledged, read back, then shown.
  A change with consequences asks for a second press of Apply first.

Selecting or inspecting never sends anything to a resident. HUD pixels are not in a resident's eye picture, and
owner-only details are not in the stream or phone pages. Tests hold both.

## Coverage

From `docs/hud/COVERAGE.md` (built by `node tools/hud/build-catalog.mjs`):

| Checked against the code | Covered |
|---|---|
| Source references | 2116 of 2116 |
| God settings allowlist | 26 of 26 |
| Browser storage and preference keys | 51 of 51 |
| Owner sends and Python routes | 86 of 86 |
| Worker message handlers | 71 of 71 |
| Dynamic message and setting dispatch | 119 of 119 |
| Studio control labels | 583 labels at 727 places |

The catalogue lists 534 options: 385 reversible, 64 with consequences, 49 view only, 35 without effect on the world,
1 destructive. A search for "physics" finds 35 entries. Three physics constants (advance cap, fixed step, solver
iterations) are listed with "cannot be read here": the game has no safe way to read or set them while it runs.

## Evidence

- **Tests**: see "Test results" at the end.
- **Repairs**: two independent checks and the lead's first look at pictures raised 67 points: 53 repaired, 2 were
  already right, 12 low ones stay open. `docs/hud/REPAIR-1.md` and `docs/hud/REPAIR-2.md` list each with its outcome.
  The lead's later pictures led to four more repairs: the open dock was too small to work in (twice: with the side
  panel closed and in the default layout), 39 catalogue texts had lost a sign (a multiplication sign shown as "?"),
  and long option names in the dock list now show in full on hover.
- **Pictures**: `D:\LeoNia-scratch\day0\viz\hud2` (17 pictures at 1440 x 900, 820 x 650 and 390 x 844),
  `viz\hud3` (a speed change through the dock) and `viz\hud4` (the dock in three layouts, 8 pictures).
  All drawn on the processor, not on a graphics card.
- **Benchmark**: `docs/hud/BENCHMARK.md`. See "Benchmark" below.

## Benchmark

The benchmark kit is built and tested: six scenarios (S1 camera and labels, S2 eye-frame race, S3 evidence and
privacy, S4 input, S5 load, S6 narrow and zoomed windows), shot lists for 1440 x 900 at pixel ratio 1 (28 runs in the
order A, B, B, A, A, B with 10 s warm-up and 30 s windows), a narrow window, pixel ratio 2 and 200 % zoom, and a
report builder that fills `docs/hud/BENCHMARK.md` from the run records. Real readings and proposals are kept apart
there; an empty or "unavailable" cell means not measured.

**Measured without a browser** (fixtures that drive the real HUD code, `docs/hud/bench/offline/`):

| Scenario | Reading | Result |
|---|---|---|
| S2 eye-frame race, 9 steps | frames shown for the wrong resident / false "fresh" claims / writes to the world | 0 / 0 / 0 |
| S3 evidence, 5 steps | invented successes / invented intent / forced movements | 0 / 0 / 0 |
| S3 privacy | selection or search marks in the settings packets / owner marks in the worker's output | 0 / 0 |
| S3 HUD off against HUD on | worker packets that differ, of 84 compared pairs | 0 |
| S4 input | writes on the first press of a change that asks for confirmation / writes per confirmed change / incidental writes | 0 / 1 / 0 |
| S4 failures | a refused change and a timed-out change each end in a read-back of the true value | 1 / 1 |

**Measured in a browser** (isolated copy, demo world, processor drawing only):

- A speed change through the dock, `D:\LeoNia-scratch\day0\viz\hud3\run.json`: world pace 1.00, then after
  "World speed" 3 and Apply pressed twice 2.99 world seconds per real second ("Applied at tick 2,033. Confirmed by
  world readback.", the top bar shows 3x), then back to 1.00 the same way.
- Timing trial, S1 pair 1 (`docs/hud/bench/runs/trial-processor-2026-12-31.json`, build 8d467d0, 1440 x 900, pixel
  ratio 1, 10 s warm-up, 30 s window): with the HUD off the page drew 1 picture in the window, with the HUD on 0.
  Frame timing needs at least 20 intervals. **So no frame time, draw rate or label cost could be measured:** the
  software renderer under the 20 % processor limit is far too slow for it. The worksheet lists that pair as unavailable.

**Not measured:** every timing reading of S1 and S5 (frame interval p50 and p95, draws per second, HUD processor
share, label placement cost), label anchor error in pixels, and the browser evidence runs of S1, S4, S5 and S6.
They need a graphics card. The lead's picture tool refuses the card by design, so that run (about 30 minutes for
the desktop list in `docs/hud/bench/shots/desktop.json`) needs a start that may use the card, and the owner's yes.

## Limits

- Never tried inside the running game, with a real language model, or on the owner's graphics card.
- Option names and effects inside the catalogue are mostly English. The HUD's own texts are translated.
- Low points that stay open (list in `docs/hud/REPAIR-2.md`):
  the cost of the cover test for labels on each picture, start-up cost of the HUD
  code while it is off, no long-run test for kept listeners, and parts of the benchmark kit's own tests.
- 200 % zoom was checked as window geometry only.
- The dock's result list is narrow (140 px): long option names are cut off there and show in full on hover.
- With `--model none` a handshake or a real conversation cannot be shown.

## Going back

- The HUD lives only in this folder and branch. Deleting the folder removes it. Nothing has to be undone in
  `E:\Leo-and-Nia`.
- Inside the copy the HUD button switches it off. With it off the Studio sends the same packets byte for byte as
  without the HUD code (test `hud-bench-s3`, 84 packet pairs).

## Needs the owner's yes

1. A trial inside the game he plays, or with his models.
2. A benchmark on his graphics card (about 30 minutes; the kit is ready).
3. Bringing the HUD into the game's main line.
4. Any restart of his game.

## Test results

Run by the lead on 2026-12-31 on the final HUD copy, outside any sandbox, one file at a time
(`node egg/tests/<name>.test.mjs`, Python sets as scripts). Log: `D:\LeoNia-scratch\day0\hudfinal2-tests.log`.

- **56 test files and 11 Python sets: all pass, 1,259 tests, none failing.**
- The HUD's own files (passed / failed): hud-bench-kit 8/0, hud-bench-s2 1/0, hud-bench-s3 4/0, hud-bench-s4 4/0,
  hud-dock 9/0, hud-dock-adapters 3/0, hud-dock-mutations 10/0 (ten planted faults, each caught),
  hud-dock-transaction 11/0, hud-inspector 7/0, hud-look 17/0, hud-repair 23/0, hud-repair-cost 2/0, hud-shell 23/0,
  hud-signals 4/0, settings-transaction 31/0, hud-catalog (a script: 727 label places in 21 languages, passes).
- Privacy and agency of the game with the HUD code present: agency-audit, resident-privacy 15/0, screen-privacy 22/0,
  public-view, test_public_schema, test_public_relay, test_stage_safety: all pass.
- The bug-fix candidate underneath passed the whole suite on its own (numbers in
  `D:\LeoNia-scratch\day0\STATE.md`). The whole suite was not run again on the HUD copy.

Looked at by the lead in pictures (`D:\LeoNia-scratch\day0\viz\hud2`, `hud3`, `hud4`): HUD off by default; roster,
inspector, layers, legend and diagnostics; the dock in the default layout (364 x 542 px), with the side panel closed
(364 x 596 px) and in a narrow window (420 x 188 px band); a speed change through the dock confirmed by the world.

