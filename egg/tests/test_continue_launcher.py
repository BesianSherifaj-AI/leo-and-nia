"""Exercise the launcher's Python code and server decisions without starting any service."""
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import archive
import server
import worlds

LAUNCHER = HERE.parents[1] / "Start Leo and Nia.cmd"
# As with python -x, skip the first batch line. Preserve line numbers.
PROGRAM = compile("\n" + LAUNCHER.read_text(encoding="utf-8").split("\n", 1)[1], str(LAUNCHER), "exec")


class StopBeforeBind(Exception):
    pass


class ContinueLauncherTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "Leo & Nia [test]"
        base = self.root / "egg" / "data"
        self.settings = base / "settings"
        self.settings.mkdir(parents=True)
        (self.root / "egg" / "server.py").touch()
        self.world = base / "playtests" / "Leo's Hütte [50%] & Nia"
        self.world.mkdir(parents=True)
        self.save = self.world / "egg.json"
        state = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "garden", "chat": []}
        self.save.write_text(json.dumps(state), encoding="utf-8")
        worlds.remember_world(self.settings, self.world)

    def launch(self, *args, active=None, after_handoff=None, load=False, busy=False):
        """Observe Room construction. Only the broken-save case needs the worker's initial load."""
        started = []
        room_class = server.Room

        def room(port, data, *limits, **kwargs):
            self.assertTrue(data.is_relative_to(self.root))
            started.append(data)
            if busy:
                # Stop the real initializer at the HTTP base class, before it creates a socket.
                with patch.object(server.ThreadingHTTPServer, "__init__", side_effect=OSError("port busy")), \
                        patch.object(room_class, "_stream_key", return_value=None), patch.object(server, "Recorder"):
                    return room_class(port, data, *limits, **kwargs)
            if load:
                instance = SimpleNamespace(save_file=data / "egg.json", revision=0,
                                           lock=threading.Lock(), vault=archive.Vault(data / "vault"))
                room_class.load(instance)
            raise StopBeforeBind

        def handoff(path, run_name):
            self.assertEqual(Path(path), self.root / "egg" / "server.py")
            self.assertEqual(run_name, "__main__")
            with patch.object(server, "running", return_value=after_handoff), \
                    patch.object(worlds, "running", return_value=after_handoff):
                server.main()

        launcher = str(self.root / LAUNCHER.name)
        scope = {"__file__": launcher, "__name__": "__main__"}
        with patch.object(sys, "argv", [launcher, "--no-window", *args]), \
                patch.object(sys, "path", sys.path.copy()), patch.object(runpy, "run_path", handoff), \
                patch.object(worlds, "running", return_value=active), patch.object(server, "Room", room), \
                patch.object(server, "open_window"), patch("builtins.print") as output:
            try:
                exec(PROGRAM, scope)
            except (StopBeforeBind, SystemExit):
                pass
            finally:
                self.messages = [" ".join(map(str, call.args)) for call in output.call_args_list]
                if scope.get("world_lock") is not None:
                    scope["world_lock"].close()
        return started

    def test_first_start_names_the_newest_unmarked_world_and_respects_a_selection(self):
        (self.settings / "last-world.json").unlink()
        other = self.world.with_name("Older")
        demo = self.world.with_name("Demo")
        for index, folder in enumerate((other, self.world, demo)):
            folder.mkdir(exist_ok=True)
            save = folder / "egg.json"
            if folder != self.world:
                save.write_bytes(self.save.read_bytes())
            stamp = 1700000000 + index * 10
            os.utime(save, (stamp, stamp))
        (demo / "demo.txt").touch()
        self.assertEqual(self.launch(), [self.world])
        self.assertTrue(any(str(self.world) in message for message in self.messages))
        worlds.remember_world(self.settings, other)
        os.utime(other / "egg.json", (1700000010, 1700000010))
        self.assertEqual(self.launch(), [other])

    def test_explicit_world_already_running_on_another_port(self):
        started = self.launch("--data", str(self.world), "--port", "18961", active=18960, after_handoff=18960)
        self.assertNotIn(self.world, started,
                         "A second port starts another writer for the open world and can overwrite the first game's progress")

    def test_reopen_cannot_turn_into_an_unprotected_start(self):
        # The first game exits between the launcher's probe and server.main's probe.
        started = self.launch(active=18960, after_handoff=None)
        if self.world in started:
            self.assertIsNotNone(worlds.good_copy(self.settings, self.world),
                                 "A second click during shutdown restarts the world without a safe copy")

    def test_explicit_broken_save_is_left_in_place(self):
        self.save.write_bytes(b'{"version":1,')
        self.launch("--data", str(self.world), load=True)
        self.assertTrue(self.save.is_file(),
                        "Opening a broken world by folder moved egg.json away and offered an empty world in its place")
        self.assertEqual(self.save.read_bytes(), b'{"version":1,')

    def test_busy_port_does_not_truncate_live_memories(self):
        log = archive.Archive(self.world / "archive")
        log.append("Leo", [{"text": "I made a green kite.", "at": 1}])
        record = log.path.read_bytes().rstrip(b"\n")
        self.assertEqual(json.loads(record)["owner"], "Leo")
        log.path.write_bytes(record)
        self.launch(busy=True)
        self.assertEqual(log.path.read_bytes(), record,
                         "Start failed on a busy port but still erased Leo's last complete memory from the world")

    def test_refusal_does_not_edit_an_earlier_copy(self):
        archive.Archive(self.world / "archive").append("Nia", [{"text": "I planted a pear tree.", "at": 1}])
        self.assertEqual(self.launch(), [self.world])
        previous = worlds.copies(self.settings, self.world)[0] / "archive" / "memories.jsonl"
        record = previous.read_bytes().rstrip(b"\n")
        self.assertEqual(json.loads(record)["owner"], "Nia")
        previous.write_bytes(record)
        self.save.write_bytes(b"{")
        self.assertEqual(self.launch(), [])
        self.assertEqual(previous.read_bytes(), record,
                         "The refused start erased Nia's last readable memory in the previous safe copy")

    def test_copy_still_usable_when_original_folder_was_renamed(self):
        safe = worlds.safe_copy(self.settings, self.world)
        renamed = self.world.with_name("Renamed")
        self.world.rename(renamed)
        self.assertTrue((safe / "egg.json").is_file())
        started = self.launch("--world", "copy")
        self.assertEqual(len(started), 1,
                         "Start refuses recovery because the original folder is missing, even with a good copy")
        self.assertNotIn(started[0], (self.world, renamed, safe))
        self.assertEqual((started[0] / "egg.json").read_bytes(), (safe / "egg.json").read_bytes())

    def test_remember_retries_after_a_transient_write_error(self):
        other = self.world.with_name("New selection")
        other.mkdir()
        room = SimpleNamespace(data=other, settings=self.settings, _remembered=False)
        room.remember = lambda: server.Room.remember(room)
        room.lock = threading.Lock()
        room.revision = 0
        room.save_file = other / "egg.json"
        room.vault = archive.Vault(other / "vault")
        room.backup_at = float("inf")
        state = json.loads(self.save.read_text(encoding="utf-8"))
        state["session"] = "new"
        with patch.object(server, "remember_world", side_effect=PermissionError("temporarily busy")), \
                patch("builtins.print"):
            server.Room.save(room, {"state": state, "revision": 0})
        server.Room.save(room, {"state": state, "revision": 1})
        self.assertEqual(worlds.last_world(self.settings), other,
                         "After one temporary settings error, even later successful saves leave the icon on the old world")

    def test_active_writer_is_protected_even_without_a_session_response(self):
        # Both starts are still before bind. No session file can warn the second.
        second = []
        def launch(port, room):
            args = ["server.py", "--no-window", "--data", str(self.world), "--port", str(port)]
            with patch.object(sys, "argv", args), patch.object(server, "Room", side_effect=room), \
                 patch.object(server, "running", return_value=None), patch("builtins.print"):
                return server.main()

        def another_writer(*args, **kwargs):
            second.append(True)
            raise OSError()

        def during_first_start(*args, **kwargs):
            launch(18961, another_writer)
            raise OSError()

        launch(18960, during_first_start)
        self.assertFalse(second)
        with self.assertRaises(StopBeforeBind):
            launch(18960, StopBeforeBind)

    def test_interrupt_keeps_room_open_until_quit_is_confirmed(self):
        room = Mock(save_file=self.save, studio_url="studio", live_url="stream")
        room.done.wait.side_effect = [KeyboardInterrupt(), False, True]
        args = ["server.py", "--no-window", "--data", str(self.world)]
        clock = iter(range(0, 10**9, 100))  # The wait is cut in short steps: the 12 s pass between two of them.
        with patch.object(sys, "argv", args), patch.object(server, "Room", return_value=room), \
                patch.object(server, "running", return_value=None), patch("builtins.print") as notices, \
                patch.object(server.threading, "Thread"), patch.object(server.time, "monotonic", lambda: next(clock)):
            self.assertEqual(server.main(), 0)
        room.runtime.push.assert_called_once_with("quit")
        self.assertEqual(room.done.wait.call_count, 3)
        self.assertIn("still open", " ".join(str(c.args) for c in notices.call_args_list))

    def test_only_the_unacknowledged_save_can_recover_its_own_revision(self):
        room = SimpleNamespace(lock=threading.Lock(), data=self.world, save_file=self.save,
                               revision=0, vault=archive.Vault(self.world / "vault"),
                               backup_at=float("inf"), remember=lambda: None)
        state = json.loads(self.save.read_text())
        first = dict(state=state, revision=0, writeId="first")
        server.Room.save(room, first)
        with self.assertRaises(server.SaveConflict):
            server.Room.save(room, dict(first, writeId="other"))
        latest = dict(state, session="changed")
        retry = server.Room.save(room, dict(first, state=latest))
        self.assertEqual(retry, {"revision": 1, "duplicate": True, "writeId": "first"})
        self.assertEqual(json.loads(self.save.read_text()), state)
        server.Room.save(room, dict(state=latest, revision=1, writeId="second"))
        self.assertEqual(json.loads(self.save.read_text()), latest)
        with self.assertRaises(server.SaveConflict):
            server.Room.save(room, first)


if __name__ == "__main__":
    unittest.main()
