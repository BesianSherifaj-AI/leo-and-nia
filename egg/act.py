"""Free action: a mind sees where it is, says what its body does next, and sees what came of it.

Nothing here is a script. A decision is a short list of small steps that the engine carries out and
measures. Orders from the host arrive as tasks that must be done. Wishes from other residents are
offers, and the resident decides."""
import re
import ability_material
import json

import ability_phone
import ability_computer
import manual
import ability_wear
import ability_drive
import ability_arena
import ability_animals
import ability_powers
import knowledge
import make
import mind
from mind import excerpt
from hands import INK, CARE, name, number, obj, one, some, words
import ability_together
from safety import speech, tidy

ARMS = ["rest", "forward", "side", "up", "bent", "on hip", "to face", "to head", "behind back", "point ahead", "wave"]
FINGERS = ["open", "fist", "thumb up", "peace", "point"]
HEADS = ["straight", "down", "up", "left", "right", "nod", "shake"]
LEGS = ["stand", "crouch", "jump", "lift left", "lift right", "step forward", "step back", "step left", "step right"]
LEANS = ["none", "forward", "back", "twist left", "twist right"]
GREET = ["handshake", "high five", "fist bump", "hug", "hold hands"]
START = ["draw", "build", "outside build", "computer", "invent", "football", "music", "dance", "hoops", "tic-tac-toe", "garden", "cook", "telescope", "talk", "sleep", "snack", "gallery", "lights", "walk", "rest awake", "watch"]
FACING = ["north", "east", "south", "west", "up", "down"]
PIECES = ["box", "ball", "tube", "cone", "wheel", "ring", "gear", "propeller", "tyre", "rim", "spring", "pipe", "elbow", "seat", "wing", "fin", "antenna", "dish", "lens", "screen", "button", "lever", "handle", "engine", "exhaust", "tank", "grille", "bolt", "chain", "hook", "bell", "bulb", "horn", "mask", "crystal", "sail"]
SHAPES = ["box", "ball", "tube", "cone", "pyramid", "dome", "ramp", "roof", "stairs", "arch", "ring"]
MATERIALS = ["plain", "wood", "stone", "brick", "metal", "glass", "glow", "cloth", "grass", "water"]
SHADES = ["white", "cream", "red", "orange", "yellow", "green", "mint", "teal", "blue", "navy", "purple", "pink", "brown", "gray", "black", "gold"]
ZOOM = {"wide": 25, "middle": 8, "strong": 1, "strongest": .1}
TOPS = ["table", "piano", "computer", "kitchen", "game table", "bench", "big board", "floor"]
POWERS = ["fly", "foam", "bubbles", "confetti", "water", "firework", "light", "motor", "tone", "jump"]
# both_arms comes first: an answer form fixes the order of fields, and a mind that began with left_arm could no longer write right_arm.
POSE = {"both_arms": one(ARMS), "right_arm": one(ARMS), "left_arm": one(ARMS), "fingers": one(FINGERS), "head": one(HEADS), "lean": one(LEANS), "legs": one(LEGS)}


def pose_form():
    """One form for each part a pose can begin with. That part is required: with every part optional the real model
    often named none, nothing moved, and the order counted as done. Beside both_arms no single arm is offered: the
    model wrote both_arms up for "put your left hand down"."""
    parts = list(POSE)
    rest = {k: parts[i + 1:] for i, k in enumerate(parts)} | {"both_arms": parts[3:]}
    return {"anyOf": [{**obj(**{k: POSE[k] for k in (first, *more)}, tenths=number(2, 30)), "required": [first]} for first, more in rest.items()]}


def fraction(lo, hi):
    """An effort between two bounds. number() only lets the model pick whole numbers."""
    return {"type": "number", "minimum": lo, "maximum": hi}


def expression_form():
    def real(lo, hi):
        return {"type": "number", "minimum": lo, "maximum": hi}

    hand = {**obj(shape=words(24), at=some(real(-.7, .7), 3, 3), palm=one(["up", "down", "in", "out", "forward", "back"]),
                  fingers=some(real(0, 1), 5, 5), spread=real(0, 1)), "required": []}
    look = {"anyOf": [one(["release"]), obj(at=words(96)), obj(turn=real(-3.14, 3.14), pitch=real(-1.5, 1.5))]}
    move = {**obj(part=words(48), amount=real(-75, 75)), "required": ["part"]}
    return {**obj(do=one(["express"]), moves=some(move, 1, 8), right={"anyOf": [words(24), hand]},
                  left={"anyOf": [words(24), hand]}, look=look,
                  seconds=real(0, 12)), "required": ["do"]}


RULES = """Your body acts through steps, done in the order you give. Afterwards you learn what really happened. These are all of them:
go: to a person or place, or "home" via the door. When your host says "come here" or "to me", that is go to You, not to another resident. Run with run true. Detours add time. circle: go around, given count. follow: walk behind someone who moves, seconds 0 until stopped. walk: metres forward and right, negative for back and left. Set either to 0 for one axis. turn: degrees, positive is right. jump: so many times. {"do":"sit"} goes to the bench. {"do":"sit on the ground"} sits where you are. stand: get up. lie down: recline on the floor. catch: try for a moving ball or fruit with a free hand. look, point: at something or someone.
body: move your own limbs, one pose after the other, tenths of a second for each. Every pose names at least one part that moves, the others stay as they are. both_arms, or right_arm or left_arm alone. When your host asked for it, the arms stay in the last pose until your host says otherwise, also while you walk or sit, but you may choose to lower or change them unless told to keep them. By your own choice they sink back afterwards. The arm pose rest lowers them. hold hand at exact height: one hand, a height in centimetres, then it comes down again. Without a number, hands and arms go up with body. For waving, miming, signs, dancing on the spot.
greet: a handshake, high five, fist bump, hug or holding hands with a person. It walks there and offers it, the other one decides.
take: pick up. give: bring to a person. put on: lay on furniture or the floor, where it stays. drop, throw, kick (power 0 to 100). use: press a switch or door, or use a gadget, at a target if it needs one. eat: the food in your hand. examine: go close and feel, smell and study something. put in chest, take from chest. set text: words on a sign, a program on a chip.
ride: get on a vehicle, then drive it to a target, then get off.
say: words out loud or brackets. Say only what is true by then. ask: ask another resident for something, they decide. write: a note in your notebook. wait: seconds.
start: a longer activity of your own. draw (drawing and painting), build (small model on the rug), outside build (houses and designing, printing, collecting, placing and testing custom blocks), computer (Egg apps, Python, printer, machine workshop and optional Arch Linux), invent (a quick ready gadget), football, music (instruments, songs and arrangements), dance, hoops, tic-tac-toe, garden, cook, telescope, talk, sleep (real sleep, eyes shut), snack, gallery, lights, walk (outside), rest awake (a pause, no sleep), watch. idea holds the details in words. together is alone or someone to invite. target is one from the list, posture keep, sit or stand. It goes to the right place by itself.
take, give, greet, use, kick, throw and ride walk there by themselves. Use only names from the lists. The host is You. In an order, Me and here mean your host, the person named You. Left and right are your own. For exact limits use help."""
ORDER = 'Host Order. Fulfil exactly the request now, including its counts, timing and sequence. No extra acknowledgment is owed. How you feel is yours. Me and here in it mean your host, the person named You: "come here" is go to You.'
POSTURE = ["keep", "sit", "stand"]
START_KEYS = {"outside build": "site", "tic-tac-toe": "game", "telescope": "stargaze", "walk": "outside", "sleep":"nap", "rest awake":"rest"}


def activity_key(c, value):
    labels = c.get("activityNames") or {}
    return next((k for k, label in labels.items() if label == value), START_KEYS.get(value, value))


def _targets(c, value):
    choices = c.get("targetsByActivity") or {}
    return choices.get(activity_key(c, value), choices.get(value)) or []


def _groups(c, activities):
    # Only computer takes a screen, even when another activity uses the same seat.
    groups = {}
    for value in activities:
        ids = tuple(_targets(c, value)) if c.get("agency") == 2 else ()
        groups.setdefault((ids, activity_key(c, value) == "computer"), []).append(value)
    return ((ids, values) for (ids, _), values in groups.items())


def available(c):
    if c.get("riding"):
        return []
    return [v for v in START if "available" not in c or activity_key(c, v) in c["available"]]


def menu(c):
    """Use the same rows as the decoder. Long editor manuals belong in their editors."""
    present = {r["properties"]["do"]["enum"][0] for r in steps_schema(c, listed=True)["anyOf"]}
    groups = [
        ("Move", "go circle follow walk turn jump sit stand|sit on the ground|lie down"),
        ("Notice", "look point examine"), ("Interact", "take catch give drop throw kick use eat"),
        ("Put away", "put on|put in chest|take from chest|set text"),
        ("Travel", "ride passenger drive| get off"), ("Speak or wait", "say ask write wait"),
    ]
    lines = ["Available steps (each has do):"]
    listed = {"start", "express", "operate", "console"}  # Express is described in the current question.
    for label, names in groups:
        names, *extra = names.split("|")
        keys = names.split() if label != "Put away" else [names]
        ops = [k.strip() for k in keys + extra if k.strip() in present]
        listed.update(ops)
        if ops:
            lines.append(label + " · " + ", ".join(ops))
    more = sorted(present - listed)
    if more:
        lines.append("Other steps · " + ", ".join(more))
    if "ride" in present:
        lines.append("ride · board first, drive controls appear next turn. Available: " + ", ".join(c["rides"][:10]))
    if "drive" in present:
        lines.append('drive · coordinates are separate numbers, e.g. {"do":"drive","x":12,"z":15,"kmh":8,"style":"careful"}. Only named places use to.')
    if "operate" in present:
        lines.append("operate · work a machine: " + ", ".join(knowledge.here(c)) + ". It walks there.")
    if "console" in present:
        lines.append("console · one contact with the game console, by its live ids. It walks there. plug and unplug need that lead in your hand, "
                     "power, input and button a free hand. button: down true presses, down false releases.")
    if "garage" in present:
        lines.append("garage · place a vehicle outside. road · place roads and signs with [x,z] points.")
    starts = available(c)
    if starts:
        details = {"draw": "pictures and diagrams", "music": "instruments and songs",
                   "dance": "perform, create or teach moves", "talk": "face-to-face with a peer"}
        lines.append("start · activity: " + ", ".join(f"{v} ({details[v]})" if v in details else v for v in starts))
    if "sleep" in starts:
        lines.append('sleep (real sleep, eyes shut): wakes after your minutes, by Stop or by an order. rest awake (a pause, no sleep): stay awake and do nothing.')
    if "computer" in starts:
        lines.append('computer · screen "linux" for the terminal, web, files or Blender. '
                     'screen "egg" for machines, printing, blocks, music or Egg Python games.')
    if "animal" in present:
        lines.append("animal · direct action pet, feed (uses food in hand), call, tell, lead, play or praise. "
                     "Use word for a command, else empty. It walks there first. animal takes a name or a kind like dog.")
    return "\n".join(lines)


def choice_schema(c, fields):
    plain = {k: v for k, v in fields.items() if k not in ("target", "screen")}
    branches = []
    for ids, options in _groups(c, fields.get("do", {}).get("enum", [])):
        branch = {**plain, "do": one(options)}
        if "screen" in fields and any(activity_key(c, value) == "computer" for value in options):
            branch["screen"] = fields["screen"]
        if ids:
            branch["target"] = one(list(ids))
        if c.get("explicitPause") and "nothing" in options:
            branches.append({**obj(**{**branch, "do": one(["nothing"])}), "required": ["do", "minutes"]})
            options = [v for v in options if v != "nothing"]
            if not options:
                continue
            branch["do"] = one(options)
        branches.append({**obj(**branch), "required": ["do"]})
    # Silence, reflection and wish decisions are possible without starting an activity.
    free = {k: v for k, v in plain.items() if k != "do"}
    branches.append({**obj(**free), "required": []})
    for wish, kind in zip(c.get("wishIds") or [], c.get("wishKinds") or []):
        ids = _targets(c, kind)
        if ids:
            branches.append({**obj(**{**free, "wish": {"type": "integer", "enum": [wish]},
                                       "accept": {"type": "boolean", "enum": [True]}, "target": one(ids)}),
                             "required": ["wish", "accept"]})
    return {"anyOf": branches}


def check_target(c, value, row):
    target = row.get("target")
    if not target:
        return
    known = _targets(c, value)
    if not known:
        row.pop("target")  # This activity has no targets, so the word changes nothing.
    elif target not in known:
        raise ValueError(f"{value} has no target {target}. Its targets: " + ", ".join(known) + ".")


DUO = {"talk", "game", "highfive"}


def _partners(c):
    return [p for p in names_(c, "people") if p not in ("You", c.get("name"))]


def _partner(c, value, row, field):
    if field in row:
        row[field] = _resolve(c, value, field, row[field], ["alone", *_partners(c)])
    if activity_key(c, value) in DUO and not c.get("private") and field not in row:
        people = _partners(c)
        if len(people) == 1:
            row[field] = people[0]
        elif len(people) > 1:
            raise ValueError(f"For {value} specify {field}: " + ", ".join(people) + ".")


OUTFITS = ["casual", "sporty", "evening"]


def free_time(c):
    """Ground a voluntary decision without picking an activity or changing the action schema."""
    options = c.get("options") or []
    kinds = {activity_key(c, value) for value in options}
    history = c.get("recentActivities")
    recent = [tidy(v, 90) for v in history[-3:] if isinstance(v, str)] if isinstance(history, list) else []
    lines = ["What caught your attention here? What do you feel like doing?"]
    facts = c.get("freshFacts")
    if isinstance(facts, list):
        # Measured by the engine after a quiet while. They inform the choice and recommend nothing.
        lines[:0] = ["How things stand:", *[tidy(v, 420) for v in facts[:10] if isinstance(v, str)]]
    if recent:
        lines.append("Recent activities, latest last: " + " → ".join(recent) + ".")
        lines.append("You can continue one of these, start something else or do nothing.")
    elif "computer" in kinds and kinds.intersection({"wander", "outside", "talk", "highfive", "stretch"}) and not c.get("plan"):
        lines.append("Go straight to a computer only when you have a specific reason of your own.")
    if "wander" in kinds and _targets(c, "wander") and "look around" not in recent:
        lines.append("Choosing 'look around' takes you to a listed spot to see what is there.")
    if not c.get("private") and _partners(c):
        shared = [v for v in options if v in (c.get("sharedActivities") or [])]
        if shared:
            lines.append("Besides activities that need a partner, the 'with' field works only for " + ", ".join(shared) + ".")
    return " ".join(lines)


def right_here(c):
    """What is close to the body, open and waiting, before the whole list. Measured facts, no order of preference."""
    near = c.get("closeBy") if isinstance(c.get("closeBy"), dict) else {}
    options = [tidy(v, 90) for v in c.get("options") or []]
    steps = near.get("steps") if isinstance(near.get("steps"), dict) else {}
    close = [f"{name} ({metres:g} m)" for name, metres in steps.items()
             if name in options and isinstance(metres, (int, float)) and metres <= 4]
    rows = lambda key: [tidy(v, 130) for v in (near.get(key) or [])[:6] if isinstance(v, str) and v]
    lines = [head + "; ".join(found) + "." for head, found in (
        ("A few steps away, as do values: ", close[:8]), ("Things in view close by: ", rows("things")),
        ("Your own unfinished work, as do values: ", [v for v in rows("own") if v in options]),
        ("Still waiting for your answer: ", rows("asks"))) if found]
    lines += deeds(c)
    return "Right here, right now:\n" + "\n".join(lines) + "\n" if lines else ""


def deeds(c):
    """True facts about what the body really did, beside what was said. A host's order needs none of them."""
    rows = [] if c.get("must") else [v for v in (c.get("deeds") or [])[:4] if isinstance(v, str) and v]
    # The longer list of how things stand already names the time on one spot.
    return [tidy(v, 220) for v in rows if not (c.get("freshFacts") and v.startswith("You have been on the same spot"))]


def _activities(c, options=START, field="together"):
    starting = options is START
    if starting:
        options = available(c)
    lines = [f"{value} target: {', '.join(ids)}" + (" (opens your own building again)" if activity_key(c, value) == "site" else "")
             for value in options if (ids := _targets(c, value))]
    if starting:
        lines.insert(0, "Use the requested name. Never substitute a different person or thing.")
        for key, label in (("places", "Places"), ("people", "People"), ("heldNames", "In hand")):
            if names := names_(c, key):
                lines.append(label + ": " + ", ".join(names[:24]))
        lines += ability_animals.facts(c, small=compact(c))
        if _partners(c):
            lines.append("give with who hands what you hold to that person. Bringing a thing ends with give.")
        if "snack" in options:
            lines.append("Take then eat needs two steps. Start snack with a listed target fetches and eats that fruit.")
        if not c.get("riding"):
            unseen = names_(c, "namedUnseen")
            loose = [name for name in names_(c, "small") if name not in (c.get("heldNames") or []) and name not in unseen]
            lines.append("Take: " + ("hands full" if c.get("full") else ", ".join(_display(c, name) for name in loose) or "none in view") + ".")
            if unseen:
                lines.append("Take also, named by your host, not in view now: " + ", ".join(_display(c, name) for name in unseen) + ".")
        lines.append("Do wear with outfit " + ", ".join(OUTFITS) +
                     ', or style, hair, roots. Wait "help wear".')
        if c.get("explicitPause") and "sleep" in options:
            lines.append("start sleep is the only real sleep: use it for sleep, nap, go to bed or lie down and sleep, with minutes 1–30, also while others sit. rest awake never sleeps, minutes 1–30 or 0 to stay.")
        elif c.get("explicitPause") and "rest awake" in options:
            lines.append("For start rest awake include minutes (1–30, or 0 to stay indefinitely).")
    elif "own steps" in options:
        lines.append("Own steps opens movement, looking, handling things, machine controls, changing clothes or hair and asking a peer.")
    if c.get("drawNote") and any(activity_key(c, value) == "draw" for value in options):
        lines.append(c["drawNote"])
    pairs = [v for v in options if activity_key(c, v) in DUO]
    people = _partners(c)
    if pairs and people and not c.get("private"):
        partner = f"invite {people[0]} if {field} omitted" if len(people) == 1 else f"specify {field}: " + ", ".join(people)
        lines.append(", ".join(pairs) + " need a partner: " + partner + ".")
    return "\n".join(lines)



def _text(c, key, n):
    return mind.clip(c.get(key), n)


def compact(c):
    return c.get("_room", 48000) < 7000


def _rows(c, key, n, limit=200):
    return "\n".join(mind.clip(t, limit) for t in (c.get(key) or [])[-n:])


PADS = ["left", "right", "up", "down", "light", "restart"]


def _console_text(game):
    """The installed game console with the ids its step takes, and what is plugged in where."""
    devices = [f"{d['role']} {d['id']}" + ("" if "on" not in d else (", live" if d["on"] else ", dead") if d["role"] == "supply" else ", switched " + ("on" if d["on"] else "off"))
               + (", input " + tidy(game.get("input"), 8) if d["role"] == "tv" else "") for d in game["devices"]]
    leads = []
    for lead in game["leads"]:
        ends = [f"end {i} " + (f"in {end['deviceId']} {end['port']}" if end else "loose") for i, end in enumerate(lead["ends"])]
        where = f", in your {lead['hand']} hand" if lead.get("hand") else f", {tidy(lead['by'], 20)} has it" if lead.get("by") else ", not here" if lead.get("gone") else ""
        leads.append(f"{lead['role']} “{tidy(lead['name'], 40)}” {lead['id']}, " + ", ".join(ends) + where)
    return (f"Game console, rig {game['rig']}: " + "; ".join(devices) + ". Leads: " + "; ".join(leads) + "."
            + (" TV picture: " + game["picture"] + "." if game.get("picture") else "")
            + (" You are pressing " + ", ".join(game["pressed"]) + "." if game.get("pressed") else ""))


def _console_rows(game):
    """One form for every contact that is possible now, so that no other socket or id can be written."""
    def contact(op, **fields):
        rows.append(obj(do=one(["console"]), rig=one([game["rig"]]), op=one([op]), **fields))

    rows, role = [], {d["role"]: d["id"] for d in game["devices"]}
    leads = [lead for lead in game["leads"] if not lead.get("by") and not lead.get("gone")]
    for ident, port in dict.fromkeys((fit["deviceId"], fit["port"]) for lead in leads for fit in lead["fits"]):
        fit = {"deviceId": ident, "port": port}
        mine = [lead for lead in leads if fit in lead["fits"]]
        ends = sorted({i for lead in mine for i, end in enumerate(lead["ends"]) if not end})
        contact("plug", cableId=one([lead["id"] for lead in mine]), end={"type": "integer", "enum": ends}, deviceId=one([ident]), port=one([port]))
    for lead in leads:
        for i, end in enumerate(lead["ends"]):
            if end:
                contact("unplug", cableId=one([lead["id"]]), end={"type": "integer", "enum": [i]}, deviceId=one([end["deviceId"]]), port=one([end["port"]]))
    contact("power", deviceId=one([role["console"], role["tv"]]), on={"type": "boolean"})
    contact("input", deviceId=one([role["tv"]]), input=one(["video", "other"]))
    contact("button", deviceId=one([role["controller"]]), key=one(PADS), down={"type": "boolean"})
    return rows


def _check_console(c, step, before):
    """Ids of this rig only, a plug end that is free, and the lead in the hand or taken earlier in the plan."""
    game = c.get("console")
    if not game:
        raise UnresolvedReference("There is no game console ready here.")
    lead = next((lead for lead in game["leads"] if lead["id"] == step.get("cableId")), None)
    known = [d["id"] for d in game["devices"]]
    if step.get("rig") != game["rig"] or step.get("deviceId") not in known or "cableId" in step and not lead:
        raise UnresolvedReference(f"console takes the ids of rig {game['rig']} only. Devices: " + ", ".join(known)
                                  + ". Leads: " + ", ".join(row["id"] for row in game["leads"]) + ".")
    fixed = {k: v for k, v in step.items() if k != "end"}
    if not any(all(k in row["properties"] and ("enum" not in row["properties"][k] or v in row["properties"][k]["enum"]) for k, v in fixed.items())
               and fixed.keys() >= set(row["required"]) - {"end"} for row in _console_rows(game)):
        raise UnresolvedReference("console: that contact is not possible now. Check which ends and sockets are free.")
    if lead:
        end = step.get("end")
        if end not in (0, 1) or (step["op"] == "plug") == bool(lead["ends"][end]):
            raise UnresolvedReference(f"console: end {end} of {lead['id']} is " + ("in a socket already." if step["op"] == "plug" else "not plugged in."))
        if not lead.get("hand") and not any(s["do"] == "take" for s in before):
            raise ValueError("console " + step["op"] + ' needs the lead in your hand. Put {"do":"take","what":"' + tidy(lead["name"], 40) + '"} before it.')


def scene(c):
    """What a resident knows and perceives right now, in plain lines. The engine measured every one of them."""
    out = [_text(c, "where", 900)]
    if c.get("machines"):
        out.append("Machines: " + _rows(c, "machines", 5, 260))
    if c.get("controls"):
        out.append("Machine inputs are moved with the step control, like " + _control_form(c["controls"][0]) + ". Joystick {x,y}, slider and lever −1..1. Button 1 pressed, 0 released. "
                   + ("Valve and tap 0 closed, 1 open. " if any(p.get("kind") in ("valve", "tap") for p in c["controls"]) else "")
                   + "A machine does nothing until its input is moved. It walks over and reaches if needed: "
                   + ", ".join((f"{p['name']} ({p['thing']})" if p.get("name") else p["thing"]) + "." + p["part"] + " " + p["kind"] + (f" at {p['at']:g}" if isinstance(p.get("at"), (int, float)) else "") + (", nobody has moved it yet" if p.get("fresh") else "") for p in c["controls"]))
    if c.get("console"):
        out.append(_console_text(c["console"]))
    feel = {} if c.get("attention") else c.get("senses") or {}
    for key, head in (("hear", "You hear"), ("touch", "You feel"), ("smell", "You smell"), ("taste", "You taste")):
        rows = [mind.clip(t, 160) for t in feel.get(key) or []]
        if rows:
            out.append(head + ": " + "; ".join(rows) + ".")
    if feel.get("body"):
        out.append(mind.clip(feel["body"], 220))
    if c.get("attention") and c.get("reading"):  # The full view has it among the senses already.
        out.append(_text(c, "reading", 220))
    if c.get("contactFacts"):
        moving = c.get("contactAsk") or c.get("_kind", "act") in ("act", "hear")
        # Two relaxed bodies in balance are no news where no step is chosen.
        out.extend(mind.clip(row, 180) for row in c["contactFacts"][:8] if moving or "(neutral), balance stable" not in row)
        # How to press, hold and guide belongs to turns that can do it.
        if moving and not c.get("contactAsk"):
            out.append(_text(c, "contactHint", 360))
    if c.get("shows"):
        out.append("What others can see on you: " + _text(c, "shows", 240))
    if c.get("faceMemory"):
        out.append("Your private face library. " + _text(c, "faceMemory", 640))
    if c.get("wardrobe"):
        out.append(ability_wear.describe(c["wardrobe"]))
    if c.get("wearing"):
        out.append("Wearing " + _text(c, "wearing", 180) + ".")
    elif c.get("outfit") in OUTFITS:
        out.append("You are wearing the " + c["outfit"] + " outfit.")
    for key, head, n in (("near", "In front of your eyes", 18), ("behind", "Not in view, but you know it is there", 14), ("things", "Gadgets and vehicles that somebody made", 8), ("others", "The others", 24), ("made", "What stands and hangs here because you made it", 8), ("news", "News", 6),
                         ("wishes", "Wishes of viewers", 4), ("queue", "Waiting for you", 6), ("heard", "You just heard", 5), ("said", "Last words in the room", 8)):
        if c.get("attention") and key not in ("others", "wishes", "queue", "news"):
            continue
        if c.get("private") and c.get("source") == "host" and key == "wishes":
            continue
        data = c
        if c.get("private") and c.get("source") == "host" and key == "queue":
            data = {**c, key: [row for row in c.get(key) or []
                               if not (isinstance(row, str) and row.startswith("Viewer ") and " asked you: " in row)]}
        rows = _rows(data, key, n, 300)
        if rows:
            out.append(head + ":\n" + rows)
    if c.get("book"):
        count = 1 if compact(c) else 4 if c.get("agency") == 2 else 40
        out.append("Your notebook (past beliefs, check against today's view):\n" + "\n".join("- " + mind.clip(t, 260) for t in c["book"][-count:]))
    inner = [("Your feeling", _text(c, "feeling", 60)), ("What you want over a longer time", _text(c, "goal", 200)), ("Your last private thought", _text(c, "thought", 240))]
    out += [head + ": " + v for head, v in inner if v]
    return "\n".join(t for t in out if t)


REFERENCES = {"what", "who", "to", "around", "at", "where"}


def steps_schema(c, *, listed=False):
    """Give help and validation the actual names, but let the decoder ask for a missing one."""
    names = lambda key, extra=(): list(dict.fromkeys([tidy(t, 40) for t in c.get(key) or []] + list(extra)))[:90]
    people, places, small, rides = names("people"), names("places"), names("small"), names("rides")
    contact_peers = names("contactPeers")
    anything = list(dict.fromkeys(people + small + rides + places + names("heldNames") + (names("animalNames") if listed else [])))
    rows = make.controls(c)
    for row in rows:
        field = row["properties"]["thing"]
        ident = field["enum"][0]
        field["enum"] = _names_for(c, ident)

    def add(kind, /, **fields):
        if not listed:
            for key in REFERENCES.intersection(fields):
                if "enum" in fields[key] and kind not in ("ride", "passenger"):
                    fields[key] = words(96)
        if all(field.get("enum") != [] for field in fields.values()):
            rows.append(obj(do=one([kind]), **fields))
    ability_arena.answer(add)
    ability_drive.answer(c, add, one, number, some, rides, [p for p in anything if p not in rides])
    ability_animals.answer(c, add, one, words)
    if contact_peers and not c.get("riding"):
        add("contact stance", who=one(contact_peers), mode=one(["neutral", "brace", "yield", "withdraw"]), tension=fraction(0, 1))
        add("push resident", who=one(contact_peers), part=one(["torso", "left arm", "right arm", "left shoulder", "right shoulder"]),
            direction=one(["away", "left", "right"]), strength=fraction(0, 1))
        rows.append({**obj(do=one(["push resident"]), who=one(contact_peers) if listed else words(96),
                           part=one(["left hand", "right hand", "left forearm", "right forearm"]),
                           direction=one(["down", "away"]), strength=fraction(0.02, 1), hand=one(["left", "right"])),
                     "required": ["do", "who", "part", "direction", "strength"]})
        add("guide resident", who=one(contact_peers), part=one(["head", "left arm", "right arm", "left hand", "right hand"]),
            angle=number(-180, 180), secondary=number(-180, 180))
        add("lift resident", who=one(contact_peers))
        add("set down resident", who=one(contact_peers), where=one(list(dict.fromkeys(["here", *places]))))
    if c.get("riding"):
        add("get off")
    else:
        if anything or not listed:
            rows.append({"type":"object","properties":{"do":one(["go"]),"to":one(anything) if listed else words(96),"run":{"type":"boolean"},"how":one(["walk","run","fly","teleport"]),"height":number(1,25)},"required":["do","to"],"additionalProperties":False})
        add("circle", around=one(anything), times=number(1, 20))
        add("walk", forward=number(-6, 6), right=number(-6, 6))
        add("turn", degrees=number(-360, 360))
        rows.append({"type":"object","properties":{"do":one(["jump"]),"times":number(1,10),"how":one(["normal","high"])},"required":["do","times"],"additionalProperties":False})
        add("sit")
        add("stand")
        add("sit on the ground")
        add("lie down")
        if people:
            add("follow", who=one(people), seconds=number(0, 600))
            rows.append({**obj(do=one(["greet"]), who=one(people) if listed else words(96), how=one([*GREET, "shoulder touch"]),
                               hand=one(["left", "right"])), "required": ["do", "who", "how"]})
        if not c.get("full"):
            add("take", what=one(small))
            catchable = [v for v in small if v in ("ball", "basketball", "football", "apple", "orange")]
            if catchable:
                add("catch", what=one(catchable))
        if c.get("food") or (not listed and not c.get("full")):
            add("eat")
        if small or c.get("holding"):
            add("put on", where=one(TOPS))
        add("put in chest", what=words(24), count=number(0, 600))
        add("take from chest", what=words(24), count=number(0, 600))
        add("material", recipe=words(2048))
        add("examine", what=one(anything))
        if operate := knowledge.step(c):
            rows.append(operate)
        if c.get("console"):
            rows.extend(_console_rows(c["console"]))
        labels = names("labels")
        if labels:
            add("set text", what=one(labels), text=words(1500))
        # Empty hands may plan the whole errand: take, then give or throw. _check_references wants the take first.
        # Without this the plan "bring me the apple" had no give to choose, and the apple stayed in the hand.
        if c.get("holding"):
            add("drop")
        if c.get("holding") or small and not c.get("full"):
            add("throw", at=one(anything), power=number(10, 100))
            if people:
                add("give", who=one(people))
        if c.get("ball"):
            add("kick", to=one(anything), power=number(0, 100))
        if rides:
            add("ride", what=one(rides))
        for ids, options in _groups(c, available(c)):
            fields = dict(do=one(["start"]), activity=one(options), idea=words(240), together=one(["alone"] + _partners(c)) if listed else words(96))
            if "computer" in options:
                fields["screen"] = one(ability_computer.SCREEN_ACTIONS)
            if ids:
                fields["target"] = one(list(ids))
            if c.get("agency") == 2:
                fields["posture"] = one(POSTURE)
            if c.get("explicitPause") and "rest awake" in options:
                rows.append({**obj(**{**fields, "activity": one(["rest awake"]), "minutes": number(0, 30)}),
                             "required": ["do", "activity", "minutes"]})
                options = [v for v in options if v != "rest awake"]
                fields["activity"] = one(options)
                if not options:
                    continue
            if c.get("explicitPause") and "sleep" in options:
                rows.append({**obj(**{**fields, "activity": one(["sleep"]), "minutes": number(1, 30)}), "required": ["do", "activity", "minutes"]})
                options = [v for v in options if v != "sleep"]
                if not options: continue
                fields["activity"] = one(options)
            required = ["do", "activity"] + (["target"] if any(activity_key(c, value) == "draw" for value in options) and ids else [])
            rows.append({**obj(**fields), "required": required})
    rows.append({**obj(do=one(["body"]), poses=some(pose_form(), 1, 6)), "required": ["do", "poses"]})
    rows.append(expression_form())
    if c.get("clock") or c.get("timedBeat"):
        add("clap")
        add("hold hand at exact height", hand=one(["left", "right"]), centimetres=number(60, 197))
    add("look", at=one(anything))
    add("point", at=one(anything), seconds=number(1, 20))
    usable = names("usable")
    if usable:
        add("use", what=one(usable), at=one(["nothing"] + anything))
    if not c.get("muted"):
        add("say", text=words(330))
    if not c.get("private") and [p for p in people if p != "You"]:
        add("ask", who=one([p for p in people if p != "You"]), text=words(140))
    if c.get("phone"):
        add("phone", recipient=one(list(dict.fromkeys(["You", *names("cast")]))), photo={"type":"integer","minimum":1,"maximum":1000000})
    rows.append(ability_phone.form())
    add("wear", outfit=one(OUTFITS))
    add("wardrobe", **ability_wear.fields())
    add("wear", style=words(16), hair=words(24), roots=words(24))
    add("write", text=words(220))
    add("wait", seconds=number(1, 60))
    if c.get("clock") and not listed:
        ability_together.steps(rows)
    return {"anyOf": rows}


def _key(name):
    text = re.sub(r"^(?:thing:(?:place:)?|person:|place:)", "", name.casefold())
    text = re.sub(r"[^\w]+|_+", " ", text).strip()
    return re.sub(r"^(?:the|an|a) ", "", text)


def _matches(value, choices):
    if value in choices:
        return [value]
    key = _key(value)
    if not key:
        return []
    names = {name: _key(name) for name in choices}
    exact = [name for name, norm in names.items() if norm.replace(" ", "") == key.replace(" ", "")]
    if exact:
        return exact
    aliases = {"host": "you", "your host": "you", "whiteboard": "big board", "white board": "big board",
               "game table": "game", "pc": "computer", "soccer ball": "football", "ground": "floor"}
    known = aliases.get(key) or knowledge.place(key)
    if known:
        return [name for name, norm in names.items() if norm == known]
    # A bare noun may omit a qualifier. Never discard a requested qualifier or
    # accept a substring of another word, and never pick between two matches.
    return [name for name, norm in names.items() if norm.endswith(" " + key)]


class NoReading(ValueError):
    """One chance to reconsider an unmeasured finish."""


class UnresolvedReference(ValueError):
    """The chosen step cannot use that name in the current scene."""


class NoWords(ValueError):
    """One chance to reconsider closing a host Order after looking alone, with no word to the host.

    Asked only on a task turn. A plan that looks once and closes is how “look at Nia” is done,
    and it keeps its single question.
    """


_WATCH = ("look", "examine", "wait")


def _worded(text):
    """Bracket cues move a face. Only what stands outside them is heard."""
    return any(ch.isalnum() for ch in re.sub(r"\[[^\]]*\]", " ", str(text or "")))


def _only_watches(steps):
    return all(isinstance(s, dict) and (s.get("do") in _WATCH or s.get("do") in ("say", "ask") and not _worded(s.get("text")))
               for s in steps or [])


def _display(c, label):
    for ident, (name, actual) in _objects(c).items():
        if label == actual:
            return f"{name} ({ident})"
    return label


def _objects(c):
    known = {t["id"][6:]: (t["label"],t["label"]) for t in (c.get("attention") or {}).get("targets", [])
             if re.fullmatch(r"thing:t[0-9]+", t["id"]) and t.get("label")}
    known.update({p["thing"]: (p["name"], p["name"]) for p in c.get("controls", []) if p.get("name")})
    known.update({p["id"]: (p["name"], p.get("label", p["name"])) for p in c.get("objects", [])})
    return known


def _names_for(c, ident):
    known = _objects(c)
    if ident not in known:
        return [ident]
    name, label = known[ident]
    forms = [ident, f"{name} ({ident})"]
    if sum(_key(n) == _key(name) for n, _ in known.values()) == 1:
        forms.append(name)
    if label != name:
        forms.append(label)
    return forms


def _resolve(c, op, field, value, choices):
    value = tidy(value, 96)
    label = next((t["label"] for t in (c.get("attention") or {}).get("targets", [])
                  if t.get("id") == value and t.get("label")), value)
    objects = _objects(c)
    ids = [i for i in objects if any(_key(v) == _key(value) for v in _names_for(c, i))]
    if len(ids) == 1:
        ident = ids[0]
        label = ident if ident in choices else objects[ident][1]
    matches = _matches(label, choices)
    if len(matches) == 1:
        return matches[0]
    why = "is ambiguous" if matches else "is not available"
    reason = f"{op}: {value!r} {why} for {field}. Choices: " + (", ".join(choices[:18]) or "none") + "."
    if op == "drive" and field == "to":
        reason += ' For coordinates omit to. Example: {"do":"drive","x":12,"z":15,"kmh":8,"style":"careful"}.'
    if not matches and op in ("go", "examine", "use", "take"):
        reason += " No such target is known here yet. Moving closer to a different object cannot supply it."
        if "computer" in available(c):
            reason += ' To create a working device, for example, {"do":"start","activity":"computer","idea":"workshop"} opens the desk.'
    if c.get("agency") == 2:
        for activity in available(c):
            targets = _targets(c, activity)
            fits = targets if activity == "snack" and _key(label) in ("food", "fruit", "snack") else _matches(label, targets)
            for target in fits:
                reason += f" Available activity: start {activity} with target {target}."
    raise UnresolvedReference(reason + " Never substitute another target.")


def _control_form(p):
    """How the step for this machine input is written, as an example to read."""
    return '{"do":"control","thing":"%s","part":"%s","value":%s}' % (p["thing"], p["part"], '{"x":0,"y":1}' if p["kind"] == "joystick" else "1")


def _input_named(c, what):
    """A lever or button named in use is an input. They hear how it is moved and choose the value themselves."""
    word = _key(tidy(what, 96))
    if not word or _matches(what or "", c.get("usable") or []):
        return
    for p in c.get("controls") or []:
        if word.startswith(_key(p["thing"] + "." + p["part"])) or word in (_key(p["part"]), _key(p["part"] + " " + p["kind"]), _key(p["kind"])):
            raise UnresolvedReference(f"{p['thing']}.{p['part']} is a machine input, use does not reach it. The step control moves it: " + _control_form(p) + ".")


FILLS_HAND = {"take", "catch", "take from chest", "start", "ask", "material", "operate"}  # Steps after which a hand may hold something.


def check_hand(steps, holding):
    """give and throw need something in the hand, now or from an earlier step of the same plan."""
    for step in steps:
        holding = holding or step["do"] in FILLS_HAND
        if step["do"] in ("give", "throw") and not holding:
            raise ValueError(step["do"] + " needs something in your hand. Put a take step before it.")


def _check_references(c, steps):
    rows = {row["properties"]["do"]["enum"][0]: row["properties"]
            for row in steps_schema(c, listed=True)["anyOf"]}
    check_hand(steps, c.get("holding"))
    food = bool(c.get("food"))
    edible = c.get("foodNames", ["apple", "orange"])
    for at, step in enumerate(steps):
        op = step["do"]
        if op == "console":
            _check_console(c, step, steps[:at])
            continue
        if op == "material":
            ability_material.checked(step)
        if op == "control":
            ids = list(dict.fromkeys(p["thing"] for p in c.get("controls", []) if p["part"] == step["part"]))
            step["thing"] = _resolve(c, op, "thing", step["thing"], ids)
        if op == "operate":
            knowledge.check(step)
            continue
        if op == "use":
            _input_named(c, step.get("what"))
        if op in ("take from chest", "put in chest"):
            continue  # Inventory is checked by the engine at the chest.
        for field in step.keys() & REFERENCES:
            choices = rows.get(op, {}).get(field, {}).get("enum", [])
            step[field] = _resolve(c, op, field, step[field], choices)
        if op == "take":
            food = food or step["what"] in edible
        if op == "eat":
            if not food:
                raise ValueError("Eat requires food in hand. " + _activities(c, ["snack"]))
            food = False


def quick_step(steps):
    """A single, complete step. The full grammar remains available for sequences and projects."""
    choices, aliases, bare, begin = [], {}, [], []
    for row in steps["items"]["anyOf"]:
        fields = row["properties"]
        verb = fields["do"]["enum"][0]
        args = [k for k in row.get("required", ()) if k != "do"]
        if verb == "start":
            # Without this a project could only be answered with a small movement.
            if "target" not in fields and "minutes" not in row["required"]:
                begin.extend(v for v in fields["activity"]["enum"] if v not in begin)
        elif not args and verb != "express":
            bare.append(verb)
        elif len(args) == 1 and args[0] in row["required"] and verb not in ("body", "phone"):
            aliases[verb] = (verb, args[0])
            choices.append(obj(**{verb: fields[args[0]]}))
        elif verb == "walk":
            aliases["sidestep"] = (verb, "right")
            choices.append(obj(sidestep=fields["right"]))
    if begin:
        aliases["start"] = ("start", "activity")
        choices.append(obj(start=one(begin)))
    if bare:
        choices.append(one(bare))
    return {"anyOf": choices}, aliases


def expand_step(row, aliases):
    """Translate a checked quick step into the same operation as the long form."""
    if isinstance(row, str):
        return {"do": row}
    key, value = next(iter(row.items()))
    verb, param = aliases[key]
    step = {"do": verb, param: value}
    if key == "sidestep":
        step["forward"] = 0
    return step


SHORT = """quick takes one complete step, including say for words or brackets alone. quick start opens a project. Use steps for sequences, targets, a partner or results you need to check."""


SITE = """You build outside, life-size and by hand, with blocks of half a metre and with free shapes. You decide everything, and look at it again after each turn.
A site has x from 0 in the west, z from 0 in the north, and y 0 is the ground. How big it is stands in the question. A block at x 3 reaches from 3 to 4. People are 4 blocks tall, so a door is 2 wide and 4 high, and a room needs 5 or more in height.
Blocks. A placement has: kind, from [x,y,z] and to [x,y,z], which fills everything between the two corners, facing (where the front points) and data (a number that some parts use, otherwise 0). hollow: true makes only the walls and leaves the inside empty. The walls of a house or tower always need hollow: true, otherwise it is solid and nobody can go in. A later placement replaces what was in that place, so doors and windows go straight into a finished wall. A block needs support or a neighbour. remove takes blocks away.
Shapes. Real bodies of any size that you can turn freely, solid just like they look: box, ball, tube, cone, pyramid, dome, ramp, roof (a gable roof, its ridge runs from north to south, turn it by 90 for the other way), stairs, arch (you can walk through), ring. at [x,y,z] is the middle of its base in blocks, decimals allowed, size [width x, height y, depth z] in blocks from 0.1 to 40, turn, tilt and roll in degrees, a color and a material: plain, wood, stone, brick, metal, glass, glow, cloth, grass, water. A ramp goes up and stairs climb towards the north, turn them for another direction (90 east). A shape needs to touch the ground, a block or another shape. Shapes can form roofs, slopes, columns and furniture. Blocks and shapes stay where they are put, so nothing here drives. Vehicles come from the Workshop: close this site, start computer, open app workshop.
The answer {"wait":"help power"} explains levers, motors, lamps and wiring, {"wait":"help design"} Python functions.""" + CARE
SITE_PROGRAM = """Instead of single placements you can write a short program in Python that places everything with loops and numbers, best for big or regular things. In it: place(kind,x,y,z), fill(kind,x1,y1,z1,x2,y2,z2,hollow=False,facing="north",data=0), line(...), sphere(kind,x,y,z,radius,hollow=False), cylinder(kind,x,y,z,radius,height,hollow=False), clear(x1,y1,z1,x2,y2,z2), unshape("f12"), cell(x,y,z) returns a name or None, see() or see(x1,y1,z1,x2,y2,z2) prints this site so far, shape(name,x,y,z,w,h,d,turn=0,tilt=0,roll=0,color="white",material="plain"). It uses the same places as above. More than 500 pieces are laid by the flying printer.
"""
POWER = """Working parts, all driven by power:
sources: lever (switch), button (1 second), plate (somebody stands on it), sensor (somebody is near), daylight, clock (on and off, data tenths of a second), battery (always), dial (gives a number 0 to 15).
wire carries power 15 blocks along the ground and loses one of 15 with each step, one step up or down, never straight up a wall. Put parts right next to a wire or a source, never into the same place. High up, put the source up there too: a lamp on top of a clock blinks, a lamp on top of a battery always shines.
logic: torch gives power unless the block under it is powered (NOT). and gives power forward when both sides have it. repeater passes power on in its facing with a delay, data 1 to 4. observer pulses when the block in front changes. compare gives power forward when the number behind it is at least data (IF). counter counts pulses, shows them and gives power forward from data on. toggle switches with every pulse. chip runs a program ten times a second: put the program on it with set text or at the computer.
machines: lamp shines. door is a real door (kind door, not a plain block), people open it by hand and power opens it too. piston pushes the block in front, sticky also pulls it back. motor turns everything attached to its front, data 1 slow to 20 fast. fan blows. belt carries. launcher shoots a foam ball. rocket is a firework. note plays a tone, data 0 to 24. spring throws people up. display shows the number it gets or the text of a chip next to it.
Also: chest (keeps things), sign (words, with set text), ladder, sapling (grows into a tree), flower, torchlight.
""" + CARE
INVENT = """For your own block types, parts or printed copies choose outside build. Here you invent a gadget and build it from simple parts. This legacy tool makes gadgets with predefined powers.
Think of a box: x 0 left to 10 right, y 0 bottom to 10 top, z 0 front to 10 back. Every part has a name, a shape, at [x,y,z] for its middle, size [width,height,depth] in the same units, tilt [x,y,z] in degrees (a tube stands upright, tilt 90 around x lays it from front to back), a color, and how it moves: still, spin, roll (wheels), swing, bob or blink, around an axis x, y or z. glow makes it shine.
shape: plain bodies box, ball, tube, cone, wheel, ring, or finished machine parts, which fill the size you give them: gear, propeller, tyre, rim (they turn around x), spring, pipe, bolt, antenna (upright along y), elbow, seat, wing (points to the right), fin, dish, lens, screen, button, lever, handle, engine, exhaust, tank, grille, chain, hook, bell, bulb, horn, mask, crystal, sail.
Parts must touch each other, so work out where each one ends: a part at y 5 with height 2 reaches from 4 to 6.
size: hand (you can hold it), table, big, ride (somebody can sit on it, add a part called seat).
does: what it can do when it is used, one to three of fly, foam (shoots soft foam balls), bubbles, confetti, water, firework, light, motor (moving parts run), tone, jump. Give it only what its design explains.""" + CARE
CODE = manual.CODE + CARE
DESIGN = """x 0 to 63 goes east, z 0 to 63 south, y 0 to 39 up, all in blocks of half a metre, people are 4 blocks tall. place(kind,x,y,z), fill(kind,x1,y1,z1,x2,y2,z2,hollow=False,facing="north",data=0), clear(x1,y1,z1,x2,y2,z2), line(kind,x1,y1,z1,x2,y2,z2), sphere(kind,x,y,z,radius,hollow=False), cylinder(kind,x,y,z,radius,height,hollow=False), get(x,y,z), and free shapes: shape(name,x,y,z,w,h,d,turn=0,tilt=0,roll=0,color="white",material="plain"), x,y,z is the middle of its base. All blocks, parts, shapes and materials from building outside work here.
Every piece has to hold on to the ground or to something that stands, corners count. After a run you see how the design looks and whether something hangs in the air. A build sends a design to the flying printer.
"""
CHIP = """A program for a chip has def tick(): which runs ten times a second. In it: read(side) gives the power 0 to 15 that arrives at a side, write(side, value) sends power out, sides are front, back, left, right, up, down. show(text) writes on the chip and on displays next to it. play(note 0 to 24), people(distance) lists who is near, time(), hour(), send(name, value) and receive(name) talk to other chips by radio, place(kind,dx,dy,dz), remove(dx,dy,dz) and look(dx,dy,dz) work on blocks around it, sleep(seconds) waits. Keep numbers between ticks with global.""" + CARE
COOK = """You stand in the kitchen. You choose what goes into the pot and how long it stands on the fire, and it really tastes the way you made it. Only what is there can be used. A small pot needs about 25 to 45 seconds, more pieces take longer. Too short stays hard, too long burns. Salt, sugar and pepper change the taste, water makes it soupy."""
SKY = """You look through the telescope. It shows the real sky of this moment over this place, as it can really be seen from here, or the land around you by day. Direction 0 is north, 90 east, 180 south, 270 west. Height 0 is the horizon and 90 is straight up. zoom: wide shows a field of 25 degrees, middle 8, strong 1 (the Moon fills half of it), strongest a tenth (the disc of a planet, a single crater). The mount follows the sky by itself. You see only what is really there: by day no stars, behind clouds nothing."""
PLAY = """You play football with the others, just for fun. You decide what you do next, the ball is real and goes where your foot sends it. Power 20 is a short pass, 45 a normal shot, 90 very hard. lift 0 rolls, 30 flies."""


INTERNAL = ("memo", "condense", "chapter", "review")
KINDS = ("hear", "act", "asked", "site", "invent", "play", "choose", "code", "cook", "sky")


def memory(kind, c, voice, ask):
    if kind == "chapter":
        # The exact older rows remain on disk; this is only the in-prompt chapter.
        r = ask(voice, "Write a short first-person chapter from these dated rows, up to the line \"" + _text(c, "until", 160) + "\":\n" + _rows(c, "rows", 50, 360) + "\nKeep what still matters to you: people, promises, feelings, what you made and where, and what you learned. Keep unresolved questions and distinguish intentions from outcomes. This is history, not a statement of what is true now. At most 20 plain sentences.", obj(past=words(4200)), temperature=.5, tokens=1300, timeout=110)
        return {"past": tidy(r["past"], 4200)}
    if kind == "review":
        pages = c.get("pages") or {}
        prior = "\nCurrent long pages: myself: " + tidy(pages.get("self"), 300) + "; people: " + _rows(pages, "people", 4, 120) + "; places: " + _rows(pages, "places", 4, 120) + "; skills: " + _rows(pages, "skills", 4, 120) + "."
        r = ask(voice, "A quiet question for your memory. These are your rows from today:\n" + _rows(c, "rows", 12, 180) + prior + "\nWhat do you want to keep in your own words, change because your understanding changed, and let go? Keep distinct long pages about yourself, people, places and skills. Do not invent events or present old observations as current facts. You may leave any list empty. This changes memory only; it does not direct your body or speech.",
                  obj(keep=some(words(220), 0, 12), change=some(words(220), 0, 8), letGo=some(words(220), 0, 24),
                      pages=obj(self=words(800), people=some(words(220), 0, 12), places=some(words(220), 0, 12), skills=some(words(220), 0, 12))), temperature=.5, tokens=800, timeout=100)
        return {"keep": [speech(e, 220) for e in r["keep"] if speech(e, 220)],
                "change": [speech(e, 220) for e in r["change"] if speech(e, 220)],
                "letGo": [speech(e, 220) for e in r["letGo"] if speech(e, 220)],
                "pages": {"self": speech((r.get("pages") or {}).get("self", ""), 800),
                          **{key: [speech(e, 220) for e in (r.get("pages") or {}).get(key, []) if speech(e, 220)] for key in ("people", "places", "skills")}}}
    if kind == "memo":
        r = ask(voice, "You just talked with " + tidy(c["from"], 20) + ":\n" + _rows(c, "lines", 10, 180) + "\n\nkeep: one short line in first person for your notebook, only if something in it matters to you later, a promise, a plan, something you learned about " + tidy(c["from"], 20) + ". Otherwise empty.",
                  obj(keep=words(150)), temperature=.6, tokens=70)
        return {"keep": speech(r["keep"], 150)}
    if kind == "condense":
        # A full notebook is rewritten by its owner, so what matters to them survives.
        r = ask(voice, "Your notebook is full:\n" + "\n".join("- " + tidy(t, 260) for t in c["book"]) + "\n\nWrite it again on one page. Keep what matters to you: people, promises, plans, what you learned. entries: at most 8 short lines in first person.",
                  obj(entries=some(words(170), 1, 8)), temperature=.5, tokens=420)
        return {"entries": [t for t in (speech(e, 170) for e in r["entries"]) if t]}
    raise ValueError("Unknown request.")


def names_(c, key):
    return list(dict.fromkeys(tidy(t, 40) for t in c.get(key) or []))[:60]


def _observations(c):
    """An empty finish can cite a reading the resident actually received."""
    evidence = {}
    if c.get("where"):
        evidence["here"] = _text(c, "where", 900)
    if c.get("image") and c.get("vision") is not False:
        evidence["view"] = "the current view"
    for i, row in enumerate((c.get("machines") or [])[-5:], 1):
        evidence["machine " + str(i)] = tidy(row, 260)
    for i, row in enumerate(((c.get("attention") or {}).get("detail") or [])[:4], 1):
        evidence["focus " + str(i)] = tidy(row, 320)
    return evidence


def verification_hint(evidence):
    if not evidence:
        return ""
    return " If already satisfied, cite the reading in verified (" + ", ".join(evidence) + ", in order shown)."


def _needs_receipt(c):
    return c.get("explicitPause") and not c.get("stepSucceeded", bool(c.get("done")))


def request(kind, c):
    """Expose the current task and feasible operations, without choosing any of them."""
    order = c.get("must")
    phone = ability_phone.guide(c)
    if phone:
        phone += ('\nEach | separates alternatives. One command per phone step. Contacts only lists names. '
                  'Text format: {"do":"phone","command":"send NAME words"}. '
                  '"drawing" saves a local copy. Read the returned number with keep going. '
                  'Attach an Album photo with {"do":"phone","recipient":"You","photo":1}. Use its actual number. '
                  '"world" lists IDs, then "select t1" selects an existing t1. There is no app prefix.')
    elif "available" in c and kind in ("hear","act"):
        phone = '\nPhone controls appear in hand. To read them, take the phone in one step and ' + (
            'set finished false.' if kind == "hear" else 'use keep going.')
    if kind == "hear":
        # Without work in progress a stop would end nothing. It would only be words that sound like an action.
        busy = bool(c.get("doing") or c.get("orderActive"))
        stream = c.get("streamOrder")
        kinds = ["order", "cannot", "talk", *(["stop"] if order and busy else [])] if order or stream else ["yes", "no", "talk"]
        text = (("kind order acts. kind cannot explains a real obstacle. " if order else
                 "For this viewer’s wish from the stream, the owner’s setting requires the act. kind order acts. kind cannot explains a real obstacle. " if stream else
                 "This is an Ask. kind yes acts with steps if you choose, no refuses. ") +
                "kind talk is conversation. Optional reply precedes steps. A say step speaks later. "
                "task names the work. Starts immediately unless outer when is after. Add timing only if the order names a time or signal. "
                "finished true only if successful steps complete everything, "
                "false to continue from results. remember writes a notebook line and searches your archive. forget removes matching memory from your prompt.\n" +
                _activities(c))
        fields = dict(kind=one(kinds), task=words(260), when=one(["now", "after"]), steps=some(steps_schema(c), 0, 6), finished={"type": "boolean"}, remember=words(120), forget=words(120))
        return menu(c) + phone + ability_drive.menu(c), text + ability_phone.screen(c), fields, dict(temperature=.35 if order else .7, tokens=1280)
    if kind == "act":
        stream = c.get("streamOrder")
        text = ("Task: " + _text(c, "task", 900) +
                "\nsteps is what your body does now, up to 5, [] is nothing. then keep going for another decision with results, finished if complete" +
                (", cannot for an obstacle" if order or stream else "") + ("." if stream else ", stop to leave unfinished.") +
                " Words in say move nothing. Check each part against results. finished closes after successful steps, "
                "or [] if results already show completion. If no duration was requested you choose when a performance is complete. "
                "A body step can hold up to six poses. You can request another turn after seeing how these went.\n" + _activities(c))
        fields = dict(think=words(150), steps=some(steps_schema(c), 0, 5),
                      then=one(["keep going", "finished"] + ([] if stream else ["stop"]) + (["cannot"] if order or stream else [])))
        if _needs_receipt(c):
            evidence = _observations(c)
            text += "\nNo successful step recorded. Words alone cannot finish physical work."
            if evidence:
                fields["verified"] = one(list(evidence))
                text += verification_hint(evidence)
        return menu(c) + phone + ability_drive.menu(c), text + ability_phone.screen(c), fields, dict(temperature=.45 if order else .8, tokens=2100)
    if kind == "choose":
        options = [tidy(k, 90) for k in c.get("options") or []][:60]
        wishes = [int(w) for w in c.get("wishIds") or []][:4]
        activities = list(dict.fromkeys(options + (c.get("wishKinds") or [])))
        choices = "\n".join(options) if "available" in c else "; ".join(options)
        text = (right_here(c) + "Your time. Optional private thought, feeling and goal. do: " + choices +
                ". say is speech only. To act choose the activity, or do 'own steps' to move or handle something yourself. "
                "For nothing always give minutes: 1–30, or explicitly 0 for an open-ended pause until interrupted. "
                "Choose a target from that activity's list if needed, and posture keep, sit or stand. No action follows from idea alone." +
                ("\nUnavailable: " + _text(c, "taken", 300) if c.get("taken") else "") +
                ("\nTo answer a viewer wish, specify wish number and accept true or false." if wishes else "") + "\n" + _activities(c, activities, "with"))
        fields = {"thought": words(260), "feeling": words(40), "goal": words(160), "idea": words(260), "with": words(96), "minutes": number(0, 30)}
        if any(activity_key(c, option) == "computer" for option in options):
            fields["screen"] = one(ability_computer.SCREEN_ACTIONS)
            text += '\nOptional computer screen values are "linux" (Arch Linux) and "egg" (Egg apps).'
        if c.get("agency") == 2:
            fields["posture"] = one(POSTURE)
            targets = list(dict.fromkeys(t for v in activities for t in _targets(c, v)))
            if targets:
                fields["target"] = one([""] + targets)
        if options:
            fields = {"do": one(options), **fields}
        if wishes:
            fields.update(wish={"type": "integer", "enum": [0] + wishes}, accept={"type": "boolean"})
        return "", text + phone + ability_phone.screen(c), fields, dict(temperature=.95)
    if kind == "asked":
        shared_drawing = c.get("sharedDrawingConsent")
        hand_full = c.get("offer") and c.get("handFull")
        if shared_drawing:
            answers = ["yes", "no"]
        else:
            answers = ["yes, now", "no"]
            if not (c.get("greeting") or c.get("offer") or c.get("talk") or c.get("contactAsk")) and (not c.get("pair") or c.get("orderActive")):
                answers.insert(1, "yes, after this")
            # The owner's order comes first: nothing else starts beside it.
            if c.get("orderActive") or hand_full:
                answers.remove("yes, now")
        sender = tidy(c.get("from"), 20)
        choice = "Your choice: " + ", ".join(answers) + "."
        fields = dict(answer=one(answers))
        if c.get("contactAsk"):
            text = sender + " asks “" + _text(c, "text", 240) + "”"
            if "yes, now" in answers:
                choice = ('Answer now with {"answer":"yes, now"} to agree once in your current stance '
                          'or {"answer":"no"} to refuse. You can agree to a press and stay braced. ')
                if c.get("contactPush"):
                    fields["steps"] = some(obj(do=one(["contact stance"]), who=one([sender]),
                                               mode=one(["yield", "brace", "withdraw"]), tension=fraction(0, 1)), 1, 1)
                    choice += (f'Or answer with one contact stance step toward {sender} in steps, with tension 0–1. '
                               'Choosing brace means yes to this one push. Choosing yield means yes and keeps allowing '
                               f'{sender}’s touch until you later choose neutral or withdraw. Choosing withdraw means no. '
                               'You can yield to let the arm move or brace against pressure. No need to push back.')
                else:
                    choice += ('On action turns, use contact stance to brace against pressure, '
                               'yield to allow touch while still, or withdraw to stop contact.')
        else:
            text = sender + " offers or asks: " + (_text(c, "greeting", 30) or _text(c, "text", 240))
        if shared_drawing:
            text += " Yes starts your part of the owner's shared drawing."
        if hand_full:
            text += " Your right hand is full."
        if c.get("talk") and "yes, now" in answers:
            fields["cutIn"] = {"type": "boolean"}
            text += " With yes, now you can request the next turn (cutIn true), or listen."
        if c.get("said"):
            text += "\nYou already said “" + tidy(c["said"], 200) + "”. The question is still open, answer has not been used."
        return "", text + "\n" + choice + " Words alone do not accept it.", fields, dict(temperature=.85)
    if kind == "code":
        linux = c.get("linux") or {}
        if linux.get("input") == "linux":
            owner = c["name"].lower() == linux.get("pc")
            text = ability_computer.linux_facts(linux, compact(c), owner=owner)
            if done := _rows(c, "linuxDone", 4 if compact(c) else 8, 250):
                text += "\nAlready done here for this task, latest last:\n" + done
            if c.get("told"):
                text += "\nYou already said: “" + tidy(c["told"], 120) + "”"
            fields = dict(do=one(["linux", "egg", "pc", "stand up", "leave"]), think=words(140))
            blocked = linux.get("installed") is False or (linux.get("privateScreen") and not owner)
            if not blocked:
                text += "\n" + ability_computer.LINUX_MENU
            return "", text, fields, dict(temperature=.45, tokens=1600, timeout=150)
        if c.get("app") == "model":
            import ability_model
            rules, text, fields, options = ability_model.request(c, one, words)
            return rules, ability_computer.EGG_SCREEN + "\n" + text, fields, options
        chips = names_(c, "chips")
        pc = c.get("computer") or {}
        does = ["run", "build it", "save it", "open app", "stand up" if pc.get("seated") else "sit"]
        if chips:
            does.append("put it on the chip")
        if c.get("files"):
            does.append("open a file")
        if c.get("program"):
            does += ["edit lines", "replace", "test", "undo"]
        if pc.get("camera"):
            does.append("take picture")
        if pc.get("running"):
            does += ["key", "mouse", "stop"]
        if pc.get("displays"):
            does.append("display")
        does.append("leave")
        text = (ability_computer.EGG_SCREEN + '\nAvailable do values: ' + ", ".join(does) + ". "
                "run executes Egg Python from any Egg window. Omit program to keep the source. "
                "open() reads saved Egg files. name identifies a file or building. leave ends the desk session. "
                "Open app with name selects a window. Optional program sends an app command. " +
                ("edit lines uses name 3-5 or 3 and program as replacement, empty deletes. "
                 "test appends your assertions for one run. undo restores editor text. " if c.get("program") else "") +
                ("key name e.g. left presses for .35s. mouse name e.g. 20 40 click. " if pc.get("running") else "") +
                ("display name off or " + ", ".join(pc["displays"]) if pc.get("displays") else "") +
                ("\nFiles: " + _text(c, "files", 400) if c.get("files") else "") +
                ("\nChips: " + ", ".join(chips) if chips else "") +
                (mind.editor_program(c) if c.get("program") else "\nNo program open."))
        fields = dict(do=one(does), think=words(200), program=words(6000), name=words(36), chip=one(chips or ["none"]))
        return manual.program(c.get("app") or "home",
                              compact=compact(c)), text, fields, dict(temperature=.45, tokens=2600, timeout=150)
    if kind == "cook":
        there = names_(c, "pantry")
        fields = dict(think=words(120), put=some(one(there), 1, 6), seconds=number(5, 120), dish=words(30), then=one(["eat it", "take it along"])) if there else {}
        return COOK, "Stock: " + _text(c, "stock", 300) + "\nput uses one entry per piece. seconds 5–120.", fields, dict(temperature=.8)
    if kind == "sky":
        up, land = names_(c, "up"), names_(c, "land")
        text = (_text(c, "sky", 400) + "\nSky: " + ", ".join(tidy(t, 60) for t in c.get("where_up") or up) +
                "\nGround: " + ", ".join(land) + ". Own direction takes direction and height in degrees. then look or leave.")
        fields = dict(think=words(200), look=one(list(dict.fromkeys(up + land + ["own direction"]))), direction=number(0, 359), height=number(0, 90), zoom=one(list(ZOOM)), then=one(["look", "leave"]))
        return SKY, text, fields, dict(temperature=.7)
    if kind == "site":
        kinds = [tidy(k, 36) for k in (c.get("kinds") or []) + (c.get("ownBlocks") or [])]
        wide, deep = int(c.get("w") or 24), int(c.get("d") or 24)
        side, big = max(wide - 1, deep - 1, 39), bool(c.get("roomy"))
        corner, spot = some(number(0, side), 3, 3), some({"type": "number"}, 3, 3)
        import ability_place
        shape = obj(part=words(24), shape=one(SHAPES + list(ability_place.ALIASES)), at=spot, size=some({"type": "number", "minimum": .1, "maximum": 40}, 3, 3), turn=number(-180, 180), tilt=number(-180, 180), roll=number(-180, 180), color=one(SHADES), material=one(MATERIALS))
        fields = dict(see=words(160), shapes=some(shape, 0, 8), program=words(5000 if big else 1200), remove=some(obj(**{"from": corner, "to": corner}), 0, 3), unshape=some(words(6), 0, 6),
                      press=some(number(0, side), 0, 3), then=one(["keep going", "finished", "give up"]), title=words(40))
        if kinds:
            fields["place"] = some(obj(part=words(24), kind=words(40), **{"from": corner, "to": corner}, facing=one(FACING), data=number(0, 40), hollow={"type": "boolean"}), 0, 10)
        text = (f"Site x 0–{wide-1}, z 0–{deep-1}, y 0–39. Layers from ground up, dot is empty.\n" +
                excerpt(str(c.get("view") or ""), 1200 if compact(c) else 9000 if big else 5200) + "\n" + _text(c, "shapes", 320 if compact(c) else 1600) + "\n" + _text(c, "power", 400) +
                "\nplace or remove areas, add shapes, unshape by id (f12), press a switch at [x,y,z] or use a program.")
        from ability_blocks import FAMILIES, BLOCKS
        fields['editor'] = ability_place.answer_form()
        plain = [k for k in c.get("plain") or [] if k in kinds]
        labels = ", ".join(plain) if 0 < len(plain) <= 12 else FAMILIES
        rules = ability_place.help_text(compact=compact(c)) + '\n' + SITE + "\n" + SITE_PROGRAM + "Plain blocks: " + labels + "."
        rules += ("\nA door, gate, pane or window is a block kind. A gable roof is a shape. "
                  "Shape color is a colour, material is a surface. A doorway needs four clear cells vertically "
                  "above the floor. A raised entrance needs a way up. Press opens a whole door or gate. "
                  "A hollow wall ring leaves the top open. Turning a shape 90 degrees swaps its width and depth on the ground. "
                  "The next edit sees earlier edits in this turn. Each place or remove area holds up to 700 cells. "
                  "A failed program places nothing. A successful one adds to this site.")
        if c.get("kit"):
            rules += BLOCKS
            forms = names_(c, "blockForms")
            if forms:
                rules += ("\nAllowed form values: " + ", ".join(forms) + ". Any form can be a new named block with your own effect. "
                          "The form called custom specifically imports a saved workshop solid by ref. "
                          "Carved uses voxels, 8 layers of 8 rows of 8 binary digits, bottom first.")
                # A structured command avoids asking the decoder to escape JSON inside JSON.
                fields["block"] = {**obj(op=one(["design","preview","print","queue","take","list","undo","rotate"]),
                    name=words(32), form=one(forms), material=words(36), color=words(12), glow=words(12),
                    rules=some(words(64),0,6), count=number(1,64), family=words(36), ref=words(48), voxels=words(512)),
                    "required":["op"]}
        text += "\n" + _text(c, "kit", 1500)
        if not c.get("view") and not c.get("shapes"):
            text += "\nSite empty. No blocks or shapes yet."
        if c.get("ownBlocks"):
            text += ("\nOwn block names for kind: " + ", ".join(names_(c, "ownBlocks")) +
                     ". Printing leaves a stack on the tray. After collection use place on this site. There is no op place. "
                     "press at the placed coordinates tests a touch rule.")
        text += ("\nUse see for a brief observation. No need to copy the map or describe future edits. "
                 "place is a list of {part, kind, from, to, facing, data, hollow}. A single block has equal corners. "
                 "Only measured site results show what stands here. Use keep going to check the result. "
                 "To close a completed site use then finished alone. Giving up, silence and doing nothing remain possible.")
        return rules, text, fields, dict(temperature=.5, tokens=2600 if big else 1100, timeout=150)
    if kind == "invent":
        part = obj(name=words(18), shape=one(PIECES), at=some(number(0, 10), 3, 3), size=some(number(1, 10), 3, 3), tilt=some(number(-180, 180), 3, 3),
                   color=one(list(INK) + ["white", "silver", "gold"]), moves=one(["still", "spin", "roll", "swing", "bob", "blink"]), axis=one(["x", "y", "z"]), glow={"type": "boolean"})
        text = ("Existing: " + ", ".join(names_(c, "exists")[-12:]) + "\n" if c.get("exists") else "") + "A gadget uses 3–14 parts. speed 1–9, tone 0–24."
        fields = dict(name=words(28), what=words(80), size=one(["hand", "table", "big", "ride"]), does=some(one(POWERS), 1, 3), speed=number(1, 9), tone=number(0, 24), parts=some(part, 3, 14))
        return INVENT, text, fields, dict(temperature=.6, tokens=1500, timeout=110)
    if kind == "play":
        options = [obj(do=one(["shoot"]), power=number(20, 100), lift=number(0, 40)), obj(do=one(["dribble"]), towards=one(["their goal", "the middle", "our goal"])), obj(do=one(["defend"]), seconds=number(2, 12)),
                   obj(do=one(["run"]), forward=number(-8, 8), right=number(-8, 8))]
        if c.get("mates"):
            options.append(obj(do=one(["pass"]), to=one(names_(c, "mates")), power=number(15, 80)))
        text = "Your side: " + _text(c, "side", 20) + ". Score in the " + _text(c, "goal", 10) + " goal."
        return PLAY, text, dict(move={"anyOf": options}, then=one(["keep playing", "finished"])), dict(temperature=.7)
    raise ValueError("Unknown request.")


def checked(kind, c, r, said):
    """Keep the resident's choices intact. An omitted operation is never synthesized."""
    if kind in ("hear", "act"):
        if kind == "hear":
            if r.get("steps") and type(r.get("finished")) is not bool and not c.get("_cut"):
                raise ValueError("Include finished with the plan. True ends after successful steps, false requests another decision.")
            if r.get("steps") and r.get("kind") == "talk":
                # They talk and act. The steps are their own, written by nobody else.
                r["kind"] = "order" if c.get("must") else "yes"
            if r.get("steps") and r.get("kind") not in ("yes", "order"):
                raise ValueError("The kind " + str(r.get("kind")) + " does no work, but steps were given too. Use one of them.")
            if r.get("kind") == "order" and not (c.get("must") or c.get("streamOrder")):
                raise ValueError("Use yes to accept an Ask.")
            if "task" in r:
                r["task"] = tidy(r["task"], 260)
            if "remember" in r:
                r["remember"] = speech(r["remember"], 120)
        else:
            if "think" in r:
                r["think"] = speech(r["think"], 150)
            if c.get("agency")==2 and r.get("steps") and r.get("then") in ("stop","cannot"):
                raise ValueError("Stopping discards all steps. Use [] to stop, or choose keep going or finished to run them.")
            if _needs_receipt(c) and r.get("then") == "finished" and not r.get("steps"):
                reading = _observations(c).get(r.get("verified"))
                if reading:
                    r["verified"] = reading
                elif c.get("_explained"):
                    r["unmeasured"] = True
                else:
                    raise NoReading("No successful step is recorded. Give steps, cite a current observation, stop, or confirm finished to close without a measured result.")
            if (c.get("must") and c.get("noWords") and r.get("then") == "finished" and not c.get("_voiced")):
                if c.get("wordsRequired") and not any(step.get("do") == "say" and _worded(said(step.get("text", ""))) for step in r.get("steps", ())):
                    raise NoWords("Your host has heard no words from you in this task. Give the answer in say, or keep going to collect it.")
                if c.get("onlyLooked") and _only_watches(r.get("steps")) and not c.get("_silent"):
                    raise NoWords("So far you only looked, and your host has heard no words from you in this task. "
                                  "If it asks for an answer, give it in say. If looking is all that was asked, confirm finished.")
        for step in r.setdefault("steps", []):
            if c.get("clock"):
                ability_together.clock(step, [*(c.get("people") or []), *(c.get("cast") or []), str(c.get("name") or ""), "You"])
        _check_references(c, r["steps"])
        for step in r["steps"]:
            op = step["do"]
            if op == "animal":
                step["animal"] = _resolve(c, op, "animal", step.get("animal", ""), ability_animals.names(c))
                step["word"] = speech(step.get("word", ""), 32)
            if op == "phone" and "photo" in step:
                recipient, photo = step.pop("recipient"), step.pop("photo")
                if "command" in step or recipient not in ("You", *(c.get("cast") or [])) or type(photo) is not int or photo < 1:
                    raise ValueError("Use the recipient's contact name and one photo number from Album.")
                step["command"] = f"photo {recipient} {photo}"
            if op == "start":
                if "screen" in step and step["activity"] != "computer":
                    raise ValueError("A screen can only be chosen when starting the computer.")
                if c.get("explicitPause") and activity_key(c, step["activity"]) in ("rest", "nap") and "minutes" not in step:
                    raise ValueError("Choose minutes for sleep or rest awake.")
                check_target(c, step["activity"], step)
                _partner(c, step["activity"], step, "together")
                if "idea" in step:
                    step["idea"] = tidy(step["idea"], 240)
            if op in ("say", "ask"):
                step["text"] = said(step["text"])
            if op == "write":
                step["text"] = speech(step["text"], 220)
        return r
    if kind == "choose":
        selected = r.get("do")
        if c.get("explicitPause") and selected == "nothing" and "minutes" not in r:
            raise ValueError("Choose minutes for nothing: 1–30, or 0 for an open-ended pause.")
        if r.get("accept") and r.get("wish") and c.get("wishKinds"):
            selected = c["wishKinds"][c["wishIds"].index(r["wish"])]
        if "screen" in r and activity_key(c, selected) != "computer":
            raise ValueError("A screen can only be chosen for the computer.")
        check_target(c, selected, r)
        _partner(c, selected, r, "with")
        if r.get("wish") and "accept" not in r:
            raise ValueError("A wish needs an explicit decision.")
        if "thought" in r:
            r["thought"] = speech(r["thought"], 260)
        for k, limit in (("idea", 260), ("feeling", 40), ("goal", 160)):
            if k in r:
                r[k] = tidy(r[k], limit)
        if r.get("with") == "alone":
            r["with"] = None
        return r
    if kind in ("code", "sky", "cook"):
        r["think"] = speech(r.get("think"), 200 if kind != "cook" else 120)
        if kind == "code":
            if r["do"] in ("pc", *ability_computer.SCREEN_ACTIONS):
                return r
            r["name"] = name(r.get("name"))
            r.setdefault("program", "")
            if r["do"] == "put it on the chip" and not r.get("chip"):
                raise ValueError("A chip must be chosen.")
            if r["do"] == "open a file" and not r["name"]:
                raise ValueError("A file must be chosen.")
        elif kind == "cook":
            r["dish"] = name(r.get("dish"))
        elif r["then"] == "look":
            r["fov"] = ZOOM[r.pop("zoom")]
            if r["look"] == "own direction" and not {"direction", "height"} <= r.keys():
                raise ValueError("Both angles are required for own direction.")
            if "direction" in r:
                r["az"] = r.pop("direction")
            if "height" in r:
                r["alt"] = r.pop("height")
        return r
    if kind == "site":
        r["see"], r["title"] = speech(r.get("see"), 160), name(r.get("title"))
        import ability_place
        if "editor" in r or r.get("program"):
            r["program"] = ability_place.route(r)
        for f in r.get("shapes", []):
            f["shape"] = ability_place.ALIASES.get(f["shape"], f["shape"])
        if "block" in r:
            if r.get("program"):
                raise ValueError("Use either block or program this turn.")
            r["program"] = json.dumps(r.pop("block"), ensure_ascii=False, separators=(",", ":"))
        r.setdefault("program", "")
        for key in ("place", "shapes", "remove", "unshape", "press"):
            r.setdefault(key, [])
        for row in r["place"] + r["shapes"]:
            row["part"] = tidy(row["part"], 24)
        if len(r["press"]) not in (0, 3):
            raise ValueError("Press needs an [x,y,z] position.")
        bounds = [c.get("w") or 24, 40, c.get("d") or 24]
        corners = [row[key] for row in r["place"] + r["remove"] for key in ("from", "to")]
        if any(a >= b for xyz in corners + [r["press"]] for a, b in zip(xyz, bounds)):
            raise ValueError("Position outside the site.")
        r["unshape"] = [tidy(t, 6) for t in r["unshape"]]
        return r
    if kind == "invent":
        shade = {**INK, "white": "#f6f3ea", "silver": "#b9c1c7", "gold": "#d9a93a"}
        for p in r["parts"]:
            p["color"], p["name"] = shade[p["color"]], tidy(p["name"], 18)
        r["name"], r["what"] = name(r["name"]), speech(r.get("what"), 80)
        if not r["name"]:
            raise ValueError("It has no name.")
    return r
