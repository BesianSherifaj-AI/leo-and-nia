"""Run the real relay against in-memory connections without opening a socket."""
import json
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, Mock, patch
from uuid import uuid4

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

    def test_only_director_owner_can_request_and_install_meter(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker, relay.room = Mock(), SimpleNamespace()
        relay.closed, relay.lock, relay.windows = threading.Event(), threading.RLock(), set()
        meter = [["thing", "instrument choices", str(uuid4())],
                 ["thing", "meter-install", {"readerItem": "t7", "lamp": {"thing": "t8", "part": "lamp"}}]]
        other = [["thing"], ["thing", {}], ["thing", "use", "t9"]]
        for host, feed in [(True, "D"), (True, "S"), (True, "P"), (False, "S")]:
            with self.subTest(host=host, feed=feed):
                relay.worker.send.reset_mock()
                conn = MagicMock()
                conn.__iter__.return_value = iter(map(json.dumps, meter + other))
                with patch.object(runtime.Window, "_pump"):
                    relay.window(conn, host, feed)
                sent = [json.loads(call.args[0]) for call in relay.worker.send.call_args_list]
                self.assertEqual([cmd for cmd in sent if cmd[0] == "thing"],
                                 meter + other if host and feed == "D" else other if host else [])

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
        letter = '{"ownerPhone":{"phone":{"names":["Leo"],"messages":[{"id":1,"from":"You","to":["Leo"],"text":"private","read":{}}]}}}'
        between = '{"ownerPhone":{"phone":{"messages":[{"id":2,"from":"Leo","to":["Nia"],"text":"theirs","read":{}}],"thought":"x"}}}'
        nobody = '{"ownerPhone":{"phone":{"messages":[]}}}'
        worker.__iter__ = lambda _: iter(["A"+scene, "H"+notice, "S"+controls, "D"+private, "P"+mail,
                                          "M"+letter, "M"+between, "M"+private, "Mnull", "M[",
                                          'M{"ownerPhone":{"phone":{"messages":[null]}}}'])
        relay.engine(worker)
        for conn, expected in [(stage, [scene, notice, controls]),
                               (director, [scene, notice, private]),
                               (phone, [scene, notice, mail, letter, nobody, nobody]), (stream, [scene]), (denied, [])]:
            self.assertEqual([call.args[0] for call in conn.put.call_args_list], expected)

    def test_settings_replies_are_private_to_the_requesting_window_and_worker(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker_key = "worker"
        relay.room = SimpleNamespace(host_key="owner", stream_key="viewer")
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows, relay.pending = set(), []
        worker = relay.worker = Mock()
        relay.settings_sessions = {}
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
            window = Mock(host=host, feed=feed, settings_route=None,
                          editor_client="editor-"+active_feed if host and feed == "D" else None)
            viewers[active_feed] = window
            return window

        def worker_send(body):
            kind, *args = json.loads(body)
            if kind not in ("settings.read", "settings.apply"):
                return
            _, route, feed, stamp = args
            self.assertEqual(feed, "D")
            self.assertTrue(runtime.settings_id(stamp))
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
            if name in ("studio", "director"):
                first = received.pop(0)
                self.assertEqual(list(first), ["settings.session"])
                self.assertTrue(runtime.settings_id(first["settings.session"]["resumeToken"]))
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
        relay.settings_sessions = {}
        conn, window = Mock(), Mock(host=True, feed="D", editor_client="editor-offline")
        conn.__iter__ = lambda _: iter([json.dumps(["settings.apply", {
            "scope": "world.sim", "clientId": str(uuid4()), "opId": str(uuid4()),
            "ownerEpoch": str(uuid4()), "deadline": 120000, "expectedRevision": 0,
            "mode": "apply", "patch": {"speed": 2},
        }])])
        with patch.object(runtime, "Window", return_value=window):
            relay.window(conn, True, "D")
        self.assertEqual(relay.pending, [])
        window.put.assert_called_once_with('{"error":"Not connected right now."}')

    def test_live_settings_takeover_and_expired_resume(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.settings_sessions = {}
        def window():
            return SimpleNamespace(settings_token=None, settings_route=None, put=Mock())

        first, second, third = window(), window(), window()
        original = relay.settings_connection(first, None)
        token = first.settings_token
        first.settings_route = ('worker', 'displaced-reply-route')
        self.assertEqual(relay.settings_connection(second, token), original)
        self.assertIsNone(first.settings_route)
        self.assertIsNone(first.settings_token)
        self.assertNotEqual(relay.settings_connection(first, token), original)
        self.assertNotEqual(first.settings_token, token)
        self.assertEqual(relay.settings_connection(second, token), original)
        relay.settings_sessions[token] = (original, None, 10)
        with patch.object(runtime.time, 'monotonic', return_value=10):
            self.assertNotEqual(relay.settings_connection(third, token), original)
        self.assertNotIn(token, relay.settings_sessions)

    def test_only_relay_classified_owners_get_stamps_and_resume_requires_issued_token(self):
        relay = runtime.Runtime.__new__(runtime.Runtime)
        relay.worker_key, relay.worker = "worker", Mock()
        relay.room = SimpleNamespace(host_key="owner", stream_key="viewer")
        relay.closed, relay.lock = threading.Event(), threading.RLock()
        relay.windows, relay.pending, relay.settings_sessions = set(), [], {}
        client, op, epoch, fake_stamp = (str(uuid4()) for _ in range(4))
        snapshots, issued = {}, {}
        legacy = '["setting","speed","2"]'

        def connect(name, key, token=None):
            conn = Mock()
            conn.recv.return_value = key
            read = {"scope": "world.sim", "clientId": client, "readId": str(uuid4()),
                    "unresolved": [{"opId": op, "ownerEpoch": epoch, "deadline": 120000}],
                    "resumeToken": token, "owner": fake_stamp, "feed": "D"}
            apply = {**read, "opId": op, "ownerEpoch": epoch, "expectedRevision": 0,
                     "deadline": 120000, "mode": "apply", "patch": {"speed": 3}}
            conn.__iter__ = lambda _: iter([
                legacy, json.dumps(["settings.read", read]), json.dumps(["settings.apply", apply]),
                json.dumps(["settings.read", read, fake_stamp, "D", fake_stamp]),
            ])
            window = Mock(settings_route=None, editor_client="editor-"+name if key == "owner" else None)
            with patch.object(runtime, "Window", side_effect=lambda conn, host, feed, attach:
                              window.configure_mock(host=host, feed=feed) or window):
                relay.worker.send.reset_mock()
                relay.handle(conn)
            frames = [json.loads(call.args[0]) for call in relay.worker.send.call_args_list]
            self.assertEqual(json.loads(legacy) in frames, key in ("owner", "D:owner", "P:owner"))
            snapshots[name] = [frame for frame in frames if frame[0].startswith("settings.")]
            replies = [json.loads(call.args[0]) for call in window.put.call_args_list]
            issued[name] = [packet["settings.session"]["resumeToken"] for packet in replies
                            if "settings.session" in packet]
            if name in ("stage", "phone", "stream", "denied"):
                self.assertEqual(snapshots[name], [])
                self.assertEqual(replies, [])

        connect("first", "D:owner")
        self.assertEqual(len(issued["first"]), 1)
        token, = issued["first"]
        for name, key in [("stage", "owner"), ("phone", "P:owner"), ("stream", "viewer"),
                          ("denied", "D:viewer")]:
            connect(name, key, token)
        connect("copy", "D:owner", fake_stamp)
        connect("resumed", "D:owner", token)
        first, copy, resumed = (snapshots[name] for name in ("first", "copy", "resumed"))
        for frames in (first, copy, resumed):
            self.assertEqual([row[0] for row in frames], ["settings.read", "settings.apply"])
            self.assertEqual([len(frame) for frame in frames], [5, 5])
            for _, request, route, feed, stamp in frames:
                self.assertNotIn("resumeToken", request)
                self.assertEqual(feed, "D")
                self.assertNotEqual(stamp, fake_stamp)
                self.assertNotEqual(stamp, route)
        self.assertNotEqual(first[0][4], copy[0][4])
        self.assertEqual(first[0][4], resumed[0][4])
        self.assertNotEqual(first[0][2], resumed[0][2])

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
