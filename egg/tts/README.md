# Local resident voices

The studio offers English and Albanian speech when the voice pack is incomplete. It lists sources, transfer sizes and space required. The default stays on Windows SAPI until a host installs the pack. Selecting a specific Windows voice keeps SAPI for that resident. Silence and captions remain available. Nothing in the voice installer sends text or recordings anywhere.

## Setup

Use Python 3.11 with NumPy, SciPy, CPU ONNX Runtime and protobuf. Installation writes under `egg/data/voice/`, outside Git. The originals and the prepared graphs take about 792 MB together. The installer accepts the supplied pack under `egg/data/voice-pack/` or the shared project staging directory `../share/dl/voice/` relative to the project root. Missing files come from the public sources shown in the offer. A source change invalidates the click. Only the authenticated studio host can install. The worker warms its CPU sessions after installation.

For command-line use, run `py -3.11 egg/tts/fetch.py` to list the offer without downloading. Add `--install` to install explicitly and `--english-only` to omit Albanian. Restart after a command-line installation. Existing files are preserved. Files are checked against the byte counts and SHA-256 values in `files.txt`. Interrupted files resume from bounded partials in `.download` under the voice target. The CLI and studio show byte progress and cannot install concurrently. A changed upstream file needs a reviewed manifest update.

* [Kokoro timestamped FP32](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) supplies the model, tokenizer and 15 style tables. Apache 2.0.
* [Misaki 0.9.4](https://pypi.org/project/misaki/0.9.4/) supplies the US pronunciation dictionaries. Apache 2.0. Only the two JSON files are read from the archive. No Python from it is imported or installed.
* [Piper Edon medium](https://huggingface.co/rhasspy/piper-voices/blob/main/sq/sq_AL/edon/medium/MODEL_CARD) supplies a single Albanian voice. The repository declares MIT and the training data is CC0. The installer keeps the upstream `MODEL_CARD` beside the voice. The separate GPLv3 Piper program is not bundled, imported or executed. The worker feeds the voice model itself through CPU ONNX Runtime.

From `egg/`, `py -3.11 -m tts.graph` also prepares existing exports offline. The tool checks the expected projections and decoder inputs and preserves the originals. English uses one phrase alignment and progressive decoder windows. Albanian exports its actual VITS lengths. An unprepared Albanian export labels mouth timings as estimates. Only one inference session runs at a time, sequentially, with up to three CPU threads. Warmup and simultaneous speakers affect latency.

## Casting and delivery

Leo blends Michael with Fenrir and Nia blends Heart with Bella. New names get stable pairs, mix weights and register offsets. To change the default, add e.g. `{"Nia":{"name":"af_bella+af_heart","age":31,"size":1.02}}` in `egg/data/voice/profiles.json`. The studio picker takes priority. Nia’s Albanian register uses longer source synthesis, resampling to raise resonances, and pitch-synchronous overlap-add. It remains a transformation of Edon. Language routing uses spelling, clause context and dictionary matches, so ambiguous mixed text can still be misread.

Residents can write `[whisper]`, `[shout]`, `[sad voice]`, `[joking voice]`, `[excited voice]`, `[tired voice]`, `[plain voice]`, `[trail off]`, `[stress]`, `[pause .4s]`, `[giggle]`, `[laugh aloud]`, `[sigh]`, `[gasp]`, `[hm]`, `[cough]`, `[breath]` and `[hum]`. Start with `[overlap]` to use the second speech channel. Normal turns stay queued. The worker never invents emotional cues. Nonverbal effects are synthesized. SAPI supports fewer controls.

## Playback contract

Each protected WAV and JSON pair has a local clock in seconds. `next` gives the next key. A missing key ends the line. `joinIn` and `joinOut` mark continuous samples across decoder windows. Discrete pauses and cue sounds have their own clips. Phones contain onset, SAPI-compatible mouth index, symbol, stress and normalized energy. `words` rows give onset, caption start and length in UTF-16 units. `spoken` adds the expanded word, so 8:05 can carry three acoustic onsets for one original caption span. Model alignment is not a guarantee of acoustic or visual accuracy. The worker merges clocks and retimes pending gestures.

The optional `caption.other` has its own speaker, clock and key. To route an already public line through a phone, pass `{phone: receiverName}` in the fourth argument of `life.tell`. Private messages never enter this path. A speaker with a truthy `vehicle` or `inCar` gets a cabin filter. The listener uses the current camera.

For offline checks run `py -3.11 -X utf8 egg/tests/test_natural_voice.py` and `node egg/tests/natural_voice.test.mjs`. To benchmark installed voices use `py -3.11 -X utf8 egg/tests/voice_bench.py`. The browser fixture `egg/tests/lab/voice_mixer.html` uses synthetic test signals and a mock installer and exposes `window.proof`.
