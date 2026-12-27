"""CPU recognizers for the live microphone. All model paths are local."""
from pathlib import Path
import re

# The models lie beside the save, outside Git. A folder of an earlier trial still works.
HERE = Path(__file__).resolve().parent
ROOT = HERE / "data" / "listen"
if not ROOT.exists() and (HERE.parent / "work" / "models" / "omni").exists():
    ROOT = HERE.parent / "work" / "models"
INSTALL = "py -3.11 -X utf8 egg/listen_fetch.py"
LANGUAGES = frozenset("en sq de it es fr pt tr pl ru zh ja ko ar hi".split())
ITEMS = frozenset("apple orange block ball pen eraser spray cube".split())


class MissingModel(ValueError):
    def __init__(self, stage):
        super().__init__(f"No working local {stage} model. Install with {INSTALL}")


def names(text):
    # Only isolated phonetic variants, never a substring or a general spell check.
    text = re.sub(r"\b(?:l[ií]o|léo|leoh|leo)\b", "Leo", text, flags=re.I)
    return re.sub(r"\b(?:nia|nía|niya|niah|neah)\b", "Nia", text, flags=re.I)


def language_hint(text):
    # The CTC alphabet has no language label. Leave weak evidence undecided.
    words = set(re.findall(r"[^\W\d_]+", text.casefold()))
    sq = len(words.intersection("dhe një në të me nga për po jo është më ta ku si këtu mund që nuk ka".split()))
    en = len(words.intersection("the a is are can of at to you and in on this that it for my please".split()))
    sq += int(any(c in text.lower() for c in "ëç"))
    return "sq" if sq > en else "en" if en > sq else ""


class Omni:
    def __init__(self, root=ROOT / "omni"):
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        options.inter_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        options.add_session_config_entry("session.inter_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(root / "model.int8.onnx"), options,
                                            providers=["CPUExecutionProvider"])
        self.symbols = {}
        for line in (root / "tokens.txt").read_text(encoding="utf8").splitlines():
            symbol, index = line.rsplit(" ", 1)
            self.symbols[int(index)] = symbol
        if len(self.symbols) != self.session.get_outputs()[0].shape[-1]:
            raise ValueError("Mismatched CTC alphabet.")

    def __call__(self, audio):
        return self.preview(audio)[0]

    def preview(self, audio):
        import numpy as np
        # Keep the original space token and collapse runs before removing blanks.
        x = (audio - audio.mean()) / np.sqrt(audio.var() + 1e-5)
        ids = self.session.run(["logits"], {"x": x[None, :]})[0][0].argmax(-1)
        peaks = np.flatnonzero((ids > 3) & np.r_[True, ids[1:] != ids[:-1]])
        # Supply word centres for reconciling overlapping live windows in the studio.
        text, positions = [], []
        for frame in peaks:
            token = self.symbols[ids[frame]]
            text.append(token)
            positions.extend([int(frame)] * len(token))
        step_ms = len(audio) / (16 * len(ids))
        parts = []
        for word in re.finditer(r"\S+", "".join(text)):
            centre = (positions[word.start()] + positions[word.end()-1] + 1) / 2
            parts.append([round(centre * step_ms), names(word.group())])
        return " ".join(word for _, word in parts), parts


def whisper(folder):
    from faster_whisper import WhisperModel
    return WhisperModel(str(folder), device="cpu", compute_type="int8", cpu_threads=4,
                        local_files_only=True)


def encode(model, audio):
    # Live clips are at most 12.288 s. Encode only the clause, not 30 s of padding.
    import numpy as np
    # The decoder repeated entire sentences with just 250 ms of right context.
    return model.encode(model.feature_extractor(np.pad(audio, (0, 16000))))


def detect(model, encoded, hint):
    scores = dict(model.model.detect_language(encoded)[0])
    en, sq = scores.get("<|en|>", 0), scores.get("<|sq|>", 0)
    # Whisper small often ranks unrelated languages above either on Albanian.
    if hint == "sq" and en < .85 or sq > max(en, .12):
        return "sq"
    if hint == "en" or en >= .25:
        return "en"
    return "sq"


def decode(model, encoded, language, seconds, words=()):
    from faster_whisper.tokenizer import Tokenizer
    tokenizer = Tokenizer(model.hf_tokenizer, model.model.is_multilingual,
                          task="transcribe", language=language)
    bias = ", ".join(["Leo", "Nia", *(w for w in words if w in ITEMS)])
    prompt = model.get_prompt(tokenizer, [], without_timestamps=True, hotwords=bias)
    row = model.model.generate(encoded, [prompt], beam_size=1, return_no_speech_prob=True,
                               max_length=len(prompt) + min(256, 24 + int(seconds * 12)),
                               no_repeat_ngram_size=4)[0]
    return "" if row.no_speech_prob > .5 else tokenizer.decode(row.sequences_ids[0]).strip()


class Finals:
    def __init__(self, root=ROOT):
        self.models = {}
        for name, folder in (("small", "small"), ("rapsod", "rapsod-ct2")):
            if (root / folder / "model.bin").is_file():
                try:
                    self.models[name] = whisper(root / folder)
                except Exception:
                    continue  # A broken optional copy cannot disable the other language.
        if not self.models:
            raise MissingModel("correction")

    def __call__(self, audio, language, hint, words):
        small = self.models.get("small")
        enc = None
        if not language and small:
            enc = encode(small, audio)
            language = detect(small, enc, hint)
        if not language:
            language = hint or "sq"
        if language == "sq" and "rapsod" in self.models:
            model = self.models["rapsod"]
            try:
                text = decode(model, encode(model, audio), "sq", len(audio) / 16000, words)
                if text or not small:
                    return text, "sq", "rapsod"
            except Exception:
                if not small:
                    raise
        if not small:
            raise MissingModel("multilingual")
        if enc is None:
            enc = encode(small, audio)
        return decode(small, enc, language, len(audio) / 16000, words), language, "small"


def serve(stage):
    """One bounded request at a time over private pipes. Never log audio or words."""
    import json
    import sys
    import numpy as np
    try:
        model = Omni() if stage == "partial" else Finals()
    except Exception:
        model = None
    while header := sys.stdin.buffer.readline(2048):
        size, language, hint, words = json.loads(header)
        if not 0 < size <= 400000 or size % 2:
            return
        raw = sys.stdin.buffer.read(size)
        if len(raw) != size:
            return
        audio = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
        if model is None:
            print('{"missing":true}', flush=True)
            return
        try:
            data = {}
            if stage == "partial":
                text, parts = model.preview(audio)
                if len(audio) <= 32768:
                    data["parts"] = parts
                lang, name = language or language_hint(text), "omni"
            else:
                text, lang, name = model(audio, language, hint, words)
            data.update(text=text[:1800], language=lang, model=name)
            print(json.dumps(data), flush=True)
            del text, data
            if stage == "partial":
                del parts
        except MissingModel:
            print('{"missing":true}', flush=True)
        except Exception:
            print('{"failed":true}', flush=True)
        del raw, audio


if __name__ == "__main__":
    import sys
    serve(sys.argv[1])
