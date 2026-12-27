"""The computer's workbench. Only the caller supplies an actor and a draft revision."""
import math
import ability_machine as machines

from hands import obj, one, some, words
from safety import speech

RULES = """Respond with just the command fields. No narration needed. Silence is fine. Failed sheets change nothing. Alternate ops: 6 edits, list parts, pins, library, code, usb, devices or limits. [] does nothing. Leaving and refusing are options."""


SHEET = """WORKSHOP. sheet is one string of commands separated by semicolons. One design at a time. Short IDs, metres, X right Y up Z back. Capitals are placeholders:
Machine editor (choose only essential parts and use their default sizes): {"sheet":"commands"}
new assembly NAME (default table, portable up to .62 m. Optional hand .34 m, big 1.5 m on site)
add ID KIND [X Y Z] (centre, default origin) or add ID KIND on FRAME_ID top|bottom|left|right|front|back [U V] (mounts too). Options: size W H D, yaw DEGREES, channel N
KINDS (pin names in parentheses): frame (structural box), battery (3A), lamp(in), button(out), joystick(x y), slider(out), lever(out), transmitter(in in2), receiver(out out2), chip(in in2 out out2 usb), usbCable(a b), motor(in shaft), axle(a b), wheel(shaft), servo(in shaft).
mount FRAME_ID OTHER_ID ... (bare IDs only. Only frame holds multiple mounts. Axle mount is a bearing)
power BATTERY_ID LOAD_ID ... (wire a battery to ALL electronics including inputs, controls and radios)
wire ID.PIN ID.PIN ... (one output to many inputs. Each input takes ONE wire)
fit ID.PIN ID.PIN (move second shaft to first and couple. Motor fits wheel directly. Each shaft takes ONE connection. Rigid mounts lock wheels.)
move ID X Y Z | rotate ID X Y Z | remove ID | disconnect ID (all links) or disconnect ID.PIN ID.PIN
Signals -1..1. Joystick has x,y outputs. A motor body needs support, its shaft turns ONE load about X, yaw 180 reverses direction. Wheel diameter .12 m, mount locks rotation. Ground contact matters. Radio connects separate devices on matching channels. Held objects cannot roll. Chips need a program transferred via usbCable.
End machine sheet with test; save; build to fabricate. Body steps follow.
Solid editor (no machine parts):
For a surface of revolution use {"saveTurn":"NAME","profile":[[radius,height], ...]} to revolve, test and save your own closed polygon. 3 to 12 pairs in metres. Follow the boundary once. At radius 0 you touch the axis.
Complex solids via sheet: new solid NAME; turn ID R,Y R,Y R,Y ... or box/ball ID W H D X Y Z; join NEW_ID A B or cut NEW_ID A B. Last node wins. End with test; save (no build).
After saving a solid, use the building printer: do "build it", program in Python using shape("ID",x,y,z,w,h,d), fill("wood",x1,y1,z1,x2,y2,z2), place("brick",x,y,z). Half-metre blocks, Y up, shape at base centre. Ground y=0."""


SOLID = ("box and ball use full size. profile takes a closed outline of [x,y] points. "
         "turn spins that outline about Y, pull follows a path of [x,y,z] points. "
         "join, cut (a minus b), round and use a saved object each make a new ID. The last result is the solid.")
MACHINE = ("add a part at its centre. connect two part.pin names or give links as pairs. set changes a rating. "
           "program writes a computer file. transfer uses a connected cable or stick. "
           "look at a part.pin for its reading. control changes a real input and replace swaps a damaged part.")


def _work(c):
    return c.get("work") or c


def words_for(c):
    """Only include the vocabulary for the open editor and what is on this screen."""
    w = _work(c)
    detail = {"solid": SOLID, "assembly": MACHINE}.get(w.get("kind"), "")
    return "\n".join(line for line in (RULES, detail, machines.help_for(w.get("kind")), w.get("summary", "")) if line)


def controls(c):
    """Offer only real inputs already in hand or in physical reach."""
    unit = {"type": "number", "minimum": -1, "maximum": 1}
    types = {"joystick": obj(x=unit, y=unit), "button": {**unit, "minimum": 0}, "slider": unit, "lever": unit}
    types.update(remote=types["joystick"], switch=unit, dimmer=unit)
    return [obj(do=one(["control"]), thing=one([p["thing"]]), part=one([p["part"]]), value=types[p["kind"]])
            for p in c.get("controls", []) if p.get("kind") in types]


def revolved(name, profile):
    """A named command for the same five explicit editor operations."""
    return [dict(op="new", kind="solid", name=name), dict(op="profile", points=profile),
            dict(op="turn", id="outline", angle=360), dict(op="test"), dict(op="save", name=name)]


def fields(c):
    w = _work(c)
    rows = []

    def add(verbs, **args):
        rows.append(obj(op=one(verbs.split()), **args))

    scalar = {"type": "number"}
    xyz = some(scalar, 3, 3)
    name, key, pin = words(40), words(20), words(48)
    size = {"anyOf": [one(["small", "medium", "large"]), xyz]}
    add("leave refuse nothing test build")
    add("sheet", text=words(6000))
    add("new", kind=one(["solid", "assembly"]), name=name)
    add("open", ref=name)
    add("list", what=words(60))
    add("import", kind=one(["plot", "build", "site", "form", "gadget", "thing"]), id=name)
    add("look", mode=one(["four", "orbit", "exploded", "section", "pins", "front", "right", "back", "left"]), focus=pin)
    add("orbit", yaw=scalar, pitch=scalar)
    add("save", name=name)
    add("program", file=words(30), text=words(6000))
    add("run", file=words(30))
    add("move", id=key, at=xyz)
    add("rotate", id=key, rot=xyz)
    add("resize", id=key, size=xyz)
    add("remove", id=key)
    add("use", id=key, ref=name, at=xyz, size=xyz)
    if w.get("kind") != "assembly":
        add("profile", points=some(some(scalar, 2, 2), 3, 32))
        add("turn", id=key, angle=scalar)
        add("pull", id=key, path=some(xyz, 2, 32))
        add("ball box", id=key, size=xyz, at=xyz)
        add("join cut", id=key, a=key, b=key)
        add("round", id=key, a=key, r=scalar)
        add("root", id=key)
    if w.get("kind") != "solid":
        add("size", size=one(["hand", "table", "big", "ride"]))
        add("add", id=key, kind=key, size=size, at=xyz)
        add("connect disconnect", a=pin, b=pin)
        add("connect disconnect", links=some(some(pin, 2, 2), 1, 12))
        add("set", id=key, key=one(machines.SETTINGS), value=scalar)
    add("inspect", thing=key)
    if w.get("inspecting"):
        add("back")
    add("transfer", file=name, via=pin, target=pin)
    add("control", thing=key, part=key, value={"anyOf": [scalar, obj(x=scalar, y=scalar)]})
    add("replace", thing=key, part=key)
    return obj(ops=some({"anyOf": rows}, 0, 6), say=words(150))


def _fits(value, rule):
    if "anyOf" in rule:
        return any(_fits(value, choice) for choice in rule["anyOf"])
    kind = rule["type"]
    if kind == "object":
        return (isinstance(value, dict) and value.keys() == rule["properties"].keys()
                and all(_fits(value[k], v) for k, v in rule["properties"].items()))
    if kind == "array":
        return (isinstance(value, list) and rule["minItems"] <= len(value) <= rule["maxItems"]
                and all(_fits(x, rule["items"]) for x in value))
    if kind == "number":
        return type(value) in (int, float) and -1e100 < value < 1e100 and math.isfinite(value)
    return (kind == "string" and isinstance(value, str) and len(value) <= rule.get("maxLength", 60)
            and ("enum" not in rule or value in rule["enum"]))


def parse(reply, c):
    """Reject malformed edits as a whole. Physical validation belongs to the worker."""
    schema = fields(c)["properties"]
    if not isinstance(reply, dict) or set(reply) != {"ops", "say"} or not _fits(reply["say"], schema["say"]):
        raise ValueError("A workbench reply needs ops and say")
    ops = reply["ops"]
    if not isinstance(ops, list) or len(ops) > 6:
        raise ValueError("Give up to 6 operations, or [] to do nothing")
    checked = []
    for i, op in enumerate(ops, 1):
        if not isinstance(op, dict) or not isinstance(op.get("op"), str):
            raise ValueError(f"Operation {i} needs an op")
        op = {**op, "op": op["op"].strip().lower()}
        if not _fits(op, schema["ops"]["items"]):
            raise ValueError(f"Operation {i} has unknown or missing fields for {op['op'][:20]}")
        if op["op"] in ("sheet", "leave", "refuse", "nothing") and len(ops) != 1:
            raise ValueError(f"Use {op['op']} alone. Nothing changed.")
        checked.append(op)
    return {"rev": _work(c).get("rev", 0), "ops": checked, "say": speech(reply["say"], 150)}


def turn(ask, said, c, voice, text):
    """Use the existing code turn, including its voice and optional eye image."""
    text += "\n" + words_for(c)
    image = c.get("image")
    prompt = [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text
    raw = ask(voice, prompt, fields(c), temperature=.45, tokens=2200, timeout=150)
    # The voice wrapper also allows extra characters for movement cues.
    line = said(raw["say"])
    return {**parse({**raw, "say": ""}, c), "do": "edit", "say": line}
