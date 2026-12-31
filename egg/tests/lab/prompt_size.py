"""Builds the real prompt for captured turn contexts, with and without what task memory adds, and reports sizes.

stdin: [{"kind", "c", "answer"}]; stdout: [{"kind", "with", "without"}] in characters of all prompt text."""
import copy
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(EGG))
with patch.dict(os.environ, USERPROFILE=str(EGG.parent / "work"), PATH=""):
    import inference
    import life
    import mind

ADDED = ("recall", "advice", "deepState", "stations")
MARKS = ("worked for you before", "How to use the printer", "You are back at work", "[Earlier material omitted]")


def size(kind, c, answer):
    seen = {}

    def decide(messages, schema, **kw):
        text = "\n".join(m["content"] if isinstance(m["content"], str) else
                         "\n".join(p.get("text", "") for p in m["content"]) for m in messages)
        seen["chars"] = len(text)
        seen["has"] = [k for k in MARKS if k in text]
        return copy.deepcopy(answer)
    mind.clear_pages()
    with patch.object(inference, "room", return_value=16384), patch.object(inference, "decide", side_effect=decide):
        try:
            life.think(kind, copy.deepcopy(c))
        except Exception:
            pass  # The answer of the test may not fit a changed form. The prompt was built before that.
    return seen.get("chars"), seen.get("has", [])


out = []
for turn in json.load(sys.stdin):
    plain = {k: v for k, v in turn["c"].items() if k not in ADDED}
    full, has = size(turn["kind"], turn["c"], turn.get("answer") or {})
    out.append({"kind": turn["kind"], "with": full, "has": has, "without": size(turn["kind"], plain, turn.get("answer") or {})[0]})
json.dump(out, sys.stdout)
