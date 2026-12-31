Completed one repair round in `hudfix-codex`. The offline tests verified that Stage and Studio release held input across HUD focus changes, a lost settings reply leaves the previous value marked stale, and either graphics preset control can restore the complete previous graphics bundle. The HUD still defaults off and mounts only in Studio.

**Verification result.** 269 Node tests passed with zero failures across the ordinary suites, and the catalogue assertion script passed. The mutation wrapper failed because the sandbox rejected `spawnSync` with `EPERM`. All ten mutations installed and triggered their expected assertion failures when run directly.

## Findings

Paths are relative to the worktree. Runtime paths in the table are under `egg/web/` unless otherwise shown.

| Finding | Disposition and evidence | Files and lines |
|---|---|---|
| R5-01 | **Repaired.** Stage clears an accepted movement key even when its release targets the HUD. `hud-repair` verified the next drive sample. | `stagepanel.js:157`, `hud/input.js:2` |
| R5-02 | **Repaired.** Studio processes held movement and push-to-talk releases before HUD filtering. `hud-repair` verified `[W]`, `[]`, `[D]` and exactly one microphone stop in the fixture. | `app.js:735–737` |
| R5-03 | **Repaired.** Admission makes the prior sample stale immediately. A correlated, sufficiently new owner read can make it current again. An expired lease can establish the current value while the old operation’s outcome stays unknown. The two dock transaction suites covered lost acknowledgement, lost readback, reopening and refresh without a repeated write. | `settings-client.js:24–105`, `settings-transaction.js:80–97`, `hud/controls.js:68–153`, `hud/dock.js:429–451` |
| R5-04 | **Repaired.** Both dock preset controls warn about replacing custom settings and can restore the complete previous saved bundle. `hud-dock-adapters` checked both preset controls against custom overrides. | `graphics.js:75–104`, `hud/adapters.js:25–78`, `hud/dock.js:405–439` |
| R5-05 | **Repaired.** Pointer opening preserves held input and sends no settings reads. Keyboard entry gives search focus and safely releases held input. Settings reads start with the explicit connect or refresh control. `hud-dock` covered both entry paths. | `hud/dock.js:270–291,340`, `app.js:737` |
| R5-06 | **Repaired for disabled snapshot processing and unused worker transactions.** Disabled callbacks retain receipt time and identity, while resident evidence processing stays idle. Worker transaction bookkeeping starts on the first settings request and remains available to service outstanding grants. `hud-repair` and `settings-transaction` covered these paths. | `hud/index.js:285–333`, `hud/evidence.js:140`, `worker.js:309,957` |
| R5-07 | **Repaired.** Added five HUD preference records and typed owner records for Recorder report, diagnosis and timeline. `hud-catalog` checked their storage key and routes. | `tools/hud/build-catalog.mjs:87–106`, `hud/catalog.json:1` |
| R5-08 | **Repaired.** HUD visibility toggles preserve real packet age. `hud-look` verified the stale clock survives an off/on cycle. | `hud/index.js:254,285–317`, `hud/instruments.js:32` |
| R5-09 | **Repaired.** Provenance follows the updated field. `hud-dock` verified that a Studio value changing `1 → 2 → 1` keeps its Studio source and does not regain the old world tick. | `hud/controls.js:177–211`, `hud/dock-values.js:29–35` |
| R5-10 | **Repaired.** An initial read timeout is visible and offers a read-only refresh. `hud-bench-s4` verified recovery without a write retry. | `settings-client.js:28–44`, `hud/dock.js:340,446–451` |
| R5-11 | **Repaired.** “Show me” opens Voices and highlights the actual preview control by identifier. `hud-dock` verified that it does not play the preview. | `voicepanel.js:123`, `hud/dock-places.js:5–17`, `tools/hud/build-catalog.mjs:239–243` |
| R5-12 | **Search and translation lookup repaired.** `hud-catalog` checked localized path components in all 21 languages and verified that Albanian `Regjia` finds `animals.name`. Dictionary entries and remaining metadata are open. | `hud/search.js:14–30`, `hud/dock.js:97–115,413–423`, `tools/hud/build-catalog.mjs:863–874` |
| R5-13 | **Repaired.** Changed exclusion geometry hides old labels even without another beauty draw. `hud-look` reproduced the camera-control move and verified immediate invalidation. | `hud/index.js:119,564–592` |
| R5-14 | **Repaired.** Missing hand and speaking fields show as unmeasured. Explicit `false` remains an observed value. Verified in `hud-signals` and `hud-repair`. | `hud/signals.js:137–147` |
| R5-15 | **Repaired.** The dock shows the saved name-tag preference, the effective override and how to make the saved setting visible. `hud-dock-adapters` verified both values. | `app.js:206`, `hud/adapters.js:50`, `hud/dock.js:429–439` |
| R5-16 | **Repaired.** Timing comparisons require complete raw samples and compatible run metadata. The reporter recomputes timing and rejects positive candidate counts at zero-error gates. `hud-bench-kit` covered missing samples, mismatched runs and a positive error count. | `tools/hud/bench/report.mjs:85–210` |
| R5-17 | **Repaired in the benchmark kit.** Timing and camera evidence use separate runs. The probe records renderer and pacing, measures sampler cost separately, and restores saved camera and HUD preferences. `hud-bench-kit` verified shot generation and exact preference restoration. Actual browser runs are pending. | `tools/hud/bench/probe.js:458–527`, `tools/hud/bench/make-shots.mjs:16–21`, `scene.js:1300`, `hud/index.js:646`, `app.js:1036,1105` |
| R5-18 | **Repaired in the benchmark kit.** S4 requires an explicitly disposable demo world with authoritative speed 1. Both routes use acknowledged transactions. Cleanup checks the authoritative speed on every exit and leaves an uncertain write unrepeated. `hud-bench-kit` verified both cleanup outcomes. | `tools/hud/bench/probe.js:9–31,304–364,451–462,685–692` |
| R5-19 | **Repaired.** A keyboard-reachable handle opens a compact stage overlay when the dock cannot fit at an edge. `hud-dock` verified both directions at a 320×322 stage. | `hud/index.js:491–504`, `hud/dock.js:523–525`, `hud/dock-style.js` |
| R5-20 | **Repaired.** Search accepts arrays of alias strings. Absent aliases are emitted as empty arrays and `unknown` no longer produces character tokens. Verified in `hud-catalog`. | `hud/search.js:14–30`, `tools/hud/build-catalog.mjs:866` |
| R5-21 | **Repaired for the measured paths.** The production scene adapter counts mesh candidates, raycasts, alpha-cache misses and canvas allocations. Optional HUD instrumentation counts label style writes and times frame and draw work. Verified in `hud-shell` and `hud-look`. | `scene.js:144–233`, `hud/index.js:80–115,542` |
| R5-22 | **Repaired.** The proof records 94 authoritative readbacks across 47 settings and separates current engine measurements from historical verdicts. The imported notes do not identify their tested revision. `hud-dock-transaction` verified the generated proof. | `egg/tests/hud-dock-transaction.test.mjs:434–436`, `docs/hud/DOCK-PROOF.md:3,57–72` |

## Commands and results

Ran each row individually as `node egg/tests/<name>.test.mjs`.

| Test name | Pass / fail | Test name | Pass / fail |
|---|---:|---|---:|
| `hud-bench-kit` | 8 / 0 | `hud-bench-s2` | 1 / 0 |
| `hud-bench-s3` | 4 / 0 | `hud-bench-s4` | 4 / 0 |
| `hud-catalog` | Assertion script passed | `hud-dock-adapters` | 3 / 0 |
| `hud-dock-mutations` | 0 / 10, spawn blocked | `hud-dock-transaction` | 10 / 0 |
| `hud-dock` | 9 / 0 | `hud-inspector` | 6 / 0 |
| `hud-look` | 12 / 0 | `hud-repair-cost` | 2 / 0 |
| `hud-repair` | 22 / 0 | `hud-shell` | 23 / 0 |
| `hud-signals` | 4 / 0 | `settings-transaction` | 31 / 0 |
| `agency-audit` | 21 / 0 | `resident-privacy` | 15 / 0 |
| `screen-privacy` | 22 / 0 | `public-view` | 7 / 0 |
| `small-width-layout` | 64 / 0 | `start-input` | 1 / 0 |

- Ran `node egg/tests/hud-dock-mutation-case.mjs` with `DOCK_MUTATION` set to each value from 1 to 10. Every case reported 8 passes and one intentional failure. Cases 6–10 each reported one skip.
- `node tools/hud/build-catalog.mjs` passed with **2,344 of 2,344** tracked source references and regenerated the runtime catalogue, documented catalogue and coverage report.
- `node tools/hud/bench/make-shots.mjs` regenerated all four shot lists. `node tools/hud/bench/report.mjs` processed **three offline fixtures and zero browser runs**. Regenerating the dock proof with `DOCK_WRITE_PROOF=1` passed 10 tests.
- `git diff --check` passed. A byte check confirmed LF in all 48 changed tracked files. Git emitted CRLF conversion warnings for three generated Markdown files. No commit or branch change was made.

## Open for handoff

- The translation inventory lists **13 new direct UI keys** and **14 new catalogue keys** missing from at least one dictionary, plus older untranslated keys. The dictionaries are ready for the lead’s translation pass. The catalogue still has 405 records without verified menu paths and 1,099 empty alias arrays. [Translation inventory](<D:/LeoNia-scratch/day0/wt/HUDX/.worktrees/hudfix-codex/HUD-REPAIR-TRANSLATION-KEYS.md>)
- Actual browser focus, microphone behavior, compact layout and zoom, resident and public capture pixels, live multi-window routing, and hardware A/B performance remain unverified. The offline checks establish the tested HUD-off paths. Full Studio parity with the pre-HUD candidate remains open. [Repair checkpoint](<D:/LeoNia-scratch/day0/wt/HUDX/.worktrees/hudfix-codex/HUD-REPAIR-CHECKPOINT.md>)