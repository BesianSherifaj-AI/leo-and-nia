"""The small working context of one turn: what was recalled for it, cut to fixed sizes.

The engine asks the mind store before a turn and sends the answer along as c["recall"]. Nothing else of
the store reaches a prompt. Each block has its own limit and all of them together have one."""
import json
import re

import knowledge
import mind
from safety import speech

# Characters: (roomy model, small model).
LIMITS = {"resume": (800, 420), "tasks": (220, 140), "skill": (520, 320), "social": (520, 300),
          "projects": (420, 240), "advice": (420, 280), "intent": (400, 240)}
WHOLE = (1900, 1100)
KINDS = ("act", "hear", "asked", "choose")
# A lookup score below this has no alias hit: full-text noise only.
STRONG = 1.0
# Stored lines that would look like a prompt heading if they started a line of their own.
_HEADING = re.compile(
    r"^(?:how to use the |at the [\w ]{1,24}: |about the |you are back at work|a quiet check|this worked for you|from a similar order|you were told how|"
    r"between you and the others|your own projects|put aside for later|deep thinking|requested help|"
    r"results, latest last|latest result|for focus:|your open intention)",
    re.I)


def request(store, data):
    """The engine names the machines it reports. Which of them an order means is the catalogue's to say."""
    if isinstance(data, dict) and data.get("op") == "recall":
        stations = [s for s in data.get("stations") or [] if isinstance(s, str)][:8]
        near = data.get("near") if data.get("near") in stations else ""
        asked = [m for m in knowledge.mentioned(data.get("words")) if m in stations]
        data = {**data, "machine": near or (asked[0] if asked else "")}
    return store.handle(data)


def _say(value, limit):
    """Words that somebody said."""
    return _plain(mind.clip(speech(str(value or ""), limit + 40), limit))


def _fact(value, limit):
    """A receipt of the engine. Job numbers such as #1 stay as they are."""
    return _plain(mind.clip(str(value or ""), limit))


def _plain(text):
    """One line of stored text that cannot open a prompt heading of its own."""
    text = " ".join(str(text or "").split())
    if _HEADING.match(text):
        text = "“" + text + "”"
    return text


def _social(row):
    who = _say(row.get("by"), 16) or "Somebody"
    text = _say(row.get("text"), 200)
    kind, status = row.get("kind"), row.get("status")
    if kind == "promise":
        head = "You promised" if row.get("mine") else who + " promised"
        tail = {"open": "still open", "kept": "kept", "broken": "not kept", "dropped": "dropped"}.get(status, "")
        return f"{head}: {text}" + (f" ({tail})" if tail else "")
    if kind == "project":
        head = "Your own project: " if row.get("private") else "Your shared project: " if row.get("mine") else f"Shared project with {who}: "
        return head + text + {"kept": " (finished)", "dropped": " (dropped)"}.get(status, "")
    if kind == "lesson":
        return ("You learned: " if row.get("mine") else who + " told you what they learned: ") + text
    return ("You said: " if row.get("mine") else who + " said: ") + text


def _order(c):
    return " ".join(str(c.get(key) or "") for key in ("text", "task", "instruction"))


def _stations(c):
    return tuple(s.get("id") for s in c.get("stations") or [] if isinstance(s, dict) and s.get("id"))


def _guide_covers(c, small, subject):
    """True when this turn already carries the machine or topic guide, or its manual."""
    shown = knowledge.guide(c, small) + "\n" + knowledge.guide({**c, "stations": []}, small)
    if f"How to use the {subject}:" in shown or f"About the {subject}:" in shown:
        return True
    # After a failed press the guide gives the next step. Repeating the
    # original instruction to press here would contradict a refusal.
    if subject == "pressing" and knowledge.after(subject, (c.get("done") or [""])[-1] or c.get("feedback")):
        return True
    asked = str(c.get("help") or "").strip()
    if not asked:
        return False
    named = knowledge.find(asked) or asked
    return named == subject or asked.lower().startswith(subject)


def _holds(c, needs):
    """Whether the turn already shows that this prerequisite is met. Unknown counts as unmet."""
    text = str(needs or "").lower()
    held = [str(x).lower() for x in (c.get("heldNames") or [])]
    if "free hand" in text or "hands are free" in text or "both hands" in text:
        return not c.get("full")
    if "at a computer" in text or "free desk" in text:
        return bool(c.get("app") or isinstance(c.get("workshop"), dict) or c.get("computer"))
    if "phone is in your hand" in text:
        return any("phone" in name for name in held) or "phone" in str(c.get("holding") or "").lower()
    if "food is in your hand" in text:
        return bool(c.get("food") or c.get("holding"))
    return False


def _unmet(c, subject):
    for row in knowledge.prerequisites(subject):
        if not _holds(c, row.get("needs")):
            return row
    return None


def _offered(c, step):
    """Whether the answer form has this kind of step where the resident is."""
    import act  # Not at the top: only a turn aboard needs the form.
    kind = json.loads(step).get("do")
    return any(row["properties"]["do"]["enum"] == [kind] for row in act.steps_schema(c)["anyOf"])


def intent(c, small=False):
    """One short catalogue block for what this turn is trying to do, or nothing."""
    order = _order(c)
    if not order.strip():
        return ""
    found = knowledge.lookup(order, here=_stations(c), limit=3, tools=bool(c.get("bench")))
    if not found or found[0]["score"] < STRONG:
        return ""
    best = found[0]
    if _guide_covers(c, small, best["id"]):
        return ""
    start = knowledge.first_step(best["id"], c, order)
    if start is None:  # Not a step of the place where the resident is.
        return ""
    limit = LIMITS["intent"][1 if small else 0]
    lines = [f"For this order, the {best['id']}: " + _fact(best.get("purpose"), 160)]
    if need := _unmet(c, best["id"]):
        lines.append("Needed first: " + _fact(need.get("needs"), 80) + " " + _fact(need.get("get"), 120))
    steps = knowledge.procedure(best["id"])
    step = knowledge.for_reader(start or (steps[0].get("step") if steps else ""), c)
    if step and c.get("riding") and not _offered(c, step):
        lines[1:] = ['First step: {"do":"get off"} Then: ' + _fact(step, 140)]
    elif step:
        lines.append("First step: " + _fact(step, 140))
    return mind.clip(" ".join(lines), limit)


def _subjects(found):
    ids = []
    machine = str(found.get("machine") or "").strip()
    if machine:
        ids.append(machine)
    blob = " ".join(str(found.get(key) or "") for key in ("result", "text", "machine"))
    for row in knowledge.lookup(blob, limit=3):
        if row["score"] >= STRONG and row["id"] not in ids:
            ids.append(row["id"])
    return ids


def _after(subject, result):
    """knowledge.after, including a refusal that does not already say 'did not work'."""
    text = str(result or "")
    for form in (text, "did not work. " + text, "Workshop error: " + text):
        if move := knowledge.after(subject, form):
            return move
    return ""


def _prerequisite_step(subject, refusal):
    low = str(refusal or "").lower()
    if not low.strip():
        return ""
    for row in knowledge.rows("select needs, get, says from prerequisite where subject = ? order by position", subject):
        mark = str(row.get("says") or "")
        needs = str(row.get("needs") or "")
        if mark and mark.lower() in low:
            return row["get"]
        if needs and needs.lower().rstrip(".") in low:
            return row["get"]
    return ""


def _way_out(found):
    """The catalogue's one next step after this refusal, or an empty string."""
    machine = str(found.get("machine") or "")
    result = str(found.get("result") or "")
    refusal = (result + " " + str(found.get("text") or "")).strip()
    if machine:
        if fix := knowledge.remedy(machine, result):
            return fix
    for subject in _subjects(found):
        if fix := _after(subject, result or refusal):
            return fix
        if fix := _prerequisite_step(subject, refusal):
            return fix
    return ""


def _suggested(c, found, kind):
    """What the quiet check itself suggests, when the catalogue knows no way out. Only what this turn can do."""
    suggest = found.get("suggest")
    if suggest in ("pause", "restart"):
        # Only a turn of one's own, unshared work can put it aside. A host's order and a private turn cannot.
        return "" if kind != "act" or c.get("sharedProject") or c.get("must") or c.get("streamOrder") or c.get("private") else 'wait "pause" puts the work you are at aside.'
    if suggest not in ("skill", "change"):
        return ""
    recall = c.get("recall") if isinstance(c.get("recall"), dict) else {}
    skills = recall.get("skills")
    row = skills[0] if isinstance(skills, list) and skills and isinstance(skills[0], dict) else {}
    # After a refusal only steps at the same place help.
    if row.get("machine") == "body" and row.get("uses") == 0 and not row.get("told"):
        return "Check the current target before trying the adapted steps."
    if row.get("intent") and (suggest == "skill" or row.get("machine") == (found.get("machine") or "body")):
        if row.get("told"):
            return f"Try the steps you were told for “{_say(row['intent'], 60)}”. You have not tried them yet."
        return f"Use the steps that worked for you before: “{_say(row['intent'], 70)}”."
    return "Do what the refusal asks first, or choose another way." if suggest == "change" else ""


def advice(c, small=False, kind="", suggest=True):
    """What the quiet check found, with one way out: the catalogue's when it knows one, else the check's own suggestion."""
    found = c.get("advice")
    if not isinstance(found, dict) or not str(found.get("text") or "").strip():
        return ""
    limit = LIMITS["advice"][1 if small else 0]
    line = "A quiet check of your own last steps: " + _fact(found["text"], 300)
    way = _way_out(found)
    if not suggest:  # No room for more than the check itself and the catalogue's words behind it.
        return mind.clip(line + (" The way out: " + _fact(way, 160) if way and way not in line else ""), limit)
    fix = _fact(way or _suggested(c, found, kind), 120 if small else 160)
    if not fix or fix in mind.clip(line, limit):
        return mind.clip(line, limit)
    # The way out keeps its place. A long refusal is what gets shorter.
    fix = " The way out: " + fix
    return mind.clip(line, limit - len(fix)) + fix


def deep_state(c):
    """Where a deep thinking session stands, in one line."""
    d = c.get("deepState")
    if not isinstance(d, dict):
        return ""
    if d.get("state") == "thinking":
        return f"Deep thinking is running: {int(d.get('elapsed') or 0)} of {int(d.get('limit') or 0)} seconds. Its answer comes by itself."
    if d.get("state") == "interrupted":
        return ("Your deep thinking was interrupted. The same question in mode deep goes on at no further cost: “"
                + _say(d.get("question"), 240) + "”")
    if d.get("state") == "cooling":
        return f"Deep thinking needs a rest for {int(d.get('left') or 0)} more seconds."
    return ""


def blocks(c, kind, small=False):
    """Lines for this turn, most needed first. A turn with nothing recalled gets none."""
    if kind == "code":
        extra = intent(c, small)
        return [t for t in (advice(c, small), extra, deep_state(c)) if t]
    if kind not in KINDS:
        return []
    recall = c.get("recall") if isinstance(c.get("recall"), dict) else {}
    size = lambda key: LIMITS[key][1 if small else 0]
    out = []
    resume = recall.get("resume")
    if isinstance(resume, dict) and resume.get("summary"):
        closing = "Go on from there. What is confirmed is done: do not order it again."
        head = "You are back at work you had put aside: " + _say(resume.get("title"), 120).rstrip(".") + "."
        out.append("\n".join((head, _fact(resume["summary"], size("resume") - len(head) - len(closing) - 2), closing)))
    # A contact invitation describes what the sender wants to do.
    if not c.get("contactAsk") and (note := intent(c, small)):
        out.append(note)
    if note := deep_state(c):
        out.append(note)
    skills = recall.get("skills")
    if isinstance(skills, list) and skills and isinstance(skills[0], dict):
        row = skills[0]
        steps = json.dumps(row.get("steps") or [], ensure_ascii=False, separators=(",", ":"))
        if row.get("told"):
            if len(steps) <= size("skill") - 150:
                out.append(mind.clip(f"You were told how to {_say(row.get('intent'), 80)}. "
                                     f"Untried by you: {steps}", size("skill")))
        elif row.get("machine") == "body" and row.get("uses") == 0:
            if len(steps) <= size("skill") - 150:
                out.append(mind.clip(f"From a similar order (“{_say(row.get('intent'), 80)}”). "
                                     f"Untried for this object: {steps}", size("skill")))
        elif len(steps) <= size("skill") - 150:
            where = "for the same order" if row.get("machine") == "body" else f"at the {_say(row.get('machine'), 24)}"
            out.append(mind.clip(f"This worked for you before {where} (“{_say(row.get('intent'), 100)}”): "
                                 f"steps {steps} gave: {_fact(row.get('result'), 120)}", size("skill")))
    social = [r for r in recall.get("social") or [] if isinstance(r, dict)][:3]
    if social:
        rows, left = ["Between you and the others:"], size("social") - 30
        for line in map(_social, social):
            if len(line) + 1 > left:
                break
            rows.append(line)
            left -= len(line) + 1
        if len(rows) > 1:
            out.append("\n".join(rows))
    if c.get("ownProjects"):
        head = "Your own projects: "
        out.append(head + _fact(c["ownProjects"], size("projects") - len(head)))
    tasks = [r for r in recall.get("tasks") or [] if isinstance(r, dict)][:3]
    if tasks:
        out.append(mind.clip("Put aside for later: " + "; ".join(_say(t.get("title"), 60) for t in tasks) + ".", size("tasks")))
    note = advice(c, small, kind)
    if not note:
        return _within(out, small)
    kept = _within([note, *out], small)
    # A suggestion never takes the place of another block.
    plain = _within([advice(c, small, kind, suggest=False), *out], small)
    return kept if len(kept) >= len(plain) else plain


def _within(lines, small):
    """The first lines that fit the turn together."""
    whole, kept = WHOLE[1 if small else 0], []
    for line in lines:
        if len(line) > size_of(line, small):
            line = mind.clip(line, size_of(line, small))
        if len(line) + 1 > whole:
            break
        kept.append(line)
        whole -= len(line) + 1
    return kept


def size_of(line, small):
    """The tightest block limit that still fits this line's heading, else the whole-turn cap."""
    heads = (("A quiet check", "advice"), ("For this order", "intent"), ("You are back", "resume"),
             ("This worked", "skill"), ("From a similar order", "skill"), ("You were told how", "skill"),
             ("Between you", "social"), ("Put aside", "tasks"), ("Your own projects", "projects"))
    for head, key in heads:
        if str(line).startswith(head):
            return LIMITS[key][1 if small else 0]
    return WHOLE[1 if small else 0]
