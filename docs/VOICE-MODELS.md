# Voice model sources and licences

The new production packs total **1,900,817,503 bytes** before the legacy fallback and local build outputs. The source material is available without authentication. The verified download manifest is [egg/tts/packs.json](../egg/tts/packs.json). The older voices are described in [the voice guide](../egg/tts/README.md).

The Kokoro Shqip card permits commercial use under Apache-2.0 and identifies Agon and Dardan as synthetic voices. The ZONOS3-Mini card applies Apache-2.0 to the weights. The upstream native program and ggml each use MIT. The assets used here require only the speaker encoder and synthetic Kokoro references for cloning.

SHA-256 below covers the compressed archives as downloaded and the unmodified model and support files. Byte sizes use decimal units.

## Runtime and build inputs

### Kokoro Shqip

Apache-2.0. Revision `d5a6ca48bcec92277ee34e68e7ab1bdfc8efffc1`. 326,974,290 bytes. [Upstream card or licence](https://huggingface.co/llafazani/kokoro-shqip/blob/d5a6ca48bcec92277ee34e68e7ab1bdfc8efffc1/README.md).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `LICENSE` | 11,357 | `b40930bbcf80744c86c46a12bc9da056641d722716c378f5659b9e555ef833e1` |
| `NOTICE` | 331 | `dd04be69a1c8629e2f43e14f7f0e1ff886816a06aaef21f6a6ff709170969d21` |
| `README.md` | 3,521 | `e32dff35cb63d665a82ea00746a87c7b680eb558fef0fe1698470686682f826e` |
| `albanian_g2p.py` | 4,174 | `a0ff4cdb06a55677f0f2f01b02539f0607c9b529fd3a80387c676ddd25f31492` |
| `albanian_text.py` | 27,102 | `dcb0f6ac0532f5b5c1a880d220ec8e68b721d767e3dec80e322ac9ddbf9c5e07` |
| `config.json` | 2,351 | `5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f` |
| `lexo.py` | 14,048 | `b27786c3da32f69d1e36459cf542173bf711b59d4471b06e50a705a6fe52466d` |
| `onnx/agon.npy` | 522,368 | `c766b09f66d6bf5673f360fdd5889550887fbe250db66777f3228ca3e11c6f5c` |
| `onnx/dardan.npy` | 522,368 | `28b7b95221684b2dfdc3db9954349780e08ebc0a3b8ef4838ec7271c69867e66` |
| `onnx/llafazani_decoder.onnx` | 213,815,126 | `53cae67a6cdded831f07486a472c4b9cab3633f3c741ab050cf99fc709982b67` |
| `onnx/llafazani_text.onnx` | 112,050,400 | `94e36c80cfefb77db1ce6840e652df7f02b6221e07ba818f63872ea4cb62ae14` |
| `onnx/vocab.json` | 1,144 | `70abefbe8a1c8865e43e0a43bbdc25b91a33e4aa053479d443ccf23e20a59e5d` |

### ZONOS3-Mini

Apache-2.0. Revision `8843977b1f3340c2bd8d7082692809ad5189e33c`. 1,161,086,145 bytes. [Upstream card or licence](https://huggingface.co/Zyphra/ZONOS3-Mini/blob/8843977b1f3340c2bd8d7082692809ad5189e33c/README.md).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `README.md` | 19,393 | `a079fe7c365765ed8f9a7bc15cee7ed77e974db1f0a567e607141360a0710a5f` |
| `gguf/backbone-ptq.gguf` | 663,150,624 | `66fceb6d73a8c30bde80249e4112bb308380ab7f3384fa11c8e4048115e4ceec` |
| `gguf/spk-encoder.gguf` | 45,385,728 | `9539f340b70be246005403b9c254732e180e85e0b3c57fb1973f0d6bc6c59bdc` |
| `gguf/steer.gguf` | 204,960 | `6e8e3f86e89a09801ce083b9286f43263ec696acfaff72e25aca537aa9efa90c` |
| `gguf/zac-keep2.gguf` | 452,325,440 | `834e5b70b88294afc3c702a478487e0664dcc6b574c16fc6167d72444aabeafd` |

### Omnilingual ASR

Apache-2.0. Revision `6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094`. 365,450,019 bytes. [Upstream card or licence](https://huggingface.co/csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/blob/6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094/LICENSE).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `LICENSE` | 581 | `a70a523bafbb595c2844104feb313d204904dac91c3d186c05f22a10a71c7a94` |
| `README.md` | 10,895 | `7d6df9f793173c8dab19932937e4c038f0e73b9eb2af831eea6b67fcb4b5af11` |
| `model.int8.onnx` | 365,352,120 | `e7c4e54ee4c4c47829cc6667d5d00ed8ea7bef1dcfeef0fce766f77752a2726c` |
| `tokens.txt` | 86,423 | `a7a044c52cb29cbe8b0dc1953e92cefd4ca16b0ed968177b6beab21f9a7d0b31` |

### ZONOS3-Mini source

MIT. Revision `9d9dfaae33f8b8303f22966e7b047fb976f261b2`. 41,765,597 bytes. [Upstream card or licence](https://github.com/Zyphra/ZONOS3-Mini/blob/9d9dfaae33f8b8303f22966e7b047fb976f261b2/LICENSE).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `zonos-src.zip` | 41,765,597 | `b40cfd07aa5b17432af6470fc376a466476c240fc90480b540e5a2f2f697013c` |

### ggml source

MIT. Revision `a05c9922613c6a2230dbb1d0de679519ecafb4f0`. 5,541,452 bytes. [Upstream card or licence](https://github.com/ggml-org/ggml/blob/a05c9922613c6a2230dbb1d0de679519ecafb4f0/LICENSE).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `ggml.zip` | 5,541,452 | `9d3c1811a823e0913b2c6141b60d79ead3fc0e1cb911d07c43e281f731172c73` |
