"""The local server as a program on this PC meets it: a real room on a free port, no model and no browser."""
import http.client
import json
from pathlib import Path
import socket
import struct
import sys
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from imports import AssetError, MAX_FILES, MadeStore
from pc_routes import used_made
import server


def png(shade):
    def chunk(tag, body):
        return struct.pack(">I", len(body)) + tag + body + struct.pack(">I", zlib.crc32(tag + body))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes((0, shade, shade, shade)))) + chunk(b"IEND", b""))


class FullCreationStore(unittest.TestCase):
    """A full store makes room from files that no save mentions, and never from the others."""
    OLDEST = "0" * 64

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name)
        self.room = SimpleNamespace(lock=threading.RLock(), data=self.data, save_file=self.data / "egg.json")
        self.store = MadeStore(self.data / "made")
        self.store.root.mkdir()
        for i in range(MAX_FILES):
            (self.store.root / f"{i:064x}").write_bytes(b"x")

    def bring(self):
        return self.store.put("/drive/world/new.png", png(9), used=lambda: used_made(self.room, []))

    def check_room_was_made(self):
        key = self.bring()["hash"]
        self.assertTrue((self.store.root / key).is_file())
        self.assertTrue((self.store.root / self.OLDEST).is_file(), "a creation that a save mentions was removed")
        self.assertEqual(len(list(self.store.root.iterdir())), MAX_FILES)

    def test_a_grown_world_still_takes_new_creations(self):
        # The engine may save up to 256 MB. The mention lies behind the first 24 MB.
        self.room.save_file.write_bytes(b'{"pad":"' + b"a" * 24_500_000 + b'","madeAssets":{"' + self.OLDEST.encode() + b'":{}}}')
        self.check_room_was_made()

    def test_a_kept_unreadable_save_does_not_close_the_store(self):
        # Its creations stay too: the owner may still have that save repaired.
        self.room.save_file.write_text("{}", encoding="utf-8")
        (self.data / "unreadable-20270101-000000.json").write_text(
            json.dumps({"madeAssets": {self.OLDEST: {}}})[:-1], encoding="utf-8")
        self.check_room_was_made()

    def test_a_store_in_full_use_still_refuses(self):
        self.room.save_file.write_text(json.dumps([f"{i:064x}" for i in range(MAX_FILES)]), encoding="utf-8")
        with self.assertRaises(AssetError):
            self.bring()
        self.assertEqual(len(list(self.store.root.iterdir())), MAX_FILES)


class LocalRoom(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        with patch("voice.VOICE_ROOT", Path(cls.folder.name) / "voice"):
            cls.room = server.Room(0, cls.folder.name, 22, 40)
        threading.Thread(target=cls.room.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.room.shutdown()
        cls.room.close_all()
        cls.folder.cleanup()

    def push(self, origin):
        conn = http.client.HTTPConnection("127.0.0.1", self.room.server_port, timeout=8)
        self.addCleanup(conn.close)
        body = json.dumps({"platform": "other", "messages": [{"user": "Ana", "text": "!draw a whale"}]})
        conn.request("POST", "/push?view=" + self.room.stream_key, body, {"Origin": origin} if origin else {})
        return conn.getresponse().status

    def test_a_sandboxed_web_page_cannot_push_chat(self):
        with patch.object(self.room.audience, "handle", return_value="draw") as handle:
            self.assertEqual(self.push("null"), 403)
            self.assertEqual(self.push("https://evil.example"), 403)
            handle.assert_not_called()
            self.assertEqual(self.push(None), 200)  # A local bridge is no web page and sends no origin.
            self.assertEqual(self.push(self.room.origin), 200)

    def start(self, path, key, body, size):
        """Send the head of a request and only the first part of its body."""
        line = socket.create_connection(("127.0.0.1", self.room.server_port), timeout=4)
        self.addCleanup(line.close)
        line.sendall((f"POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{self.room.server_port}\r\nOrigin: {self.room.origin}\r\n"
                      f"X-Room-Key: {key}\r\nContent-Length: {size}\r\n\r\n").encode() + body)
        return line

    def test_a_body_that_never_comes_lets_its_thread_go(self):
        with patch("pc_routes.BODY_WAIT", .3, create=True):
            for path in ("/api/connect", "/api/computer"):
                with self.subTest(path), self.start(path, self.room.host_key, b"{", 1000) as line:
                    answer = b""
                    while part := line.recv(65536):  # Ends only when the server closes the line.
                        answer += part
                    self.assertIn(b" 408 ", answer.partition(b"\r\n")[0])

    def refused(self, path, key, size, sent):
        """Send the head, then the body a moment later, and read the whole answer like a browser does."""
        with self.start(path, key, b"", size) as line:
            time.sleep(.2)  # The refusal is already decided when the body arrives.
            for _ in range(0, sent, 65536):
                line.sendall(b"x" * 65536)
            answer = b""
            while part := line.recv(65536):
                answer += part
        head, _, body = answer.partition(b"\r\n\r\n")
        self.assertIn(b"connection: close", head.lower())
        return int(head.split()[1]), json.loads(body)

    def test_a_refusal_before_the_body_reaches_the_sender(self):
        many = 4_000_000
        for path, key, size, status in (("/api/computer", "viewer", many, 403), ("/api/resident-pc", self.room.host_key, many, 403),
                                        ("/api/computer", self.room.host_key, 20_000_000, 413), ("/api/providers", self.room.host_key, many, 403)):
            with self.subTest(path, status=status):
                got, body = self.refused(path, key, size, many)
                self.assertEqual(got, status)
                if "computer" in path or "pc" in path:
                    self.assertFalse(body["ok"])
                    self.assertTrue(body["why"])

    def test_a_refused_sender_that_goes_quiet_lets_its_thread_go(self):
        from pc_routes import turn_away
        ended = threading.Event()

        def watched(*args):
            turn_away(*args)
            ended.set()
        with patch("pc_routes.LINGER", .4), patch("pc_routes.turn_away", watched), self.start("/api/computer", "viewer", b"x", 1000) as line:
            self.assertIn(b" 403 ", line.recv(65536).partition(b"\r\n")[0])
            self.assertTrue(ended.wait(3), "the refused sender still holds its thread")

    def test_a_slow_body_and_a_resting_line_are_still_served(self):
        with patch("pc_routes.BODY_WAIT", .6, create=True):
            line = self.start("/api/connect", self.room.host_key, b"{", 4)
            for part in (b" ", b" ", b"}"):  # Longer than the wait in all, never longer between two parts.
                time.sleep(.3)
                line.sendall(part)
            self.assertIn(b" 200 ", line.recv(65536).partition(b"\r\n")[0])
            time.sleep(.9)
            line.sendall(f"GET /nothing HTTP/1.1\r\nHost: 127.0.0.1:{self.room.server_port}\r\n\r\n".encode())
            self.assertIn(b" 404 ", self.head(line))

    def head(self, line):
        data = b""
        while b" 404 " not in data and (part := line.recv(65536)):
            data += part
        return data


if __name__ == "__main__":
    unittest.main()
