"""Creative free-time decisions. Short prompts, strict schemas and checked output."""
import re

import act
import ability_computer
import deepthink
import express
import hands
import inference
import mind
import quickturn
import resident
import streaming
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
    # The room accepts 320 characters. Keep the last word intact and make
    # any omission visible, after checking the full speech field for safety.
    clean = speech(words, max(limit, len(words)))
    out = express.Line(mind.clip(clean, limit) if len(clean) > limit else clean)
    out.express, out.tone, out.unknown = line.express, line.tone, line.unknown
    return out


# The host never waits behind small talk. Lower goes first.
RANK = {"hear": 0, "quick": 0, "reply": 0, "act": 2, "asked": 2, "play": 2, "line": 3, "answer": 3, "choose": 6, "code": 5, "cook": 5, "sky": 5, "chapter": 9, "look": 7, "remark": 7, "condense": 8, "memo": 8, "note": 7}


def think(kind, c, first=None):
    if kind == "deepthink":
        return deepthink.think(c)
    if not isinstance(c.get("name"), str) or not re.fullmatch(r"[^\W\d_][\w' -]{0,15}", c["name"]):
        raise ValueError("Unknown resident.")
    if kind == "quick":
        return quickturn.think(c, lambda text: _said(c, text), inference.decide)
    if isinstance(c.get("crew"), int):
        inference.minds = max(1, min(64, c["crew"] + 1))
    rank = RANK.get(kind, 5) - (3 if resident.ordered(kind, c) else 0)
    heat, room = c.get("heat"), inference.room()
    sent = None
    progress = 0
    key = "answer" if kind == "hear" else "say"
    limit = 320
    secret = (c.get("linux") or {}).get("password", "")

    def preview(draft):
        nonlocal sent
        if sent or len(draft) > 1800:
            return True
        text = ability_computer.scrub(streaming.sentence(draft, key), secret)
        if not text or resident._recited(text):
            return False
        line = resident._spoken(text, lambda t: _said(c, t, limit))
        if not line or len(line) > 320 or resident._recited(line):
            return False
        sent = dict(text=line)
        resident.attach(sent)
        first(sent if len(sent)>1 else str(line))
        return True

    def _ask(system, user, schema, **options):
        if sent or progress:
            raise ValueError("The opening sentence was sent. No further decision was applied.")
        if first and kind in ("line", "reply", "answer", "hear") and c.get("agency") == 2 and not (
                c.get("private") or c.get("muted") or c.get("must") or c.get("channel") != "Room"):
            options["draft"] = preview
        if first and c.get("agency")==2 and c.get("channel")=="Room" and not c.get("private") and (
                kind=="phrase" or kind=="stroke" and c.get("studio")):
            def piece(draft):
                nonlocal progress
                if not any(ch in draft[-16:] for ch in ("}","]","|")):
                    return False
                partial = streaming.partial(draft)
                if (not partial or partial.cut["count"]<=progress or "wait" in partial
                        or partial.get("then")=="give up"):
                    return False
                if ability_computer.scrub(partial, secret) != partial:
                    return False
                if not resident._fits(partial,dict(type="object",properties=schema["properties"],required=[])):
                    return False
                if kind=="stroke" and "strokes" in partial:
                    settings = {k:partial[k] for k in ("paper","place","shared") if k in partial}
                    for item in partial["strokes"][progress:]:
                        if "d" not in item:
                            break
                        try:
                            row = hands.checked(kind,dict(strokes=[item]))["strokes"][0]
                        except ValueError:
                            break
                        first(dict(piece=kind,index=progress,stroke=row,settings=settings))
                        progress+=1
                if kind=="phrase" and partial.get("action") in ("play","studio") and partial.get("abc"):
                    # Saving, inspecting and writing a draft never play it.
                    abc=partial["abc"]
                    if not abc.rstrip().endswith("|"):
                        return False
                    voices = set(re.findall(r"(?im)(?:^\s*|\[)V: *([\w.-]+)", abc))
                    if voices and (len(voices)<2 or partial["action"]!="studio"):
                        return False
                    row={k:partial[k] for k in ("action","abc","instrument","title","simplify","count",
                                                "voice","part","sound","bar","swing","tempo","touch","device","radio") if k in partial}
                    try:
                        hands.checked(kind,row)
                    except ValueError:
                        return False
                    progress=partial.cut["count"]
                    first(dict(piece=kind,bars=progress,voices=len(voices),score=row))
                return False
            options["draft"]=piece
        if isinstance(heat, (int, float)):
            options["temperature"] = max(0.0, min(1.5, options.get("temperature", .6) * float(heat)))
        options.setdefault("tokens", 448)
        appendix = options.pop("appendix", "")
        messages = mind.compose(c, system, user, room)
        if appendix:
            # Everything before it stays the same to the letter, so the server reads only the new part.
            messages = mind.appended(messages, appendix)
        messages = ability_computer.scrub(messages, secret)
        try:
            raw = inference.decide(messages, schema, rank=rank, **options)
        except Exception as error:
            clean = ability_computer.scrub(str(error), secret)
            if clean != str(error):
                error.args = (clean,)
            raise
        if c.pop("_pageRenewed", False) and nearby and hasattr(inference, "warm"):
            inference.warm(messages)
        if sent and (not isinstance(raw, dict) or key not in raw):
            raise ValueError("The opening sentence was sent but the speech field changed.")
        return raw

    c = {"peer": "the others", **c, "_room": room, "_kind": kind}
    # A rented machine answers one question per turn. On this PC a help page can come in the same turn.
    c["_oneAsk"] = getattr(getattr(getattr(inference, "_server", None), "choice", None), "provider", "") == "vast"
    settings = c.get("settings") or {}
    enabled = c.get("fastThinking", settings.get("fastThinking", True)) is not False
    nearby = enabled and (c.get("crew", 1) <= 4 or c.get("distant") is False)
    voice = mind.identity(c)
    if kind == "warm":
        # A startup request carries the public facts only. It cannot generate a decision.
        if nearby:
            inference.warm(mind.compose(c, voice, "", room))
        return {}
    if kind in act.INTERNAL:
        return act.memory(kind, c, voice, _ask)
    result = resident.turn(kind, c, voice, _ask, lambda t: _said(c, t, limit))
    if sent:
        words = result.get("reply" if kind == "hear" else "say", "")
        if not words.startswith(sent["text"]):
            raise ValueError("The opening sentence was sent but the final speech differed.")
        # Keep the intact turn for a worker that declined the preview. The
        # second clip shares the full line's cue limits and starts at word 1.
        count = sum(any(ch.isalnum() for ch in word) for word in sent["text"].split())
        tail = result["continuation"] = {}
        for field in ("express", "tone", "unknown"):
            for cue in result.get(field, [])[len(sent.get(field, [])):]:
                if isinstance(cue, dict) and isinstance(cue.get("at"), int):
                    cue = {**cue, "at": max(1, cue["at"] - count)}
                tail.setdefault(field, []).append(cue)
    return result
