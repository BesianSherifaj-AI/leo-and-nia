"""Creative free-time decisions. Short prompts, strict schemas and checked output."""
import re

import act
import express
import inference
import mind
import resident
from safety import speech


def _said(c, text, limit=240):
    """A spoken line in first person. Small models sometimes write a script instead."""
    line = express.read(re.sub(r"^\W*" + re.escape(c["name"]) + r"\s*:\s*", "", str(text or "")))
    words = str(line)
    # Some write down that they are quiet instead of being quiet.
    if c.get("agency") != 2 and (re.fullmatch(r"\W*(?:quiet(?:ly)?|empty|none|nothing|silen(?:ce|t)|no words|n/?a)?\W*", words, re.I) or re.match(re.escape(c["name"]) + r"\s+\w+s\b", words)):
        words = ""
    # A bare label for silence is silence. "Nothing." as a real answer keeps its capital or full stop.
    if re.fullmatch(r"quiet|empty|none|nothing|silence|silent|no words|n/?a|null", words):
        words = ""
    out = express.Line(speech(words, limit))
    out.express, out.tone, out.unknown = line.express, line.tone, line.unknown
    return out


# The host never waits behind small talk. Lower goes first.
RANK = {"hear": 0, "reply": 0, "act": 2, "asked": 2, "play": 2, "line": 3, "answer": 3, "choose": 6, "code": 5, "cook": 5, "sky": 5, "chapter": 9, "look": 7, "remark": 7, "condense": 8, "memo": 8, "note": 7}


def think(kind, c):
    if not isinstance(c.get("name"), str) or not re.fullmatch(r"[^\W\d_][\w' -]{0,15}", c["name"]):
        raise ValueError("Unknown resident.")
    if isinstance(c.get("crew"), int):
        inference.minds = max(1, min(64, c["crew"] + 1))
    rank = RANK.get(kind, 5) - (3 if resident.ordered(kind, c) else 0)
    heat, room = c.get("heat"), inference.room()

    def _ask(system, user, schema, **options):
        if isinstance(heat, (int, float)):
            options["temperature"] = max(0.0, min(1.5, options.get("temperature", .6) * float(heat)))
        options.setdefault("tokens", 448)
        return inference.decide(mind.compose(c, system, user, room), schema, rank=rank, **options)

    c = {"peer": "the others", **c, "_room": room}
    if kind in act.INTERNAL:
        return act.memory(kind, c, mind.identity(c, interactive=False), _ask)
    limit = 420 if kind == "reply" else 320
    return resident.turn(kind, c, mind.identity(c, personal=False, detailed_actions=kind in ("hear", "act")), _ask, lambda t: _said(c, t, limit), mind.who(c))
