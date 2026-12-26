"""Optional, local-only evaluation. Run from the working copy.
py -3.11 egg/tests/music_trials.py
This acquires the model slot, then a separate browser slot for valid scores.
--status checks only the explicitly loaded model. No model management or auto-load.
"""
from pathlib import Path
import json
import re
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import Request, ProxyHandler, build_opener

ROOT = Path(__file__).resolve().parents[2]
SLOT = ROOT.parent / "tools" / "slot.py"
OUT = ROOT / "work" / "music" / "35B"
sys.path.insert(0, str(ROOT / "egg"))
from ability_music import RULES, INSTRUMENTS

LOCAL = "http://127.0.0.1:1234"
CLIENT = build_opener(ProxyHandler({}))


def request(path, data=None, timeout=5):
    body = None if data is None else json.dumps(data).encode()
    req = Request(LOCAL + path, data=body, headers={"Content-Type": "application/json"})
    with CLIENT.open(req, timeout=timeout) as answer:
        return json.load(answer)


def loaded():
    models = request("/api/v0/models")["data"]
    return next((m["id"] for m in models if m.get("state") == "loaded"
                 and re.search(r"35[.-]?b", m["id"], re.I)), None)


def judge(parts):
    run = subprocess.run(["node", str(ROOT / "egg/tests/music_judge.mjs")],
                         input=json.dumps(parts), text=True, encoding="utf-8",
                         capture_output=True, cwd=ROOT, timeout=10)
    if not run.stdout:
        raise RuntimeError(run.stderr[:280])
    return json.loads(run.stdout)


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def ask(model, who, prompt, baseline):
    if loaded() != model:
        raise RuntimeError("The loaded model changed. Stopping.")
    if baseline:
        rules = ("Original music only. Up to 16 entries, NOTE beats or rest beats. # for sharp, + for a chord. "
                 "Beats 0.25 to 4, bpm 50 to 170. You can leave notes empty.")
        fields = dict(bpm={"type": "integer", "minimum": 50, "maximum": 170},
                      notes={"type": "array", "items": {"type": "string"}, "maxItems": 16})
    else:
        rules = RULES
        fields = dict(instrument={"type": "string", "enum": INSTRUMENTS}, abc={"type": "string", "maxLength": 5200})
    fields["title"] = {"type": "string", "maxLength": 46}
    schema = dict(type="object", properties=fields, required=list(fields), additionalProperties=False)
    payload = dict(model=model, stream=False, temperature=.78, max_tokens=1500,
                   chat_template_kwargs={"enable_thinking": False},
                   messages=[{"role": "system", "content": f"You are {who}. {rules}"},
                             {"role": "user", "content": prompt}],
                   response_format={"type": "json_schema", "json_schema": {
                       "name": "score", "strict": True, "schema": schema}})
    content = request("/v1/chat/completions", payload, 75)["choices"][0]["message"]["content"]
    return json.loads(content)


def trial(model, stem, who, prompt, deadline, peer=None, baseline=False):
    path = OUT / (stem + ".json")
    if path.exists():
        cached = json.loads(path.read_text(encoding="utf-8"))
        if cached.get("model") != model:
            raise RuntimeError("Existing trial used a different model. Keep those results separate.")
        return cached
    attempts = len(list(OUT.glob(stem + "-attempt*.json")))
    for index in range(attempts, 3):
        if time.monotonic() + 85 > deadline:
            print("Slot budget reached. Run again to resume the remaining trials.")
            return None
        reply = ask(model, who, prompt, baseline)
        reply["by"] = who
        save(OUT / f"{stem}-attempt{index + 1}.json", reply)
        if not reply.get("abc" if not baseline else "notes"):
            print(stem, "chose silence")
            return None
        parts = [peer, reply] if peer else [reply]
        result = judge(parts)
        if "error" not in result:
            result.update(parts=parts, model=model)
            save(path, result)
            if not baseline:
                (OUT / (stem + ".abc")).write_text("\n\n".join(
                    f"% {p['by']} · {p['instrument']}\n{p['abc']}" for p in parts), encoding="utf-8")
            print(stem, result["metrics"], flush=True)
            return result
        print(stem, result["error"], flush=True)
        prompt += "\nYour last result was " + json.dumps(reply, ensure_ascii=False)
        prompt += "\nMeasured problem: " + result["error"] + " You may revise or choose silence."
    return None


def compose(status_only):
    try:
        model = loaded()
    except (URLError, TimeoutError, KeyError, ValueError) as exc:
        print("LM Studio status unavailable:", str(exc)[:150])
        return 2
    if not model:
        print("No loaded 35B model. No inference attempted.")
        return 2
    print("A 35B model is loaded.")
    if status_only:
        return 0
    OUT.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + 850
    goal = ("If you wish, compose an original solo piece for one playable instrument of your choice. "
            "Choose the subject and form yourself. It is for an all-ages stream. No existing songs or real people. ")
    for i in range(10):
        who, mate = ("Leo", "Nia") if i % 2 == 0 else ("Nia", "Leo")
        solo = trial(model, f"solo{i + 1:02}", who, goal + "Use ABC. Aim for about 8 bars.", deadline)
        if i < 3 and solo:
            prompt = ("If you wish, write your own playable part in ABC on another instrument to join " + who +
                      ". Match their duration, meter and tempo. Return only your part. What you hear: " + solo["result"] +
                      "\nTheir notation:\n" + solo["parts"][0]["abc"])
            trial(model, f"duo{i + 1:02}", mate, prompt, deadline, solo["parts"][0])
        if time.monotonic() + 85 > deadline:
            break
    for i in range(3):
        trial(model, f"old{i + 1:02}", ("Leo", "Nia")[i % 2], goal, deadline, baseline=True)
    return 0


def main():
    if "--inside" in sys.argv:
        return compose("--status" in sys.argv)
    args = [sys.executable, "-X", "utf8"]
    cmd = args + [str(SLOT), "model", "--"] + args + [__file__, "--inside", *sys.argv[1:]]
    code = subprocess.call(cmd, cwd=ROOT)
    if code or "--status" in sys.argv:
        return code
    scores = sorted(p for p in OUT.glob("*.json") if re.fullmatch(r"(?:solo|duo|old)\d\d", p.stem))
    todo = [str(p) for p in scores if not p.with_suffix(".wav").exists()]
    if todo:
        subprocess.run(args + [str(SLOT), "browser", "--"] + args +
                       [str(ROOT / "egg/tests/audio_render.py"), *todo], check=True, cwd=ROOT)
    save(OUT / "metrics.json", {p.stem: json.loads(p.read_text(encoding="utf-8"))["metrics"] for p in scores})
    return 0 if len(scores) >= 13 and all((OUT / f"{k}{i + 1:02}.wav").exists()
                                        for k, count in (("solo", 10), ("duo", 3)) for i in range(count)) else 1


if __name__ == "__main__":
    raise SystemExit(main())

