"""CPU recognizers for the live microphone. All model paths are local."""
from pathlib import Path
import re

# The models lie beside the save, outside Git. A folder of an earlier trial still works.
HERE = Path(__file__).resolve().parent
ROOT = HERE / "data" / "listen"
if not ROOT.exists() and (HERE.parent / "work" / "models" / "omni").exists():
    ROOT = HERE.parent / "work" / "models"
INSTALL = "py -3.11 -X utf8 egg/listen_fetch.py"
WINDOW_SAMPLES = 240000
# Mean log probability of a live sentence. Set with 74 computer-voice clips: below UNSURE lay all
# 18 wrong ones and 6 of 56 right ones, below POOR only wrong ones. Set again with real speech.
UNSURE, POOR = -0.65, -1.2
LANGUAGES = frozenset("en sq de it es fr pt tr pl ru zh ja ko ar hi nl ro el uk id vi".split())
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
    import numpy as np
    # The decoder repeated entire sentences with just 250 ms of right context.
    # Give short live clips a 15 s window and always leave one second of silence.
    return model.encode(model.feature_extractor(np.pad(audio, (0, max(16000, WINDOW_SAMPLES - len(audio))))))


def detect(model, encoded, hint):
    scores = dict(model.model.detect_language(encoded)[0])
    en, sq = scores.get("<|en|>", 0), scores.get("<|sq|>", 0)
    # Whisper small often ranks unrelated languages above either on Albanian.
    if hint == "sq" and en < .85 or sq > max(en, .12):
        return "sq"
    if hint == "en" or en >= .25:
        return "en"
    return "sq"


def decode(model, encoded, language, seconds, words=(), scores=None):
    from faster_whisper.tokenizer import Tokenizer
    tokenizer = Tokenizer(model.hf_tokenizer, model.model.is_multilingual,
                          task="transcribe", language=language)
    bias = ", ".join(["Leo", "Nia", *(w for w in words if w in ITEMS)])
    prompt = model.get_prompt(tokenizer, [], without_timestamps=True, hotwords=bias)
    row = model.model.generate(encoded, [prompt], beam_size=1, return_no_speech_prob=True, return_scores=True,
                               max_length=len(prompt) + min(256, 24 + int(seconds * 12)),
                               no_repeat_ngram_size=4)[0]
    if scores is not None:
        scores.append(row.scores[0])
    return "" if row.no_speech_prob > .5 else tokenizer.decode(row.sequences_ids[0]).strip()


class Finals:
    def __init__(self, root=ROOT, language=""):
        self.root = root
        self.models, self.score = {}, None
        self.small_installed = (root / "small" / "model.bin").is_file()
        self.rapsod_installed = (root / "rapsod-ct2" / "model.bin").is_file()
        self._load("rapsod" if self.rapsod_installed and (language == "sq" or not self.small_installed) else "small")

    def _load(self, name):
        if name in self.models:
            return self.models[name]
        # A model that is missing or broken is named, never quietly replaced by the other one.
        try:
            self.models[name] = whisper(self.root / ("rapsod-ct2" if name == "rapsod" else "small"))
        except Exception as exc:
            raise MissingModel(name) from exc
        return self.models[name]

    def __call__(self, audio, language, hint, words):
        name, enc, scores, seconds = "small", None, [], len(audio) / 16000
        if not language and not self.small_installed:
            language = "sq"
        if not language:
            small = self._load("small")
            enc = encode(small, audio)
            language = detect(small, enc, hint)
        if language == "sq" and self.rapsod_installed:
            name, enc = "rapsod", None
        model = self._load(name)
        text = decode(model, encode(model, audio) if enc is None else enc, language, seconds, words, scores)
        self.score = scores[0] if scores else None
        return text, language, name


def serve(stage, language=""):
    """One bounded request at a time over private pipes. Never log audio or words."""
    import json
    import sys
    import numpy as np
    try:
        model = Omni() if stage == "partial" else Finals(language=language)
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
            if text and stage == "final" and model.score is not None:
                data.update(unsure=model.score < UNSURE, poor=model.score < POOR)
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
    serve(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "")
