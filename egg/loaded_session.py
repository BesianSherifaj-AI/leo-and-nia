"""A bounded, one-turn pipe to the pinned Windows LM Studio SDK helper."""
from dataclasses import asdict, dataclass
import ctypes
import hashlib
import json
import math
import os
from pathlib import Path, PureWindowsPath
import stat
import subprocess
import threading
import time


_NODE = ("AppData/Local/Programs/RION-Toolchains/Node/"
         "24.19.0/node-v24.19.0-win-x64/node.exe")
_NODE_SHA256 = "3602f2bb1a10f2cbab4c36886218a33c1ab3db87290e73b033c46c77147d0237"
_HELPER = Path(__file__).resolve().with_suffix(".cjs")
_LIMIT = 512_000


class HelperFailed(RuntimeError):
    """The local helper failed during this request."""


@dataclass(frozen=True)
class Instance:
    key: str
    ident: str
    instanceReference: str
    vision: bool
    context: int

    @property
    def label(self):
        return self.ident

    @property
    def slots(self):
        # listLoaded supplies total context, not the server's parallelism.
        # Budget at most two Egg residents, leaving >= 2048 tokens each.
        return 2 if self.context >= 4096 else 1


def _profile():
    # Dawn redirects HOME and USERPROFILE. Query only the current process's
    # profile directory using the Windows GetCurrentProcessToken pseudo-handle.
    if os.name != "nt":
        raise RuntimeError("Local SDK unavailable.")
    query = ctypes.WinDLL("userenv.dll", winmode=0x800).GetUserProfileDirectoryW
    query.argtypes = (ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_uint32))
    query.restype = ctypes.c_int
    buf = ctypes.create_unicode_buffer(32768)
    size = ctypes.c_uint32(len(buf))
    if not query(ctypes.c_void_p(-4), buf, ctypes.byref(size)):
        raise RuntimeError("Windows profile unavailable.")
    return buf.value


def _node():
    home = PureWindowsPath(_profile())
    if (not home.is_absolute() or len(home.drive) != 2 or len(home.parts) < 2
            or any(part == ".." or ":" in part for part in home.parts[1:])
            or ctypes.windll.kernel32.GetDriveTypeW(home.anchor) != 3):  # DRIVE_FIXED
        raise RuntimeError("Expected a local Windows profile.")
    node = home / _NODE
    for part in [*reversed(node.parents), node]:
        if os.lstat(part).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise RuntimeError("Redirected Node path.")
    if Path(node).resolve(strict=True) != node:
        raise RuntimeError("Unexpected Node path.")
    with open(node, "rb") as binary:
        if hashlib.file_digest(binary, "sha256").hexdigest() != _NODE_SHA256:
            raise RuntimeError("Unexpected Node executable.")
    return str(node)


def _start():
    node = _node()
    # In particular, do not inherit NODE_OPTIONS, NODE_PATH or server settings.
    env = {k: os.environ[k] for k in ("SystemRoot", "TEMP", "TMP") if k in os.environ}
    return subprocess.Popen(
        [node, "--no-warnings", str(_HELPER)], executable=node, shell=False, env=env,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW, close_fds=True,
    )


def _exchange(request, timeout, cancelled=None):
    if not math.isfinite(timeout) or timeout <= 0:
        raise TimeoutError("Local SDK deadline expired.")
    timeout = min(timeout, 300)
    deadline = time.monotonic() + timeout

    def remaining():
        if cancelled is not None and cancelled.is_set():
            raise RuntimeError("Local request cancelled.")
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("Local SDK deadline expired.")
        return left

    request["ms"] = max(1, int(timeout * 1000))
    remaining()
    frame = json.dumps(request, allow_nan=False, separators=(",", ":")).encode() + b"\n"
    if len(frame) > 25_000_000:
        raise ValueError("Oversized local request.")
    remaining()
    sent, done = threading.Event(), threading.Event()
    reply = b""

    def transfer():
        nonlocal reply
        try:
            proc.stdin.write(frame)
            proc.stdin.flush()
            sent.set()
            reply = proc.stdout.read(_LIMIT + 1)
        except OSError:
            pass
        finally:
            done.set()

    with _start() as proc:
        # Keep stdin open after the frame. EOF aborts the SDK prediction, even
        # if the parent exits. The watchdog also covers a blocked write/list/upload.
        worker = threading.Thread(target=transfer, daemon=True)
        try:
            remaining()
            worker.start()
            while not done.wait(min(.025, remaining())):
                pass
            if not reply or len(reply) > _LIMIT:
                raise HelperFailed("Local SDK request failed.")
            try:
                code = proc.wait(timeout=remaining())
            except subprocess.TimeoutExpired:
                raise TimeoutError("Local SDK deadline expired.") from None
            if code != 0:
                raise HelperFailed("Local SDK request failed.")
        finally:
            if proc.poll() is None:
                if sent.is_set():
                    proc.stdin.close()
                    try:
                        proc.wait(timeout=.1)
                    except subprocess.TimeoutExpired:
                        pass
                if proc.poll() is None:
                    proc.kill()
            if worker.ident is not None:
                worker.join()
    remaining()
    try:
        result = json.loads(reply)
    except (ValueError, RecursionError):
        raise HelperFailed("Local SDK request failed.") from None
    remaining()
    return result


def list_loaded(timeout=6):
    """Return private selection handles. Expose only provider-issued tickets to the UI."""
    rows = _exchange({"op": "list"}, timeout)
    if not isinstance(rows, list) or len(rows) > 128:
        raise ValueError("Invalid local list.")
    return [Instance(**row) for row in rows]


def generate(instance, payload, timeout, cancelled):
    """Return a single final choice. Egg validates it against the full decision schema."""
    if (not isinstance(instance, Instance) or type(instance.vision) is not bool
            or not instance.instanceReference or payload.get("model") != instance.ident):
        raise ValueError("Invalid local selection.")
    if not instance.vision and any(
            isinstance(message, dict) and isinstance(message.get("content"), list)
            and any(isinstance(part, dict) and part.get("type") == "image_url"
                    for part in message["content"])
            for message in payload.get("messages", [])):
        raise ValueError("Text-only model received an eye frame.")
    return _exchange({"op": "generate", "instance": asdict(instance), "payload": payload},
                     timeout, cancelled)
