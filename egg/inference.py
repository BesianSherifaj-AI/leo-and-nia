"""Local inference with any model that LM Studio has installed, and several answers at once.

There are two ways to run one. "studio" is LM Studio's own server: use what is running there or
load a model into it. "private" starts LM Studio's llama.cpp runtime for the Egg alone, which can
also give eyes to a model whose vision file sits next to it. Nothing is ever downloaded."""
import atexit
import base64
import ctypes
from ctypes import wintypes
from dataclasses import dataclass, field
import heapq
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading
import time

import studio

_studio = Path.home() / ".lmstudio"
_backends = _studio / "extensions/backends"
_models = _studio / "models"
_loopback = "127.0.0.1"
# VRAM needed in GiB with two decision slots and the vision projector loaded.
TIERS = {
    "9B": {"label": "Qwen3.5 9B", "vram": 10.2, "ram": 9.0,
           "weights": ["unsloth/Qwen3.5-9B-GGUF/Qwen3.5-9B-Q4_K_M.gguf", "**/Qwen3.5-9B-Q4_K_M.gguf"],
           "vision": ["unsloth/Qwen3.5-9B-GGUF/mmproj*.gguf", "lmstudio-community/Qwen3.5-9B-GGUF/mmproj*.gguf", "**/*Qwen3.5-9B*/mmproj*.gguf"]},
    "4B": {"label": "Qwen3.5 4B", "vram": 6.4, "ram": 6.0,
           "weights": ["**/Qwen3.5-4B-Q4_K_M.gguf"], "vision": ["**/*Qwen3.5-4B*/mmproj*.gguf"]},
    "2B": {"label": "Qwen3.5 2B", "vram": 4.2, "ram": 4.0,
           "weights": ["lmstudio-community/Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf", "**/Qwen3.5-2B-Q4_K_M.gguf"],
           "vision": ["lmstudio-community/Qwen3.5-2B-GGUF/mmproj*.gguf", "**/*Qwen3.5-2B*/mmproj*.gguf"]},
}


def _first(patterns):
    for pattern in patterns:
        found = sorted(p for p in _models.glob(pattern) if p.is_file()) if _models.is_dir() else []
        if found:
            return found[0]
    return None


def discover():
    files = {}
    for key, tier in TIERS.items():
        weights, vision = _first(tier["weights"]), _first(tier["vision"])
        if weights and vision:
            files[key] = (weights, vision)
    return files


def _runtime(gpu):
    """Newest installed llama.cpp backend of the right kind, or None."""
    kind = "nvidia-cuda12-avx2" if gpu else "avx2"
    best = []
    for folder in _backends.glob(f"llama.cpp-win-x86_64-{kind}-*") if _backends.is_dir() else []:
        version = re.search(r"-(\d+)\.(\d+)\.(\d+)$", folder.name)
        if version and (folder / "llama-server.exe").is_file():
            best.append((tuple(map(int, version.groups())), folder / "llama-server.exe"))
    return max(best)[1] if best else None


_files = discover()
_control = threading.RLock()
_detail = "No model loaded."


def _parent_job(process):
    """Tie the model to this process, so closing the console always frees the GPU."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.restype = wintypes.HANDLE
    kernel.SetInformationJobObject.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    job = kernel.CreateJobObjectW(None, None)
    if not job:
        raise ctypes.WinError(ctypes.get_last_error())
    limits = (wintypes.DWORD * 36)()
    limits[4] = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if (not kernel.SetInformationJobObject(job, 9, limits, ctypes.sizeof(limits))
            or not kernel.AssignProcessToJobObject(job, int(process._handle))):
        error = ctypes.get_last_error()
        kernel.CloseHandle(job)
        raise ctypes.WinError(error)
    return lambda: kernel.CloseHandle(job)


@dataclass(repr=False)
class _Server:
    process: subprocess.Popen
    release: object
    model: str
    device: str
    port: int
    key: str
    label: str = ""
    slots: int = 2
    context: int = 16384
    sees: bool = True
    engine: str = "private"
    pin: dict = field(default_factory=dict)

    def alive(self):
        return self.process.poll() is None

    def request(self, path, payload=None, timeout=1):
        conn = http.client.HTTPConnection(_loopback, self.port, timeout=timeout)
        try:
            headers = {"Authorization": "Bearer " + self.key, "Content-Type": "application/json"}
            data = json.dumps(payload, allow_nan=False).encode() if payload is not None else None
            conn.request("POST" if data else "GET", path, data, headers)
            res = conn.getresponse()
            if res.status == 503:
                raise ConnectionError("Model loading.")
            if res.status != 200:
                raise RuntimeError(f"Local model HTTP {res.status}.")
            return json.loads(res.read(2_000_000))
        finally:
            conn.close()

    def close(self):
        try:
            self.release()
        finally:
            if self.process.poll() is None:
                self.process.terminate()
            self.process.wait(timeout=8)


@dataclass(repr=False)
class _Studio:
    """A model inside LM Studio. `ours` is False when the host loaded it there."""
    model: str
    ident: str
    label: str
    slots: int
    context: int
    sees: bool
    ours: bool
    pin: dict = field(default_factory=dict)
    device: str = "GPU"
    engine: str = "studio"
    quiet: bool = True
    seen: float = 0.0

    def alive(self):
        # Asking LM Studio costs a moment, so a recent answer counts as well.
        if time.monotonic() - self.seen > 20:
            if not any(m["id"] == self.ident for m in studio.running()):
                return False
            self.seen = time.monotonic()
        return True

    def request(self, path, payload=None, timeout=1):
        payload = {**payload, "model": self.ident}
        payload.pop("cache_prompt", None)
        payload.pop("chat_template_kwargs", None)
        if self.quiet:
            payload["reasoning_effort"] = "none"
        try:
            answer = studio.request(path, payload, timeout)
        except RuntimeError as exc:
            if not self.quiet or "reasoning" not in str(exc).lower():
                raise
            self.quiet = False
            payload.pop("reasoning_effort")
            answer = studio.request(path, payload, timeout)
        self.seen = time.monotonic()
        return answer

    def close(self):
        if self.ours:
            studio.unload(self.ident)


class _Gate:
    """As many answers at once as the model has slots. The most important question goes first,
    and one slot in five stays free for the host, so an order never waits behind a daydream."""

    def __init__(self):
        self.ready = threading.Condition()
        self.line, self.count, self.busy = [], 0, 0

    def enter(self, rank, slots, timeout):
        with self.ready:
            self.count += 1
            me = (rank, self.count)
            heapq.heappush(self.line, me)
            room = slots if rank < 1 else slots - (slots >= 3) * max(1, slots // 5)
            if not self.ready.wait_for(lambda: self.busy < room and self.line[0] == me, timeout):
                self.line.remove(me)
                heapq.heapify(self.line)
                self.ready.notify_all()
                raise RuntimeError("Too many minds are waiting for this model.")
            heapq.heappop(self.line)
            self.busy += 1
            self.ready.notify_all()

    def leave(self):
        with self.ready:
            self.busy -= 1
            self.ready.notify_all()


_server = None
_gate = _Gate()
_stats = {"turns": 0, "seconds": 0.0, "last": 0.0, "tokens": 0, "began": 0.0, "recent": []}
_memory = Path(__file__).resolve().parent / "data" / "mind.json"
SLOTS, SHARE = (1, 32), (2048, 32768)


def remember(folder):
    """Where the pinned model is written down."""
    global _memory
    _memory = Path(folder) / "mind.json"


def borrowed():
    """True while the residents think with a model that the host loaded in LM Studio."""
    return bool(_server and _server.engine == "studio" and not _server.ours)


def pinned():
    try:
        pin = json.loads(_memory.read_text(encoding="utf-8"))
        return pin if isinstance(pin, dict) and isinstance(pin.get("model"), str) else None
    except (OSError, ValueError):
        return None


def pin(choice):
    if choice:
        _memory.write_text(json.dumps(choice), encoding="utf-8")
    else:
        _memory.unlink(missing_ok=True)


def _vision_file(weights):
    """The vision projector next to these weights, or the one that belongs to the same base model."""
    near = sorted(Path(weights).parent.glob("mmproj*.gguf"))
    if near:
        return near[0]
    return next((v for w, v in _files.values() if w == Path(weights)), None)


def _launch(model, gpu, weights=None, slots=2, share=8192, label=""):
    binary = _runtime(gpu)
    if not binary:
        raise RuntimeError("No matching llama.cpp runtime.")
    if weights:
        vision = _vision_file(weights)
    else:
        weights, vision = _files[model]
    with socket.socket() as sock:
        sock.bind((_loopback, 0))
        port = sock.getsockname()[1]
    key = secrets.token_urlsafe(32)
    env = {k: v for k, v in os.environ.items() if not k.startswith(("LLAMA", "MTMD_"))}
    env.update(LLAMA_API_KEY=key, CUDA_VISIBLE_DEVICES="0" if gpu else "-1")
    args = [binary, "--model", weights, *(["--mmproj", vision] if vision else []), "--alias", "EGG", "--host", _loopback, "--port", str(port),
            "--offline", "--no-webui", "--no-slots", "--log-disable", "--reasoning", "off",
            "--parallel", str(slots), "--ctx-size", str(slots * share), "--threads", "6" if gpu else "5",
            "--gpu-layers", "99" if gpu else "0", *(["--image-min-tokens", "1024" if gpu else "256"] if vision else []), "--cache-ram", "0"]
    # Below-normal priority keeps a game or an encoder ahead of a CPU model.
    flags = subprocess.CREATE_NO_WINDOW | (0 if gpu else subprocess.BELOW_NORMAL_PRIORITY_CLASS)
    process = subprocess.Popen(args, env=env, cwd=Path(__file__).parent, creationflags=flags,
                               stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        release = _parent_job(process)
    except BaseException:
        process.terminate()
        process.wait(timeout=8)
        raise
    server = _Server(process, release, model, "GPU" if gpu else "CPU", port, key, label or TIERS[model]["label"], slots, slots * share, bool(vision) and gpu)
    try:
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f"Local runtime exited ({process.returncode}).")
            try:
                if server.request("/health").get("status") == "ok":
                    return server
            except OSError:
                pass
            time.sleep(.15)
        raise RuntimeError("The model took too long to start.")
    except BaseException:
        server.close()
        raise


def choices(guard):
    """The recommended models that can run now, best first."""
    rows = []
    for key in TIERS:
        if key not in _files:
            continue
        need = TIERS[key]["vram"]
        # A model that is already loaded counts its own memory only once.
        own = TIERS[_server.model]["vram"] if _server and _server.engine == "private" and _server.device == "GPU" and _server.model in TIERS else 0
        rows.append({"id": key + ":GPU", "label": TIERS[key]["label"] + " · GPU", "need": need,
                     "ok": bool(_runtime(True)) and guard.fits(need - own)})
    if "2B" in _files and _runtime(False):
        rows.append({"id": "2B:CPU", "label": TIERS["2B"]["label"] + " · CPU", "need": 0,
                     "ok": guard.state["freeRam"] > TIERS["2B"]["ram"]})
    return rows


def shelf(fresh=False):
    """Everything the host can pick from in LM Studio, and what is running there."""
    tiers = {str(w): k for k, (w, _) in _files.items()}
    return {"models": [{**{k: v for k, v in m.items() if k != "file"}, "eyes": bool(m["file"] and _vision_file(m["file"])), "tier": tiers.get(str(Path(m["file"])), "") if m["file"] else ""}
                       for m in studio.catalog(fresh)],
            "running": studio.running(), "pinned": pinned(), "online": studio.online()}


def status(guard=None):
    server = _server
    ready = server is not None and server.alive()
    detail = _detail if ready or server is None else "The model stopped. Load it again."
    now = time.monotonic()
    recent = [r for r in _stats["recent"] if now - r[0] < 60]
    return {"ready": ready, "model": server.model if ready else "", "device": server.device if ready else "",
            "label": server.label if ready else "No model", "vision": ready and server.sees, "detail": detail,
            "engine": server.engine if ready else "", "slots": server.slots if ready else 0, "context": server.context if ready else 0,
            "room": room() if ready else 0, "busy": _gate.busy, "waiting": len(_gate.line), "minute": len(recent), "speed": round(sum(r[1] for r in recent) / 60, 1),
            # Pictures take too long on the processor. There they remember their strokes instead.
            "sees": ready and server.sees, "installed": bool(_files) or bool(studio.catalog()), "pinned": pinned(), "current": server.pin if ready else None,
            "options": choices(guard) if guard else [], "pace": round(_stats["last"], 1), "turns": _stats["turns"]}


def room():
    """How many tokens one mind can use. All of them share the context of the model."""
    server = _server
    if not server:
        return 0
    return int(server.context / max(1, min(server.slots, max(1, minds)))) if server.engine == "studio" else int(server.context / max(1, server.slots))


# Residents that think at the same time. The world tells how many live in it.
minds = 2


def _whole(value, low, high, default):
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return default


def _open(want, guard):
    """One exact model from LM Studio's shelf."""
    global _server, _detail
    engine = "private" if want.get("engine") == "private" else "studio"
    slots, share = _whole(want.get("slots"), *SLOTS, 4), _whole(want.get("share"), *SHARE, 6144)
    gpu = want.get("gpu") != "off"
    choice = {"engine": engine, "model": str(want.get("model", ""))[:200], "slots": slots, "share": share, "gpu": "max" if gpu else "off"}
    if engine == "studio":
        live = next((m for m in studio.running() if m["id"] == choice["model"] or m["key"] == choice["model"] and not want.get("fresh")), None)
        if live and not live["ours"]:
            # The host's own model in LM Studio. Use it as it is, and leave it there afterwards.
            stop()
            studio.wake()
            _server = _Studio(live["key"], live["id"], live["name"], live["slots"], live["context"], live["vision"], False, {**choice, "slots": live["slots"]}, seen=time.monotonic())
            _detail = live["name"] + " · running in LM Studio"
            return
    row = studio.find(choice["model"])
    if not row:
        raise ValueError("LM Studio does not have this model.")
    if engine == "private" and not row["file"]:
        raise ValueError("The file of this model was not found. Use LM Studio’s server for it.")
    share = min(share, row["context"]) if row["context"] else share
    old = _server
    _detail = "Loading " + row["name"] + "…"
    if gpu:
        need = studio.estimate(row["key"], slots * share, slots) + (1.2 if engine == "private" and _vision_file(row["file"]) else .3)
        # The present model leaves first, so its memory does not count against the new one.
        if old and old.device == "GPU" and (old.engine == "private" or old.ours):
            stop()
            time.sleep(1.2)
            guard.sample()
        if not guard.fits(need):
            _detail = f"{row['name']} needs about {need:.1f} GB. That is more than the memory limit leaves free right now. Use fewer slots, a smaller model, or raise the limit."
            raise ValueError(_detail)
    stop()
    if engine == "private":
        server = _launch(row["key"], gpu, Path(row["file"]), slots, share, row["name"])
    else:
        studio.load(row["key"], slots * share, slots, "max" if gpu else "off")
        server = _Studio(row["key"], studio.OURS, row["name"], slots, slots * share, row["vision"], True, seen=time.monotonic(), device="GPU" if gpu else "CPU")
    server.pin = choice
    _server = server
    _detail = row["name"] + (" · LM Studio" if engine == "studio" else " · the Egg’s own runtime") + f" · {slots} minds at once"


def start(want, guard, slots=None):
    """Load "auto", a tier such as "9B:GPU", or a choice {engine, model, slots, share, gpu, pin}.
    Never exceeds the guard's limit."""
    global _server, _detail
    with _control:
        if isinstance(want, dict):
            try:
                _open(want, guard)
            except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                _detail = f"Could not load this model ({exc})"
                raise ValueError(_detail) from exc
            guard.sample()
            if want.get("pin"):
                pin(_server.pin)
            return status(guard)
        if want == "auto":
            # First the pinned model, then whatever the host already runs in LM Studio.
            for choice in filter(None, [pinned(), next(({"engine": "studio", "model": m["id"]} for m in studio.running() if not m["ours"]), None)]):
                try:
                    _open(choice, guard)
                    guard.sample()
                    return status(guard)
                except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                    _detail = str(exc)[:200]
        rows = choices(guard)
        plan = [r for r in rows if r["ok"]] if want == "auto" else [r for r in rows if r["id"] == want]
        if not plan:
            _detail = ("No model fits the memory budget right now. They rest until there is room." if rows
                       else "Pick a model from LM Studio in the Mind menu. Until then the scripted demo is running.")
            if want != "auto":
                raise ValueError(_detail)
            return status(guard)
        if want != "auto" and not plan[0]["ok"]:
            raise ValueError(plan[0]["label"] + " needs about %.1f GB more than the budget allows." % plan[0]["need"])
        stop()
        for row in plan:
            key, device = row["id"].split(":")
            _detail = "Loading " + row["label"] + "…"
            try:
                _server = _launch(key, device == "GPU", slots=2 if device == "CPU" else slots or 4, share=8192 if device == "CPU" else 6144)
                _server.pin = {"engine": "private", "model": next((m["key"] for m in studio.catalog() if m["file"] and Path(m["file"]) == _files[key][0]), row["id"]),
                               "slots": _server.slots, "share": _server.context // _server.slots, "gpu": "max" if device == "GPU" else "off"}
                _detail = row["label"] + f" · private and local · {_server.slots} minds at once"
                guard.sample()
                return status(guard)
            except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                _detail = f"Could not start {row['label']} ({exc})"
        return status(guard)


def stop():
    global _server, _detail
    with _control:
        old, _server = _server, None
        if old:
            old.close()
        _detail = "No model loaded."


atexit.register(stop)


def _messages(messages):
    # Inline images only. A URL or file reference never reaches the runtime.
    clean = []
    for msg in messages:
        role, content = msg["role"], msg["content"]
        if role not in ("system", "user", "assistant"):
            raise ValueError("Unsupported role.")
        if isinstance(content, list):
            parts = []
            for part in content:
                if part["type"] == "text" and isinstance(part["text"], str):
                    parts.append({"type": "text", "text": part["text"]})
                elif part["type"] == "image_url":
                    url = part["image_url"]["url"]
                    prefix, _, raw = url.partition(",")
                    if prefix != "data:image/jpeg;base64" or not raw or len(raw) > 2_000_000:
                        raise ValueError("Expected an inline eye image.")
                    base64.b64decode(raw, validate=True)
                    parts.append({"type": "image_url", "image_url": {"url": url}})
                else:
                    raise ValueError("Unsupported content.")
            content = parts
        elif not isinstance(content, str):
            raise ValueError("Unsupported content.")
        clean.append({"role": role, "content": content})
    return clean


def _json(message):
    """The answer itself. A thinking model may leave it behind its thoughts."""
    text = message.get("content") or message.get("reasoning_content") or ""
    text = re.sub(r"^.*</think>", "", text, flags=re.S).strip()
    if not text.startswith("{"):
        text = text[text.find("{"):text.rfind("}") + 1]
    answer = json.loads(text)
    if not isinstance(answer, dict):
        raise ValueError("Expected an object from the local model.")
    return answer


def _wire(schema):
    """Engines read either the fields or the alternatives of an object. The alternatives are the stricter ones."""
    return {"type": "object", "anyOf": schema["anyOf"]} if "anyOf" in schema and "properties" in schema else schema


def decide(messages, schema, *, temperature=.35, tokens=448, timeout=75, rank=5):
    """Return one JSON object that follows `schema`. The caller validates its meaning."""
    server = _server
    if not server or not server.alive():
        raise RuntimeError("Load the local model first.")
    if not server.sees:
        messages = [{**m, "content": "\n".join(p["text"] for p in m["content"] if p["type"] == "text")} if isinstance(m["content"], list) else m for m in messages]
    _gate.enter(rank, server.slots, timeout)
    began = time.monotonic()
    try:
        response = server.request("/v1/chat/completions", {
            "model": "EGG", "messages": _messages(messages), "max_tokens": tokens, "temperature": temperature,
            "stream": False, "cache_prompt": True, "chat_template_kwargs": {"enable_thinking": False},
            "response_format": {"type": "json_schema", "json_schema": {"name": "decision", "strict": True, "schema": _wire(schema)}},
        }, timeout=timeout)
    finally:
        _gate.leave()
    if server is not _server:
        raise RuntimeError("The local model changed during this turn.")
    choice = response["choices"][0]
    if choice.get("finish_reason") == "length":
        raise RuntimeError("Model output exceeded this turn’s budget.")
    answer = _json(choice["message"])
    now = time.monotonic()
    _stats["last"] = now - began
    _stats["turns"] += 1
    _stats["seconds"] += _stats["last"]
    _stats["recent"] = [r for r in _stats["recent"][-400:] if now - r[0] < 60] + [(now, (response.get("usage") or {}).get("completion_tokens", 0))]
    return answer
