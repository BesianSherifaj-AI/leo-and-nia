"""Exercise the HTTP asset routes in memory."""
import io
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class AssetStreamTests(unittest.TestCase):
    def get(self, route, payload, role=None, size=None):
        handler = object.__new__(server.Handler)
        handler.path = route
        handler.server = SimpleNamespace(origin="http://egg", runtime=SimpleNamespace(url="ws://egg"))
        handler.headers = {"Host": "egg"}
        handler._key = Mock(return_value=role)
        handler.send_response = Mock()
        handler.send_header = Mock()
        handler.end_headers = Mock()
        handler.wfile = Mock()
        handler.close_connection = False
        source = io.BytesIO(payload)
        source.fileno = lambda: 9
        path = Mock(suffix=".glb")
        path.open.return_value = source
        with patch.dict(server.STATIC, {"/model.glb": path}), \
             patch.dict(server.STUDIO_BODIES, {"/__ln_leo.glb": path}), \
             patch.object(server.os, "fstat", return_value=SimpleNamespace(st_size=len(payload) if size is None else size)):
            handler.do_GET()
        return handler, path, source

    def test_pinned_body_stays_private_and_streams_in_bounded_chunks(self):
        payload = b"x" * (2 * 64 * 1024 + 9)
        path = "/__ln_leo.glb"
        blocked, file, _ = self.get(path, payload)
        blocked.send_response.assert_called_once_with(403)
        file.open.assert_not_called()
        handler, file, source = self.get(path, payload, role="host")
        handler.send_response.assert_called_once_with(200)
        handler.send_header.assert_any_call("Content-Type", "model/gltf-binary")
        handler.send_header.assert_any_call("Cache-Control", "no-store")
        handler.send_header.assert_any_call("Content-Length", str(len(payload)))
        chunks = [call.args[0] for call in handler.wfile.write.call_args_list]
        self.assertEqual(list(map(len, chunks)), [65536, 65536, 9])
        self.assertEqual(b"".join(chunks), payload)
        self.assertTrue(source.closed)
        file.read_bytes.assert_not_called()

    def test_static_glb_keeps_cache_policy_and_truncation_closes_connection(self):
        handler, _, source = self.get("/model.glb", b"glb", size=4)
        handler.send_header.assert_any_call("Cache-Control", "max-age=86400")
        handler.send_header.assert_any_call("Content-Type", "model/gltf-binary")
        handler.wfile.write.assert_called_once_with(b"glb")
        self.assertTrue(handler.close_connection)
        self.assertTrue(source.closed)


if __name__ == "__main__":
    unittest.main()
