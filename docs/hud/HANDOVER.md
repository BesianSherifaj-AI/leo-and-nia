# Spatial HUD: hand-over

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
Closing the window ends it. Nothing connects to LM Studio, to the real game on port 18960 or to any outside service.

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

- **Tests** (run by the lead outside any sandbox): see the section "Test results" at the end.
- **Repairs**: two independent checks and the lead's look at pictures raised 67 points: 53 repaired, 2 were
  already right, 12 low ones stay open. `docs/hud/REPAIR-1.md` and `docs/hud/REPAIR-2.md` list each with its outcome.
- **Pictures**: `D:\LeoNia-scratch\day0\viz\hud2` (17 pictures at 1440 x 900, 820 x 650 and 390 x 844) and
  `D:\LeoNia-scratch\day0\viz\hud3` (a speed change through the dock). Drawn on the processor, not on a graphics card.
- **Benchmark**: `docs/hud/BENCHMARK.md`. See "Benchmark" below.

## Benchmark

BENCHMARK_SECTION

## Limits

- Never tried inside the running game, with a real language model, or on the owner's graphics card.
- HUD texts are English. The search knows the translated names the game already has; German words such as
  "Physik" or "Schwerkraft" find nothing yet.
- Twelve low points stay open (list in `docs/hud/REPAIR-2.md`): keyboard order inside the inspector, a hint at the
  game's own name-tag switch, the cost of the cover test for labels on each picture, start-up cost of the HUD
  code while it is off, no long-run test for kept listeners, and parts of the benchmark kit's own tests.
- 200 % zoom was checked as window geometry only.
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

TESTS_SECTION
