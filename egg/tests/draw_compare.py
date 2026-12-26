"""Run with py -3.11 ../tools/slot.py model -- py -3.11 egg/tests/draw_compare.py
Uses the shared photo service. No model control endpoints.
"""
import base64
import http.client
import json
import uuid
from pathlib import Path
import re
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parents[2]
EGG = ROOT / "egg"
sys.path.insert(0, str(EGG))
import hands
import resident

SUBJECTS = ("face", "cat", "bicycle", "house in a landscape", "hand", "tree in wind",
            "robot", "portrait of the partner", "still life", "night sky", "abstract feeling", "comic with two panels")
OUT = ROOT / "work/draw"
SHOT = ROOT.parent / "tools/shot.py"


def local(path, data=None, timeout=5):
    c = http.client.HTTPConnection("127.0.0.1", 1234, timeout=timeout)
    try:
        c.request("POST" if data else "GET", path, json.dumps(data) if data else None,
                  {"Content-Type": "application/json"})
        r = c.getresponse()
        payload = r.read()
        if r.status != 200:
            raise RuntimeError(f"Local inference status {r.status}: {payload[:160]!r}")
        return json.loads(payload)
    finally:
        c.close()


def model_id():
    loaded = [m["id"] for m in local("/api/v0/models")["data"] if m.get("state") == "loaded"
              and re.search(r"35[-_ .]?b", m.get("id", ""), re.I)]
    if len(loaded) != 1:
        raise SystemExit("No single loaded 35B model. No inference attempted.")
    return loaded[0]


def render(mode, history, dst):
    from PIL import Image
    job = EGG/"tests"/("draw-"+uuid.uuid4().hex+".json")
    try:
        job.write_text(json.dumps(history), encoding="utf8")
        size = "600x800" if mode=="before" else "1024x1366"
        args = [sys.executable, str(SHOT), ".", str(dst.relative_to(ROOT)), "--size", size,
                "--page", "tests/draw-compare.html", "--js", "window.lab.info()", f"mode={mode}&data={job.name}"]
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, encoding="utf8")
        if result.returncode or not dst.exists():
            raise RuntimeError(result.stdout[-500:]+result.stderr[-300:])
        state = json.loads(result.stdout.splitlines()[0])
        with Image.open(dst) as im:
            half = im.height//2
            im.crop((0, 0, im.width, half)).save(dst.with_suffix(".png"))
            look = im.crop((0, half, im.width, im.height))
        look.save(dst, quality=95)
        state["feedback"] = "data:image/jpeg;base64,"+base64.b64encode(dst.read_bytes()).decode("ascii")
        return state
    finally:
        job.unlink(missing_ok=True)


def run_subject(folder, name, mode, model, stop):
    folder.mkdir(parents=True, exist_ok=True)
    history = []
    state = dict(facts="", feedback="")
    # Equal cumulative inference time, identical subject, temperature and model.
    seconds = 30
    turn = 0
    while seconds >= 5 and time.monotonic() < stop - 5 and turn < 6:
        left = min(seconds, stop-time.monotonic())
        ctx = dict(subject=name, turn=turn, done=[])
        if mode == "after":
            ctx["studio"] = state["facts"] or "Blank sheet."
        rules, task, fields, options = hands.request("stroke", ctx)
        schema = dict(type="object", properties=fields, required=["see", "strokes", "then"], additionalProperties=False)
        prompt = f"Nia, make an original drawing of this subject: {name}. Your fictional adult partner is Leo. " + task
        parts = [dict(type="text", text=prompt)]
        if state["feedback"]:
            parts.insert(0, dict(type="image_url", image_url={"url": state["feedback"]}))
        data = dict(model=model, temperature=.6, stream=False, max_tokens=min(options["tokens"], int(left*48)),
                    messages=[dict(role="system", content=rules), dict(role="user", content=parts)],
                    response_format=dict(type="json_schema", json_schema=dict(name="drawing", strict=True, schema=schema)))
        t = time.monotonic()
        answer = local("/v1/chat/completions", data, timeout=left+15)
        elapsed = time.monotonic()-t
        prefix = folder / str(turn)
        prefix.with_suffix(".json").write_text(json.dumps(dict(seconds=elapsed, model=model, subject=name, answer=answer),
                                                          ensure_ascii=False), encoding="utf8")
        if elapsed > seconds:
            break
        seconds -= elapsed
        reply = json.loads(answer["choices"][0]["message"]["content"])
        if not resident._fits(reply, schema):
            raise ValueError("Model answer did not fit the assigned form. Raw reply retained.")
        history.append(hands.checked("stroke", reply))
        state = render(mode, history, prefix.with_suffix(".jpg"))
        (folder/"final.png").write_bytes(prefix.with_suffix(".png").read_bytes())
        turn += 1
        if state["then"] != "keep going":
            break


def sheet(run):
    from PIL import Image, ImageDraw, ImageFont
    canvas = Image.new("RGB", (2496, 3650), "#ebe8df")
    g = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=23)
    for i, name in enumerate(SUBJECTS):
        x, y = i//6*1248, i%6*605
        g.text((x+24, y+20), name, fill="#162534", font=font)
        for j, mode in enumerate(("before", "after")):
            path = run / f"{i:02d}-{mode}" / "final.png"
            u = x+j*614+20
            g.text((u, y+66), mode, fill="#475466", font=font)
            if path.exists():
                with Image.open(path) as im:
                    canvas.paste(im.convert("RGB").resize((594, 396), Image.Resampling.LANCZOS), (u, y+109))
            else:
                g.text((u, y+209), "No completed turn", fill="#97442d", font=font)
    canvas.save(run/"comparison.png")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if "--smoke" in sys.argv:
        for mode, row in (("after", dict(d="M12 4 L90 50", color="black")),
                          ("before", dict(points=[[0, 0], [30, 80]], hand="line", color="black", brush=2, part="test"))):
            reply = hands.checked("stroke", dict(strokes=[row], then="finished"))
            assert render(mode, [reply], OUT/f"smoke-{mode}.jpg")["then"] == "finished"
        print("Both forms rendered locally without inference.")
        return
    model = model_id()
    dest = OUT/time.strftime("compare-%Y%m%d-%H%M%S")
    dest.mkdir()
    stop = time.monotonic()+810
    try:
        for i, subject in enumerate(SUBJECTS):
            for mode in (("before","after") if i%2==0 else ("after","before")):
                if time.monotonic() > stop-5:
                    return
                if model_id() != model:
                    raise RuntimeError("Loaded model changed.")
                run_subject(dest/f"{i:02d}-{mode}", subject, mode, model, stop)
    finally:
        sheet(dest)


if __name__ == "__main__":
    main()
