"""CPU-only learned semantic hypotheses. No actions, routes or dialogue history."""
from functools import lru_cache
from pathlib import Path
import string
import re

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


# These identify *requested evidence*, not a path, animation, reply or motor
# coordinate. The learned argument heads above remain in use for corrections
# and compound visits, acquisitions and handoffs.
STATIONS = {"push":"crate", "climb":"steps", "grip_bars":"bars",
            "press_button":"console", "draw_circle":"board", "erase_ink":"board"}
_TASKS = (
    (r"(?:give (?:me )?(?:a )?)?salute\b", "salute"),
    (r"(?:give (?:me )?a )?wave\b", "wave"),
    (r"point\b", "point"), (r"(?:jump|hop|leap)\b", "jump"),
    (r"(?:climb|ascend|go up|step up)\b", "climb"),
    (r"(?:press|push|hit|tap)\b.*\b(?:switch|button|counter)\b", "press_button"),
    (r"(?:push|shove|move the (?:box|crate))\b", "push"),
    (r"(?:grip|grab|hold|hang|use|support|lift|pull)\b.*\bbars?\b", "grip_bars"),
    (r"draw\b.*\bcircle\b", "draw_circle"), (r"(?:erase|wipe|clear)\b.*\b(?:ink|board|circle)\b", "erase_ink"),
    (r"(?:let go|release|drop|put\b.*\bdown|open (?:your )?(?:left |right )?hand)\b", "hand"),
    (r"(?:turn|rotate)\b", "turn"), (r"(?:look|face|focus)\b", "look"),
    (r"(?:walk|step|move)\s+(?:\d+(?:\.\d+)?\s*(?:m|metres?|meters?)\s+)?"
     r"(?:forward|back|backward|backwards|left|right|ahead)\b", "walk"),
)
_ITEMS = r"\b(apple|pen|ball|eraser|spray)\b"
_PLACE = r"\b(blue|red|yellow|crate|box|steps|stairs|bars|board|console|button|apple|pen|ball|eraser|spray|me|player|leo|nia)\b"


def requested(text, name, predicted):
    """Only called on current, addressed Player speech."""
    phrase=" ".join(text.casefold().replace("’","'").split()).strip(" .,!?")
    phrase=re.sub(r"^(?:(?:hello|hey|ok|please|leo|nia|and)\b[&\s,!.:]*)+", "", phrase)
    phrase=re.sub(r"^(?:(?:could|can|would|will) you |i (?:want|need) you to |please )+", "", phrase)
    if re.fullmatch(r"(?:actually[, ]+)?(?:stop|halt|cancel|never mind|nevermind)(?: (?:now|please|that|it|moving|everything))?",phrase):
        return {"kind":"cancel","confidence":1}
    if re.match(r"(?:never |don't |do not |please don't |stop )",phrase):
        return {"kind":"negative","confidence":1}
    if re.match(r"(?:what|where|why|which|when|who|how|did|are|have|is|do you|see|tell me|describe|explain|say|repeat|remember|ask|tell|discuss)\b",phrase):
        return {"kind":"question","confidence":1}
    if re.search(r"\b(?:not|never|don't|without)\b",phrase):
        return {"kind":"other","confidence":1}
    if predicted.get("correction") and re.match(r"(?:no|actually|instead|i meant)\b",phrase):
        return predicted
    steps=[]
    # A resident may discover its own intermediate operations. Only requested
    # effects are added here. Conditional and ambiguous clauses stay advisory.
    for part in re.split(r"\s*(?:,? (?:and then|then|and) |[,;] )\s*",phrase)[:6]:
        part=part.removeprefix("please ").strip()
        if not part:continue
        go=re.match(r"(?:approach|go to|go near|come to|come here|come closer|walk (?:to|towards?)|move (?:to|near)|head to|get (?:near|close to))\b",part)
        target=re.search(_PLACE,part)
        obj=re.search(_ITEMS,part)
        if go and (target or part.startswith("come")):
            where=target[1] if target else "me"
            if obj:where=obj[1]
            where={"box":"crate","stairs":"steps","button":"console","me":"You","player":"You",
                   "leo":"Leo","nia":"Nia"}.get(where,where)
            if where==name:return {"kind":"other","confidence":0}
            steps.append({"type":"approach","target":where})
            continue
        posture=re.match(r"(stand|sit|bend|crouch|lie)\b",part)
        if posture:
            steps.append({"type":"posture","posture":posture[1]})
            continue
        kind=next((k for pattern,k in _TASKS if re.match(pattern,part)),None)
        if kind:
            step={"type":kind}
            if kind=="hand":
                if obj:step["item"]=obj[1]
                side=re.search(r"\b(left|right)\b",part)
                if side:step["side"]=side[1]
            if kind in ("walk","turn"):
                direction=re.search(r"\b(left|right|forward|ahead|back(?:wards?)?)\b",part)
                if direction:
                    step["direction"]={"ahead":"forward","backwards":"back","backward":"back"}.get(direction[1],direction[1])
                if kind=="walk":
                    distance=re.search(r"\b(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?)\b",part)
                    if distance:
                        metres=float(distance[1])
                        if not .05<=metres<=3:return predicted
                        step["metres"]=metres
            if kind=="look" and target:
                step["target"]={"box":"crate","stairs":"steps","button":"console","me":"You","player":"You",
                                "leo":"Leo","nia":"Nia"}.get(target[1],target[1])
            steps.append(step)
            continue
        if obj and re.match(r"(?:pick|grab|fetch|take(?!.*\bto\b)|lift|get|collect)\b",part):
            steps.append({"type":"pickup","target":obj[1]})
            continue
        if re.match(r"(?:offer|give|hand|pass|bring|deliver|take)\b",part):
            peer="Nia" if name=="Leo" else "Leo"
            item=obj[1] if obj else next((s["target"] for s in reversed(steps) if s["type"]=="pickup"),None)
            if peer.casefold() in part and item:
                steps.append({"type":"offer","target":peer,"item":item})
                continue
        return predicted
    if not steps:return predicted
    final=steps[-1]
    return {"kind":"task","confidence":1,"steps":steps,
            "visit":next((s["target"] for s in steps if s["type"]=="approach"),None),
            "recipient":final.get("target") if final["type"]=="offer" else None,
            "item":next((s["target"] for s in steps if s["type"]=="pickup"),final.get("item")),
            "station":STATIONS.get(final["type"])}
