"""Run the real relay against in-memory connections without opening a socket."""
from pathlib import Path
import json
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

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

    def test_settings_replies_are_private_to_the_requesting_window_and_worker(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker_key = "worker"
        relay.room = SimpleNamespace(host_key="owner", stream_key="viewer")
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows, relay.pending = set(), []
        worker = relay.worker = Mock()
        marker, epoch, client, op = (str(uuid4()) for _ in range(4))
        read = ["settings.read", {"scope": "world.settings", "readId": marker, "clientId": client}]
        apply = ["settings.apply", {"scope": "world.sky", "clientId": client, "ownerEpoch": epoch,
                                    "opId": op, "expectedRevision": 8, "deadline": 120000,
                                    "mode": "apply", "patch": {"hour": 12}}]
        receipt = {"settings.ack": {"opId": op, "ownerEpoch": epoch, "revisionAfter": 9}}
        snapshot = {"settings.read": {"readId": marker, "ownerEpoch": epoch, "revision": 8,
                                      "active": {"language": "private read-back"}}}
        routes, viewers, sent = {}, {}, {}
        active_feed = ""

        def make_window(conn, host, feed, attach):
            window = Mock(host=host, feed=feed, settings_route=None)
            viewers[active_feed] = window
            return window

        def worker_send(body):
            kind, *args = json.loads(body)
            if kind not in ("settings.read", "settings.apply"):
                return
            _, route, feed = args
            self.assertEqual(feed, "D")
            sent.setdefault(active_feed, []).append(kind)
            routes[active_feed] = route
            reply = snapshot if kind == "settings.read" else receipt
            relay.settings_reply(Mock(), json.dumps([route, reply]))
            relay.settings_reply(worker, json.dumps([route, reply]))

        worker.send.side_effect = worker_send
        with patch.object(runtime, "Window", side_effect=make_window):
            for name, key in [("studio", "D:owner"), ("director", "D:owner"), ("stage", "owner"),
                              ("phone", "P:owner"), ("stream", "viewer")]:
                active_feed = name
                conn = Mock()
                conn.recv.return_value = key

                def frames():
                    # The Studio has already disconnected. Its route cannot hit
                    # the new Director window, even on the same worker.
                    if name == "director":
                        relay.settings_reply(worker, json.dumps([routes["studio"], snapshot]))
                    yield json.dumps(read if name != "director" else apply)
                    if name in ("stage", "phone", "stream"):
                        yield json.dumps(apply)

                conn.__iter__ = lambda _: frames()
                relay.handle(conn)
        self.assertEqual(sent, {"studio": ["settings.read"], "director": ["settings.apply"]})
        self.assertNotEqual(routes["studio"], routes["director"])
        for name, window in viewers.items():
            received = [json.loads(call.args[0]) for call in window.put.call_args_list]
            self.assertEqual(received, {"studio": [snapshot], "director": [receipt]}.get(name, []))

        # Exercise the engine dispatch with both private windows online and
        # the public audiences present at the same time.
        next_worker = Mock()
        relay.worker = None
        relay.windows = set(viewers.values())
        viewers["director"].settings_route = (next_worker, routes["director"])
        viewers["studio"].settings_route = (worker, routes["studio"])
        for window in viewers.values():
            window.put.reset_mock()
        next_worker.__iter__ = lambda _: iter([
            "X" + json.dumps([routes["studio"], snapshot]),
            "X" + json.dumps([routes["director"], snapshot]),
            "X" + json.dumps([routes["director"], receipt]),
            'A{"snap":{"time":4}}',
        ])
        relay.engine(next_worker)
        for name, window in viewers.items():
            raw = [call.args[0] for call in window.put.call_args_list]
            if name == "director":
                self.assertEqual([json.loads(body) for body in raw[:-1]], [snapshot, receipt])
            else:
                self.assertEqual(len(raw), 1)
                for private in (marker, op, epoch, "revision", "private read-back"):
                    self.assertNotIn(private, raw[0])
            self.assertEqual(json.loads(raw[-1]), {"snap": {"time": 4}})

    def test_missing_worker_does_not_buffer_settings(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.room = SimpleNamespace()
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.worker, relay.windows, relay.pending = None, set(), []
        conn, window = Mock(), Mock()
        conn.__iter__ = lambda _: iter([json.dumps(["settings.apply", {
            "scope": "world.sim", "clientId": str(uuid4()), "opId": str(uuid4()),
            "ownerEpoch": str(uuid4()), "deadline": 120000, "expectedRevision": 0,
            "mode": "apply", "patch": {"speed": 2},
        }])])
        with patch.object(runtime, "Window", return_value=window):
            relay.window(conn, True, "D")
        self.assertEqual(relay.pending, [])
        window.put.assert_called_once_with('{"error":"Not connected right now."}')


if __name__ == "__main__":
    unittest.main()
