"""Offline evidence index. Run with one or more directories holding results.jsonl
and raw.jsonl. Redirect stdout to a separate report. The originals stay intact.
Flags describe missing evidence, never semantic success or intent.
"""
import argparse
from collections import defaultdict
from itertools import groupby
import json
from pathlib import Path
import sys


def rows(path):
    with path.open(encoding="utf-8-sig") as stream:
        for number, line in enumerate(stream, 1):
            if line.strip():
                try:
                    yield number, json.loads(line)
                except ValueError as error:
                    raise ValueError(f"{path}:{number}: {error}") from error


def short(value, limit=100):
    text = " ".join(str(value).split())
    return text if len(text) <= limit else text[:limit] + "…"


def sequence(values):
    parts = []
    for label, group in groupby(values):
        n = sum(1 for _ in group)
        parts.append(label if n == 1 else f"{label} ×{n}")
    return " → ".join(parts) or "—"


def action(answer):
    if not isinstance(answer, dict):
        return "?"
    if answer.get("closeFromRecord"):
        return "closeFromRecord"
    if isinstance(answer.get("steps"), list):
        label = " + ".join(map(action, answer["steps"])) or "empty steps"
    elif isinstance(answer.get("strokes"), list):
        label = f"draw({len(answer['strokes'])})"
    elif isinstance(answer.get("workshop"), dict):
        ops = answer["workshop"].get("ops") or []
        label = "workshop " + ",".join(str(o.get("op", "?")) for o in ops if isinstance(o, dict))
    else:
        label = str(answer.get("do") or answer.get("action") or ("program" if answer.get("program") else "—"))
        if label == "say":
            label += " " + short(answer.get("text", ""), 84)
        for key in ("activity", "command", "outfit", "name", "to", "target", "at"):
            if answer.get(key):
                label += " " + short(answer[key], 44)
                break
        if label == "—":
            label = short(list(answer))
    return label + (" [finish]" if answer.get("finished") or answer.get("then") == "finished" else "")


def attempts(calls):
    for line, call in calls:
        traces = call["traces"]
        for index, trace in enumerate(traces, 1):
            try:
                raw = json.loads(trace["raw"])
            except (ValueError, TypeError):
                yield f"L{line}.{index} non-JSON"
            else:
                if index < len(traces) or call.get("error") or (call.get("reply") or {}).get("closeFromRecord"):
                    yield f"L{line}.{index} {short(action(raw))}"
        if call.get("error"):
            yield short(call["error"])


def evidence(row):
    checks, art = row.get("checks", {}), row["artifact"]
    skip = {"by", "turns", "stop", "closed", "refusals", "needsReview", "output"}
    facts = [f"{k}={short(v)}" for k, v in checks.items() if k not in skip and v != ""]
    for key in ("programs", "cells", "forms", "things", "songs"):
        if key in art:
            facts.append(f"{key}={len(art[key])}")
    for key in ("x", "z", "speed", "goal", "changed", "layers", "summary", "chair"):
        if key in art:
            facts.append(f"{key}={short(art[key])}")
    if "programs" in art:
        facts.append(f"keys={short(row.get('keys'))}")
    if "output" in checks or "monitor" in art:
        output = (art.get("monitor") or {}).get("out", checks.get("output"))
        facts.append(f"output={output!r}")
    for msg in art.get("messages", []):
        facts.append(f"{msg['from']} → {msg['to']} {msg['text']!r} picture={msg.get('hasPicture')}")
    return "  ".join(facts)


def review(folder):
    results = list(rows(folder / "results.jsonl"))
    by_id, usage = defaultdict(list), defaultdict(list)
    raw_count = 0
    for line, call in rows(folder / "raw.jsonl"):
        by_id[call["id"]].append((line, call))
        raw_count += 1
        for trace in call["traces"]:
            usage[call["kind"]].append((trace.get("usage") or {}).get("prompt_tokens"))
    print(f"\n{folder} — {len(results)} results, {raw_count} calls, {sum(map(len, usage.values()))} traces")
    print("Prompt tokens across all attempts, including retries and calls without results")
    for kind, counts in sorted(usage.items()):
        known = [v for v in counts if v is not None]
        stats = f"sum {sum(known)}, mean {sum(known)/len(known):.1f}, max {max(known)}" if known else "unavailable"
        print(f"  {kind}  {len(counts)} traces, {stats}, {len(counts)-len(known)} missing")
    print("Review flags are leads only. Attempts include retries, errors and fallback replies.")
    seen = set()
    for number, row in results:
        case = row["id"]
        if case in seen:
            raise ValueError(f"{folder}: duplicate result id {case}, cannot join traces safely")
        seen.add(case)
        calls = by_id.pop(case, [])
        checks = row.get("checks", {})
        state = checks.get("closed") or (row["tasks"][-1][0] if row["tasks"] else None)
        flags = []
        if len(calls) != len(row["calls"]):
            flags.append("call count mismatch")
        if state == "done" and checks.get("ran") is False:
            flags.append("done without recorded run")
        if row["words"] and checks.get("ran") is False:
            flags.append("words without recorded run")
        if state == "done" and any(o.get("ok") is False for o in row["ops"][-1:]):
            flags.append("last operation failed")
        count = sum(len(c["traces"]) for _, c in calls)
        print(f"\n{number}. {case}  {state} / {row['stop']}  {len(calls)} calls, {count} traces, "
              f"{checks.get('refusals')} recorded refusals", *flags, sep=" | ")
        print("  Order", row.get("brief", "(brief absent)"))
        print("  Replies", sequence(action(c.get("reply")) for _, c in calls))
        print("  Ops", sequence(o["op"] + ("" if o["ok"] else " FAILED") for o in row["ops"]))
        print("  Evidence", evidence(row))
        if row["words"]:
            print("  Spoken", sequence(short(w["text"], 140) for w in row["words"]))
        if row["tasks"]:
            print("  Record", short(row["tasks"], 220))
        issues = list(attempts(calls)) + [short(e) for e in row["errors"]]
        issues.extend(short(o["result"]) for o in row["ops"] if o["ok"] is False)
        if issues:
            print("  Attempts / errors", " | ".join(dict.fromkeys(issues)))
        if row["feedback"]:
            print("  Feedback", sequence(short(f, 76) for f in row["feedback"]))
    for case, calls in by_id.items():
        print(f"\n{case}  no result yet, {len(calls)} calls", *attempts(calls))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="+", type=Path)
    sys.stdout.reconfigure(encoding="utf-8")
    for directory in parser.parse_args().folders:
        review(directory)
