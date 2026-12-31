"""Python repair regressions with an in-memory bridge, no WSL, and no voice models."""
from collections import OrderedDict
from concurrent.futures import Future
from io import BytesIO
import json
import os
from pathlib import Path
import runpy
import shlex
import sys
import tempfile
import threading
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "egg"))
from computers import Computers, desks
from linux import setup


class EndLoop(Exception):
    pass


class LinuxBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pil, xlib, error, ext = [ModuleType(name) for name in ("PIL", "Xlib", "Xlib.error", "Xlib.ext")]
        pil.Image = xlib.X = xlib.XK = xlib.display = ext.xtest = SimpleNamespace()
        error.XError = RuntimeError
        with patch.dict(sys.modules, {"PIL": pil, "Xlib": xlib, "Xlib.error": error, "Xlib.ext": ext,
                                      "fcntl": ModuleType("fcntl")}):
            loaded = runpy.run_path(str(ROOT / "egg/linux/bridge.py"))
        cls.machine, cls.hands, cls.no = (loaded[k] for k in ("Machine", "Hands", "No"))
        cls.scope = cls.machine.work.__globals__

    def setUp(self):
        self.m = object.__new__(self.machine)
        self.m.name, self.m.state, self.m.why, self.m.boot = "leo", "on", "", 1
        self.m.disk, self.m.root = "/disk", "/disk/root"
        self.m.wake, self.m.cut = threading.Event(), threading.Event()
        self.m.info = Mock(return_value={"state": "on"})

    def worker(self, *jobs):
        send = Mock(return_value=True)
        self.m.jobs = SimpleNamespace(get=Mock(side_effect=[*[(q, None) for q in jobs], EndLoop]))
        with patch.dict(self.scope, {"send": send, "log": Mock()}), self.assertRaises(EndLoop):
            self.m.work()
        return [call.args[0] for call in send.call_args_list]

    def test_failed_stop_and_busy_unmount_block_the_change(self):
        self.m.find = Mock(return_value=None)
        for failure in ("stop", "unmount"):
            with self.subTest(failure=failure):
                self.m.state = "on"
                self.m.wipe = Mock()

                def sh(*cmd, **kwargs):
                    if cmd[:2] == ("systemctl", "show"):
                        return SimpleNamespace(stdout="active" if failure == "stop" else "inactive")
                    if cmd == ("systemctl", "stop", "egg-pc-leo"):
                        self.assertTrue(kwargs.get("check", True))
                        raise RuntimeError("stop failed")
                    return SimpleNamespace(returncode=1)

                with patch.dict(self.scope, {"sh": sh}), patch.object(os.path, "ismount", return_value=True), \
                        patch.object(self.scope["time"], "sleep"):
                    rows = self.worker({"id": 1, "op": "restore"})
                self.m.wipe.assert_not_called()
                self.assertEqual(self.m.state, "failed")
                self.assertFalse(rows[-1]["ok"])
                self.assertIn("failed" if failure == "stop" else "still mounted", rows[-1]["why"])

    def test_original_rolls_back_if_a_layer_cannot_be_staged(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            disk = Path(tmp)
            self.m.disk = disk.as_posix()
            for name in ("layers/000", "layers/001", "layers/002", "system", "work"):
                (disk / name).mkdir(parents=True)
            rename = os.rename

            def failed_rename(src, dst):
                if src == self.m.disk + "/layers/002":
                    raise OSError("permission denied")
                return rename(src, dst)

            with patch.object(os, "rename", side_effect=failed_rename), self.assertRaisesRegex(OSError, "permission"):
                self.m.original()
            self.assertEqual(sorted(p.name for p in (disk / "layers").iterdir()), ["000", "001", "002"])
            self.assertTrue((disk / "system").is_dir())
            self.assertFalse(list(disk.glob("old-*")))
            remove = Mock()
            with patch.object(self.scope["threading"], "Thread", return_value=remove):
                self.m.original()
            remove.start.assert_called_once()
            self.assertEqual([p.name for p in (disk / "layers").iterdir()], ["000"])
            self.assertFalse((disk / "system").exists())

    def test_freeze_at_limit_leaves_running_desktop_alone(self):
        self.m.halt = Mock()
        with patch.object(os, "listdir", return_value=[f"{n:03}" for n in range(40)]):
            rows = self.worker({"id": 1, "op": "freeze"})
        self.assertEqual(self.m.state, "on")
        self.m.halt.assert_not_called()
        self.assertFalse(rows[-1]["ok"])

    def test_gone_failure_keeps_dispatching_orders(self):
        self.m.find = Mock(return_value=None)
        self.m.halt = Mock(side_effect=OSError("shutdown failed"))
        self.m.do_settings = Mock(return_value={})
        rows = self.worker({"op": "gone"}, {"id": 7, "op": "settings"})
        self.assertEqual([r.get("id") for r in rows], [None, 7])
        self.assertEqual(rows[0]["state"], "failed")
        self.assertTrue(rows[1]["ok"])

    def test_password_status_checks_the_candidate_without_writing(self):
        self.m.conf = {"hash": "$6$fixture$abc"}
        sh = Mock(side_effect=[SimpleNamespace(stdout="$6$fixture$def\n"), SimpleNamespace(stdout="$6$fixture$abc\n")])
        self.m.save = Mock()
        self.m.password = Mock()
        with patch.dict(self.scope, {"sh": sh}):
            self.assertEqual(self.m.do_password_status({"text": "wrong-fixture"}, None), {"configured": True, "matched": False})
            self.assertEqual(self.m.do_password_status({"text": "right-fixture"}, None), {"configured": True, "matched": True})
        self.assertEqual(sh.call_args.args, ("openssl", "passwd", "-6", "-salt", "fixture", "-stdin"))
        self.m.save.assert_not_called()
        self.m.password.assert_not_called()

    def test_interrupted_typing_reports_the_prefix_once(self):
        hands = object.__new__(self.hands)
        hands.sym, hands.lend = str, Mock(return_value=False)
        hands.keys = {"a", "b"}
        hands.d = SimpleNamespace(sync=Mock())
        hands.tap = Mock(side_effect=lambda _: self.m.cut.set())
        self.m.hand = lambda: hands
        rows = self.worker({"id": 1, "op": "type", "text": "ab"})
        self.assertEqual(rows[-1], {"id": 1, "ok": False, "why": "Typing was interrupted", "interrupted": True, "typed": 1})
        hands.tap.assert_called_once_with("a")
        self.m.cut.clear()
        self.assertIsNone(self.m.do_type({"text": "a"}, None))

    def test_unchanged_screen_retries_failed_capture_and_send(self):
        self.m.fb, self.m.pixels, self.m.stride = b"screen", 0, 1
        self.m.fps, self.m.width, self.m.quality, self.m.serial = 1, 1280, 72, 0
        self.m.grab = Mock(side_effect=[ValueError("lost frame"), (1, 1, b"jpg"), (1, 1, b"jpg")])
        send = Mock(side_effect=[False, True])
        with patch.dict(self.scope, {"send": send}), patch.object(self.scope["time"], "sleep", side_effect=[None, None, None, EndLoop]):
            with self.assertRaises(EndLoop):
                self.m.film()
        self.assertEqual(self.m.grab.call_count, 3)
        self.assertEqual(send.call_count, 2)

    @staticmethod
    def guest_python(command, *, data=None, check=True, **kwargs):
        words = shlex.split(command)
        assert words[:4] == ["exec", "python3", "-I", "-c"]
        output = BytesIO()
        console = SimpleNamespace(buffer=output, write=lambda s: output.write(s.encode()))
        code = 0
        with patch.object(sys, "argv", ["-c", *words[5:]]), patch.object(sys, "stdin", SimpleNamespace(buffer=BytesIO(data or b""))), \
                patch.object(sys, "stdout", console), patch.object(os, "fchmod", create=True), \
                patch.object(os, "O_NONBLOCK", getattr(os, "O_NONBLOCK", 0), create=True):
            try:
                exec(words[4], {})
            except SystemExit as exc:
                code = exc.code
        if code and check:
            raise RuntimeError(f"guest transfer exited {code}")
        return SimpleNamespace(returncode=code, stdout=output.getvalue())

    def test_put_with_a_partial_stream_keeps_the_existing_bytes(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            dest = Path(tmp) / "a ' file.bin"
            dest.write_bytes(b"old")
            self.m.path = lambda q: str(dest)
            self.m.inside = lambda cmd, **kw: self.guest_python(cmd, **{**kw, "data": kw["data"][:3]})
            with self.assertRaisesRegex(RuntimeError, "transfer exited"):
                self.m.do_put({}, b"incomplete")
            self.assertEqual(dest.read_bytes(), b"old")
            self.assertEqual(list(dest.parent.iterdir()), [dest])
            self.m.inside = self.guest_python
            self.assertEqual(self.m.do_put({}, b"new"), {"path": str(dest), "size": 3})
            self.assertEqual(dest.read_bytes(), b"new")

    def test_get_rejects_shrinking_and_growing_files(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            src = Path(tmp) / "file.bin"
            self.m.path = lambda q: str(src)
            self.m.inside = Mock(side_effect=self.guest_python)
            for new in (b"x", b"sixsix"):
                with self.subTest(length=len(new)):
                    src.write_bytes(b"old")
                    original = os.fstat
                    calls = 0

                    def fstat(fd):
                        nonlocal calls
                        row = original(fd)
                        if calls == 0:
                            src.write_bytes(new)
                        calls += 1
                        return row

                    with patch.object(os, "fstat", side_effect=fstat), self.assertRaisesRegex(self.no, "completely"):
                        self.m.do_get({"max": 3}, None)
            self.assertEqual(self.m.inside.call_count, 2)
            self.assertEqual(self.m.do_get({"max": 6}, None), ({"path": str(src), "size": 6}, b"sixsix"))


class Setup(unittest.TestCase):
    def test_running_distribution_is_checked_before_configuration(self):
        with patch.object(setup.shutil, "which", return_value="fixture"), patch.object(setup, "exists", return_value=True), \
                patch.object(setup, "wsl", return_value=(0, "")) as wsl, patch.object(setup, "inside", return_value=(0, "")) as inside:
            with self.assertRaisesRegex(SystemExit, "computers are running"):
                setup.build(ROOT, True)
        inside.assert_called_once_with("pgrep", "-f", "[/]opt/egg/bridge[.]py")
        wsl.assert_called_once_with("--version")

    def test_configuration_write_failure_never_terminates_distribution(self):
        with patch.object(setup.shutil, "which", return_value="fixture"), patch.object(setup, "exists", return_value=True), \
                patch.object(setup, "wsl", return_value=(0, "")) as wsl, \
                patch.object(setup, "inside", side_effect=[(1, ""), (1, ""), (1, "read only")]) as inside:
            with self.assertRaisesRegex(SystemExit, "could not be saved: read only"):
                setup.build(ROOT, True)
        self.assertEqual(inside.call_args.kwargs["data"], setup.CONF.encode())
        wsl.assert_called_once_with("--version")


class Host(unittest.TestCase):
    def test_shared_desktop_credential_and_read_only_context(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            home = Path(tmp)
            make = lambda folder: Computers(folder, desks_of=lambda data: desks(data, home=home, probe=lambda _: True))
            first, second = home / "world-a", home / "world-b"
            for folder, password in ((first, "fixture-A"), (second, "fixture-B")):
                folder.mkdir()
                (folder / "computers.json").write_text(json.dumps({"leo": {"password": password}}), encoding="utf8")
            a = make(first)
            a._call = Mock(return_value=({"ok": True}, b""))
            a._update("leo", {"state": "on"})
            self.assertIsNone(a._context(None, "leo")["password"])
            a._call.assert_called_once_with(None, {"op": "stats", "pc": "leo"})
            self.assertEqual(a._password(None, "leo")["password"], "fixture-A")
            self.assertNotIn("fixture-A", a.path.read_text(encoding="utf8"))
            b = make(second)
            b._call = Mock(return_value=({"ok": True}, b""))
            b._update("leo", {"state": "on"})
            self.assertEqual(a.credential_path, b.credential_path)
            self.assertEqual(b.credential_path, home / "settings" / "computers.json")
            self.assertEqual(b._context(None, "leo")["password"], "fixture-A")
            resident = b._context(None, "leo", resident=True)
            self.assertTrue(resident["hasPassword"])
            self.assertNotIn("password", resident)
            self.assertNotIn("hasPassword", b._context(None, "leo", guest=True, resident=True))
            self.assertEqual([c.args[1]["op"] for c in b._call.call_args_list], ["stats"] * 3)
            self.assertEqual(b._password(None, "leo")["password"], "fixture-A")
            self.assertNotIn("fixture-B", b.path.read_text(encoding="utf8"))

    def test_migration_preserves_the_configured_desktop_password(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            folder = Path(tmp)
            (folder / "computers.json").write_text('{"leo":{"password":"legacy-fixture"}}', encoding="utf8")
            pc = Computers(folder, command=("fixture",))
            pc.password_status = True
            pc._call = Mock(side_effect=[({"ok": True, "configured": True, "matched": False}, b""),
                                         ({"ok": True, "configured": True, "matched": True}, b"")])
            self.assertFalse(pc._password(None, "leo")["ok"])
            self.assertFalse(pc.credential_path.exists())
            self.assertEqual(pc._password(None, "leo"), {"ok": True, "password": "legacy-fixture"})
            self.assertTrue(pc.credential_path.exists())
            self.assertEqual([c.args[1]["op"] for c in pc._call.call_args_list], ["password_status", "password_status"])

    def test_elapsed_seconds_keep_jobs_until_boot_changes(self):
        pc = Computers(ROOT, command=("fixture",))
        for boot in (None, 7):
            row = {"state": "on", **({"boot": boot} if boot is not None else {})}
            pc._update("leo", {**row, "since": 1})
            job = ("leo",)
            pc.jobs["job"] = job
            pc.screens["leo"] = object()
            pc.watching["leo"] = 3
            generation = pc.epoch["leo"]
            pc._update("leo", {**row, "since": 2})
            self.assertIs(pc.jobs["job"], job)
            self.assertIsNotNone(pc.screens["leo"])
            self.assertEqual((pc.epoch["leo"], pc.watching["leo"]), (generation, 3))
        pc._update("leo", {**row, "boot": 8, "since": 1})
        self.assertEqual(pc.epoch["leo"], generation + 1)
        self.assertFalse(pc.jobs)
        pc._update("leo", {**row, "boot": 7, "since": 4})
        self.assertEqual((pc.epoch["leo"], pc.state["leo"]["boot"]), (generation + 1, 8))

    def test_thirteen_second_terminal_reply_and_other_desktop(self):
        pc = Computers(ROOT, command=("fixture",))
        bridge = pc.bridge
        proc = bridge.proc = object()
        frames = []

        class SimulatedFuture(Future):
            def result(self, timeout=None):
                if self.seconds > timeout:
                    raise TimeoutError
                return self.value

        def enqueue(work):
            req, _ = work
            frames.append(req["pc"])
            future = bridge.pending[req["id"]]
            future.seconds = 0
            if req["pc"] == "leo":
                future.seconds = 13
                self.assertEqual(pc._call(proc, {"op": "stats", "pc": "nia"})[0], {"ok": True, "pc": "nia"})
            bridge.pending.pop(req["id"])
            bridge.deadlines.pop(req["id"])
            future.value = {"ok": True, "pc": req["pc"]}, b""

        bridge.queue = SimpleNamespace(put_nowait=enqueue)
        with patch("computers.Future", SimulatedFuture), patch.object(bridge, "_drop", side_effect=AssertionError("bridge dropped")):
            self.assertEqual(pc._call(proc, {"op": "terminal", "pc": "leo"})[0], {"ok": True, "pc": "leo"})
        self.assertEqual(frames, ["leo", "nia"])


class SpeechCache(unittest.TestCase):
    def test_interleaved_identical_speech_counts_the_entry_once(self):
        from tts.engine import Engine
        engine = object.__new__(Engine)
        engine.cache, engine.cache_bytes = OrderedDict(), 0
        engine.config, engine.styles, engine.lexicon, engine.decoder = {}, {}, None, None
        engine.models = {"en": True}
        engine.run = Mock(side_effect=lambda *_: iter(((b"one", {}), (b"two", {}))))
        from tts.plan import plan
        part = plan("Test.", lambda _: "tɛst", fixed="en")[0]
        with patch("tts.engine.plan", return_value=[part]), patch("tts.engine.profile", return_value=((), (), 0)):
            a, b = (engine.legacy("Leo", "test") for _ in range(2))
            self.assertEqual(next(a)[0], next(b)[0])
            self.assertEqual(list(a), list(b))
            self.assertEqual(list(engine.legacy("Leo", "test")), [(b"one", {}, False), (b"two", {}, False)])
        self.assertEqual(engine.cache_bytes, 6)
        self.assertEqual(len(engine.cache), 1)
        self.assertEqual(engine.run.call_count, 2)


if __name__ == "__main__":
    unittest.main()
