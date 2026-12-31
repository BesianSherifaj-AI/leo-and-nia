"""Stopping and saving when something goes wrong. No socket, no browser, no model."""
import io
import json
from pathlib import Path
import signal
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import blackbox
import runtime
import server
from archive import Vault

STATE = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "s", "chat": [],
         "world": [{"id": "w1", "name": "Bridge"}], "modelLibrary": [], "history": [], "album": [],
         "paint": [], "files": {}, "work": {"shelf": {}}, "grid": {"makes": []}}


class Folder(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name)
        quiet = patch("builtins.print")
        self.notices = quiet.start()
        self.addCleanup(quiet.stop)

    def said(self):
        return " ".join(str(call.args) for call in self.notices.call_args_list)


class Saving(Folder):
    def room(self):
        room = object.__new__(server.Room)
        room.data, room.settings, room.save_file = self.data, self.data, self.data / "egg.json"
        room.vault, room.lock = Vault(self.data / "vault"), threading.Lock()
        room.revision, room.backup_at = 0, float("-inf")
        return room

    def save(self, room, **changes):
        return room.save({"revision": room.revision, "state": {**STATE, **changes}})

    def test_failed_saves_leave_no_unfinished_files_and_keep_the_old_save(self):
        room = self.room()
        self.save(room)
        before = room.save_file.read_bytes()
        for broken in ("fsync", "replace"):
            with patch.object(server.os, broken, side_effect=OSError("disk full")), self.assertRaises(OSError):
                self.save(room, session="new")
            self.assertEqual(list(self.data.glob(".egg-*")), [])
            self.assertEqual(room.save_file.read_bytes(), before)
            self.assertEqual(room.revision, 1)

    def test_a_failed_backup_does_not_stop_the_save(self):
        room = self.room()
        self.save(room)
        def half(source, target):
            Path(target).write_text("{", encoding="utf-8")
            raise OSError("disk full")
        with patch.object(server.shutil, "copy2", side_effect=half):
            self.save(room, session="new")
        self.assertEqual(json.loads(room.save_file.read_bytes())["session"], "new")
        self.assertEqual(list((self.data / "backups").iterdir()), [])
        self.assertIn("backup was not made", self.said())

    def test_the_first_backup_does_not_depend_on_how_long_the_pc_runs(self):
        parts = {name: Mock() for name in ("Voice", "Guard", "Audience", "StageChat", "Runtime", "Computers", "inference")}
        with patch.multiple(server, **parts), patch.object(server.ThreadingHTTPServer, "__init__"), \
                patch.object(server.Room, "server_port", 1, create=True):
            room = server.Room(0, self.data, 22, 40)
        with patch.object(server.time, "monotonic", return_value=60.0):
            self.save(room)
            self.save(room, session="new")
        self.assertEqual(len(list((self.data / "backups").glob("egg-*.json"))), 1)

    def test_backups_keep_the_newest_eight(self):
        folder = self.data / "backups"
        folder.mkdir()
        for day in range(1, 13):
            (folder / f"egg-202001{day:02}-000000.json").write_text("{}")
        (self.data / "egg.json").write_text("{}")
        server.keep_backup(self.data / "egg.json", folder)
        names = sorted(path.name for path in folder.iterdir())
        self.assertEqual(len(names), 8)
        self.assertEqual(names[0], "egg-20200106-000000.json")

    def test_a_full_creations_archive_still_saves_the_whole_world(self):
        room = self.room()
        room.vault.LIMIT = 1
        self.save(room)
        self.save(room, session="new")
        self.assertNotIn("_vault", json.loads(room.save_file.read_bytes()))
        self.assertEqual(self.room().load()["state"], {**STATE, "session": "new"})

    def test_a_save_that_cannot_be_read_just_now_is_never_moved_away(self):
        room = self.room()
        self.save(room)
        read, tries = Path.read_bytes, []
        def busy(path, fails):
            tries.append(path)
            if len(tries) <= fails:
                raise OSError("device busy")
            return read(path)
        with patch.object(server.time, "sleep"):
            with patch.object(Path, "read_bytes", lambda path: busy(path, 2)):
                self.assertEqual(room.load()["state"]["world"], STATE["world"])
            tries.clear()
            with patch.object(Path, "read_bytes", lambda path: busy(path, 99)), self.assertRaises(OSError):
                room.load()
        self.assertTrue(room.save_file.is_file())
        self.assertEqual(list(self.data.glob("unreadable-*")), [])

    def test_a_disk_that_is_away_never_starts_an_empty_world(self):
        room = self.room()
        room.data = self.data / "gone"
        room.save_file = room.data / "egg.json"
        with self.assertRaises(OSError):
            room.load()

    def test_load_clears_unfinished_saves_of_a_power_cut(self):
        room = self.room()
        self.save(room)
        (self.data / ".egg-abc.writing").write_text("{")
        room.load()
        self.assertEqual(list(self.data.glob(".egg-*")), [])

    def post(self, path, size, key):
        handler = object.__new__(server.Handler)
        handler.path, handler.rfile, handler.answers = path, io.BytesIO(b"{}"), []
        handler.server = Mock(origin="http://127.0.0.1:1", host_key="host", stream_key="stream", providers=None)
        handler.server.runtime.worker_key = "engine"
        handler.headers = {"Host": "127.0.0.1:1", "Origin": "http://127.0.0.1:1", "X-Room-Key": key, "Content-Length": str(size)}
        handler.respond = lambda result, code=200, **kw: handler.answers.append(code)
        handler.do_POST()
        return handler

    def test_only_the_engine_may_send_a_large_save(self):
        size = 60_000_000
        big = self.post("/api/save", size, "engine")
        self.assertEqual(big.answers, [200])
        big.server.save.assert_called_once()
        for path, key in (("/api/save", "host"), ("/api/save", "stream"), ("/api/speak", "engine")):
            self.assertEqual(self.post(path, size, key).answers, [403])
        self.assertEqual(self.post("/api/save", 300_000_000, "engine").answers, [403])


class Stopping(Folder):
    def test_the_engine_browser_ignores_ctrl_c(self):
        engine = runtime.Runtime.__new__(runtime.Runtime)
        engine.room = Mock(data=self.data)
        pw = Mock()
        pw.chromium.launch_persistent_context.side_effect = [OSError("busy"), Mock()]
        engine.browser(pw, [])
        for call in pw.chromium.launch_persistent_context.call_args_list:
            self.assertIs(call.kwargs["handle_sigint"], False)

    def test_one_part_that_fails_to_close_does_not_keep_the_others_open(self):
        room = object.__new__(server.Room)
        for name in ("providers", "computers", "guard", "audience", "runtime"):
            setattr(room, name, Mock())
        room.computers.close.side_effect = RuntimeError("stuck")
        room.server_close = Mock()
        with patch.object(server.listen, "close"), patch.object(server.inference, "stop") as stop:
            room.close_all()
        room.runtime.close.assert_called_once()
        stop.assert_called_once()
        room.server_close.assert_called_once()

    def start(self, wait, worker, push=None):
        room = Mock(save_file=self.data / "egg.json", studio_url="studio", live_url="stream")
        room.runtime.worker = worker
        room.done.wait.side_effect = wait
        room.runtime.push.side_effect = push
        with patch.object(sys, "argv", ["server.py", "--no-window", "--data", str(self.data)]), \
                patch.object(server, "Room", return_value=room), patch.object(server, "running", return_value=None), \
                patch.object(server.threading, "Thread"):
            self.assertEqual(server.main(), 0)
        room.close_all.assert_called_once()
        return room

    def test_repeated_ctrl_c_never_breaks_off_a_save(self):
        before = signal.getsignal(signal.SIGINT)
        waits = []
        def wait(seconds):
            waits.append(seconds)
            if len(waits) == 1:
                signal.raise_signal(signal.SIGINT)
            return len(waits) > 4
        # The impatient second press lands while the first one is still being handled.
        pushes = []
        def push(kind):
            pushes.append(kind)
            if len(pushes) < 3:
                signal.raise_signal(signal.SIGINT)
        self.start(wait, object(), push)
        self.assertEqual(pushes, ["quit"] * 3)
        self.assertIn("Saved. Goodnight.", self.said())
        self.assertIs(signal.getsignal(signal.SIGINT), before)

    def test_ctrl_c_during_the_closing_is_harmless(self):
        real = Mock(save_file=self.data / "egg.json", studio_url="studio", live_url="stream")
        real.done.wait.return_value = True
        real.shutdown.side_effect = lambda: signal.raise_signal(signal.SIGINT)
        with patch.object(sys, "argv", ["server.py", "--no-window", "--data", str(self.data)]), \
                patch.object(server, "Room", return_value=real), patch.object(server, "running", return_value=None), \
                patch.object(server.threading, "Thread"):
            self.assertEqual(server.main(), 0)
        real.close_all.assert_called_once()
        self.assertFalse((self.data / "session.json").exists())

    def test_second_ctrl_c_stops_when_no_engine_runs(self):
        room = self.start([KeyboardInterrupt(), KeyboardInterrupt()], None)
        room.runtime.push.assert_called_once_with("quit")
        self.assertIn("as it was last saved", self.said())
        self.assertNotIn("Goodnight", self.said())

    def test_a_locked_file_is_not_reported_as_a_busy_port(self):
        error = PermissionError(13, "denied", str(self.data / "stream.json"))
        with patch.object(sys, "argv", ["server.py", "--no-window", "--data", str(self.data)]), \
                patch.object(server, "Room", side_effect=error), patch.object(server, "running", return_value=None):
            self.assertEqual(server.main(), 1)
        self.assertIn("stream.json", self.said())
        self.assertNotIn("in use by another program", self.said())


class Windows(Folder):
    def test_a_refused_window_ends_its_outbox_thread(self):
        engine = runtime.Runtime.__new__(runtime.Runtime)
        engine.room, engine.lock, engine.closed = Mock(), threading.RLock(), threading.Event()
        engine.worker, engine.windows = None, {Mock(host=True) for _ in range(13)}
        before = set(threading.enumerate())
        engine.window(Mock(), True)
        until = time.monotonic() + 3
        while set(threading.enumerate()) - before and time.monotonic() < until:
            time.sleep(.01)
        self.assertEqual(set(threading.enumerate()) - before, set())


class FlightRecorder(Folder):
    def test_a_locked_old_file_does_not_stop_the_game(self):
        folder = self.data / "blackbox"
        folder.mkdir()
        old = folder / "2020-01-01-00.jsonl.gz"
        old.write_bytes(b"x")
        with patch.object(Path, "unlink", side_effect=PermissionError("open elsewhere")):
            recorder = blackbox.Recorder(self.data)
            self.assertEqual(recorder.add([{"event": "host", "operation": "pause"}]), 1)
        self.assertTrue(old.exists())

    def test_frequent_writes_do_not_read_the_folder_each_time(self):
        recorder = blackbox.Recorder(self.data)
        with patch.object(recorder, "_pack_old") as pack, patch.object(recorder, "_trim") as trim, \
                patch.object(blackbox.time, "monotonic", return_value=100.0) as clock:
            for _ in range(5):
                recorder.add([{"event": "host", "operation": "pause"}])
            self.assertLessEqual(pack.call_count, 2)  # Two only when the hour changes during this test.
            count = trim.call_count
            clock.return_value = 161.0
            recorder.add([{"event": "host", "operation": "pause"}])
            self.assertEqual(trim.call_count, count + 1)


if __name__ == "__main__":
    unittest.main()
