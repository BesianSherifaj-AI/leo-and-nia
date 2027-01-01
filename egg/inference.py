"""Local inference with any model that LM Studio has installed, and several answers at once.

There are two ways to run one. "studio" is LM Studio's own server: use what is running there or
load a model into it. "private" starts LM Studio's llama.cpp runtime for the Egg alone, which can
also give eyes to a model whose vision file sits next to it. Nothing is ever downloaded."""
import atexit
import base64
import ctypes
from ctypes import wintypes
from contextlib import nullcontext
from contextvars import ContextVar
from dataclasses import dataclass, field
import heapq
import http.client
import json
import repair
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading
import time

import streaming


class _LegacyStudio:
    """Do not even locate the legacy CLI during a loaded-only launch."""
    def __getattr__(self, name):
        import studio
        return getattr(studio, name)


studio = _LegacyStudio()


class TooLong(ValueError, RuntimeError):
    """The answer reached the token limit before it was complete."""
    too_long = True


_turn = ContextVar("worker_turn", default=None)


class WorkerTurn:
    """Bind a numbered worker question to the selection present at dispatch."""
    def __init__(self):
        self.server = _server
        self.cancelled = False

    def cancel(self):
        with _gate.ready:
            self.cancelled = True
            _gate.ready.notify_all()

    def run(self, fn, *args, **kwargs):
        if self.cancelled:
            return
        token = _turn.set(self)
        try:
            return fn(*args, **kwargs)
        finally:
            _turn.reset(token)


def _require_current():
    turn = _turn.get()
    if turn and (turn.cancelled or turn.server is not _server):
        raise RuntimeError("The worker cancelled this question or the model changed.")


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


_files = {}  # Populated only when the original Mind is explicitly enabled.


def enable_legacy():
    global _files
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

    def request(self, path, payload=None, timeout=1, draft=None):
        payload = dict(payload or {})
        payload.pop("_allow_thinking", None)
        if draft:
            answer = streaming.post(_loopback, self.port, path, payload, timeout, draft,
                                    {"Authorization": "Bearer " + self.key})
            if answer is not None:
                return answer
            payload = {**payload, "stream": False}
            payload.pop("stream_options", None)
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
    detached: bool = False

    def _loaded(self):
        if self.detached:
            return False
        rows = studio.loaded(strict=True)
        if rows is None or self.detached:
            return False
        if not any(m["id"] == self.ident and m["key"] == self.model for m in rows):
            self.detached = True
            return False
        self.seen = time.monotonic()
        return True

    def alive(self):
        # A cached answer is for display only. Never use it to authorize a POST.
        return not self.detached and ((self.seen > 0 and time.monotonic() - self.seen < 20) or self._loaded())

    def _require_loaded(self):
        if not self._loaded():
            raise RuntimeError("Cannot confirm the selected LM Studio instance is loaded. Check Mind.")

    def request(self, path, payload=None, timeout=1, draft=None):
        payload = {**payload, "model": self.ident}
        allow_thinking = bool(payload.pop("_allow_thinking", False))
        payload.pop("cache_prompt", None)
        payload.pop("chat_template_kwargs", None)
        if allow_thinking:
            payload["reasoning_effort"] = "high"
        elif self.quiet:
            payload["reasoning_effort"] = "none"
        def send():
            if draft and payload.get("stream"):
                self._require_loaded()
                result = streaming.post(studio.HOST, studio.PORT, path, payload, timeout, draft)
                if result is not None:
                    return result
                payload["stream"] = False
                payload.pop("stream_options", None)
            self._require_loaded()
            return studio.request(path, payload, timeout)

        try:
            answer = send()
        except RuntimeError as exc:
            if "reasoning" not in str(exc).lower() or not (allow_thinking or self.quiet):
                raise
            if self.quiet:
                self.quiet = False
            payload.pop("reasoning_effort", None)
            answer = send()
        self.seen = time.monotonic()
        return answer

    def close(self):
        if self.detached:
            return
        self.detached = True
        if self.ours:
            studio.unload(self.ident)


class _Gate:
    """As many answers at once as the model has slots. The most important question goes first,
    and one slot in five stays free for the host, so an order never waits behind a daydream.
    Thinking for oneself (rank 5 and later) gets a turn too: once such a question has waited ROTATE
    seconds, and none of its kind began in that time, the next free place is kept for the one that
    waited longest. Orders and conversation still go first. With three or more places, only one
    long request runs at a time. Each step of a deep thought queues again."""
    ROTATE = 8.0

    def __init__(self):
        self.ready = threading.Condition()
        self.line, self.count, self.busy, self.urgent = [], 0, 0, 0
        self.head_start_until = 0.0
        self.since, self.background_at = {}, 0.0
        self.long, self.longs = 0, set()

    def due(self, now):
        """The background question whose turn it is, or None."""
        if now - self.background_at < self.ROTATE:
            return None
        waiting = [(self.since[r[1]], r) for r in self.line if r[2] >= 5 and now - self.since[r[1]] >= self.ROTATE
                   and not (r[1] in self.longs and self.long)]
        return min(waiting)[1] if waiting else None

    def enter(self, rank, slots, timeout, long=False):
        with self.ready:
            _require_current()
            self.count += 1
            # At most two waves of newer ordinary work can jump ahead per
            # priority level. Host requests retain absolute precedence.
            ticket = self.count
            me = (rank if rank < 1 else rank + ticket // (2 * slots), ticket, rank)
            heapq.heappush(self.line, me)
            self.since[ticket] = time.monotonic()
            if long and slots >= 3:
                self.longs.add(ticket)
            # Reserve capacity for Orders. A running Order already occupies its
            # reservation, so a four-slot model can still serve three residents.
            ordinary = slots - (max(1, slots // 5) if slots >= 3 else 0)
            urgent_limit = max(2, slots // 2)
            def ready(now):
                _require_current()
                # Share reading speed with a new batch of orders for one second.
                # A stalled answer must not silence every other mind after that.
                def eligible(row):
                    if row[1] in self.longs and self.long:
                        return False
                    if row[2] < 1:
                        return self.urgent < urgent_limit
                    if row[2] >= 5 and self.urgent:
                        # Keep space for the next order where the model allows it.
                        reserve = slots >= 3 and self.urgent < urgent_limit
                        if now < self.head_start_until or (reserve and self.busy >= slots - 1):
                            return False
                    return self.busy - self.urgent < ordinary
                turn_of = self.due(now) if slots >= 3 else None
                if turn_of is not None:
                    # It keeps to the places ordinary work may have. What it may take is the place
                    # that is otherwise held back for a second order while one order or talk runs.
                    if turn_of == me:
                        # An eligible order or conversation may still be waking up after a release.
                        return (self.busy < slots and self.busy - self.urgent < ordinary
                                and not any(r[2] < 1 and eligible(r) for r in self.line))
                    # Everything but an order or conversation leaves the last ordinary place to it.
                    if rank >= 1 and self.busy - self.urgent >= ordinary - 1:
                        return False
                return self.busy < slots and min((r for r in self.line if eligible(r)), default=None) == me
            try:
                turn = _turn.get()
                if hasattr(turn, "queue_timeout"):
                    timeout = turn.queue_timeout(timeout)
                deadline = time.monotonic() + timeout
                while not ready(now := time.monotonic()):
                    if now >= deadline:
                        if hasattr(turn, "check_eye"):
                            turn.check_eye()
                        raise RuntimeError("Too many minds are waiting for this model.")
                    # Recheck at the end of the head start even if nobody leaves.
                    wake = deadline
                    if rank >= 5 and self.urgent and now < self.head_start_until:
                        wake = min(wake, self.head_start_until)
                    if rank >= 5 and slots >= 3:
                        # Look again when this question, or the rotation, comes due.
                        after = max(self.since[ticket], self.background_at) + self.ROTATE
                        wake = min(wake, after if after > now else now + .25)
                    self.ready.wait(wake - now)
            finally:
                self.since.pop(ticket, None)
                held = ticket in self.longs
                self.longs.discard(ticket)
                self.line.remove(me)
                heapq.heapify(self.line)
                self.ready.notify_all()
            self.busy += 1
            self.long += int(held)
            if rank >= 5:
                self.background_at = time.monotonic()
            if rank < 1 and not self.urgent:
                self.head_start_until = time.monotonic() + 1.0
            self.urgent += int(rank < 1)

    def leave(self, rank=5, long=False):
        with self.ready:
            self.busy -= 1
            self.long -= int(bool(long) and self.long > 0)
            self.urgent -= int(rank < 1)
            self.ready.notify_all()


_server = None
_gate = _Gate()
_stats = {"turns": 0, "last": 0.0, "recent": []}
_stat_lock = threading.Lock()
_fast_thinking = True
_warming = False
_pending = {}  # Only public prefixes, at most four nearby residents.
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


def status(guard=None, *, loaded_only=False):
    loaded_only = loaded_only or _turn.get() is not None
    server = _server
    ready = server is not None and server.alive()
    detail = _detail if ready or server is None else "The model stopped. Load it again."
    now = time.monotonic()
    with _stat_lock:
        recent = [r for r in _stats["recent"] if now - r[0] < 60]
        last, turns = _stats["last"], _stats["turns"]
    latency = _latency(recent)
    return {"ready": ready, "model": server.model if ready else "", "device": server.device if ready else "",
            "label": server.label if ready else "No model", "vision": ready and server.sees, "detail": detail,
            "engine": server.engine if ready else "", "slots": server.slots if ready else 0, "context": server.context if ready else 0,
            "room": room() if ready else 0, "fastThinking": _fast_thinking, "busy": _gate.busy, "waiting": len(_gate.line), "minute": len(recent), "speed": round(sum(r[1] for r in recent) / 60, 1),
            # Pictures take too long on the processor. There they remember their strokes instead.
            "sees": ready and server.sees, "installed": False if loaded_only else bool(_files) or bool(studio.catalog()), "pinned": None if loaded_only else pinned(), "current": server.pin if ready else None,
            "options": choices(guard) if guard and not loaded_only else [], "pace": round(last, 1), "turns": turns, "latency": latency}


def _latency(recent):
    """Last minute of completed model calls. Keep only counts and timings, never prompts or pictures."""
    if not recent:
        return {"samples": 0}
    n = len(recent)
    elapsed = sorted(r[3] + r[4] for r in recent)
    return {"samples": n, "promptTokens": sum(r[2] for r in recent), "outputTokens": sum(r[1] for r in recent),
            "meanQueueMs": round(sum(r[3] for r in recent) * 1000 / n),
            "meanModelMs": round(sum(r[4] for r in recent) * 1000 / n),
            "p50Ms": round(elapsed[(n - 1) // 2] * 1000), "p95Ms": round(elapsed[(95 * n - 1) // 100] * 1000)}


def room():
    """How many tokens one mind can use. All of them share the context of the model."""
    server = _server
    if not server:
        return 0
    if hasattr(server, "router"):
        return server.context // server.slots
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
    if "fastThinking" in want:
        fast_thinking(want["fastThinking"])
    choice["fastThinking"] = _fast_thinking
    if engine == "studio":
        rows = studio.loaded()
        if rows is None:
            raise RuntimeError("LM Studio is busy and did not answer. Try again in a moment.")
        live = next((m for m in rows if m["id"] == choice["model"] or m["key"] == choice["model"] and not want.get("fresh")), None)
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


def _shares(key, slots, guard):
    """Tokens per mind to try, most first. The full instructions need 13,000, below that they get a short version."""
    small, tier = 6144, TIERS[key]["vram"]
    try:
        row = next((m for m in studio.catalog() if m["file"] and Path(m["file"]) == _files[key][0]), None)
        if row and guard.fits(tier + max(0, studio.estimate(row["key"], slots * 16384, slots) - studio.estimate(row["key"], slots * small, slots))):
            return [16384, small]
    except (OSError, KeyError, TypeError, ValueError):
        pass
    return [small]


def start(want, guard, slots=None):
    """Only an explicit model or tier may load. A saved preference is never a request."""
    global _server, _detail
    with _control:
        if isinstance(want, dict):
            if set(want) == {"fastThinking"}:
                fast_thinking(want["fastThinking"])
                if _server and _server.pin:
                    _server.pin["fastThinking"] = _fast_thinking
                return status(guard)
            model = want.get("model")
            if not isinstance(model, str) or not model.strip() or model.strip().lower() == "auto":
                raise ValueError("Choose a specific model in Mind.")
            if want.get("engine", "studio") not in ("studio", "private"):
                raise ValueError("Unknown local engine.")
            try:
                _open(want, guard)
            except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                _detail = f"Could not load this model ({exc})"
                raise ValueError(_detail) from exc
            guard.sample()
            if want.get("pin"):
                pin(_server.pin)
            return status(guard)
        if not isinstance(want, str) or want in ("auto", ""):
            raise ValueError("Choose a specific model in Mind.")
        row = next((r for r in choices(guard) if r["id"] == want), None)
        if not row:
            raise ValueError("That model is unavailable. Choose a model in Mind.")
        if not row["ok"]:
            raise ValueError(row["label"] + " needs about %.1f GB more than the budget allows." % row["need"])
        if _server and _server.device == "GPU":
            stop()
            time.sleep(1.2)  # Its memory is free a moment later.
            guard.sample()
        stop()
        key, device = row["id"].split(":")
        share = 8192 if device == "CPU" else _shares(key, slots or 4, guard)[0]
        _detail = "Loading " + row["label"] + "…"
        try:
            _server = _launch(key, device == "GPU", slots=2 if device == "CPU" else slots or 4, share=share)
            _server.pin = {"engine": "private", "model": next((m["key"] for m in studio.catalog() if m["file"] and Path(m["file"]) == _files[key][0]), row["id"]),
                           "slots": _server.slots, "share": _server.context // _server.slots, "gpu": "max" if device == "GPU" else "off"}
            _detail = row["label"] + f" · private and local · {_server.slots} minds at once"
            guard.sample()
        except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
            _detail = f"Could not start {row['label']} ({exc})"
            raise ValueError(_detail) from exc
        return status(guard)


def stop():
    global _server, _detail
    with _control:
        old, _server = _server, None
        with _gate.ready:
            _pending.clear()
            _gate.ready.notify_all()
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


def _text_only(messages):
    """Keep text supplied to the turn and omit every image for a text-only model."""
    clean = []
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, list):
            text = []
            for part in content:
                if not isinstance(part, dict):
                    raise ValueError("Unsupported text-only content.")
                if part.get("type") == "text" and isinstance(part.get("text"), str):
                    text.append(part["text"])
                elif part.get("type") != "image_url":
                    raise ValueError("Unsupported text-only content.")
            clean.append({**msg, "content": "\n".join(text)})
        else:
            clean.append(msg)
    return clean


def _json(message, schema=None, *, cut=False):
    """Read the answer itself, including small-model JSON slips."""
    text = message.get("content") or message.get("reasoning_content") or ""
    text = re.sub(r"^.*</think>", "", text, flags=re.S).strip()
    if schema is not None:
        return repair.read(text, schema, cut=cut)
    if not text.startswith("{"):
        text = text[text.find("{"):text.rfind("}") + 1]
    answer = json.loads(text)
    if not isinstance(answer, dict):
        raise ValueError("Expected an object from the local model.")
    return answer


def _wire(schema):
    """Only the alternatives go to the decoder. Retain the unabridged schema for local checks."""
    if "anyOf" not in schema or "properties" not in schema:
        return schema
    # Factor shared names, block lists and shapes within this one turn. A
    # definition always contains the original grammar, never another ref.
    root = {"type": "object", "anyOf": schema["anyOf"]}
    groups, definitions = {}, {}

    def collect(rule):
        if rule.get("type") == "array" or len(rule.get("enum", ())) > 5:
            key = json.dumps(rule, ensure_ascii=False, separators=(",", ":"))
            if len(key) > 120 and '"$ref"' not in key:
                groups.setdefault(key, []).append(rule)
        for item in rule.get("anyOf", ()):
            collect(item)
        for item in rule.get("properties", {}).values():
            collect(item)
        if "items" in rule:
            collect(rule["items"])

    collect(root)
    links = {id(rule): "shared" + str(i) for i, group in enumerate(groups.values()) if len(group) > 1 for rule in group}
    if not links:
        return root

    def pack(rule):
        if name := links.get(id(rule)):
            definitions[name] = rule
            return {"$ref": "#/$defs/" + name}
        out = dict(rule)
        if "anyOf" in rule:
            out["anyOf"] = [pack(v) for v in rule["anyOf"]]
        if "properties" in rule:
            out["properties"] = {k: pack(v) for k, v in rule["properties"].items()}
        if "items" in rule:
            out["items"] = pack(rule["items"])
        return out

    return {**pack(root), "$defs": definitions}


def _record(response, queued, began, now):
    usage = response.get("usage") or {}
    receipt = (now, usage.get("completion_tokens") or 0, usage.get("prompt_tokens") or 0, began - queued, now - began)
    with _stat_lock:
        _stats["last"] = now - queued
        _stats["turns"] += 1
        _stats["recent"] = [r for r in _stats["recent"][-400:] if now - r[0] < 60] + [receipt]


def fast_thinking(enabled):
    """Host switch. A request already in flight is allowed to finish."""
    global _fast_thinking
    with _gate.ready:
        _fast_thinking = enabled is not False
        if not _fast_thinking:
            _pending.clear()
        _gate.ready.notify_all()


def warm(messages):
    """Queue only the two immutable text messages. The picture and live turn stay out."""
    global _warming
    if _turn.get() is not None or hasattr(_server, "router"):
        return False
    if len(messages) < 2 or [m["role"] for m in messages[:2]] != ["system", "user"]:
        return False
    if not all(isinstance(m["content"], str) for m in messages[:2]):
        return False
    with _gate.ready:
        if not _fast_thinking or not _server:
            return False
        key = messages[0]["content"].partition("\n")[0].partition(".")[0]
        _pending[key] = (_server, _messages(messages[:2]), time.monotonic())
        if len(_pending) > 4:
            _pending.pop(next(iter(_pending)))
        if not _warming:
            _warming = True
            threading.Thread(target=_warm_idle, name="Egg prefix", daemon=True).start()
        return True


def _warm_idle():
    global _warming
    while True:
        with _gate.ready:
            # Lower priority than every ticket. Take a slot atomically only at idle.
            _gate.ready.wait_for(lambda: not _pending or (not _gate.line and not _gate.busy))
            if not _pending:
                _warming = False
                _gate.ready.notify_all()
                return
            server, prefix, queued = _pending.pop(next(iter(_pending)))
            if not _fast_thinking or server is not _server:
                continue
            _gate.busy += 1
        try:
            payload = {"model": "EGG", "messages": [*prefix, {"role": "user", "content": "."}],
                       "max_tokens": 1, "temperature": 0, "stream": False, "cache_prompt": True,
                       "chat_template_kwargs": {"enable_thinking": False}}
            began = time.monotonic()
            response = server.request("/v1/chat/completions", payload, timeout=45)
            _record(response, queued, began, time.monotonic())
        except Exception:
            # A failed prefill has no decision to recover and must never retry a turn.
            pass
        finally:
            _gate.leave(10)


def decide(messages, schema, *, temperature=.35, tokens=448, timeout=75, rank=5, draft=None, text_correction=False):
    """Return one JSON object that follows `schema`. The caller validates its meaning."""
    _require_current()
    server = _server
    if not server or not server.alive():
        raise RuntimeError("Load the local model first.")
    if not server.sees:
        messages = _text_only(messages)
    turn = _turn.get()
    original = schema
    if turn is not None:
        messages, schema, tokens = server.router.prepare(messages, schema, tokens)
        draft = None
    local_turn = turn is not None and server.choice.provider == "local"
    request_timeout = timeout
    wait_timeout = timeout
    if local_turn:
        import providers
        request_timeout = max(timeout, providers.answer_time(tokens))
        if rank < 1:
            wait_timeout = max(timeout, min(300, 465 - request_timeout))
    # Validate pictures and construct the grammar before occupying a prediction slot.
    payload = {
        "model": "EGG", "messages": _messages(messages), "max_tokens": tokens, "temperature": temperature,
        "stream": False, "cache_prompt": True, "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_schema", "json_schema": {"name": "decision", "strict": True, "schema": _wire(schema)}},
    }
    queued = time.monotonic()
    if draft:
        payload.update(stream=True, stream_options={"include_usage": True})
    with turn.text_correction(payload["messages"]) if text_correction and turn is not None else nullcontext():
        _gate.enter(rank, server.slots, wait_timeout)
        try:
            began = time.monotonic()
            if server is not _server:
                raise RuntimeError("The local model changed while this turn was waiting.")
            _require_current()
            if turn is not None and not local_turn:
                timeout -= began - queued
                if timeout <= 0:
                    raise TimeoutError("Decision expired in queue.")
            if not local_turn:
                request_timeout = timeout
            response = server.request("/v1/chat/completions", payload, timeout=request_timeout, **({"draft": draft} if draft else {}))
            now = time.monotonic()
        finally:
            _gate.leave(rank)
    if server is not _server:
        raise RuntimeError("The local model changed during this turn.")
    _require_current()
    _record(response, queued, began, now)
    choice = response["choices"][0]
    if choice.get("finish_reason") == "length":
        if schema.get("properties", {}).keys() & (streaming.LISTS | {"abc"}):
            part = streaming.partial(choice["message"].get("content") or "")
            if part:
                return part
        return _json(choice["message"], schema, cut=True)
    if turn is not None:
        from providers import checked_decision
        if turn.kind == "choose" and server.choice.provider == "vast":
            return checked_decision(choice["message"], original, choice_decoder=schema)
        return checked_decision(choice["message"], schema)
    return _json(choice["message"], schema)


def complete(messages, *, temperature=.65, tokens=2500, timeout=150, rank=9, thinking=True):
    """Return free text from the same loaded model, with internal reasoning enabled when supported."""
    _require_current()
    server = _server
    if not server or not server.alive():
        raise RuntimeError("Load the local model first.")
    if not server.sees:
        messages = _text_only(messages)
    payload = {
        "model": "EGG", "messages": _messages(messages), "max_tokens": max(1, min(2500, int(tokens))),
        "temperature": max(0.0, min(1.5, float(temperature))), "stream": False,
        "_allow_thinking": bool(thinking),
    }
    if server.engine != "studio":
        payload["chat_template_kwargs"] = {"enable_thinking": bool(thinking)}
    queued = time.monotonic()
    deadline = queued + max(.001, float(timeout))
    _gate.enter(rank, server.slots, deadline - queued, long=True)
    try:
        began = time.monotonic()
        if server is not _server:
            raise RuntimeError("The local model changed while this thought was waiting.")
        remaining = deadline - began
        if remaining <= 0:
            raise TimeoutError("Longer thought reached its time limit while waiting for the model.")
        response = server.request("/v1/chat/completions", payload, timeout=remaining)
        now = time.monotonic()
    finally:
        _gate.leave(rank, long=True)
    if server is not _server:
        raise RuntimeError("The local model changed during this thought.")
    _require_current()
    _record(response, queued, began, now)
    choice = response.get("choices", [{}])[0]
    if choice.get("finish_reason") == "length":
        raise TooLong("Longer thought reached its 2500 token limit.")
    text = (choice.get("message") or {}).get("content")
    if not isinstance(text, str) or not text.strip():
        raise ValueError("The local model returned no free-text answer.")
    return text.strip()
