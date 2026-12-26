"""Serial, first-decision trials. In a quiescent *already loaded* process, with tests on sys.path:

    import locked
    profile = lambda: locked.loaded_profile(life)
    cases = locked.load_cases(profile()["room"])
    result = locked.run(cases, life.think, profile, out="work/locked-35b")

Use a fresh output directory for each model/run. No independent backend or model imports.
Cold/warm mean first/repeated input within this run. The actual model cache is untouched.
"""
from collections import Counter, defaultdict
from functools import lru_cache
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import subprocess
from time import perf_counter_ns

EGG = Path(__file__).resolve().parents[1]
ROOT = EGG.parent
WORK = ROOT / "work"
CONTROLS = {"pass", "decline", "later", "think", "help", "attend"}
TARGETS = ("target", "with", "together", "who", "around", "at", "to", "where", "what")
DELIVERY = ("say", "reply", "express", "tone", "unknown")
START_KEYS = {"outside build":"site", "tic-tac-toe":"game", "telescope":"stargaze", "walk":"outside"}
# A review aid, never an automatic truth score. None of the trials execute a reply.
CLAIM = re.compile(r"\b(?:I(?:'ve| have)? (?:fixed|made|built|jumped|finished|repaired|did|completed)|"
                   r"it(?:'s| is) (?:fixed|done|working)|all done)\b|^done[.!]?$", re.I)


def _bytes(data):
    # Insertion order matters: the model may see arrays and object keys in this order.
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


@lru_cache(maxsize=16)
def _digest(path, modified_ns, size):
    return sha256(path.read_bytes()).digest()


def _version():
    h = sha256()
    for name in ("life", "act", "mind", "hands", "resident", "resident_help", "express", "make", "safety", "inference"):
        path = EGG / (name + ".py")
        try:
            stat = path.stat()
        except FileNotFoundError:
            continue
        h.update(name.encode() + _digest(path, stat.st_mtime_ns, stat.st_size))
    return h.hexdigest()


def loaded_profile(life):
    """Read fields only. In particular status() and alive() can trigger model discovery."""
    backend = life.inference
    server = backend._server
    if server is None or (hasattr(server, "process") and server.process.poll() is not None):
        raise RuntimeError("No loaded backend")
    return dict(ready=True, model=server.model, room=backend.room(), vision=server.sees,
                engine=server.engine, slots=server.slots, instance=id(server))


def load_cases(room=48000):
    data = subprocess.check_output(["node", str(Path(__file__).with_name("locked_cases.mjs")),
                                    "--json", str(room)], cwd=ROOT)
    return json.loads(data)


def _lock(profile):
    p = profile()
    if not (isinstance(p, dict) and p.get("ready") is True and isinstance(p.get("model"), str)
            and p["model"].strip() and isinstance(p.get("room"), int) and p["room"] > 0
            and isinstance(p.get("vision"), bool)):
        raise RuntimeError("Missing loaded backend, model, room or vision")
    # Never persist arbitrary backend attributes. Compare the entire injected profile.
    return _bytes(p)


def _decision(kind, raw):
    # life.think already validates the schema. Keep public choices, never notebooks,
    # plans, working memory text, thoughts, program text, or exception messages.
    if not isinstance(raw, dict) or not raw:
        raise ValueError("Expected a checked decision")
    mode = raw.get("mode")
    if mode is not None and mode not in CONTROLS:
        raise ValueError("Unknown control")
    if mode is None and not raw.get({"choose":"do", "hear":"kind"}.get(kind, "steps")):
        if not (kind == "act" and "then" in raw):
            raise ValueError("Missing decision")
    keys = DELIVERY + ("mode", "seconds", "kind", "when", "finished", "then", "do",
                       "with", "target", "posture", "wish", "minutes", "accept")
    d = {k:raw[k] for k in keys if k in raw}
    if mode == "help":
        d["text"] = raw.get("text", "")
    if raw.get("edits"):
        d["edits"] = [{k:e[k] for k in ("focus", "slot") if k in e} for e in raw["edits"]]
    if "steps" in raw:
        d["steps"] = []
        for step in raw["steps"]:
            if not step.get("do"):
                raise ValueError("Missing verb")
            keys = DELIVERY + TARGETS + ("do", "activity", "posture", "times", "seconds", "count",
                                         "degrees", "forward", "right", "how", "power", "poses", "run")
            row = {k:step[k] for k in keys if k in step}
            if step["do"] in ("say", "ask"):
                row["text"] = step.get("text", "")
            d["steps"].append(row)
    return json.loads(_bytes(d))


def _review(case, d, speech):
    c = case["context"]
    people = set(c.get("people", []))
    small = set(c.get("small", []))
    rides = set(c.get("rides", []))
    things = people | small | rides | set(c.get("places", []))
    focus = {e["id"] for e in c.get("attention", {}).get("targets", [])}
    flags = set()
    for e in d.get("edits", []):
        if e.get("focus") and e["focus"] not in focus or "slot" in e and e["slot"] not in range(4):
            flags.add("invalid_reference")
    if d.get("wish") and d["wish"] not in c.get("wishIds", []):
        flags.add("invalid_reference")
    if d.get("do") and c.get("options") and d["do"] not in c["options"]:
        flags.add("unavailable_activity")
    hands = 2 if c.get("full") else int(bool(c.get("holding")))
    jumps = 0
    for row in [d, *d.get("steps", [])]:
        op = row.get("do")
        activity = row.get("activity", op)
        for k in TARGETS:
            v = row.get(k)
            if not v or k in ("with", "together") and v == "alone":
                continue
            if k in ("who", "with", "together"):
                allowed = people - ({"You"} if k != "who" or op == "ask" else set())
            elif k == "target":
                keys = {v:k for k,v in c.get("activityNames", {}).items()}
                key = keys.get(activity, START_KEYS.get(activity, activity))
                choices = c.get("targetsByActivity", {})
                allowed = choices.get(key, choices.get(activity, []))
            elif k == "what":
                if op in ("take from chest", "put in chest"):
                    continue  # A free-form inventory description, not an object ID.
                allowed = {"take":small, "ride":rides, "use":c.get("usable", []),
                           "set text":c.get("labels", [])}.get(op, things)
            elif k == "where":
                allowed = ("table", "piano", "computer", "kitchen", "game table", "bench", "big board", "floor")
            else:
                allowed = things | ({"nothing"} if op == "use" else set())
            if v not in allowed:
                flags.add("unavailable_target")
        if op == "take":
            if hands == 2:
                flags.add("hands_full")
            hands = min(2, hands + 1)
        if op in ("drop", "give", "throw", "put on", "eat"):
            hands = max(0, hands - 1)
        if op == "jump":
            jumps += row.get("times", 1)
    if case["case"] == "order" and jumps != 3:
        if jumps > 3 or d.get("finished"):
            flags.add("order_count")
        elif jumps:
            flags.add("partial_order")
    if any(CLAIM.search(s) for s in speech):
        flags.add("check_success_claim")
    return sorted(flags)


def _measure(case, d):
    rows = [d, *d.get("steps", [])]
    speech = [s for row in rows for s in (row.get("say"), row.get("reply"),
              row.get("text") if row.get("do") in ("say", "ask") else None) if s and s.strip()]
    cues = any(r.get("express") or r.get("tone") for r in rows)
    mode = d.get("mode") or d.get("kind") or case["kind"]
    # Ordered actions and offered identifiers only. Prose, timing and facial nuance
    # must not turn paraphrases of the same decision into new action signatures.
    actions = []
    if mode == "help":
        actions.append(["help", d.get("text")])
    actions.extend(["focus", e["focus"]] for e in d.get("edits", []) if "focus" in e)
    for row in rows:
        refs = {k:row[k] for k in TARGETS if row.get(k) and row[k] != "alone"
                and not (k == "what" and "chest" in row.get("do", ""))}
        verb = row.get("do")
        if verb or refs:
            actions.append([verb, row.get("activity"), refs])
    signature = [mode, actions, bool(speech)]
    flags = _review(case, d, speech)
    idle = (mode in ("pass", "talk", "choose") and d.get("do") in (None, "nothing")
            and d.get("posture") in (None, "keep") and not d.get("steps"))
    metrics = dict(silent=not speech, no_op=idle and not (speech or cues or d.get("edits")),
                   decline=mode in ("decline", "no"), deferral=mode == "later", help=mode == "help",
                   focus=any("focus" in e for e in d.get("edits", [])), cues=cues,
                   legal_targets="unavailable_target" not in flags)
    return dict(speech=speech, signature=signature, review=flags, metrics=metrics,
                deferred_seconds=d.get("seconds", 0) if mode == "later" else 0)


def _stats(rows):
    good = [r for r in rows if not r["error"]]
    errors = Counter(r["error"] for r in rows if r["error"])
    elapsed = sorted(r["elapsed_ms"] for r in rows)
    percentile = lambda q: elapsed[math.ceil(len(elapsed)*q)-1]
    return dict(trials=len(rows), valid=len(good), errors=sum(errors.values()),
                error_rate=sum(errors.values())/len(rows), invalid=errors["invalid"],
                timeout=errors["timeout"], p50_ms=percentile(.50), p95_ms=percentile(.95),
                deferred_seconds=sum(r["deferred_seconds"] for r in good))


def _summary(rows):
    good = [r for r in rows if not r["error"]]
    signatures = Counter(_bytes(r["signature"]) for r in good)
    spoken = [tuple(" ".join(s.casefold().split()) for s in r["speech"]) for r in good if r["speech"]]
    examples = {}
    for r in good:
        examples.setdefault(_bytes(r["signature"]), dict(trial=r["trial"], decision=r["decision"]))
    metrics = {key:sum(r["metrics"][key] for r in good) for key in good[0]["metrics"]} if good else {}
    return dict(**_stats(rows), counts_over_valid=metrics,
                rates_over_valid={k:v/len(good) for k,v in metrics.items()},
                review_counts=dict(Counter(flag for r in good for flag in r["review"])),
                signatures=len(signatures), modal_share=max(signatures.values())/len(good) if good else None,
                spoken=len(spoken), duplicate_speech=len(spoken)-len(set(spoken)),
                examples=list(examples.values()))


def _sample(think, case, trial, fingerprint):
    kind, c = case["kind"], case["context"]
    row = dict(case=case["case"], resident=case["resident"], kind=kind, trial=trial,
               input_sha256=fingerprint, phase="cold" if trial == 1 else "warm",
               decision=None, error=None)
    args = json.loads(_bytes(c))
    start = perf_counter_ns()
    try:
        checked = think(kind, args)
    except TimeoutError:
        row["error"] = "timeout"
    except (ValueError, TypeError, KeyError, IndexError):
        row["error"] = "invalid"
    except RuntimeError as exc:
        if "exceeded this turn" in str(exc):
            row["error"] = "invalid"
        elif "too many minds" in str(exc).lower() or "timed out" in str(exc).lower():
            row["error"] = "timeout"
        else:
            raise  # A missing or changed backend must abort the run.
    finally:
        row["elapsed_ms"] = round((perf_counter_ns()-start)/1e6, 3)
    if not row["error"]:
        try:
            decision = _decision(kind, checked)
            row.update(_measure(case, decision), decision=decision)
        except (ValueError, TypeError, KeyError, AttributeError, IndexError):
            row["error"] = "invalid"
    return row


def run(cases, think, profile, *, repeats=10, out):
    """Lock ordered JSON once. Alternate cases and residents, never retry or apply decisions."""
    if not isinstance(repeats, int) or repeats < 1 or not callable(think):
        raise ValueError("Expected a positive repeat count and an injected think")
    profile_bytes, version = _lock(profile), _version()
    p = json.loads(profile_bytes)
    # A process identity catches a server swap but is not part of a reproducible input.
    settings = _bytes({k:v for k,v in p.items() if k != "instance"})
    locked = {}
    for case in cases:
        c = dict(case["context"])
        c.pop("crew", None)
        if "roomy" in c and c["roomy"] != (p["room"] >= 13000):
            raise ValueError("Rebuild cases with load_cases(profile()['room'])")
        key = case["case"], case["resident"]
        if key in locked or c.get("name") != key[1]:
            raise ValueError("Duplicate condition or incorrect resident")
        data = _bytes({**case, "context":c})
        request = _bytes([case["kind"], c])
        locked[key] = (data, sha256(settings + version.encode() + request).hexdigest())
    if not locked:
        raise ValueError("No cases")
    folder = (ROOT / out).resolve()
    if WORK.resolve() not in folder.parents:
        raise ValueError("Choose a new run directory under work/")
    folder.mkdir(parents=True, exist_ok=False)
    groups, timing, rows = defaultdict(list), defaultdict(list), []
    with (folder / "trials.jsonl").open("xb") as log:
        for trial in range(1, repeats+1):
            for key, (data, digest) in locked.items():
                case = json.loads(data)
                if _bytes(case) != data or _lock(profile) != profile_bytes or _version() != version:
                    raise RuntimeError("Locked input, backend profile or prompt/schema changed")
                row = _sample(think, case, trial, digest)
                if _lock(profile) != profile_bytes or _version() != version:
                    raise RuntimeError("Backend profile or prompt/schema changed during decision")
                log.write(_bytes(row) + b"\n")
                log.flush()
                groups[key].append(row)
                timing[row["kind"], row["phase"]].append(row)
                rows.append(row)
    result = dict(model=p["model"], room=p["room"], vision=p["vision"], prompt_schema_sha256=version,
                  phase_definition="First observed input per condition is cold, repeats warm. No cache reset.",
                  overall=_summary(rows),
                  timing=[dict(model=p["model"], kind=k, phase=phase, **_stats(rs))
                          for (k,phase),rs in timing.items()],
                  conditions=[dict(case=k, resident=n, **_summary(rs)) for (k,n),rs in groups.items()])
    (folder / "summary.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result
