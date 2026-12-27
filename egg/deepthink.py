"""Bounded second-pass thoughts over the same local model and optional inline picture."""
import re

import inference
import mind
import safety


PICTURES = {"none", "eyes", "board", "easel", "phone", "screen"}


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
    system = identity + "\n\nThis is a separate longer thought. Use only the measured facts and requested picture below. Answer in your own free text. Do not issue body actions or speak for anyone else."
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
    timeout = context.get("timeout", 150)
    timeout = max(.001, min(150, float(timeout))) if isinstance(timeout, (int, float)) else 150
    answer = inference.complete(prompt, temperature=.65, tokens=2500, timeout=timeout, rank=9, thinking=True)
    result = finish(answer)
    if not result:
        raise ValueError("The local model returned no longer thought.")
    return {"answer": result}
