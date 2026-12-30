# Spatial HUD benchmark checkpoint

- Objective · compare Studio with the HUD off and on in the isolated worktree. The lead runs all browser shots on a software renderer on the processor.
- Decisions · use the two demo residents, native rAF during measurements, the existing scene eye camera without a `peek` message, and deterministic offline worker fixtures. Keep viewport/DPR conditions and owner GPU evidence separate.
- Changes · `tools/hud/bench/`, the benchmark worksheet and evidence under `docs/hud/`, the four benchmark tests and shared fixture, plus the measurement hooks in `egg/web/hud/index.js` and the observer getter in `egg/web/app.js`.
- Verification · resolved all 20 merge blocks. Offline S2 checked nine eye-race steps with zero cross-resident frames, S3 compared 84 packet pairs byte for byte, and S4 measured zero preview writes and zero retries. The checker measured the 26 kg lift refusal, the Step in sprint limit and held weather, arena and Stage requests. Browser result files are pending.
- Next action · use the worksheet’s picture tool run order and regenerate the report from the exported JSON.
