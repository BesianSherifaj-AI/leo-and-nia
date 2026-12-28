"""The bridge to LM Studio on this PC. It lists every installed model, uses one that is already
running, or loads one with several answer slots. It only ever unloads what it loaded itself."""
import http.client
import json
from pathlib import Path
import re
import shutil
import subprocess
import threading
import time

HOST, PORT = "127.0.0.1", 1234
OURS = "leo-and-nia"
_home = Path.home() / ".lmstudio"
_cli = next((p for p in (_home / "bin/lms.exe", _home / "bin/lms") if p.is_file()), None) or shutil.which("lms")
_lock = threading.Lock()
_models = {"at": -1e9, "rows": []}
_guess = {}


def run(*args, timeout=20):
    """Call LM Studio's own command line tool without a console window."""
    if not _cli:
        raise RuntimeError("LM Studio is not installed.")
    done = subprocess.run([str(_cli), *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                          stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return done.returncode, done.stdout, done.stderr


def request(path, payload=None, timeout=3):
    conn = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
    try:
        body = json.dumps(payload, allow_nan=False).encode() if payload is not None else None
        conn.request("POST" if body else "GET", path, body, {"Content-Type": "application/json"})
        res = conn.getresponse()
        raw = res.read(4_000_000)
        if res.status != 200:
            try:
                error = json.loads(raw).get("error")
                error = error.get("message") if isinstance(error, dict) else error
            except (ValueError, AttributeError):
                error = ""
            raise RuntimeError(f"LM Studio HTTP {res.status}. {str(error or '')[:160]}".strip())
        return json.loads(raw)
    finally:
        conn.close()


def online():
    try:
        request("/v1/models", timeout=1.5)
        return True
    except (OSError, RuntimeError, ValueError):
        return False


def wake():
    """Start LM Studio's local server when it is off. The host asked for a model from there."""
    if not online():
        run("server", "start", timeout=30)
        for _ in range(20):
            if online():
                return
            time.sleep(.5)
        raise RuntimeError("LM Studio’s local server did not start.")


def catalog(fresh=False):
    """Every language model that is installed, smallest first."""
    with _lock:
        if not fresh and time.monotonic() - _models["at"] < 120:
            return _models["rows"]
        rows = []
        try:
            for m in json.loads(run("ls", "--json")[1] or "[]"):
                if m.get("type") != "llm" or m.get("sizeBytes", 0) < 20_000_000:
                    continue
                path = _home / "models" / str(m.get("path", ""))
                rows.append({"key": m["modelKey"], "name": m.get("displayName") or m["modelKey"], "size": m.get("sizeBytes", 0) / 1024 ** 3,
                             "params": m.get("paramsString") or "", "quant": (m.get("quantization") or {}).get("name", ""), "arch": m.get("architecture", ""),
                             "vision": bool(m.get("vision")), "context": m.get("maxContextLength") or 0, "file": str(path) if path.is_file() else ""})
        except (OSError, RuntimeError, ValueError, KeyError, subprocess.SubprocessError):
            pass
        rows.sort(key=lambda r: r["size"])
        _models.update(at=time.monotonic(), rows=rows)
        return rows


def find(key):
    return next((m for m in catalog() if m["key"] == key), None)


def loaded(*, strict=False):
    """What is in memory in LM Studio right now, whoever loaded it. None while it cannot say:
    on a busy PC its answer may come too late, and that never means that the host's model is gone."""
    late = False
    try:
        return [{"id": i["id"], "key": m["key"], "name": m.get("display_name") or m["key"],
                 "slots": int(i["config"].get("parallel") or 1), "context": int(i["config"].get("context_length") or 0),
                 "vision": bool((m.get("capabilities") or {}).get("vision")), "ours": i["id"].startswith(OURS)}
                for m in request("/api/v1/models", timeout=4)["models"] if m.get("type", "llm") == "llm" for i in m["loaded_instances"]]
    except TimeoutError:
        late = True
    except (OSError, RuntimeError, ValueError, KeyError, TypeError, AttributeError):
        pass  # Its server is off, or an older LM Studio. The command line tool knows as well.
    if strict:
        return None  # An inference POST needs confirmation from this HTTP server.
    try:
        rows = json.loads(run("ps", "--json", timeout=12)[1] or "[]")
        return [{"id": m.get("identifier") or m.get("modelKey"), "key": m.get("modelKey") or m.get("identifier"), "name": m.get("displayName") or m.get("modelKey"),
                 "slots": int(m.get("parallel") or 1), "context": int(m.get("contextLength") or 0), "vision": bool(m.get("vision")), "ours": str(m.get("identifier", "")).startswith(OURS)}
                for m in rows if m.get("type", "llm") == "llm"]
    except subprocess.TimeoutExpired:
        late = True
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        pass
    return None if late else []


def running():
    return loaded() or []


def estimate(key, context, slots):
    """GiB of GPU memory for this exact choice, from LM Studio's own calculator."""
    mark = (key, context, slots)
    if mark not in _guess:
        try:
            text = "".join(run("load", key, "--estimate-only", "-c", str(context), "--parallel", str(slots), "--gpu", "max", "-y", timeout=15)[1:])
            found = re.search(r"Estimated GPU Memory:\s*([\d.,]+)\s*(GiB|MiB)", text)
            _guess[mark] = float(found[1].replace(",", "")) / (1 if found[2] == "GiB" else 1024)
        except (OSError, RuntimeError, TypeError, ValueError, subprocess.SubprocessError):
            m = find(key)
            _guess[mark] = (m["size"] * 1.1 + context / 1024 * .02 * max(1, m["size"] / 5) if m else 8) + .5
    return _guess[mark]


def load(key, context, slots, gpu="max"):
    wake()
    code, out, err = run("load", key, "-c", str(context), "--parallel", str(slots), "--gpu", gpu, "--identifier", OURS, "-y", timeout=240)
    if code:
        lines = [t.strip() for t in re.sub(r"\x1b\[[\d;?]*[A-Za-z]", "", err or out).splitlines() if t.strip()]
        raise RuntimeError((lines or ["LM Studio could not load this model."])[-1][:200])
    return OURS


def unload(identifier=OURS):
    if not str(identifier).startswith(OURS):
        raise ValueError("Only a model that the Egg loaded can be unloaded here.")
    if any(m["id"] == identifier for m in running()):
        run("unload", identifier, timeout=30)
