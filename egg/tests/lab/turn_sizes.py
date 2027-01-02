"""Sizes of the real prompts for captured turn contexts (turn_contexts.mjs). No model is called.

stdin: [{"kind","c","answer"}]. Prints one row per turn kind, or with --json every turn. --show KIND prints the last
prompt of that kind. Text is what the model reads. The form is the decoder's grammar: the model never reads it."""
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


class _Stop(Exception):
    pass


def built(kind, c, room=16384):
    """The messages and the answer form of one turn, and what the size limit took away."""
    seen, cut = {}, []
    trim = mind._trim

    def spy(text, limit, tail=0):
        out = trim(text, limit, tail)
        if out != text:
            cut.append(len(text) - len(out))
        return out

    def decide(messages, schema, **_):
        seen.update(messages=messages, schema=schema)
        raise _Stop

    with patch.object(inference, "room", return_value=room), patch.object(inference, "decide", side_effect=decide), \
            patch.object(inference, "warm", return_value=False), patch.object(mind, "_trim", spy):
        try:
            life.think(kind, copy.deepcopy(c))
        except _Stop:
            pass
    return seen["messages"], seen["schema"], sum(cut)


def text_of(message):
    body = message["content"]
    return body if isinstance(body, str) else "\n".join(p.get("text", "") for p in body)


def sizes(kind, c, room=16384):
    messages, schema, cut = built(kind, c, room)
    guide, page, turn = map(text_of, messages)
    before, _, now = turn.partition("RIGHT NOW\n")
    return dict(kind=kind, context=len(json.dumps(c, ensure_ascii=False)), text=len(guide) + len(page) + len(turn), guide=len(guide), page=len(page),
                task=len(before), now=len(now), cut=cut, form=len(json.dumps(inference._wire(schema), ensure_ascii=False, separators=(",", ":"))))


if __name__ == "__main__":
    turns = json.load(sys.stdin)
    if "--show" in sys.argv:
        kind = sys.argv[sys.argv.index("--show") + 1]
        q = [t for t in turns if t["kind"] == kind][-1]
        print("\n\n=====\n\n".join(text_of(m) for m in built(kind, q["c"])[0]))
        sys.exit()
    rows = [sizes(t["kind"], t["c"]) for t in turns if t["kind"] != "deepthink"]
    if "--json" in sys.argv:
        json.dump(rows, sys.stdout)
        sys.exit()
    keys = ("context", "text", "guide", "page", "task", "now", "cut", "form")
    print("kind".ljust(10) + "turns".rjust(6) + "".join(k.rjust(9) for k in keys) + "   (largest of each)")
    for kind in dict.fromkeys(r["kind"] for r in rows):
        mine = [r for r in rows if r["kind"] == kind]
        print(kind.ljust(10) + str(len(mine)).rjust(6) + "".join(str(max(r[k] for r in mine)).rjust(9) for k in keys))
