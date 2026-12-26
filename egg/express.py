"""Face, eyes, hands and tone, written by a resident inside its own words.

    [left brow up] Really? [look at Mia, lips pressed 2s] I do not think so.

What stands in square brackets is what the body does, from the next word on. Nothing is guessed from the
words themselves: without brackets the face stays calm. The result is a checked list of cues for express.js."""
import re

RULES = """Choose your own expression or none. Only breathing, blinking and lip sync happen by themselves. Optional cues in square brackets precede the word they start on. Brackets alone are silent. Example: "[left brow up] Really? [look at Mia, lips pressed 2s] I wonder."
Face: brows up, inner brows up, brows down, eyes wide, squint, eyes closed, wink, smile, grin, mouth corners down, lips pressed, pout, jaw open, nose wrinkled, cheeks puffed, tongue out, bite lip, laugh, yawn, or any other muscle in plain words.
Head, eyes and upper body: nod, shake head, turn left, tilt right, chin up, chin down, look at a name, look up, look down, look away, lean forward, lean back.
Hands: right hand, left hand or both hands, where (chest, chin, cheek, heart, head, hip, out, up, forward, crossed), the palm (up, down, in, out) and the fingers (open, relaxed, fist, point, thumb up, peace, pinch). Or point at a name.
Voice: quieter, louder, slower, faster, higher, lower, pause. Breath: deep breath, hold breath.
Add slightly, strongly or a number from 0 to 1 for how much, left or right for one side, 2s for how long, keep to hold it until you change it. relax lets go of everything."""

# A clipped answer can end in a cue. Its words still belong to the body.
SPOKEN = re.compile(r"\[([^\[\]]*)(?:\]|(?=\[)|\Z)")
# Every movement is made of muscles. The names on the right are those of express.js.
FACE = {
    "inner brows up": {"inner brows up": 1}, "brows up": {"brows up": 1}, "brows down": {"brows down": 1}, "brow up": {"brows up": 1}, "brow down": {"brows down": 1},
    "eyes wide": {"eyes wide": 1}, "eye wide": {"eyes wide": 1}, "squint": {"squint": 1}, "eyes closed": {"eyes closed": 1}, "eye closed": {"eyes closed": 1},
    "wink": {"eyes closed": 1, "cheeks up": .35}, "blink": {"eyes closed": 1}, "cheeks up": {"cheeks up": 1}, "cheek up": {"cheeks up": 1},
    "smile": {"mouth corners up": 1, "cheeks up": .4}, "grin": {"mouth corners up": 1, "cheeks up": .6, "upper lip up": .35, "mouth stretched": .3},
    "smirk": {"mouth corners up": 1}, "mouth corners up": {"mouth corners up": 1}, "mouth corner up": {"mouth corners up": 1},
    "mouth corners down": {"mouth corners down": 1}, "mouth corner down": {"mouth corners down": 1}, "frown": {"brows down": .9, "mouth corners down": .5},
    "lips pressed": {"lips pressed": 1}, "lips pushed out": {"lips pushed out": 1}, "pout": {"lips pushed out": .8, "lower lip raised": .6, "mouth corners down": .3}, "kiss": {"lips pushed out": .7},
    "lips rounded": {"lips rounded": 1}, "jaw open": {"jaw open": .8}, "mouth open": {"jaw open": .6}, "jaw left": {"jaw left": 1}, "jaw right": {"jaw right": 1}, "jaw forward": {"jaw forward": 1},
    "jaw tight": {"lips pressed": .5, "jaw forward": .2}, "nose wrinkled": {"nose wrinkled": 1}, "sneer": {"nose wrinkled": .7, "upper lip up": .6}, "upper lip up": {"upper lip up": 1},
    "lower lip down": {"lower lip down": 1}, "cheeks puffed": {"cheeks puffed": 1}, "tongue out": {"tongue out": 1, "jaw open": .35}, "bite lip": {"lower lip rolled in": .9}, "dimples": {"dimples": 1},
    "lips rolled in": {"upper lip rolled in": .8, "lower lip rolled in": .8}, "mouth stretched": {"mouth stretched": 1}, "mouth left": {"mouth left": 1}, "mouth right": {"mouth right": 1},
    "laugh": {"mouth corners up": .9, "cheeks up": .7, "jaw open": .45, "squint": .45, "upper lip up": .3}, "yawn": {"jaw open": 1, "eyes closed": .8, "brows up": .4},
}
PAIRED = {"brows up": "brow up", "brows down": "brow down", "eyes wide": "eye wide", "squint": "squint", "eyes closed": "eye closed", "cheeks up": "cheek up", "mouth corners up": "mouth corner up",
          "mouth corners down": "mouth corner down", "lips pressed": "lips pressed", "nose wrinkled": "nose wrinkled", "mouth stretched": "mouth stretched", "dimples": "dimple", "upper lip up": "upper lip up", "lower lip down": "lower lip down"}
# How a body says the same thing in other words.
SAME = [(r"\beye ?brow", "brow"), (r"\bmouth corners? lifted\b|\blips? curl(?:ed)? up\b|\bcorners? of (?:the |your |my )?mouth up\b", "mouth corners up"), (r"\bcorners? of (?:the |your |my )?mouth down\b", "mouth corners down"),
        (r"\b(?:raise[sd]?|lift(?:s|ed)?|arch(?:es|ed)?) (?:an? |one |the |my |your |both )?((?:left |right |inner )?(?:brows?|cheeks?))\b", r"\1 up"), (r"\b(?:lower(?:s|ed)?|furrow(?:s|ed)?|knit) (?:the |my |your )?(brows?)\b", r"\1 down"),
        (r"\bfurrowed brows?\b|\bbrows? (?:furrowed|knit|together)\b", "brows down"), (r"\bbrows? (?:raised|lifted|arched)\b", "brows up"), (r"\braised brows?\b", "brows up"),
        (r"\b(?:widen(?:s|ed)?) (?:the |my |your )?eyes\b|\bwide eyes\b|\beyes widen(?:ed)?\b", "eyes wide"), (r"\b(?:close[sd]?|shut)s? (?:the |my |your |both )?eyes\b|\beyes shut\b", "eyes closed"),
        (r"\b(?:narrow(?:s|ed)?) (?:the |my |your )?eyes\b|\beyes narrow(?:ed)?\b|\bsquint(?:s|ing|ed)?\b", "squint"), (r"\bsmil(?:es|ing|ed)\b", "smile"), (r"\bgrin(?:s|ning|ned)\b", "grin"), (r"\bsmirk(?:s|ing|ed)\b", "smirk"),
        (r"\blaugh(?:s|ing|ed)\b|\bchuckles?\b|\bgiggles?\b", "laugh"), (r"\bfrown(?:s|ing|ed)\b", "frown"), (r"\bwink(?:s|ing|ed)\b", "wink"), (r"\bpout(?:s|ing|ed)\b", "pout"), (r"\byawn(?:s|ing|ed)\b", "yawn"),
        (r"\b(?:press|presses|purse|purses|pursed) (?:the |my |your )?lips\b|\blips tight\b", "lips pressed"), (r"\bwrinkles? (?:the |my |your )?nose\b", "nose wrinkled"), (r"\bpuffs? (?:out )?(?:the |my |your )?cheeks\b", "cheeks puffed"),
        (r"\b(?:sticks? (?:the |my |your )?)tongue out\b|\btongue\b(?! out)", "tongue out"), (r"\bbit(?:es|ing) (?:the |my |your )?(?:lower )?lip\b|\bbite (?:the |my |your )?(?:lower )?lip\b", "bite lip"), (r"\bjaw (?:drops?|dropped)\b|\bdrops? (?:the |my |your )?jaw\b|\bopen mouth\b", "jaw open"),
        (r"\bnod(?:s|ding|ded)\b", "nod"), (r"\bshak(?:es|ing) (?:the |my |your )?head\b|\bshake (?:the |my |your )head\b|\bhead ?shake\b", "shake head"), (r"\bshrug(?:s|ging|ged)\b", "shrug"),
        (r"\b(?:looks|looking|gaze[sd]?|glance[sd]?|stares?|staring)\b", "look"), (r"\btilt(?:s|ing|ed)? (?:the |my |your )?head\b|\bhead (?:is )?tilt(?:ed|s|ing)?\b", "tilt"), (r"\b(?:turn(?:s|ing|ed)?|fac(?:e|es|ing)|head) (?:to|toward|towards) (?!the (?:left|right)\b|left\b|right\b)", "look at "), (r"\bturn(?:s|ing|ed)? (?:the |my |your )?head\b", "turn"),
        (r"\bshakes?\b(?! head| hands?)", "shake head"), (r"\b(?:cross(?:es|ed|ing)?|fold(?:s|ed|ing)?) (?:the |my |your )?arms\b|\barms (?:are )?(?:crossed|folded)\b", "hands crossed"), (r"\blean(?:s|ing|ed)\b", "lean"),
        (r"\b(?:scratch(?:es|ing)?|rubs?|strokes?) (?:the |my |your )?(chin|head|cheek|ear)\b", r"right hand \1"), (r"\b(?:covers?|covering) (?:the |my |your )?(mouth|eyes)\b", r"right hand \1"),
        (r"\bhead (?:up|back)\b", "chin up"), (r"\bhead (?:down|bowed|low)\b", "chin down"), (r"\bpalms (up|down|in|out|forward)\b", r"palm \1"), (r"\b(?:quiet|quietly|softer|softly|soft voice|whisper(?:s|ing|ed)?)\b", "quieter"),
        (r"\b(?:loud|loudly|shout(?:s|ing)?)\b", "louder"), (r"\b(?:slow|slowly)\b(?! nod| blink)", "slower"), (r"\b(?:fast|quick|quickly)\b", "faster"), (r"\b(?:deep breath|breathes? in|sigh(?:s|ing|ed)?|inhales?)\b", "deep breath")]
LOTS, LITTLE = r"\b(?:strongly|strong|very|big|wide|widely|broad|broadly|hard|fully|full|tight|tightly|really)\b", r"\b(?:slightly|slight|a bit|a little|little|small|soft|gentle|gently|barely|faint|faintly|half|tiny|light|lightly)\b"
# Where a right hand goes, in metres from the middle of the chest: right, up, forward. A left hand mirrors it.
SPOTS = {"chest": (.1, -.02, .26), "heart": (-.05, .02, .15), "chin": (.04, .22, .16), "cheek": (.1, .28, .13), "mouth": (.03, .27, .17), "head": (.13, .42, .06), "forehead": (.06, .4, .15), "ear": (.15, .32, .05), "hip": (.25, -.36, .08), "belly": (.04, -.22, .2),
         "out": (.42, -.05, .3), "side": (.5, -.05, .12), "up": (.26, .4, .24), "forward": (.14, .02, .5), "down": (.24, -.42, .1), "together": (.03, -.05, .28), "crossed": (-.13, -.04, .22), "eyes": (.04, .33, .14)}
INWARD = {"heart": "back", "chin": "back", "cheek": "in", "mouth": "back", "head": "down", "forehead": "down", "ear": "in", "hip": "in", "belly": "back", "chest": "in", "together": "in", "out": "up", "side": "forward", "up": "forward", "forward": "down", "down": "in", "crossed": "back", "eyes": "back"}
FINGERS = {"thumb up": (0, 1, 1, 1, 1), "thumbs up": (0, 1, 1, 1, 1), "peace": (.8, 0, 0, 1, 1), "point": (.7, 0, 1, 1, 1), "pointing": (.7, 0, 1, 1, 1), "finger": (.7, 0, 1, 1, 1), "fist": (.8, 1, 1, 1, 1), "pinch": (.45, .5, .3, .25, .2),
           "ok": (.45, .5, .1, .08, .05), "open": (0, 0, 0, 0, 0), "spread": (0, 0, 0, 0, 0), "flat": (.1, 0, 0, 0, 0), "relaxed": (.25, .3, .35, .4, .45)}
QUICK = {"wink": .28, "blink": .18}


def _words(text):
    return sum(any(ch.isalnum() for ch in span) for span in text.split())


class Line(str):
    """What is really said, with what the body does meanwhile."""
    express, tone, unknown = (), (), ()


def distinct_cues(text):
    """Collapse adjacent repeats before counting brackets or scheduling movements."""
    previous, end = None, 0

    def keep(match):
        nonlocal previous, end
        key = " ".join(match.group(1).casefold().split())
        repeated = key == previous and not text[end:match.start()].strip()
        previous, end = key, match.end()
        return "" if repeated else match.group()

    return SPOKEN.sub(keep, text)


def read(text):
    """Splits a line into the spoken words and the cues. Brackets nobody understands are reported, not guessed."""
    text, spoken, cues, tone, unknown, last, wait, before = str(text or ""), "", [], [], [], 0, 0, None
    if "[" not in text:
        return Line(text)
    text = distinct_cues(text)
    total = _words(SPOKEN.sub(" ", text))
    for m in SPOKEN.finditer(text):
        spoken += text[last:m.start()] + " "
        last = m.end()
        count = _words(spoken)
        rest = max(0, total - count)
        # After the last word there is nothing to wait for but its end.
        # Brackets in a row happen one after the other, like they are read.
        wait = 0 if before != count else wait
        end = .4 if count and count >= total else 0
        inner = m.group(1)[:200]
        _cue(inner, "start" if not count else min(count + 1, total), rest, cues, tone, unknown, round(end + wait, 2))
        own = re.search(r"(\d+(?:\.\d+)?) ?s(?:ec|econds?)?\b", inner)
        wait, before = wait + (min(6, float(own.group(1))) if own else 1.1), count
    line = Line(re.sub(r"\s+([,.!?;:])", r"\1", re.sub(r"\s+", " ", spoken + text[last:])).strip())
    line.express, line.tone, line.unknown = cues[:8], tone[:6], unknown[:4]
    return line


def _cue(inner, at, rest, cues, tone, unknown, after=0):
    # A movement without its own time relaxes a moment after the words it belongs to.
    usual = round(min(12, max(2.2, rest * .36 + 1.2)), 1)
    extra, groups, looked = [], {}, False
    whole = bool(re.search(r",\s*(?:keep|hold)(?: it)?\s*$", inner))
    inner = re.sub(r",\s*(?:keep|hold)(?: it)?\s*$", "", inner)
    # A time on its own belongs to the movement before it.
    inner, began = re.sub(r"[,;]\s*(?:for )?(\d+(?:\.\d+)?) ?(s|sec|secs|seconds?)\b", r" \1\2", inner), after
    for part in re.split(r"([,;+&]|\band\b|\bthen\b|\bwhile\b|\bwith\b(?! palm))", inner):
        if part.strip().lower() == "then":
            after = round(after + .8, 2)
            continue
        if re.fullmatch(r"\s*(?:[,;+&]|and|while|with)\s*", part, re.I):
            continue
        t = " " + re.sub(r"[^\w\s.'%°-]", " ", part.lower()).strip() + " "
        if not t.strip():
            continue
        # "look left, then right" goes on looking.
        if looked and re.fullmatch(r"\s*(?:to the )?(?:left|right|up|down|away|back)\s*", t):
            t = " look" + t
        for pattern, word in SAME:
            t = re.sub(pattern, word, t)
        looked = " look " in t
        time = re.search(r"(\d+(?:\.\d+)?) ?(?:s|sec|secs|seconds?)\b", t)
        t = t.replace(time.group(0), " ") if time else t
        keep = whole or bool(re.search(r"\bkeep\b|\bhold\b(?! breath)|\bstay\b", t))
        turn = re.search(r"(\d+(?:\.\d+)?) ?(?:°|deg(?:rees)?\b)", t)
        t = t.replace(turn.group(0), " ") if turn else t
        much = re.search(r"(?<![\w.])(\d*\.\d+|[01]|\d+ ?%)(?![\w.])", t)
        amount = None
        if much:
            amount = float(much.group(1).rstrip("% ")) / (100 if "%" in much.group(1) else 1)
            t = t.replace(much.group(0), " ")
        elif re.search(LOTS, t):
            amount = 1
        elif re.search(LITTLE, t):
            amount = .35
        level = max(0.0, min(1.0, .65 if amount is None else amount))
        side = "left" if re.search(r"\bleft\b", t) else "right" if re.search(r"\bright\b", t) else ""
        t = re.sub(r"\s+", " ", t)
        seconds = min(30.0, float(time.group(1))) if time else None
        if re.search(r"\b(?:not|no|without|never|don t|don't)\b", t):
            unknown.append(part.strip()[:40])
            continue
        cue = {"at": at, "moves": [], "look": [], "right": [], "left": []}
        before = len(extra)
        done = _part(t, side, level, amount, turn and min(75.0, float(turn.group(1))), at, seconds, keep, cue, extra, tone)
        if not done:
            unknown.append(part.strip()[:40])
            continue
        # Movements of the same length are one cue.
        length = 0 if keep else seconds or (done if isinstance(done, float) else usual)
        group = groups.setdefault((length, after), {**cue, "seconds": length, "moves": [], **({"after": after} if after else {})})
        group["moves"] = (group["moves"] + cue["moves"])[:12]
        for slot in ("look", "right", "left"):
            group[slot] = cue[slot] or group[slot]
        for row in extra[before:]:
            if after:
                row["after"] = round(row.get("after", 0) + after, 2)
    cues.extend([g for g in groups.values() if g["moves"] or g["look"] or g["right"] or g["left"]] + extra)


def _name(text):
    return re.sub(r"\s+", " ", re.sub(LITTLE + "|" + LOTS + r"|\b(?:again|now|directly|briefly|for)\b", " ", text)).strip()[:40]


def span_of(degrees, usual):
    return round(min(40.0, degrees if degrees is not None else usual), 1)


def _part(t, side, level, amount, degrees, at, seconds, keep, cue, extra, tone):
    has = lambda pattern: re.search(r"\b(?:" + pattern + r")\b", t)
    if has("relax|neutral|let go|calm face|release") and not has("hand|hands|fingers"):
        extra.append({"at": at, "seconds": 0, "moves": [{"part": "relax", "amount": 0}], "look": ["release"], "right": ["release"], "left": ["release"]})
        return True
    if has("hold breath|holds breath"):
        cue["moves"].append({"part": "breath", "amount": 0})
        return float(seconds or 4)
    if has("deep breath"):
        cue["moves"] += [{"part": "nod", "amount": 5}, {"part": "jaw open", "amount": .12}]
        return 1.4
    # Hands
    if has("hand|hands|arm|arms|palm|finger|fingers|fist|fists|thumbs?|shrug|points?|pointing"):
        aim = re.search(r"\bpoint(?:s|ing)?\b.*?\b(?:at|to|toward|towards) (?:the |my |your )?(.+?) *$", t)
        if aim:
            cue[side or "right"] = [{"point": _name(aim.group(1))}]
        else:
            _hand(t, side, cue)
        return True
    if has("lean|bow|bend"):
        size = span_of(degrees, 8 + 16 * level)
        cue["moves"].append({"part": "bend", "amount": size * (-1 if side == "left" else 1)} if side and not has("forward|back|toward|towards|in") else {"part": "lean", "amount": round(size * .7, 1) if has("back|away") else -size})
        toward = re.search(r"\b(?:to|toward|towards|over to) (?:the |my |your )?(.+?) *$", t)
        if toward:
            cue["look"] = [{"at": _name(toward.group(1))}]
        return True
    # Head and eyes
    span = degrees
    if has("nod") or has("shake head"):
        axis, size = ("nod", -(span or 13 * (.6 + level * .6))) if has("nod") else ("turn", span or 17 * (.6 + level * .6))
        # Down and up again, or left and right. A longer time makes a slower one.
        beat = max(.16, min(.6, (seconds or 1.0) / (4 if axis == "nod" else 5)))
        extra += [{"at": at, "after": round(i * beat * 1.15, 2), "seconds": round(beat, 2), "moves": [{"part": axis, "amount": round(v, 1)}], "look": [], "right": [], "left": []}
                  for i, v in enumerate((size, -size * .25, size * .8) if axis == "nod" else (-size, size, -size * .8, size * .5))]
        return True
    if has("chin up|chin down"):
        cue["moves"].append({"part": "nod", "amount": round((span or 8 + 14 * level) * (1 if has("chin up") else -1), 1)})
        return True
    if has("tilt"):
        cue["moves"].append({"part": "tilt", "amount": round((span or 6 + 12 * level) * (-1 if side == "left" else 1), 1)})
        return True
    if has("turn|turns") and not has("look"):
        cue["moves"].append({"part": "turn", "amount": round((span or 14 + 26 * level) * (-1 if side == "left" else 1), 1)})
        return True
    if has("look|eyes on|eye contact") or has("eyes up|eyes down|eyes left|eyes right"):
        name = re.search(r"\b(?:look (?:back )?(?:at|to|toward|towards|into)|eyes on|eye contact with) (?:the |my |your )?(.+?) *$", t)
        if name and name.group(1).strip() not in ("up", "down", "left", "right", "away"):
            cue["look"] = [{"at": _name(name.group(1))}]
        elif has("away"):
            cue["look"] = [{"turn": -.6 if side == "left" else .6, "pitch": -.12}]
        elif has("around"):
            extra += [{"at": at, "after": i * .8, "seconds": .8, "moves": [], "look": [{"turn": v, "pitch": 0}], "right": [], "left": []} for i, v in enumerate((-.7, .7))]
        elif has("up"):
            cue["look"] = [{"turn": 0, "pitch": .2 + .4 * level}]
        elif has("down"):
            cue["look"] = [{"turn": 0, "pitch": -.25 - .4 * level}]
        elif side:
            cue["look"] = [{"turn": (-1 if side == "left" else 1) * (.25 + .5 * level), "pitch": 0}]
        else:
            return False
        return True
    # The face: the longest name that fits, then its muscles
    name = max((k for k in FACE if re.search(r"\b" + k.replace(" ", r"(?: \w+)? ") + r"\b", re.sub(r"\b(?:left|right) ", "", t))), key=len, default="")
    if not name:
        # The voice
        if len(t.split()) > 4:
            return False
        for word, row in (("quieter", {"volume": 45 if level < 1 else 25}), ("louder", {"volume": 100}), ("slower", {"rate": -3 if level < 1 else -5}), ("faster", {"rate": 3 if level < 1 else 5}), ("higher", {"pitch": 4}), ("lower voice|deeper", {"pitch": -4})):
            if has(word):
                tone.append(row)
                return True
        if t.strip() == "lower":
            tone.append({"pitch": -4})
            return True
        if has("pause"):
            tone.append({"at": 1 if at == "start" else at, "ms": int(max(50, min(2000, (seconds or .6) * 1000)))})
            return True
        return False
    if name in ("smirk", "wink") and not side:
        side = "right"
    if name in QUICK or name in ("tongue out", "yawn", "eyes closed"):
        level = 1 if amount is None else level
    target = re.search(r"\bat (?:the |my |your )?(\w[\w ]*?) *$", t)
    if target:
        cue["look"] = [{"at": _name(target.group(1))}]
    for muscle, share in FACE[name].items():
        part = side + " " + PAIRED[muscle] if side and muscle in PAIRED else muscle
        cue["moves"].append({"part": part, "amount": round(level * share, 2)})
    if name in QUICK and not seconds and not keep:
        # A wink must not end a smile that stands in the same brackets.
        quick, cue["moves"] = cue["moves"][-len(FACE[name]):], cue["moves"][:-len(FACE[name])]
        extra.append({"at": at, "seconds": QUICK[name], "moves": quick, "look": [], "right": [], "left": []})
    return True


def _hand(t, side, cue):
    if re.search(r"\b(?:relax|down|release|rest|drop|lower)\b", t) and not re.search(r"\bpalm down\b", t):
        for s in [side] if side else ["right", "left"]:
            cue[s] = ["release"]
        return
    shrug = "shrug" in t
    sides = [side] if side else ["right", "left"] if shrug or re.search(r"\b(?:both|hands|arms|palms|fists)\b", t) else ["right"]
    palm = re.search(r"\bpalms? (?:facing )?(up|down|in|out|forward|back)\b", t)
    body = t.replace(palm.group(0), " ") if palm else t
    fingers = next((v for k, v in FINGERS.items() if re.search(r"\b" + k + r"s?\b", body)), FINGERS["relaxed"])
    spot = "out" if shrug else next((k for k in SPOTS if re.search(r"\b" + k + r"\b", body.replace("thumbs up", " ").replace("thumb up", " "))), "chest")
    facing = palm.group(1) if palm else "up" if shrug else INWARD[spot]
    for s in sides:
        x, y, z = SPOTS[spot]
        cue[s] = [{"at": [x if s == "right" else -x, y - (.08 if shrug else 0), z], "palm": facing, "fingers": list(FINGERS["open"] if shrug else fingers), "spread": .6 if re.search(r"\b(?:open|spread|wide)\b", body) or shrug else .25}]
