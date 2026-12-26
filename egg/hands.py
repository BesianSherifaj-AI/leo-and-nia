"""What the residents do with their own hands, one decision at a time. The model sees the real
state, says where its hand goes, and looks again. There are no templates here."""
import manual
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
PLAY = f"""At the piano you can compose original music. Never play an existing song. Each note is "NOTE beats" or "rest beats". Keys: {NOTES}, # for sharps, + joins simultaneous keys. Beats 0.25–4, bpm 50–170."""
DANCE = "Moves last 3–30 tenths of a second each. Freeze holds still."
HOOP = """The hoop is 2.35 m high. A throw takes power 0–100, arc 30–75 degrees upwards and aim -20 left to 20 right. The engine measures where the ball goes."""
KINDS = ("stroke", "blocks", "phrase", "moves", "shot", "step", "look", "remark")


LOOK = " see: what is there now and what it needs next, honestly, in a few words. part: what the piece is, like roof or left eye. title: your name for it when it is finished."


def _aim(c, verb):
    return "" if c.get("subject") or c.get("done") else f" Nobody chose a subject. What do you want to {verb}? Say it in see."


def roomy(c):
    return c.get("_room", 48000) >= 13000


def request(kind, c):
    """Rules, present task, fields and inference options for one voluntary turn."""
    if kind == "stroke":
        mate = tidy(c.get("mate"), 20)
        pair = (f" Shared board with {mate}. Your x 0–100 spans the {tidy(c.get('side'), 12)} half of the whole board." if mate else "")
        stroke = obj(part=words(26), color=one(list(INK)), brush=number(1, 20), tool=one(TOOLS), hand=one(HANDS), points=some(some(number(0, 100), 2, 2), 1, 9))
        return (manual.DRAW + CARE if roomy(c) else DRAW), "Now up to 3 strokes. After that you see the picture again, and keep going gives you the next strokes, for as many turns as you want." + LOOK + _aim(c, "draw") + pair, dict(see=words(110), strokes=some(stroke, 0, 3), then=one(THEN), title=words(46)), dict(temperature=.6, tokens=460)
    if kind == "blocks":
        corner = some(number(0, 9), 3, 3)
        block = obj(part=words(26), color=one(BLOCKS), **{"from": corner, "to": corner})
        view = str(c.get("views") or "")[:1600]
        return (manual.BUILD if roomy(c) else BUILD), "Now up to 4 placements. keep going gives you the next ones after you have looked, for as many turns as you want." + LOOK + _aim(c, "build") + " Dot is empty.\n" + view, dict(see=words(110), blocks=some(block, 0, 4), then=one(THEN), title=words(46)), dict(temperature=.6, tokens=460)
    if kind == "phrase":
        return PLAY, "Now a phrase of up to 16 entries. keep going continues the piece for as long as you want.", dict(bpm=number(50, 170), notes=some(words(22), 0, 16), then=one(THEN), title=words(46)), dict(temperature=.85, tokens=320)
    if kind == "moves":
        return (manual.DANCE if roomy(c) else DANCE), "Now up to 8 moves. keep going continues for as long as you want. Music: " + tidy(c.get("music"), 60), dict(moves=some(obj(move=one(MOVES), tenths=number(3, 30)), 0, 8), then=one(THEN[:2])), dict(temperature=.95, tokens=300)
    if kind == "shot":
        return (manual.HOOP if roomy(c) else HOOP), "Distance (m): " + tidy(c.get("distance"), 20), dict(thinking=words(90), power=number(0, 100), arc=number(30, 75), aim=number(-20, 20), then=one(THEN[:2])), dict(temperature=.4)
    if kind == "step":
        options = [tidy(t, 60) for t in c.get("options") or []][:24]
        return "", tidy(c.get("spot"), 160) + "\nOptions for next: " + ", ".join(options), (dict(next=one(options)) if options else {}), dict(temperature=.8)
    if kind == "look":
        choice = "You are resting. Only stay false ends this rest. Pass or stay true leaves it unchanged." if c.get("resting") else "stay true continues here, false leaves."
        return "", tidy(c.get("spot"), 420) + "\n" + choice, dict(gesture=one(GESTURES), stay={"type": "boolean"}), dict(temperature=.85)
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
    if kind == "stroke":
        for row in r.get("strokes", []):
            row["color"], row["name"], row["part"] = INK[row["color"]], row["color"], tidy(row["part"], 26)
    elif kind == "blocks":
        for row in r.get("blocks", []):
            row["part"] = tidy(row["part"], 26)
    elif kind == "shot":
        r.pop("thinking", None)
    return r
