"""Run the real relay against in-memory connections without opening a socket."""
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime


class WindowFeeds(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
