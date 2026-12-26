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
    return dict(name="Leo", cast=["Nia"], peer="Nia", people=["Nia"], heat=1.0, agency=2, source="self", must=False,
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
            do, say, cues = r.get("do"), r["say"], r.get("express")
            if do is None and r.get("mode") in ("pass", "decline", "later", "attend", "think", "help"):
                do = r["mode"]
            elif not isinstance(do, str) or do not in base["options"] or "mode" in r:
                raise ValueError
            if not isinstance(say, str):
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
    # A checked workshop operation is translated to a dispatch tag. Recognize
    # only these two branches, leaving new actions and their guards visible.
    tags = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.If) or ast.unparse(node.test) != "'ops' in raw":
            continue
        statements = [ast.unparse(stmt) for stmt in node.body]
        if statements[-3:-1] != ["ops = result['ops']", "first = ops[0]['op'] if ops else 'nothing'"]:
            continue
        branch = node.body[-1]
        if not isinstance(branch, ast.If) or ast.unparse(branch.test) != "first == 'leave'":
            continue
        if len(branch.body) == 1 and ast.unparse(branch.body[0]) == "out = dict(do='leave', say=line)":
            tags.add(branch.body[0].value.keywords[0].value)
        for stmt in branch.orelse:
            if isinstance(stmt, ast.If) and ast.unparse(stmt.test) == "first in ('nothing', 'refuse')":
                dispatch = "out = dict(do='workshop', workshop={'rev': result['rev'], 'ops': ops}, say=line)"
                if len(stmt.orelse) == 1 and ast.unparse(stmt.orelse[0]) == dispatch:
                    tags.add(stmt.orelse[0].value.keywords[0].value)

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
        if isinstance(value, ast.Constant) and isinstance(value.value, str) and value.value and value not in tags:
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
    for name in ("life", "resident", "resident_help", "act", "mind", "hands", "decisions", "express"):
        path = egg / (name + ".py")
        if path.exists():
            for line, reason in scan(path.read_text("utf-8-sig")):
                failures.append(f"egg/{path.name}:{line} {reason}")
        else:
            failures.append(f"egg/{path.name}:1 missing module")
    sys.path.insert(0, str(egg))
    calls = []

    def decide(messages, schema, **_):
        calls.append(("\n".join(m["content"] for m in messages), schema))
        return raw

    sys.modules["inference"] = SimpleNamespace(decide=decide, room=lambda: 16000)
    import life
    import resident

    for kind in resident.KINDS:
        context = dict(moment(), text="May I join?", wishIds=[1], wishes=["Draw something."],
                       free=[1, 3] if kind == "move" else True, **{"from": "Nia"})
        context["source"] = {"hear": "host", "asked": "peer", "answer": "viewer"}.get(kind, "self")

        def require(ok, why):
            if not ok:
                failures.append(f"egg/resident.py:{resident.turn.__code__.co_firstlineno} {kind} -> {why}")

        def turn(**choice):
            nonlocal raw
            raw = choice
            calls.clear()
            result = life.think(kind, context)
            require(len(calls) == 1, "expected a single decision")
            return result

        raw = {}
        empty = turn()
        text, schema = calls[0]
        fields = schema["properties"]
        require(schema["required"] in ([], ["kind"], ["steps", "then"], ["answer"]) and empty.get("mode") == "pass" and empty.get("say") == ""
                and not empty.get("express") and not empty.get("steps") and not empty.get("do"),
                "empty choice did not remain silent and inactive")
        require("doing nothing" in text and "refusing" in text and "decline" in text and "Free choice." in text,
                "missing inactivity or refusal instructions")
        require("gesture" not in fields and "express" not in fields and "square brackets" in text and "Voice:" in text,
                "gesture forced or missing controls")
        key = "reply" if kind == "hear" else "say"
        speech = fields.get(key, {})
        require(speech.get("type") == "string" and not speech.get("minLength")
                and "Speech may be empty" in text and "Optional words or bracket cues go in " + key in text,
                "silence missing from prompt or schema")
        refusal = turn(mind="decline")
        require(refusal.get("mode") == "decline" and refusal.get("say") == "" and not refusal.get("steps")
                and not refusal.get("do") and not refusal.get("express"), "silent refusal changed")
        if kind == "choose":
            require("nothing" in fields["do"]["enum"] and "nothing" in text, "no inactivity option")
            require(fields["accept"]["type"] == "boolean" and "accept true or false" in text, "no wish refusal")
            choice = turn(do="nothing", wish=1, accept=False, minutes=1, say="[quieter, left brow up] Hello")
            require(choice["do"] == "nothing" and choice.get("accept") is False and choice["say"] == "Hello"
                    and choice.get("tone") == [{"volume": 45}]
                    and any(m["part"] == "left brow up" for c in choice.get("express", []) for m in c["moves"]),
                    "missing refusal or express/tone support")
        if kind == "hear":
            no = turn(kind="no", reply="")
            require("no" in fields["kind"]["enum"] and "no refuses" in text and not fields["steps"].get("minItems")
                    and no["kind"] == "no" and not no["steps"] and no["reply"] == "", "refusal unavailable")
        if kind == "asked":
            require("no" in fields["answer"]["enum"] and "choice" in text and turn(answer="no")["answer"] == "no",
                    "refusal unavailable")
        if kind == "act":
            stop = turn(then="stop")
            require("stop" in fields["then"]["enum"] and not fields["steps"].get("minItems")
                    and stop["then"] == "stop" and not stop["steps"], "cannot stop before first step")
        if kind == "reply":
            require(turn(say="")["say"] == "", "silence rejected")
        if kind == "code":
            context["workshop"] = dict(rev=42, kind="solid", summary="Box.")
            for op, mode in (("", "pass"), ("nothing", "pass"), ("refuse", "decline"), ("leave", "leave")):
                out = turn(ops=[dict(op=op)] if op else [])
                require(out.get("mode", out.get("do")) == mode and not out.get("workshop") and not out["say"]
                        and not out.get("express"), "workshop changed a silent choice")
            edit = turn(ops=[dict(op="test")])
            require(edit["do"] == "workshop" and edit["workshop"] == {"rev": 42, "ops": [{"op": "test"}]},
                    "workshop changed selected operation")
    for issue in failures:
        print(issue)
    print("Audited", len(resident.KINDS), "decision types. fail", len(failures))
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
    for mode in ("decline", "pass", "later", "think", "attend", "help"):
        r = run(lambda *_: dict(mode=mode, say="", text="private"), c, 1)
        assert r["invalid"] == 0 and r["trials"][0]["do"] == mode and "private" not in str(r)
    bad = iter([None, {"say": ""}, dict(do="jump", say=""), dict(do="nothing", say=1),
                dict(do="talk", say="", express=[{"moves": [0]}])])
    r = run(lambda *_: next(bad), c, 6)
    assert (r["invalid"], r["silent"], r["distinctDo"]) == (6, 0, 0)
    for expr in ("random.choice(lines)", "'smile' if 'hi' in text else ''", "elapsed > 1"):
        assert scan(f"def f(): return {expr}\nx=f()\nreturn {{'say': x}}")
    assert scan("return dict(feeling='happy')")
    assert scan("return dict(do='leave')") and scan("return dict(do='workshop')")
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
