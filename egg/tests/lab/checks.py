"""Run from the working copy with py -3.11 -X utf8 egg/tests/lab/checks.py [--models /bodies/]."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "work"
VOICE = ROOT.parent / "share" / "voice"
MAP = "sil aa aa oh E RR ih ou oh aa oh aa sil RR nn SS CH TH FF DD kk PP".split()
LIMITS = dict(palm=15, sole=10, sink=3, slide=10)
SIZE = 512


def clip(who):
    """Use the first PP → open vowel with a strong release in each known recording."""
    name = {"leo": "leo-repeat", "nia": "nia-plain"}[who]
    raw = json.loads((VOICE / (name + ".json")).read_text("utf8"))
    with wave.open(str(VOICE / (name + ".wav"))) as f:
        hz = f.getframerate()
        if (f.getnchannels(), f.getsampwidth()) != (1, 2):
            raise ValueError("Expected mono PCM16")
        samples = np.frombuffer(f.readframes(f.getnframes()), "<i2")
    if samples.nbytes != raw["bytes"]:
        raise ValueError("Audio and timeline lengths differ")
    samples = samples.astype(float)
    track = [[round(int(e[2]) * 500 / hz, 2), MAP[e[-1]]] for e in raw["events"] if e[0] == "viseme"]
    i = next(i for i in range(1, len(track)) if track[i-1][1] == "PP" and track[i][1] == "aa")
    close, onset, end = (track[j][0] for j in (i-1, i, i+1))
    # Anchor the opening to an acoustic rise in the WAV, independent of the face response.
    ts = np.arange(onset-30, min(end, onset+90), 5)
    rms = np.array([np.mean(samples[round(t*hz/1000):round((t+5)*hz/1000)] ** 2)**.5 for t in ts])
    if rms.max() < 100 or rms.max() < 3*rms.min():
        raise ValueError("No distinct vowel onset in " + name)
    threshold = rms.min()+.20*(rms.max()-rms.min())
    actual = next(float(t) for j, t in enumerate(ts[:-1]) if min(rms[j:j+2]) >= threshold)
    return track[:i+5], dict(clip=name, closeMs=close, vowelMs=onset, acousticMs=actual, endMs=end)


def lip_result(ref, rows):
    def first(col, at):
        return next((r for r in rows if at-90 <= r[0] <= at+110 and r[col] >= .4), None)
    shut, opened = first(1, ref["closeMs"]), first(2, ref["vowelMs"])
    result = {**ref, "closedErrorMs": None, "openErrorMs": None, "motionMm": None}
    if shut:
        result["closedErrorMs"] = round(shut[0]-ref["closeMs"], 2)
    if opened:
        result["openErrorMs"] = round(opened[0]-ref["acousticMs"], 2)
    if shut and opened and len(shut) == len(opened) == 6:
        result["motionMm"] = round(math.dist(shut[3:], opened[3:]), 2)
    result["pass"] = bool(shut and opened and opened[0] > shut[0] and (result["motionMm"] or 0) > .2
                          and max(abs(result["closedErrorMs"]), abs(result["openErrorMs"])) < 80)
    return result


def views(who, models, track, ref, modules=""):
    prefix = f"who={who}&models={models}&" + (f"modules={modules}&" if modules else "")
    cases = [(f"cam={cam}&light={light}", [f"{cam.title()} / {light}"])
             for cam in ("face", "side") for light in ("day", "warm", "night")]
    a = (ref["closeMs"] + ref["vowelMs"])/2000
    b = (ref["vowelMs"] + ref["endMs"])/2000
    data = json.dumps(track, separators=(",", ":"))
    cases += [(f"task=speech&cam=face&track={data}&at={ref['vowelMs']}@{a:.4f},{b:.4f}", ["Speech / PP", "Speech / aa"]),
              ("task=pose&cam=body@3.5", ["Joint test"]),
              ("task=walk&cam=body@0.35,1.05", ["Walk / 0.35 s", "Walk / 1.05 s"]),
              ("task=sit&cam=body@1.35", ["Bench / 1.35 s"])]
    return [prefix+v for v, _ in cases], [label for _, labels in cases for label in labels]


def sheet(src, who, labels):
    w, h = SIZE, SIZE+40
    dst = Image.new("RGB", (3*w, 4*h), "#20232b")
    draw = ImageDraw.Draw(dst)
    font = ImageFont.load_default(size=21)
    with Image.open(src) as im:
        if im.size != (4*SIZE, 3*SIZE) or len(labels) != 12:
            raise ValueError("Comparison sheet incomplete")
        for i, label in enumerate(labels):
            x, y = (i % 4)*SIZE, (i//4)*SIZE
            u, v = (i % 3)*w, (i//3)*h
            dst.paste(im.crop((x, y, x+SIZE, y+SIZE)), (u, v))
            draw.text((u+14, v+SIZE+7), who.title()+"   /   "+label, font=font, fill="white")
    dst.save(OUT / f"{who}-comparison.jpg", quality=95)
    dst.thumbnail((768, 768))
    dst.save(OUT / f"{who}-review.jpg", quality=92)


def issues(case):
    bad = []
    for key, limit in LIMITS.items():
        value = case["max"].get(key)
        if value and value["mm"] > limit:
            bad.append(f"{key} > {limit} mm")
    for k, v in case["angles"].items():
        if v["reversed"] or v["over"]:
            bad.append(k+" reversed or outside limits")
        if v["straight"] and not v["samples"]:
            bad.append(k+" never bent toward engine pole")
    if case.get("cloth") and case["cloth"]["pairs"]:
        bad.append("review skin/cloth intersections")
    return bad


def check(who, models):
    track, ref = clip(who)
    folder = ROOT.parent/"share"/"bodies" if models else ROOT/"egg"/"web"/"models"
    modules = [m for m in ("human", "motion", "face", "soft", "express") if models and (folder/(m+".js")).is_file()]
    files = [folder/(who+".glb"), *(folder/(m+".js") for m in modules)]
    def identity():
        return {f.name: hashlib.sha256(f.read_bytes()).hexdigest()[:16] for f in files}
    assets = identity()
    queries, labels = views(who, models, track, ref, ",".join(modules))
    src = OUT / (who+"-raw.jpg")
    args = [sys.executable, "-X", "utf8", "../tools/shot.py", ".", str(src.relative_to(ROOT)), *queries,
            "--page", "tests/lab/checks.html", "--size", str(SIZE), "--js", "window.lab.check()"]
    proc = subprocess.run(args, cwd=ROOT, capture_output=True, encoding="utf8", timeout=620)
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout)[-700:])
    rows = [json.loads(s) for s in proc.stdout.splitlines()]
    meta = rows.pop()
    if meta.get("errors") or len(rows) != len(queries):
        raise RuntimeError(str(meta.get("errors") or "Missing views")[:700])
    if assets != identity():
        raise RuntimeError("Assets changed while rendering. Repeat this sheet.")
    sheet(src, who, labels)
    tests = {r.pop("task"): r for r in rows if r["task"] != "portrait"}
    tests["speech"] = lip_result(ref, tests["speech"]["speech"])
    bad, missing = [], []
    if not tests["speech"]["pass"]:
        bad.append("missing, static or mistimed PP/aa response")
    if not tests["walk"]["swing"] or tests["walk"]["travel"] < .1 or not tests["sit"]["seated"]:
        bad.append("engine missed walk or seat")
    for task in ("pose", "walk", "sit"):
        row = tests[task]
        bad += [task+": "+reason for reason in issues(row)]
        if not row["cloth"] or not row["frames"] or set(LIMITS)-set(row["max"]):
            missing.append(task+" coverage")
    for side in ("left", "right"):
        for joint in ("Elbow", "Knee"):
            if not tests["pose"]["angles"].get(side+joint, {}).get("samples"):
                missing.append(side+joint+" bend")
    return dict(who=who, assets=assets, tests=tests, failures=bad, unverified=missing,
                status="fail" if bad else "unverified" if missing else "pass")


def self_test():
    subprocess.run(["node", "egg/tests/lab/measure.mjs"], cwd=ROOT, check=True)
    for who in ("leo", "nia"):
        track, ref = clip(who)
        assert len(views(who, "", track, ref)[1]) == 12
        for offset in (0, 79, -80, 80):
            rows = [[ref["closeMs"]+offset, 1, 0, 0, 0, 0], [ref["acousticMs"]+offset, 0, 1, 0, 2, 0]]
            assert lip_result(ref, rows)["pass"] == (abs(offset) < 80)
            assert not lip_result(ref, rows[:1])["pass"]
    case = dict(max={}, angles={}, cloth={"pairs": 0})
    assert not issues(case)
    for key, mm in [("palm", 20), ("sole", 11), ("sink", 5), ("slide", 20)]:
        assert issues({**case, "max": {key: {"mm": mm}}}) == [f"{key} > {LIMITS[key]} mm"]
    assert issues({**case, "cloth": {"pairs": 1}})
    print("Contact limits, geometry, real PCM onsets, missing phoneme and ±80 ms boundary: fail 0")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", choices=("", "/bodies/"), default="")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        sys.exit()
    OUT.mkdir(exist_ok=True)
    report = dict(version=1, models=args.models or "local", limitsMm=LIMITS, cases=[],
                  timing="Offline SAPI closure + PCM onset vs face response at 60 Hz. Live playback untested.")
    for name in ("leo", "nia"):
        try:
            result = check(name, args.models)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, KeyError, StopIteration) as exc:
            result = dict(who=name, status="unverified", unverified=[repr(exc)])
        report["cases"].append(result)
        print(name, result["status"], result.get("failures", []), result["unverified"], flush=True)
        (OUT/"checks.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    statuses = {r["status"] for r in report["cases"]}
    sys.exit(1 if "fail" in statuses else 2 if "unverified" in statuses else 0)
