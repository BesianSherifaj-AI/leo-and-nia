"""One hidden simulation worker, any number of windows.

Host windows may control the room. Stream windows only receive the public feed, which
never contains private chats, guidance, settings or held requests."""
import json
import os
from pathlib import Path
import queue
import re
import secrets
import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import life
from public_view import public_view
from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve

CHROME = next((p for p in (Path(os.environ.get(k, "")) / "Google/Chrome/Application/chrome.exe"
                           for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")) if p.is_file()),
              Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"))


# How long one step of the world may take before the engine counts as stuck. A full graphics card
# or a busy disk can hold it for many seconds, and a restart would only repeat that work.
PATIENCE = 90


def line_text(who, conn, seconds, error=None):
    code = getattr(conn, "close_code", None)
    reason = getattr(conn, "close_reason", None) or ""
    if "keepalive" in str(reason).lower(): why = "no sign of life for 90 s"
    elif code in (1000, 1001, 1005): why = "the page was closed or loaded again"
    elif code == 4000: why = "the page heard nothing from the world"
    elif code == 4008: why = "it was too slow"
    elif code == 1006 or code is None: why = "the line broke off"
    else: why = f"code {code}"
    sentence = f"{who} closed its line after {int(seconds)} s ({why})"
    if error and not reason and code not in (1000, 1001, 1005, 1006, 4000, 4008):
        sentence += f": {str(error).splitlines()[0][:120]}"
    print(f"[link] {sentence}, code {code}", flush=True)
    return sentence

FLAGS = ["--disable-background-networking", "--disable-sync", "--no-first-run", "--disable-default-apps",
         "--disable-component-update", "--disable-features=OptimizationHints",
         "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--use-angle=d3d11"]


def engine_flags(blocked, http_port, ws_port):
    # Cover startup, background requests and redirects outside Playwright routing.
    # Reserve the proxy port without listening for the entire Chrome lifetime.
    # SOCKS5 leaves destination name resolution to the (absent) proxy.
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        blocked.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    blocked.bind(("127.0.0.1", 0))
    port = blocked.getsockname()[1]
    return FLAGS + [f"--proxy-server=socks5://127.0.0.1:{port}",
                    f"--proxy-bypass-list=<-loopback>;127.0.0.1:{http_port};127.0.0.1:{ws_port}"]


def restrict_engine(context, origin, ws_url):
    def request(route):
        if route.request.url.startswith(origin + "/"):
            route.continue_()
        else:
            route.abort()

    def websocket(route):
        if route.url in (ws_url, ws_url + "/"):
            route.connect_to_server()
        else:
            # Playwright 1.62 runs this callback on its dispatcher. Calling
            # sync close here deadlocks it. Return the coroutine it awaits.
            return route._impl_obj.close(code=4003, reason="Only the room socket is allowed")

    context.route("**/*", request)
    context.route_web_socket("**/*", websocket)


class Window:
    """A viewer with its own outbox, so one slow window cannot stall the others."""

    def __init__(self, conn, host, feed="S", attach=None):
        self.conn, self.host, self.feed = conn, host, feed
        self.receipts = set()
        self.chat_history = None
        self.editor_client = secrets.token_hex(16) if host and feed == "D" else None
        self.box = queue.Queue(maxsize=800)
        self.attach, self.lock, self.behind = attach, threading.Lock(), False
        threading.Thread(target=self._pump, daemon=True).start()

    def put(self, packet):
        with self.lock:
            if self.behind:
                if packet.startswith('{"full":') and not packet.startswith('{"full":true'):
                    return
                if not packet.startswith('{"full":true'):
                    try: self.box.put_nowait(packet)
                    except queue.Full: threading.Thread(target=self.conn.close, args=(4008, "Too slow"), daemon=True).start()
                    return
                self.behind = False
            try:
                self.box.put_nowait(packet)
            except queue.Full:
                kept = []
                while True:
                    try: old = self.box.get_nowait()
                    except queue.Empty: break
                    if old is not None and not old.startswith('{"full":'):
                        kept.append(old)
                if not packet.startswith('{"full":'):
                    kept.append(packet)
                for old in kept:
                    try: self.box.put_nowait(old)
                    except queue.Full:
                        threading.Thread(target=self.conn.close, args=(4008, "Too slow"), daemon=True).start()
                        return
                self.behind = True
                if self.attach:
                    threading.Thread(target=self.attach, daemon=True).start()

    def _pump(self):
        try:
            while True:
                packet = self.box.get()
                if packet is None:
                    return
                self.conn.send(packet)
        except (ConnectionClosed, OSError):
            pass


class Runtime:
    def __init__(self, room):
        self.room = room
        self.worker_key = secrets.token_urlsafe(32)
        self.lock = threading.RLock()
        self.closed = threading.Event()
        self.worker = self.thread = None
        self.windows = set()
        self.pending = []
        self.restarts = 0
        self.trouble = ""  # What the studio says while the engine is away.
        # Every resident may have a question open at the same time. The model's own slots set the pace.
        self.minds = ThreadPoolExecutor(48, "mind")
        self.ws = serve(self.handle, "127.0.0.1", 0, origins=[room.origin], compression=None,
                        max_size=24_000_000, close_timeout=1, ping_interval=20, ping_timeout=90)
        self.url = "ws://127.0.0.1:" + str(self.ws.socket.getsockname()[1])
        threading.Thread(target=self.ws.serve_forever, daemon=True).start()

    def start(self):
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def close(self):
        self.closed.set()
        self.minds.shutdown(wait=False, cancel_futures=True)
        self.ws.shutdown()
        with self.lock:
            sockets = [self.worker, *(w.conn for w in self.windows)]
        for sock in filter(None, sockets):
            try:
                sock.close()
            except Exception:
                pass
        if self.thread:
            self.thread.join(8)

    def push(self, kind, *data):
        """Send an instruction from the local server to the worker."""
        packet = json.dumps([kind, *data])
        with self.lock:
            worker = self.worker
            if not worker:
                if kind == "model":
                    self.pending = [p for p in self.pending if not p.startswith('["model",')]
                self.pending = (self.pending + [packet])[-60:]
                return
        try:
            worker.send(packet)
        except ConnectionClosed:
            pass

    def counts(self):
        with self.lock:
            return {"host": sum(w.host for w in self.windows), "stream": sum(not w.host for w in self.windows)}

    def provider_live(self):
        with self.lock:
            return (not self.closed.is_set() and self.worker is not None
                    and any(w.host for w in self.windows))

    def handle(self, conn):
        # Keys travel in the first message, never in a socket address.
        try:
            key = conn.recv(timeout=30)
            if not isinstance(key, str):
                return
            raw = key.encode()
            if secrets.compare_digest(raw, self.worker_key.encode()):
                self.engine(conn)
            elif key.startswith(("D:", "P:")) and secrets.compare_digest(raw[2:], self.room.host_key.encode()):
                self.window(conn, True, key[0])
            elif secrets.compare_digest(raw, self.room.host_key.encode()):
                self.window(conn, True)
            elif secrets.compare_digest(raw, self.room.stream_key.encode()):
                self.window(conn, False)
            else:
                conn.close(4003, "Invalid key")
        except (ConnectionClosed, TimeoutError, OSError):
            pass

    def engine(self, conn):
        with self.lock:
            if self.worker or self.closed.is_set():
                return
            self.worker, self.trouble = conn, ""
            waiting, self.pending = self.pending, []
            watching = bool(self.windows)
        router = getattr(self.room, "providers", None)
        # The worker assigns strictly increasing question numbers on this
        # ordered socket. A new socket starts a new sequence, even at number 1.
        last_question, active = 0, {}
        opened = time.monotonic()

        def ask(number, turn, body):
            try:
                turn.run(self.think, conn, body)
            finally:
                with self.lock:
                    active.pop(number, None)

        try:
            for packet in waiting + (['["attach"]'] if watching else []):
                conn.send(packet)
            for packet in conn:
                # The first character says who may see it: A everyone, H hosts only, T a question for a mind.
                audience, body = packet[:1], packet[1:]
                if audience == "T" and not router:
                    self.minds.submit(self.think, conn, body)
                    continue
                if audience == "T" and not self.provider_live():
                    continue
                if audience == "T":
                    # Extract only the number here. The pool parses the full context and eye image.
                    match = re.match(r"\s*\[\s*([1-9]\d{0,15})\s*,", body)
                    if not match or int(match[1]) <= last_question:
                        continue
                    last_question = int(match[1])
                    with self.lock:
                        turn = active[last_question] = router.turn_class()
                    self.minds.submit(ask, last_question, turn, body)
                    continue
                if audience == "C":
                    if len(body) <= 16 and body.isdecimal():
                        with self.lock:
                            turn = active.get(int(body))
                        if turn:
                            turn.cancel()
                    continue
                if audience == "R":
                    try:
                        reply = json.loads(body)
                    except (ValueError, RecursionError):
                        continue
                    if not isinstance(reply, dict):
                        continue
                    ticket = reply.pop("ticket", None)
                    if not isinstance(ticket, str):
                        continue
                    with self.lock:
                        target = next((w for w in self.windows if w.host and w.feed == "D"
                                       and w.chat_history and w.chat_history[0] == ticket), None)
                        if target:
                            _, reply["request"] = target.chat_history
                            target.chat_history = None
                    if target:
                        target.put(json.dumps({"chatHistory": reply}))
                    continue
                # H carries shared host notices. Each host gets only its own snapshot:
                # S Stage (default), D private Director or legacy studio, P phone.
                if audience not in ("A", "H", "S", "D", "P"):
                    continue
                if audience != "D":
                    body = public_view(audience, body)
                    if body is None:
                        continue
                receipt = json.loads(body).get("receipt") if audience == "H" else None
                private = json.loads(body) if audience == "D" and '"editorClient":' in body else None
                editor_client = private.pop("editorClient", None) if private else None
                if editor_client:
                    body = json.dumps(private, separators=(",", ":"))
                with self.lock:
                    targets = [w for w in self.windows if audience == "A" or (w.host and audience in ("H", w.feed))]
                    if editor_client:
                        targets = [w for w in targets if w.editor_client == editor_client]
                    if receipt:
                        targets = [w for w in targets if receipt in w.receipts]
                        for w in targets:
                            w.receipts.discard(receipt)
                for window in targets:
                    window.put(body)
        finally:
            with self.lock:
                self.worker = None
                for turn in active.values():
                    turn.cancel()
            why = line_text("the engine", conn, time.monotonic() - opened)
            if router:
                router.detached(self.room, why)

    def think(self, conn, body):
        """A browser allows six requests at a time. A socket has no such limit."""
        router = getattr(self.room, "providers", None) if self is not None else None
        if router:
            return router.think(conn, body, life.think)
        number, kind, context = json.loads(body)
        try:
            first = lambda words: conn.send(json.dumps(["sentence", number, words]))
            answer = ["thought", number, life.think(str(kind), context, first), None]
        except Exception as exc:
            answer = ["thought", number, None, str(exc)[:200] or type(exc).__name__]
        try:
            conn.send(json.dumps(answer))
        except (ConnectionClosed, OSError):
            pass

    def window(self, conn, host, feed="S"):
        def attach():
            with self.lock:
                worker_now = self.worker
            if worker_now:
                try: worker_now.send('["attach"]')
                except (ConnectionClosed, OSError): pass
        me = Window(conn, host, feed, attach)
        with self.lock:
            if self.closed.is_set() or len(self.windows) > 12:
                me.box.put(None)  # Ends the outbox thread of the refused window.
                return
            self.windows.add(me)
            worker = self.worker
        opened = time.monotonic()
        try:
            if worker:
                try: worker.send('["attach"]')
                except (ConnectionClosed, OSError): pass
            for packet in conn:
                if not host:
                    continue  # A stream page cannot control anything.
                if not isinstance(packet, str) or len(packet) > 12000:
                    conn.close(4002, "Invalid input")
                    return
                # Only server-issued messages can change the model or resolve a turn.
                try:
                    command = json.loads(packet)
                except (ValueError, RecursionError):
                    command = None
                if (not isinstance(command, list) or not command or not isinstance(command[0], str)
                        or command[0] in ("model", "chatLive", "sentence", "thought", "attach", "detach", "closeEditorClient")):
                    me.put('{"error":"Invalid Studio command."}')
                    continue
                if command[0] == "streamCamera" and feed != "D":
                    continue
                if command[0] == "chatHistory":
                    if feed != "D" or len(command) != 2 or not isinstance(command[1], str) or not re.fullmatch(r"[\w-]{1,64}", command[1]):
                        continue
                    request = command[1]
                    ticket = secrets.token_urlsafe(18)
                    with self.lock:
                        worker = self.worker
                        me.chat_history = (ticket, request)
                    if worker:
                        try:
                            worker.send(json.dumps(["chatHistory", ticket]))
                            continue
                        except (ConnectionClosed, OSError):
                            pass
                    with self.lock:
                        me.chat_history = None
                    me.put(json.dumps({"chatHistory": {"request": request}}))
                    continue
                if command[0] == "editor":
                    packet = json.dumps(["editor", command[1] if len(command) > 1 else None, me.editor_client])
                receipt = command[1] if command[0] == "deliver" and len(command) > 1 else None
                with self.lock:
                    worker = self.worker
                    if worker and isinstance(receipt, str):
                        me.receipts.add(receipt)
                if worker:
                    try:
                        worker.send(packet)
                        continue
                    except (ConnectionClosed, OSError):
                        pass
                # Never replay a stale order on a replacement worker.
                if command[0] == "deliver" and len(command) > 1:
                    if isinstance(receipt, str):
                        with self.lock:
                            me.receipts.discard(receipt)
                    failure = public_view("H", json.dumps({"receipt": command[1], "ok": False}))
                    if failure:
                        me.put(failure)
                else:
                    me.put('{"error":"Not connected right now."}')
        finally:
            me.box.put(None) if not me.box.full() else None
            with self.lock:
                self.windows.discard(me)
                worker, empty = self.worker, not self.windows
                last_host = host and not any(window.host for window in self.windows)
            why = line_text("the Studio window" if host else "the stream window", conn, time.monotonic() - opened)
            if last_host and getattr(self.room, "providers", None):
                self.room.providers.detached(self.room, why)
            if worker and last_host and not empty:
                try:
                    worker.send('["releaseControls"]')
                except (ConnectionClosed, OSError):
                    pass
            if worker and me.editor_client:
                try:
                    worker.send(json.dumps(["closeEditorClient", me.editor_client]))
                except (ConnectionClosed, OSError):
                    pass
            if worker and empty:
                try:
                    worker.send('["detach"]')
                except (ConnectionClosed, OSError):
                    pass

    def browser(self, pw, flags):
        """Keep the engine graphics programs in lasting settings, with a fresh profile as fallback."""
        folder = getattr(self.room, "settings", None)
        if not isinstance(folder, Path):
            folder = self.room.data
        for profile in (folder / "engine", ""):
            try:
                # Ctrl+C reaches Playwright's own process too. Without handle_sigint=False it closes
                # this browser at once, while the server is still asking the world to save.
                return pw.chromium.launch_persistent_context(
                    str(profile), executable_path=str(CHROME), headless=True, service_workers="block", handle_sigint=False,
                    viewport={"width": 512, "height": 360}, args=flags)
            except Exception as exc:
                if not profile:
                    raise
                reason = (str(exc).splitlines() or [""])[0][:160] or type(exc).__name__
                print("The engine starts without its saved graphics programs:", reason, flush=True)

    def run(self):
        """Keep the worker alive for a long show. Restarts continue from the last save."""
        from playwright.sync_api import sync_playwright
        while not self.closed.is_set():
            try:
                if not CHROME.is_file():
                    raise FileNotFoundError("Google Chrome is not installed")
                with socket.socket() as blocked, sync_playwright() as pw:
                    flags = engine_flags(blocked, self.room.server_port, self.ws.socket.getsockname()[1])
                    context = self.browser(pw, flags)
                    try:
                        restrict_engine(context, self.room.origin, self.url)
                        page = context.pages[0] if context.pages else context.new_page()
                        page.on("pageerror", lambda e: print("Worker:", str(e)[:300], flush=True))
                        page.on("console", lambda m: print("Engine:", m.text[:300], flush=True)
                                if m.type in ("error", "warning") or m.text.startswith("Eyes ") else None)
                        page.goto(self.room.origin + "/worker.html", timeout=20000)
                        page.evaluate("args=>window.boot(...args)", [self.worker_key, self.url])
                        self.watch(page)
                    finally:
                        context.close()
            except Exception as exc:
                if self.closed.is_set():
                    return
                self.restarts += 1
                pause = min(60, 2 ** self.restarts)
                reason = (str(exc).splitlines() or [""])[0][:120] or type(exc).__name__
                self.trouble = ("The world stopped and starts again from the last save. "
                                f"This is try {self.restarts}. Reason: {reason}")
                print(f"The simulation worker stopped ({type(exc).__name__}: {str(exc)[:160]}). "
                      f"Starting it again from the last save in {pause} s, try {self.restarts}.", flush=True)
                self.closed.wait(pause)

    def watch(self, page):
        """Follow the engine step by step. Raises when it is stuck, has crashed or lost its line."""
        step, since = None, time.monotonic()
        while not self.closed.is_set():
            # The routed worker socket needs Playwright's dispatcher even between
            # heartbeats. A Python sleep holds both commands and snapshots back.
            for _ in range(10):
                page.wait_for_timeout(50)
                if self.closed.is_set():
                    return
            # The time limit belongs to the browser driver, so it also ends when the page itself hangs.
            handle = page.wait_for_function("old=>window.beat(old)", arg=step, polling=200, timeout=PATIENCE * 1000)
            step = handle.json_value()
            handle.dispose()
            if step == "lost":
                raise RuntimeError("the engine lost its line to the server")
            # While the room closes the answer is "closing" each time, until the server ends this loop.
            if self.restarts and time.monotonic() - since > 300:
                self.restarts = 0
