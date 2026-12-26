"""Free action: a mind sees where it is, says what its body does next, and sees what came of it.

Nothing here is a script. A decision is a short list of small steps that the engine carries out and
measures. Orders from the host arrive as tasks that must be done. Wishes from other residents are
offers, and the resident decides."""
import json
import re

from hands import INK, CARE, name, number, obj, one, some, words
from safety import speech, tidy

ARMS = ["rest", "forward", "side", "up", "bent", "on hip", "to face", "to head", "behind back", "point ahead", "wave"]
FINGERS = ["open", "fist", "thumb up", "peace", "point"]
HEADS = ["straight", "down", "up", "left", "right", "nod", "shake"]
LEGS = ["stand", "crouch", "jump", "lift left", "lift right", "step forward", "step back", "step left", "step right"]
LEANS = ["none", "forward", "back", "twist left", "twist right"]
GREET = ["handshake", "high five", "fist bump", "hug", "hold hands"]
START = ["draw", "build", "outside build", "invent", "football", "music", "dance", "hoops", "tic-tac-toe", "garden", "talk", "nap", "snack", "stargaze", "gallery", "rest", "watch"]
FACING = ["north", "east", "south", "west", "up", "down"]
POWERS = ["drive", "fly", "foam", "bubbles", "confetti", "water", "firework", "light", "motor", "tone", "jump"]
POSE = {"right_arm": one(ARMS), "left_arm": one(ARMS), "fingers": one(FINGERS), "head": one(HEADS), "lean": one(LEANS), "legs": one(LEGS)}

RULES = """You control your own body, one short plan at a time. After each plan you see what really happened.
Steps, done in this order:
go: walk all the way to something or someone, also through the door (run: true to hurry). circle: walk around something or someone, so many times. follow: stay with a person, seconds 0 means until told otherwise.
walk: only for a few metres without a target, forward and right, negative is back or left. turn: degrees, positive is right. jump: so many times. look, point: at something or someone.
body: move your own limbs, one pose after the other, with tenths of a second for each. Use it to wave, mime, signal or show a feeling. Change the pose each time, or nothing moves.
greet: a handshake, high five, fist bump, hug or holding hands with a person.
take: pick something up. give: bring it to a person. drop, throw. use: press a switch or door, or use a gadget, optionally at a target. kick: play the football somewhere, power 0 to 100.
ride: get on a vehicle, then drive it somewhere, then get off.
say: speak out loud. ask: ask another resident to do something, they decide themselves. write: a note for yourself in your notebook, for things worth keeping.
start: a longer activity that you then do yourself until it is finished: draw (on a board), build (small model on the rug), outside build (houses, towers, bridges, anything big, with working doors, levers, lamps and motors), invent (make a new gun, tool, robot, car, plane or other gadget that does not exist yet), football, music, dance, hoops, tic-tac-toe, garden, talk, nap, snack, stargaze, gallery, rest, watch. Put every detail into idea. It brings you to the right place by itself, so nothing comes before it.
wait: seconds. sit (on the bench), stand, sit on the ground.
take, give, greet, use, kick, throw and ride also walk there by themselves. Use only names from the lists. Left and right are seen from your own body.
Examples: "go twice around the lamp": circle lamp 2. "bring Mia the pen": take pen, give Mia. "make a toy gun and shoot Tom": start invent "toy gun that shoots foam", and when it exists, use it at Tom. "drive your car to the pond": ride the vehicle that the list marks as yours, then drive to the pond. "build a house with a lamp": start outside build "house with a lamp"."""

ORDER = """This is an order from your host. You do it, now and completely, exactly as they said it, in the right order and as often as they said. No excuses, no discussion, nothing else first. Counts and times matter."""


def _text(c, key, n):
    return tidy(c.get(key), n)


def _rows(c, key, n, limit=200):
    return "\n".join(tidy(t, limit) for t in (c.get(key) or [])[-n:])


def scene(c):
    """What a resident knows right now, in plain lines. The engine measured every one of them."""
    out = [_text(c, "where", 500)]
    for key, head, n in (("near", "Around you", 14), ("things", "Gadgets and vehicles that somebody made", 8), ("others", "The others", 24), ("queue", "Waiting for you after this", 6), ("heard", "You just heard", 5), ("said", "Last words in the room", 6)):
        rows = _rows(c, key, n)
        if rows:
            out.append(head + ":\n" + rows)
    if c.get("book"):
        out.append("Your notebook:\n" + "\n".join("- " + tidy(t, 260) for t in c["book"][-30:]))
    return "\n".join(t for t in out if t)


def steps_schema(c):
    """Only what is possible at this moment can be chosen."""
    names = lambda key, extra=(): list(dict.fromkeys([tidy(t, 40) for t in c.get(key) or []] + list(extra)))[:90]
    people, places, small, rides = names("people"), names("places"), names("small"), names("rides")
    anything = list(dict.fromkeys(people + small + rides + places)) or ["here"]
    rows = []

    def add(kind, **fields):
        rows.append(obj(do=one([kind]), **fields))
    if c.get("riding"):
        add("drive", to=one([p for p in anything if p not in rides] or ["pitch"]))
        add("get off")
    else:
        add("go", to=one(anything), run={"type": "boolean"})
        add("circle", around=one(anything), times=number(1, 20))
        add("walk", forward=number(-6, 6), right=number(-6, 6))
        add("turn", degrees=number(-360, 360))
        add("jump", times=number(1, 10))
        add("sit")
        add("stand")
        add("sit on the ground")
        if people:
            add("follow", who=one(people), seconds=number(0, 600))
            add("greet", who=one(people), how=one(GREET))
        if small and not c.get("full"):
            add("take", what=one(small))
        if c.get("holding"):
            add("drop")
            add("throw", at=one(anything), power=number(10, 100))
            if people:
                add("give", who=one(people))
        if c.get("ball"):
            add("kick", to=one(anything), power=number(0, 100))
        if rides:
            add("ride", what=one(rides))
        add("start", activity=one(START), idea=words(80), together=one(["alone"] + people))
    add("body", poses=some(obj(**POSE, tenths=number(2, 30)), 1, 6))
    add("look", at=one(anything))
    add("point", at=one(anything), seconds=number(1, 20))
    usable = names("usable")
    if usable:
        add("use", what=one(usable), at=one(["nothing"] + anything))
    add("say", text=words(180))
    if [p for p in people if p != "You"]:
        add("ask", who=one([p for p in people if p != "You"]), text=words(140))
    add("write", text=words(220))
    add("wait", seconds=number(1, 60))
    return {"anyOf": rows}


def _steps(r, said):
    out = []
    for step in r.get("steps") or []:
        for key in ("text", "idea"):
            if key in step:
                step[key] = said(step[key]) if key == "text" else tidy(step[key], 100)
        if "text" in step and not step["text"]:
            continue
        out.append(step)
    return out


SITE = """You build outside with blocks of half a metre. You decide each block, and look at it again after each turn.
Your site is 24 wide (x 0 west to 23 east), 24 deep (z 0 north to 23 south) and 20 high (y 0 on the ground). People are 4 blocks tall, so a door is 2 wide and 4 high.
A placement has: kind, from [x,y,z] and to [x,y,z], which fills everything between the two corners, facing (where the front points) and data (a number that some parts use, otherwise 0). hollow: true makes only the walls and leaves the inside empty. The walls of a house or tower always need hollow: true, otherwise it is solid and nobody can go in. A later placement replaces what was in that place, so doors and windows go straight into a finished wall. A block needs support or a neighbour. remove takes blocks away.
Good sizes: a small house is about 9 wide, 7 deep and 5 high, a tower 5 by 5 and 12 or more high, a wall or bridge 3 thick. Start with the big shape in one or two placements, then the roof, then the door, windows, light and what makes it special. It is finished when somebody who walks past knows at once what it is, and every light and door in it works in the list of working parts.
Plain blocks: {blocks}.
Working parts, all driven by power:
sources: lever (switch), button (1 second), plate (somebody stands on it), sensor (somebody is near), daylight, clock (on and off, data tenths of a second), battery (always).
wire carries power 15 blocks along the ground, one step up or down, never straight up a wall. Put parts right next to a wire or a source, never into the same place. High up, put the source up there too: a lamp on top of a clock blinks, a lamp on top of a battery always shines.
logic: torch gives power unless the block under it is powered (NOT). and gives power forward when both sides have it. repeater passes power on in its facing with a delay, data 1 to 4. observer pulses when the block in front changes.
machines: lamp shines. door is a real door (kind door, not a plain block), people open it by hand and power opens it too. piston pushes the block in front, sticky also pulls it back. motor turns everything attached to its front, data 1 slow to 20 fast. fan blows. belt carries. launcher shoots a foam ball. rocket is a firework. note plays a tone, data 0 to 24. spring throws people up.
Also: ladder, sapling (grows into a tree), flower, torchlight.
Example of a working lamp: lever at [2,0,2], wire from [3,0,2] to [5,0,2], lamp at [6,0,2].""" + CARE
INVENT = """You invent a gadget and build it from simple parts. No template, your own design. It is really made and really works.
Think of a box: x 0 left to 10 right, y 0 bottom to 10 top, z 0 front to 10 back. Every part has a name, a shape (box, ball, tube, cone, wheel, ring), at [x,y,z] for its middle, size [width,height,depth] in the same units, tilt [x,y,z] in degrees (a tube stands upright, tilt 90 around x lays it from front to back), a color, and how it moves: still, spin, roll (wheels), swing, bob or blink, around an axis x, y or z. glow makes it shine.
Parts must touch each other, so work out where each one ends: a part at y 5 with height 2 reaches from 4 to 6.
size: hand (you can hold it), table, big, ride (somebody can sit on it, add a part called seat).
does: what it can do when it is used, one to three of drive, fly, foam (shoots soft foam balls), bubbles, confetti, water, firework, light, motor (moving parts run), tone, jump. Give it only what its design explains.""" + CARE
PLAY = """You play football with the others, just for fun. You decide what you do next, the ball is real and goes where your foot sends it. Power 20 is a short pass, 45 a normal shot, 90 very hard. lift 0 rolls, 30 flies.
You are {side}. You score in the {goal} goal."""


def _call(ask, system, text, schema, c, **options):
    image = c.get("image")
    content = [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text
    return ask(system, content, schema, **options)


def act(kind, c, voice, ask, said):
    if kind == "hear":
        # The host speaks. One answer says whether it was an order and already contains the first steps.
        doing = _text(c, "doing", 120)
        text = (scene(c) + ("\nYou are busy with: " + doing if doing else "\nYou are free right now.") + ("\nEarlier with your host:\n" + _rows(c, "history", 8, 240) if c.get("history") else "") +
                ("\nPrivate guidance from your host: " + _text(c, "guidance", 600) if c.get("guidance") else "") +
                "\n\nYour host " + ("tells only you" if c.get("private") else "says to " + (_text(c, "to", 80) or "you")) + ": \"" + _text(c, "text", 900) + "\"\n\n"
                "kind: order when the host wants you to do something. stop when you should only stop, wait or leave it. talk when it is a question or a chat.\n"
                "reply: what you say back, short and natural. For an order just confirm it in a few words. Never claim that something is already done. Answer questions truthfully from what you know here.\n"
                "task: for an order, the complete order in your own words with every detail, name and number, otherwise empty.\n"
                "when: now. after when the host clearly wants it after what you are doing, or when it needs the thing that you are making right now and that is not finished yet.\n"
                "steps: for an order the first steps of doing it, and only what the order needs, for talk usually none or a small gesture. finished: true when nothing is left to do for this order after these steps.\n"
                "remember: one line for your notebook when your host told you something that matters later, such as a name, a rule or a wish, otherwise empty.")
        r = _call(ask, voice + "\n" + RULES + "\nYour host is called You in the lists. When the host says me or here, that is You. What your host asks for always comes first, and you always do it.", text,
                  obj(kind=one(["order", "talk", "stop"]), reply=words(320), task=words(260), when=one(["now", "after"]), steps=some(steps_schema(c), 0, 6), finished={"type": "boolean"}, remember=words(120)), c, temperature=.35, tokens=950)
        return {"kind": r["kind"], "reply": said(r["reply"]), "task": tidy(r["task"], 260), "when": r["when"], "steps": _steps(r, said), "finished": bool(r["finished"]), "remember": speech(r["remember"], 120)}
    if kind == "act":
        order, turn, limit = bool(c.get("must")), c.get("turn", 0), c.get("limit", 14)
        text = (scene(c) + "\n\n" + (ORDER + "\nThe order: " if order else "You are doing this because you want to: " if not c.get("from") else c["from"] + " asked you for this and you agreed: ") + _text(c, "task", 300) +
                "\n\nDone so far:\n" + (_rows(c, "done", 16, 220) or "Nothing yet.") +
                "\n\nthink: in a few words, what is still missing. steps: the next one to five steps. "
                "then: keep going when there is more to do or you need to see the result first, finished when all of it will be done after these steps" + (", cannot only when you really tried and it is impossible here." if order else ", or stop when you no longer feel like it.") +
                (" You have been at it for a while, bring it to an end." if turn >= limit - 3 else ""))
        r = _call(ask, voice + "\n" + RULES, text, obj(think=words(150), steps=some(steps_schema(c), 0 if turn else 1, 5), then=one(["keep going", "finished", "cannot" if order else "stop"])), c, temperature=.45 if order else .8, tokens=800)
        return {"think": speech(r["think"], 150), "steps": _steps(r, said), "then": r["then"]}
    if kind == "asked":
        busy = _text(c, "doing", 140)
        order = bool(c.get("must"))
        answers = ["yes, after this", "no"] if order else ["yes, now", "yes, after this", "no"] if busy else ["yes, now", "no"]
        text = (scene(c) + ("\nYou are busy with: " + busy + (". That is an order from your host and goes first." if order else ".") if busy else "\nYou are free right now.") +
                "\n\n" + c["from"] + (" offers you a " + tidy(c["greeting"], 20) if c.get("greeting") else " asks you: \"" + _text(c, "text", 200) + "\"") +
                "\n\nIt is your own choice. What would you honestly like? answer: one option. say: what you say to " + c["from"] + ", short, or empty.")
        r = _call(ask, voice, text, obj(answer=one(answers), say=words(140)), c, temperature=.85, tokens=90)
        return {"answer": r["answer"], "say": said(r["say"])}
    if kind == "site":
        kinds = [tidy(k, 14) for k in c["kinds"]]
        corner = some(number(0, 23), 3, 3)
        late = c.get("turn", 0) >= c.get("limit", 14) - 3
        text = ((ORDER + "\nThe order: " if c.get("must") else "You want to build: ") + (_text(c, "subject", 200) or "whatever you like, decide now") + ("\n" + _text(c, "with", 120) if c.get("with") else "") +
                "\nWhat happened so far:\n" + (_rows(c, "done", 16, 240) or "Nothing yet.") + "\n\nThe site now, layer by layer from the ground, a dot is empty:\n" + (str(c.get("view") or "")[:5200] or "Empty.") +
                ("\n" + _text(c, "power", 400) if c.get("power") else "") +
                "\n\nsee: what stands there and what it needs next, honestly, in a few words. place: up to 8 placements. remove: up to 3 areas to take away. press: one lever, button or door to try now [x,y,z], or an empty list. "
                "then: keep going, finished when it stands and works, or give up. title: your own name for it once it is finished, otherwise empty. say: something out loud, or empty." + (" Finish it soon." if late else ""))
        r = _call(ask, voice + "\n" + SITE.format(blocks=", ".join(tidy(k, 14) for k in c["plain"])), text,
                  obj(see=words(140), place=some(obj(part=words(24), kind=one(kinds), **{"from": corner, "to": corner}, facing=one(FACING), data=number(0, 40), hollow={"type": "boolean"}), 0, 8), remove=some(obj(**{"from": corner, "to": corner}), 0, 3),
                      press=some(number(0, 23), 0, 3), then=one(["keep going", "finished", "give up"]), title=words(40), say=words(150)), c, temperature=.5, tokens=900)
        return {"see": speech(r["see"], 140), "place": [{**p, "part": tidy(p["part"], 24)} for p in r["place"]], "remove": r["remove"], "press": r["press"] if len(r["press"]) == 3 else [], "then": r["then"], "title": name(r["title"]), "say": said(r["say"])}
    if kind == "invent":
        part = obj(name=words(18), shape=one(["box", "ball", "tube", "cone", "wheel", "ring"]), at=some(number(0, 10), 3, 3), size=some(number(1, 10), 3, 3), tilt=some(number(-180, 180), 3, 3),
                   color=one(list(INK) + ["white", "silver", "gold"]), moves=one(["still", "spin", "roll", "swing", "bob", "blink"]), axis=one(["x", "y", "z"]), glow={"type": "boolean"})
        text = ((ORDER + "\nThe order: make " if c.get("must") else "You want to make: ") + (_text(c, "subject", 200) or "whatever you like, something useful or fun that is not here yet") +
                ("\nThings that already exist here: " + ", ".join(tidy(t, 30) for t in c["exists"][-12:]) if c.get("exists") else "") + ("\nYour last version:\n" + _rows(c, "done", 6, 700) if c.get("done") else "") +
                "\n\nname: your own name for it. what: what it is for, in a few words. Then size, does, speed 1 to 9, tone 0 to 24, and 3 to 14 parts, the biggest first.")
        r = _call(ask, voice + "\n" + INVENT, text, obj(name=words(28), what=words(80), size=one(["hand", "table", "big", "ride"]), does=some(one(POWERS), 1, 3), speed=number(1, 9), tone=number(0, 24), parts=some(part, 3, 14)), c, temperature=.6, tokens=1500, timeout=110)
        shade = {**INK, "white": "#f6f3ea", "silver": "#b9c1c7", "gold": "#d9a93a"}
        for p in r["parts"]:
            p["color"], p["name"] = shade[p["color"]], tidy(p["name"], 18)
        title = name(r["name"])
        if not title:
            raise ValueError("It has no name.")
        return {**r, "name": title, "what": speech(r["what"], 80)}
    if kind == "play":
        mates = [tidy(t, 24) for t in c.get("mates") or []]
        options = [obj(do=one(["shoot"]), power=number(20, 100), lift=number(0, 40)), obj(do=one(["dribble"]), towards=one(["their goal", "the middle", "our goal"])), obj(do=one(["defend"]), seconds=number(2, 12)),
                   obj(do=one(["run"]), forward=number(-8, 8), right=number(-8, 8))]
        if mates:
            options.append(obj(do=one(["pass"]), to=one(mates), power=number(15, 80)))
        text = _text(c, "where", 700) + "\nWhat you did so far:\n" + (_rows(c, "done", 8) or "Nothing yet.") + "\n\nmove: what you do now. say: a short shout, or empty. then: keep playing, or finished when you have had enough."
        r = _call(ask, voice + "\n" + PLAY.format(side=_text(c, "side", 20), goal=_text(c, "goal", 10)), text, obj(move={"anyOf": options}, say=words(70), then=one(["keep playing", "finished"])), c, temperature=.7, tokens=110)
        return {"move": r["move"], "say": said(r["say"]), "then": r["then"]}
    if kind == "memo":
        r = _call(ask, voice, "You just talked with " + tidy(c["from"], 20) + ":\n" + _rows(c, "lines", 10, 180) + "\n\nkeep: one short line in first person for your notebook, only if something in it matters to you later, a promise, a plan, something you learned about " + tidy(c["from"], 20) + ". Otherwise empty.",
                  obj(keep=words(150)), c, temperature=.6, tokens=70)
        return {"keep": speech(r["keep"], 150)}
    if kind == "condense":
        # A full notebook is rewritten by its owner, so what matters to them survives.
        r = _call(ask, voice, "Your notebook is full:\n" + "\n".join("- " + tidy(t, 260) for t in c["book"]) + "\n\nWrite it again on one page. Keep what matters to you: people, promises, plans, what you learned. entries: at most 8 short lines in first person.",
                  obj(entries=some(words(170), 1, 8)), c, temperature=.5, tokens=420)
        return {"entries": [t for t in (speech(e, 170) for e in r["entries"]) if t]}
    raise ValueError("Unknown request.")


KINDS = ("hear", "act", "asked", "site", "invent", "play", "memo", "condense")
