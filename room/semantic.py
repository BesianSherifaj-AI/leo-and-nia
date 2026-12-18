"""CPU-only learned semantic hypotheses. No actions, routes or dialogue history."""
from functools import lru_cache
from pathlib import Path
import string

# Peer is a relative role, decoded only after prediction. A "copy" label means
# the model left that argument unchanged in a correction.
PEER, COPY = "peer", "copy"
HEADS = {
    "kind": ("other", "task", "negative", "question", "cancel"),
    "visit": (None, "You", PEER, COPY),
    "item": (None, "apple", "pen", "eraser", "ball", "spray", COPY),
    "recipient": (None, PEER, COPY),
    "correction": (False, True),
}
TABLE = str.maketrans({ch: " " for ch in string.punctuation + "–—…“”"} |
                      {"'": None, "’": None, "?": " ? "})


def features(text, history):
    """Generic local word, orthographic and position features, shared with fit."""
    words = text.casefold().translate(TABLE).split()[:64]
    seq = ["^", *words, "$"]
    yield "context=" + str(history)
    for i, w in enumerate(seq):
        yield "w:" + w
        if len(w) >= 4:
            yield "p:" + w[:4]
            yield "s:" + w[-4:]
        for step in (1, 2):
            if i + step < len(seq):
                yield str(step) + ":" + w + "/" + seq[i+step]


@lru_cache(maxsize=2)
def _load(path):
    import numpy as np
    with np.load(path, allow_pickle=False) as f:
        return ({s:i for i,s in enumerate(f["features"].tolist())}, f["embedding"],
                f["hidden_bias"], f["out"], f["bias"])


def _interpret(model, text, name, previous=""):
    import numpy as np
    vocab, embedding, bias, out, out_bias = model
    peer = {"Leo":"Nia", "Nia":"Leo"}[name]
    def predict(utterance, prior):
        ids = [vocab[x] for x in features(utterance, prior is not None) if x in vocab]
        h = np.maximum(0, embedding[ids].sum(0) + bias)
        logits = h @ out + out_bias
        answer, certainties = {}, []
        start = 0
        for key, choices in HEADS.items():
            scores = logits[start:start+len(choices)]
            start += len(choices)
            # Only task records carry arguments. The three argument heads
            # are trained conditionally, and never decoded on other records.
            if key in ("visit", "item", "recipient") and answer["kind"] != "task":
                answer[key] = None
                continue
            prob = np.exp((scores - scores.max()) / 1.35)
            p = int(scores.argmax())
            pred = choices[p]
            confidence = float(prob[p] / prob.sum())
            if pred == COPY:
                pred = (prior or {}).get(key)
                confidence = min(confidence, (prior or {}).get("confidence", 0.0))
            if pred == PEER:
                pred = peer
            answer[key] = pred
            certainties.append(confidence)
        answer["confidence"] = round(min(certainties), 5)
        return answer
    prior = predict(previous, None) if previous else None
    return predict(text, prior)


def interpret(text: str, name: str, previous: str = "") -> dict:
    """Interpret a single resident's message and optional preceding request."""
    return _interpret(_load(Path(__file__).with_suffix(".npz")), text, name, previous)
