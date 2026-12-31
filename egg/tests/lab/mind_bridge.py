"""The real mind store for an engine test: one JSON request per line in, one answer per line out."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import context
import mindstore

store = mindstore.Store(sys.argv[1])
for line in sys.stdin:
    try:
        data = json.loads(line)
        if data.get("op") == "reopen":
            store.close()
            store = mindstore.Store(sys.argv[1])
            answer = {"ok": {"off": store.off}}
        elif data.get("op") == "peek":  # Read as one resident, for the test's own checks.
            m = store.mind(data["owner"])
            answer = {"ok": {"tasks": m.tasks(), "events": m.events(), "metrics": m.metrics(),
                             "skills": m.skills(data.get("machine", ""), data.get("words", "")),
                             "social": m.social(data.get("words", ""), limit=20)}}
        else:
            answer = {"ok": context.request(store, data)}
    except Exception as exc:
        answer = {"error": str(exc)}
    sys.stdout.write(json.dumps(answer) + "\n")
    sys.stdout.flush()
