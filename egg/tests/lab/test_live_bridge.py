"""Offline bridge check: py -3.11 -B -X utf8 egg/tests/lab/test_live_bridge.py"""
import json
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch


def fake_child(mode):
    root = Path(__file__).resolve().parents[3]
    sys.path.insert(0, str(root / "egg/tests/lab"))
    import live_bridge
    with patch.object(Path, "home", return_value=root / "work/bridge_empty"):
        import studio
        import inference
    live = dict(id="borrowed", key="fake-key", name="Model Ë", slots=4,
                context=32768, vision=False)
    pending = iter([{"invalid": True}, {"say": "Përshëndetje!"}, {"say": "Mirë."}])
    calls = []
    schemas = []

    def request(path, payload=None, timeout=3):
        if path == "/api/v1/models":
            assert payload is None and 0 < timeout <= 4
            calls.append("ps")
            if mode == "unconfirmed" and len(calls) > 1:
                raise TimeoutError("SECRET_SERVER_DATA")
            key = "other" if mode == "changed" and len(calls) > 1 else live["key"]
            instances = [] if mode == "absent" else [
                {"id": live["id"], "config": {"parallel": live["slots"], "context_length": live["context"]}}]
            return {"models": [{"key": key, "display_name": live["name"], "loaded_instances": instances}]}
        assert path == "/v1/chat/completions" and payload["model"] == "borrowed"
        assert 0 < timeout <= 75 and payload["stream"] is False
        assert calls[-1] == "ps"
        calls.append("post")
        if mode in ("baseline", "variant"):
            schemas.append(payload["response_format"]["json_schema"]["schema"])
            turn = len(schemas)
            order = turn < 3
            answer = {"steps": [{"do": "sit"}], "finished": order}
            if turn != 2:
                answer["kind"] = "order" if order else "yes"
            return {"choices": [{"message": {"content": json.dumps(answer)}}]}
        if mode == "fail":
            raise RuntimeError("LM Studio HTTP 400. SECRET_SERVER_DATA")
        if mode == "capped":
            assert timeout == 18
            raise TimeoutError("deadline in flight")
        if mode == "timeout":
            raise TimeoutError("SECRET_SERVER_DATA")
        content = json.dumps(next(pending), ensure_ascii=False)
        return {"choices": [{"message": {"content": content, "reasoning_content": "SECRET_THOUGHT"}}]}

    studio.request = request
    if mode in ("deadline", "capped"):
        fake_clock = iter((0, 0, 160, 160) if mode == "deadline" else (0, 0, 150, 150, 150, 168))
        # The borrowed adapter checks its own monotonic clock for stale metadata.
        base = live_bridge.time.monotonic()
        live_bridge.time = type("FakeClock", (), {"monotonic": lambda: base + next(fake_clock)})
    with patch.object(studio, "run", side_effect=AssertionError("unexpected lms command")), \
            patch("socket.socket", side_effect=AssertionError("network")):
        code = live_bridge.main(variant=mode == "variant")
        inference.stop()
    assert calls.count("post") == {"success": 3, "fail": 1, "timeout": 1, "capped": 1,
                                  "baseline": 3, "variant": 3}.get(mode, 0), (mode, calls)
    assert calls.count("ps") == calls.count("post") + (2 if mode in ("changed", "unconfirmed") else 1)
    for turn, schema in enumerate(schemas, 1):
        check_hear_schema(schema, order=turn < 3)
    return code


def check_hear_schema(schema, *, order):
    branches = schema["anyOf"]
    expected = [["kind", "steps", "finished"]]
    if order:
        expected.append(["steps", "finished"])
    work_branches = [b for b in branches if "steps" in b.get("properties", {})
                     or "steps" in b.get("required", [])]
    assert sorted(b.get("required", []) for b in work_branches) == expected
    assert all("steps" in b["properties"] and b["additionalProperties"] is False for b in work_branches)
    work, = [b for b in work_branches if "kind" in b["required"]]
    if order:
        direct, = [b for b in work_branches if b["required"] == ["steps", "finished"]]
        assert set(direct["properties"]) == {"steps", "finished", "note"}
    other, = [b for b in branches if b["required"] == ["kind"]]
    assert any(b["required"] == ["quick"] for b in branches)
    assert any(b["required"] == ["answer"] for b in branches)
    assert work["properties"]["kind"]["enum"] == (["order"] if order else ["yes"])
    assert "finished" not in other["properties"]
    assert "talk" in other["properties"]["kind"]["enum"]
    assert ("cannot" if order else "no") in other["properties"]["kind"]["enum"]


def run(mode, lines):
    proc = subprocess.run([sys.executable, "-B", "-u", "-X", "utf8", __file__, mode],
                          input="\n".join(lines) + "\n", capture_output=True,
                          encoding="utf-8", timeout=7)
    assert proc.returncode == int(mode == "absent"), (proc.stderr, proc.stdout)
    assert not proc.stderr and "SECRET" not in proc.stdout
    result = [json.loads(row) for row in proc.stdout.splitlines()]
    if mode != "absent":
        ready = {"ready": True, "model": "Model Ë", "room": 16384}
        if mode == "variant":
            ready["profile"] = "require-finished"
        assert result.pop(0) == ready
        assert all("ms" in row and isinstance(row["raw"], list) for row in result)
    return result


def test_bridge():
    def req(i):
        return json.dumps(dict(id=i, kind="reply", c={"name": "Nia", "agency": 2,
                                                      "text": "Çfarë? SECRET_PROMPT"}), ensure_ascii=False)
    lines = [req(0), req("ë")]
    a, b, c, d = run("success", lines + ["invalid", '{"id":2,"kind":"reply","c":{}}'])
    assert a["ok"] and a["id"] == 0 and a["reply"]["say"] == "Përshëndetje!"
    assert a["raw"] == [{"invalid": True}, {"say": "Përshëndetje!"}]
    assert b["ok"] and b["id"] == "ë" and b["raw"] == [{"say": "Mirë."}]
    assert c["error"] == "invalid JSON" and c["id"] is None and c["raw"] == []
    assert d["error"] == "Unknown resident." and d["id"] == 2 and d["raw"] == []
    assert run("absent", lines)[0]["ready"] is False
    for mode, error in (("changed", "running model unavailable or changed"),
                        ("unconfirmed", "running model unavailable or changed"), ("deadline", "slot deadline"),
                        ("capped", "slot deadline"), ("timeout", "LM Studio timed out"),
                        ("fail", "LM Studio HTTP 400.")):
        row, = run(mode, lines[:1] if mode == "fail" else lines)
        assert row["id"] == 0 and not row["ok"] and row["error"] == error and not row["raw"], row
    orders = (True, True, False)
    hear = [json.dumps(dict(id=i, kind="hear", c={"name": "Nia", "agency": 2, "source": "host",
                                                  "must": order, "free": not order, "text": "Sit."}))
            for i, order in enumerate(orders)]
    for mode in ("baseline", "variant"):
        rows = run(mode, hear)
        assert len(rows) == len(orders)
        for i, (row, order) in enumerate(zip(rows, orders)):
            assert row["ok"] and row["reply"]["kind"] == ("order" if order else "yes"), row
            assert row["id"] == i
            assert row["reply"]["steps"] == [{"do": "sit"}]
            assert row["reply"]["finished"] is order
        assert rows[1]["raw"] == [{"steps": [{"do": "sit"}], "finished": True}]
    print("Offline bridge: 10 subprocess scenarios passed")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        sys.exit(fake_child(sys.argv[1]))
    test_bridge()
