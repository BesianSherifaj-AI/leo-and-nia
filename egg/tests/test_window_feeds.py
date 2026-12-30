"""Run the real relay against in-memory connections without opening a socket."""
import json
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime


class WindowFeeds(unittest.TestCase):
    def test_director_releases_controls_before_editor_cleanup_with_a_stream_open(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker = Mock()
        relay.room = SimpleNamespace()
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows = set()
        director, stream = MagicMock(), MagicMock()
        director.__iter__.return_value = iter(())

        def stream_packets():
            relay.window(director, True, "D")
            yield '["closeEditorClient","forged"]'

        stream.__iter__.return_value = stream_packets()
        with patch.object(runtime.Window, "_pump"):
            relay.window(stream, False)
        sent = [json.loads(c.args[0]) for c in relay.worker.send.call_args_list]
        self.assertEqual([packet[0] for packet in sent],
                         ["attach", "attach", "releaseControls", "closeEditorClient", "detach"])
        self.assertEqual(len(sent[3][1]), 32)

    def test_viewer_cannot_send_any_order_edit_to_the_worker(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker_key, relay.worker = "worker", Mock()
        relay.room = SimpleNamespace(host_key="owner", stream_key="viewer")
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows = set()
        mutations = ['["task","Leo","up","j1"]', '["task","Leo","down","j1"]',
                     '["task","Leo","edit","j1","Rewritten"]', '["task","Leo","drop","j1"]']
        def window(conn, host, feed, attach):
            return Mock(host=host, box=Mock(), editor_client="director" if host and feed == "D" else None)

        with patch.object(runtime, "Window", side_effect=window):
            for key, expected in [("viewer", []), ("owner", mutations), ("D:owner", mutations)]:
                relay.worker.send.reset_mock()
                conn = Mock(recv=Mock(return_value=key))
                conn.__iter__ = lambda _: iter(mutations)
                relay.handle(conn)
                cleanup = ['["closeEditorClient", "director"]'] if key == "D:owner" else []
                self.assertEqual([call.args[0] for call in relay.worker.send.call_args_list],
                                 ['["attach"]', *expected, *cleanup, '["detach"]'])

    def test_only_director_receives_private_packets(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker_key, relay.worker = "worker", None
        relay.room = SimpleNamespace(host_key="owner", stream_key="viewer")
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows, relay.pending = set(), []

        def attach(conn, host, feed="S"):
            conn.host, conn.feed = host, feed
            relay.windows.add(conn)

        with patch.object(relay, "window", attach):
            stage, director, phone, stream, denied = [Mock() for _ in range(5)]
            for conn, key in zip([stage, director, phone, stream, denied],
                                 ["owner", "D:owner", "P:owner", "viewer", "D:viewer"]):
                conn.recv.return_value = key
                relay.handle(conn)
        denied.close.assert_called_once()
        worker = Mock()
        scene = '{"snap":{"time":1}}'
        notice = '{"note":"Stop first."}'
        controls = '{"host":{"inside":true}}'
        private = '{"host":{"chat":["private"]}}'
        mail = '{"host":{"phone":{"names":["Leo"],"messages":[]}}}'
        worker.__iter__ = lambda _: iter(["A"+scene, "H"+notice, "S"+controls, "D"+private, "P"+mail])
        relay.engine(worker)
        for conn, expected in [(stage, [scene, notice, controls]),
                               (director, [scene, notice, private]),
                               (phone, [scene, notice, mail]), (stream, [scene]), (denied, [])]:
            self.assertEqual([call.args[0] for call in conn.put.call_args_list], expected)

    def test_editor_reply_is_unicast_and_connection_credentials_cannot_be_spoofed(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.room = SimpleNamespace()
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows, relay.pending = set(), []
        worker, first, second, stage, stream = [MagicMock() for _ in range(5)]
        relay.worker = worker
        for window, host, feed, client in [(first, True, "D", "actual"), (second, True, "D", "other"),
                                           (stage, True, "S", None), (stream, False, "S", None)]:
            window.host, window.feed, window.editor_client = host, feed, client
        relay.windows.update([second, stage, stream])
        first.__iter__.return_value = iter([
            '["editor",{"op":"undo","editor":"one"},"other"]', '["closeEditorClient","other"]'
        ])
        with patch.object(runtime, "Window", return_value=first):
            relay.window(first, True, "D")
        sent = [json.loads(c.args[0]) for c in worker.send.call_args_list]
        self.assertIn(["editor", {"op": "undo", "editor": "one"}, "actual"], sent)
        self.assertIn(["closeEditorClient", "actual"], sent)
        self.assertNotIn(["closeEditorClient", "other"], sent)

        relay.worker = None
        relay.windows.add(first)
        first.put.reset_mock()
        body = {"host": {"editorResult": {"editor": "one", "draft": {"source": "private draft"}}}}
        worker.__iter__.return_value = iter(["D"+json.dumps({**body, "editorClient": "actual"}, separators=(",", ":"))])
        relay.engine(worker)
        self.assertEqual(len(first.put.call_args_list), 1)
        self.assertEqual(json.loads(first.put.call_args.args[0]), body)
        for window in [second, stage, stream]:
            window.put.assert_not_called()


if __name__ == "__main__":
    unittest.main()
