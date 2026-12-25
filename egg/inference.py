"""Private local inference. Uses the llama.cpp runtime and weights already installed with
LM Studio. Nothing is downloaded, and LM Studio itself is never contacted or changed."""
import atexit
import base64
import ctypes
from ctypes import wintypes
from dataclasses import dataclass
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

_studio = Path.home() / ".lmstudio"
_backends = _studio / "extensions/backends"
_models = _studio / "models"
_loopback = "127.0.0.1"
# VRAM needed in GiB with two decision slots and the vision projector loaded.
TIERS = {
    "9B": {"label": "Qwen3.5 9B", "vram": 10.2, "ram": 9.0, "designs": True,
           "weights": ["unsloth/Qwen3.5-9B-GGUF/Qwen3.5-9B-Q4_K_M.gguf", "**/Qwen3.5-9B-Q4_K_M.gguf"],
           "vision": ["unsloth/Qwen3.5-9B-GGUF/mmproj*.gguf", "lmstudio-community/Qwen3.5-9B-GGUF/mmproj*.gguf", "**/*Qwen3.5-9B*/mmproj*.gguf"]},
    "4B": {"label": "Qwen3.5 4B", "vram": 6.4, "ram": 6.0, "designs": True,
           "weights": ["**/Qwen3.5-4B-Q4_K_M.gguf"], "vision": ["**/*Qwen3.5-4B*/mmproj*.gguf"]},
    "2B": {"label": "Qwen3.5 2B", "vram": 4.2, "ram": 4.0, "designs": False,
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


_server: _Server | None = None
_stats = {"turns": 0, "seconds": 0.0, "last": 0.0}


def _launch(model, gpu):
    binary = _runtime(gpu)
    if not binary:
        raise RuntimeError("No matching llama.cpp runtime.")
    weights, vision = _files[model]
    with socket.socket() as sock:
        sock.bind((_loopback, 0))
        port = sock.getsockname()[1]
    key = secrets.token_urlsafe(32)
    env = {k: v for k, v in os.environ.items() if not k.startswith(("LLAMA", "MTMD_"))}
    env.update(LLAMA_API_KEY=key, CUDA_VISIBLE_DEVICES="0" if gpu else "-1")
    args = [binary, "--model", weights, "--mmproj", vision, "--alias", "EGG", "--host", _loopback, "--port", str(port),
            "--offline", "--no-webui", "--no-slots", "--log-disable", "--reasoning", "off",
            "--parallel", "2", "--ctx-size", "16384", "--threads", "6" if gpu else "5",
            "--gpu-layers", "99" if gpu else "0", "--image-min-tokens", "1024" if gpu else "256", "--cache-ram", "0"]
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
    server = _Server(process, release, model, "GPU" if gpu else "CPU", port, key)
    try:
        deadline = time.monotonic() + 60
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
    """Every tier that can run now, best first, with the reason when one cannot."""
    rows = []
    for key in TIERS:
        if key not in _files:
            continue
        need = TIERS[key]["vram"]
        # A model that is already loaded counts its own memory only once.
        own = TIERS[_server.model]["vram"] if _server and _server.device == "GPU" else 0
        rows.append({"id": key + ":GPU", "label": TIERS[key]["label"] + " · GPU", "need": need,
                     "ok": bool(_runtime(True)) and guard.fits(need - own)})
    if "2B" in _files and _runtime(False):
        rows.append({"id": "2B:CPU", "label": TIERS["2B"]["label"] + " · CPU", "need": 0,
                     "ok": guard.state["freeRam"] > TIERS["2B"]["ram"]})
    return rows


def status(guard=None):
    server = _server
    ready = server is not None and server.process.poll() is None
    detail = _detail if ready or server is None else "The model stopped. Load it again."
    return {"ready": ready, "model": server.model if ready else "", "device": server.device if ready else "",
            "label": TIERS[server.model]["label"] if ready else "Autopilot", "vision": ready, "detail": detail,
            # Small models talk well but draw and compose poorly. The library helps them out.
            "designs": ready and TIERS[server.model]["designs"],
            "options": choices(guard) if guard else [], "pace": round(_stats["last"], 1), "turns": _stats["turns"]}


def start(want, guard):
    """Load "auto" or an exact tier such as "9B:GPU". Never exceeds the guard's limit."""
    global _server, _detail
    with _control:
        rows = choices(guard)
        plan = [r for r in rows if r["ok"]] if want == "auto" else [r for r in rows if r["id"] == want]
        if not plan:
            _detail = ("No tier fits the memory budget right now. Autopilot is running." if rows
                       else "No Qwen3.5 model was found in LM Studio’s models folder. Autopilot is running.")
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
                _server = _launch(key, device == "GPU")
                _detail = row["label"] + " · private and local"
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


def decide(messages, schema, *, temperature=.35, tokens=448, timeout=75):
    """Return one JSON object that follows `schema`. The caller validates its meaning."""
    server = _server
    if not server or server.process.poll() is not None:
        raise RuntimeError("Load the local model first.")
    began = time.monotonic()
    response = server.request("/v1/chat/completions", {
        "model": "EGG", "messages": _messages(messages), "max_tokens": tokens, "temperature": temperature,
        "stream": False, "cache_prompt": True, "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_schema", "json_schema": {"name": "decision", "strict": True, "schema": schema}},
    }, timeout=timeout)
    if server is not _server:
        raise RuntimeError("The local model changed during this turn.")
    choice = response["choices"][0]
    if choice.get("finish_reason") == "length":
        raise RuntimeError("Model output exceeded this turn’s budget.")
    answer = json.loads(choice["message"]["content"])
    if not isinstance(answer, dict):
        raise ValueError("Expected an object from the local model.")
    _stats["last"] = time.monotonic() - began
    _stats["turns"] += 1
    _stats["seconds"] += _stats["last"]
    return answer
