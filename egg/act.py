"""Free action: a mind sees where it is, says what its body does next, and sees what came of it.

Nothing here is a script. A decision is a short list of small steps that the engine carries out and
measures. Orders from the host arrive as tasks that must be done. Wishes from other residents are
offers, and the resident decides."""
import json
import re

import express
from hands import INK, CARE, name, number, obj, one, some, words
from safety import speech, tidy

ARMS = ["rest", "forward", "side", "up", "bent", "on hip", "to face", "to head", "behind back", "point ahead", "wave"]
FINGERS = ["open", "fist", "thumb up", "peace", "point"]
HEADS = ["straight", "down", "up", "left", "right", "nod", "shake"]
LEGS = ["stand", "crouch", "jump", "lift left", "lift right", "step forward", "step back", "step left", "step right"]
LEANS = ["none", "forward", "back", "twist left", "twist right"]
GREET = ["handshake", "high five", "fist bump", "hug", "hold hands"]
START = ["draw", "build", "outside build", "computer", "invent", "football", "music", "dance", "hoops", "tic-tac-toe", "garden", "cook", "telescope", "talk", "nap", "snack", "gallery", "lights", "walk", "rest", "watch"]
FACING = ["north", "east", "south", "west", "up", "down"]
PIECES = ["box", "ball", "tube", "cone", "wheel", "ring", "gear", "propeller", "tyre", "rim", "spring", "pipe", "elbow", "seat", "wing", "fin", "antenna", "dish", "lens", "screen", "button", "lever", "handle", "engine", "exhaust", "tank", "grille", "bolt", "chain", "hook", "bell", "bulb", "horn", "mask", "crystal", "sail"]
SHAPES = ["box", "ball", "tube", "cone", "pyramid", "dome", "ramp", "roof", "stairs", "arch", "ring"]
MATERIALS = ["plain", "wood", "stone", "brick", "metal", "glass", "glow", "cloth", "grass", "water"]
SHADES = ["white", "cream", "red", "orange", "yellow", "green", "mint", "teal", "blue", "navy", "purple", "pink", "brown", "gray", "black", "gold"]
ZOOM = {"wide": 25, "middle": 8, "strong": 1, "strongest": .1}
TOPS = ["table", "piano", "computer", "kitchen", "game table", "bench", "big board", "floor"]
POWERS = ["drive", "fly", "foam", "bubbles", "confetti", "water", "firework", "light", "motor", "tone", "jump"]
POSE = {"right_arm": one(ARMS), "left_arm": one(ARMS), "fingers": one(FINGERS), "head": one(HEADS), "lean": one(LEANS), "legs": one(LEGS)}

RULES = """You control your own body, one short plan at a time. After each plan you see what really happened.
Steps, done in this order:
go: walk all the way to something or someone, also through the door (run: true to hurry). circle: walk around something or someone, so many times. follow: stay with a person, seconds 0 means until told otherwise.
walk: only for a few metres without a target, forward and right, negative is back or left. turn: degrees, positive is right. jump: so many times. look, point: at something or someone.
body: move your own limbs, one pose after the other, with tenths of a second for each. Use it to wave, mime, signal or show a feeling. Change the pose each time, or nothing moves.
greet: a handshake, high five, fist bump, hug or holding hands with a person.
take: pick something up. put on: lay what you hold on top of furniture or on the floor, where it then stays. On, above, onto or next to the computer or the piano means this. give: bring it to a person. drop, throw. use: press a switch or door, or use a gadget, optionally at a target. kick: play the football somewhere, power 0 to 100.
ride: get on a vehicle, then drive it somewhere, then get off.
say: speak out loud, the real words. express: only move your face, eyes, head or hands, without words. Never plan to say what you see, taste or find out before it happened: leave it out, choose keep going, and you are asked again when you know it. ask: ask another resident to do something, they decide themselves. write: a note for yourself in your notebook, for things worth keeping.
examine: go to something and feel, smell and study it closely, also a person's work. eat: the food in your hand.
put in chest, take from chest: only to store things out of sight. Blocks from your bag or a thing from your hand, and back. set text: write words on a sign, or a program on a chip.
start: a longer activity that you then do yourself until it is finished. draw (a picture on a board), build (a small model on the rug), outside build (houses, towers, bridges, places, anything big, by hand, with working doors, levers, lamps, motors and chips), computer (write programs, calculate, design something big with code and let the flying printer build it outside), invent (a new gun, tool, robot, car, plane or other gadget that does not exist yet), football, music (the piano), dance, hoops, tic-tac-toe, garden (plant, water, harvest), cook, telescope (the real sky, or things far away), talk, nap, snack (fruit), gallery, lights (the light in the room), walk (outside), rest (do nothing), watch (somebody). Put every detail into idea. It brings you to the right place by itself, so nothing comes before it.
wait: seconds. sit (on the bench), stand, sit on the ground.
take, give, greet, use, kick, throw and ride also walk there by themselves. Use only names from the lists. Left and right are seen from your own body.
Examples: "go twice around the lamp": circle lamp 2. "bring Mia the pen": take pen, give Mia. "put the pen above the piano": take pen, put on piano. "make a toy gun and shoot Tom": start invent "toy gun that shoots foam", and when it exists, use it at Tom. "drive your car to the pond": ride the vehicle that the list marks as yours, then drive to the pond. "build a house with a lamp": start outside build "house with a lamp"."""

ORDER = """This is an order from your host. You do it, now and completely, exactly as they said it, in the right order and as often as they said. No excuses, no discussion, nothing else first. Counts and times matter."""


def _text(c, key, n):
    return tidy(c.get(key), n)


def _rows(c, key, n, limit=200):
    return "\n".join(tidy(t, limit) for t in (c.get(key) or [])[-n:])


def scene(c):
    """What a resident knows and perceives right now, in plain lines. The engine measured every one of them."""
    out = [_text(c, "where", 900)]
    feel = c.get("senses") or {}
    for key, head in (("hear", "You hear"), ("touch", "You feel"), ("smell", "You smell"), ("taste", "You taste")):
        rows = [tidy(t, 160) for t in feel.get(key) or []]
        if rows:
            out.append(head + ": " + "; ".join(rows) + ".")
    if feel.get("body"):
        out.append(tidy(feel["body"], 220))
    if c.get("shows"):
        out.append("What others can see on you: " + _text(c, "shows", 240))
    for key, head, n in (("near", "In front of your eyes", 18), ("behind", "Not in view, but you know it is there", 14), ("things", "Gadgets and vehicles that somebody made", 8), ("others", "The others", 24), ("made", "What stands and hangs here because you made it", 8), ("news", "News", 6),
                         ("wishes", "Wishes of viewers", 4), ("queue", "Waiting for you", 6), ("heard", "You just heard", 5), ("said", "Last words in the room", 8)):
        rows = _rows(c, key, n, 300)
        if rows:
            out.append(head + ":\n" + rows)
    if c.get("book"):
        out.append("Your notebook:\n" + "\n".join("- " + tidy(t, 260) for t in c["book"][-40:]))
    inner = [("Your feeling", _text(c, "feeling", 60)), ("What you want over a longer time", _text(c, "goal", 200)), ("Your last private thought", _text(c, "thought", 240))]
    out += [head + ": " + v for head, v in inner if v]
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
        if c.get("food"):
            add("eat")
        if small or c.get("holding"):
            add("put on", where=one(TOPS))
        add("put in chest", what=words(24), count=number(0, 600))
        add("take from chest", what=words(24), count=number(0, 600))
        add("examine", what=one(anything))
        labels = names("labels")
        if labels:
            add("set text", what=one(labels), text=words(1500))
        if c.get("holding"):
            add("drop")
            add("throw", at=one(anything), power=number(10, 100))
            if people:
                add("give", who=one(people))
        if c.get("ball"):
            add("kick", to=one(anything), power=number(0, 100))
        if rides:
            add("ride", what=one(rides))
        add("start", activity=one(START), idea=words(160), together=one(["alone"] + people))
    add("body", poses=some(obj(**POSE, tenths=number(2, 30)), 1, 6))
    add("look", at=one(anything))
    add("point", at=one(anything), seconds=number(1, 20))
    usable = names("usable")
    if usable:
        add("use", what=one(usable), at=one(["nothing"] + anything))
    shown = express.fields(c)
    add("say", text=words(180), **shown)
    add("express", express=shown["express"])
    if [p for p in people if p != "You"]:
        add("ask", who=one([p for p in people if p != "You"]), text=words(140))
    add("write", text=words(220))
    add("wait", seconds=number(1, 60))
    return {"anyOf": rows}


def _steps(r, said):
    out = []
    for step in r.get("steps") or []:
        if step.get("do") == "set text":
            step["text"] = str(step["text"])[:1500]
            out.append(step)
            continue
        if step.get("do") in ("say", "express"):
            cues = express.parse({"say": said(step.get("text", "")), "express": step.pop("express", []), "tone": step.pop("tone", [])})
            step.update({k: v for k, v in cues.items() if v})
            if step["do"] == "express" and not cues["express"]:
                continue
        for key in ("text", "idea"):
            if key in step:
                step[key] = said(step[key]) if key == "text" else tidy(step[key], 200)
        # A note to oneself, such as "describe what I see", is not something to say out loud.
        if "text" in step and (not step["text"] or step.get("do") == "say" and re.match(r"(?:describe|tell (?:you|him|her|them|my|the|your)|report|explain|say)\b", step["text"], re.I)):
            r["finished"], r["then"] = False, "keep going" if r.get("then") == "finished" else r.get("then")
            continue
        out.append(step)
    return out


SITE = """You build outside, life-size and by hand, with blocks of half a metre and with free shapes. You decide everything, and look at it again after each turn.
A site has x from 0 in the west, z from 0 in the north, and y 0 is the ground. How big it is stands in the question. A block at x 3 reaches from 3 to 4. People are 4 blocks tall, so a door is 2 wide and 4 high, and a room needs 5 or more in height.
Blocks. A placement has: kind, from [x,y,z] and to [x,y,z], which fills everything between the two corners, facing (where the front points) and data (a number that some parts use, otherwise 0). hollow: true makes only the walls and leaves the inside empty. The walls of a house or tower always need hollow: true, otherwise it is solid and nobody can go in. A later placement replaces what was in that place, so doors and windows go straight into a finished wall. A block needs support or a neighbour. remove takes blocks away.
Shapes. Real bodies of any size that you can turn freely, solid just like they look: box, ball, tube, cone, pyramid, dome, ramp, roof (a gable roof, its ridge runs from north to south, turn it by 90 for the other way), stairs, arch (you can walk through), ring. at [x,y,z] is the middle of its base in blocks, decimals allowed, size [width x, height y, depth z] in blocks from 0.1 to 40, turn, tilt and roll in degrees, a color and a material: plain, wood, stone, brick, metal, glass, glow, cloth, grass, water. A ramp goes up and stairs climb towards the north, turn them for another direction (90 east). A shape needs to touch the ground, a block or another shape. Use shapes for everything that blocks do badly: roofs, domes, columns, slopes, round windows, leaning beams, thin rails, furniture.
Program. Instead of single placements you can write a short program in Python that places everything with loops and numbers, best for big or regular things. In it: place(kind,x,y,z), fill(kind,x1,y1,z1,x2,y2,z2,hollow=False,facing="north",data=0), line(...), sphere(kind,x,y,z,radius,hollow=False), cylinder(kind,x,y,z,radius,height,hollow=False), clear(x1,y1,z1,x2,y2,z2), shape(name,x,y,z,w,h,d,turn=0,tilt=0,roll=0,color="white",material="plain"). It uses the same places as above. More than 500 pieces are laid by the flying printer.
Good sizes: a small house is about 9 wide, 7 deep and 5 high, a big one 16 by 12 with two floors, a tower 5 by 5 and 12 or more high, a wall or bridge 3 thick. Think big when you feel like it: a house can have rooms, floors with stairs, furniture, a garden, a fence and light. Start with the big shape, then the roof, then doors, windows, light and what makes it special. It is finished when somebody who walks past knows at once what it is, and every light and door in it works in the list of working parts.
Plain blocks: {blocks}.
Working parts, all driven by power:
sources: lever (switch), button (1 second), plate (somebody stands on it), sensor (somebody is near), daylight, clock (on and off, data tenths of a second), battery (always), dial (gives a number 0 to 15).
wire carries power 15 blocks along the ground and loses one of 15 with each step, one step up or down, never straight up a wall. Put parts right next to a wire or a source, never into the same place. High up, put the source up there too: a lamp on top of a clock blinks, a lamp on top of a battery always shines.
logic: torch gives power unless the block under it is powered (NOT). and gives power forward when both sides have it. repeater passes power on in its facing with a delay, data 1 to 4. observer pulses when the block in front changes. compare gives power forward when the number behind it is at least data (IF). counter counts pulses, shows them and gives power forward from data on. toggle switches with every pulse. chip runs a program ten times a second: put the program on it with set text or at the computer.
machines: lamp shines. door is a real door (kind door, not a plain block), people open it by hand and power opens it too. piston pushes the block in front, sticky also pulls it back. motor turns everything attached to its front, data 1 slow to 20 fast. fan blows. belt carries. launcher shoots a foam ball. rocket is a firework. note plays a tone, data 0 to 24. spring throws people up. display shows the number it gets or the text of a chip next to it.
Also: chest (keeps things), sign (words, with set text), ladder, sapling (grows into a tree), flower, torchlight.
Example of a working lamp: lever at [2,0,2], wire from [3,0,2] to [5,0,2], lamp at [6,0,2].""" + CARE
INVENT = """You invent a gadget and build it from simple parts. No template, your own design. It is really made and really works.
Think of a box: x 0 left to 10 right, y 0 bottom to 10 top, z 0 front to 10 back. Every part has a name, a shape, at [x,y,z] for its middle, size [width,height,depth] in the same units, tilt [x,y,z] in degrees (a tube stands upright, tilt 90 around x lays it from front to back), a color, and how it moves: still, spin, roll (wheels), swing, bob or blink, around an axis x, y or z. glow makes it shine.
shape: plain bodies box, ball, tube, cone, wheel, ring, or finished machine parts, which fill the size you give them: gear, propeller, tyre, rim (they turn around x), spring, pipe, bolt, antenna (upright along y), elbow, seat, wing (points to the right), fin, dish, lens, screen, button, lever, handle, engine, exhaust, tank, grille, chain, hook, bell, bulb, horn, mask, crystal, sail.
Parts must touch each other, so work out where each one ends: a part at y 5 with height 2 reaches from 4 to 6.
size: hand (you can hold it), table, big, ride (somebody can sit on it, add a part called seat).
does: what it can do when it is used, one to three of drive, fly, foam (shoots soft foam balls), bubbles, confetti, water, firework, light, motor (moving parts run), tone, jump. Give it only what its design explains.""" + CARE
CODE = """You sit at a computer and write programs in Python. The computer really runs them and shows you what comes out, also the errors. Nothing is prepared.
Normal Python: variables, if, for, while, def, lists, dicts, classes, f-strings, math, random, print. So it is also a calculator: print(17*23). save(name, text) and load(name) keep files, data() gives you numbers about the world here (time, weather, people, buildings, garden).
Design something to build: x 0 to 63 goes east, z 0 to 63 south, y 0 to 39 up, all in blocks of half a metre, people are 4 blocks tall. place(kind,x,y,z), fill(kind,x1,y1,z1,x2,y2,z2,hollow=False,facing="north",data=0), clear(x1,y1,z1,x2,y2,z2), line(kind,x1,y1,z1,x2,y2,z2), sphere(kind,x,y,z,radius,hollow=False), cylinder(kind,x,y,z,radius,height,hollow=False), get(x,y,z), and free shapes: shape(name,x,y,z,w,h,d,turn=0,tilt=0,roll=0,color="white",material="plain"), x,y,z is the middle of its base. All blocks, parts, shapes and materials from building outside work here.
Every piece has to hold on to the ground or to something that stands, corners count. After a run you see how the design looks and whether something hangs in the air. When you like it, let the flying printer build it outside. A house needs hollow walls, a door, windows and a roof. Use functions and loops, that is where a computer is better than hands: villages, spirals, domes, patterns, stairs, bridges.
A program for a chip has def tick(): which runs ten times a second. In it: read(side) gives the power 0 to 15 that arrives at a side, write(side, value) sends power out, sides are front, back, left, right, up, down. show(text) writes on the chip and on displays next to it. play(note 0 to 24), people(distance) lists who is near, time(), hour(), send(name, value) and receive(name) talk to other chips by radio, place(kind,dx,dy,dz), remove(dx,dy,dz) and look(dx,dy,dz) work on blocks around it, sleep(seconds) waits. Keep numbers between ticks with global.""" + CARE
COOK = """You stand in the kitchen. You choose what goes into the pot and how long it stands on the fire, and it really tastes the way you made it. Only what is there can be used. A small pot needs about 25 to 45 seconds, more pieces take longer. Too short stays hard, too long burns. Salt, sugar and pepper change the taste, water makes it soupy."""
SKY = """You look through the telescope. It shows the real sky of this moment over this place, as it can really be seen from here, or the land around you by day. Direction 0 is north, 90 east, 180 south, 270 west. Height 0 is the horizon and 90 is straight up. zoom: wide shows a field of 25 degrees, middle 8, strong 1 (the Moon fills half of it), strongest a tenth (the disc of a planet, a single crater). The mount follows the sky by itself. You see only what is really there: by day no stars, behind clouds nothing."""
PLAY = """You play football with the others, just for fun. You decide what you do next, the ball is real and goes where your foot sends it. Power 20 is a short pass, 45 a normal shot, 90 very hard. lift 0 rolls, 30 flies."""


def _call(ask, system, text, schema, c, **options):
    image = c.get("image")
    content = [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": text}] if image else text
    return ask(system, content, schema, **options)


def act(kind, c, voice, ask, said):
    if kind == "hear":
        # The host speaks. One answer says whether it was an order and already contains the first steps.
        doing, free = _text(c, "doing", 120), bool(c.get("free"))
        text = (scene(c) + ("\nYou are busy with: " + doing if doing else "\nYou are free right now.") + ("\nEarlier with your host:\n" + _rows(c, "history", 8, 240) if c.get("history") else "") +
                "\n\nYour host " + ("tells only you, nobody else reads it" if c.get("private") else "says to " + (_text(c, "to", 80) or "you")) + ": \"" + _text(c, "text", 900) + "\"\n\n" +
                ("Your host asks this time and does not order. You are free to say yes or no, and no is a good answer when you do not feel like it. Then say why.\nkind: yes when your host wants you to do something and you want to do it. no when you do not want to. talk when it is a question or a chat. stop when you should only stop or wait.\n" if free else
                 "kind: order when your host wants you to do something, then you do it. stop when you should only stop, wait or leave it. talk when it is a question or a chat, also when your host only wants to know whether you would like something.\n") +
                "reply: what you say back, short and natural. For something you will do just confirm it in a few words. Never claim that something is already done. Answer questions truthfully from what you know here, and say it when you do not know.\n"
                "task: when you do it, the complete task in your own words with every detail, name and number, otherwise empty.\n"
                "when: now. after when it is clearly meant for after what you are doing, or when it needs the thing that you are making right now and that is not finished yet.\n"
                "steps: when you do it, the first steps, and only what the task needs, for talk usually none or a small gesture. finished: true when nothing is left to do for it after these steps, false when you still have to tell something that you only learn on the way.\n"
                "remember: one line for your notebook when your host told you something that matters later, such as a name, a rule or a wish, otherwise empty.")
        r = _call(ask, voice + "\n" + RULES + "\nYour host is called You in the lists. When the host says me or here, that is You." + ("" if free else " What your host orders always comes first, and you always do it."), text,
                  obj(kind=one(["yes", "no", "talk", "stop"] if free else ["order", "talk", "stop"]), reply=words(320), task=words(260), when=one(["now", "after"]), steps=some(steps_schema(c), 0, 6), finished={"type": "boolean"}, remember=words(120)), c, temperature=.6 if free else .35, tokens=1100)
        # An order starts at once. It only waits when the host said so.
        if not free and not re.search(r"\b(?:after|afterwards|then|later|next|once|when|finish\w*|done|until|before)\b", str(c.get("text") or ""), re.I):
            r["when"] = "now"
        # Whoever asks to be told about it gets an answer after it happened.
        if re.search(r"\b(?:tell|describe|report|let me know|say)\b", str(c.get("text") or ""), re.I) and any(q.get("do") in ("start", "examine", "eat") for q in r["steps"]):
            r["finished"] = False
        return {"kind": {"yes": "order"}.get(r["kind"], r["kind"]), "reply": said(r["reply"]), "task": tidy(r["task"], 260), "when": r["when"], "steps": _steps(r, said), "finished": bool(r["finished"]), "remember": speech(r["remember"], 120)}
    if kind == "act":
        order, turn, limit = bool(c.get("must")), c.get("turn", 0), c.get("limit", 14)
        text = (scene(c) + "\n\n" + (ORDER + "\nThe order: " if order else "You are doing this because you want to: " if not c.get("from") else c["from"] + " asked you for this and you agreed: ") + _text(c, "task", 300) +
                "\n\nDone so far:\n" + (_rows(c, "done", 16, 220) or "Nothing yet.") +
                "\n\nthink: in a few words, what is still missing. steps: the next one to five steps. "
                "then: keep going when there is more to do or you need to see the result first, finished when all of it will be done after these steps" + (", cannot only when you really tried and it is impossible here." if order else ", or stop when you no longer feel like it.") +
                (" You have been at it for a while, bring it to an end." if turn >= limit - 3 else ""))
        r = _call(ask, voice + "\n" + RULES, text, obj(think=words(150), steps=some(steps_schema(c), 0 if turn else 1, 5), then=one(["keep going", "finished", "cannot" if order else "stop"])), c, temperature=.45 if order else .8, tokens=800)
        return {"think": speech(r["think"], 150), "steps": _steps(r, said), "then": r["then"]}
    if kind == "choose":
        return _choose(c, voice, ask, said)
    if kind == "chapter":
        # The oldest pages of a long life become a memory. Its owner decides what stays.
        r = _call(ask, voice, "Your memory gets too long. Everything in your life so far up to the line \"" + _text(c, "until", 160) + "\" will be forgotten word by word. Write down what of it, and of what you remember from even earlier, should stay with you: people, promises, feelings, what you made and where, what you learned, what your host wants. "
                  "past: first person, plain and concrete, at most 25 sentences.", obj(past=words(4200)), c, temperature=.5, tokens=1300, timeout=110)
        return {"past": tidy(r["past"], 4200)}
    if kind == "code":
        first = not c.get("turn")
        text = (scene(c) + "\n\nYou sit at the computer." + (" " + ORDER + "\nThe order: " if c.get("must") else " You want to: ") + (_text(c, "subject", 300) or "try something, whatever you like") +
                ("\nFiles on it: " + _text(c, "files", 400) if c.get("files") else "\nThere are no files yet.") + ("\nChips outside you can program: " + ", ".join(names_(c, "chips")) if c.get("chips") else "") +
                ("\n\nYour program" + (" “" + _text(c, "file", 40) + "”" if c.get("file") else "") + " right now:\n" + str(c["program"])[:4200] if c.get("program") else "") +
                "\n\nWhat the computer showed so far, the last run at the end:\n" + ("\n".join(str(r)[:2600] for r in (c.get("done") or [])[-4:]) or "Nothing yet, the screen is empty.") +
                "\n\nthink: what you see on the screen and what you do next, honestly, in a few words. do: run (runs the program and shows the result), build it (runs it and lets the flying printer build the design outside), put it on the chip, save it, open a file, leave (you are finished, or have had enough). "
                "program: the complete program, or empty to keep the one that is there. name: the name of the file or of the building. chip: which chip, only for a chip. say: something out loud, or empty." +
                ("" if first else " When there was an error, repair it. When the result is right, use it or leave.") + (" Come to an end now." if c.get("turn", 0) >= c.get("limit", 14) - 3 else ""))
        chips = names_(c, "chips")
        does = ["run", "build it"] + (["put it on the chip"] if chips else []) + ["save it"] + (["open a file"] if c.get("files") else []) + ["leave"]
        r = _call(ask, voice + "\n" + CODE, text, obj(think=words(200), do=one(does), program=words(6000), name=words(36), chip=one(chips or ["none"]), say=words(150)), c, temperature=.45, tokens=2600, timeout=150)
        return {"think": speech(r["think"], 200), "do": r["do"], "program": str(r["program"])[:6000], "name": name(r["name"]), "chip": r["chip"], "say": said(r["say"])}
    if kind == "cook":
        there = names_(c, "pantry")
        text = (scene(c) + "\n\nYou are in the kitchen" + (". " + ORDER + "\nThe order: " if c.get("must") else " and want to cook: ") + (_text(c, "subject", 200) or "something you feel like") + "\nThere is: " + _text(c, "stock", 300) +
                ("\nWhat you cooked here before:\n" + _rows(c, "done", 8) if c.get("done") else "") + "\n\nthink: what you want to make, in a few words. put: one to six things for the pot, a name twice for two of it. seconds: how long it cooks. dish: your name for it. then: eat it yourself, or take it along for somebody. say: something out loud, or empty.")
        r = _call(ask, voice + "\n" + COOK, text, obj(think=words(120), put=some(one(there), 1, 6), seconds=number(5, 120), dish=words(30), then=one(["eat it", "take it along"]), say=words(140)), c, temperature=.8, tokens=220)
        return {"think": speech(r["think"], 120), "put": r["put"], "seconds": r["seconds"], "dish": name(r["dish"]), "then": r["then"], "say": said(r["say"])}
    if kind == "sky":
        up, land = [tidy(t, 40) for t in c.get("up") or []], [tidy(t, 40) for t in c.get("land") or []]
        text = (scene(c) + "\n\nYou stand at the telescope" + (". " + ORDER + "\nThe order: " if c.get("must") else ". ") + (_text(c, "subject", 160) or "You can look at whatever you like.") + "\n" + _text(c, "sky", 400) +
                ("\nThe picture is what you see through it right now." if c.get("image") else "") + "\nWhat you saw so far:\n" + (_rows(c, "done", 8, 700) or "Nothing yet, you have not looked.") +
                "\n\nWhat you can point it at: " + (", ".join(tidy(t, 60) for t in c.get("where_up") or up) or "nothing by name in the sky right now") + ". On the ground: " + ", ".join(land[:20]) + ". Or choose own direction with direction and height in degrees.\n"
                "think: what you notice and what you wonder about, honestly. look: where you point it now. zoom. then: look when you want to see that, or leave when you have seen enough." + (" say: something out loud about what you really saw, or empty." if c.get("turn") else ""))
        r = _call(ask, voice + "\n" + SKY, text, obj(think=words(200), look=one(list(dict.fromkeys(up + land + ["own direction"]))), direction=number(0, 359), height=number(0, 90), zoom=one(list(ZOOM)), then=one(["look", "leave"] if c.get("turn") else ["look"]), **({"say": words(170)} if c.get("turn") else {})), c, temperature=.7, tokens=260)
        return {"think": speech(r["think"], 200), "look": r["look"], "az": r["direction"], "alt": r["height"], "fov": ZOOM[r["zoom"]], "then": r["then"], "say": said(r.get("say") or "")}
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
        kinds, wide, deep = [tidy(k, 14) for k in c["kinds"]], int(c.get("w") or 24), int(c.get("d") or 24)
        side = max(wide, deep) - 1
        corner, spot = some(number(0, max(side, 39)), 3, 3), some({"type": "number"}, 3, 3)
        late, big = c.get("turn", 0) >= c.get("limit", 14) - 3, bool(c.get("roomy"))
        text = ((ORDER + "\nThe order: " if c.get("must") else "You want to build: ") + (_text(c, "subject", 300) or "whatever you like, decide now") + ("\n" + _text(c, "with", 200) if c.get("with") else "") +
                ("\nThe picture is what you see of it right now." if c.get("image") else "") +
                "\nWhat happened so far:\n" + (_rows(c, "done", 16, 300) or "Nothing yet.") + f"\n\nThe site is {wide} wide (x 0 to {wide - 1}), {deep} deep (z 0 to {deep - 1}) and 39 high. Layer by layer from the ground, a dot is empty:\n" + (str(c.get("view") or "")[:9000 if big else 5200] or "Empty.") +
                ("\n" + _text(c, "shapes", 1600) if c.get("shapes") else "") + ("\n" + _text(c, "power", 400) if c.get("power") else "") +
                "\n\nsee: what stands there and what it needs next, honestly, in a few words. place: up to 10 placements. shapes: up to 8 free shapes. program: a Python program instead, or empty. remove: up to 3 areas to take away. unshape: numbers of shapes to take away, like f12. press: one lever, button or door to try now [x,y,z], or an empty list. "
                "then: keep going, finished when it stands and works, or give up. title: your own name for it once it is finished, otherwise empty. say: something out loud, or empty." + (" Finish it soon." if late else ""))
        shape = obj(part=words(24), shape=one(SHAPES), at=spot, size=spot, turn=number(-180, 180), tilt=number(-180, 180), roll=number(-180, 180), color=one(SHADES), material=one(MATERIALS))
        r = _call(ask, voice + "\n" + SITE.format(blocks=", ".join(tidy(k, 14) for k in c["plain"])), text,
                  obj(see=words(160), place=some(obj(part=words(24), kind=one(kinds), **{"from": corner, "to": corner}, facing=one(FACING), data=number(0, 40), hollow={"type": "boolean"}), 0, 10), shapes=some(shape, 0, 8), program=words(5000 if big else 1200), remove=some(obj(**{"from": corner, "to": corner}), 0, 3), unshape=some(words(6), 0, 6),
                      press=some(number(0, max(side, 39)), 0, 3), then=one(["keep going", "finished", "give up"]), title=words(40), say=words(150)), c, temperature=.5, tokens=2600 if big else 1100, timeout=150)
        return {"see": speech(r["see"], 160), "place": [{**p, "part": tidy(p["part"], 24)} for p in r["place"]], "shapes": [{**f, "part": tidy(f["part"], 24)} for f in r["shapes"] if len(f["at"]) == 3 and len(f["size"]) == 3], "program": str(r["program"])[:5000], "remove": r["remove"],
                "unshape": [tidy(u, 6) for u in r["unshape"]], "press": r["press"] if len(r["press"]) == 3 else [], "then": r["then"], "title": name(r["title"]), "say": said(r["say"])}
    if kind == "invent":
        part = obj(name=words(18), shape=one(PIECES), at=some(number(0, 10), 3, 3), size=some(number(1, 10), 3, 3), tilt=some(number(-180, 180), 3, 3),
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
        text = "You play football. You are " + _text(c, "side", 20) + " and score in the " + _text(c, "goal", 10) + " goal.\n" + _text(c, "where", 700) + "\nWhat you did so far:\n" + (_rows(c, "done", 8) or "Nothing yet.") + "\n\nmove: what you do now. say: a short shout, or empty. then: keep playing, or finished when you have had enough."
        r = _call(ask, voice + "\n" + PLAY, text, obj(move={"anyOf": options}, say=words(70), then=one(["keep playing", "finished"])), c, temperature=.7, tokens=110)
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


def names_(c, key):
    return list(dict.fromkeys(tidy(t, 40) for t in c.get(key) or []))[:60]


def _choose(c, voice, ask, said):
    """Free time. Everything that is possible right now is open, also nothing, and so are own words."""
    options, people = [tidy(k, 90) for k in c["options"]][:60], [p for p in names_(c, "people") if p != "You"]
    wishes = [int(w) for w in c.get("wishIds") or []][:4]
    text = (scene(c) + ("\nThe picture is what your own eyes see right now." if c.get("image") else "") + ("\nNot possible right now: " + _text(c, "taken", 300) if c.get("taken") else "") +
            "\n\nThis time is yours. Nobody expects anything, and nobody chooses for you. Look at what is around you, at your life so far and into yourself.\n"
            "thought: what you really think right now, private, one or two sentences. Be honest and concrete, and do not repeat your last one.\n"
            "feeling: how you feel, in one to four words of your own.\n"
            "goal: something you want over a longer time. Keep it word for word, change it, or leave it empty.\n"
            "do: what you do now. Copy one: " + "; ".join(options) + ".\n"
            "own steps is anything else your body can do, described in idea. nothing means you stay as you are, for the time in minutes.\n"
            "idea: what exactly, in your own words, with every detail you already have in mind. Something you have not done before is more interesting than the same again.\n"
            "with: who joins you, or alone. minutes: for nothing or a pause, 0 to 30.\n" +
            ("wish: answer one wish of the viewers if you like, 0 for none. accept: true to do it now, instead of do, false to turn it down.\n" if wishes else "") +
            ("" if c.get("quiet") else "say: what you say out loud now, to somebody or to yourself, or empty."))
    fields = {"thought": words(260), "feeling": words(40), "goal": words(160), "do": one(options), "idea": words(260), "with": one(["alone"] + people), "minutes": number(0, 30), **({"wish": {"type": "integer", "enum": [0] + wishes}, "accept": {"type": "boolean"}} if wishes else {}), "say": words(200)}
    if c.get("quiet"):
        fields.pop("say")
    r = _call(ask, voice + "\nYou may do whatever you like in your free time, also nothing.", text, obj(**fields), c, temperature=.95, tokens=420)
    return {"thought": speech(r["thought"], 260), "feeling": tidy(r["feeling"], 40), "goal": tidy(r["goal"], 160), "do": r["do"], "idea": tidy(r["idea"], 260), "with": None if r["with"] == "alone" else r["with"], "minutes": r["minutes"], "wish": r.get("wish") or 0, "accept": bool(r.get("accept")), "say": said(r.get("say"))}


KINDS = ("hear", "act", "asked", "site", "invent", "play", "memo", "condense", "choose", "chapter", "code", "cook", "sky")
