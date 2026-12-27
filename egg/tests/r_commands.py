"""Offline regressions for the model parser and the protocol 1 command path."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import random
import runpy
import shlex
import sys
import tempfile
import threading
import time
from pathlib import Path
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from computers_test import FAKE, TMP, wait_for
from ability_computer import parse_steps, steps_schema
from computers import Bridge, Computers, ComputerError, request


class ParserTest(unittest.TestCase):
    def test_protocol_limits_and_explicit_field_types(self):
        command = "x" * 20_000
        self.assertEqual(request({"op": "run", "pc": "leo", "command": command})["command"], command)
        for op, fields in (("run", {"command": command + "x"}), ("run", {"command": " \n"}),
                           ("run", {"command": "before\0after"}),
                           ("key", {"keys": "Return", "seconds": False}),
                           ("type", {"text": "plain", "private": "yes"}),
                           ("shot", {"publicOnly": "yes"})):
            with self.subTest(op=op, fields=list(fields)), self.assertRaises(ComputerError):
                request({"op": op, "pc": "leo", **fields})

    def test_wrong_private_and_hold_types_stop_the_batch(self):
        for row in ({"op": "type", "text": "plain", "private": "true"},
                    {"op": "key", "keys": "Return", "seconds": False},
                    {"op": "key", "keys": "Return", "seconds": []},
                    {"key": False},
                    {"op": "type", "text": "\ud800"},
                    {"op": "run", "command": "\ud800"}):
            with self.subTest(row=row):
                parsed = parse_steps([row, {"op": "start"}])
                self.assertEqual([step["op"] for step in parsed], ["error"])
        self.assertEqual(parse_steps({"op": "type", "text": " ", "private": True}),
                         [{"op": "type", "text": " ", "private": True, "rate": 0}])
        self.assertEqual(parse_steps({"op": "key", "keys": "Return", "seconds": 0}),
                         [{"op": "key", "keys": "Return"}])

    def test_credential_is_explicit_with_no_arguments(self):
        self.assertEqual(parse_steps({"op": "credential"}), [{"op": "credential"}])
        self.assertEqual(parse_steps("credential"), [{"op": "credential"}])
        self.assertEqual(parse_steps({"op": "credential", "text": "ignored"})[0]["op"], "error")
        self.assertNotIn("credential", json.dumps(steps_schema()))
        self.assertIn("credential", json.dumps(steps_schema(credential=True)))

    def test_plus_key_and_control_plus(self):
        for keys in ("+", "ctrl++"):
            self.assertEqual(parse_steps({"op": "key", "keys": keys}), [{"op": "key", "keys": keys}])

    def test_deep_unused_model_fields_produce_a_private_parse_error(self):
        value = 0
        for _ in range(650):
            value = [value]
        parsed = parse_steps({"op": "start", "unused": value}, secret="fixture only")
        self.assertEqual(parsed[0]["op"], "error")

    def test_20000_random_and_nearly_valid_steps(self):
        rng = random.Random(48563)
        valid = {
            "click": {"x": 30, "y": 900, "times": 2, "button": "left"},
            "double": {"x": 30, "y": 900}, "right": {"x": 30, "y": 900},
            "move": {"x": 30, "y": 900}, "down": {"x": 30, "y": 900}, "up": {"x": 30, "y": 900},
            "drag": {"from": [0, 999], "to": [800, 0], "seconds": .1},
            "scroll": {"x": 50, "y": 100, "amount": -2}, "key": {"keys": "Ctrl+t", "seconds": .1},
            "type": {"text": "Tekst 中文", "rate": 5, "private": False},
            "run": {"command": "printf '%s\\n' Përshëndetje", "wait": 120},
            "open": {"what": "thunar"}, "search": {"words": "desktop help"},
            "read": {"url": "file:///drive/page", "from": 3}, "terminal": {"lines": 5},
            "windows": {}, "window": {"action": "focus", "window": 42},
            "focus": {"window": "browser"}, "close": {"window": 5}, "wait": {"seconds": 120},
            "start": {}, "stop": {}, "restart": {}, "freeze": {}, "restore": {},
            "switch": {"input": "egg"}, "bring": {"path": "world/中文 ' h.ogx", "size": .1,
                                                  "name": "Karrige", "place": [1, 2, 3], "material": "wood"},
            "export": {"name": "Karrige", "path": "world/out.glb"}, "credential": {},
        }
        good = [{"op": op, **fields} for op, fields in valid.items()]
        wrong = [None, False, True, [], {}, [-1, 1e6], {"x": False}, "\0", "\ud800", float("nan"),
                 float("inf"), 10**100, "", " ", "x" * 4500]
        bridge_ops = set(valid) - {"wait", "switch", "bring", "export", "double", "right", "window"}
        for index in range(20_000):
            valid_row = rng.choice(good)
            if index % 4 == 0:
                fields = dict.fromkeys(valid_row, rng.choice(wrong))
                value = fields if index % 8 == 0 else [valid_row, fields]
            elif index % 4 == 1:
                value = {**valid_row, rng.choice(list(valid_row)): rng.choice(wrong)}
            elif index % 4 == 2:
                value = [rng.choice(wrong) for _ in range(rng.randint(0, 10))]
            else:
                value = [rng.choice(good) for _ in range(rng.randint(1, 8))]
            steps = parse_steps(value, secret="fixture-only-sensitive-word")
            self.assertTrue(1 <= len(steps) <= 8)
            json.dumps(steps, allow_nan=False, ensure_ascii=False).encode("utf-8")
            errors = [i for i, step in enumerate(steps) if step["op"] == "error"]
            self.assertIn(errors, ([], [len(steps) - 1]))
            for step in steps:
                if step["op"] in bridge_ops:
                    request({"pc": "leo", **step}, resident=True)


class ProtocolTest(unittest.TestCase):
    def setUp(self):
        TMP.mkdir(parents=True, exist_ok=True)
        folder = tempfile.TemporaryDirectory(prefix="r-commands-", dir=TMP)
        self.addCleanup(folder.cleanup)
        self.pcs = Computers(folder.name, FAKE, probe=lambda: True, backoff=.02)
        self.addCleanup(self.pcs.close)

    def call(self, op, pc="leo", resident=False, **fields):
        return self.pcs.handle({"op": op, "pc": pc, **fields}, resident=resident)

    def test_host_job_works_with_role_and_desk_scoped_tokens(self):
        self.assertTrue(self.call("start")["ok"])
        run = self.call("run", command="slow test", wait=.01)
        self.assertFalse(run["done"])
        self.assertFalse(self.call("job", pc="nia", job=run["job"])["ok"])
        self.assertFalse(self.call("job", job=run["job"], resident=True)["ok"])
        self.assertEqual(wait_for(lambda: (a := self.call("job", job=run["job"])).get("done") and a)["code"], 0)
        self.assertFalse(self.call("job", job=run["job"])["ok"])

    def test_slot_is_reserved_and_released_across_concurrent_runs(self):
        proc = self.pcs.connection = object()
        self.pcs.jobs.update({str(i): ("leo", time.monotonic() + 10, proc, "1:0") for i in range(31)})
        started, release = threading.Event(), threading.Event()

        def bridge_call(*args):
            started.set()
            release.wait(2)
            return {"ok": True, "done": False, "job": "2:0"}, b""

        req = {"op": "run", "pc": "leo", "command": "slow", "wait": 0}
        with patch.object(self.pcs, "_call", side_effect=bridge_call) as mocked, ThreadPoolExecutor(2) as pool:
            a = pool.submit(self.pcs._run, proc, "leo", req)
            self.assertTrue(started.wait(1))
            try:
                b = pool.submit(self.pcs._run, proc, "leo", req)
                self.assertFalse(b.result(timeout=.5)["ok"])
            finally:
                release.set()
            self.assertTrue(a.result()["ok"])
            self.assertEqual(mocked.call_count, 1)
        self.assertEqual(len(self.pcs.jobs), 32)

    def test_job_cannot_reappear_after_restart(self):
        proc = self.pcs.connection = object()

        def restarted(*args):
            self.pcs._new_epoch("leo")
            return {"ok": True, "done": False, "job": "1:0"}, b""

        with patch.object(self.pcs, "_call", side_effect=restarted):
            answer = self.pcs._run(proc, "leo", {"op": "run"})
        self.assertFalse(answer["ok"])
        self.assertFalse(self.pcs.jobs)

    def test_key_hold_and_typing_fit_the_bridge_deadline(self):
        proc = object()
        cases = (({"op": "key", "keys": "a", "seconds": 20}, 20),
                 ({"op": "type", "text": "x" * 4000, "rate": 50}, 80))
        for fields, seconds in cases:
            with self.subTest(op=fields["op"]), patch.object(self.pcs.bridge, "call", return_value=({"ok": True}, b"")) as call:
                req = request({"pc": "leo", **fields})
                self.pcs._call(proc, req)
                self.assertGreater(call.call_args.kwargs["timeout"], seconds)

    def test_context_keeps_credential_on_server_and_hides_before_typing(self):
        secret = "fixture credential only"
        self.assertTrue(self.call("start")["ok"])
        self.assertTrue(self.call("password", text=secret)["ok"])
        for guest in (False, True):
            context = self.call("context", resident=True, guest=guest)
            self.assertNotIn(secret, json.dumps(context))
            self.assertEqual(context.get("hasPassword", False), not guest)
        self.assertEqual(self.call("context")["password"], secret)
        self.assertFalse(self.call("credential", resident=True, guest=True)["ok"])
        self.assertFalse(self.pcs.monitor("leo")["hidden"])
        send = self.pcs._call

        def inspect(proc, req, raw=b""):
            if req["op"] == "type":
                self.assertTrue(self.pcs.monitor("leo")["hidden"])
                self.assertEqual(req.get("text"), secret)
            return send(proc, req, raw)

        with patch.object(self.pcs, "_call", side_effect=inspect):
            answer = self.call("credential", resident=True)
        self.assertTrue(answer["ok"])
        self.assertNotIn(secret, json.dumps(answer))

    def test_file_with_mixed_characters_round_trips(self):
        self.assertTrue(self.call("start")["ok"])
        name = "hapësirë ' 中文\nfund.txt"
        path = "/drive/world/" + name
        encoded = base64.b64encode(b"unmodified content").decode("ascii")
        self.assertTrue(self.call("put", path=path, data=encoded)["ok"])
        self.assertEqual(self.call("get", path=path)["data"], encoded)
        self.assertIn(name, [row["name"] for row in self.call("files", path="/drive/world")["files"]])

    def test_1000_burst_requests_follow_their_own_replies(self):
        bridge = Bridge(FAKE, probe=lambda: True)
        self.addCleanup(bridge.close)
        self.assertTrue(bridge.call({"op": "hello"})[0]["ok"])

        def exchange(index):
            pc = "leo" if index % 2 else "nia"
            row, _ = bridge.call({"op": "cycle", "pc": pc, "delay": .014 if index == 1 else 0})
            return pc, row

        with ThreadPoolExecutor(24) as pool:
            replies = list(pool.map(exchange, range(1000)))
        self.assertTrue(all(row.get("pc") == pc if row["ok"] else "16 requests" in row["why"]
                            for pc, row in replies))
        for pc in ("leo", "nia"):
            own = [row["count"] for target, row in replies if target == pc and row["ok"]]
            self.assertTrue(own)
            self.assertEqual(sorted(own), list(range(1, len(own) + 1)))
        self.assertFalse(bridge.pending)
        self.assertFalse(bridge.deadlines)

    def test_picture_only_for_model_stays_hidden_during_private_input(self):
        self.assertTrue(self.call("start")["ok"])
        self.assertTrue(self.call("context", resident=True)["ok"])
        self.assertTrue(self.call("credential", resident=True)["ok"])
        picture = self.call("shot", resident=True, publicOnly=True)
        self.assertTrue(picture.get("hidden"))
        self.assertNotIn("image", picture)

    def test_status_distinguishes_one_missing_disk_from_the_linux_distribution(self):
        self.assertTrue(self.call("hello")["installed"])
        self.pcs._update("leo", {"state": "off", "installed": False})
        self.pcs._update("nia", {"state": "off", "installed": True})
        hello = self.call("hello")
        self.assertTrue(hello["installed"])
        self.assertIs(hello["pcs"]["leo"]["installed"], False)
        self.assertIs(self.call("context", resident=True)["installed"], False)
        self.assertIs(self.call("context", pc="nia", resident=True)["installed"], True)
        self.assertIs(self.pcs.monitor("leo", 0)["installed"], False)

    def test_shutdown_waits_for_a_slow_bridge_cleanup_after_cancelling_requests(self):
        marker = self.pcs.path.with_name("cleanup-complete")
        program = """
import pathlib, sys, time
sys.stdin.buffer.read()
time.sleep(.75)
pathlib.Path(sys.argv[1]).write_bytes(b'closed')
"""
        bridge = Bridge((sys.executable, "-B", "-c", program, str(marker)), probe=lambda: True)
        self.addCleanup(bridge.close)
        with ThreadPoolExecutor(1) as pool:
            pending = pool.submit(bridge.call, {"op": "run", "pc": "leo"}, b"", 3)
            wait_for(lambda: bool(bridge.pending))
            bridge.close()
            self.assertFalse(pending.result(timeout=1)[0]["ok"])
        self.assertEqual(marker.read_bytes(), b"closed")
        self.assertFalse(bridge.deadlines)


class GuestBridgeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Import the shipped program with placeholders for Linux-only screen dependencies.
        pil, xlib, error, ext = [ModuleType(name) for name in ("PIL", "Xlib", "Xlib.error", "Xlib.ext")]
        pil.Image = xlib.X = xlib.XK = xlib.display = ext.xtest = SimpleNamespace()
        error.XError = RuntimeError
        with patch.dict(sys.modules, {"PIL": pil, "Xlib": xlib, "Xlib.error": error, "Xlib.ext": ext,
                                       "fcntl": ModuleType("fcntl")}):
            loaded = runpy.run_path(str(Path(__file__).resolve().parents[1] / "linux" / "bridge.py"))
        cls.machine = loaded["Machine"]

    def test_run_uses_exact_command_and_returns_native_handle(self):
        machine = object.__new__(self.machine)
        machine.state = "on"
        command = "  printf '%s' 'që 中文'\r\n\n"
        sent = []

        def inside(script, **fields):
            if "data" in fields:
                sent.append(fields["data"])
            return SimpleNamespace(returncode=0, stdout="1\n")

        machine.inside = inside
        machine.tmux = Mock(return_value="bash|9|2")
        machine.do_job = Mock(return_value={"done": False, "code": None, "job": "1:11", "text": ""})
        self.assertEqual(machine.do_run({"command": command}, None)["job"], "1:11")
        self.assertEqual(sent, [command])

    def test_file_listing_preserves_newlines_and_quotes(self):
        machine = object.__new__(self.machine)
        machine.state = "on"
        machine.path = lambda q: q["path"]  # the real bridge normalizes paths on Linux
        name = "hapësirë ' 中文\nfund.txt"

        def inside(script, **fields):
            self.assertNotIn("\0", script)
            stdout = ("f\t13\t23.5\t" + name).encode() + b"\0" if "head -z" in script else (
                "f\t13\t23.5\t" + name + "\n")
            return SimpleNamespace(returncode=0, stdout=stdout, stderr=stdout[:0])

        machine.inside = inside
        self.assertEqual(machine.do_files({"path": "/drive/world"}, None)["files"],
                         [{"name": name, "dir": False, "size": 13, "time": 23}])

    def test_terminal_50mb_capture_transfers_only_a_bounded_tail(self):
        machine = object.__new__(self.machine)
        machine.state = "on"
        machine.tmux = Mock(return_value="20000|25")
        payload = b"z" * 50_000_000 + "\nFundi 中文\n".encode()
        captures = []

        def inside(script, **fields):
            words = shlex.split(script)
            self.assertIn("tail", words)
            limit = int(words[words.index("-c") + 1])
            sent = payload[-limit:]
            captures.append(len(sent))
            return SimpleNamespace(stdout=sent if fields.get("text") is False else sent.decode())

        machine.inside = inside
        result = machine.text(start=0)
        self.assertEqual(len(result), 6000)
        self.assertTrue(result.endswith("Fundi 中文"))
        self.assertEqual(len(captures), 1)
        self.assertLessEqual(captures[0], 24_000)

    def test_numeric_window_id_does_not_select_a_window_title(self):
        machine = object.__new__(self.machine)
        machine.state = "on"
        machine.do_windows = Mock(return_value={"windows": [{"title": "Ticket 42", "program": "test",
                                                             "id": "0xdeadbeef"}]})
        machine.x = Mock()
        machine.do_focus({"window": 42}, None)
        machine.x.assert_called_once_with("wmctrl", "-i", "-a", "0x0000002a")

    def test_zero_line_scroll_does_not_click(self):
        machine = object.__new__(self.machine)
        machine.state = "on"
        machine.hand = Mock()
        machine.do_scroll({"amount": 0, "x": 500, "y": 500}, None)
        machine.hand.assert_not_called()


if __name__ == "__main__":
    unittest.main()
