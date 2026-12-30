# Spatial HUD benchmark checkpoint

- Objective · compare Studio with the HUD off and on in the isolated worktree. The lead runs all browser shots on a software renderer on the processor.
- Decisions · use the two demo residents, native rAF during measurements, the existing scene eye camera without a `peek` message, and deterministic offline worker fixtures. Keep viewport/DPR conditions and owner GPU evidence separate.
- Changes · `tools/hud/bench/`, the benchmark worksheet and evidence under `docs/hud/`, the four benchmark tests and shared fixture, plus the measurement hooks in `egg/web/hud/index.js` and the observer getter in `egg/web/app.js`.
- Verification · offline S2, S3 and S4 fixture evidence and the kit tests. The current checkout has no browser result files.
- Next action · run the generated picture-tool lists on fresh, matched isolated inputs and regenerate the worksheet from the exported JSON. Owner hardware measurements require his approval.
