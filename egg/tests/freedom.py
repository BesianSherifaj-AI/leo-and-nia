"""Offline checks. For a live review *inside* the already loaded process:

    from freedom import moment, run  # with egg/tests on sys.path
    review = run(life.think, moment())

Read each trial alongside the same moment. Judge whether the movements fit
what was said or left unsaid. Repetition and silence are both valid choices.
"""
import ast
import copy
import math
from pathlib import Path
import re
import sys


def moment():
    return dict(name="Leo", cast=["Nia"], peer="Nia", people=["Nia"], heat=1.0,
                quiet=False, where="Standing inside the Egg by the window.",
                near=["Nia stands nearby, looking out at the meadow."],
                heard=["Nia: The rain has stopped."], story=[],
                options=["nothing", "talk", "draw", "dance", "own steps"])


def valid_cue(c):
    if c == "release":
        return True
    if not isinstance(c, dict) or not c or c.keys() - {"at", "after", "seconds", "moves", "look", "right", "left"}:
        return False
    at, seconds, moves = c.get("at", "start"), c.get("seconds", 0), c.get("moves", [])
    if at != "start" and (type(at) is not int or at < 1):
        return False
    if any(type(t) not in (int, float) or not math.isfinite(t) or t < 0 for t in (seconds, c.get("after", 0))):
        return False
    return isinstance(moves, list) and all(
        isinstance(m, dict) and m.keys() == {"part", "amount"} and isinstance(m["part"], str)
        and type(m["amount"]) in (int, float) and
        (-75 <= m["amount"] <= 75 if m["part"] in ("turn", "tilt", "nod", "lean", "bend") else 0 <= m["amount"] <= 1)
        for m in moves)


def run(think, context, repeats=10):
    """One call per trial. None means no express field, [] means offered but empty."""
    base = copy.deepcopy(context)
    base.update(quiet=False, heat=base.get("heat", 1.0))
    if "nothing" not in base["options"]:
        raise ValueError("Include the option to do nothing")
    trials = []
    for _ in range(repeats):
        row = dict(do=None, say=None, express=None, error=None)
        try:
            r = think("choose", copy.deepcopy(base))
            do, say, cues = r["do"], r["say"], r.get("express")
            if not isinstance(do, str) or do not in base["options"] or not isinstance(say, str):
                raise ValueError
            if "express" in r and (not isinstance(cues, list) or len(cues) > 8 or not all(map(valid_cue, cues))):
                raise ValueError
            row.update(do=do, say=say, express=copy.deepcopy(cues))
        except Exception as exc:
            row["error"] = type(exc).__name__  # No raw output, prompt or private thoughts.
        trials.append(row)
    valid = [r for r in trials if r["error"] is None]
    return dict(trials=trials, distinctDo=len({r["do"] for r in valid}),
                silent=sum(not r["say"].strip() for r in valid),
                expressed=sum(bool(r["express"]) for r in valid), invalid=len(trials) - len(valid))


def scan(source):
    """Trace local assignments, return values and branch conditions to decision fields."""
    tree = ast.parse(source)
    env = {}
    problems = set()

    def cause(node):
        if node is None:
            return ""
        for item in ast.walk(node):
            if isinstance(item, ast.Name) and item.id in env:
                return env[item.id] + " -> " + item.id
            if isinstance(item, ast.Call):
                fn = ast.unparse(item.func).split(".")[-1]
                if fn in ("choice", "choices", "random", "randrange", "randint", "shuffle"):
                    return "random"
                if fn in ("time", "monotonic", "sleep", "Timer", "perf_counter"):
                    return "timer"
                if fn in ("search", "match", "fullmatch", "startswith", "endswith", "find"):
                    return "keyword"
            if isinstance(item, ast.Name) and item.id in ("elapsed", "dt", "seconds_since"):
                return "timer"
            if isinstance(item, ast.Compare) and any(isinstance(op, (ast.In, ast.NotIn)) for op in item.ops) and isinstance(item.left, ast.Constant) and re.search(r"\b(text|say|words|idea|message|caption)\b", ast.unparse(item)):
                return "keyword"
        return ""

    def check(target, value, guard):
        if target not in ("feel", "feeling", "emotion", "gesture", "express", "smile", "say", "do", "speak", "action", "reply"):
            return
        path = cause(value) or guard
        if isinstance(value, ast.Constant) and isinstance(value.value, str) and value.value:
            path = path or "scripted"
        if path:
            problems.add((value.lineno, f"{path} -> {target}"))

    def visit(node, guard="", fn=None):
        if isinstance(node, ast.FunctionDef):
            saved = env.copy()
            for child in node.body:
                visit(child, "", node.name)
            summary = env.get(node.name)
            env.clear()
            env.update(saved)
            if summary:
                env[node.name] = summary
            return
        if isinstance(node, ast.If):
            guard = cause(node.test) or guard
        if isinstance(node, ast.Assign):
            for target in node.targets:
                key = ast.unparse(target).split(".")[-1]
                if isinstance(target, ast.Subscript) and isinstance(target.slice, ast.Constant):
                    key = target.slice.value
                check(key, node.value, guard)
                if isinstance(target, ast.Name):
                    env[key] = cause(node.value) or guard
                    if not env[key]:
                        del env[key]
        if isinstance(node, ast.Return) and fn and not isinstance(node.value, ast.Dict):
            # A speech sanitizer can remove stage directions without inventing a line.
            value = node.value
            if isinstance(value, ast.Constant) and value.value == "":
                return
            if isinstance(value, ast.IfExp) and isinstance(value.body, ast.Constant) and value.body.value == "" and isinstance(value.orelse, ast.Call) and ast.unparse(value.orelse.func) == "speech":
                value = value.orelse
            if path := cause(value) or guard:
                env[fn] = path
        if isinstance(node, ast.Dict):
            for k, v in zip(node.keys, node.values):
                if isinstance(k, ast.Constant):
                    check(k.value, v, guard)
        if isinstance(node, ast.Call) and ast.unparse(node.func) == "dict":
            for kw in node.keywords:
                check(kw.arg, kw.value, guard)
        if isinstance(node, ast.Call) and node.args:
            check(ast.unparse(node.func).split(".")[-1], node.args[-1], guard)
        for child in ast.iter_child_nodes(node):
            visit(child, guard, fn)

    visit(tree)
    return sorted(problems)


def audit():
    """Capture the real schemas and composed prompts using a stub at the inference boundary."""
    from types import SimpleNamespace
    egg = Path(__file__).resolve().parents[1]
    failures = []
    for name in ("life", "act", "mind", "hands", "decisions", "express"):
        path = egg / (name + ".py")
        if path.exists():
            for line, reason in scan(path.read_text("utf-8-sig")):
                failures.append(f"egg/{path.name}:{line} {reason}")
        else:
            failures.append(f"egg/{path.name}:1 missing module")
    sys.path.insert(0, str(egg))
    class Captured(Exception):
        pass

    def capture(messages, schema, **_):
        raise Captured("\n".join(m["content"] for m in messages), schema["properties"])

    sys.modules["inference"] = SimpleNamespace(decide=capture, room=lambda: 16000)
    import life
    for kind in ("choose", "hear", "act", "reply", "line", "answer", "remark", "asked"):
        try:
            life.think(kind, dict(moment(), free=True, text="May I join?", wishIds=[1],
                                  wishes=["Draw something."], **{"from": "Nia"}))
            raise AssertionError("Did not reach the schema for " + kind)
        except Captured as result:
            text, fields = result.args
        file = "act" if kind in ("choose", "hear", "act", "asked") else "hands" if kind == "remark" else "life"
        lines = (egg / (file + ".py")).read_text("utf-8").splitlines()
        start = next(i for i, row in enumerate(lines, 1) if ('kind == "' + kind + '"' in row if kind != "choose" else "def _choose(" in row))
        needle = {"choose": "fields =", "act": "obj(think=", "hear": "obj(kind=", "remark": "say: your own",
                  "reply": "obj(say=", "answer": "obj(say="}.get(kind)
        line = next((i for i in range(start, min(start+25, len(lines)+1)) if needle and needle in lines[i-1]), start)

        def require(ok, why):
            if not ok:
                failures.append(f"egg/{file}.py:{line} {kind} -> {why}")

        if kind == "choose":
            require("nothing" in fields["do"]["enum"] and "nothing" in text, "no inactivity option")
            require("accept" in fields and fields["accept"]["type"] == "boolean" and "turn it down" in text, "no wish refusal")
            # Contract §5 puts choices inside say. Exercise the entire free-choice
            # path so a dropped cue or tone fails even with the correct prompt.
            require("square brackets" in text and "Voice:" in text, "missing control instructions")
            sys.modules["inference"].decide = lambda *_a, **_k: dict(
                thought="", feeling="", goal="", do="nothing", idea="", minutes=1,
                say="[quieter, left brow up] Hello", **{"with": "alone"})
            try:
                choice = life.think("choose", moment())
                require(choice["say"] == "Hello" and choice.get("tone") == [{"volume": 45}]
                        and any(m["part"] == "left brow up" for c in choice.get("express", []) for m in c["moves"]),
                        "missing express/tone support")
            finally:
                sys.modules["inference"].decide = capture
        if kind == "hear":
            require("no" in fields["kind"]["enum"] and "yes or no" in text and not fields["steps"].get("minItems"), "refusal unavailable")
        if kind == "asked":
            require("no" in fields["answer"]["enum"] and "choice" in text, "refusal unavailable")
        if kind == "act":
            require("stop" in fields["then"]["enum"] and not fields["steps"].get("minItems"), "cannot stop before first step")
        if kind in ("line", "remark"):
            require("none" in fields["gesture"]["enum"], "gesture forced")
        if kind != "act":
            speech = fields.get("say", fields.get("reply", {}))
            require(speech.get("type") == "string" and not speech.get("minLength") and
                    re.search(r"(?:say|reply):[^\n]*(?:empty|silen|quiet)|(?:may|can) (?:stay|be) silent", text, re.I),
                    "silence missing from prompt or schema")
    sys.modules["inference"].decide = lambda *_a, **_k: {"say": ""}
    try:
        assert life.think("reply", moment())["say"] == ""
    except (ValueError, AssertionError) as exc:
        import traceback
        last = traceback.extract_tb(exc.__traceback__)[-1]
        failures.append(f"egg/{Path(last.filename).name}:{last.lineno} reply -> silence rejected")
    for issue in failures:
        print(issue)
    return min(255, len(failures))


def self_test():
    c = moment()
    calls = []

    def fake(kind, current):
        calls.append((kind, copy.deepcopy(current)))
        current["options"].clear()
        current["story"].append("Do not reuse")
        i = len(calls)
        return dict(do="talk" if i % 2 else "nothing", say="" if i <= 3 else "Okay.",
                    thought="private", express=[{"moves": [{"part": "brows up", "amount": .4}]}] if i > 8 else [])

    r = run(fake, c)
    assert c == moment() and calls == [("choose", moment())] * 10
    assert (r["distinctDo"], r["silent"], r["expressed"], r["invalid"]) == (2, 3, 2, 0)
    assert "private" not in str(r) and r["trials"][0]["express"] == []
    r = run(lambda *_: dict(do="nothing", say=""), c)
    assert (r["distinctDo"], r["silent"], r["expressed"], r["invalid"]) == (1, 10, 0, 0)
    assert all(t["express"] is None for t in r["trials"])
    bad = iter([None, {"say": ""}, dict(do="jump", say=""), dict(do="nothing", say=1),
                dict(do="talk", say="", express=[{"moves": [0]}])])
    r = run(lambda *_: next(bad), c, 6)
    assert (r["invalid"], r["silent"], r["distinctDo"]) == (6, 0, 0)
    for expr in ("random.choice(lines)", "'smile' if 'hi' in text else ''", "elapsed > 1"):
        assert scan(f"def f(): return {expr}\nx=f()\nreturn {{'say': x}}")
    assert scan("return dict(feeling='happy')")
    assert not scan("return {'say': reply['say']}")
    import socket
    def forbidden(*_):
        with socket.socket():
            raise AssertionError
    assert run(forbidden, c, 1)["trials"][0]["error"] == "PermissionError"
    print("10 identical inputs, 2 choices, 3 silent, 2 expressed. All-silent, malformed, flow and offline checks pass. fail 0")


if __name__ == "__main__":
    def offline(event, _):
        if event.startswith("socket."):
            raise PermissionError("Offline test")
    sys.addaudithook(offline)
    if sys.argv[1:] == ["--self-test"]:
        self_test()
    elif sys.argv[1:] == ["--audit"]:
        sys.exit(audit())
    else:
        sys.exit(__doc__ + "\nUse --self-test or --audit for offline checks.")
