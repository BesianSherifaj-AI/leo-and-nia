# Live microphone model sources

Run `py -3.11 -X utf8 egg/listen_fetch.py` from the project root. It verifies or installs Omnilingual ASR, Rapsod Small and Whisper Small in `egg/data/listen`. Their source files total **1,822,600,337 bytes**. Local int8 conversion adds **253,269,291 bytes** of Rapsod output on this PC. The command uses the existing faster-whisper, ONNX Runtime, CTranslate2, PyTorch and Transformers installations.

The tables give the complete pack download size and the SHA-256 of each weight file. [The pinned manifest](../egg/listen_sources.py) records the revision, byte length and SHA-256 of every file, including licences and tokenizers. Weight hashes come from the model repositories’ LFS metadata. Ordinary files were checked against their pinned Git blob IDs before their SHA-256 values were recorded.

| Pack and model card | Licence | Pack bytes | Purpose |
| --- | --- | ---: | --- |
| [Omnilingual ASR 300M ONNX int8](https://huggingface.co/csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/tree/6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094) | Apache-2.0 | 365,439,124 | CTC partials |
| [Rapsod Small](https://huggingface.co/alitinart/rapsod-small/tree/53a257f9fd734c1b4220aefb960e115c4146e23b) | Apache-2.0 | 970,946,843 | Albanian correction after int8 conversion |
| [Whisper Small, Systran CTranslate2](https://huggingface.co/Systran/faster-whisper-small/tree/536b0662742c02347bc0e980a01041f333bce120) | MIT | 486,214,370 | Baseline and multilingual fallback |
| [Whisper Turbo int8, Zoont CTranslate2](https://huggingface.co/Zoont/faster-whisper-large-v3-turbo-int8-ct2/tree/846f74797293e5f605d509a6ab5395a1f2f2874e) | MIT | 817,889,129 | Optional comparison |
| [Rumble 2 Flash](https://huggingface.co/Reson8/Rumble-2-Flash/tree/95bd5f9133a2398e5e48a98c089fe48e122bde97) | Apache-2.0 | 1,385,992,861 | Optional comparison with CTC head |
| [Jehona](https://huggingface.co/rleshi/jehona/tree/9ed69a709160cff5a89a47557fd7b9bb28150d9f) | MIT, Apache-2.0 for Cohere Transcribe | 4,298,241,978 | Optional Albanian comparison |

| Pack | File | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Omni | `model.int8.onnx` | 365,352,120 | `e7c4e54ee4c4c47829cc6667d5d00ed8ea7bef1dcfeef0fce766f77752a2726c` |
| Rapsod | `model.safetensors` | 966,995,080 | `f6f33f4cbff760b44f5f576e21b3fbb84748da0fdae3d0d2ff75a38563f3cb36` |
| Small | `model.bin` | 483,546,902 | `3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671` |
| Turbo | `model.bin` | 814,054,531 | `7482f978f9493b93b3d0bf68a148a1a62ca02547e8ee981358ff8ef2de8a9418` |
| Rumble | `model.safetensors` | 1,017,318,776 | `6dc35af40ad150e50767382a9d401eb9af9c3a1ad4e915c61fe05aecfa79a3e1` |
| Rumble | `ctc/ctc_head.safetensors` | 357,476,284 | `c13befc1c60a8410185a730cdccefc825df12ac8af75d4411fdff8106291ede7` |
| Jehona | `model.safetensors` | 4,294,763,366 | `1c49a777d15d2b16998daaf22f7e28c0f71b8eaf3924f69a24e58ee46dad40d3` |
| Rapsod int8 | `rapsod-ct2/model.bin` | 248,203,797 | `a93830a8d88edb0557b7d9d586bcd065b0222421eee90c4f70cf3da34a051bc4` |

The Rapsod output hash was measured after conversion with CTranslate2 4.7.1. The installer verifies the local CTranslate2 output by loading the model on CPU and recording its hashes in `rapsod-ct2/conversion.json`.

Use `--models turbo`, `--models rumble` or `--models jehona` to fetch individual optional packs. Transformers 4.57.6 rejected the supplied Rumble `qwen3_asr` and Jehona `cohere_asr_v2` configurations. The Jehona card requires Transformers 5.27 or newer for its standard pipeline.

The isolated [Jehona trial](listen_jehona.py) used the installed PyTorch operations with the actual checkpoint converted from bfloat16 to float16 in RAM. On a 5.0-second synthetic Albanian clip, simultaneous below-normal runs with four threads per model took **57.433 s** for Jehona and **5.841 s** for Small. Jehona made 4 word errors and Small made 7 on 11 reference words. Weight loading and casting took a separate 5.543 s. Jehona exceeds the three-second countdown.
