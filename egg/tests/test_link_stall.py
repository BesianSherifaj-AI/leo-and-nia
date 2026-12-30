"""A stall of 25 s on each line, with the real server, real lines and the real router. Takes about 100 s.

It needs threads and real sockets, so the offline suite cannot run it (it says "skipped" there). Run it with:
  rt2.py run CLONE -- python egg/tests/test_link_stall.py
The server listens on a file (unix socket) instead of 127.0.0.1. No model: the answer comes from a stand-in.
"""
import json
import socket
import sys
import tempfile
import threading
import time
import unittest
from dataclasses import asdict
from pathlib import Path
from types import SimpleNamespace as Bag
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference as inf
import loaded_session
import providers as p
import runtime

REAL = runtime.serve is not None and hasattr(socket, "AF_UNIX")
SCHEMA = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}


@unittest.skipUnless(REAL, "needs real sockets: rt2.py run CLONE -- python egg/tests/test_link_stall.py")
class Stall(unittest.TestCase):
    def setUp(self):
        from websockets.sync.client import unix_connect
        from websockets.sync.server import unix_serve
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = folder.name + "/line"
        self.router = p.Router()
        self.room = Bag(origin="http://127.0.0.1:1", host_key="host-key", stream_key="stream-key", data=Path(folder.name),
                        providers=self.router, notify_model=Mock())
        self.room.status = self.router.status
        profile = loaded_session.Instance("local-key", "local-id", "ref", False, 16384)
        good = {"model": "local-id", "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": '{"ok":true}'}}]}
        self.requests = []

        def exchange(request, timeout, cancelled=None):
            self.requests.append(request)
            return [asdict(profile)] if request["op"] == "list" else good
        think = lambda kind, c, first=None: inf.decide([{"role": "user", "content": "go"}], SCHEMA)
        for patched in (patch.object(runtime, "serve", lambda handler, host, port, **kw: unix_serve(handler, path, **kw)),
                        patch.object(loaded_session, "_exchange", exchange), patch.object(runtime.life, "think", think),
                        patch.object(inf, "_server", None)):
            patched.start()
            self.addCleanup(patched.stop)
        self.runtime = self.room.runtime = runtime.Runtime(self.room)
        self.addCleanup(self.runtime.close)
        self.first = inf._server = p.Borrowed(self.router, self.room, p.local_models()[0])
        self.requests.clear()

        def line(key):
            conn = unix_connect(path, "ws://localhost/", origin=self.room.origin, compression=None, ping_interval=None)
            self.addCleanup(conn.close)
            conn.send(key)
            return conn
        self.engine = line(self.runtime.worker_key)
        self.window = line("host-key")
        self.began = time.monotonic()
        while not self.runtime.provider_live():
            self.assertLess(time.monotonic() - self.began, 5)
            time.sleep(.02)
        self.number = 0

    def ask(self):
        self.number += 1
        self.engine.send("T" + json.dumps([self.number, "act", {"name": "Nia"}, self.router.generation]))

    def answer(self):
        while True:
            packet = json.loads(self.engine.recv(timeout=5))
            if packet[0] == "thought":
                self.assertEqual(packet[1], self.number)
                return packet[2]

    def stall(self, conn):
        """The page takes nothing and answers no ping for 25 s. It begins just before the first ping at 20 s."""
        time.sleep(max(0, 18.5 - (time.monotonic() - self.began)))
        self.ask()
        end = time.monotonic() + 25
        with conn.protocol_mutex:
            while time.monotonic() < end:
                if conn is self.window:
                    self.engine.send('A{"full":false,"snap":{}}')
                time.sleep(.1)
        time.sleep(1.5)

    def still_there(self):
        self.assertIs(inf._server, self.first, self.router.detail)
        self.assertIsNotNone(self.runtime.worker)
        self.assertEqual(self.runtime.counts()["host"], 1)
        self.assertEqual(self.answer(), {"ok": True})
        self.ask()
        self.assertEqual(self.answer(), {"ok": True})
        self.assertEqual({r["op"] for r in self.requests}, {"generate"})

    def test_the_engine_stands_still_for_25_seconds(self):
        self.stall(self.engine)
        self.still_there()

    def test_the_studio_window_stands_still_for_25_seconds(self):
        self.stall(self.window)
        self.still_there()


if __name__ == "__main__":
    unittest.main()
