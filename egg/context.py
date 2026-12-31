"""The small working context of one turn: what was recalled for it, cut to fixed sizes.

The engine asks the mind store before a turn and sends the answer along as c["recall"]. Nothing else of
the store reaches a prompt. Each block has its own limit and all of them together have one."""
import json

import knowledge
import mind
from safety import speech

# Characters: (roomy model, small model).
LIMITS = {"resume": (800, 420), "tasks": (220, 140), "skill": (520, 320), "social": (520, 300), "advice": (420, 280)}
WHOLE = (1900, 1100)
KINDS = ("act", "hear", "asked", "choose")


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
    return mind.clip(speech(str(value or ""), limit + 40), limit)


def _fact(value, limit):
    """A receipt of the engine. Job numbers such as #1 stay as they are."""
    return mind.clip(str(value or ""), limit)


def _social(row):
    who = _say(row.get("by"), 16) or "Somebody"
    text = _say(row.get("text"), 200)
    kind, status = row.get("kind"), row.get("status")
    if kind == "promise":
        head = "You promised" if row.get("mine") else who + " promised"
        tail = {"open": "still open", "kept": "kept", "broken": "not kept", "dropped": "dropped"}.get(status, "")
        return f"{head}: {text}" + (f" ({tail})" if tail else "")
    if kind == "project":
        return ("Your shared project: " if row.get("mine") else f"Shared project with {who}: ") + text
    if kind == "lesson":
        return ("You learned: " if row.get("mine") else who + " told you what they learned: ") + text
    return ("You said: " if row.get("mine") else who + " said: ") + text


def advice(c, small=False):
    """What the quiet check found, with the catalogue's way out when it knows one."""
    found = c.get("advice")
    if not isinstance(found, dict) or not str(found.get("text") or "").strip():
        return ""
    line = "A quiet check of your own last steps: " + _fact(found["text"], 300)
    fix = knowledge.remedy(str(found.get("machine") or ""), found.get("result")) if found.get("machine") else ""
    return mind.clip(line + (" The way out: " + fix if fix and fix not in line else ""), LIMITS["advice"][1 if small else 0])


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
        return [t for t in (advice(c, small), deep_state(c)) if t]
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
    if note := advice(c, small):
        out.insert(0, note)
    if note := deep_state(c):
        out.append(note)
    skills = recall.get("skills")
    if isinstance(skills, list) and skills and isinstance(skills[0], dict):
        row = skills[0]
        steps = json.dumps(row.get("steps") or [], ensure_ascii=False, separators=(",", ":"))
        if len(steps) <= size("skill") - 150:
            out.append(mind.clip(f"This worked for you before at the {_say(row.get('machine'), 24)} (“{_say(row.get('intent'), 100)}”): "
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
    tasks = [r for r in recall.get("tasks") or [] if isinstance(r, dict)][:3]
    if tasks:
        out.append(mind.clip("Put aside for later: " + "; ".join(_say(t.get("title"), 60) for t in tasks) + ".", size("tasks")))
    whole, kept = WHOLE[1 if small else 0], []
    for line in out:
        if len(line) + 1 > whole:
            break
        kept.append(line)
        whole -= len(line) + 1
    return kept
