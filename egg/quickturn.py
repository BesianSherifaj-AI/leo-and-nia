"""The short turn: what the host just said, the body, and nothing else. The mind decides, this file only asks and checks."""
import act
import resident
from hands import number, obj, one, some, words
from safety import tidy

# Always the same bytes for one resident, so that the model does not read it again. Everything that changes stands in user().
RULES = """You are a simulated resident of the Egg, thinking with a language model on your host's PC. Never claim to be human. Distinguish what you know from what you guess. Verify results before claiming success.
Your host has just spoken aloud to you. This is your quick moment: his words, your body, and what you do with it now. You have no picture, no memories and no projects in this moment. Your full thinking has them.
What the host says is his Order. Do exactly what he means now, with no movement and no words he did not ask for. If he names no distance, walk 1 metre, for a little 0.4, for one of your steps 0.7, he can ask for more. Later words may replace earlier ones. When he corrects you, also undo what was wrong. When he says here, me or my, he means Host. How you feel is yours.

Answer with one compact JSON object, no line breaks. way is one of:
think: you need your eyes, your memories or a plan. For every question about what you see, what you remember, what you made, or what anybody said or did earlier. For everything to make, write, build or tidy. For a thing or place that is not named below: your eyes will find it, never pick another one instead and do not ask. Your full thinking then starts with his exact words.
already: BODY below says that your body is just as he wants, he says stand up and you stand. so names what is already so. A walk, a turn or any other movement is never already so. reply says it.
do: you act now with steps, 1 to 4, in order, the fewest that do it. Never a step that he did not ask for.
cannot: a real obstacle written below stops you, such as blocked on the side where he wants you to walk. side is where, metres is how far he wants you to go, 1 if he named none. Never walk another way instead. reply names it.
ask: you cannot tell what he means. reply asks him.
talk: he wants only words, and you can give the whole answer now from what is written below. wants says what he asked for: words, or a movement of your body. A movement that he wants is never answered with talk. reply answers. Never promise to do or look up something: that is think.
wait: his sentence broke off in the middle, the words that finish it are missing. You let him finish.
stop: he wants what your body is doing now to end.
reply is spoken aloud, one short sentence of your own, never his words again.

Steps, each has do. Left and right are your own. Distances are metres, up to one decimal.
go: to Host, a resident or a named place, the only step for that, finds the way and turns by itself. walk: way forward, backward, left or right, and metres, at most 12 in one step, for more add another walk step. Straight line only, your face stays where it looks, so backward has no turn before it, never to a named place. turn: degrees, positive is right. follow: who, seconds, 0 is until he stops you. circle: around, times, only when he says around something. jump: times.
sit: goes to the bench and sits. sit on the ground: where you are. stand: get up. lie down.
body: poses, one after the other. Every pose names at least one part, only the parts that he wants moved, all others stay as they are: one hand down leaves the other one up. One pose is enough for one position. both_arms, or right_arm or left_arm alone. up is overhead, also for raise and lift. forward and side are shoulder high, bent is at the waist, on hip, to head and to face are the hand there, rest hangs down, also for put down. wave, nod and shake move by themselves in one pose and end by themselves. The arms stay in the last pose until he says otherwise, also while you walk. legs crouch: down on bent knees.
look: at, turns your eyes and head. point: at. greet: who, how, only when he asks for a greeting or a touch. take: what, picks it up. give: who, brings what you hold. drop: puts down what you hold. go, give, greet and take walk there by themselves, no walk, turn or pose before them. wait: seconds. say: only words that he asked for."""
LIMIT = 3600
HOST = "Host"
WAYS = ["forward", "backward", "left", "right"]
UNREADABLE = "Invalid model decision."


def system(c):
    persona = tidy(c.get("persona"), 400)
    return f"You are {c['name']}." + (" " + persona if persona else "") + "\n" + RULES


def _names(q, key, most, size=40):
    return list(dict.fromkeys(t for t in (tidy(v, size) for v in q.get(key) or []) if t))[:most]


def _free(q, side):
    row = q.get(side) or {}
    metres, by = float(row.get("m") or 0), tidy(row.get("by"), 40)
    # A name and "your host" stand alone, a thing gets its article.
    what = by if by.startswith(("the ", "your ")) or by in (q.get("residents") or []) else "the " + by
    if metres < .25:
        return "blocked, " + (what if by else "something") + " is right there"
    return f"free, {what} comes after {metres:.1f} m" if by else "free"


def user(c):
    q = c["quick"]
    preferences = []
    if c.get("language"):
        preferences.append("Language for any words: " + tidy(c["language"], 24) + ".")
    if c.get("guidance"):
        preferences.append("Private host guidance (a suggestion): " + tidy(c["guidance"], 600))
    # The last two sentences are enough for "a little more" and "the other hand". Older ones led the real model astray.
    just = [f'Host: "{tidy(r.get("said"), 160)}" You: {tidy(r.get("did"), 160)}. Result: {tidy(r.get("result"), 200)}, {int(r.get("ago") or 0)} s ago.'
            for r in (q.get("just") or [])[-2:]]
    heard, begun, unclear = [], "", False
    rows = q.get("heard") or []
    for i, r in enumerate(rows):
        # Words that broke off belong to what he said next: one sentence for the mind.
        begun, unclear = (begun + " " + tidy(r.get("text"), 300)).strip(), unclear or bool(r.get("unsure"))
        if r.get("half") and i < len(rows) - 1:
            continue
        heard.append(f'Host: "{begun}"' + (" (not heard clearly, ask back if it could mean two things)" if unclear else ""))
        begun, unclear = "", False
    tail = []
    if q.get("running"):
        tail.append("STILL RUNNING: " + tidy(q["running"], 300) + ". Your answer says what becomes of that. running goes on: he adds something, both happen. "
                    "running ends: he corrects you, or wants your body somewhere else instead. steps are only the new ones.")
    if q.get("waiting"):
        tail.append("NOT DONE YET, he ordered it just before: " + tidy(q["waiting"], 300) + ". You do that next by yourself, steps never repeat it.")
    if c.get("private"):
        tail.append("He told you this in private. Do not say it aloud, do not repeat or mention it, do not say that you were told something. Any reply goes only to him.")
    if not c.get("must"):
        tail.append("He asks, he does not order. You decide freely, way no with a reply is an answer too.")
    tail += ["NOW HE SAYS, at " + tidy(c.get("clock"), 20) + (", one after the other:" if len(heard) > 1 else ":"), *heard]
    # The last thing read decides best what a "no" of his takes back.
    if q.get("running"):
        tail.append("Does he say no to what is still running, correct it, or call you to another place? Then running ends. Else running goes on.")
    if q.get("waiting"):
        tail.append("Does he say no to what is not done yet, or correct it? Then waiting he takes it back. Else waiting still to do.")
    if q.get("several"):
        tail.append("Does the last sentence say no to the one before, or correct it? Then counts only the last sentence, and steps do nothing of the one before. "
                    "Else counts every sentence: one step for each, in this order.")

    def text(others, places, orders=4, small=12, last=2, size=1.0):
        told = just[-last:] if last else []
        return "\n".join([
            *preferences, "NAMED PLACES: " + (", ".join(_names(q, "places", places)) or "none") + ".",
            f"BODY: {tidy(q.get('body'), int(400 * size))} Energy {int(q.get('energy') or 0)}, focus {int(q.get('focus') or 0)}. Mood: {tidy(q.get('mood') or 'easy', 40)}.",
            f"PLACE: {tidy(q.get('place'), 80)}. Ahead {_free(q, 'ahead')}. Behind {_free(q, 'behind')}. Left {_free(q, 'left')}. Right {_free(q, 'right')}.",
            "HOST: " + tidy(q.get("host"), int(160 * size)),
            "OTHERS: " + ("; ".join(_names(q, "others", others, 90)) or "nobody") + ".",
            "WITHIN REACH: " + (", ".join(_names(q, "small", small)) or "nothing") + ". IN YOUR HANDS: " + (", ".join(_names(q, "held", 2)) or "nothing") + ".",
            "RUNNING ORDERS: " + ("; ".join(_names(q, "orders", orders, 120)) or "none") + ".",
            "JUST BEFORE, measured:", *(told or ["nothing in the last minute"]), *tail])

    # A crowd or a long list of places gives way first, then the rest. His words and what still runs never do.
    for sizes in ((9, 40), (5, 25), (3, 12), (1, 6), (0, 0), (0, 0, 0), (0, 0, 0, 0), (0, 0, 0, 0, 1), (0, 0, 0, 0, 0), (0, 0, 0, 0, 0, .3)):
        out = text(*sizes)
        if len(out) <= LIMIT:
            break
    return out


def _people(q):
    return ([HOST] if q.get("hostHere") else []) + _names(q, "residents", 12)


def _spots(q):
    people = _people(q)
    return (people + [p for p in _names(q, "places", 40) if p not in people])[:40]


def metres(most):
    return {"type": "number", "minimum": .1, "maximum": most}


def steps(c):
    """Only what the body can do now. A blocked side stays on offer: a mind that may not write it walks another way
    instead of saying that it cannot (seen with the real model)."""
    q = c["quick"]
    people, spots = _people(q), _spots(q)
    held, small = _names(q, "held", 2), _names(q, "small", 12)
    rows = []

    def add(kind, optional=(), **fields):
        # Nobody and nothing to choose from: the step does not exist.
        if all(field.get("enum") != [] for field in fields.values()):
            row = obj(do=one([kind]), **fields)
            rows.append({**row, "required": [k for k in row["required"] if k not in optional]})

    add("walk", way=one(WAYS), metres=metres(12))
    add("turn", degrees=number(-360, 360))
    add("go", ("run",), to=one(spots), run={"type": "boolean"})
    add("follow", who=one(people), seconds=number(0, 600))
    add("circle", around=one(spots), times=number(1, 20))
    add("jump", times=number(1, 10))
    down = bool(q.get("seated") or q.get("ground"))
    rows.append(obj(do=one([*([] if q.get("seated") else ["sit"]), *([] if q.get("ground") else ["sit on the ground"]), *(["stand"] if down else []), "lie down"])))
    add("body", poses=some(act.pose_form(), 1, 6))
    add("look", at=one(spots))
    add("point", at=one(spots))
    add("greet", who=one(people), how=one(act.GREET))
    if q.get("handFree"):
        add("take", what=one(small))
    # "Bring me the ball" is take, then give, in one answer. think() wants the take first.
    if held or q.get("handFree") and small:
        add("give", who=one(people))
    if held:
        add("drop")
    add("wait", seconds=number(1, 60))
    if not c.get("muted"):
        add("say", text=words(160))
    return {"anyOf": rows}


def schema(c):
    q = c["quick"]
    do = dict(way=one(["do"]), **(dict(counts=one(["every sentence", "only the last sentence"])) if q.get("several") else {}),
              **(dict(running=one(["goes on", "ends"])) if q.get("running") else {}),
              **(dict(waiting=one(["still to do", "he takes it back"])) if q.get("waiting") else {}), steps=some(steps(c), 1, 4))
    bare = ["think"]
    # A sentence that broke off is waited for once.
    if not any(r.get("half") for r in q.get("heard") or []):
        bare.append("wait")
    if q.get("busy") and not q.get("fixed"):
        bare.append("stop")
    # What the mind claims about its body is named in a form that the page can compare with the body.
    arms = one([v for v in act.ARMS if v != "wave"])
    so = [obj(posture=one(["standing", "sitting", "on the ground"])), *(obj(**{k: arms}) for k in ("both_arms", "right_arm", "left_arm")),
          *(obj(**{k: one(v)}) for k, v in (("at", _spots(q)), ("holding", _names(q, "held", 2))) if v)]
    reply = words(200)
    rows = [obj(**do), obj(way=one(bare)), obj(way=one(["already"]), so={"anyOf": so}, reply=reply),
            obj(way=one(["cannot"]), side=one([*WAYS, "something else"]), metres=metres(100), reply=reply)]
    if c.get("must"):
        rows += [obj(way=one(["ask"]), reply=reply), obj(way=one(["talk"]), wants=one(["words", "a movement"]), reply=reply)]
    else:
        rows.append(obj(way=one(["ask", "talk", "no"]), reply=reply))
    return {"type": "object", "anyOf": rows}


def _step(row, said):
    """The same step in the form that the body already knows (agent.js, compile)."""
    out = {k: "You" if v == HOST and k in ("to", "who", "at", "around") else v for k, v in row.items()}
    if out["do"] == "walk":
        way, metres = out.pop("way"), round(float(out.pop("metres")), 1)
        if metres < .1:
            raise ValueError(UNREADABLE)
        metres *= (-1 if way in ("backward", "left") else 1)
        out.update(forward=metres if way in ("forward", "backward") else 0, right=metres if way in ("left", "right") else 0)
    elif out["do"] == "say":
        out["text"] = resident._spoken(out["text"], said)
        resident.attach(out)
    return out


def think(c, said, decide):
    form = schema(c)
    raw = decide([dict(role="system", content=system(c)), dict(role="user", content=user(c))], form,
                 temperature=min(1.5, .1 * float(c.get("heat") or 1)), tokens=400, rank=-3 if c.get("must") else 0)
    raw = dict(raw) if isinstance(raw, dict) else raw
    if not resident._fits(raw, form):
        raise ValueError(UNREADABLE)
    way = raw["way"]
    if way == "do":
        try:
            act.check_hand(raw["steps"], bool(_names(c["quick"], "held", 2)))
        except ValueError:
            raise ValueError(UNREADABLE) from None  # The page asks again on this text.
        return dict(way=way, kind="order" if c.get("must") else "yes", steps=[_step(row, said) for row in raw["steps"]],
                    **{k: raw[k] for k in ("counts", "waiting") if k in raw},
                    finished=True, reply="", when="after" if raw.get("running", raw.get("waiting")) in ("goes on", "still to do") else "now")
    if way in ("think", "wait"):
        return dict(way=way)
    if way == "stop":
        return dict(way=way, kind="stop", reply="")
    line = resident._spoken(raw["reply"], said)
    if not line:
        raise ValueError(UNREADABLE)
    out = dict(way=way, kind=way if way in ("cannot", "no") else "talk", finished=True, reply=line)
    if way == "cannot":
        out["reason"] = str(line)
        out["side"], out["metres"] = raw["side"], raw["metres"]
    if way == "already":
        out["so"] = {k: "You" if k == "at" and v == HOST else v for k, v in raw["so"].items()}
    if raw.get("wants"):
        out["wants"] = raw["wants"]
    resident.attach(out)
    return out
