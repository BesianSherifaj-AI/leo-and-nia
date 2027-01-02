"""Bounded second-pass thoughts over the same local model and optional inline picture."""
import re

import json

import inference
import knowledge
import mind
import safety


PICTURES = {"none", "eyes", "board", "easel", "phone", "screen"}

# Each turn asks for one complete, visible
# note, or the final answer. No private reasoning or unfinished text is carried over.
STEP_TOKENS = 256
NOTE_LIMIT = 480
STEPS = (
    "Record the key facts for the question. If a picture is supplied, include its relevant details now.",
    "Propose a concrete solution using those facts.",
    "Check the proposal against the task, recent results and any manual. Identify the biggest risk.",
    "Suggest a correction or an alternative that addresses that risk.",
    "Choose the best approach and give a practical way to verify it.",
    "Answer the original question with a self-contained plan or solution you can carry out next. Use at most 100 words.",
)


def request(value):
    if not isinstance(value, dict):
        raise ValueError("A longer thought needs a question and a picture.")
    question = " ".join(value.get("question", "").split()) if isinstance(value.get("question"), str) else ""
    picture = value.get("picture")
    if not isinstance(picture, str):
        raise ValueError("A longer thought needs a question and a picture.")
    picture = picture.strip()
    named = re.fullmatch(r"(?:photo|drawing|model):[^:\x00-\x1f]{1,80}", picture)
    if not question or len(question) > 240 or any(ord(ch) < 32 for ch in question):
        raise ValueError("The longer-thought question must be 1 to 240 plain characters.")
    if picture not in PICTURES and not named:
        raise ValueError("Choose none, eyes, board, easel, phone, screen, or a named photo, drawing or model.")
    return question, picture


def messages(context):
    question, picture = request({"question": context.get("question"), "picture": context.get("picture")})
    image = context.get("image")
    if picture != "none":
        if context.get("canSee") is False or not inference.status().get("sees"):
            raise ValueError("The loaded model cannot see pictures. No focus was spent.")
        if not isinstance(image, str) or not image.startswith("data:image/jpeg;base64,") or len(image) > 2_000_000:
            raise ValueError("The requested picture is unavailable. No focus was spent.")
    else:
        image = None

    cast = context.get("cast") if isinstance(context.get("cast"), list) else []
    safe = {
        "name": str(context.get("name") or "")[:16],
        "persona": safety.speech(context.get("persona", ""), 400),
        "cast": [safety.speech(name, 20) for name in cast[:6] if isinstance(name, str)],
        "language": safety.speech(context.get("language", ""), 24),
    }
    if not re.fullmatch(r"[^\W\d_][\w' -]{0,15}", safe["name"], re.UNICODE):
        raise ValueError("Unknown resident.")
    identity = mind.identity(safe, interactive=False, personal=True, detailed_actions=True)
    system = identity + "\n\nThis is a separate longer thought. Use only the measured facts and requested picture below. Answer in your own free text. Use short complete sentences, at most 100 words. Do not issue body actions or speak for anyone else."
    where = safety.speech(context.get("where", ""), 350)
    facts = ["Current measured facts:"]
    if where:
        facts.append("Where you are: " + where)
    power_facts = safety.speech(context.get("powerFacts", ""), 180)
    if power_facts:
        facts.append(power_facts)
    mood = context.get("mood") if isinstance(context.get("mood"), dict) else {}
    gauges = [f"{key} {max(0, min(100, round(value)))}" for key, value in mood.items()
              if key in ("energy", "focus", "fun", "social", "create") and isinstance(value, (int, float))]
    if gauges:
        facts.append("Gauges: " + ", ".join(gauges) + ".")
    deep = context.get("mode") == "deep"
    if deep:
        # A deep session reads its own task at length: where it stands, the last results, the source and the manual.
        notes = context.get("notes", [])
        if not isinstance(notes, list) or len(notes) >= len(STEPS):
            raise ValueError("Invalid deep thinking step.")
        system += "\n\nThis is deep thinking about one task. " + STEPS[len(notes)]
        if len(notes) < len(STEPS) - 1:
            system += " Write just one short note of at most 40 words."
        # These lines are the engine's own receipts. Job numbers such as #1 stay as they are.
        for label, key, limit in (("Task", "task", 400), ("Where the work stands", "standing", 900)):
            if text := mind.clip(str(context.get(key) or ""), limit):
                facts.append(label + ": " + text)
        rows = [mind.clip(row, 300) for row in (context.get("log") or [])[-16:] if isinstance(row, str)]
        if rows:
            facts.append("Latest results, newest last:\n" + mind.excerpt("\n".join(rows), 2500))
        if isinstance(context.get("program"), str) and context["program"].strip():
            facts.append("Current program:\n" + mind.excerpt(context["program"], 6000))
        if manual := knowledge.manual(str(context.get("machine") or "")):
            facts.append("How the " + str(context["machine"])[:24] + " is worked:\n" + mind.excerpt(manual, 3000))
        for row in [r for r in context.get("skills") or [] if isinstance(r, dict)][:3]:
            steps = json.dumps(row.get("steps") or [], ensure_ascii=False, separators=(",", ":"))
            facts.append(mind.clip("Worked before (“" + safety.speech(row.get("intent", ""), 100) + "”): " + steps, 600))
        if notes:
            facts.append("Your earlier notes on this question, to check against the facts:")
            for i, note in enumerate(notes, 1):
                if not isinstance(note, str) or len(note) > NOTE_LIMIT or not (text := finish(note, NOTE_LIMIT)):
                    raise ValueError("Invalid deep thinking note.")
                facts.append(f"{i}. {text}")
    facts.append("Question: " + question)
    facts.append("Picture: " + picture + (". Use the inline picture." if image else ". No picture was supplied."))
    user = [{"type": "text", "text": "\n".join(facts)}]
    if image:
        user.append({"type": "image_url", "image_url": {"url": image}})
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def finish(value, maximum=1100):
    text = value.strip() if isinstance(value, str) else ""
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.I)
    text = re.sub(r"<think>[\s\S]*$", "", text, flags=re.I)
    text = text.strip()
    text = " ".join(text.split())
    if len(text) <= maximum:
        return text
    clipped = text[:maximum]
    endings = list(re.finditer(r"[.!?…](?=[\"'”’)}\]]?(?:\s|$))", clipped))
    if endings:
        return clipped[:endings[-1].end()].strip()
    return clipped[:maximum - 1].rstrip() + "…"


def think(context):
    prompt = messages(context)
    deep = context.get("mode") == "deep"
    timeout = context.get("timeout", 150)
    timeout = max(.001, min(600 if deep else 300, float(timeout))) if isinstance(timeout, (int, float)) else 150
    partial = deep and len(context.get("notes", [])) < len(STEPS) - 1
    answer = inference.complete(prompt, temperature=.65, tokens=STEP_TOKENS if deep else 2500,
                                timeout=timeout, rank=9, thinking=not deep)
    result = finish(answer, NOTE_LIMIT if partial else 2600 if deep else 1100)
    if not result:
        raise ValueError("The local model returned no longer thought.")
    return {"partial": result} if partial else {"answer": result}
