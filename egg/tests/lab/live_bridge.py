"""JSONL driver for live_all.mjs. Start only through ../tools/slot.py model.

One synchronous life.think per line. Closing stdin releases the batch early.
Only decoded model decisions go into raw, including any validation retry.
--require-finished tests one schema change in this process only.
"""
import copy
import json
import os
from pathlib import Path
import re
import sys
import threading
import time

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


class BridgeError(Exception):
    """A public diagnostic containing no prompt, HTTP body or local path."""


def diagnostic(exc):
    if isinstance(exc, BridgeError):
        return str(exc)
    if isinstance(exc, TimeoutError):
        return "LM Studio timed out"
    if isinstance(exc, json.JSONDecodeError):
        return "invalid JSON"
    if isinstance(exc, RuntimeError):
        status = re.match(r"LM Studio HTTP [0-9]{3}\.", str(exc))
        if status:
            return status[0]
        if str(exc) in ("Load the local model first.",
                        "Cannot confirm the selected LM Studio instance is loaded. Check Mind."):
            return "running model unavailable or changed"
        if str(exc) == "Model output exceeded this turn’s budget.":
            return str(exc)
    if isinstance(exc, ValueError):
        if str(exc) in ("Unknown resident.", "Unknown request.", "Invalid choice or unavailable target."):
            return str(exc)
        return "invalid context or decision"
    return type(exc).__name__


def require_finished(schema):
    """A/B test: ask for the terminal flag only on the working hear branch."""
    if "finished" not in schema.get("properties", {}) or "anyOf" not in schema:
        return schema
    result = copy.deepcopy(schema)
    for branch in result["anyOf"]:
        if {"kind", "steps"} <= set(branch.get("required", ())) and "finished" in branch["properties"]:
            if "finished" not in branch["required"]:
                branch["required"].append("finished")
            return result
    raise BridgeError("unexpected hear schema")


def attach(deadline, raw, variant=False):
    import inference
    import studio

    models = studio.running()
    if not models:
        raise BridgeError("no running LM Studio model found")
    live = models[0]
    if not live["id"] or live["slots"] < 1 or live["context"] < 1:
        raise BridgeError("invalid running model metadata")
    # Borrow without start(), wake(), loading, pinning, or ownership on exit.
    inference.fast_thinking(False)  # Only the synchronous JSONL turns may use the borrowed slot.
    server = inference._Studio(live["key"], live["id"], live["name"], live["slots"],
                               live["context"], live["vision"], False, seen=time.monotonic())
    request, decode = studio.request, inference._json

    def checked(path, payload=None, timeout=3):
        # _Studio checks this exact instance with a strict HTTP lookup before every POST.
        listing = path == "/api/v1/models" and payload is None
        chat = path == "/v1/chat/completions" and payload and payload.get("model") == server.ident
        if not (listing or chat):
            raise BridgeError("unexpected LM Studio request")
        remaining = deadline - time.monotonic()
        if remaining < 12:
            raise BridgeError("slot deadline")
        try:
            return request(path, payload, timeout=min(timeout, remaining))
        except TimeoutError as exc:
            if remaining <= timeout:
                raise BridgeError("slot deadline") from exc
            raise

    def capture(message, schema=None, *, cut=False):
        answer = decode(message, cut=cut)
        # The standard decoder also accepts NaN/Infinity. Never emit an
        # invalid JSONL frame for these, even if validation would retry.
        json.dumps(answer, allow_nan=False)
        raw.append(copy.deepcopy(answer))
        return answer

    studio.request, inference._json = checked, capture
    inference._server = server
    ready = {"ready": True, "model": server.label or server.ident, "room": inference.room()}
    if variant:
        wire = inference._wire
        inference._wire = lambda schema: wire(require_finished(schema))
        ready["profile"] = "require-finished"
    return ready


def emit(value):
    print(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")), flush=True)


def main(variant=False):
    # The watchdog also covers a stalled driver, blocked pipe or socket that
    # keeps trickling bytes. No model jobs run in a worker thread or queue.
    deadline = time.monotonic() + 168
    watchdog = threading.Timer(175, os._exit, args=(124,))
    watchdog.daemon = True
    watchdog.start()
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    raw = []
    try:
        import life
        emit(attach(deadline, raw, variant))
    except Exception as exc:
        emit({"ready": False, "error": diagnostic(exc)})
        return 1
    for line in sys.stdin:
        start = time.monotonic()
        raw.clear()
        result = {"id": None, "ok": False, "raw": raw}
        try:
            req = json.loads(line)
            if not isinstance(req, dict) or type(req.get("id")) not in (str, int):
                raise BridgeError("expected a request id")
            result["id"] = req["id"]
            if not isinstance(req.get("kind"), str) or not isinstance(req.get("c"), dict):
                raise BridgeError("expected kind and context")
            if deadline - start < 12:
                raise BridgeError("slot deadline")
            reply = life.think(req["kind"], req["c"])
            result.update(ok=True, reply=reply)
        except Exception as exc:
            result["error"] = diagnostic(exc)
        result["ms"] = round(1000 * (time.monotonic() - start))
        emit(result)
        if result.get("error") in ("slot deadline", "LM Studio timed out", "running model unavailable or changed"):
            return 0
    return 0


if __name__ == "__main__":
    try:
        if sys.argv[1:] not in ([], ["--require-finished"]):
            emit({"ready": False, "error": "unknown bridge option"})
            sys.exit(1)
        sys.exit(main(variant=bool(sys.argv[1:])))
    except BrokenPipeError:
        os._exit(1)
