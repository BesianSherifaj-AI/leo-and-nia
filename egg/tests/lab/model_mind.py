"""Opt-in Model prompts. The only evaluator is the browser's isolated Model worker."""
from pathlib import Path
import base64
import json
import secrets
import subprocess
import sys
import time

BRIEFS = [
    "Design your own dining chair with a usable seat, back and supported legs.",
    "Design a teapot with a hollow body, lid, open spout and handle.",
    "Make a gear with evenly spaced teeth and a through bore.",
    "Sculpt a bust of an animal of your choice.",
    "Design a lamp with a shade, stem and stable base using several materials.",
    "Make a bridge with a continuous deck, two piers and space to pass underneath.",
]


def run(life, live, sees, folder, deadline):
    root = Path(__file__).resolve().parents[3]
    for i, brief in enumerate(BRIEFS):
        target = folder / f"model-{i}.json"
        if live and target.exists():
            continue
        packet = dict(agency=2, name="Leo", app="model", people=["Nia", "You"], must=True,
                      task=brief + " Inspect your model and save a version when satisfied.",
                      idea=brief, done=[], modelDraft={}, computer={"seated": True})
        steps = []
        for turn in range(5 if live else 1):
            if time.monotonic() > deadline-35:
                return 2
            reply = life.think("code", packet)
            steps.append(dict(reply=reply))
            if not live or not reply.get("do", "").startswith("model "):
                break
            # Data only. Never interpolate the program into the page, command or path.
            token = secrets.token_hex(8)
            path = Path(__file__).with_name(f"model-{token}.json")
            image = folder / f"model-{i}-{turn}.jpg"
            try:
                path.write_text(json.dumps([row["reply"] for row in steps]), encoding="utf8")
                result = subprocess.run([sys.executable, "-X", "utf8", "../tools/shot.py", ".",
                                         str(image.relative_to(root)), "--size", "1280x720",
                                         "--page", "tests/lab/model.html", "--js", "window.lab.info()",
                                         "mind=" + token], cwd=root, check=True, text=True, capture_output=True)
                doc = json.loads(result.stdout.splitlines()[0])[0]
            finally:
                path.unlink(missing_ok=True)
            steps[-1].update(feedback=doc["notice"], image=image.name)
            packet["modelDraft"] = doc
            packet["done"].append(doc["notice"])
            if sees:
                packet["image"] = "data:image/jpeg;base64," + base64.b64encode(image.read_bytes()).decode()
        target.write_text(json.dumps(dict(brief=brief, live=live, steps=steps), indent=2), encoding="utf8")
        print(target.name, len(steps), "turns")
    return 0
