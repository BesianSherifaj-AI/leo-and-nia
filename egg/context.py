"""The small working context of one turn: what was recalled for it, cut to fixed sizes.

The engine asks the mind store before a turn and sends the answer along as c["recall"]. Nothing else of
the store reaches a prompt. Each block has its own limit and all of them together have one."""
import json

import knowledge
import mind
from safety import speech

# Characters: (roomy model, small model).
LIMITS = {"resume": (800, 420), "tasks": (220, 140), "skill": (520, 320), "social": (520, 300), "advice": (320, 220)}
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
    return mind.clip(speech(str(value or ""), limit + 40), limit)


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


def blocks(c, kind, small=False):
    """Lines for this turn, most needed first. A turn without recall gets none."""
    recall = c.get("recall")
    if kind not in KINDS or not isinstance(recall, dict):
        return []
    size = lambda key: LIMITS[key][1 if small else 0]
    out = []
    resume = recall.get("resume")
    if isinstance(resume, dict) and resume.get("summary"):
        out.append(mind.clip("You are back at work you had put aside: " + _say(resume.get("title"), 120) + ".\n"
                             + _say(resume["summary"], 700)
                             + "\nGo on from there. What is confirmed is done: do not order it again.", size("resume")))
    advice = c.get("advice")
    if isinstance(advice, str) and advice.strip():
        out.append(mind.clip("A quiet check of your own last steps: " + _say(advice, 300), size("advice")))
    skills = recall.get("skills")
    if isinstance(skills, list) and skills and isinstance(skills[0], dict):
        row = skills[0]
        steps = json.dumps(row.get("steps") or [], ensure_ascii=False, separators=(",", ":"))
        if len(steps) <= size("skill") - 150:
            out.append(mind.clip(f"This worked for you before at the {_say(row.get('machine'), 24)} (“{_say(row.get('intent'), 100)}”): "
                                 f"steps {steps} gave: {_say(row.get('result'), 120)}", size("skill")))
    social = [r for r in recall.get("social") or [] if isinstance(r, dict)][:3]
    if social:
        out.append(mind.clip("Between you and the others:\n" + "\n".join(map(_social, social)), size("social")))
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
