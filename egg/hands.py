"""What the residents do with their own hands, one decision at a time. The model sees the real
state, says where its hand goes, and looks again. There are no templates here."""
import json
from importlib import import_module
from pathlib import Path
import abilities
import manual
import ability_muscle
import re

from safety import speech, tidy

INK = dict(zip("black red orange yellow green teal blue navy purple pink brown gray".split(),
               "#24323d #d84b3c #ee8a34 #f0b62e #3f9a5b #1f8a86 #2f74c9 #2b3f73 #7e58b5 #e57fa6 #8a5a35 #7b858a".split()))
BLOCKS = "white cream red orange yellow green mint teal blue navy purple pink brown wood stone gray black gold glass light".split()
HANDS = ["line", "curve", "round", "box", "fill round", "fill box", "dots"]
MOVES = ["step left", "step right", "step forward", "step back", "turn left", "turn right", "spin", "jump", "crouch", "sway",
         "arms up", "arms wide", "arms down", "right arm up", "left arm up", "arms forward", "clap", "nod", "shake head", "bow", "freeze"]
TOOLS = ["marker", "chalk", "spray", "neon", "eraser"]
GESTURES = ["none", "laugh", "clap", "cheer", "think", "bow", "stretch", "facepalm"]
THEN = ["keep going", "finished", "give up"]
NOTES = "A3 B3 C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5 B5 C6"


def name(text):
    """A title, or nothing. Small models sometimes write the word empty instead of leaving it empty."""
    text = speech(text, 46)
    return "" if re.fullmatch(r"\W*(?:empty|none|nothing|untitled|title|n/?a)?\W*", text, re.I) else text


def obj(**fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


def words(n):
    return {"type": "string", "maxLength": n}


def number(lo, hi):
    return {"type": "integer", "minimum": lo, "maximum": hi}


def one(options):
    return {"type": "string", "enum": options}


def some(item, lo, hi):
    return {"type": "array", "minItems": lo, "maxItems": hi, "items": item}


CARE = "\nDo not make hateful, sexual or gory content or mock a real person."
DRAW = """On the whiteboard x runs from 0 left to 100 right, y from 0 top to 100 bottom. Each stroke has a part label, color, tool, brush width 1–20, hand and [x,y] points. Markers are clean, chalk rough, spray soft, neon glows and eraser removes. Round and box use two opposite corners. Fill covers what lies beneath. A line joins points, a curve bends through 3–9, dots mark individual points.""" + CARE
BUILD = """The rug grid has 10 blocks on each axis. x 0 left to 9 right, y 0 ground to 9 top, z 0 front to 9 back. A placement fills every block between from and to inclusive. Each block needs ground or an existing neighbour. Occupied blocks cannot be replaced or removed.""" + CARE
PLAY = f"""At the piano, compose your own music instead of copying an existing song. Each entry is "NOTE beats" or "rest beats", one note or chord per duration. Keys: {NOTES}, # for sharps, + joins simultaneous keys. Beats 0.25–4, bpm 50–170."""
DANCE = manual.DANCE
HOOP = """The hoop is 2.35 m high. A throw takes power 0–100, arc 30–75 degrees upwards and aim -20 left to 20 right. The engine measures where the ball goes."""
KINDS = ("stroke", "blocks", "phrase", "moves", "shot", "step", "look", "remark")

# Optional editor adapters are installed alongside this file. An absent
# editor keeps the existing tools, including support for old work in saves.
ADAPTERS = {}
for kind, module in (("stroke", "ability_draw"), ("phrase", "ability_music")):
    if Path(__file__).with_name(module + ".py").is_file():
        adapter = import_module(module)
        if callable(getattr(adapter, "request", None)) and callable(getattr(adapter, "checked", None)):
            ADAPTERS[kind] = adapter


def summaries(small=False, context=None):
    listed = abilities.ABILITIES.values()
    own = (tidy(getattr(adapter, "SUMMARY", ""), 120) for adapter in ADAPTERS.values() if adapter not in listed)
    if context is not None and "available" in context:
        keys = context.get("available")
        lines = []
        for key, module in abilities.ABILITIES.items():
            if key == "models" and (context.get("riding") or keys is not None and "computer" not in keys):
                continue
            if key in ("materials", "plans") and context.get("riding"):
                continue
            if key == "plans" and keys is not None and "site" not in keys:
                continue
            if key == "phone" and context.get("phone"):
                continue
            if key == "driving" and (context.get("atVehicle") or context.get("riding")):
                continue
            if key == "models" and "options" not in context:
                continue  # Already described in the computer menu.
            lines.append(key + " · " + tidy(module.SUMMARY, 160))
        return "\n".join(t for t in (*lines, *own) if t)
    return "\n".join(t for t in (abilities.summary(small), *own) if t)


LOOK = " see: what is there now and what it needs next, honestly, in a few words. part: what the piece is, like roof or left eye. title: your name for it when it is finished."


def _aim(c, verb):
    return "" if c.get("subject") or c.get("done") else f" Nobody chose a subject. What do you want to {verb}? Say it in see."


def roomy(c):
    return c.get("_room", 48000) >= 13000


def plant_choices(options):
    crops = {}
    for label in options:
        if m := re.fullmatch(r"plant ([a-z]+) in bed [1-4]", label):
            crop = m[1]
            crops[crop] = label if crop not in crops else None
    return {crop: label for crop, label in crops.items() if label}


def request(kind, c):
    """Rules, present task, fields and inference options for one voluntary turn."""
    if kind in ADAPTERS and (kind != "stroke" or c.get("studio")):
        return ADAPTERS[kind].request(c)
    if kind == "stroke":
        mate = tidy(c.get("mate"), 20)
        pair = (f" Shared board with {mate}. Your x 0–100 spans the {tidy(c.get('side'), 12)} half of the whole board." if mate else "")
        stroke = obj(part=words(26), color=one(list(INK)), brush=number(1, 20), tool=one(TOOLS), hand=one(HANDS), points=some(some(number(0, 100), 2, 2), 1, 9))
        stroke["properties"]["opacity"] = {"type": "number", "minimum": 0, "maximum": 1}
        return (manual.DRAW + CARE if roomy(c) else DRAW) + " Optional opacity 0–1 per stroke.", "Draw your own picture instead of copying an existing character. Up to 3 strokes, then look again. keep going offers another turn." + LOOK + _aim(c, "draw") + pair, dict(see=words(110), strokes=some(stroke, 0, 3), then=one(THEN), title=words(46)), dict(temperature=.6, tokens=460)
    if kind == "blocks":
        corner = some(number(0, 9), 3, 3)
        block = obj(part=words(26), color=one(BLOCKS), **{"from": corner, "to": corner})
        view = str(c.get("views") or "")[:1600]
        return (manual.BUILD if roomy(c) else BUILD), "Now up to 4 placements. keep going gives you the next ones after you have looked, for as many turns as you want." + LOOK + _aim(c, "build") + " Dot is empty.\n" + view, dict(see=words(110), blocks=some(block, 0, 4), then=one(THEN), title=words(46)), dict(temperature=.6, tokens=460)
    if kind == "moves":
        num = {"type": "number"}
        joints = "headYaw headPitch eyeYaw eyePitch torsoYaw torsoPitch step side turn crouch weight lean relax soft".split()
        parts = "Shoulder ShoulderOut Elbow Wrist Hand Hip Knee Ankle Thumb Index Middle Ring Pinky".split()
        joints.extend(side + part for side in ("left", "right") for part in parts)
        vals = obj(**dict.fromkeys(joints, num), left=some(num, 3, 3), right=some(num, 3, 3), jump=number(0, 1))
        keys = some(obj(t=num, values={**vals, "required": []}), 1, 8)
        title = words(40)
        def command(names, **fields):
            return obj(cmd=one(names.split("|")), **fields)
        record = c.get("movement") or {}
        choices = [obj(name=title, keys=keys)]
        # Older rooms may omit the draft field. A known empty library or
        # missing draft cannot supply keys for a command that depends on them.
        if record.get("draft", True):
            choices += [command("edit", changes=keys), command("review"),
                        command("keep", name=title, replace={"type": "boolean"})]
        if record.get("mine", True):
            choices += [command("play|sync", name=title), command("teach", name=title, to=title),
                        command("routine", name=title, routine=some(title, 1, 12), bpm=number(20, 300))]
        if record.get("lessons", True):
            choices.append(command("learn", by=title, name=title, **{"as": title}))
        choices += [command("posture", weight=num, lean=num, relax=num), command("getup|reset posture")]
        choices.extend(ability_muscle.forms())
        item = {"anyOf": choices}
        state = json.dumps(record, ensure_ascii=False, separators=(",", ":"))
        text = "Your movement record " + state + ("\nMusic: " + tidy(c["music"], 60) if c.get("music") else "")
        if record.get("draft"):
            save = dict(cmd="keep", name=record["draft"], replace=False)
            text += ("\nYour saved move names are " + json.dumps(record.get("mine", []), ensure_ascii=False) +
                     ". Only a successful keep adds a draft to that list. It can be kept even if some joints fell short. "
                     "To add it to your move library use moves: [" + json.dumps(save, ensure_ascii=False) +
                     "]. Choose a free name, or replace true to overwrite your own move. "
                     "A memory note saves no keys. Finished alone leaves the library unchanged. "
                     "Only libraryStatus confirms a save. You can also revise, try another move or stop.")
        else:
            text += ("\nNo draft yet. A first trial takes name and keys, then keep going lets you review it and decide about keeping it. "
                     "Time starts in the present pose. Allow time before the first target.")
        fields = dict(see=words(110), moves=some(item, 0, 1), then=one(THEN))
        return DANCE + "\n" + ability_muscle.HELP, text, fields, dict(temperature=.6, tokens=1200)
    if kind == "shot":
        return (manual.HOOP if roomy(c) else HOOP), "Distance (m): " + tidy(c.get("distance"), 20), dict(thinking=words(90), power=number(0, 100), arc=number(30, 75), aim=number(-20, 20), then=one(THEN[:2])), dict(temperature=.4)
    if kind == "step":
        options = [tidy(t, 60) for t in c.get("options") or []][:24]
        text = tidy(c.get("spot"), 160) + "\nOptions for next: " + ", ".join(options)
        crops = plant_choices(options)
        if crops or any(re.match(r"(?:water|harvest) bed [1-4]\b", o) for o in options):
            text = tidy(c.get("spot"), 160) + "\nTo plant, water, harvest or finish, return one exact answer for the available beds (1-4). Speech does no work.\n"
            text += " ".join(json.dumps({"next": o}, separators=(",", ":")) for o in options)
            if crops:
                text += "\nA crop alone in next also plants it in the listed empty bed: " + ", ".join(crops)
                options.extend(crops)
        return "", text, (dict(next=one(options)) if options else {}), dict(temperature=.8)
    if kind == "look":
        choice = "You are resting. Only stay false ends this rest. Pass or stay true leaves it unchanged." if c.get("resting") else "stay true continues here, false leaves."
        return "", tidy(c.get("spot"), 1100 if c.get("resting") else 420) + "\n" + choice, dict(gesture=one(GESTURES), stay={"type": "boolean"}), dict(temperature=.85)
    if kind == "remark":
        return "", "What happened: " + tidy(c.get("spot"), 420), dict(gesture=one(GESTURES)), dict(temperature=.9)
    raise ValueError("Unknown request.")


def checked(kind, r):
    series = {"stroke": "strokes", "blocks": "blocks", "phrase": "notes", "moves": "moves"}
    if kind in series:
        r.setdefault(series[kind], [])
    if "see" in r:
        r["see"] = speech(r["see"], 110)
    if "title" in r:
        r["title"] = name(r["title"])
    # Old boards still use point lists. The studio owns SVG and its commands.
    if kind in ADAPTERS and not (kind == "stroke" and any("points" in row for row in r["strokes"])):
        return ADAPTERS[kind].checked(r)
    if kind == "moves":
        # Reject malformed keyframes before dispatch so the resident can
        # correct the same turn. The body still measures and reports reach.
        for move in r["moves"]:
            if move.get("cmd") in ("tense", "relax"):
                ability_muscle.checked(move)
            previous = -1
            for key in move.get("keys", move.get("changes", [])):
                t, values = key["t"], key["values"]
                if not 0 <= t <= 90 or t <= previous:
                    raise ValueError("Move times must increase from 0 to 90 seconds.")
                previous = t
                if not values.keys() - {"soft"} or not 0 <= values.get("soft", 0) <= 1:
                    raise ValueError("Each key needs a movement. Softness must be between 0 and 1.")
                for side in ("left", "right"):
                    if any(abs(v) > 10 for v in values.get(side, [])):
                        raise ValueError(f"{side} takes three chest offsets in metres, each within -10 to 10. "
                                         f"Use {side}Shoulder, {side}ShoulderOut and {side}Elbow for angles.")
    if kind == "stroke":
        for row in r.get("strokes", []):
            row["color"], row["name"], row["part"] = INK[row["color"]], row["color"], tidy(row["part"], 26)
    elif kind == "blocks":
        for row in r.get("blocks", []):
            row["part"] = tidy(row["part"], 26)
    elif kind == "shot":
        r.pop("thinking", None)
    return r
