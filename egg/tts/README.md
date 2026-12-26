# Optional local speech

Windows SAPI is the default when neural files are missing. All synthesis runs on the local speech thread. Nothing downloads at startup. Explicit Windows voice selections continue to use SAPI. Use the existing voice picker to choose a Kokoro voice or clear the selection for an automatic blend.

## Host setup

Use Python 3.11 with NumPy, SciPy and CPU ONNX Runtime. Graph preparation also uses the Python protobuf package. From the project root, `py -3.11 egg/tts/fetch.py` lists the exact public addresses, licences and byte ceilings offline. Only the following explicit host command fetches files.

```powershell
py -3.11 egg/tts/fetch.py --install
```

Add `--english-only` to skip Albanian. Existing files are preserved. Files go into `egg/data/voice/`, outside Git. The installer prints actual byte counts. It bounds downloads and checks formats and lengths. It does not verify publisher hashes.

* [Kokoro timestamped export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/tree/main/onnx) uses Apache-2.0. The q8 model is about 92.4 MB. Four [style tables](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/tree/main/voices) are about 522 kB each, plus tokenizer JSON.
* [Misaki](https://github.com/hexgrad/misaki) uses Apache-2.0. Only the two US pronunciation dictionaries are needed. The installer allows up to 16 MB each.
* [Piper Edon](https://huggingface.co/rhasspy/piper-voices/blob/main/sq/sq_AL/edon/medium/MODEL_CARD) uses the MIT repository licence and lists CC0 training data. The medium model is about 63.5 MB plus configuration. Retain the upstream licence notices if redistributing files.

For optional direct pitch, span, energy and phoneme length inputs and Piper alignment, run the following after installation. This creates separate local models and keeps the originals.

```powershell
Push-Location egg
py -3.11 -m tts.graph
Pop-Location
py -3.11 -X utf8 egg/tests/voice_bench.py
```

Restart the Egg after installing. The graph tool refuses ambiguous node names. Original Kokoro uses its native speed and durations plus signal processing for pitch. Original Piper without duration output reports estimated mouth timing. The Albanian voice keeps its natural register. A setup failure appears in voice status and the worker attempts Windows speech. Without either engine, text captions still run.

## Casting and cues

Automatic defaults blend Michael with Fenrir for Leo and Heart with Bella for Nia. Other names select stable pairs. To override an automatic choice put e.g. `{"Nia":{"name":"af_bella+af_heart","age":31,"size":1.02}}` in `egg/data/voice/profiles.json`. Size is a body scale near 1. A studio voice selection takes priority. Each style file is a float32 matrix with 256 columns. The cast's pitch and rate controls still apply.

Voice instructions go in brackets before the chosen word. Examples include `[whisper]`, `[sad voice]`, `[joking voice]`, `[excited voice]`, `[tired voice]`, `[plain voice]`, `[trail off]`, `[stress]`, `[pause .4s]`, `[giggle]`, `[laugh aloud]`, `[sigh]`, `[gasp]`, `[hm]`, `[cough]`, `[breath]` and `[hum]`. Ordinary sentence breaks insert silence only. Voice changes are capped at six per line. A silent face choice stays silent. The Windows path supports fewer controls.

Each clip's JSON uses seconds from its own first sample. `phones` rows contain onset, SAPI-compatible mouth index, symbol, stress and normalized energy. `words` rows contain onset and the original UTF-16 caption start and length. `next` names a continuation clip on the same protected voice route. A missing `next` ends the line.
