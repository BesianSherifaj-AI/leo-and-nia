"""One resident decision. Optional private controls are checked before any action is interpreted."""
import json
import math
from copy import deepcopy
from pathlib import Path

import act
import express
import hands
from hands import obj, one, words
from resident_help import help_for
from safety import speech, tidy

# During integration the workshop may be absent. Never load an unrelated installed 'make' package.
make = None
if Path(__file__).with_name("make.py").is_file():
    import make

KINDS = act.KINDS + hands.KINDS + ("note", "line", "reply", "answer", "move")
_REQUIRED = {
    "hear": ("kind",), "act": ("then",), "asked": ("answer",), "code": ("do",), "cook": ("put", "seconds", "then"),
    "site": ("then",), "sky": ("then",), "play": ("move", "then"), "invent": ("name", "size", "does", "speed", "tone", "parts"),
    "stroke": ("then",), "blocks": ("then",), "phrase": ("then",), "moves": ("then",),
    "shot": ("power", "arc", "aim", "then"), "step": ("next",), "move": ("cell",),
}


BRACKETS = 14
# What a turn of work is made of. Any one of these is a piece of real work.
_MAIN = {"stroke": ("strokes",), "blocks": ("blocks",), "phrase": ("notes",), "moves": ("moves",), "shot": ("power",), "play": ("move",),
         "cook": ("put",), "sky": ("look",), "site": ("place", "shapes", "program", "remove", "unshape", "press"), "invent": ("parts",)}


def _ways(kind, fields, thought):
    """Either a piece of the work, or an explicit end, or a private thought first. All of them are the resident's own choice."""
    # Words come before the work, so somebody who starts with talking can still go on and do it.
    fields = {**{k: fields[k] for k in ("focus", "mind", "say") if k in fields}, **fields}
    own = {k: v for k, v in fields.items() if k in ("focus", "mind")}
    ways, base = [], [k for k in _REQUIRED.get(kind, ()) if k in fields]
    if kind == "choose":
        ways = [(("do",), fields)] if "do" in fields else []
        ways += [(("wish", "accept"), fields)] if "wish" in fields else []
    mains = [k for k in _MAIN.get(kind, ()) if k in fields]
    for i, main in enumerate(mains):
        if main in fields:
            full = {**fields[main], "minItems": 1} if fields[main].get("type") == "array" else fields[main]
            work = {**{k: v for k, v in fields.items() if k not in mains[:i]}, main: full}
            if "give up" in (work.get("then") or {}).get("enum", []):
                work["then"] = one([k for k in work["then"]["enum"] if k != "give up"])  # Giving up has its own answer without a new piece.
            extra = {"phrase": ["bpm"], "sky": ["zoom"], "stroke": ["see"], "blocks": ["see"], "site": ["see"]}.get(kind, [])
            ways.append((tuple(dict.fromkeys([main, *base, *extra])), work))
    ends = [k for k in (fields.get("then") or {}).get("enum") or [] if k in ("finished", "give up", "leave")]
    if ends and kind != "choose":
        rest = {k: v for k, v in fields.items() if k in ("focus", "mind", "say", "title", "see", "think")}
        ways.append((("then",), {**rest, "then": one(ends)}))
    if "mind" in own and not thought:
        ways.append((("mind",), own))
    return [{**obj(**f), "required": list(need)} for need, f in ways]


def ordered(kind, c):
    if c.get("agency") != 2:
        return not c.get("free") if kind == "hear" else bool(c.get("must"))
    return c.get("source") == "host" and c.get("must") is True and not (kind == "hear" and c.get("free") is True)


def _request(kind, c):
    if kind in act.KINDS:
        return act.request(kind, c)
    if kind in hands.KINDS:
        return hands.request(kind, c)
    if kind == "note":
        return "", "text is a private notebook entry, if you want one.", dict(text=words(250)), dict(temperature=.9)
    if kind == "line":
        text = ("With " + tidy(c.get("peer"), 20) + ". Topic: " + tidy(c.get("topic"), 100) + "\n" +
                act._rows(c, "conversation", 6) + "\nthen finished leaves now, keep talking continues.")
        return "", text, dict(gesture=one(hands.GESTURES), then=one(["keep talking", "finished"])), dict(temperature=.95)
    if kind == "reply":
        return "", "Host message: " + tidy(c.get("text"), 900), {}, dict(temperature=.7)
    if kind == "answer":
        return "", "Viewer " + tidy(c.get("viewer"), 26) + " wrote: " + tidy(c.get("question"), 200), {}, dict(temperature=.8)
    if kind == "move":
        free = [n for n in c.get("free") or [] if type(n) is int and 1 <= n <= 9]
        text = ("Tic-tac-toe against " + tidy(c.get("peer"), 20) + ". You are X. Squares 1–9 from top left. Board: " +
                tidy(c.get("grid"), 100) + ". Free cells: " + ", ".join(map(str, free)))
        return "", text, (dict(cell={"type": "integer", "enum": free}) if free else {}), dict(temperature=.5)
    raise ValueError("Unknown request.")


def _evidence(c):
    small = act.compact(c)
    lines = [act.scene(c)]
    a = c.get("attention") or {}
    if a:
        lines.append("Attention targets: " + " | ".join(t["id"] + " " + tidy(t["label"], 80) for t in a.get("targets") or []))
        lines.append("Focus: " + str(a.get("focus") or "none") + ". " + " ".join(tidy(t, 320) for t in (a.get("detail") or [])[:4]))
        lines.extend("Fringe: " + tidy(t, 220) for t in (a.get("fringe") or [])[:3])
        lines.extend(f"Interruption {t['id']} at {t['at']}: " + tidy(t["text"], 220) for t in (a.get("interrupts") or [])[:2])
        lines.extend(f"Private slot {i}: {t}" for i, t in enumerate((a.get("working") or [])[:4], 1) if t)
    if c.get("history"):
        lines.append("Earlier messages:\n" + act._rows(c, "history", 2 if small else 6, 240))
    for key, label, limit in (("doing", "In progress", 180), ("subject", "Subject", 300), ("with", "Working with", 200),
                              ("from", "From", 20), ("viewer", "Viewer", 26),
                              ("plan", "Your private plan", 240), ("feedback", "Latest result", 900),
                              ("workError", "Computer", 220)):
        if c.get(key):
            lines.append(label + ": " + act.excerpt(str(c[key]), min(350, limit) if small else limit))
    if c.get("done"):
        lines.append("Results, latest last:\n" + "\n".join(str(t)[-900:] for t in c["done"][-8:])[-(480 if small else 2800):])
    if c.get("help"):
        lines.append("Requested help:\n" + help_for(c, c["help"]))
    return "\n".join(t for t in lines if t)


def _fits(value, rule):
    """Check the small JSON Schema subset used by the Egg, even with a constrained decoder."""
    if "anyOf" in rule:
        return any(_fits(value, branch) for branch in rule["anyOf"])
    kind = rule["type"]
    if kind == "object":
        fields = rule["properties"]
        return (isinstance(value, dict) and value.keys() <= fields.keys() and value.keys() >= set(rule["required"])
                and all(_fits(v, fields[k]) for k, v in value.items()))
    if kind == "array":
        return isinstance(value, list) and rule["minItems"] <= len(value) <= rule["maxItems"] and all(_fits(v, rule["items"]) for v in value)
    if "enum" in rule and value not in rule["enum"]:
        return False
    if kind == "string":
        return isinstance(value, str) and len(value) <= rule.get("maxLength", 6000)
    if kind == "boolean":
        return type(value) is bool
    if kind == "integer":
        return type(value) is int and rule.get("minimum", -1e100) <= value <= rule.get("maximum", 1e100)
    return kind == "number" and type(value) in (float, int) and rule.get("minimum", -1e100) <= value <= rule.get("maximum", 1e100) and math.isfinite(value)


def _control(raw):
    edits = []
    if "focus" in raw:
        edits.append({"focus": raw.pop("focus")})
    command = raw.pop("mind", "")
    mode, _, arg = command.partition(" ")
    seconds = 0
    if mode == "remember":
        slot, _, text = arg.partition(" ")
        if slot not in ("1", "2", "3", "4") or not text.isprintable():
            raise ValueError("Use a working slot from 1 to 4 with up to 120 characters.")
        # A long note keeps its beginning. They see in the slot what was kept.
        edits.append({"slot": int(slot) - 1, "text": text if len(text) <= 120 else text[:119].rsplit(" ", 1)[0] + "…"})
        mode = ""
    elif mode == "later":
        if not arg.isascii() or not arg.isdigit() or not 0 <= int(arg) <= 1800:
            raise ValueError("A delay must be 0–1800 seconds.")
        seconds = int(arg)
    elif mode in ("think", "help"):
        if not arg.strip() or not arg.isprintable() or len(arg) > (96 if mode == "help" else 200):
            raise ValueError("A plan or a help target is missing or too long.")
    elif command not in ("", "pass", "decline", "attend"):
        # Anything else written here is simply a thought.
        if not command.isprintable():
            raise ValueError("Unknown private command.")
        mode, arg = "think", command[:200]
    return mode, arg if mode in ("think", "help") else "", seconds, edits


def _spoken(text, said):
    cues = list(express.SPOKEN.finditer(text))
    if len(cues) > BRACKETS:
        text = text[:cues[BRACKETS].start()] + express.SPOKEN.sub("", text[cues[BRACKETS].start():])
    line = said(text)
    if not isinstance(line, express.Line):
        return line
    if len(cues) > BRACKETS:
        line.unknown = [*line.unknown, f"everything after bracket {BRACKETS}"]
    count = sum(any(ch.isalnum() for ch in word) for word in line.split())
    # Filtering a word cannot move its gesture onto a different word or speaker.
    line.express = [cue for cue in line.express if cue["at"] == "start" or 1 <= cue["at"] <= count]
    return line


def attach(row):
    line = next((row[k] for k in ("say", "reply", "text") if isinstance(row.get(k), express.Line)), None)
    if line is not None:
        if line.tone and isinstance(row.get("tone"), int):
            row["gadgetTone"] = row["tone"]
        row.update({k: list(v) for k, v in (("express", line.express), ("tone", line.tone), ("unknown", line.unknown)) if v})


def _normal(kind, c, raw, said):
    missing = [key for key in _REQUIRED.get(kind, ()) if key not in raw]
    if kind == "sky" and raw.get("then") == "look":
        missing.extend(k for k in ("look", "zoom") if k not in raw)
    if kind == "phrase" and raw.get("notes") and "bpm" not in raw:
        missing.append("bpm")
    if missing:
        raise ValueError("Missing choice: " + ", ".join(missing))
    if kind in act.KINDS:
        return act.checked(kind, c, raw, said)
    if kind in hands.KINDS:
        return hands.checked(kind, raw)
    if kind == "note":
        raw["text"] = speech(raw.get("text"), 250)
    return raw


def turn(kind, c, voice, ask, said):
    """One inference, no fallback action or speculative second pass."""
    v2 = c.get("agency") == 2
    order = ordered(kind, c)
    c = {**c, "must": order}
    rules, task, fields, options = _request(kind, c)
    workshop = c.get("workshop") if kind == "code" and make else None
    if kind == "code" and c.get("workshop") is not None and make is None:
        c["workError"] = "Workshop unavailable. The operation parser is missing."
    if workshop is None:
        c.pop("workshop", None)
    if workshop is not None:
        fields["ops"] = make.fields(workshop)["properties"]["ops"]
        rules += "\n" + make.RULES
        task += "\nFor workshop operations use ops alone, without do or program.\n"
        task += make.words_for(workshop).removeprefix(make.RULES) if hasattr(make, "words_for") else str(workshop.get("summary") or "")
    spoken = "reply" if kind == "hear" else "say"
    if not c.get("muted") and (v2 or not c.get("quiet")):
        fields[spoken] = words(580 if kind == "reply" else 480 if kind == "hear" else 360)
    if v2:
        fields.pop("gesture", None)  # All live gestures belong to the bracketed line.
        ids = [t["id"] for t in (c.get("attention") or {}).get("targets") or [] if len(t["id"]) <= 96]
        fields = {"focus": one([""] + ids), "mind": words(206), **fields}
    schema = {**obj(**fields), "required": ["steps", "then"] if kind == "act" else ["answer"] if kind == "asked" else []}
    if kind == "hear":
        # First what kind of answer it is. Only an answer that acts has steps, everything else is optional.
        work = [k for k in fields["kind"]["enum"] if k in ("yes", "order")]
        rest = {k: v for k, v in fields.items() if k not in ("task", "when", "steps", "finished")}
        schema.update(required=["kind"], anyOf=[
            {**obj(**{**fields, "kind": one(work)}), "required": ["kind", "steps"]},
            {**obj(**{**rest, "kind": one([k for k in fields["kind"]["enum"] if k not in work])}), "required": ["kind"]}])
    # After one thought comes the work or its end. More thoughts still fit beside the work.
    thought = kind != "choose" and bool(c.get("plan") or c.get("help"))
    if kind == "code":
        # At the computer an answer works in the workshop, works with a program or uses mind. Leaving is a choice too.
        desk = {**{k: fields[k] for k in ("focus", "mind", "say") if k in fields}, **{k: v for k, v in fields.items() if k != "ops"}}
        plain = {k: v for k, v in desk.items() if k in ("focus", "mind", "say")}
        ways = [("ops", {**plain, "ops": fields["ops"]})] if "ops" in fields else []
        ways += [("do", desk)] + ([("mind", {k: v for k, v in plain.items() if k != "say"})] if "mind" in plain and not thought else [])
        schema["anyOf"] = [{**obj(**f), "required": [k]} for k, f in ways]
    if kind in _MAIN or kind == "choose":
        schema["anyOf"] = _ways(kind, fields, thought)
        task += "\nWords alone do no work and end nothing." if kind in _MAIN else ""
    heading = act.ORDER if order else "Free choice." + (" Another host Order is already in progress." if c.get("orderActive") else "")
    channel = "Private channel. Any reply goes only to your host." if c.get("private") else "Public channel."
    source = c.get("source")
    origin = " Source: " + source + "." if source in ("host", "viewer", "peer", "world", "self") else ""
    system = voice + ("\n" + rules if rules else "") + "\n" + heading + origin + " " + channel
    text = _evidence(c) + "\n\n" + task
    if spoken in fields:
        text += "\nOptional words or bracket cues go in " + spoken + "."
    image = c.get("image") if c.get("vision") is not False else None
    content = [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text
    options.setdefault("tokens", 240)
    if act.compact(c):
        options["tokens"] = min(options["tokens"], 900)
    read = lambda raw: _read(kind, c, raw, schema, spoken, workshop, said)
    raw = ask(system, content, schema, **options)
    try:
        return read(raw)
    except ValueError as e:
        # The resident hears why the answer did not work and chooses again. Nothing is chosen for them.
        told = text + "\n\nYour answer " + json.dumps(raw, ensure_ascii=False)[:500] + " could not be used: " + str(e) + " Nothing of it happened. Choose again, the same thing or another."
        return read(ask(system, [content[0], {"type": "text", "text": told}] if image else told, schema, **options))


def _read(kind, c, raw, schema, spoken, workshop, said):
    raw = deepcopy(raw)
    if c.get("agency") == 2 and not _fits(raw, dict(type="object", properties=schema["properties"], required=[])):
        raise ValueError("Invalid choice or unavailable target.")
    supplied = spoken in raw
    line = _spoken(raw.pop(spoken, ""), said)
    mode, text, seconds, edits = _control(raw)
    if mode == "think" and raw:
        # They thought and chose in one go. Both count.
        own = next((k for k in ("thought", "think") if k in schema["properties"] and k not in raw), None)
        if own:
            raw[own] = text
        mode = ""
    if mode and kind == "hear" and raw.keys() == {"kind"}:
        raw.pop("kind")  # Pausing, passing or thinking first is an answer of its own.
    if mode and raw:
        raise ValueError("mind " + mode + " means no action, but an action was chosen too. Use one of them.")
    if not mode and not raw and (line or edits) and (kind in _MAIN or kind == "code"):
        mode = "attend"  # They spoke or noted something. That ends no work, they are asked again.
    if mode or (not raw and (not supplied or kind not in ("reply", "answer", "remark"))):
        out = dict(mode=mode or "pass", text=text, seconds=seconds, say=line)
    elif "ops" in raw:
        if workshop is None or raw.keys() != {"ops"}:
            raise ValueError("Use workshop operations alone at the computer.")
        result = make.parse({"ops": raw["ops"], "say": ""}, workshop)
        if result["rev"] != workshop.get("rev", 0):
            raise ValueError("Workshop revision changed.")
        ops = result["ops"]
        first = ops[0]["op"] if ops else "nothing"
        if first == "leave":
            out = dict(do="leave", say=line)
        elif first in ("nothing", "refuse"):
            out = dict(mode="decline" if first == "refuse" else "pass", text="", seconds=0, say=line)
        else:
            out = dict(do="workshop", workshop={"rev": result["rev"], "ops": ops}, say=line)
    else:
        out = _normal(kind, c, raw, lambda t: _spoken(t, said))
        out[spoken] = line
    if edits:
        out["edits"] = edits
    for row in [out, *out.get("steps", [])]:
        attach(row)
    return out
