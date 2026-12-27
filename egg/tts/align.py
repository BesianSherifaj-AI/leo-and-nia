"""Optional CPU CTC alignment on the waveform used for playback."""
from pathlib import Path
from threading import Lock
import unicodedata as ud

import numpy as np
from scipy.signal import resample_poly

from .audio import RATE
from .text import expand

PACK = "sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12"
FILES = ("model.int8.onnx", "tokens.txt")
MAX_SECONDS = 24
MAX_LABELS = 384


def available(root):
    return all((Path(root) / PACK / file).is_file() for file in FILES)


def viterbi(logits, labels, partial=False):
    """Return the best monotonic CTC path with mandatory blanks between repeats."""
    frames = len(logits)
    if not labels or not frames or (not partial and frames < len(labels) + sum(x == y for x, y in zip(labels, labels[1:]))):
        return None
    states = np.zeros(2 * len(labels) + 1, dtype=np.intp)
    states[1::2] = labels
    skip = np.zeros(len(states), dtype=bool)
    skip[2:] = (states[2:] != 0) & (states[2:] != states[:-2])
    back = np.zeros((frames, len(states)), dtype=np.uint8)
    choices = np.full((3, len(states)), -np.inf, dtype=np.float32)
    columns = np.arange(len(states))
    score = np.full(len(states), -np.inf, dtype=np.float32)
    score[0] = 0
    for t, frame in enumerate(logits):
        choices[0] = score
        choices[1, 1:] = score[:-1]
        choices[2, 2:] = np.where(skip[2:], score[:-2], -np.inf)
        picked = np.argmax(choices, axis=0)
        back[t] = picked
        score = choices[picked, columns] + frame[states]
    state = int(np.argmax(score)) if partial else len(states) - (2 if score[-2] >= score[-1] else 1)
    if not np.isfinite(score[state]):
        return None
    path = np.empty(frames, dtype=np.intp)
    for t in range(frames - 1, -1, -1):
        path[t] = state
        state -= back[t, state]
    return path


def _character_words(text, lang):
    start = 0
    units = []
    first = 0
    unspaced = lang in ("ja", "zh", "th")
    for i, c in enumerate(text):
        size = 1 + (ord(c) > 0xFFFF)
        category = ud.category(c)
        # Join accents to their letters. For unspaced scripts, preserve each written character.
        word = category[0] in "LN" or category[0] == "M" and units
        joined = not unspaced or not units or c.isascii() and units[-1].isascii()
        if word:
            if units and not joined and category[0] != "M" and c != "ー":
                yield first, start - first, "".join(units)
                units = []
            if not units:
                first = start
            units.append(c)
        elif c in "'’" and units:
            units.append(c)
        elif c in ".,:" and units and units[-1].isdecimal() and i + 1 < len(text) and text[i + 1].isdecimal():
            units.append(c)
        elif units:
            yield first, start - first, "".join(units)
            units = []
        start += size
    if units:
        yield first, start - first, "".join(units)


def _labels(text, lang, vocab):
    result = []
    for start, size, word in _character_words(text, lang):
        normalized = ud.normalize("NFKC", word).lower().replace("’", "'")
        if lang == "en" and normalized[0].isdecimal():
            try:
                normalized = expand(normalized).lower()
            except ValueError:
                pass
        if not normalized:
            continue
        labels = []
        for c in normalized:
            if c in vocab:
                labels.append((vocab[c], c))
            elif c not in "'ー":
                # The tokenizer contains some accented letters only in decomposed form.
                replacement = ud.normalize("NFD", c)
                if replacement == c or any(p not in vocab for p in replacement):
                    return []
                labels.extend((vocab[p], p) for p in replacement)
        if labels:
            if result and lang not in ("zh", "ja", "th"):
                result.append((vocab[" "], " ", None))
            result.extend((idx, c, (start, size)) for idx, c in labels)
            if len(result) > MAX_LABELS:
                return []
    return result


_SHAPES = {c: i for i, group in enumerate(("", "əʌ", "aɑæ", "ɔ", "eɛ", "ɚɜ", "iyɪj", "uʊ",
    "o", "", "", "", "h", "rɹ", "l", "szß", "ʃʒ", "ðθ", "fv", "tdn", "kgqx", "pbm")) for c in group}
_SHAPES.update(w=7, c=20, ı=6, ğ=20, ç=16, ş=16, ö=8, ü=7, ë=1)
_DIGRAPHS = {"sh": "ʃ", "zh": "ʒ", "th": "θ", "ph": "f", "ch": "ʃ", "ng": "g"}
_SHAPES.update({c: i for i, group in enumerate(("", "ъ", "аяα", "", "еэєε", "", "ийіїыηιυ",
    "ую", "оёοω", "", "", "", "хχ", "рρ", "лλ", "сзζσς", "шщчж", "θδ", "фвφβ",
    "тднцτν", "кгґκγξ", "пбмπμψ")) for c in group})
_HANGUL_VOWELS = (2, 4, 2, 4, 3, 4, 3, 4, 8, 2, 4, 6, 8, 7, 3, 4, 6, 7, 1, 6, 6)


def _mouth(c, following, lang, digraph=True):
    if digraph and lang in ("en", "sq") and c + following in _DIGRAPHS:
        c = _DIGRAPHS[c + following]
    if c in _SHAPES:
        return _SHAPES[c]
    if "가" <= c <= "힣":
        return _HANGUL_VOWELS[(ord(c) - ord("가")) // 28 % 21]
    name = ud.name(c, "")
    if "KATAKANA LETTER " in name or "HIRAGANA LETTER " in name:
        syllable = name.rsplit(" ", 1)[-1]
        return {"A": 2, "E": 4, "I": 6, "O": 8, "U": 7}.get(syllable[-1], 19)
    if "LATIN" in name:
        return _SHAPES.get(ud.normalize("NFD", c)[0], 1)
    # Unmapped scripts get a small vowel-like opening without a phoneme label.
    return 1


class Aligner:
    def __init__(self, root):
        self.path = Path(root) / PACK
        self.session = None
        self.vocab = None
        self.lock = Lock()

    def _load(self):
        if self.session is not None:
            return
        with self.lock:
            if self.session is not None:
                return
            from .engine import session
            vocab = {}
            for row in (self.path / "tokens.txt").read_text(encoding="utf-8").split("\n"):
                if row:
                    token, idx = row.rstrip("\r").rsplit(" ", 1)
                    vocab[token] = int(idx)
            if " " not in vocab or vocab.get("<s>") != 0:
                raise ValueError("Unexpected CTC vocabulary")
            self.vocab = vocab
            self.session = session(self.path / "model.int8.onnx")

    def align(self, x, text, lang, offset=0, partial=False):
        """Return sample-clock events and UTF-16 caption anchors for one clause."""
        if len(text) > 2 * MAX_LABELS or len(x) < RATE // 20 or len(x) > MAX_SECONDS * RATE:
            return [], [], False
        if not any(c.isalnum() for c in text) or not np.isfinite(x).all():
            return [], [], False
        magnitude = np.abs(x)
        active = np.flatnonzero(magnitude > max(.001, magnitude.max() * .015))
        if not len(active):
            return [], [], False
        self._load()
        labels = _labels(text, lang, self.vocab)
        if not labels:
            return [], [], False
        samples = resample_poly(x.astype(np.float32, copy=False), 2, 3)
        logits = self.session.run(["logits"], {"x": samples[None, :]})[0][0]
        path = viterbi(logits, [label[0] for label in labels], partial)
        if path is None:
            return [], [], False
        if partial:
            labels = labels[:(int(path[-1])+1)//2]
            if not labels:
                return [], [], False
        best = logits.max(axis=1)
        peaks = []
        losses = {}
        for i, (idx, _, span) in enumerate(labels):
            frames = np.flatnonzero(path == 2 * i + 1)
            peak = frames[np.argmax(logits[frames, idx])]
            peaks.append(peak)
            if span:
                losses.setdefault(span, []).append(best[peak] - logits[peak, idx])
        # A path always exists for a short enough transcript, even against different speech.
        loss = np.array([value for values in losses.values() for value in values])
        mean_loss = np.mean(loss) if len(loss) else np.inf
        if mean_loss > 7 or mean_loss > 4.2 and np.mean(loss <= 3) < .45:
            return [], [], False
        supported = {span for span, values in losses.items() if min(values) <= 6}
        # 16 kHz wav2vec2 frontend has 320-sample steps and 400-sample receptive fields.
        centers = [(320 * t + 200) * RATE // 16000 for t in peaks]
        gaps = np.flatnonzero(np.diff(active) >= .060 * RATE)
        pauses = [(active[idx] + RATE // 100, active[idx + 1]) for idx in gaps]
        events, anchors = [], []
        seen = set()
        skip_next = False
        pause = 0
        for i, (_, c, span) in enumerate(labels):
            if skip_next:
                skip_next = False
                continue
            if c.isspace() or ud.category(c)[0] == "M":
                continue
            before = centers[i - 1] if i else active[0]
            at = max(active[0], min(active[-1], centers[i] - min(RATE // 14, (centers[i] - before) // 2)))
            if not i:
                at = active[0]
            while pause < len(pauses) and pauses[pause][0] < at:
                left, right = pauses[pause]
                if events and events[-1][0] < left:
                    events.append([int(left), 0, "", 0])
                at = max(at, right)
                pause += 1
            if span in supported and span not in seen:
                anchors.append([round(float(at / RATE), 5), offset + span[0], span[1]])
                seen.add(span)
            following = labels[i + 1][1] if i + 1 < len(labels) and labels[i + 1][2] == span else " "
            skip_next = lang in ("en", "sq") and c + following in _DIGRAPHS
            shape = _mouth(c, following, lang, skip_next) if span in supported else 1
            label = c if shape != 1 else ""
            if not events or at > events[-1][0]:
                events.append([int(at), shape, label, 0])
        if not events:
            return [], [], False
        if not partial and events[-1][0] < active[-1]:
            events.append([int(active[-1]), 0, "", 0])
        return events, anchors, True
