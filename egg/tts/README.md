# Local resident voices

**The clearest for each language** is the default: Kokoro for English, Kokoro Shqip for Albanian and ZONOS3-Mini for the other languages. **New voices** uses ZONOS3-Mini for English too. Existing named legacy presets stay selected. Under **Sound in this window**, open **Resident voices**, choose the engine and language for each resident, then use **Hear it**. The language setting changes speech processing and never translates the caption. The multilingual model infers pronunciation from text. It has no separate language token. Short and ambiguous phrases can sound wrong or contain extra words.

## Setup

From the project root, run `py -3.11 -X utf8 egg/tts/fetch.py --install` and restart the Egg. Without `--install`, the command verifies the download plan and shows transfer sizes. Use `--legacy-only` for the original pack or `--english-only` for its Kokoro subset. The studio's installation button installs the original pack only. An isolated trial can use `--root work/models`. The production location is `egg/data/voice/`.

Python 3.11, NumPy, SciPy, CPU ONNX Runtime and protobuf are required for local synthesis. ZONOS also needs Visual Studio 2022 Build Tools with MSVC x64, CMake, Ninja and the Windows SDK to build the native programs. The installer falls back to NMake when the bundled Ninja cannot run a subprocess. A missing compiler leaves Shqip and older packs usable. The new runtime and source archives total 1.901 GB before the legacy pack, extracted sources and build products. Interrupted downloads resume where supported. See `packs.json` and `files.txt` for sizes and SHA-256 checksums.

Only the installer downloads files, never speech or captions. The ZONOS child reads private pipes, uses six CPU computation threads during synthesis, and exits when its input closes. The two synthetic English speaker prompts come from local Kokoro. ZONOS generates 44.1 kHz PCM and Egg plays 24 kHz. CTC aligns words when confidence permits. Mouth positions are estimates from graphemes or the acoustic envelope. Shqip uses model phoneme durations. The default styles are Agon and af_heart. A failed model before the first packet falls back to the original engine and then to Windows SAPI. After a partial utterance the worker avoids repeating the published speech.

## Original voice pack

* [Kokoro timestamped FP32](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) supplies the model, tokenizer and 15 style tables. Apache 2.0.
* [Misaki 0.9.4](https://pypi.org/project/misaki/0.9.4/) supplies the US pronunciation dictionaries. Apache 2.0. Only the two JSON files are read from the archive. No Python from it is imported or installed.
* [Piper Edon medium](https://huggingface.co/rhasspy/piper-voices/blob/main/sq/sq_AL/edon/medium/MODEL_CARD) supplies a single Albanian voice. The repository declares MIT and the training data is CC0. The installer keeps the upstream `MODEL_CARD` beside the voice. The separate GPLv3 Piper program is not bundled, imported or executed. The worker feeds the voice model itself through CPU ONNX Runtime.

From `egg/`, `py -3.11 -m tts.graph` also prepares existing exports offline. The tool checks the expected projections and decoder inputs and preserves the originals. English uses one phrase alignment and progressive decoder windows. Albanian exports its actual VITS lengths. An unprepared Albanian export labels mouth timings as estimates. Only one inference session runs at a time, sequentially, with up to three CPU threads. Warmup and simultaneous speakers affect latency.

## Original casting and delivery

Leo blends Michael with Fenrir and Nia blends Heart with Bella. New names get stable pairs, mix weights and register offsets. To change the default, add e.g. `{"Nia":{"name":"af_bella+af_heart","age":31,"size":1.02}}` in `egg/data/voice/profiles.json`. The studio picker takes priority. Nia’s Albanian register uses longer source synthesis, resampling to raise resonances, and pitch-synchronous overlap-add. It remains a transformation of Edon. Language routing uses spelling, clause context and dictionary matches, so ambiguous mixed text can still be misread.

Residents can write `[whisper]`, `[shout]`, `[sad voice]`, `[joking voice]`, `[excited voice]`, `[tired voice]`, `[plain voice]`, `[trail off]`, `[stress]`, `[pause .4s]`, `[giggle]`, `[laugh aloud]`, `[sigh]`, `[gasp]`, `[hm]`, `[cough]`, `[breath]` and `[hum]`. Start with `[overlap]` to use the second speech channel. Normal turns stay queued. The worker never invents emotional cues. Nonverbal effects are synthesized. SAPI supports fewer controls.

## Playback contract

Each protected WAV and JSON pair has a local clock in seconds. `next` gives the next key. A missing key ends the line. `joinIn` and `joinOut` mark continuous samples across decoder windows. Discrete pauses and cue sounds have their own clips. Phones contain onset, SAPI-compatible mouth index, symbol, stress and normalized energy. `words` rows give onset, caption start and length in UTF-16 units. `spoken` adds the expanded word, so 8:05 can carry three acoustic onsets for one original caption span. Model alignment is not a guarantee of acoustic or visual accuracy. The worker merges clocks and retimes pending gestures.

The optional `caption.other` has its own speaker, clock and key. To route an already public line through a phone, pass `{phone: receiverName}` in the fourth argument of `life.tell`. Private messages never enter this path. A speaker with a truthy `vehicle` or `inCar` gets a cabin filter. The listener uses the current camera.

For offline checks run `py -3.11 -X utf8 egg/tests/test_natural_voice.py` and `node egg/tests/natural_voice.test.mjs`. To benchmark installed voices use `py -3.11 -X utf8 egg/tests/voice_bench.py`. The browser fixture `egg/tests/lab/voice_mixer.html` uses synthetic test signals and a mock installer and exposes `window.proof`.
