"""Fictional before/after trials. No CLI, server boot, model or setting changes.

py -3.11 -B -X utf8 egg/tests/lab/mind_trials.py [--before] [--live] [--run name]
Without --live, only measure prompts with fixtures. Live batches automatically
obtain the model slot. Repeat the same command after a capped batch to resume.
"""
import argparse
import inspect
import json
import os
from pathlib import Path
import random
import re
import subprocess
import sys
import time
import zipfile
from mind_render import render

ROOT = Path(__file__).resolve().parents[3]
LAB = Path(__file__).resolve().parent
WORK = ROOT / "work"
BASE = "54be2f93952e481596a5d766e02d24fface32f2b"
MODEL = "qwen4-35b-a3b-uncensored"
PY = [sys.executable, "-B", "-X", "utf8"]
TOOLS = ["material", "computer", "blocks", "building", "workshop", "drawing", "music"]
PC_CASES = ("pcnotes", "pctable", "pcgraph")


def prepare():
    # Only source and the two JS dependencies. No room data, models or settings.
    folder = WORK / BASE[:8]
    if (folder/"egg/web/life.js").exists():
        return folder/"egg"
    archive = WORK / (BASE[:8]+".zip")
    subprocess.run(["git", "archive", "-o", str(archive), BASE, "--", "egg/*.py", "egg/web/*.js",
                    ":!egg/tests", ":!egg/web/vendor/rapier*"], cwd=ROOT, check=True)
    with zipfile.ZipFile(archive) as z:
        z.extractall(folder)
    return folder / "egg"


def cases(offline):
    skills = [f"{key}-{i}" for key in TOOLS for i in range(1 if offline else 5)]
    skills.extend(f"workshop-{i}" for i in range(5, 9))
    random.Random(5427).shuffle(skills)
    skills.extend(f'{task}-0' for task in ('shed', 'bridge', 'tower', 'street'))
    return (["wardrobe-0", "wardrobe-1"] + [f"{key}-{i}" for i in range(1 if offline else 12) for key in ("jump", "lever")] +
            [f"talk-{i}" for i in range(1 if offline else 3)] +
            [f"order-{i}" for i in range(1 if offline else 12)] + skills +
            [f"reply-{i}" for i in range(1 if offline else 16)] + [f"phone-{i}" for i in range(4)])


def main(args):
    WORK.mkdir(exist_ok=True)
    egg = prepare() if args.before else ROOT / "egg"
    sys.path.insert(0, str(egg))
    import life
    import inference
    import studio

    deadline = time.monotonic() + 575
    room, model = 16384, "offline"
    if args.live:
        def loaded():
            return [m for m in studio.request("/api/v0/models").get("data", [])
                    if m.get("id") == MODEL and m.get("state") == "loaded" and m.get("type") in ("llm", "vlm")]
        running = loaded()
        if not running:
            print("No loaded local language model. No questions sent.")
            return 2
        model = running[0]["id"]
        room = min(48000, int(running[0].get("loaded_context_length") or 0))
        if not model or room < 1:
            raise RuntimeError("Cannot confirm loaded instance or context")
        server = inference._Studio(model, model, model, 1, room, running[0]["type"] == "vlm", False, seen=time.monotonic())
        server.alive = lambda: any(m.get("id") == model for m in loaded())
        inference._server = server
        request = server.request

        def checked(path, payload, timeout, **kwargs):
            if path != "/v1/chat/completions" or not server.alive():
                raise RuntimeError("Loaded model changed")
            left = deadline-time.monotonic()
            if left < 15:
                raise TimeoutError("Slot limit")
            answer = request(path, payload, min(timeout, left), **kwargs)
            traces.append(dict(raw=answer["choices"][0]["message"].get("content"), usage=answer.get("usage", {})))
            return answer
        server.request = checked
    else:
        inference.room = lambda: room

        def measure(messages, schema, **kw):
            # Exercise the prompt boundary. Never count fixture choices as live decisions.
            traces.append(dict(chars=sum(len(m["content"]) for m in messages),
                               head=len(messages[0]["content"]), grammar=len(json.dumps(inference._wire(schema)))))
            kind, case = row["kind"], row["id"].split("-")[0]
            if kind == "choose":
                return dict(wish=1, accept=True) if case in TOOLS or case in PC_CASES else dict(do="nothing", minutes=1)
            if kind == "line":
                return dict(then="leave")
            if kind == "code":
                return dict(do="leave")
            if kind in ("stroke", "phrase", "site"):
                return dict(then="give up")
            return dict(mind="pass")
        inference.decide = measure

    profile = "before" if args.before else "after"
    folder = WORK / (args.run if args.live else "mind-offline") / profile
    folder.mkdir(parents=True, exist_ok=True)
    if args.only == "model" and not args.before:
        from model_mind import run
        row, traces = dict(kind="code", id="model"), []
        return run(life, args.live, args.live and server.sees, folder, deadline)
    results = folder / "results.jsonl"
    raw = folder / "raw.jsonl"
    previous = []
    if args.live and results.is_file():
        previous = [json.loads(line) for line in results.read_text("utf8").splitlines()]
        if any(r["model"] != model or r["room"] != room for r in previous):
            raise RuntimeError("Use a new run name for another model or context")
    if not args.live:
        for file in (results, raw):
            file.write_text("", "utf8")
    pending = [case for case in cases(not args.live) if not any(r["id"] == case for r in previous)]
    if not args.before and any(k.split("-")[0] == "eyes" for k in args.only.split(",")):
        pending.extend(f"eyes-{i}" for i in range(5) if not any(r["id"] == f"eyes-{i}" for r in previous))
    if args.only:
        if "own-5" in args.only.split(",") and not any(r["id"]=="own-5" for r in previous):
            pending.append("own-5")
        if not args.before and any(v.split('-')[0] == 'arena' for v in args.only.split(',')):
            pending.extend(f"arena-{i}" for i in range(3) if not any(r["id"] == f"arena-{i}" for r in previous))
        pending += [key+"-0" for key in PC_CASES if not any(r["id"] == key+"-0" for r in previous)]
        pending += [f"music-{i}" for i in range(5,8) if f"music-{i}" in args.only.split(",")
                    and not any(r["id"] == f"music-{i}" for r in previous)]
        if not args.before and any(v.split('-')[0] == 'drive' for v in args.only.split(',')):
            pending.extend(case for case in ['drive-0', 'drive-1'] if not any(r['id'] == case for r in previous))
        pending += [f"face-{i}" for i in range(3) if not any(r["id"] == f"face-{i}" for r in previous)]
        pending = [case for case in pending if case in args.only.split(",") or case.split("-")[0] in args.only.split(",")]
    domains = "dress message program roadtrip drawing music own game building workshop".split()
    matrix = [f"{key}-{i}" for i in range(5) for key in domains]
    if args.only in ("matrix", "paired20"):
        chosen = matrix[:20] if args.only == "paired20" else matrix
        pending = [case for case in chosen if not any(r["id"] == case for r in previous)]
    elif args.only:
        pending.extend(case for case in matrix if case not in pending and not any(r["id"] == case for r in previous)
                       and (case in args.only.split(",") or case.split("-")[0] in args.only.split(",")))
    if args.only == "joined1":
        ids = ("drawing-1 workshop-6 computer-0 music-1 computer-1 music-0 "
               "workshop-5 drawing-0 phone-0 phone-1 phone-2 phone-3").split()
        pending = [key for key in ids if not any(q["id"] == key for q in previous)]
    if not pending:
        print("No trials left.")
        return 0
    # Reconstruct only unfinished fictional cases. The original packets, order
    # and elapsed times are part of the record and cost no new model calls.
    resume = {}
    if args.live and raw.exists():
        for line in raw.read_text("utf8").splitlines():
            saved = json.loads(line)
            if saved["id"] in pending and saved.get("replayVersion")==1:
                resume.setdefault(saved["id"], []).append(saved)
    seen = 0
    with subprocess.Popen(["node", "--max-old-space-size=480", str(LAB / "mind_trials.mjs")],
                          cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf8", text=True) as node:
        def send(obj):
            node.stdin.write(json.dumps(obj, allow_nan=False)+"\n")
            node.stdin.flush()
        sketch = render([[.15,.3,.45,.67,"#184947",.01],[.45,.67,.81,.19,"#184947",.01]], folder/"phone-drawing.jpg") if args.live and "phone-2" in pending else None
        send(dict(egg=str(egg), model=model, room=room, cases=pending, turnLimit=args.turns, sees=args.live and server.sees, phoneSketch=sketch))
        last_page = None
        for line in node.stdout:
            row = json.loads(line)
            if "result" in row:
                result = dict(row["result"], model=model, room=room, live=args.live)
                if args.live and result["kind"] == "drawing" and result["artifact"].get("lines"):
                    render(result["artifact"]["lines"], folder/(result["id"]+".jpg"), True)
                screen = result["artifact"].get("monitor") or {}
                if args.live and screen.get("ops"):
                    render({k:screen[k] for k in ("ops","w","h","bg")},folder/(result["id"]+".jpg"),True)
                with results.open("a", encoding="utf8") as out:
                    print(json.dumps(result), file=out)
                print(result["id"], result["stop"], len(result["calls"]), "turns", flush=True)
                seen += 1
                continue
            if time.monotonic() > deadline-35:
                send(dict(stop=True))
                break
            if history := resume.get(row["id"]):
                prior = history.pop(0)
                if (prior["model"],prior["kind"],prior["name"]) != (model,row["kind"],row["c"]["name"]):
                    send(dict(stop=True))
                    raise RuntimeError("Trial replay diverged. Preserve this trace and choose a new run name.")
                send({k:prior[k] for k in ("reply","previews","ms","error") if k in prior})
                continue
            traces = []
            start = time.monotonic()
            response = {}
            if args.live and server.sees and (view := row.get("modelImage")):
                import base64, zlib
                from PIL import Image
                path = folder/(row["id"]+"-model-"+str(time.time_ns())+".jpg")
                pixels = zlib.decompress(base64.b64decode(view["rgba"]))
                Image.frombytes("RGBA", (view["width"],view["height"]), pixels).convert("RGB").save(path,quality=91)
                row["c"]["image"] = "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()
                response["view"] = path.name
            if row["id"].startswith("eyes-") and "image" in row["c"]:
                from look_trials import photograph
                path = folder/(row["id"]+"-view-"+str(time.time_ns())+".jpg")
                row["c"]["image"] = photograph(row["c"]["image"], path)
                response["view"] = path.name
            if args.live and server.sees and row.get("lines"):
                if last_page != row["lines"]:
                    path = folder/(row["id"]+"-view-"+str(time.time_ns())+".jpg")
                    image = render(row["lines"], path)
                    last_page = row["lines"]
                row["c"]["image"] = image
                response["view"] = path.name
            def first(text):
                response.setdefault("previews", []).append(dict(text=text, ms=round(1000*(time.monotonic()-start))))
            try:
                options = dict(first=first) if "first" in inspect.signature(life.think).parameters else {}
                response["reply"] = life.think(row["kind"], row["c"], **options)
            except RuntimeError as error:
                if "turn’s budget" not in str(error):
                    send(dict(stop=True))
                    raise
                response["error"]=str(error)
            except (TimeoutError, OSError):
                send(dict(stop=True))
                raise
            except (KeyError, ValueError, TypeError) as error:
                if not args.live:
                    raise
                response["error"] = str(error)[:200]
            response["ms"] = round(1000*(time.monotonic()-start))
            with raw.open("a", encoding="utf8") as out:
                print(json.dumps(dict(id=row["id"], kind=row["kind"], name=row["c"]["name"], live=args.live,
                                      model=model, replayVersion=1, traces=traces, **response), allow_nan=False), file=out)
            send(response)
        if node.wait(timeout=15):
            raise RuntimeError("World driver failed")
    print(profile, model, seen, "completed,", len(pending)-seen, "remaining")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--before", action="store_true")
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--run", default="live", type=lambda s: s if re.fullmatch("[A-Za-z0-9_-]{1,40}",s) and s!="mind-offline" else parser.error("Choose a simple live run name."))
    parser.add_argument("--turns", type=int, choices=range(1,45), default=16)
    parser.add_argument("--only", default="", help="Case IDs or kinds, separated by commas. joined1 repeats the original 12, matrix runs five in each domain, paired20 repeats the first two per domain.")
    args = parser.parse_args()
    if args.live and not os.environ.get("EGG_MIND_BATCH"):
        env = dict(os.environ, EGG_MIND_BATCH="1")
        sys.exit(subprocess.run([*PY, "../tools/slot.py", "model", "--", *PY, str(Path(__file__).resolve()),
                                 *sys.argv[1:]], cwd=ROOT, env=env).returncode)
    sys.exit(main(args))
