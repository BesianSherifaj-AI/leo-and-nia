"""AI World, the home of Leo and Nia. A private local server for one shared simulation.

    python egg/server.py                  start the show and open the studio
    python egg/server.py --legacy-mind   use the original model installation and loading controls
    python egg/server.py --model none     run the scripted demo without a language model
"""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import socket
from socketserver import TCPServer
import subprocess
import sys
from tempfile import NamedTemporaryFile
import threading
import time
from urllib.parse import parse_qs, urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import decisions
import archive as memory_archive
import mindstore
import context
import inference
import providers
import listen
import life
from blackbox import Recorder
from audience import Audience
from computers import Computers
from pc_routes import computer_get, computer_post, read_body, turn_away
from stagechat import StageChat
from guard import Guard
from hostfiles import HostFiles
from runtime import CHROME, Runtime
from safety import allowed, speech, tidy
from voice import Voice
from worlds import check, hold, main_window, remember_world, running, write_json

HOST = "127.0.0.1"
WEB = ROOT / "web"
MIME = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".glb": "model/gltf-binary"}
MIME.update({".wasm": "application/wasm", ".rgb9": "application/octet-stream", ".webp": "image/webp", ".png": "image/png", ".json": "application/json", ".bin": "application/octet-stream"})
STATIC = {"/" + p.relative_to(WEB).as_posix(): p for p in WEB.rglob("*") if p.is_file() and p.suffix in MIME}
# The dressed high-detail pair belongs to the local host, outside the static tree.
STUDIO_BODIES = {f"/__ln_{who}.glb": ROOT / "studio05" / f"__ln_{who}.glb" for who in ("leo", "nia")}
STATIC.update({"/": WEB / "index.html", "/live": WEB / "live.html"})


class SaveConflict(ValueError):
    pass


def read_state(text):
    """A save and how many of its numbers are NaN or endless. The browser cannot read those, so they become
    null, as the browser itself writes them, and the engine repairs them like any other lost value."""
    lost = 0

    def number(raw):
        nonlocal lost
        value = float(raw)
        if math.isfinite(value):
            return value
        lost += 1
        return None
    return json.loads(text, parse_constant=number, parse_float=number), lost


def keep_backup(save_file, folder, keep=8):
    """Copy the last save. Only a complete copy gets its name and replaces an older one."""
    folder.mkdir(exist_ok=True)
    final = folder / time.strftime("egg-%Y%m%d-%H%M%S.json")
    part = final.with_suffix(".writing")
    try:
        shutil.copy2(save_file, part)
        os.replace(part, final)
    finally:
        part.unlink(missing_ok=True)
    for old in sorted(folder.glob("egg-*.json"))[:-keep]:
        old.unlink()


class Room(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True
    settings = None  # The lasting settings folder. None or the world's own folder: nothing is shared.
    _remembered = False
    _news, _news_due, _news_busy = threading.Lock(), False, False

    def handle_error(self, request, client_address):
        # A window that closes in the middle of an answer is not a fault of the Egg.
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address

    def __init__(self, port, data, vram, ram, *, routed=True, supervision=None, settings=None):
        self.data = Path(data).resolve()
        self.data.mkdir(parents=True, exist_ok=True)
        self.settings = Path(settings).resolve() if settings else self.data
        self.settings.mkdir(parents=True, exist_ok=True)
        self.blackbox = Recorder(self.data)
        self.save_file = self.data / "egg.json"
        self.archive = memory_archive.Archive(self.data / "archive")
        self.vault = memory_archive.Vault(self.data / "vault")
        self.minds = mindstore.Store(self.data)  # A damaged file only switches task memory off.
        self.host_key = secrets.token_urlsafe(32)
        self.stream_key = self._stream_key()
        self.lock = threading.Lock()
        self.done = threading.Event()
        self.revision = 0
        self.backup_at = float("-inf")  # The clock may count from the start of the PC, so 0 is no safe "never".
        super().__init__((HOST, port), Handler)
        self.origin = f"http://{HOST}:{self.server_port}"
        inference.remember(self.data)
        kept = self._limits()
        self.guard = Guard(kept.get("vram", vram), kept.get("ram", ram), self.pressure)
        self.voice = Voice()
        self.audience = Audience(lambda kind, data: self.runtime.push(kind, data))
        self.audience.stage = self.stage = StageChat()
        self.demo = False
        self.providers = providers.Router(supervision, again=self._again()) if routed else None
        self.runtime = Runtime(self)
        self.host_files = HostFiles(self.settings, protected=(self.data, self.settings, ROOT / "data"),
                                    local=self.model_is_local, changed=self._tell_files)
        self.computers = Computers(self.data)
        self.computers.private = self.host_files.used_by
        self.made = None

    # The stream address stays the same between runs, so OBS needs one setup only.
    def _stream_key(self):
        path = self.settings / "stream.json"
        existing = None
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError, TypeError):
            pass
        for kept in self._kept("stream.json"):
            key = kept.get("view")
            if isinstance(key, str) and re.fullmatch(r"[\w-]{20,60}", key):
                if not isinstance(existing, dict) or existing.get("view") != key:
                    write_json(path, {"view": key})
                return key
        key = secrets.token_urlsafe(24)
        write_json(path, {"view": key})
        return key

    def _limits(self):
        for kept in self._kept("limits.json"):
            try:
                return {k: float(kept[k]) for k in ("vram", "ram") if 1 <= float(kept[k]) <= 256}
            except (ValueError, KeyError, TypeError):
                pass
        return {}

    def _kept(self, name):
        for folder in dict.fromkeys((self.settings, self.data)):
            try:
                value = json.loads((folder / name).read_text(encoding="utf-8"))
                if isinstance(value, dict):
                    yield value
            except (OSError, ValueError, TypeError):
                pass

    def _again(self):
        settings_path = self.settings / "mind-link.json"
        try:
            settings_value = json.loads(settings_path.read_text(encoding="utf-8"))
        except (OSError, ValueError, TypeError):
            settings_value = None
        settings_has_choice = isinstance(settings_value, dict) and type(settings_value.get("again")) is bool
        for kept in self._kept("mind-link.json"):
            again = kept.get("again")
            if type(again) is bool:
                # Copy a legacy world-local preference into lasting settings the
                # first time that world is opened with the new storage layout.
                if not settings_has_choice and self.settings != self.data:
                    write_again(self.settings, again)
                return again
        return True

    def limit(self, vram, ram):
        """The host decides how much memory the show may use."""
        self.guard.vram, self.guard.ram = max(2.0, min(128.0, float(vram))), max(4.0, min(256.0, float(ram)))
        write_json(self.settings / "limits.json", {"vram": self.guard.vram, "ram": self.guard.ram})
        self.guard.sample()
        return self.status()

    @property
    def studio_url(self):
        return f"{self.origin}/#{self.host_key}"

    @property
    def live_url(self):
        return f"{self.origin}/live?view={self.stream_key}"

    def close_all(self):
        # One part that fails to close must not leave the engine browser or the port behind.
        for close in (self.providers and self.providers.close, self.computers.close, listen.close, self.guard.close,
                      self.audience.disconnect, self.runtime.close, inference.stop, self.server_close):
            try:
                if close:
                    close()
            except Exception as exc:
                print(f"One part did not close cleanly ({type(exc).__name__}: {str(exc)[:160]}).", flush=True)

    def notify_model(self):
        """Tell the engine about the model from a thread of its own. The caller may hold the model lock,
        and a line that takes no data must not hold up every other model request."""
        with self._news:
            self._news_due = True
            if self._news_busy:
                return
            self._news_busy = True
        threading.Thread(target=self._tell_model, daemon=True).start()

    def _tell_model(self):
        while True:
            with self._news:
                if not self._news_due:
                    self._news_busy = False
                    return
                self._news_due = False
            try:
                self.runtime.push("model", self.mind())  # Always the newest state, so the order stays right.
            except Exception as exc:
                print(f"The engine was not told about the model ({type(exc).__name__}: {str(exc)[:160]}).", flush=True)

    def model_is_local(self):
        """The owner's files never leave this PC inside a question to a rented model."""
        return not getattr(self, "providers", None) or self.providers.status().get("provider") != "vast"

    def _tell_files(self):
        """The engine learns who may ask for which folder name. The place on the disk stays here."""
        self.runtime.push("hostFiles", self.host_files.shared())

    def mind(self, guard=None):
        if getattr(self, "providers", None):
            return {**self.providers.status(), "demo": False}
        now = inference.status(guard, loaded_only=self.demo)
        return {**now, "demo": self.demo and not now["ready"]}

    def status(self):
        return {**self.mind(self.guard), "memory": {k: v for k, v in self.guard.state.items()},
                "audience": self.audience.status(), "stage": self.stage.status(), "windows": self.runtime.counts(), "liveUrl": self.live_url,
                "voices": self.voice.names, "voiceError": self.voice.error, "voiceSetup": self.voice.setup(),
                "voiceModels": self.voice.models}

    def pressure(self, state):
        """Give memory back in small steps. A game or the encoder matters more than a bigger model."""
        if getattr(self, "providers", None) or self.demo or inference.borrowed():
            return  # The host's own model in LM Studio is theirs. The studio shows the full meter, nothing more.
        now = inference.status()
        if now["device"] == "GPU" and state["gpu"] and state["gpu"]["used"] > self.guard.vram:
            if (inference.pinned() or {}).get("model") == now["model"] and state["gpu"]["used"] < state["gpu"]["total"] - .6:
                return  # The host pinned this model. It only goes when the card is really full.
            print("GPU memory is over the limit. Unloading the model.", flush=True)
            inference.stop()
        elif state["freeRam"] < 1.2 or state["ram"] > self.guard.ram:
            print("System memory is almost full. " + ("The model is unloaded and the residents rest." if now["ready"] else "No model of the Egg is loaded."), flush=True)
            inference.stop()
        self.runtime.push("model", self.mind())

    def start_model(self, want):
        if getattr(self, "providers", None):
            raise ValueError("Use the loaded models in Mind.")
        try:
            if inference.start(want, self.guard)["ready"]:
                self.demo = False
        finally:
            self.runtime.push("model", self.mind())
        return self.status()

    def load(self):
        with self.lock:
            state = None
            if not self.data.is_dir():  # An unplugged disk is not an empty world.
                raise OSError("The world folder cannot be reached.")
            for stale in self.data.glob(".egg-*.writing"):  # Left by a power cut in the middle of a save.
                try:
                    stale.unlink()
                except OSError:
                    pass
            if self.save_file.exists():
                for attempt in range(4):
                    try:
                        raw = self.save_file.read_bytes()
                        break
                    except OSError:
                        # A busy disk or a virus scanner says nothing about the save itself. It stays
                        # in place, and the engine asks again instead of starting an empty world.
                        if attempt == 3:
                            raise
                        time.sleep(.25)
                try:
                    state, lost = read_state(raw.decode("utf-8"))
                    state = self.vault.restore_state(state)
                    check(state, opening=True)
                except ValueError as exc:
                    # Never overwrite a save that could not be read.
                    broken = self.save_file.with_name(time.strftime("unreadable-%Y%m%d-%H%M%S.json"))
                    os.replace(self.save_file, broken)
                    print(f"The save could not be read ({exc}). It is kept as {broken.name}.", flush=True)
                    state = None
                else:
                    if lost:
                        try:
                            print(f"Warning: the save is damaged: {lost} numbers in it are no numbers. They were left out.", flush=True)
                        except (OSError, ValueError):
                            pass  # A closed console must not keep the world shut.
            return {"revision": self.revision, "state": state}

    def save(self, payload):
        state = payload["state"]
        check(state)
        write_id = payload.get("writeId")
        if write_id is not None and (not isinstance(write_id, str) or not 1 <= len(write_id) <= 64):
            raise ValueError("Invalid save request.")
        with self.lock:
            if payload["revision"] != self.revision:
                # The previous write landed but the worker missed its receipt.
                # Confirm only that write, never the new edits in this retry.
                if (write_id and write_id == getattr(self, "_last_write_id", None)
                        and payload["revision"] == self.revision - 1):
                    return {"revision": self.revision, "duplicate": True, "writeId": write_id}
                raise SaveConflict("A newer snapshot exists.")
            try:
                packed = self.vault.pack_state(state, commit=False)
            except memory_archive.VaultError as exc:
                # A full creations archive must not end all saving. A save without references is complete by itself.
                packed = {key: value for key, value in state.items() if key != "_vault"}
                if not getattr(self, "_vault_told", False):
                    self._vault_told = True
                    print(f"{exc} The world is now saved whole in egg.json.", flush=True)
            content = json.dumps(packed, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            part = None
            try:
                with NamedTemporaryFile(mode="w", encoding="utf-8", errors="replace", dir=self.data, prefix=".egg-", suffix=".writing", delete=False) as f:
                    part = Path(f.name)
                    f.write(content)
                    f.flush()
                    os.fsync(f.fileno())
                if self.save_file.exists() and time.monotonic() - self.backup_at > 1800:
                    self.backup_at = time.monotonic()
                    try:
                        keep_backup(self.save_file, self.data / "backups")
                    except OSError as exc:
                        # The save itself matters more than its extra copy. Try the copy again in five minutes.
                        self.backup_at -= 1500
                        print(f"The half-hourly backup was not made ({type(exc).__name__}: {str(exc)[:160]}).", flush=True)
                for attempt in range(6):
                    try:
                        os.replace(part, self.save_file)
                        break
                    except PermissionError:  # A virus scanner may hold the file for a moment.
                        if attempt == 5:
                            raise
                        time.sleep(.1)
            finally:
                # A failed save every 15 s must not fill the disk with its unfinished files.
                if part:
                    try:
                        part.unlink(missing_ok=True)
                    except OSError:
                        pass
            if "_vault" in packed:
                self.vault.commit()
            self.revision += 1
            self._last_write_id = write_id
            self.remember()
            return {"revision": self.revision}

    def remember(self):
        if self.settings is None or self.settings == self.data or self._remembered:
            return
        try:
            remember_world(self.settings, self.data)
            self._remembered = True
        except Exception as exc:
            print("The last world could not be remembered (" + type(exc).__name__ + "): " + str(exc), flush=True)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def response_headers(self, code, kind, cache, size):
        self.send_response(code)
        self.send_header("Content-Type", kind + ("; charset=utf-8" if kind.startswith("text/") or kind == "application/json" else ""))
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(size))
        if self.close_connection:
            self.send_header("Connection", "close")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        mic = "()" if self.path.split("?")[0] in ("/live", "/live.html") else "(self)"
        self.send_header("Permissions-Policy", f"camera=(), microphone={mic}, geolocation=()")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                         "media-src 'self' blob:; script-src 'self'" + (" 'wasm-unsafe-eval'" if self.path.split("?")[0] in ("/worker.html", "/modellerWorker.js") else "") + "; connect-src 'self' blob: " + self.server.runtime.url +
                         "; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
        self.end_headers()

    def respond(self, result, code=200, kind="application/json", cache="no-store"):
        raw = result if isinstance(result, bytes) else json.dumps(result, allow_nan=False).encode()
        self.response_headers(code, kind, cache, len(raw))
        try:
            self.wfile.write(raw)
        except OSError:
            pass

    def respond_file(self, path, kind, cache="no-store"):
        try:
            source = path.open("rb")
        except OSError:
            return self.respond({}, 404)
        with source:
            try:
                remaining = os.fstat(source.fileno()).st_size
            except OSError:
                return self.respond({}, 404)
            try:
                self.response_headers(200, kind, cache, remaining)
                while remaining:
                    chunk = source.read(min(remaining, 64 * 1024))
                    if not chunk:
                        self.close_connection = True
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            except OSError:
                self.close_connection = True

    def _local(self):
        return "http://" + self.headers.get("Host", "") == self.server.origin

    def _key(self, key):
        """Return host, stream or worker for a valid key."""
        raw = str(key or "").encode()
        for role, value in (("host", self.server.host_key), ("stream", self.server.stream_key), ("worker", self.server.runtime.worker_key)):
            if secrets.compare_digest(raw, value.encode()):
                return role
        return None

    def do_GET(self):
        url = urlsplit(self.path)
        if not self._local():
            return self.respond({}, 404)
        if url.path.startswith(('/pc/', '/made/')):
            return computer_get(self, url)
        if url.path.startswith("/voice/"):
            query = parse_qs(url.query)
            role = self._key((query.get("k") or [""])[0])
            key = url.path[7:].removesuffix(".json").removesuffix(".wav")
            if role not in ("host", "stream") or (role != "host" and key.startswith(("note-", "preview-"))):
                return self.respond({}, 403)
            if url.path.endswith(".json"):
                # When which mouth shape and which word comes, for the lips and for gestures on a word.
                _, line, pending = self.server.voice.look(key)
                if line:
                    return self.respond(line)
            else:
                clip, _, pending = self.server.voice.look(key)
                if clip:
                    return self.respond(clip, kind="audio/wav")
            return self.respond({"pending": True}, 503) if pending else self.respond({}, 404)
        if url.path in STUDIO_BODIES:
            if (self._key(self.headers.get("X-Room-Key")) not in ("host", "stream") or
                    self.headers.get("Origin", self.server.origin) != self.server.origin):
                return self.respond({}, 403)
            return self.respond_file(STUDIO_BODIES[url.path], "model/gltf-binary")
        path = STATIC.get(url.path)
        if not path or not path.is_file():
            return self.respond({}, 404)
        vendor = "/vendor/" in url.path or path.suffix == ".glb"
        self.respond_file(path, MIME[path.suffix], "max-age=86400" if vendor else "no-store")

    def do_POST(self):
        room, url = self.server, urlsplit(self.path)
        try:
            size = int(self.headers.get("Content-Length", -1))
        except ValueError:
            size = -1
        limit = 400_000 if url.path == "/api/listen-live" else 24_000_000
        if url.path in ("/api/providers", "/api/select"):
            limit = 512
        elif url.path == "/api/save" and self._key(self.headers.get("X-Room-Key")) == "worker":
            limit = 256_000_000  # A grown world must stay saveable. Only the engine may send this much.
        if not self._local() or not 0 <= size <= limit:
            return turn_away(self, size, {}, 403)
        if url.path in ('/api/computer', '/api/resident-pc'):
            return computer_post(self, size, url.path == '/api/resident-pc')
        try:
            body = read_body(self, size)
        except TimeoutError:
            return self.respond({"error": "The request did not arrive."}, 408)
        try:
            if url.path == "/push":
                return self.push(url, body)
            if self.headers.get("Origin") != room.origin:
                return self.respond({}, 403)
            role = self._key(self.headers.get("X-Room-Key"))
            name = url.path.removeprefix("/api/")
            if name == "connect" and role in ("host", "stream"):
                return self.respond({"url": room.runtime.url, "role": role, **({"trouble": room.runtime.trouble} if role == "host" else {})})
            if name in ("providers", "select", "model", "pin", "unload", "shelf",
                        "stage", "voice-install", "voice-preview", "listen-live", "relink") and role != "host":
                return self.respond({"error": "Only the host can manage this request."}, 403)
            if role != "worker" and not (role == "host" and name in HOST_API) and not (role == "stream" and name == "blackbox-view"):
                return self.respond({"error": "Open the studio from its own window."}, 403)
            routed = getattr(room, "providers", None)
            if routed and name in ("model", "pin", "unload", "shelf", "turn", "life"):
                return self.respond({"error": "Use the loaded models in Mind."}, 403)
            if name in ("providers", "select"):
                if (not routed or self.path != "/api/" + name or len(body) != size
                        or self.headers.get("Content-Type") != "application/json"):
                    return self.respond({"error": "Invalid Mind request."}, 400)
                return self.respond(HOST_API[name](room, providers.strict_json(body)))
            if name == "listen-live":
                query = parse_qs(url.query)
                phase = (query.get("phase") or [""])[0]
                if self.headers.get("Content-Type") != "application/octet-stream" or phase not in ("activity", "partial", "final"):
                    return self.respond({"error": "Send 16 kHz mono PCM to the live microphone."}, 400)
                if query.get("v") == ["2"]:
                    return self.respond(listen.live_request(phase, body, query, self.headers))
                if phase == "activity":
                    return self.respond(listen.live_activity(body))
                return self.respond(listen.hear_live(body, (query.get("lang") or [""])[0][:5], partial=phase == "partial"))
            if name == "listen":
                query = parse_qs(url.query)
                return self.respond(listen.hear(body, (query.get("lang") or [""])[0][:5], [tidy(n, 16) for n in (query.get("names") or [""])[0].split(",") if n][:12]))
            data = json.loads(body or b"{}")
            if name == "listening" and role != "host" and data.get("live") is True:
                return self.respond({"error": "Only the host can start the live microphone."}, 403)
            action = API.get(name) or HOST_API.get(name)
            if not action:
                return self.respond({"error": "Unknown operation."}, 404)
            self.respond(action(room, data))
        except SaveConflict as exc:
            self.respond({"error": str(exc), "conflict": True}, 409)
        except listen.ListenBusy as exc:
            self.respond({"error": str(exc)}, 503)
        except listen.MissingModel as exc:
            self.respond({"error": str(exc), "code": "model-unavailable"}, 424)
        except ValueError as exc:
            self.respond({"error": str(exc)[:200]}, 400)
        except (KeyError, TypeError, AttributeError, OSError, RuntimeError) as exc:
            self.respond({"error": f"The operation failed ({type(exc).__name__}: {str(exc)[:120]})."}, 400)

    def push(self, url, body):
        """Chat from a local bridge: {"platform":"youtube","messages":[{"user":"...","text":"..."}]}
        Also "thanks":[{"user","what"}] for gifts and follows, and "overheard":[{"user","text"}] for up to 3 plain lines.
        "refused" in the answer counts the messages that led to nothing (word filter, waiting time, no request in it)."""
        origin = self.headers.get("Origin", "")
        if self._key((parse_qs(url.query).get("view") or [self.headers.get("X-Room-Key", "")])[0]) != "stream" or origin.startswith(("http", "null")) and origin != self.server.origin:
            return self.respond({"error": "Use the stream key."}, 403)
        data = json.loads(body)
        platform = tidy(data.get("platform", "other"), 12).lower()
        done = refused = 0
        for row in list(data.get("messages") or [])[:100]:
            if isinstance(row, dict):
                result = self.server.audience.handle(row.get("user"), row.get("text"), 0, bool(row.get("supporter")), platform,
                                                     row.get("userId"), row.get("id"))
                refused += result in (None, "cooldown", "blocked")
                done += 1
        rows = lambda key: [row for row in list(data.get(key) or [])[:20] if isinstance(row, dict)]
        for row in rows("thanks"):
            self.server.audience.thank(row.get("user"), row.get("what"))
            done += 1
        heard = rows("overheard")
        if heard:
            self.server.audience.overhear(heard, platform)
            done += len(heard)
        # Read is not the same as taken: a bridge must not call a refused request delivered.
        self.respond({"received": done, "refused": refused})


def turn(room, data):
    result = decisions.decide(data)
    if result.get("reply"):
        result["reply"] = speech(result["reply"], 650) or "Let’s talk about something else."
    return result


def speak(room, data):
    from tts.plan import checked
    def result(key):
        _, line, pending = room.voice.look(key, 4)
        if line is None and pending:
            return {"ok": False, "pending": True, "retry": key}
        return {"ok": line is not None, "timeline": line}
    if data.get("continuation"):
        return result(data["continuation"])
    number = lambda key: int(data.get(key) or 0) if isinstance(data.get(key), (int, float)) else 0
    tone = checked(data.get("tone"))
    size = data.get("size")
    room.voice.say(data["id"], data.get("who"), tidy(data.get("text"), 320), str(data.get("name") or ""), number("rate"), number("pitch"), tone,
                   max(18, min(100, number("age") or 30)), max(.6, min(1.5, size)) if type(size) in (int, float) else 1,
                   data["engine"] if data.get("engine") in ("old", "new") else "auto", str(data.get("language") or "")[:2])
    # The mouth shapes and the length of the clip. The words wait for it, so both begin together.
    return result(data["id"])


def preview_voice(room, data):
    # A studio preview must never replace a worker's queued caption.
    if not data.get("continuation") and not re.fullmatch(r"preview-[0-9a-f-]{36}", str(data.get("id") or "")):
        raise ValueError("Missing preview id")
    return speak(room, data)


def quit_room(room, data):
    # The engine commits on its ordered socket only after reading this reply.
    # A lost HTTP response must leave the world and model usable.
    if data == {"prepare": True}:
        with room.runtime.lock:
            if room.runtime.worker is None:
                raise ValueError("Not connected right now.")
            room.runtime.closing_worker = room.runtime.worker
        return {"ok": True}
    if getattr(room, "providers", None):
        room.providers.close()
    room.done.set()
    return {"ok": True}


def connect_chat(room, data):
    if data.get("channel"):
        room.audience.connect(data["channel"])
    else:
        room.audience.disconnect()
    return room.audience.status()


def pin_model(room, data):
    """Remember a manual selection, or forget it."""
    now = inference.status(room.guard)
    if data.get("on") and not now["current"]:
        raise ValueError("Load a model first, then pin it.")
    inference.pin(now["current"] if data.get("on") else None)
    room.runtime.push("model", room.mind())
    return room.status()


def try_message(room, data):
    """Lets the host test an audience message without going live."""
    return {"result": room.audience.handle(data.get("user") or "host-test", data.get("text"), int(data.get("bits") or 0), True, "test")}


def blackbox_write(room, data):
    return {"written": room.blackbox.add(data.get("rows"))}


def blackbox_view(room, data):
    rows = data.get("rows") if isinstance(data.get("rows"), list) else [data]
    safe = [row for row in rows[:128] if isinstance(row, dict) and row.get("event") in ("viewer", "error")]
    return {"written": room.blackbox.add(safe)}


def blackbox_diagnose(room, data):
    try:
        hours = int(data.get("hours", 1))
    except (TypeError, ValueError):
        hours = 1
    return {"issues": room.blackbox.diagnose(hours)}


def blackbox_timeline(room, data):
    try:
        hours = int(data.get("hours", 1))
    except (TypeError, ValueError):
        hours = 1
    return {"rows": room.blackbox.recent(hours, 5000)}


def blackbox_report(room, data):
    try:
        hours = int(data.get("hours", 24))
    except (TypeError, ValueError):
        hours = 24
    return {"path": str(room.blackbox.report(hours))}


def archive_request(room, data):
    if data.get("op") == "search":
        owner = memory_archive.Archive._owner(data.get("owner"))
        word = data.get("word")
        rows = room.archive.search(owner, word, 5, bool(data.get("includePrivate")))
        if len(rows) < 5:
            rows.extend(room.vault.search(word, 5 - len(rows), owner))
        return {"rows": rows[:5]}
    if data.get("op") == "forget" and data.get("word"):
        owner, word = data.get("owner"), data.get("word")
        with room.archive.lock, room.vault.lock:
            # Both archives must have room before either one is marked, so a refusal is true for both.
            room.archive.forget(owner, word=word, dry=True)
            room.vault.forget(owner, word, dry=True)
            result = room.archive.handle(data)
            room.vault.forget(owner, word)
        return result
    return room.archive.handle(data)


API = {"load": lambda room, d: room.load(), "save": lambda room, d: room.save(d), "archive": archive_request, "mind": lambda room, d: context.request(room.minds, d), "turn": turn, "speak": speak, "quit": quit_room,
       "blackbox": blackbox_write,
       "stagefeed": lambda room, d: room.stage.feed(d),
       "life": lambda room, d: life.think(str(d["kind"]), d["context"])}
def read_again(data):
    try:
        value = json.loads((Path(data) / "mind-link.json").read_text(encoding="utf-8"))
        return value["again"] if type(value.get("again")) is bool else True
    except (OSError, ValueError, TypeError, AttributeError):
        return True


def write_again(data, on):
    if type(on) is not bool:
        raise ValueError("Choose whether the game takes the link up again.")
    write_json(Path(data) / "mind-link.json", {"again": on})


def relink(room, data):
    if not isinstance(data, dict) or set(data) != {"again"} or type(data["again"]) is not bool:
        raise ValueError("Choose whether the game takes the link up again.")
    room.providers.set_again(room, data["again"])
    write_again(getattr(room, "settings", room.data), data["again"])
    return room.status()


HOST_API = {"status": lambda room, d: room.status(), "blackbox-view": blackbox_view,
             "blackbox-diagnose": blackbox_diagnose, "blackbox-timeline": blackbox_timeline,
             "blackbox-report": blackbox_report, "voice-preview": preview_voice,
             "providers": lambda room, d: room.providers.list_models(room, d),
             "select": lambda room, d: room.providers.select(room, d),
             "relink": relink,
             "model": lambda room, d: room.start_model(d.get("choice", d.get("model"))),
            "voice-install": lambda room, d: room.voice.setup(str(d.get("token") or "")),
            "unload": lambda room, d: (inference.stop(), room.runtime.push("model", room.mind()), room.status())[-1],
            "stage": lambda room, d: room.stage.command(d),
            "chat": connect_chat, "try": try_message, "shelf": lambda room, d: inference.shelf(bool(d.get("fresh"))),
            "listen": None, "listen-live": None, "listening": lambda room, d: listen.warm(d.get("live") is True, str(d.get("lang") or "")), "pin": pin_model, "limits": lambda room, d: room.limit(d["vram"], d["ram"])}


def open_window(url, folder):
    """Open the studio with its lasting window profile."""
    if CHROME.is_file():
        try:
            return subprocess.Popen([str(CHROME), "--app=" + url, "--user-data-dir=" + str(folder / "window"), "--no-first-run", "--disable-sync",
                              "--hide-crash-restore-bubble",
                              "--window-size=1500,940", "--disable-features=Translate,CalculateNativeWinOcclusion"],
                                    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            pass
    webbrowser.open(url)
    return None


def main():
    parser = argparse.ArgumentParser(description="AI World: Leo and Nia, live in the Egg.")
    parser.add_argument("--port", type=int, default=18960)
    parser.add_argument("--data", default=str(ROOT / "data"), help="folder for the save and backups")
    parser.add_argument("--settings", default=None, help="lasting folder for window settings, never for a world")
    parser.add_argument("--legacy-mind", action="store_true",
                        help="Use the original local loader and pin controls instead of loaded instances.")
    parser.add_argument("--model", default="manual", help='Choose a loaded model in Mind. "none" explicitly runs the scripted demo.')
    parser.add_argument("--vram", type=float, default=22, help="limit for total GPU memory in GB")
    parser.add_argument("--ram", type=float, default=40, help="limit for this app's own memory in GB")
    parser.add_argument("--no-window", action="store_true", help="do not open the studio window")
    parser.add_argument("--existing-only", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    data = Path(args.data).resolve()
    settings = Path(args.settings).resolve() if args.settings else data
    session = data / "session.json"

    def reopen():
        saved = json.loads(session.read_text(encoding="utf-8"))
        url = saved["studio"]
        print("The Egg is already running. Opening its studio.", flush=True)
        if not args.no_window:
            open_window(url, Path(saved.get("window", settings)))

    active = running(data)
    if active == args.port:
        try:
            reopen()
            return 0
        except (OSError, ValueError, KeyError) as exc:
            print("The running studio could not be opened: " + str(exc), flush=True)
            return 1
    if args.existing_only:
        print("The studio is no longer available. Wait a moment and start again.", flush=True)
        return 1
    try:
        # Keep one writer even before session.json exists or when its probe
        # has timed out. Explicit starts can supply unrelated settings folders.
        writer = hold(data / ".writer.lock") if active is None else None
    except OSError as exc:
        print("This world could not be locked for saving. " + str(exc), flush=True)
        return 1
    if writer is None:
        print("This world is already open. Use its existing window.", flush=True)
        return 1
    try:
        # A direct launch by folder may bypass the launcher's copy checks.
        saved = data / "egg.json"
        if saved.exists():
            try:
                check(json.loads(saved.read_text(encoding="utf-8")), opening=True)
            except (OSError, ValueError, RecursionError):
                print("The save could not be read. It was left in place. Open a safe copy.", flush=True)
                return 1
        return _serve(args, data, settings, session, reopen)
    finally:
        writer.close()


def model_message(state):
    if state.get("demo"):
        return "Scripted demo. No model required."
    return "Model connected." if state.get("ready") else "Manual controls. Choose a model in Mind."


def studio_message():
    return "Closing Studio keeps the simulation and selected local model running. Keep Studio open for cloud models. Start again to reopen Studio."


def _serve(args, data, settings, session, reopen):
    if not CHROME.is_file():
        print(f"Google Chrome is required for the simulation. Install Chrome and restart AI World. Expected: {CHROME}", flush=True)
        return 1
    try:
        routed = not args.legacy_mind and args.model != "none"
        room = Room(args.port, data, args.vram, args.ram, routed=routed, settings=settings)
    except OSError as exc:
        if exc.filename is not None:  # A file or folder is the trouble, not the port.
            print("The world could not be opened. " + str(exc), flush=True)
            return 1
        # Already running: show the existing studio instead of starting a second world.
        if running(data) == args.port:
            try:
                reopen()
                return 0
            except (OSError, ValueError, KeyError):
                pass
        print(f"Port {args.port} is in use by another program. Try --port 18961.")
        return 1
    room.demo = args.model == "none"
    demo = args.model == "none"
    window_lock = None
    if settings != data:
        window_lock = main_window(settings, data)
        windows = settings if window_lock else data
    else:
        windows = settings
    beside = settings != data and window_lock is None
    if demo or beside:
        room._remembered = True  # Demo and beside worlds never become the last world.
    elif room.save_file.is_file():
        room.remember()
    if demo and not room.save_file.is_file():
        (data / "demo.txt").write_text("This world was made by the scripted demo.", encoding="utf-8")
    if args.legacy_mind:
        inference.enable_legacy()
    if args.model not in ("manual", "none"):
        print("Startup model selection ignored. Choose a model in Mind.", flush=True)
    session.write_text(json.dumps({"studio": room.studio_url, "window": str(windows)}), encoding="utf-8")
    threading.Thread(target=room.serve_forever, daemon=True).start()
    print("AI World is starting. Waiting for the simulation worker. " + model_message(dict(inference.status(loaded_only=True), demo=demo)), flush=True)
    room.runtime.start()
    room.guard.start()
    print(f"  {room.computers.desks.label()}", flush=True)
    studio = "disabled by --no-window" if args.no_window else "opening"
    print(f"  Studio (for you)      {studio}\n  Stream view (for OBS) " + room.live_url +
          f"\n\n  Budget: {args.vram:g} GB total GPU memory, {args.ram:g} GB app memory.\n  {studio_message()}\n  Press Ctrl+C here to save and stop.\n", flush=True)
    # Ctrl+C only leaves a note. It can never break off a save or the closing below, however often it is pressed.
    presses = []
    try:
        before = signal.signal(signal.SIGINT, lambda *_: presses.append(True))
    except ValueError:  # Not the main thread: Ctrl+C never arrives here.
        before = None
    window = None if args.no_window else open_window(room.studio_url, windows)

    saved = True
    try:
        waiting = asked = False
        until = 0
        while True:
            try:
                if presses:
                    presses.clear()
                    raise KeyboardInterrupt
                # Short waits: on Windows a long wait would hide the next Ctrl+C until it ends.
                if room.done.wait(.5):
                    break
                if waiting and time.monotonic() >= until:
                    print("Save not confirmed. The room is still open. Check the studio or press Ctrl+C to retry.", flush=True)
                    waiting = False
            except KeyboardInterrupt:
                if asked and room.runtime.worker is None:
                    # No engine runs, so nothing newer than the last save exists and no answer can come.
                    saved = False
                    break
                print("\nSaving…", flush=True)
                room.runtime.push("quit")
                waiting = asked = True
                until = time.monotonic() + 12
    finally:
        room.shutdown()
        room.close_all()
        if window and window.poll() is None:  # Only the window opened above.
            try:
                window.wait(15)  # A window killed while it still writes can lose all lasting settings.
            except subprocess.TimeoutExpired:
                window.terminate()
        session.unlink(missing_ok=True)
        if before is not None:
            signal.signal(signal.SIGINT, before)
    print("Saved. Goodnight." if saved else "Stopped. The engine was not running, so the world is as it was last saved.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
