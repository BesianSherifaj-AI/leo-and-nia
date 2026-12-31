"""Exercise the Studio body routes on a temporary loopback room, without running the world."""
import hashlib
import http.client
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


BODIES = {
    "__ln_leo.glb": (50489468, "d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c"),
    "__ln_nia.glb": (68911276, "99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65"),
}


class StudioBodyRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        with patch("voice.VOICE_ROOT", Path(folder.name) / "voice"):
            cls.room = server.Room(0, folder.name, 22, 40)
        cls.addClassCleanup(cls.room.close_all)
        threading.Thread(target=cls.room.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.room.shutdown)

    def get(self, path, key=None, host=None, origin=None):
        headers = {}
        if key is not None:
            headers["X-Room-Key"] = key
        if host:
            headers["Host"] = host
        if origin:
            headers["Origin"] = origin
        conn = http.client.HTTPConnection("127.0.0.1", self.room.server_port, timeout=12)
        try:
            conn.request("GET", path, headers=headers)
            with conn.getresponse() as res:
                digest = hashlib.sha256()
                size = 0
                while chunk := res.read(1024 * 1024):
                    digest.update(chunk)
                    size += len(chunk)
                return res.status, res.headers, size, digest.hexdigest()
        finally:
            conn.close()

    def test_host_and_stream_receive_exact_dressed_models_without_caching(self):
        keys = {"host": self.room.host_key, "stream": self.room.stream_key}
        for name, role in ((name, role) for name in BODIES for role in keys):
            expected = BODIES[name]
            with self.subTest(model=name, role=role):
                status, headers, size, digest = self.get("/" + name, keys[role])
                self.assertEqual(status, 200)
                self.assertEqual(headers.get_content_type(), "model/gltf-binary")
                self.assertEqual(headers["Cache-Control"], "no-store")
                self.assertEqual(int(headers["Content-Length"]), size)
                self.assertEqual((size, digest), expected)

    def test_only_a_host_or_stream_header_authorizes_the_models(self):
        r = self.room
        for name in BODIES:
            for role, key in (("anonymous", None), ("invalid", "invalid"), ("worker", r.runtime.worker_key)):
                with self.subTest(model=name, role=role):
                    self.assertEqual(self.get("/" + name, key)[0], 403)
            for role, key in (("host", r.host_key), ("stream", r.stream_key)):
                with self.subTest(model=name, role=role):
                    self.assertEqual(self.get("/" + name + "?k=" + key)[0], 403)
                    self.assertEqual(self.get("/" + name + "?view=" + key)[0], 403)
                    self.assertEqual(self.get("/" + name, key, "untrusted.example")[0], 404)
                    self.assertEqual(self.get("/" + name, key, origin="https://untrusted.example")[0], 403)

    def test_no_public_static_path_to_the_models(self):
        static_paths = {path.resolve() for path in server.STATIC.values()}
        for name in BODIES:
            with self.subTest(model=name):
                path = server.ROOT / "studio05" / name
                self.assertTrue(path.is_file())
                self.assertNotIn(path.resolve(), static_paths)
                self.assertNotIn("/" + name, server.STATIC)
                for prefix in ("/studio05/", "/egg/studio05/", "/../studio05/", "/%2e%2e/studio05/"):
                    self.assertEqual(self.get(prefix + name)[0], 404, prefix)

    def test_all_render_modules_are_served_as_javascript(self):
        for stem in ("preview", "pose", "retarget", "polish", "polish5", "sleeves"):
            name = "__ln_" + stem + ".mjs"
            with self.subTest(module=name):
                status, headers, size, digest = self.get("/" + name)
                self.assertEqual(status, 200)
                self.assertIn(headers.get_content_type(), ("text/javascript", "application/javascript"))
                self.assertGreater(size, 0)
                self.assertEqual(digest, hashlib.sha256((server.WEB / name).read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
