"""One resident decision. Optional private controls are checked before any action is interpreted."""
import json
import math
import re
from copy import deepcopy
from pathlib import Path

import act
import abilities
import ability_computer
import ability_together
import express
import hands
import mind
from mind import spoken_note as _spoken_note
import resident_rows
import repair
import streaming
from hands import obj, one, words
from resident_help import help_for
import knowledge
import context
import ability_look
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
_HELPED = ("choose", "asked", "line", "act", "hear", "look", "remark", "reply")
CONVERSATION = """Listen to what they mean. If you speak, use your own voice. In ordinary chat, share one brief, relevant thought, then leave space. A few words can be enough. Give a fuller answer when asked. Track who said or did what and what belongs to whom. Skip echoes, filler, made-up details, canned praise and routine offers of help. You can disagree, change the subject or stay silent."""
WORK_SPEECH = """Usually omit say during work. Skip narration. Share real obstacles, questions and requested results."""
CASUAL = "You can simply act or listen. No need to announce plans, describe the scene or fill a pause."
# What a turn of work is made of. Any one of these is a piece of real work.
_MAIN = {"stroke": ("strokes",), "blocks": ("blocks",), "phrase": ("action", "notes"), "moves": ("moves",), "shot": ("power",), "play": ("move",),
         "cook": ("put",), "sky": ("look",), "site": ("editor", "place", "shapes", "block", "program", "remove", "unshape", "press"), "invent": ("parts",)}


def _ways(kind, fields, thought=False):
    """Either a piece of the work, or an explicit end, or a private thought first. All of them are the resident's own choice."""
    # Words can accompany work. At a building site, examine the view first.
    if kind == "site":
        fields = {"see": fields["see"], **fields}
    ways, base = [], [k for k in _REQUIRED.get(kind, ()) if k in fields]
    if kind == "choose":
        ways = [(("do",), fields)] if "do" in fields else []
        ways += [(("wish", "accept"), fields)] if "wish" in fields else []
    adapter = hands.ADAPTERS.get(kind)
    mains = [k for k in getattr(adapter, "MAIN", _MAIN.get(kind, ())) if k in fields]
    for i, main in enumerate(mains):
        if main in fields:
            full = {**fields[main], "minItems": 1} if fields[main].get("type") == "array" else fields[main]
            work = {**{k: v for k, v in fields.items() if k not in mains[:i]}, main: full}
            if kind == "phrase":
                # Legacy notes have their own tempo. ABC carries tempo in the score.
                for key in (("notes","bpm") if main=="action" else ("abc","rows")):
                    work.pop(key,None)
            if kind == "site" and main=="editor":
                work.pop("block", None)
                work.pop("program", None)
            if kind == "site" and main=="block":
                work.pop("program",None)
            if kind == "site":
                # Put the observation and the chosen operation together. Optional
                # focus or memory fields first can obscure the placement itself.
                work = {"see": fields["see"], main: full, **work}
            if "give up" in (work.get("then") or {}).get("enum", []):
                work["then"] = one([k for k in work["then"]["enum"] if k != "give up"])  # Giving up has its own answer without a new piece.
            extra = {"phrase": ["bpm"] if main=="notes" else [], "sky": ["zoom"], "stroke": ["see"], "blocks": ["see"], "site": ["see"], "moves": ["see"]}.get(kind, [])
            extra = getattr(adapter, "NEED", {}).get(main, extra)
            need = tuple(dict.fromkeys([main, *base, *extra]))
            if kind == "phrase" and main == "action" and "rows" in work:
                beat = {k:v for k,v in work.items() if k != "abc"}
                beat["action"] = one([op for op in beat["action"]["enum"] if op in ("studio","play","write","append","layer","voice","edit")])
                ways.append(((*need, "rows"), beat))
                work.pop("rows")
            if kind == "site" and work.get("say") is not None:
                # Keep see and the edit adjacent. A resident who starts with
                # words can make the same edit without giving up that turn.
                ways.append((need, {k: v for k, v in work.items() if k != "say"}))
                ways.append((("say", *need), {"say": fields["say"], **work}))
            else:
                ways.append((need, work))
    if kind == "stroke" and "strokes" in fields and "then" in fields:
        # An answer may open with then. Without this form it could only end the
        # drawing, whatever the resident went on to say about starting it.
        rest = {k: v for k, v in fields.items() if k not in ("then", "say", "strokes")}
        said = {"say": fields["say"]} if "say" in fields else {}
        ways.append((("then", "strokes"), {"then": one([k for k in fields["then"]["enum"] if k != "give up"]), **said,
                                           "strokes": {**fields["strokes"], "minItems": 1}, **rest}))
    ends = [k for k in (fields.get("then") or {}).get("enum") or [] if k in ("finished", "give up", "leave")]
    if ends and kind != "choose":
        rest = {k: v for k, v in fields.items() if k in ("focus", "say", "title", "see", "think")}
        ways.append((("then",), {**rest, "then": one(ends)}))
    return [{**obj(**f), "required": list(need)} for need, f in ways]


def ordered(kind, c):
    if c.get("agency") != 2:
        return not c.get("free") if kind == "hear" else bool(c.get("must"))
    return c.get("source") == "host" and c.get("must") is True and not (kind == "hear" and c.get("free") is True)


def _host_order(text, c, order, source):
    if order:
        return mind.order_line("hear", {**c, "text": text})
    heading = "Message from " + tidy(source or "host", 20)
    return "\n" + heading + _spoken_note(c) + ": " + act.excerpt(str(text or ""), 900)


_SQUARES = {"top left": 1, "top middle": 2, "top right": 3, "middle left": 4,
            "center": 5, "centre": 5, "middle": 5, "middle right": 6,
            "bottom left": 7, "bottom middle": 8, "bottom right": 9}


def _square(value):
    if not isinstance(value, str):
        return value
    name = value.strip().lower().rstrip(".!").replace("-", " ").removesuffix(" square")
    return int(name) if re.fullmatch("[1-9]", name) else _SQUARES.get(name)


def _request(kind, c):
    if kind in act.KINDS:
        return act.request(kind, c)
    if kind in hands.KINDS:
        return hands.request(kind, c)
    if kind == "note":
        return "", "text is a private notebook entry, if you want one.", dict(text=words(250)), dict(temperature=.9)
    if kind == "line":
        members = [tidy(n, 16) for n in (c.get("members") or [])[:6] if n != c["name"]]
        invitees = [tidy(n, 16) for n in (c.get("invitees") or [])[:20]]
        # Asked to choose between the two on every line, a small model leaves after the first.
        # As an option it talks on, and leaves when a talk is over (tests/lab/leave.py).
        fields = dict(gesture=one(hands.GESTURES), then=one(["listen", "leave"]))
        near = ", ".join(members) or tidy(c.get("peer"), 30)
        text = "Face to face with " + near + "."
        if not c.get("turn") and c.get("topic"):
            text += " Opening subject: " + tidy(c.get("topic"), 120)
        if members:
            fields.update(to=one(["everyone"] + members), keep=one(["question", "agreement", "idea"]))
            text += (" Optional to offers the next turn. keep marks a spoken question, idea or mutual agreement.")
            if invitees:
                fields["invite"] = one(invitees)
                text += " invite asks one nearby person to join: " + ", ".join(invitees) + "."
        if len(members) > 1:
            fields.update(listen=hands.number(0, 1800), cutIn={"type": "boolean"})
            if listening := [n for n in members if n in (c.get("listening") or [])]:
                text += " Listening: " + ", ".join(listening) + "."
            text += (' With three or more, "then":"leave" takes only you out. Others continue until fewer than two remain. '
                     "Silence passes the turn now. wait later delays only you. Set listen to seconds to listen until "
                     "addressed, named or time is up (0 waits for an address or name). cutIn true asks for the floor on return.")
        else:
            fields["pause"] = hands.number(0, 30)
            text += ' With two, "then":"leave" ends the talk for both. Omit say for silence, pause sets seconds.'
        text += (' Without it the other person has a turn. Talking moves nothing, so a plan stays a plan.'
                 ' When enough is said, or you want to go and do it, add "then":"leave" after your words and do it next. '
                 + near + (" hear" if len(members) > 1 else " hears") + " your words directly. Speak only for yourself.")
        if str(c.get("language", "")).casefold() in ("albanian", "shqip", "sq"):
            text += (" Fol shqip, me fjali të shkurtra e të natyrshme. Drejtoju personit përballë me ti. "
                     "Mos përsërit atë që sapo dëgjove. Mund edhe të heshtësh ose të largohesh.")
        return CONVERSATION, text, fields, dict(temperature=.95)
    if kind == "reply":
        return CONVERSATION, "Host message" + _spoken_note(c) + ": " + tidy(c.get("text"), 900), {}, dict(temperature=.7)
    if kind == "answer":
        return "", "Viewer " + tidy(c.get("viewer"), 26) + " wrote: " + tidy(c.get("question"), 200) + (
            "\nEarlier from this viewer name: " + tidy(c["known"], 420) if c.get("known") else ""), {}, dict(temperature=.8)
    if kind == "move":
        free = [n for n in c.get("free") or [] if type(n) is int and 1 <= n <= 9]
        text = ("Tic-tac-toe against " + tidy(c.get("peer"), 20) + ". Your turn. Your marks are X, theirs O. Squares 1–9 from top left. Board: " +
                tidy(c.get("grid"), 100) + ". Free cells: " + ", ".join(map(str, free)) +
                '. To mark one, return {"cell":N} with N replaced by a free number. A square name in cell also works. '
                'The table marks it automatically. Pointing or describing a move does not mark it.')
        names = [name + suffix for name, i in _SQUARES.items() if i in free for suffix in ("", " square")]
        cell = {"anyOf": [{"type": "integer", "enum": free}, one(names)]}
        return "", text, (dict(cell=cell) if free else {}), dict(temperature=.5)
    raise ValueError("Unknown request.")


def _focus(c, kind):
    """Short local names point back to the original, revalidated source."""
    a = c.get("attention") or {}
    quiet = kind == "line" and not (c.get("considered") or (c.get("motion") or {}).get("lines"))
    ids, labels = {}, []
    for t in a.get("targets") or []:
        key, label = t["id"], tidy(t["label"], 80)
        if len(key)>96 or quiet and key != a.get("focus"):
            continue
        alias = key
        if re.fullmatch(r"(?:thought|body|sound):(?:\w+:)?[a-z0-9]+-[a-z0-9]+", key):
            alias = "source " + str(len(ids)+1)
            label = label.replace("World report", "news").replace(" 0s ago", " just now")
            if key.startswith("thought:report:") and key != a.get("focus"):
                label = next((tidy(e["text"], 220) for e in a.get("interrupts") or []
                              if e["id"] == key and e["text"] != c.get("spot")), label)
        ids[alias] = key
        if quiet:
            continue
        if key.startswith("thing:") and key[6:] in act._objects(c):
            ident = key[6:]
            for name in act._names_for(c, ident):
                ids[name] = key
            labels.append(f"{act._objects(c)[ident][0]} ({ident})")
            continue
        name = key.split(":")[-1].replace(" ", "").lower()
        labels.append(alias if name == label.replace(" ", "").lower() else f"{alias} ({label})")
    return ids, labels


def _evidence(c, kind, labels):
    small = act.compact(c)
    lines = []
    a = c.get("attention") or {}
    if a:
        if labels:
            lines.append("For focus: " + " | ".join(labels))
        elif kind=="line":
            lines.append('Use wait "attend" to see focus options.')
        for t in (a.get("detail") or [])[:4]:
            lines.append(re.sub(r"^World report [0-9]+s ago — ", "", mind.clip(t, 320)))
        lines.extend(mind.clip(t, 220 if small else 320) for t in (a.get("fringe") or [])[:3]
                     if kind!="line" or not t.startswith(("Also in view", "Other sounds")))
        for event in (a.get("interrupts") or [])[:2]:
            notice = mind.clip(event["text"], 220)
            if event["id"] == a.get("focus") or notice in lines or notice == c.get("spot") or any(notice in t for t in labels):
                continue
            if kind=="line" and notice=="You heard something." and c.get("conversation"):
                continue
            lines.append(notice)
        lines.extend(f"Private slot {i}: {t}" for i, t in enumerate((a.get("working") or [])[:4], 1) if t)
        if len(a.get("working") or []) >= 4 and all(a["working"][:4]):
            lines.append("All slots are full. Omit note to keep them. To replace one, begin note with its number and a space.")
    if c.get("history"):
        lines.append("Earlier messages:\n" + act._rows(c, "history", 3 if small else 6, 160 if small else 240))
    if c.get("unfinished"):
        lines.append("Cut draft, not submitted. Continue or revise:\n" +
                     act.excerpt(json.dumps(c["unfinished"], ensure_ascii=False), 4200))
    if c.get("record"):
        lines.append(mind.clip(c["record"], 360 if small else 650))
    if kind in ("act", "asked", "line", "look", "sky"):
        lines.extend(act.deeds(c))
    if c.get("nextStep"):
        lines.append("Your open intention, yours to keep, change or drop: " + mind.clip(c["nextStep"], 160))
    if c.get("talkNotes"):
        lines.append("Earlier remarks, labelled by the speaker (check what still holds):\n" +
                     act._rows(c, "talkNotes", 1 if small else 4, 180))
    for key, label, limit in (("doing", "In progress", 180), ("subject", "Subject", 300), ("with", "Working with", 200),
                              ("from", "From", 20), ("viewer", "Viewer", 26),
                              ("plan", "Your private plan", 240), ("feedback", "Latest result", 900),
                              ("powerFacts", "Energy and focus", 160),
                              ("workError", "Computer", 220)):
        if key=="feedback" and c.get("done") and c.get(key) and str(c["done"][-1]).startswith(str(c[key])):
            continue
        if (kind, key) in (("asked", "from"), ("answer", "viewer")) or key=="subject" and c.get(key)==c.get("task"):
            continue
        if c.get(key):
            lines.append(label + ": " + act.excerpt(str(c[key]), min(350, limit) if small else limit))
    if c.get("help"):
        lines.append("Requested help:\n" + (ability_look.HELP if c["help"] == "eyes" else express.RULES if c["help"] == "expression" else help_for(c, c["help"])))
    if kind in ("act", "hear") and (how := knowledge.guide(c, small)):
        lines.append(how)
    # At the desk operate is unavailable. The project may be a standalone subject or part of an order.
    if kind == "code" and (c.get("app") in (None, "workshop") or c.get("linux")):
        desk = {**c, "stations": [], "task": c.get("task") or c.get("subject")}
        if how := knowledge.guide(desk, small):
            lines.append(how)
    lines.extend(context.blocks(c, kind, small))
    if c.get("thoughtRecall"):
        lines.append("Your last longer thoughts, newest last:\n" + speech(mind.clip(c["thoughtRecall"], 2100 if small else 6500), 6500))
    if c.get("expressionState"):
        lines.append(act.excerpt(c["expressionState"], 260))
    if c.get("expressionResult"):
        lines.append(act.excerpt(c["expressionResult"], 2000))
    if c.get("expressionChoices") and kind in ("act", "hear"):
        lines.append(act.excerpt(c["expressionChoices"], 560))
    lines.append(act.scene({**c, "goal": ""} if kind=="play" else c))
    if c.get("done"):
        results = "\n".join(act.excerpt(str(t), 900) for t in c["done"][-8:])
        lines.append("Results, latest last:\n" + act.excerpt(results, 160 if small else 2800))
        if kind == "code" and str(c["done"][-1]).startswith("It ran."):
            lines.append("Program output is text. print() has no effect on machines, blocks, the printer or your body.")
    if kind == "act" and c.get("must") and c.get("noWords"):
        lines.append("Your host has heard no words from you in this task.")
    if kind == "hear" and c.get("orderObstacle"):
        lines.append(act.excerpt(c["orderObstacle"], 180) + " Use kind cannot with a spoken reply.")
    if kind in ("hear", "act") and c.get("must") and c.get("orderConflict"):
        lines.append(act.excerpt(c["orderConflict"], 180) + " Tell your host, or ask which part is meant.")
    if kind == "act" and c.get("linuxDone"):
        lines.append("Already done at your Linux computer for this task, latest last:\n" + act._rows(c, "linuxDone", 3 if small else 6, 250))
    if kind == "code" and c.get("typed"):
        lines.append("You already typed at this desk, latest last:\n" + act._rows(c, "typed", 3 if small else 8, 90 if small else 230))
    if kind == "code" and c.get("app"):
        lines.append("Current window: " + c["app"] + ".")
        if c["app"] == "workshop":
            lines.append('Every line for this window goes in sheet: help KIND, new assembly, revise, set t1.lever 1, material save. run is for Python only.')
        elif c["app"] == "model":
            lines.append('Only 3D geometry is evaluated here. For print output or a game, switch with do "open app", name "code".')
        if c.get("monitor"):
            lines.append("Current output: " + act.excerpt(c["monitor"], 650))
    return "\n".join(t for t in lines if t)


def _fits(value, rule):
    """Check the small JSON Schema subset used by the Egg, even with a constrained decoder."""
    if "anyOf" in rule:
        return any(_fits(value, branch) for branch in rule["anyOf"])
    kind = rule["type"]
    if kind == "object":
        fields = rule["properties"]
        return (isinstance(value, dict) and value.keys() <= fields.keys() and value.keys() >= set(rule.get("required", ()))
                and all(_fits(v, fields[k]) for k, v in value.items()))
    if kind == "array":
        return isinstance(value, list) and rule["minItems"] <= len(value) <= rule["maxItems"] and all(_fits(v, rule["items"]) for v in value)
    if "enum" in rule and value not in rule["enum"]:
        return False
    if kind == "string":
        return isinstance(value, str) and rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", 6000)
    if kind == "boolean":
        return type(value) is bool
    if kind == "integer":
        return type(value) is int and rule.get("minimum", -1e100) <= value <= rule.get("maximum", 1e100)
    return kind == "number" and type(value) in (float, int) and rule.get("minimum", -1e100) <= value <= rule.get("maximum", 1e100) and math.isfinite(value)


def mismatch(value, rule, path=""):
    """Name the invalid field, without echoing source code or the whole grammar."""
    if "anyOf" in rule and "properties" not in rule:
        if isinstance(value, dict) and "do" in value:
            for branch in rule["anyOf"]:
                if value["do"] in branch.get("properties", {}).get("do", {}).get("enum", []):
                    return mismatch(value, branch, path)
        return path + " does not match an available form. Check the listed choices."
    if isinstance(value, dict) and "properties" in rule:
        for key, child in value.items():
            field = rule["properties"].get(key)
            if not field:
                return f"{path}{key} is unavailable here. Omit it."
            if not _fits(child, field):
                return mismatch(child, field, path + key + ".")
        if missing := set(rule.get("required", ())) - value.keys():
            return path + " needs " + ", ".join(sorted(missing))
    if isinstance(value, list) and "items" in rule:
        for i, child in enumerate(value, 1):
            if not _fits(child, rule["items"]):
                return mismatch(child, rule["items"], path + str(i) + ".")
    want = rule.get("type", "choice")
    if "enum" in rule:
        want = ", ".join(map(str, rule["enum"][:12]))
    elif "minimum" in rule:
        want += f' {rule["minimum"]} to {rule["maximum"]}'
    elif "maxItems" in rule:
        want += f' of {rule["minItems"]} to {rule["maxItems"]} entries'
    elif "maxLength" in rule:
        want += f' up to {rule["maxLength"]} characters'
    return path.rstrip(".") + " needs " + want + "."


def _control(raw):
    edits = []
    if "focus" in raw:
        edits.append({"focus": raw.pop("focus")})
    command = raw.pop("mind", "")
    mode, _, arg = command.partition(" ")
    if mode == "eyes" and not edits:
        return ability_look.request(arg)
    seconds = 0
    if mode == "remember":
        slot, _, text = arg.partition(" ")
        text = " ".join(text.split())
        if slot not in ("1", "2", "3", "4") or not text.isprintable():
            raise ValueError("Use a working slot from 1 to 4 with up to 120 characters.")
        # A long note keeps its beginning. They see in the slot what was kept.
        edits.append({"slot": int(slot) - 1, "text": text if len(text) <= 120 else text[:119].rsplit(" ", 1)[0] + "…"})
        mode = ""
    elif mode == "later":
        if not arg.isascii() or not arg.isdigit() or not 0 <= int(arg) <= 1800:
            raise ValueError("A delay must be 0–1800 seconds.")
        seconds = int(arg)
    elif mode == "recall":
        if arg != "thought":
            raise ValueError('Use wait "recall thought" to recall longer thoughts.')
    elif mode in ("think", "help"):
        if not arg.strip() or not arg.isprintable() or len(arg) > (96 if mode == "help" else 200):
            raise ValueError("A plan or a help target is missing or too long.")
    elif command not in ("", "pass", "decline", "attend", "pause"):
        # Anything else written here is simply a thought.
        if not command.isprintable():
            raise ValueError("Unknown private command.")
        mode, arg = "think", command[:200]
    return mode, arg if mode in ("think", "help") else "", seconds, edits


_OWN = [" ".join(s.split()).lower() for s in re.split(r"(?<=[.?!])\s+", " ".join((mind.TRUTH, mind.INDEX, mind.CONTROLS, mind.CUES, CONVERSATION, WORK_SPEECH, CASUAL))) if len(s) > 45]


def _recited(text):
    """Small models sometimes read their instructions out loud."""
    text = " ".join(text.split()).lower() if isinstance(text, str) else ""
    return any(s[:60] in text for s in _OWN)


# A clipped quotation mark can pull the rest of the form, or the name of a choice, into the spoken words.
_LEAK = re.compile(r'[\s",{]*"(?:type|say|focus|then|nextStep|note|wait|to|keep|pause|gesture|invite|listen|cutIn|thought|idea|reply|answer)"\s*:.*$|(?<=[.!?…])\s*(?:finished|keep talking|listen|leave)\.?\s*$', re.S)


def _spoken(text, said):
    text = express.distinct_cues(_LEAK.sub("", text))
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


def _once(row):
    """The same sentence as reply and as a step of the plan is spoken once, in the step."""
    bare = lambda v: re.sub(r"\W+", " ", str(v or "")).strip().lower()
    for key in ("reply", "say"):
        words = bare(row.get(key))
        step = next((s for s in row.get("steps") or [] if s.get("do") == "say" and bare(s.get("text")) == words), None) if words else None
        if step:
            # Gestures written beside the words are kept, whichever of the two had them.
            if getattr(row[key], "express", None) and not getattr(step["text"], "express", None):
                step["text"] = row[key]
            row[key] = ""
    return row


def _normal(kind, c, raw, said):
    if kind == "move" and "cell" in raw:
        cell = _square(raw["cell"])
        if type(cell) is not int or cell not in c.get("free", ()):
            raise ValueError("Choose a free square.")
        raw["cell"] = cell
    missing = [key for key in _REQUIRED.get(kind, ()) if key not in raw]
    if kind == "asked" and c.get("contactPush") and "steps" in raw:
        if "answer" in raw:
            raise ValueError("Choose either an answer or one contact stance.")
        missing.remove("answer")
    if c.get("_cut") and "then" in missing:
        missing.remove("then")
    if kind == "sky" and raw.get("then") == "look":
        missing.extend(k for k in ("look", "zoom") if k not in raw)
    if kind == "phrase" and raw.get("notes") and raw.get("action"):
        raise ValueError("Choose ABC action or legacy notes with bpm, not both.")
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


def _none():
    """An empty list of steps. Its form needs no copy of every step that cannot stand in it."""
    return {"type": "array", "items": obj(), "minItems": 0, "maxItems": 0}


def _help_now(kind, c, result):
    """Help that needs no new look at the world is answered inside the turn that asked for it."""
    if (c.get("agency") != 2 or c.get("_oneAsk") or act.compact(c) or kind not in _HELPED or result.get("mode") != "help" or c.get("help")
            or any(result.get(k) for k in ("say", "reply", "express", "deepThink", "nextStep", "lesson"))):
        return ""
    target = str(result.get("text") or "").strip()
    if ":" in target or any(target == t.get("id") for t in (c.get("attention") or {}).get("targets") or []):
        return ""  # The engine measures a thing or a person before it is described.
    answer = ability_look.HELP if target == "eyes" else express.RULES if target == "expression" else help_for(c, target)
    return "" if answer.startswith("Unavailable or unknown") else answer


def _scheduled(steps):
    """Offer one unambiguous timing form. The reader still accepts legacy flat times."""
    rows = []
    if not steps["maxItems"]:
        return steps
    for row in steps["items"]["anyOf"]:
        fields = row["properties"]
        verb = fields["do"]["enum"][0]
        # 'at' is also a physical target. 'when' on the outer answer schedules the task.
        exclude = {"when", "in", "target"} if verb in ability_together.TARGET_AT else {"when", "in", "at"}
        rows.append({**row, "properties": {k: v for k, v in fields.items() if k not in exclude}})
    return {**steps, "items": {"anyOf": rows}}


def turn(kind, c, voice, ask, said, identity=""):
    """One inference, no fallback action or speculative second pass."""
    if kind in ("togetherReply", "togetherReview"):
        system = voice
        if kind == "togetherReview":
            ask(system, ability_together.review(c), obj(), tokens=12)
            return {}
        forms = act.steps_schema({**c, "clock": None, "timedBeat": True})
        mine = ability_together.mine(forms)
        forms = {"anyOf": [{**obj(mine=mine), "required": ["mine"]},
                           {**obj(refuse={"type": "boolean", "enum": [True]}), "required": ["refuse"]}]}
        raw = ask(system, ability_together.prompt(c), forms, tokens=550)
        if not _fits(raw, forms):
            raise ValueError("Invalid reply to joint invitation.")
        if raw.get("refuse"):
            return {"mine": None}
        return {"mine": ability_together.checked_mine(raw["mine"], c["invitation"]["beats"],
                                                     lambda step: _together_step(c, step, said), said)}
    v2 = c.get("agency") == 2
    order = ordered(kind, c)
    stream_order = v2 and c.get("source") == "viewer" and c.get("must") is True and c.get("streamOrder") is True
    c = {**c, "must": order, "streamOrder": stream_order,
         "_explained": False, "_silent": False, "_cut": None}
    rules, task, fields, options = _request(kind, c)
    linux = (c.get("linux") or {}) if kind == "code" else {}
    secret = (c.get("linux") or {}).get("password", "")
    if linux:
        if linux.get("input") == "linux":
            for key in ("app", "monitor", "typed", "workshop", "modelDraft", "workError", "done", "feedback"):
                c.pop(key, None)
            if linux.get("privateScreen"):
                c.pop("image", None)
        else:
            if linux.get("text") and linux["text"] != "Monitor input egg.":
                task += "\nPrivate computer result: " + act.excerpt(str(linux["text"]), 480)
        credential = (linux.get("input") == "linux" and linux.get("state") == "on"
                      and linux.get("installed") is not False and linux.get("hasPassword") is True
                      and c["name"].lower() == linux.get("pc"))
        fields.update(do=one(list(dict.fromkeys([*fields["do"]["enum"], *ability_computer.SCREEN_ACTIONS, "pc"]))),
                      steps=ability_computer.steps_schema(credential=credential, files=bool(c.get("hostFiles"))), then=one(["keep going", "finished"]))
        if linux.get("installed") is not False and linux.get("input") != "linux":
            task += ('\n' + ability_computer.LINUX_FROM_EGG +
                     '\nWhen Linux is installed, open app terminal, browser or files-of-linux opens its Linux app. Egg files remain in the files app.')
    if kind in ("hear", "act", "code") and (c.get("hostFiles") or c.get("hostText")):
        if kind == "code" and "steps" in fields and ((c.get("hostFiles") or {}).get("private") or c.get("hostText")):
            task = task.replace("\n" + ability_computer.LINUX_MENU, "")  # A task with his files does nothing else there.
            fields["do"] = one(["pc", "leave"])
        task += "\n" + ability_computer.host_file_facts(c.get("hostFiles"), kind, str(c.get("hostText") or ""), act.compact(c))
    if v2 and kind == "stroke" and "note" in fields:
        fields["sketchNote"] = fields.pop("note")
        rules = rules.replace("note and series", "sketchNote and series")
        task += (' Choose paper and place before strokes. Each complete stroke goes to the board as you write.'
                 ' The whole page is x 0–150, y 0–100. Begin with a few large shapes. A mark can be as short as '
                 '{"d":"M20 40L30 45","color":"navy"}. Omit unused knobs. color none removes an outline. '
                 'Look with keep going. Check what overlaps and where the ground is before adding detail.')
        fields = {k:fields[k] for k in ("see","place","paper","shared","strokes") if k in fields} | fields
    if kind=="phrase" and "abc" in fields:
        options["tokens"] = max(options.get("tokens", 0), 2500)
        fields["rows"] = words(4000)
        rules = resident_rows.HELP + "\n" + rules
        fields = {k:fields[k] for k in ("action","instrument","title","count","simplify","voice","part","sound","bar","swing","tempo","touch","device","radio","abc") if k in fields} | fields
        task += (' Use rows with action studio for automatic bar counting, or set performance options before abc. Play or studio can start on the first complete bar.'
                 ' For several instruments use studio. For early sound write one bar per voice in turn, then the next bar.'
                 ' Put each header on a separate line. Use abc with action. Legacy notes require bpm and no action.')
    if kind in ("choose", "act", "hear"):
        listed = abilities.ABILITIES.values()
        extra = [mind.clip(getattr(adapter, "SUMMARY", ""), 120)
                 for adapter in hands.ADAPTERS.values() if adapter not in listed]
        if any(extra):
            rules = "\n".join(filter(None, (rules, *extra)))
        if c.get("arena"):
            task += act.ability_arena.menu(c)
    rules = act.excerpt(rules, 6600)
    workshop = c.get("workshop") if kind == "code" and c.get("app") in (None, "workshop") and make else None
    if kind == "code" and c.get("workshop") is not None and make is None:
        c["workError"] = "Workshop unavailable. The operation parser is missing."
    if workshop is None:
        c.pop("workshop", None)
    if workshop is not None:
        fields["ops"] = make.fields(workshop)["properties"]["ops"]
        if hasattr(make, "SHEET"):
            fields["sheet"] = words(6000)
            if workshop.get("kind") != "assembly":
                fields["saveTurn"] = words(40)
                fields["profile"] = hands.some(hands.some({"type": "number"}, 2, 2), 3, 12)
    show_workshop = workshop is not None and c.get("app", "workshop") == "workshop"
    if show_workshop:
        import ability_machine
        small = act.compact(c)
        if small:
            rules += '\nUse wait "help workshop machine", "help workshop solid" or "help workshop parts".'
        else:
            if not workshop.get("kind"):
                rules += "\n" + ability_machine.help_for("assembly")
            rules += ("\nWind wheel is windWheel, spinning shaft output. A generator takes shaft rotation and supplies electricity. "
                      "A battery stores it and starts full. Check chargingA and chargeJ on the stand. A motor consumes power. "
                      "Water flows from tank through connected outlets and inlets. Use stand before and after setting a valve.")
        if hasattr(make, "SHEET"):
            sheet = make.SHEET
            if small:
                sheet = "Workshop sheets use semicolon-separated commands. Metres, x right, y up, z back."
                if c.get("help") not in ("workshop machine", "workshop solid", "workshop parts"):
                    if workshop.get("kind") != "solid":
                        sheet += ("\nMachine editor: new assembly NAME; add ID KIND X Y Z; mount FRAME ID; "
                                  "power BATTERY LOAD; wire A.PIN B.PIN; fit A.PIN B.PIN; test; save; build.")
                    if workshop.get("kind") != "assembly":
                        sheet += ("\nSolid editor: new solid NAME; box ID W H D X Y Z; test; save. "
                                  "saveTurn takes a name and profile of 3–12 radius-height pairs to revolve.")
            elif workshop.get("kind") == "assembly":
                sheet = sheet.partition("Solid editor")[0]
            elif workshop.get("kind") == "solid":
                sheet = sheet.partition("Machine editor")[0] + "Solid editor" + sheet.partition("Solid editor")[2]
            rules += "\n" + sheet
            task += ('\nUse the fewest parts or points needed. For revolved shapes prefer saveTurn. '
                    'For machines use sheet ending in test; save; build. Inspect via ops. Python commands: '
                    + ", ".join(fields["do"]["enum"][:-1]) + '. Leave exits this session.\n')
        rules += "\n" + make.RULES
        if not small and not workshop.get("kind") and hasattr(make, "SOLID") and hasattr(make, "MACHINE"):
            # A new, empty editor offers both vocabularies. Its first operation
            # determines which of them will work for the rest of this batch.
            rules += "\nSolid tools: " + make.SOLID + "\nAssembly tools: " + make.MACHINE
        if workshop.get("kind") != "assembly" and hasattr(make, "SOLID"):
            rules += ("\nA solid box takes id, size and at. There is no colour field. "
                      "set changes assembly ratings only. For four views use look, mode four, focus an ID or an empty string.")
        task += "\nFor workshop operations use ops alone, without do or program.\n"
        if any("=chip" in line for line in workshop.get("summary", "").splitlines()):
            task += ('Machine chip at 10 Hz. Sheet: program FILE def tick():|STATEMENT|STATEMENT ; '
                     'transfer FILE DEVICE.CABLE DEVICE.CHIP . Use | for indented lines. '
                     'read("in"/"in2") and write("out"/"out2",value). Cable .a or .b must be wired to chip.usb and within 2 m of computer.\n')
        if small:
            task += act.excerpt(str(workshop.get("summary") or ""), 850)
        else:
            task += make.words_for(workshop).removeprefix(make.RULES) if hasattr(make, "words_for") else str(workshop.get("summary") or "")
    spoken = "reply" if kind == "hear" else "say"
    if not c.get("muted") and (v2 or not c.get("quiet")):
        fields[spoken] = words(580 if kind == "reply" else 480 if kind == "hear" else 360)
    ids, labels = _focus(c, kind)
    c["_focusIds"] = ids
    if v2:
        fields.pop("gesture", None)  # All live gestures belong to the bracketed line.
        fields = {"focus": one(["", *ids]), **fields}
        if kind in ("choose", "act", "line") and not c.get("private"):
            fields["nextStep"] = words(160)
            task += '\nOptional private nextStep keeps an intention across days. Omit to retain, "" to clear. It starts no work.'
    thought = {**obj(question={**words(240), "minLength": 1}, picture={**words(90), "minLength": 1}, mode=one(["deep"])),
               "required": ["question", "picture"]}
    fields["think"] = {"anyOf": [fields["think"], thought]} if "think" in fields else thought
    if spoken in fields:
        fields = {**{k: fields[k] for k in ("focus", spoken) if k in fields}, **fields}
    schema = {**obj(**fields), "required": {"act": ["steps", "then"], "asked": ["answer"]}.get(kind, [])}
    if kind == "asked" and "steps" in fields:
        common = {k: v for k, v in fields.items() if k not in ("answer", "steps")}
        schema.update(required=[], anyOf=[{**obj(**common, **{key: fields[key]}), "required": [key]}
                                          for key in ("answer", "steps")])
    quick = None
    if kind == "hear":
        # The host's work and a conversation are distinct answers. Only the
        # resident can decide whether success will require a further turn.
        work = [k for k in fields["kind"]["enum"] if k in ("yes", "order")]
        rest = {k: v for k, v in fields.items() if k not in ("task", "when", "steps", "finished")}
        action = {**fields, "kind": one(work)}
        if v2:
            action["steps"] = {**fields["steps"], "minItems": 1}
            rules += "\n" + act.SHORT
            task += ('\nA request to everyone includes you. A wait step gives 1–60 seconds of silence. '
                     'Voice pauses only affect speech. write puts text in your notebook. note is temporary working memory. '
                     'Partner games can use ask, talk or a joint invitation with finger poses.')
        schema.update(required=["kind"], anyOf=[
            {**obj(**action), "required": ["kind", "steps", "finished"]},
            {**obj(**{**rest, "kind": one([k for k in fields["kind"]["enum"] if k not in work])}), "required": ["kind"]}])
        if v2:
            step_rule, aliases = act.quick_step(fields["steps"])
            extras = {k: v for k, v in fields.items() if k in ("focus", "reply", "when", "remember")}
            short = {**obj(**extras, quick=step_rule), "required": ["quick"]}
            schema["anyOf"].append(short)
            quick = (short, aliases, work[0])
            if "reply" in fields:
                # A question about a past event needs no physical step or task.
                answer = obj(answer={**fields["reply"], **({"minLength": 1} if c.get("wordsRequired") else {})}, **{k: fields[k] for k in ("focus", "remember")})
                schema["anyOf"].append({**answer, "required": ["answer"]})
                task += ('\nanswer holds your actual words.' if c.get("wordsRequired") else
                         '\nanswer holds your actual words, silent expression in brackets, or "" for silence.')
            if order:
                # A sequence can open with its first operation, including speech.
                # Immediate steps have exact targets and no scheduling fields. The full
                # kind form can also request a missing name and get the actual obstacle.
                direct = obj(steps=hands.some(act.steps_schema(c, listed=True), 1, 6), finished=action["finished"])
                schema["anyOf"].insert(0, direct)
                # A project has its own turn for work. Its tools do not exist in the room.
                for row in direct["properties"]["steps"]["items"]["anyOf"]:
                    f = row["properties"]
                    if f["do"]["enum"] == ["start"]:
                        launch_fields = {k: f[k] for k in ("screen", "together", "target", "posture", "minutes") if k in f}
                        launch = obj(start=f["activity"], **launch_fields)
                        launch["required"] = ["start"] + (["target"] if "target" in launch_fields and "target" in row.get("required", []) else []) + (["minutes"] if "minutes" in launch_fields else [])
                        schema["anyOf"].append(launch)
    if kind == "act" and v2:
        # Stopping a project cancels the queue. Never accept new work that the
        # resident will be told was discarded after the fact.
        stop = [t for t in fields["then"]["enum"] if t in ("stop", "cannot")]
        schema["anyOf"] = [
            {**obj(**{**fields,"then":one(["keep going","finished"])}),"required":["steps","then"]},
            {**obj(**{**fields,"steps":_none(),"then":one(stop)}),"required":["steps","then"]}]
        task += ('\nthen stop or cannot cancels the task with empty steps. To do the steps, use finished or keep going.'
                 ' For braking, use a drive step with command stop.' if c.get("riding") else
                 '\nStopping or reporting inability uses empty steps. To do steps, use finished or keep going.')
    if kind == "code":
        # At the computer an answer works in the workshop, works with a program or uses mind. Leaving is a choice too.
        # Lead with the operation. Speech remains possible alongside it or on its own.
        plain = {k: fields[k] for k in ("focus", "say") if k in fields}
        desk = {**plain, **{k: v for k, v in fields.items() if k not in ("ops", "sheet", "saveTurn", "profile")}}
        ways = [((k,), {**plain, k: fields[k]}) for k in ("sheet", "ops") if k in fields]
        if "saveTurn" in fields:
            ways.append((("saveTurn", "profile"), {**plain, "saveTurn": fields["saveTurn"], "profile": fields["profile"]}))
        actions = desk["do"]["enum"]
        if "linux" in actions:
            ways.append((("do", "steps"), {**plain, "do": one(["linux"]), "steps": fields["steps"], "then": fields["then"]}))
            ways.append((("do",), {**plain, "do": one(["linux"])}))
        if "egg" in actions:
            ways.append((("do",), {**plain, "do": one(["egg"])}))
        if "pc" in actions:
            ways.append((("do", "steps"), {**plain, "do": one(["pc"]), "steps": fields["steps"], "then": fields["then"]}))
        if "replace" in actions and v2:
            # Bind both pieces to a single edit. The underlying editor still
            # requires the resident's exact old text to occur just once.
            fields.update(oldText=words(3000), newText=words(3000))
            ways.append((("do","oldText","newText"), {**plain,"do":one(["replace"]),
                         "oldText":fields["oldText"],"newText":fields["newText"]}))
            task += ('\nFor replace, oldText is an exact unique substring and newText is its replacement. '
                     'For a line by number use {"do":"edit lines","name":"3","program":"print(5)"}. Editing does not run it.')
        runs = ("run", "build it", "save it", "put it on the chip")
        # Keep file names, input and source tied to the action that consumes them.
        for group, names, extra in (
            (("model build","model draw","model layer","model brush","model view"), ("name","program"), ["program"]),
            (("model load","model combine","model unpack","model give","model save","model stamp"), ("name",), ["name"]),
            (("model inspect","model print","model undo","model redo","model new"), ("name","program"), []),
            (runs, ("program","name","chip"), [] if c.get("program") else ["program"]),
            (("edit lines",), ("name","program"), ["name","program"]),
            (("test",) if v2 else ("test","replace"), ("program",), ["program"]),
            (("open a file","mouse","key","display"), ("name",), ["name"]),
            (("open app",), ("name","program"), ["name"] if c.get("app") else []),
            (("take picture","leave","stand up","sit","stop","undo"), ("name",), [])):
            allowed = [op for op in actions if op in group]
            if allowed:
                option = {**plain, "do":one(allowed), **{k: desk[k] for k in (*names,"think") if k in desk}}
                if group == ("open app",) and "name" in option:
                    installed = bool(linux) and linux.get("installed") is not False
                    option["name"] = ability_computer.app_name(one, installed=installed)
                    # In the active window, a desktop command needs an action.
                    # A blank reopen has no effect and returns no new information.
                    current = c.get("app")
                    if current in ability_computer.APPS and "program" in option and v2:
                        ways.append((("do","name","program"), {**option,"name":one([current]),
                                     "program":{**option["program"],"minLength":1}}))
                        option["name"] = one([v for v in option["name"]["enum"] if v != current or installed and v in ability_computer.LINUX_APPS])
                ways.append((("do", *extra), option))
        if spoken in plain:
            # Put optional speech after the operation without changing its schema.
            for _, props in ways:
                props[spoken] = props.pop(spoken)
            ways.append(((spoken,), plain))
        schema["anyOf"] = [{**obj(**f), "required": list(need)} for need, f in ways]
    if kind in _MAIN or kind == "choose":
        ways = _ways(kind, fields)
        if kind == "stroke" and c.get("marks") == 0:
            for way in ways:
                if "strokes" not in way["required"] and "then" in way["properties"]:
                    way["properties"]["then"] = one(["give up"])
            task += " Blank sheet. To finish, include your strokes. You can also give up or pause."
        if kind == "site":
            task += ("\nInspect roof coverage, floor and openings. One block is 0.5 m. A gap above a solid sill is a window, "
                     "not a walk-in door. Check which blocks are actually there. Short batches can be inspected separately.")
        if kind == "choose" and ({"target", "screen"} & fields.keys() or c.get("explicitPause")):
            # Each activity comes with its own targets only.
            first = {**{k: fields[k] for k in ("focus", "say") if k in fields}, **fields}
            aimed = [w for w in act.choice_schema(c, first)["anyOf"] if w["required"]]
            for w in ways:
                w["properties"].pop("target", None)
            ways = aimed + [w for w in ways if "do" not in w["required"]]
        schema["anyOf"] = ways
        task += "\nWords alone do no work and end nothing." if kind in _MAIN else ""
    if v2:
        # A note never competes with an action for a required field. Waiting
        # has its own alternative, including in hear, asked and every editor.
        note, wait = {**words(206), "minLength": 1}, words(206)
        if schema.get("required") and "anyOf" not in schema:
            schema["anyOf"] = [dict(schema)]
        if "anyOf" in schema:
            project = (kind in _MAIN or kind in ("act", "code", "blocks")) and not c.get("private") and not c.get("sharedProject")
            if project:
                fields.update(lesson=words(180), nextStep=words(160))
                task += ('\nOptional lesson writes what you learned to your notebook. '
                         + ('' if kind == "act" else 'nextStep keeps your plan across days. ')
                         + ('' if stream_order else 'wait "pause" sets work aside for later.'))
            for way in schema["anyOf"]:
                way["properties"]["note"] = note
                if project:
                    way["properties"].update(lesson=fields["lesson"], nextStep=fields["nextStep"])
            side = {"focus": fields["focus"], "note": note}
            if project:
                side.update(lesson=fields["lesson"], nextStep=fields["nextStep"])
            # An invitation closes when it is answered. A note can go beside the answer or a wait.
            if not c.get("considered") and kind != "asked":
                schema["anyOf"].append({**obj(**side), "required": ["note"]})
            if spoken in fields:
                side[spoken] = fields[spoken]
            schema["anyOf"].append({**obj(wait=wait, **side), "required": ["wait"]})
        schema["properties"] = {**fields, "note": note, "wait": wait}
    if v2 and c.get("clock") and kind in ("hear", "act"):
        for way in schema["anyOf"]:
            if "steps" in way["properties"] and way["required"] != ["steps", "finished"]:
                way["properties"]["steps"] = _scheduled(way["properties"]["steps"])
        task += ('\nFor scheduled steps only, use the full form with kind on hearing a request. timing holds one of at HH:MM:SS, in seconds or when a named person '
                 + ability_together.EVENTS + '.')
    if v2 and c.get("clock") and not c.get("private") and kind in ("choose", "act", "hear", "line", "reply", "answer"):
        extra = ability_together.anything(act.steps_schema({**c, "clock": None, "timedBeat": True}), timed=not c.get("muted"),
                                         together=kind in ("choose", "act", "hear"))
        branches = schema.get("anyOf") or [dict(schema)]
        schema["anyOf"] = [*branches, *({**obj(**{k: v}), "required": [k]} for k, v in extra.items())]
        schema["properties"] = {**schema["properties"], **extra}
        if "together" in extra:
            task += "\n" + ability_together.BRIEF.partition("Timed steps")[0].rstrip()
        if "timed" in extra:
            task += ' For timed speech give timed with words and one of at, in, when.'
    if kind == "hear" and order and c.get("orderObstacle") and "reply" in fields:
        schema = {**obj(kind=one(["cannot"]), reply={**fields["reply"], "minLength": 1},
                        steps=_none()), "required": ["kind", "reply"]}
        quick = None
    order_rows = c.get("orderRows") if v2 and kind in ("choose", "act") else None
    if order_rows and c.get("private") and c.get("source") == "host":
        order_rows = [row for row in order_rows if row.get("sourceKind") != "stream"]
    if order_rows and c.get("orderChangesAllowed", True):
        row_id = {**words(40), "minLength": 1}
        change = {"anyOf": [
            {**obj(op=one(["up", "down", "drop"]), id=row_id), "required": ["op", "id"]},
            {**obj(op=one(["edit"]), id=row_id, text={**words(300), "minLength": 1}),
             "required": ["op", "id", "text"]},
        ]}
        schema["anyOf"] = [*(schema.get("anyOf") or [dict(schema)]),
                           {**obj(orderChange=change), "required": ["orderChange"]}]
        schema["properties"] = {**schema["properties"], "orderChange": change}
        task += ('\norderChange alone changes your Orders list: op up, down, edit or drop, and the row id below. Only edit takes text. '
                 'Resident rows are yours to change, the other rows only the owner’s.')
    heading = act.ORDER if order else "" if stream_order else "Free choice." + (" Another host Order is already in progress." if c.get("orderActive") else "")
    if c.get("source") == "viewer":
        heading += " This work comes from a viewer’s wish from the stream."
        if stream_order:
            heading += " The owner’s setting requires the act. It gives the viewer no authority over private matters."
    # The host's own wish: the resident itself keeps it quiet. Nothing cuts its words afterwards.
    channel = ("Private channel. Any reply goes only to your host. Your host told you this in private: do not say it aloud, "
               "do not repeat or mention it, and do not say that you were told something. Simply act, as if it were your own choice."
               if c.get("private") else "Public channel.")
    source = c.get("source")
    origin = " Source: " + source + "." if source in ("host", "viewer", "peer", "world", "self") else ""
    system = voice
    if show_workshop:
        if workshop.get("kind") == "assembly":
            task += '\nThis is a draft. Use {"sheet":"save; build"} to fabricate it, or edit further.'
        if workshop.get("kind") == "solid":
            ref = workshop.get("saved")
            if ref:
                task += ('\nSolid already saved as ' + ref + '. Reuse it in a building via {"do":"build it","program":"..."} '
                         'using shape("' + ref + '",x,y,z,w,h,d) once per copy. Each dimension is 0.1 to 48 blocks. '
                         'One metre = 2 blocks. Build structures with fill(material,x1,y1,z1,x2,y2,z2,hollow=True) '
                         'using integer coordinates. Walls need hollow interiors. A person is 4 blocks tall. '
                         'Place objects inside on the floor, clear of walls. Only library IDs and primitives like box work in shape().')
            else:
                task += '\nUse sheet "save" for a library ID.'
        if c.get("task"):
            task += "\nCurrent task: " + c["task"]
            if c.get("subject") == c["task"]:
                c.pop("subject")
        # The current screen and feedback already include the most recent result.
        c.pop("done", None)
        if c.get("feedback"):
            result = c.pop("feedback")
            if result not in task:
                task += "\nLatest result: " + act.excerpt(result, 700 if act.compact(c) else 1500)
    if (kind in _MAIN or kind == "code" and not show_workshop) and c.get("task"):
        task += "\nOriginal task: " + act.excerpt(c["task"], 900)
    # Keep the guidance near the heading even when a long manual gets clipped.
    dialogue = ""
    if spoken in fields:
        if kind in ("asked", "answer") or kind == "hear" and not order:
            dialogue = CONVERSATION
        elif kind in _MAIN or kind in ("code", "act", "move", "step"):
            dialogue = WORK_SPEECH
            if kind == "code" and c.get("told"):
                dialogue += " You already spoke. Give others time to respond."
        elif kind in ("choose", "remark", "look"):
            dialogue = CASUAL
    text = "\n".join(filter(None, (heading + origin + " " + channel, dialogue, identity, rules, task)))
    if c.get("longThought"):
        text += "\n" + speech(c["longThought"], 1250)
    if c.get("hasLongThoughts"):
        text += '\nUse wait "recall thought" when you want to revisit your last six longer thoughts.'
    if order and kind != "hear":
        text += mind.order_line(kind, c)
    if spoken in fields:
        text += "\nOptional words or bracket cues go in " + spoken + "."
    if order and kind in ("hear", "act") and c.get("controls"):
        text += ("\nMatch the requested effect to the machine's actual controls. Inspect or look if uncertain. "
                 "Check every requested output after moving inputs. Ask the host only if the ambiguity remains.")
    heading = text + "\n\nRIGHT NOW\n"
    text = heading + _evidence(c, kind, labels)
    evidence_end = len(text)
    if v2 and c.get("orderFeedback"):
        text += "\nOrder list result: " + tidy(c["orderFeedback"], 180)
    if c.get("speechFacts"):
        text += "\nSpeech: " + tidy(c["speechFacts"], 900)
    if order_rows:
        text += "\nYour order rows, quoted as data:\n" + "\n".join(
            json.dumps({**row, "text": tidy(row["text"], 120)}, ensure_ascii=False) for row in order_rows)
    # Clarify a completed contact after the still-active order row.
    if kind == "act" and order and c.get("stepSucceeded") and c.get("done"):
        last = str(c["done"][-1])
        shared = re.match(r"- offer [^:]+: Shared a ", last)
        if shared or (last.startswith("- push ") and "Contact kept (complete)." in last):
            cue = ("“Shared” confirms one completed contact." if shared else
                   "“Contact kept (complete)” confirms one completed press.")
            text += (f'\n{cue} Repeat it only if requested. '
                     'If nothing remains, close the active order with {"steps":[],"then":"finished"}.')
    if ability_together.TIME.fullmatch(str(c.get("clock", ""))):
        text += "\nClock " + c["clock"] + "."
    if q := c.get("synchronization"):
        text += ("\n" + tidy(q.get("what"), 90) + " at " + tidy(q.get("clock"), 8) + ", "
                 + str(q.get("ready", 0)) + " of " + str(q.get("people", 0)) + " plans received.")
    if c.get("wordsOnly"):
        text += ('\nYou told the host “' + tidy(c["wordsOnly"], 320) +
                 '”. No work started with that reply. If it was a promise, choose steps or explain an obstacle. '
                 'If the conversation is complete, silence is enough.')
    if c.get("stopped"):
        text += ('\nYou stopped your work for this message. The message itself is still open: '
                 'answer it in words or carry it out now.')
    if kind == "hear":
        if order and v2:
            text += ("\nRead the meaning even with typos or another language. Choose the shortest complete response. "
                     "No extra actions, acknowledgments or records of success before results.")
            if "reply" in fields:
                text += ("\nWords, a greeting, a fact or an explanation: answer in your own words. "
                         "Face or voice: answer with the English cue in square brackets. Body poses cannot move a face.")
            text += ("\nProject: start with the activity name, optionally together with a person. "
                     "It handles travel and seating and receives the full request. End the batch at start. "
                     "Desktop and project tools appear on the next turn.\n"
                     "Action: steps with the actual operation. go walks by default, run true runs. "
                     "wait takes seconds. A promise or note performs no work. Never put the answer in the same steps as the look: look first with finished false, answer next turn.")
            if "stop" in fields["kind"]["enum"]:
                text += ('\nThe work in progress has already started. {"kind":"stop"} cancels it immediately. '
                         'start opens a new activity.')
            if c.get("animals") or c.get("animalsElsewhere"):
                text += ("\nUse the animal step for direct interaction. Its action selects what happens. "
                         "feed uses food in hand. call only asks the animal to come.")
            if str(c.get("language", "")).casefold() in ("albanian", "shqip", "sq"):
                if "reply" in fields:
                    text += ('\nFol shqip. Përgjigjja që dëgjohet shkruhet në answer ose reply. '
                             'Përdor shifrat e matura saktë. Për mimikën shkruaj vetëm shenjën në anglisht në kllapa katrore.')
                text += ' Për vrap përdor go me run true. Për heshtje me kohë përdor wait me seconds pa folur.'
                if not c.get("private") and act._partners(c):
                    text += ' Për lojëra me një tjetër mund ta ftosh me ask ose together.'
                if "stop" in fields["kind"]["enum"]:
                    text += ' Për të ndërprerë punën përdor kind stop.'
        text += _host_order(c.get("text"), c, order, source)
    if c.get("barCount"):
        text += "\nSubmitted score timing: " + tidy(c["barCount"], 200)
    if kind == "choose" and c.get("needs"):
        text += "\nYour gauges (100 full): " + tidy(c["needs"], 95) + ". Interests, company, solitude and doing nothing are yours to choose."
    if kind == "choose" and v2 and not c.get("private"):
        text += "\n" + act.free_time(c)
    if kind == "line" and c.get("conversation"):
        # What was just said comes last. It is what a line answers.
        clock = c.get("conversationClock") or []
        rows = [((str(clock[i])+" ") if i<len(clock) and ability_together.TIME.fullmatch(str(clock[i])) else "")+str(line)
                for i,line in enumerate(c["conversation"])]
        text += "\nHeard here, latest last:\n" + act._rows({**c, "conversation": rows}, "conversation", 5 if act.compact(c) else 12, 330)
        text += ('\n"I" and "my" belong to the speaker on each line. You can reply briefly, listen or leave. '
                 "If you want to act on a plan, nextStep can retain your own part. Talking alone starts nothing.")
    image = c.get("image") if c.get("vision") is not False else None
    if image:
        without_picture = text
        if kind == "stroke" and (c.get("liveReference") or not c.get("_timedEye")):
            text += "\nThe first image shows the drawing."
            if c.get("reference"):
                text += " The second is " + ("your actual view." if c.get("liveReference") else "your sketchbook page.")
        else:
            text += "\nEye frame: top=date/time/name/compass/tilt/zoom/place/light; side=energy/focus/hands; bottom=last three sounds heard. Zoom is the lens."
    elif c.get("eyeLine"):
        text += "\nCurrent eye facts: " + tidy(c["eyeLine"], 320)
    content = [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text
    if kind == "stroke" and image and c.get("reference"):
        content.insert(1, {"type": "image_url", "image_url": {"url": c["reference"]}})
    options.setdefault("tokens", 240)
    if act.compact(c):
        options["tokens"] = min(options["tokens"], 900)
    def read(raw):
        if linux and isinstance(raw, dict) and getattr(raw, "cut", None) and (str(raw.get("do", "")).lower() in ("pc", "linux", "egg") or "steps" in raw or "step" in raw):
            return dict(mode="attend", problem="The computer batch was incomplete. No steps were submitted.")
        source_cut = getattr(raw, "cut", None)
        parsed = repair.read(raw, schema)
        if isinstance(raw, dict) and not isinstance(raw, repair.Answer) and not source_cut:
            if parsed.problem or dict(parsed) == raw:
                return _read(kind, c, raw, schema, spoken, workshop, said, quick)
        if parsed.problem:
            return dict(mode="attend" if parsed.cut else "pass", problem="That answer was unclear. Nothing was done.")
        cut = source_cut or parsed.cut
        if cut:
            row = dict(parsed)
            if linux and (str(row.get("do", "")).lower() in ("pc", "linux", "egg") or "steps" in row or "step" in row):
                return dict(mode="attend", problem="The computer batch was incomplete. No steps were submitted.")
            if "together" in row or "timed" in row:
                raise ValueError("The timed decision was cut before it was complete.")
            if "orderChange" in row:
                raise ValueError("The order change was cut before it was complete.")
            if row.get("then") == "finished":
                row.pop("then")
            if kind == "hear":
                row.pop("finished", None)
            if not isinstance(cut, dict):
                # Repair only knows that the text was cut. The receipt names what arrived whole.
                field = next((k for k in reversed(row) if k in streaming.LISTS and isinstance(row[k], list)), None)
                cut = dict(field=field or "fields", count=len(row[field] if field else row))
            try:
                result = _read(kind, {**c, "_cut":cut}, row, schema, spoken, workshop, said, quick)
            except (ValueError, KeyError) as error:
                # Incomplete prerequisites cannot be filled in by the host.
                return dict(mode="attend", cut=cut, unfinished=ability_computer.scrub(row, secret),
                            problem=ability_computer.scrub(str(error), secret)[:180])
            result["cut"] = cut
            return result
        return _read(kind, c, parsed, schema, spoken, workshop, said, quick)
    raw, page = None, ""
    try:
        raw = ask(system, content, schema, **options)
        result = read(raw)
        if told := _help_now(kind, c, result):
            # A picture counts for two seconds only. The second question goes on in words.
            words_only = dict(text_correction=True) if image else {}
            open_ = content if not image else text + ("\nNo new picture is attached. Do not claim a current view. "
                                                      "If you need to see again, ask for a fresh look.")
            page = "You asked for help with " + tidy(result["text"], 40) + ":\n" + told
            raw = ask(system, open_, schema, **words_only, appendix=page + "\nThe question above is still open. Answer it now.", **options)
            # What they noted or turned to while asking stays done.
            first, result = result, read(raw)
            if first.get("edits"):
                result["edits"] = [*first["edits"], *(result.get("edits") or [])]
        return result
    except (ValueError, KeyError, TypeError) as e:
        # The resident hears why the answer did not work and chooses again. Nothing is chosen for them.
        c["_explained"] = isinstance(e, act.NoReading)
        c["_silent"] = isinstance(e, act.NoWords)
        # The drawing sheet and study are work materials. A requested eye
        # capture can replace the sheet and must follow normal camera rules.
        sheet = kind == "stroke" and image and not (c.get("_timedEye") or c.get("liveReference"))
        if image and not sheet:
            options["text_correction"] = True
            c.pop("image", None)
            # The gaze detail includes unlabelled continuation rows. Retire the whole
            # reading from the prompt and validation without changing the caller.
            if attention := c.get("attention"):
                c["attention"] = {**attention, "detail": [],
                                  "fringe": [t for t in attention.get("fringe") or [] if not t.startswith("Also in view")]}
                c["others"] = []
            text = heading + _evidence(c, kind, labels) + without_picture[evidence_end:]
            text += ("\nNo new picture is attached. Correct the previous answer using the text only. "
                     "Do not claim a current view. If you need to see again, ask for a fresh look.")
            if kind == "act" and "verified" in schema["properties"]:
                readings = list(act._observations(c))
                old_hint = act.verification_hint(schema["properties"]["verified"]["enum"])
                text = text.replace(old_hint, act.verification_hint(readings), 1)
                schema = deepcopy(schema)
                for branch in [schema, *schema.get("anyOf", [])]:
                    props = branch.get("properties", {})
                    if "verified" in props:
                        if readings:
                            props["verified"] = one(readings)
                        else:
                            del props["verified"]
        if page:
            text += "\n\n" + page
        if getattr(e, "too_long", False):
            told = text + "\n\nYour answer reached the limit of " + str(options["tokens"]) + " tokens before it was complete. Nothing of it happened."
        else:
            has_plan = (isinstance(raw, dict) and any(str(k).strip().lower() in ("together", "mine") for k in raw)
                        or isinstance(raw, str) and re.search(r'\b(?:together|mine)\b\s*["\']?\s*:', raw, re.I))
            attempt = "" if linux or has_plan or image else ability_computer.scrub(json.dumps(raw, ensure_ascii=False), secret)[:500] + " "
            told = text + "\n\nYour answer " + attempt + "could not be used: " + ability_computer.scrub(str(e), secret) + " Nothing of it happened."
        if isinstance(e, act.UnresolvedReference):
            told += ("\nRepeating the invalid step will fail again. Choose a feasible action toward the same goal "
                     "or report the obstacle truthfully.")
            if order and kind == "hear":
                told += (' If there is no way to do it now, {"kind":"cannot","reply":"..."} explains why. '
                         'Use the actual choices above. No observation or memory can put a missing object in your hand.')
        else:
            told += " Choose again, the same thing or another."
        retry = None
        try:
            correction = [*content[:-1], {"type": "text", "text": told}] if sheet else told
            retry = ask(system, correction, schema, **options)
            return read(retry)
        except (ValueError, KeyError, TypeError) as second:
            if kind == "hear" and isinstance(second, act.UnresolvedReference):
                again = "Same answer as before, tried 2 times. " if str(e)==str(second) else ""
                told += "\nSecond answer also rejected. " + again + str(second) + " No steps ran. Check which targets exist before choosing."
                return read(ask(system, told, schema, **options))
            if kind == "act" and c.get("stepSucceeded") and c.get("done"):
                return dict(closeFromRecord=True, steps=[])
            if isinstance(retry, dict) and not isinstance(retry, repair.Answer):
                if secret:
                    raise ValueError(ability_computer.scrub(str(second), secret)) from None
                raise
            return dict(mode="pass", problem="That answer was unclear. Nothing was done.")


def _together_step(c, step, said):
    try:
        result = act.checked("act", c, {"steps": [step], "then": "keep going"}, lambda t: _spoken(t, said))["steps"][0]
    except (KeyError, ValueError) as exc:
        raise ValueError("A beat needs a valid body step from the available choices.") from exc
    attach(result)
    return result


def _read(kind, c, raw, schema, spoken, workshop, said, quick=None):
    raw = deepcopy(raw)
    if not isinstance(raw, dict):
        raise ValueError("Expected a decision object.")
    if kind == "step" and isinstance(raw.get("next"), str):
        crop = raw["next"].strip().lower()
        raw["next"] = hands.plant_choices(c.get("options") or []).get(crop, raw["next"])
    linux = (c.get("linux") or {}) if kind == "code" else {}
    secret = (c.get("linux") or {}).get("password", "")
    pc_steps = None
    if kind == "code" and str(raw.get("do", "")).lower() in ("pc", "linux", "egg"):
        if not linux:
            raise ValueError("Sit at a computer before choosing its screen.")
        if "steps" in raw and "step" in raw:
            raise ValueError("Use one step field for the computer batch.")
        raw["do"] = raw["do"].lower()
        if raw["do"] == "egg" and ("steps" in raw or "step" in raw):
            raise ValueError('Use {"do":"egg"} to open the Egg workshop screen.')
        if raw["do"] == "pc" or "steps" in raw or "step" in raw:
            value = raw.pop("steps", raw.pop("step", None))
            pc_steps = ability_computer.parse_steps(value, secret, default_wait=5 if raw["do"] == "linux" else 0)
    raw = ability_computer.scrub(raw, secret)
    if (kind == "hear" and c.get("must") and c.get("orderObstacle")
            and (raw.get("kind") != "cannot" or raw.get("steps") or any(k in raw for k in ("timed", "together", "wait")))):
        raise ValueError("The requested object is absent. Use kind cannot with your own spoken reply.")
    if "orderChange" in raw:
        shape = schema["properties"].get("orderChange")
        if raw.keys() != {"orderChange"} or not shape or not _fits(raw["orderChange"], shape):
            raise ValueError("Provide only the order change with its operation and row id.")
        if raw["orderChange"]["op"] == "edit" and not raw["orderChange"]["text"].strip():
            raise ValueError("An order edit needs replacement text.")
        return raw
    deep_thought = raw.pop("think") if isinstance(raw.get("think"), dict) else None
    if deep_thought is not None and not _fits(deep_thought, schema["properties"].get("think", {})):
        raise ValueError("Invalid longer thought request.")
    for field in ("together", "timed"):
        if field not in raw:
            continue
        shape = schema["properties"].get(field)
        if raw.keys() != {field} or not shape or not _fits(raw[field], shape):
            raise ValueError("Provide only the timed choice or invitation in this turn.")
        row = raw[field]
        if field == "timed":
            ability_together.clock(row)
            row["words"] = _spoken(row["words"], said)
            row["text"] = row["words"]
            attach(row)
        else:
            row["what"] = tidy(row["what"], 90)
            ability_together.checked_mine(row["mine"], row["beats"], lambda step: _together_step(c, step, said), said)
        return {field: row, **({"deepThink": deep_thought} if deep_thought else {})}
    # Old replies are still understood, but only the split form is shown.
    if any(k in raw and not isinstance(raw[k], str) for k in ("mind", "wait", "note")):
        raise ValueError("Private controls are text.")
    old = raw.pop("mind", None)
    note = raw.pop("note", None)
    wait = raw.pop("wait", None)
    if kind == "stroke" and note is not None and c.get("agency") != 2:
        raw["note"], note = note, None
    if any(v is not None and (c.get("agency") != 2 or not _fits(v, words(206)) or _recited(v))
           for v in (old, note, wait)):
        raise ValueError("Invalid private field.")
    if old is not None:
        if note is not None or wait is not None:
            raise ValueError("Use note and wait without the old mind field.")
        command, space, argument = old.partition(" ")
        if command == "remember" and space:
            note = argument
        else:
            wait = old
    if note is not None and not note.strip():
        raise ValueError("A private note needs words.")
    if quick and c.get("must"):
        if raw.get("steps") and raw.keys() == {"steps", "finished"}:
            raw["kind"] = "order"
        if "start" in raw:
            launch = next((way for way in schema["anyOf"] if "start" in way["required"] and _fits(raw, way)), None)
            if not launch:
                raise ValueError("Choose one available activity with its own options.")
            verb = launch["required"][0]
            step = dict(do=verb, activity=raw.pop(verb), idea=mind.clip(c.get("text"), 240), **raw)
            raw = dict(kind="order", steps=[step], finished=False)
    if quick and "answer" in raw:
        if "reply" not in schema["properties"] or raw.keys() - {"answer", "focus", "mind", "remember"}:
            raise ValueError("An answer cannot contain work.")
        raw.update(kind="talk", reply=raw.pop("answer"))
        if c.get("must"):
            raw["finished"] = True  # The resident explicitly chose a complete conversational response.
    if quick and "quick" in raw:
        short, aliases, accept = quick
        if not _fits(raw, short):
            raise ValueError("quick is one available step that completes the whole request.")
        step = act.expand_step(raw.pop("quick"), aliases)
        project = step["do"] == "start"
        if project:
            step["idea"] = tidy(c.get("text"), 240)
        raw.update(kind=accept, steps=[step], finished=not project)
    # A made-up citation is never a reading, even when they insist on closing.
    if (kind == "act" and act._needs_receipt(c) and raw.get("then") == "finished" and raw.get("steps") == []
            and "verified" in raw and raw["verified"] not in schema["properties"].get("verified", {}).get("enum", [])):
        raw.pop("verified")
    # Using something on itself, here or on the ground is simply using it.
    for step in raw["steps"] if isinstance(raw.get("steps"), list) else ():
        if isinstance(step, dict) and step.get("do") == "use" and str(step.get("at")).lower() in (
                str(step.get("what")).lower(), "ground", "floor", "here", "self", "itself", "none"):
            step["at"] = "nothing"
    skipped = []
    if kind == "code" and ("oldText" in raw or "newText" in raw):
        old, new = raw.pop("oldText", None), raw.pop("newText", None)
        if ("oldText" not in schema["properties"] or raw.get("do") != "replace" or "program" in raw
                or not isinstance(old,str) or not old or not isinstance(new,str) or "\n---\n" in old+new
                or len(old)>3000 or len(new)>3000):
            raise ValueError("replace needs exact oldText and newText. For numbered lines use edit lines with name and program.")
        raw["program"] = old + "\n---\n" + new
    if kind == "stroke" and c.get("agency") == 2 and isinstance(raw.get("strokes"), list) and len(raw["strokes"]) <= 24:
        item = schema["properties"]["strokes"]["items"]
        kept = []
        for i, stroke in enumerate(raw["strokes"], 1):
            group = stroke.get("group") if isinstance(stroke, dict) else None
            if isinstance(group, list) and 0 < len(group) <= 24:
                member = item["properties"]["group"]["items"]
                valid = []
                for j, child in enumerate(group, 1):
                    if _fits(child, member):
                        valid.append(child)
                    else:
                        skipped.append(f"stroke {i}, entry {j}: " + mismatch(child, member))
                stroke = {**stroke, "group": valid}
            if _fits(stroke, item):
                kept.append(stroke)
            else:
                skipped.append(f"stroke {i}: " + mismatch(stroke, item))
        raw["strokes"] = kept
    if c.get("agency") == 2 and not _fits(raw, dict(type="object", properties=schema["properties"], required=[])):
        raise ValueError("Invalid choice or unavailable target. " + mismatch(raw, schema))
    if any(_recited(raw.get(k)) for k in (spoken, "thought", "think", "goal", "idea", "mind", "nextStep")):
        raise ValueError("Those are your private instructions. Use your own words, or leave them out.")
    supplied = spoken in raw
    if kind == "line" and "then" not in raw and isinstance(raw.get(spoken), str):
        prefix, marker, cue = raw[spoken].rpartition("[")
        if marker and cue == "leave]":
            raw["then"], raw[spoken] = "leave", prefix.rstrip()
    line = _spoken(raw.pop(spoken, ""), said)
    intention = raw.pop("nextStep", None)
    lesson = raw.pop("lesson", None)
    if lesson is not None and ("lesson" not in schema["properties"] or _recited(lesson)):
        raise ValueError("Write your own observation in an available notebook.")
    if kind == "line" and raw.get("then") in ("listen", "leave"):
        raw["then"] = "finished" if raw["then"] == "leave" else "keep talking"
    if raw.get("focus"):
        raw["focus"] = c["_focusIds"].get(raw["focus"], raw["focus"])
    if wait:
        if wait.isascii() and wait.isdigit():
            wait = "later " + wait
        targets = [name for name in (*c.get("places", ()), *c.get("people", ()), *c.get("small", ()), *(c.get("_focusIds") or {})) if isinstance(name, str)]
        aliases = {alias.casefold(): "eyes look " + target for target in dict.fromkeys(targets)
                   for alias in ("eyes at " + target, "focus " + target, "look at " + target)}
        wait = aliases.get(wait.casefold(), wait)
        if wait == "keep going" and old is None:
            wait = "attend"  # Going on without a piece of work yet: the same question comes back.
        if c.get("streamOrder") and wait in ("pause", "decline", "pass"):
            raise ValueError("Continue the act or explain the obstacle with cannot.")
        if wait == "pause" and "lesson" not in schema["properties"]:
            raise ValueError("Pause is for an open project. Use wait later SECONDS here.")
        if old is None and wait.split(" ", 1)[0] not in ("pass", "decline", "later", "attend", "help", "think", "eyes", "pause", "recall"):
            raise ValueError("Use wait for pass, decline, later, attend, help or think.")
        if wait == "recall thought":
            mode = "recall"
        if wait.startswith("eyes ") and "focus" in raw:
            raise ValueError("Use either eyes or focus for one target.")
        raw["mind"] = wait
    mode, text, seconds, edits = _control(raw)
    if note is not None:
        note = " ".join(note.split())
        prefix = note.partition(" ")[0]
        if prefix in ("1", "2", "3", "4") or old is not None and prefix.isdigit():
            edits.extend(_control({"mind": "remember " + note})[3])
        elif note.strip():
            edits.append({"note": tidy(note,120)})
        if not raw and not mode and not line:
            mode = "attend"
    if "sketchNote" in raw:
        raw["note"] = raw.pop("sketchNote")
    plan, tally = "", ""
    if mode == "think" and workshop is not None and raw.keys() & {"ops", "sheet", "saveTurn"}:
        plan, mode = text, ""
    if mode == "think" and raw:
        # They thought and chose in one go. Both count.
        own = next((k for k in ("thought", "think") if k in schema["properties"] and k not in raw), None)
        if own:
            raw[own] = text
        mode = ""
    if "saveTurn" in raw or ("profile" in raw and workshop is not None):
        if workshop is None or raw.keys() != {"saveTurn", "profile"} or not raw["saveTurn"].strip():
            raise ValueError("Give a solid name in saveTurn and radius-height pairs in profile.")
        raw = {"ops": make.revolved(raw["saveTurn"], raw["profile"])}
    if "sheet" in raw:
        if workshop is None or len(raw) != 1 or not isinstance(raw["sheet"], str) or not raw["sheet"].strip():
            raise ValueError("Use a nonempty design sheet alone at the computer.")
        raw = {"ops": [dict(op="sheet", text=raw["sheet"])]}
    if mode and kind == "hear" and raw.keys() == {"kind"}:
        raw.pop("kind")  # Pausing, passing or thinking first is an answer of its own.
    # Passing the floor can include words, an addressee and a pause.
    floor = kind == "line" and mode in ("pass", "decline") and "invite" not in raw
    if mode and raw and not floor:
        raise ValueError("wait " + mode + " means no action, but an action was chosen too. Use one of them.")
    if not mode and not raw and (line or edits) and (kind in _MAIN or kind == "code"):
        mode = "attend"  # They spoke or noted something. That ends no work, they are asked again.
    # Only a bare square answer on this turn, never a suggestion, gesture or explicit pass.
    if kind == "move" and not mode and not raw and line:
        cell = _square(line)
        if cell and cell in c.get("free", ()):
            raw["cell"] = cell
    if floor:
        out = dict(raw, say=line, mode=mode, text=text, seconds=seconds)
    elif kind == "line" and not mode and (supplied or edits):
        out = {**raw, "say": line}
    elif mode or (not raw and (not supplied or kind not in ("reply", "answer", "remark"))):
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
        if kind == "hear" and c.get("must"):
            if (raw.get("kind") == "cannot" and (c.get("orderObstacle") or c.get("wordsRequired"))
                    or c.get("wordsRequired") and raw.get("kind") == "talk" and not c.get("wordsOnly")) and not act._worded(line):
                raise act.NoWords("Your host has heard no words. Give your answer in reply.")
        if kind == "phrase" and "rows" in raw:
            if raw.get("abc") or raw.get("notes") or raw.get("action") not in ("studio","play","write","append","layer","voice","edit"):
                raise ValueError("Use rows alone with a score action, e.g. studio, play or write.")
            raw["abc"], tally = resident_rows.score(raw.pop("rows"), hands.ADAPTERS[kind].INSTRUMENTS)
        # Words beside the plan count as words. Brackets alone are a face, not an answer.
        c["_voiced"] = act._worded(line)
        out = _normal(kind, c, raw, lambda t: _spoken(t, said))
        if tally:
            out["barCount"] = tally
        out[spoken] = line
        _once(out)
    if plan:
        out["think"] = plan
    if deep_thought:
        out["deepThink"] = deep_thought
    if skipped:
        out["skipped"] = skipped
    if intention is not None:
        out["nextStep"] = tidy(intention, 160)
    if lesson:
        out["lesson"] = speech(lesson, 180)
    if edits:
        out["edits"] = edits
    for row in [out, *out.get("steps", [])]:
        attach(row)
    out = ability_computer.scrub(out, secret)
    if kind == "code" and out.get("do") == "open app" and linux and linux.get("installed") is not False and out.get("name") in ability_computer.LINUX_APPS:
        out["linuxApp"] = out.pop("name")
        out["do"], app = ability_computer.LINUX_APPS[out["linuxApp"]]
        pc_steps = [{"op": "open", "what": app}]
        out.pop("program", None)
    if out.get("do") in ("pc", "linux") and pc_steps is not None:
        out["steps"] = pc_steps
    return out
