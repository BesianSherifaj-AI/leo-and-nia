"""What the residents do with their own hands, one decision at a time. The model sees the real
state, says where its hand goes, and looks again. There are no templates here."""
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


SAY = words(170)
SPEAK = " say: something you say out loud right now, or empty if you would rather work quietly."
CARE = "\nIf a wish is hateful, sexual, gory or mocks a real person, choose give up."
DRAW = """You stand at a whiteboard with a pen. There is no template and nobody corrects you: this is your own drawing, in your own style. You move your hand a few strokes at a time and look at the board after each turn.
The board: x runs from 0 (left edge) to 100 (right edge). y runs from 0 (TOP) to 100 (BOTTOM). Draw big: use most of the board.
A stroke has: part (what it is), color, tool (marker is clean and strong, chalk is rough and soft, spray is a wide mist, neon glows, eraser takes away what is under it), brush (1 hair-fine, 3 a pen, 8 a fat marker, 20 a broad brush for big areas), hand (how you move) and points [x,y]:
round: a circle or oval. Give 2 points, its top left and its bottom right. box: a rectangle, the same 2 points. fill round, fill box: the same, but coloured in.
line: straight from point to point, 2 or more points. End at the first point again to close a triangle. curve: one smooth bow through 3 to 9 points. dots: one dab at each point, good for eyes.
Work like a person who draws. First decide where everything goes, so that the parts fit together: a head sits on a body, a roof sits on walls, both eyes are inside the head. Draw the outline of the biggest shape first, then the outlines of the parts that make it recognizable, then colour and small details. Bodies, heads, wheels and treetops are round. Colouring in covers what is under it, so colour first and draw details on top, in another colour: gray eyes on a gray face cannot be seen. Use a brush of 2 to 4 for outlines and 6 to 10 for colouring in. Use the colours the thing really has, or the ones you feel like. When something looks wrong, improve it with what you add next. Never repeat a stroke that is already there.""" + CARE
BUILD = """You kneel at a building rug with a box of blocks. There is no plan from anybody else: you decide each block, and you look at the building after each turn.
The space is 10 by 10 by 10 blocks. x: 0 left to 9 right. y: 0 on the ground, 9 at the top. z: 0 front to 9 back.
A placement has: part (what it is), color, from [x,y,z] and to [x,y,z]. It fills every block between the two corners. A single block has the same from and to. A wall is 1 thick. Floors, walls and roofs are separate placements, and a door or window is a gap that you leave open between them.
A block needs support: it stands on the ground or touches a block that is already there. A block cannot go where one already is, and you cannot take blocks away, so leave the gap for a door when you build the wall around it.
Build something with a clear shape from the front, at least 5 high. Start low, then go up, then add details in other colours.""" + CARE
PLAY = f"""You sit at a piano and make up your own music, one phrase at a time. Nothing is prepared. Never play an existing song.
notes: strings "NOTE beats", like "E4 1", "G4 0.5", "rest 1". Notes you can reach: {NOTES}, with # for sharps. Play several keys at once with +, like "C4+E4+G4 2". Beats: 0.25 to 4.
Listen to what you played before. Repeat an idea, change it, answer it, and come to rest at the end."""
DANCE = """You are free to dance with your own body. You choose every move and how long it takes. Nothing is prepared. Repeat a move when it feels good, and give your dance a start and an end."""
HOOP = """You throw a basketball at a hoop. The hoop is 2.35 m high. Nobody helps your aim: where the ball goes depends only on your numbers.
power 0 to 100: how hard you throw. arc 30 to 75: the angle upwards in degrees. aim -20 to 20: a little to the left is negative, a little to the right is positive.
Learn from what happened before. Short means more power, long means less. Change one thing at a time, and change it less when you are close."""


def act_scene(c):
    import act
    return act.scene(c)


def _history(c, key, empty):
    rows = [tidy(t, 200) for t in c.get(key) or []][-18:]
    return "\n".join(rows) if rows else empty


def _content(c, text):
    image = c.get("image")
    return [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text


def turn(kind, c, voice, ask):
    """One look and one decision. Returns checked data, or raises when nothing usable came back."""
    subject = tidy(c.get("subject"), 120)
    late = c.get("turn", 0) >= c.get("limit", 12) - 3
    hurry = " You have been at it for a while. Finish it soon." if late else ""
    wish = f" {tidy(c['viewer'], 26)} asked you for it." if c.get("viewer") else ""
    # People do not comment on every move. A quiet turn has no room for words at all.
    free = "whatever you like. Decide now, and write in title what it will be"
    speak, say = ("", {}) if c.get("quiet") else (SPEAK, {"say": SAY})
    if kind == "stroke":
        see = "Look at the picture of the board." if c.get("image") else "You remember what you drew."
        mate = tidy(c.get("mate"), 20)
        pair = (f"\nYou draw together with {mate} on one board. The {c.get('side', 'left')} half is yours, {mate} draws on the other half at the same time. Your x 0 to 100 covers only your half. The picture shows the whole board: fit your part to theirs." if mate else "")
        text = (f"You want to draw: {subject or free}.{wish}{pair}\nDone so far:\n" + _history(c, "done", "Nothing. The board is empty.") +
                f"\n\n{see} see: what it looks like now and what it needs next, honestly, in a few words. strokes: your next 1 to 3 strokes. "
                "then: keep going, finished when you are happy with it, or give up. title: your own name for it once it is finished, otherwise empty." + speak + hurry)
        stroke = obj(part=words(26), color=one(list(INK)), brush=number(1, 20), tool=one(TOOLS), hand=one(HANDS), points=some(some(number(0, 100), 2, 2), 1, 9))
        r = ask(voice + "\n" + DRAW, _content(c, text), obj(see=words(110), strokes=some(stroke, 1, 3), then=one(THEN), title=words(46), **say), temperature=.6, tokens=460)
        for s in r["strokes"]:
            s["color"], s["name"], s["part"] = INK[s["color"]], s["color"], tidy(s["part"], 26)
        return {"see": speech(r["see"], 110), "strokes": r["strokes"], "then": r["then"], "title": name(r["title"]), "say": r.get("say", "")}
    if kind == "blocks":
        text = (f"You want to build: {subject or free}.{wish}\n" + (tidy(c.get("with"), 80) + "\n" if c.get("with") else "") +
                "What was placed so far:\n" + _history(c, "done", "Nothing yet.") +
                ("\n\nThe building now, one letter per block, dot is empty:\n" + str(c.get("views") or "")[:1600] if c.get("views") else "") +
                "\n\nsee: what it looks like now and what it needs next, honestly, in a few words. blocks: your next 1 to 4 placements. "
                "then: keep going, finished when it stands and looks right to you, or give up. title: your own name for it once it is finished, otherwise empty." + speak + hurry)
        corner = some(number(0, 9), 3, 3)
        block = obj(part=words(26), color=one(BLOCKS), **{"from": corner, "to": corner})
        r = ask(voice + "\n" + BUILD, _content(c, text), obj(see=words(110), blocks=some(block, 1, 4), then=one(THEN), title=words(46), **say), temperature=.6, tokens=460)
        return {"see": speech(r["see"], 110), "blocks": [{**b, "part": tidy(b["part"], 26)} for b in r["blocks"]], "then": r["then"], "title": name(r["title"]), "say": r.get("say", "")}
    if kind == "phrase":
        text = (f"What you want to play: {subject or 'whatever fits your mood'}.{wish}\nPlayed so far:\n" + _history(c, "done", "Nothing yet.") +
                "\n\nnotes: your next phrase, 6 to 16 entries. bpm: your speed. then: keep going, finished after this phrase, or give up. title: your own name for the piece once it is finished, otherwise empty." + speak + hurry)
        r = ask(voice + "\n" + PLAY, text, obj(bpm=number(50, 170), notes=some(words(22), 4, 16), then=one(THEN), title=words(46), **say), temperature=.85, tokens=320)
        return {"bpm": r["bpm"], "notes": r["notes"], "then": r["then"], "title": name(r["title"]), "say": r.get("say", "")}
    if kind == "moves":
        text = (f"How you want to dance: {subject or 'the way you feel right now'}.{wish}" + (" Music is playing: " + tidy(c["music"], 60) + "." if c.get("music") else "") + "\nDanced so far:\n" + _history(c, "done", "Nothing yet.") +
                "\n\nmoves: your next 4 to 8 moves, each with tenths of a second (4 is quick, 10 is one second, 25 is long). then: keep going, or finished." + speak + hurry)
        r = ask(voice + "\n" + DANCE, text, obj(moves=some(obj(move=one(MOVES), tenths=number(3, 30)), 3, 8), then=one(THEN[:2]), **say), temperature=.95, tokens=300)
        return {"moves": r["moves"], "then": r["then"], "say": r.get("say", "")}
    if kind == "shot":
        text = (f"You throw the basketball. The hoop is {c.get('distance', 2.8)} m away.\nYour last throws:\n" + _history(c, "done", "None yet. Try something and see what happens.") +
                "\n\nthinking: what you change and why, in a few words. Then power, arc and aim for the next throw. then: keep going, or finished when you have had enough after this throw." + speak)
        r = ask(voice + "\n" + HOOP, text, obj(thinking=words(90), power=number(0, 100), arc=number(30, 75), aim=number(-20, 20), then=one(THEN[:2]), **say), temperature=.4, tokens=150)
        return {"power": r["power"], "arc": r["arc"], "aim": r["aim"], "then": r["then"], "say": r.get("say", "")}
    if kind == "step":
        options = [tidy(t, 60) for t in c["options"]][:24]
        text = (act_scene(c) + f"\n\n{tidy(c.get('spot'), 160)}{wish}\nDone so far:\n" + _history(c, "done", "Nothing yet.") + "\n\nWhat do you do next? next: copy one option exactly." + speak +
                "\nOptions:\n" + "\n".join("- " + t for t in options))
        r = ask(voice, text, obj(next=one(options), **say), temperature=.8, tokens=90)
        return {"next": r["next"], "say": r.get("say", "")}
    if kind == "look":
        sight = "\nThe picture is what your own eyes see right now." if c.get("image") else ""
        text = (act_scene(c) + "\n" + tidy(c.get("spot"), 420) + sight + "\n\nsay: what you honestly notice, think or feel right now, about something real and specific, or empty when you would rather be quiet. "
                "gesture: what your body does, or none. stay: true to go on like this for a while, false to get on with something else.")
        r = ask(voice, _content(c, text), obj(say=SAY, gesture=one(GESTURES), stay={"type": "boolean"}), temperature=.85, tokens=110)
        return r
    if kind == "remark":
        text = (act_scene(c) + "\n\nWhat just happened: " + tidy(c.get("spot"), 420) + "\n\nsay: your own spontaneous words about it" + (", or empty if it is not worth a word" if c.get("optional") else "") +
                ". Stay with these facts. gesture: what your body does, or none.")
        r = ask(voice, text, obj(say=SAY, gesture=one(GESTURES)), temperature=.9, tokens=100)
        return r
    raise ValueError("Unknown request.")
