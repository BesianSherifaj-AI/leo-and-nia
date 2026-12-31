# Draft: tests on GitHub's own machines

`tests.yml` here is a draft and does nothing while it lies in `docs/`. Nothing was pushed and it was never run.

What it would do, once copied to `.github/workflows/tests.yml` by the owner:
- run the project's own offline runner (`tools/test-all/run.mjs`) on GitHub's free standard machines for a public repository;
- seven Linux jobs side by side: start-up checks, Python tests, the slow `body.test.mjs` alone, the other JavaScript tests in four parts by first letter;
- one small Windows job: start-up checks and the save and world tests;
- a shallow checkout, a pip cache, no deployment, no secrets, read-only rights.

Not known until a first run:
- whether every Python package the tests want installs on Linux (the runner lists numpy, Pillow, psutil, websockets, scipy, torch,
  safetensors, onnxruntime, soxr, aiohttp, playwright; `requirements.txt` holds fewer), and which tests then skip;
- whether tests written on Windows pass on Linux (paths, `py -3.11` calls inside tests, line ends);
- the real times. The slow file also falls into the part "a to c", because the runner has no way to leave one file out;
  a small `--skip` option for the runner would fix that.
- the speed limits in some tests may fail on shared machines; the runner answers that with exit code 3.

The repository holds no saves and no keys; `egg/data` is not in it. Check that again before switching on.
