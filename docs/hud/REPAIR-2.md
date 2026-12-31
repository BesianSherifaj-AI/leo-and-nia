# Spatial HUD second repair round

Reviewed the 42 audit findings and three visual notes against worktree revision `0571863`. The visual checks below use the Studio page fixture with the requested dimensions and panel configuration. Actual browser rendering, hardware, microphone access, resident-eye pixels and a live benchmark are unverified.

## Findings

Web paths below are relative to `egg/web/`. Tests in the last column are under `egg/tests/`. `Left open` includes findings with a partial repair.

| Finding | Status | Code and result | Check |
| --- | --- | --- | --- |
| `honesty-search-look-stale-clock-restarts` | Repaired | `hud/index.js:283,308` already timestamps packets received while off and preserves the timestamp on enable. `hud/instruments.js:10` and `hud/inspector.js:310` now distinguish a link awaiting its first packet from a live feed. | `hud-look`, `hud-repair` |
| `honesty-search-look-inspector-no-stale-mark` | Repaired | `hud/inspector.js:310` and `hud/readings.js` carry the feed age into the inspector header, compact handle and reading badges, including while the display is frozen. | `hud-look` |
| `honesty-search-look-asleep-away-no-mind-not-shown` | Repaired | `hud/signals.js:115`, `hud/index.js:326`, `hud/spatial.js:104` and `hud/instruments.js:26` show sleep, retain and identify away residents in the roster, and report the disconnected model. An away resident has no projected label. | `hud-look` |
| `honesty-search-look-face-note-constant` | Repaired | `hud/inspector.js:267` uses Studio’s body-mode predicates for detailed, simple and portrait bodies. `hud/signals.js:120` reports the available engine face cues separately from the rendered channels. | `hud-inspector`, `hud-bench-s3` |
| `honesty-search-look-events-filtered` | Repaired | `hud/evidence.js:129` and `hud/signals.js:189` report attributed public event kinds with a generic label when a named label is absent. Event text is excluded. | `hud-look` |
| `honesty-search-look-pose-chart-no-scale` | Repaired | `hud/inspector.js:92` shows adaptive frame width in cm, total pose error and signed Z difference in mm. | `hud-bench-s3` |
| `honesty-search-look-handle-mode-at-1440` | Repaired | `hud/index.js:476,501` supports a side rail at 834 px of picture with both Studio panels open. A dock rail under 200 px opens as a wider band. | `hud-look`, `hud-dock` |
| `honesty-search-look-dead-handles-small-and-zoom` | Repaired | `hud/instruments.js:68`, `hud/inspector.js:184` and `hud/index.js:501` give compact sheets viable space, label disabled handles where space permits and use a stage overlay for an opened dock when needed. | `hud-look`, `hud-dock` |
| `honesty-search-look-studio-controls-missing-from-catalogue` | Repaired | `tools/hud/build-catalog.mjs:38` adds all 23 `faceMuscles`, the two framing controls and the listed Journal, Bench, Computer, printer, speech and Step in controls. Records identify the original menus and carry their actual risk and access. | `hud-catalog` |
| `honesty-search-look-literal-records` | Repaired | `tools/hud/build-catalog.mjs:469` removes the synthetic caption entries. `hud/search.js:19` handles aliases as arrays. Regeneration reduced readouts from 362 to 61. | `hud-catalog` |
| `honesty-search-look-no-typo-tolerance` | Repaired | `hud/search.js:26,56` adds a one-edit fallback with transpositions and indexes timing, notes, scope and permissions. `hud/dock.js:392` names a correction when used. | `hud-catalog` |
| `honesty-search-look-other-language-search` | Left open | `hud/search.js:19` indexes English and available translations. `hud/dock.js:304` refreshes the index on language changes. `World speed` has its own key. Full translations are lead-owned. `Physics` and `Gravity` are absent from German, so `Physik` and `Schwerkraft` remain open. | `hud-catalog` verifies existing locale labels and the distinct speed key |
| `honesty-search-look-default-shown-observed` | Already fixed | `hud/signals.js:127,147` converts omitted speaking and held fields to unmeasured values. | `hud-repair` M2 |
| `honesty-search-look-tick-dead-instrument` | Repaired | `hud/diagnostics.js:173,194` removes the world tick lookup that had no snapshot source. | `hud-look` |
| `honesty-search-look-render-counters-any-pass` | Repaired | `picture.js:307` updates pass statistics only for viewer draws, matching the counter at `picture.js:316`. | `hud-repair` checks the source guard and diagnostic provenance. Real WebGL counters unverified. |
| `honesty-search-look-leader-and-border-contrast` | Repaired | `hud/style.css:13,166` lightens borders and gives leader lines a wider stroke and dark backing. | `hud-look` CSS lint. Composited contrast unverified. |
| `honesty-search-look-focus-order` | Left open | `hud/index.js:232` now moves focus into Layers in both modes. The inspector still has individual reading badges in the tab order. A roving focus model would need broader keyboard changes. | `hud-look`, `hud-shell` |
| `honesty-search-look-disabled-and-dock-palette` | Repaired | `hud/style.css:13,29` defines the dock palette and disabled style. `hud/dock.js:417` uses the neutral note class. | `hud-look` |
| `honesty-search-look-name-tags-switch` | Left open | `app.js:1075` suppresses native scene names during HUD label rendering and `panels.js:549` still shows the native toggle without a HUD-state hint. | Code inspection |
| `honesty-search-look-msg-data-keys-and-damaged-symbols` | Left open | `tools/hud/build-catalog.mjs:95` repairs bad delta, gravity, board and brush metadata and several property labels. `hud/dock.js:112` binds compact titles to localization. Other frozen titles, raw engine codes and catalogue translations remain. Continues the catalogue-language finding. | `hud-catalog`, `hud-dock` |
| `cost-bench-tests-01` | Repaired | `hud/index.js:586` no longer clears all labels after a slow interval. Picture identity, layout and per-resident occlusion still govern label visibility. | `hud-shell` |
| `cost-bench-tests-02` | Already fixed | `tools/hud/bench/probe.js:450` already separates timing and evidence passes. Timing forwards the original render hook and skips camera/geometry sampling. | `hud-bench-kit` checks separate shot lists. Live timings unverified. |
| `cost-bench-tests-03` | Repaired | `tools/hud/bench/report.mjs:90,194` requires 20 valid intervals, compatible timing/configuration and comparable measured world state. A 0.25 tolerance applies to resident position components and sky hour, and a 25% tolerance applies to the draw count. `docs/hud/BENCHMARK.md` describes manual use of a matching fixture or replay. | `hud-bench-kit` tests unmatched, short and incomplete runs. Live matched pairs unverified. |
| `cost-bench-tests-04` | Repaired | `hud/index.js:524`, `scene.js:196,275` and `tools/hud/bench/probe.js:634` record successful placements and mesh raycasts. `tools/hud/bench/report.mjs:175` excludes candidate runs with no placements. Depends on 01. | `hud-bench-kit`, `hud-shell` |
| `cost-bench-tests-05` | Repaired | `tools/hud/bench/probe.js:443` reports detected renderer and pacing. `tools/hud/bench/report.mjs:194,256,300` identifies missing runs, applies gates only after pair validation and groups medians separately by the recorded renderer. Depends on 03. | `hud-bench-kit` includes separate synthetic GPU and software groups. Worksheet generation. |
| `cost-bench-tests-06` | Repaired | `tools/hud/bench/report.mjs:50` marks eye provenance inapplicable, labels the worker comparison as determinism and reports the separate Studio outgoing-packet scan. S3 checked four actual Studio fixture settings packets for operator markers and compared 84 synthetic worker output pairs. S4 counts button presses and preview traffic at the fixture. | `hud-bench-s2`, `hud-bench-s3`, `hud-bench-s4` |
| `cost-bench-tests-07` | Repaired | `egg/tests/hud-dock-transaction.test.mjs:386` generates a proof that identifies historical REVIEW-3 judgments and isolated adapter probes separately. The historical date and revision are unavailable in the input table. | `hud-dock-transaction`, `hud-dock-adapters` |
| `cost-bench-tests-08` | Left open | `egg/tests/hud-repair-cost.test.mjs:12,66` still uses a page fixture without real WebGL rendering, rays or browser layout. Full counting instrumentation exceeds a small test change. | `hud-repair-cost` fixture only |
| `cost-bench-tests-09` | Left open | `scene.js:196,243` still builds occlusion candidates and tests applicable meshes per draw. Ray count now exists under 04. A bounded ray scheduler or reusable candidates needs a separate correctness/performance check. | Code inspection, `hud-bench-kit` verifies reporting contracts |
| `cost-bench-tests-10` | Left open | `app.js:32` still imports HUD code statically. Off-state evidence collection stops in `hud/index.js:308`; the feed timestamp still advances, as required by the stale clock finding. Boot and listener costs remain unmeasured. | `hud-repair`, `hud-shell` |
| `cost-bench-tests-11` | Left open | `hud/index.js:81,634` retains bounded timing samples and cleanup paths. There is no long-run observer, listener and event-retention regression fixture. | `hud-bench-kit` covers timing capacity |
| `cost-bench-tests-12` | Left open | `egg/tests/hud-bench-kit.test.mjs:138` now checks tracked shots, unmatched/short cases and missing candidate work. The integrated `prepare()` and `run()` wrapper test and offline evidence authentication remain open. Overlaps 03, 04 and 05. | `hud-bench-kit` |
| `cost-bench-tests-13` | Repaired | `hud/index.js:81` keeps the 600-slot bound and counts all calls in the window. `tools/hud/bench/probe.js:646` records the retained and total counts, and `tools/hud/bench/report.mjs:175` withholds hook percentiles for clipped windows. | `hud-bench-kit` drives 605 samples |
| `cost-bench-tests-14` | Left open | `tools/hud/bench/make-shots.mjs` now produces three desktop pairs. The report still updates the tracked worksheet, the test uses worktree-local temporary files and repeated sets keep their pair IDs. Actual pacing is already read and restored in `probe.js:443`. | `hud-bench-kit` |
| `cost-bench-tests-15` | Left open | `hud/index.js:524` avoids unchanged label style and visibility writes. Paused inspector sampling and the roster signature comparison remain. | `hud-repair-cost`, `hud-shell` |
| `cost-bench-tests-16` | Left open | `egg/tests/hud-look.test.mjs:211` names CSS checks as lint. Synthetic evidence and stubbed adapter claims are addressed by 06 and 07. Real pointer routing remains unverified. The direct mutation cases ran independently because the wrapper process was blocked. | `hud-look`, `hud-repair`, direct mutation harness |
| `privacy-agency-key-release-lost` | Repaired | `app.js:741` and `stagepanel.js:157` already release held inputs regardless of HUD focus. `stagepanel.js:166` now accepts Escape and F from HUD focus for armed Stage controls. | `hud-repair` H1 and R5-02 |
| `privacy-agency-stop-key-swallowed` | Repaired | `app.js:666` keeps Stop, push-to-talk and eligible pause available while the HUD has focus. The master button follows ordinary Studio handling. `hud/dock.js:221,276` restores canvas focus on Close and preserves the safety shortcuts on dock buttons. | `hud-repair`, `hud-dock` |
| `privacy-agency-dock-changes-not-in-blackbox` | Repaired | `settings-transaction.js:148`, `worker.js:348` and `egg/blackbox.py:113` record only an applied transaction’s scope, changed keys and acknowledged tick through the host recorder. | `hud-dock-transaction`, `blackbox_test.py` |
| `privacy-agency-session-takeover-lockout` | Repaired | `egg/runtime.py:394` clears the displaced connection’s route and old token. Its next operation can establish a fresh settings session. An acknowledgement already in flight during takeover remains a live verification gap. | `test_window_feeds.py:199` uses mock connections for takeover and expiry |
| `privacy-agency-key-and-relay-tests-gaps` | Repaired | The keyup source check now expects the unconditional release, and the Studio fixture exercises HUD-focused releases and safety keys. The relay fixture covers takeover and expiry. Covered by the key-release, Stop and takeover fixes above. | `hud-repair`, `test_window_feeds.py` |
| `privacy-agency-body-reading-lags-roster` | Repaired | `hud/inspector.js:265` discloses roster-packet cadence for body rows without an ID. `hud/evidence.js:111` still rejects an ID mismatch. | `hud-inspector` |
| `LOOK-1` | Repaired | `hud/index.js:476` and `hud/style.css:59` fit Layers and Legend to their contents. | `hud-look` fixture geometry, no new image |
| `LOOK-2` | Repaired | `hud/index.js:476` and `hud/instruments.js:68` keep the rail at a side edge in the 1440 × 900 fixture with both Studio panels open. Covered by handle-mode-at-1440. | `hud-look`, `hud-inspector` fixture geometry, no new image |
| `LOOK-3` | Repaired | `hud/diagnostics.js:173` labels the time between viewer pictures and displays a fractional picture rate when the measured interval is many seconds. | `hud-look` long-interval fixture |

## File inventory

| File | Change |
| --- | --- |
| `egg/web/app.js` | Studio keyboard dispatch delegates ordinary HUD navigation while preserving release and safety actions. |
| `egg/web/stagepanel.js` | Armed Stage handles freeze and stop when the HUD has keyboard focus. |
| `egg/web/hud/index.js` | Geometry, roster retention, label behavior, placement counters and timing sample coverage. |
| `egg/web/hud/inspector.js` | Feed age, roster cadence, anatomy, declared face cues and plot scale. |
| `egg/web/hud/instruments.js` | Honest link status and usable sheet geometry. |
| `egg/web/hud/readings.js` | Feed-stale reading badge and age. |
| `egg/web/hud/signals.js` | State and face signals and generic event kinds. |
| `egg/web/hud/evidence.js` | Keep matched away body and event evidence. |
| `egg/web/hud/spatial.js` | Sleep and stale beacon state. |
| `egg/web/hud/style.css` | Leader visibility, content-height sheets, disabled states and palette. |
| `egg/web/hud/diagnostics.js` | Viewer interval provenance and precision. |
| `egg/web/hud/dock.js` | Safe keyboard and focus behavior, available translations, search hints and compact dock label. |
| `egg/web/hud/search.js` | Normalize and index metadata and translated keys, then try one-edit matches. |
| `egg/web/picture.js` | Viewer-only renderer statistics. |
| `egg/web/scene.js` | Actual mesh raycast count in the existing observer projection. |
| `egg/web/settings-transaction.js` | Record the effective transaction after authoritative sampling. |
| `egg/web/worker.js` | Pass applied scope, changed keys and tick to the host recorder. |
| `egg/blackbox.py` | Validate and store the minimal settings audit field. |
| `egg/runtime.py` | Let a displaced Director connection establish a fresh settings session. |
| `tools/hud/build-catalog.mjs` | Add missing control records, drop caption filler, normalize metadata and update coverage expectations. |
| `egg/web/hud/catalog.json`, `docs/hud/catalog.json`, `docs/hud/COVERAGE.md` | Regenerated runtime catalogue, full catalogue and coverage evidence. |
| `tools/hud/bench/probe.js` | Record label work, retained/total timings and the run configuration. |
| `tools/hud/bench/report.mjs` | Validate eligible A/B pairs and label evidence sources and missing measurements. |
| `tools/hud/bench/make-shots.mjs` | Produce three desktop pairs and refresh embedded probe code. |
| `docs/hud/bench/shots/desktop.json`, `dpr2.json`, `narrow.json`, `zoom200.json` | Regenerated shot lists with current probe source. |
| `docs/hud/BENCHMARK.md` | Updated instructions, pair eligibility and offline-only worksheet. |
| `docs/hud/bench/offline/s3.json`, `s4.json` | Regenerated synthetic packet and counted settings evidence. |
| `docs/hud/DOCK-PROOF.md` | Regenerated reachable transaction results, historical verdicts and offline adapter evidence. |
| `egg/tests/hud-look.test.mjs` | Both-pane geometry, compact controls, feed state, event fallback, slow interval and visual CSS lint. |
| `egg/tests/hud-inspector.test.mjs` | Detailed, simple and portrait body captions, roster cadence and prior isolation checks. |
| `egg/tests/hud-shell.test.mjs` | A slow current picture retains labels while invalid pictures still hide them. |
| `egg/tests/hud-repair.test.mjs` | HUD-focused Studio key releases, Stop and armed Stage safety keys. |
| `egg/tests/hud-catalog.test.mjs` | Face table coverage, timing terms, typo recovery and removal of placeholder records. |
| `egg/tests/hud-bench-kit.test.mjs` | Eligibility cases, insufficient HUD work, truncated timing and regenerated shot parity. |
| `egg/tests/hud-bench-s3.test.mjs` | Raw fixture settings-packet scan and depth-only pose error, alongside the synthetic worker comparison. |
| `egg/tests/hud-bench-s4.test.mjs` | Count real simulated apply and confirmation presses and preview traffic. |
| `egg/tests/hud-dock-transaction.test.mjs` | Applied audit entry timing and accurate proof headings. |
| `egg/tests/fixtures/astra-worker.mjs` | Expose the worker fixture’s recorder payload for assertions. |
| `egg/tests/test_window_feeds.py` | Mocked session takeover and expiry cases. |
| `egg/tests/blackbox_test.py` | Store safe transaction keys and suppress the original patch values. |

## Commands and results

Invoked each listed Node test separately with `node egg/tests/<name>.test.mjs` from the worktree root. The catalogue assertion script does not expose a pass counter.

| Node test | Pass | Fail | Result |
| --- | ---: | ---: | --- |
| `hud-bench-kit` | 8 | 0 | Exit 0 |
| `hud-bench-s2` | 1 | 0 | Exit 0 |
| `hud-bench-s3` | 4 | 0 | Exit 0 |
| `hud-bench-s4` | 4 | 0 | Exit 0 |
| `hud-catalog` | — | 0 | Exit 0. It reports checked Studio label references, 21 locale dictionaries, 47 risk decisions and two isolated consumers. |
| `hud-dock-adapters` | 3 | 0 | Exit 0 |
| `hud-dock-mutations` | 0 | 10 | The wrapper could not spawn its ten child processes. Each returned `spawnSync … EPERM`. |
| `hud-dock-transaction` | 11 | 0 | Exit 0 |
| `hud-dock` | 9 | 0 | Exit 0 |
| `hud-inspector` | 7 | 0 | Exit 0, rerun after the final two assertions and body-mode fixture |
| `hud-look` | 15 | 0 | Exit 0 |
| `hud-repair-cost` | 2 | 0 | Exit 0 |
| `hud-repair` | 23 | 0 | Exit 0 |
| `hud-shell` | 23 | 0 | Exit 0 |
| `hud-signals` | 4 | 0 | Exit 0 |
| `settings-transaction` | 31 | 0 | Exit 0 |
| `agency-audit` | 21 | 0 | Exit 0. It audited 23 decision types. |
| `resident-privacy` | 15 | 0 | Exit 0 |
| `screen-privacy` | 22 | 0 | Exit 0 |
| `public-view` | 7 | 0 | Exit 0 |
| `small-width-layout` | 64 | 0 | Exit 0 |
| `start-input` | 1 | 0 | Exit 0 |

- `DOCK_MUTATION=1` through `10`, one direct `node egg/tests/hud-dock-mutation-case.mjs` invocation per case. Each intentionally mutated run exited 1 with exactly one failed test. Cases 1–5 had eight other passes each. Cases 6–10 had nine each.
- `py -3.11 -B -X utf8 egg/tests/test_window_feeds.py` and `py -3.11 -B -X utf8 egg/tests/blackbox_test.py` each ran 8 tests and returned OK.
- `node tools/hud/build-catalog.mjs` exited 0. Coverage reported 2,116/2,116 references, 26/26 settings, 51/51 preferences, 86/86 owner sends/routes, 71/71 worker paths and 119/119 dynamic dispatch entries. It inspected 583 distinct labels across 727 sites.
- `node tools/hud/bench/make-shots.mjs` regenerated four shot lists. `node tools/hud/bench/report.mjs` reported zero browser runs, three offline fixture files and no worksheet input issues.
- `HUD_BENCH_WRITE=1` with S3 and S4 regenerated their evidence files. `DOCK_WRITE_PROOF=1` with `hud-dock-transaction` regenerated the proof and the normal test compared it successfully.
- `git diff --check` exited 0. A binary newline scan found no CRLF in modified files. Git emitted line-ending conversion warnings for the generated Markdown files.

## Translation keys for the lead

The new HUD phrases and visibly changed catalogue values below require review against all 21 dictionaries. Template placeholders should stay intact. The existing catalogue’s wider localization backlog includes `World speed`, `Physics` and `Gravity`, which are absent from all 21 dictionaries. Other existing status strings may also lack entries.

HUD phrases and labels

- `Asleep`, `Away`, `Present`, `State`, `Engine face state`
- `Blink cue disabled`, `Blink cue enabled`, `Face state published`, `Gaze target published`, `Lid pose published`, `{channels}`
- `No mind connected`, `No packet seen yet`, `No room to open`, `{name} · away`
- `Stale since {age} s`, `Stale · {age} s`, `{kind} · body readings follow the roster packet · {age}`
- `Control dock (covers the stage)`, `Opens the catalogue over the stage in compact Studio.`, `Showing results for {query}`
- `{kind} recorded`
- `This body draws head turn and gaze. The engine declares lid, brow, jaw and lip state, which this body cannot draw.`
- `Simple body draws head turn, gaze and lids. The engine face state also covers channels this body cannot draw.`
- `This body draws head turn, gaze and face shapes. The face row reports engine state.`
- `Target {target} · Achieved {actual} · Error {error} mm · Z difference {depth} mm`
- `World X/Y projection · {width} cm wide · circles achieved · diamonds targets · dashed left, solid right`
- `Time between viewer pictures · {ms} ms`, `Interval · not measured`

Changed catalogue values missing from the dictionaries

- `Bench`, `Bounciness`, `Game controls`, `Resident menu`, `Return`, `See-through block`, `Talk`, `World speed`, `ΔX`, `ΔZ`, `%`, `m/s²`
- Visible metadata values `consequential`, `owner only`, `read-only`, `view`, `window`, `world`
- `Adds a moment to the local journal.`, `Clears the followed subject in this window.`, `Downloads the local journal as JSON.`, `Enables the local journal.`, `Erases the local journal and switches it off.`
- `Chooses the computer shown by these controls.`, `Frames the selected body in the Studio camera.`, `Frames the selected face in the Studio camera.`, `Previews this muscle on a supported body in this window.`
- `Moves the printer tray contents to the chest.`, `Offers the selected resident a handshake in Step in.`, `Offers the selected resident a high five in Step in.`
- `Requests replacement of the selected part.`, `Retries the previously submitted spoken words.`, `Returns the bench design to a draft.`

## Remaining verification

Only the private working copy was edited. No actual browser, socket, graphics, recording or resident-eye capture was started. Live layout at 200% zoom, composited contrast, renderer cost and behaviour on the playing owner’s hardware remain unverified. The code still rebuilds per-draw occlusion candidates, so the now-working slow-frame labels may add noticeable work to heavy scenes. The processed browser-run count is zero. The remaining medium item is complete catalogue localization. The open low items and partially addressed findings are listed above.
