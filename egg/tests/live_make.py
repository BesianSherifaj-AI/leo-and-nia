"""Read-only attachment to a running LM Studio instance. One decision on stdin."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import life
import studio


def respond(request):
    # A recorded prefix can reproduce the exact decisions that exposed a
    # simulation bug. It never contacts Studio and is labelled separately.
    if request.get("recorded"):
        row = request["recorded"]
        if row["kind"] != request["kind"]:
            raise ValueError("Recorded decision type differs from current question")
        calls = []

        def replay(*args, **options):
            if calls:
                raise ValueError("Recorded answer rejected. Stop at this decision.")
            calls.append(dict(replayed=True, seconds=0, raw=row["raw"], prompt=0, output=0))
            return json.loads(row["raw"])

        inference.room = lambda: 36032
        inference.decide = replay
        return dict(calls=calls, result=life.think(request["kind"], request["context"]))
    loaded = studio.running()
    if not loaded:
        raise RuntimeError("No model is already running. Nothing was loaded.")
    model = loaded[0]
    if request.get("model") and request["model"] != model["id"]:
        raise RuntimeError("The loaded model changed. Trial stopped.")
    server = inference._Studio(model["key"], model["id"], model["name"], model["slots"],
                               model["context"], model["vision"], False, seen=time.monotonic())
    inference._server = server
    calls = []
    deadline = time.monotonic() + request["seconds"]
    original = server.request

    def measured(path, payload=None, timeout=1):
        if len(calls) >= request['remaining']:
            raise TimeoutError('Answer limit reached before retry')
        start = time.monotonic()
        if start >= deadline:
            raise TimeoutError("Trial deadline")
        answer = original(path, payload, min(timeout, deadline - start))
        usage = answer.get("usage") or {}
        calls.append(dict(seconds=round(time.monotonic() - start, 2),
                          raw=answer["choices"][0]["message"].get("content", ""),
                          prompt=usage.get("prompt_tokens"), output=usage.get("completion_tokens"),
                          cached=(usage.get("prompt_tokens_details") or {}).get("cached_tokens")))
        return answer

    server.request = measured
    out = dict(calls=calls, model=server.ident)
    try:
        out["result"] = life.think(request["kind"], request["context"])
    except Exception as exc:
        out["error"] = str(exc)
    return out


if __name__ == "__main__":
    try:
        print(json.dumps(respond(json.load(sys.stdin)), ensure_ascii=False))
    except Exception as error:
        print(json.dumps(dict(error=str(error), calls=[])))
