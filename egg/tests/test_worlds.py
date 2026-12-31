"""Checks for lasting world selection and safe copies."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import shutil
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import archive
import worlds

STATE = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "s", "chat": []}


class WorldsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name) / "data"
        self.settings = self.base / "settings"
        (self.base / "playtests").mkdir(parents=True)
        self.settings.mkdir()

    def tearDown(self):
        self.temp.cleanup()

    def world(self, name="world"):
        path = self.base / "playtests" / name
        path.mkdir()
        raw = b"Kite"
        digest = hashlib.sha256(raw).hexdigest()
        state = {**STATE, "history": [{"id": "h1", "name": "Kite"}], "madeAssets": {digest: {"name": "Kite"}}}
        vault = archive.Vault(path / "vault")
        packed = vault.pack_state(state)
        (path / "egg.json").write_text(json.dumps(packed), encoding="utf-8")
        (path / "made").mkdir()
        (path / "made" / digest).write_bytes(raw)
        archive.Archive(path / "archive").append("Nia", [{"text": "A kite in the garden", "at": 1}])
        return path

    @staticmethod
    def files(folder):
        return {p.relative_to(folder): p.read_bytes() for p in folder.rglob("*") if p.is_file()}

    def test_start_choice_defaults_and_bad_setting(self):
        self.assertEqual(worlds.start_choice(self.settings), "continue")
        path = self.settings / "start.json"
        self.assertEqual(json.loads(path.read_text()), {"start": "continue"})
        path.write_text("broken", encoding="utf-8")
        with patch("builtins.print") as printed:
            self.assertEqual(worlds.start_choice(self.settings), "continue")
        printed.assert_called_once()
        self.assertIn(str(path), printed.call_args.args[0])
        self.assertIn("last world is opened", printed.call_args.args[0])
        self.assertIn("continue", printed.call_args.args[0])
        self.assertEqual(path.read_text(), "broken")

    def test_remember_and_missing_pointer_is_refused(self):
        saved = self.world()
        worlds.remember_world(self.settings, saved)
        self.assertEqual(worlds.last_world(self.settings), saved)
        (self.settings / "last-world.json").write_text('{"world":"gone"}', encoding="utf-8")
        with self.assertRaises(worlds.WorldError):
            worlds.last_world(self.settings)

    def test_safe_copy_and_bounded_history(self):
        saved = self.world()
        for _ in range(6):
            worlds.safe_copy(self.settings, saved)
        kept = worlds.copies(self.settings, saved)
        self.assertEqual(len(kept), 5)
        digest = next((saved / "made").iterdir()).name
        try:
            probe = self.base / "link-probe"
            os.link(kept[0] / "made" / digest, probe)
            probe.unlink()
        except OSError:
            self.skipTest("hard links are unavailable")
        self.assertGreater(kept[0].joinpath("made", digest).stat().st_nlink, 1)
        for copy in kept:
            worlds.verify(copy)

    def test_asset_links_only_between_safe_copies(self):
        saved = self.world()
        first = worlds.safe_copy(self.settings, saved)
        try:
            os.link(first / "egg.json", first / "link-check")
            (first / "link-check").unlink()
        except OSError:
            self.skipTest("hard links are unavailable")
        second = worlds.safe_copy(self.settings, saved)
        digest = next((saved / "made").iterdir()).name
        a, b, own = first / "made" / digest, second / "made" / digest, saved / "made" / digest
        try:
            self.assertEqual(a.stat().st_ino, b.stat().st_ino)
        except OSError:
            self.skipTest("file identity is unavailable")
        self.assertGreaterEqual(a.stat().st_nlink, 2)
        self.assertNotEqual(a.stat().st_ino, own.stat().st_ino)
        own.write_bytes(b"hurt")
        with self.assertRaisesRegex(worlds.WorldError, "Your copy from"):
            worlds.safe_copy(self.settings, saved)
        worlds.verify(first)

    def test_damaged_earlier_asset_does_not_damage_new_copy(self):
        saved = self.world()
        first = worlds.safe_copy(self.settings, saved)
        digest = next((saved / "made").iterdir()).name
        (first / "made" / digest).write_bytes(b"damaged")
        second = worlds.safe_copy(self.settings, saved)
        worlds.verify(second)
        self.assertEqual((second / "made" / digest).read_bytes(), (saved / "made" / digest).read_bytes())

    def test_demo_marker_is_skipped_without_pointer(self):
        older = self.world("older")
        newer = self.world("demo")
        (newer / "demo.txt").write_text("demo", encoding="utf-8")
        self.assertEqual(worlds.last_world(self.settings), older)

    def test_locks_and_claim(self):
        saved = self.world()
        path = worlds._copy_folder(self.settings, saved) / "open.lock"
        lock = worlds.hold(path)
        self.assertIsNotNone(lock)
        self.assertIsNone(worlds.hold(path))
        lock.close()
        again = worlds.hold(path)
        self.assertIsNotNone(again)
        again.close()

        ready = self.base / "ready"
        script = "import sys,time; from pathlib import Path; sys.path.insert(0,sys.argv[1]); import worlds; lock=worlds.hold(sys.argv[2]); Path(sys.argv[3]).write_text('ready'); time.sleep(30)"
        child = subprocess.Popen([sys.executable, "-c", script, str(Path(__file__).resolve().parents[1]), str(path), str(ready)])
        try:
            deadline = time.time() + 5
            while not ready.exists() and time.time() < deadline:
                time.sleep(.02)
            self.assertTrue(ready.exists())
            child.kill()
            child.wait(timeout=5)
            again = worlds.hold(path)
            self.assertIsNotNone(again)
            again.close()
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=5)

    def test_two_processes_make_two_copies_in_order(self):
        saved = self.world()
        raw = b"A" * (20 * 1024 * 1024)
        digest = hashlib.sha256(raw).hexdigest()
        (saved / "made").mkdir(exist_ok=True)
        (saved / "made" / next((saved / "made").iterdir()).name).unlink()
        (saved / "made" / digest).write_bytes(raw)
        state = {**STATE, "history": [{"id": "h1", "name": "Kite"}], "madeAssets": {digest: {"name": "Kite"}}}
        (saved / "egg.json").write_text(json.dumps(archive.Vault(saved / "vault").pack_state(state)), encoding="utf-8")
        script = (
            "import sys,time; from pathlib import Path; sys.path.insert(0,sys.argv[1]); import worlds; "
            "settings,world=Path(sys.argv[2]),Path(sys.argv[3]); "
            "time.sleep(max(0,float(sys.argv[4])-time.time())); lock=worlds.claim(settings,world,18960); "
            "worlds.safe_copy(settings,world); time.sleep(1); lock.close()"
        )
        for _ in range(3):
            before = len(worlds.copies(self.settings, saved))
            start = time.time() + 1
            jobs = [subprocess.Popen([sys.executable, "-c", script, str(Path(__file__).resolve().parents[1]), str(self.settings), str(saved), str(start)]) for _ in range(2)]
            for job in jobs:
                self.assertEqual(job.wait(timeout=30), 0)
            self.assertEqual(len(worlds.copies(self.settings, saved)), min(before + 2, 5))
        lock = worlds.hold(worlds._copy_folder(self.settings, saved) / "open.lock")
        lock.close()
        with patch.object(worlds, "running", return_value=18960):
            self.assertIsNone(worlds.claim(self.settings, saved, 18960))
            with self.assertRaisesRegex(worlds.WorldError, "already open"):
                worlds.claim(self.settings, saved, 18961)
        lock = worlds.hold(worlds._copy_folder(self.settings, saved) / "open.lock")
        with patch.object(worlds, "running", return_value=None):
            with self.assertRaisesRegex(worlds.WorldError, "Wait a moment"):
                worlds.claim(self.settings, saved, 18960, wait=.3)
        lock.close()

    def test_main_window_lock(self):
        first = worlds.main_window(self.settings, "one", wait=0)
        self.assertIsNotNone(first)
        with patch.object(worlds, "running", return_value=18960):
            self.assertIsNone(worlds.main_window(self.settings, "two", wait=0))
        first.close()
        second = worlds.main_window(self.settings, "two", wait=0)
        self.assertIsNotNone(second)
        second.close()

    def test_main_window_waits_for_closing_owner_and_refuses_running_owner(self):
        first = worlds.main_window(self.settings, "one", wait=0)
        import threading
        threading.Thread(target=lambda: (time.sleep(.5), first.close()), daemon=True).start()
        with patch.object(worlds, "running", return_value=None):
            second = worlds.main_window(self.settings, "two", wait=5)
        self.assertIsNotNone(second)
        second.close()
        first = worlds.main_window(self.settings, "one", wait=0)
        with patch.object(worlds, "running", return_value=18960):
            before = time.monotonic()
            self.assertIsNone(worlds.main_window(self.settings, "two", wait=5))
            self.assertLess(time.monotonic() - before, 1)
        first.close()

    def test_bad_world_does_not_change_source_or_copies(self):
        saved = self.world()
        worlds.safe_copy(self.settings, saved)
        before = {p.relative_to(saved): p.read_bytes() for p in saved.rglob("*") if p.is_file()}
        copies_before = [(p, p.read_bytes()) for c in worlds.copies(self.settings, saved) for p in c.rglob("*") if p.is_file()]
        (saved / "egg.json").write_text("{", encoding="utf-8")
        damaged = {p.relative_to(saved): p.read_bytes() for p in saved.rglob("*") if p.is_file()}
        with self.assertRaisesRegex(worlds.WorldError, "Your copy from"):
            worlds.safe_copy(self.settings, saved)
        self.assertEqual(damaged, {p.relative_to(saved): p.read_bytes() for p in saved.rglob("*") if p.is_file()})
        self.assertEqual(copies_before, [(p, p.read_bytes()) for c in worlds.copies(self.settings, saved) for p in c.rglob("*") if p.is_file()])
        self.assertNotEqual(before, damaged)

    def test_damaged_worlds_are_refused_without_touching_anything(self):
        cases = (
            ("egg.json", lambda p: p.write_bytes(p.read_bytes()[:len(p.read_bytes()) // 2]), "The save file is cut off or damaged."),
            ("egg.json", lambda p: p.write_bytes(b""), "The save file is empty."),
            ("vault/creations.jsonl", lambda p: p.unlink(), "A saved creation is missing."),
            ("vault/creations.jsonl", lambda p: p.write_bytes(p.read_bytes()[:len(p.read_bytes()) // 2]), "A saved creation is missing."),
            ("made", lambda p: next(p.iterdir()).unlink(), "A saved creation is missing."),
        )
        for index, (relative, damage, reason) in enumerate(cases):
            with self.subTest(file=relative, reason=reason):
                saved = self.world("world-" + str(index))
                worlds.safe_copy(self.settings, saved)
                damage(saved / relative)
                before = self.files(saved)
                copies_before = {p.relative_to(self.base): p.read_bytes() for c in worlds.copies(self.settings, saved) for p in c.rglob("*") if p.is_file()}
                with self.assertRaisesRegex(worlds.WorldError, "This world could not be opened. Your copy from") as caught:
                    worlds.safe_copy(self.settings, saved)
                self.assertIn(reason, str(caught.exception))
                self.assertEqual(before, self.files(saved))
                self.assertEqual(copies_before, {p.relative_to(self.base): p.read_bytes() for c in worlds.copies(self.settings, saved) for p in c.rglob("*") if p.is_file()})

    def test_safe_copy_repairs_torn_memory_tail_without_changing_world(self):
        saved = self.world()
        first = worlds.safe_copy(self.settings, saved)
        memories = saved / "archive" / "memories.jsonl"
        archive.Archive(saved / "archive").append("Nia", [{"text": "A second memory", "at": 2}])
        memories.write_bytes(memories.read_bytes() + b'{"torn":')
        torn = memories.read_bytes()
        copied = worlds.safe_copy(self.settings, saved)
        self.assertTrue((copied / "archive" / "memories.jsonl").read_bytes().endswith(b"\n"))
        self.assertEqual(memories.read_bytes(), torn)
        self.assertLess((first / "archive" / "memories.jsonl").stat().st_size,
                        (copied / "archive" / "memories.jsonl").stat().st_size)

    def test_damaged_world_without_copy_and_damaged_newest_copy(self):
        saved = self.world()
        (saved / "egg.json").write_text("{", encoding="utf-8")
        with self.assertRaisesRegex(worlds.WorldError, "There is no earlier copy"):
            worlds.safe_copy(self.settings, saved)
        saved = self.world("copies")
        older = worlds.safe_copy(self.settings, saved)
        newer = worlds.safe_copy(self.settings, saved)
        (newer / "egg.json").write_text("{", encoding="utf-8")
        self.assertEqual(worlds.good_copy(self.settings, saved), older)
        (saved / "egg.json").write_text("{", encoding="utf-8")
        with self.assertRaises(worlds.WorldError) as caught:
            worlds.safe_copy(self.settings, saved)
        self.assertIn(str(older), str(caught.exception))
        opened = worlds.from_copy(self.settings, saved)
        self.assertEqual((opened / "egg.json").read_text(encoding="utf-8"), (older / "egg.json").read_text(encoding="utf-8"))

    def test_refusal_when_only_copy_and_world_are_damaged(self):
        saved = self.world()
        only = worlds.safe_copy(self.settings, saved)
        digest = next((only / "made").iterdir()).name
        (only / "made" / digest).write_bytes(b"damaged")
        (saved / "egg.json").write_text("{", encoding="utf-8")
        with self.assertRaisesRegex(worlds.WorldError, "There is no earlier copy"):
            worlds.safe_copy(self.settings, saved)

    def test_append_only_copies_are_independent_and_exclusions_hold(self):
        saved = self.world()
        memories = saved / "archive" / "memories.jsonl"
        old_size = memories.stat().st_size
        first = worlds.safe_copy(self.settings, saved)
        archive.Archive(saved / "archive").append("Nia", [{"text": "A second memory about flying kites", "at": 2}])
        self.assertGreater(memories.stat().st_size, old_size)
        second = worlds.safe_copy(self.settings, saved)
        self.assertEqual((first / "archive" / "memories.jsonl").stat().st_size, old_size)
        self.assertGreater((second / "archive" / "memories.jsonl").stat().st_size, old_size)
        for name in ("window", "engine", "blackbox", "session.json", "linux-image"):
            item = saved / name
            if name.endswith(".json") or name == "blackbox":
                item.write_text("x", encoding="utf-8")
            else:
                item.mkdir()
            copy = worlds.safe_copy(self.settings, saved)
            self.assertFalse((copy / name).exists())

    def test_copy_opens_new_world(self):
        saved = self.world()
        worlds.safe_copy(self.settings, saved)
        opened = worlds.from_copy(self.settings, saved)
        self.assertNotEqual(opened, saved)
        worlds.verify(opened)
        restored = archive.Vault(opened / "vault").restore_state(json.loads((opened / "egg.json").read_text()))
        self.assertEqual(restored["history"], [{"id": "h1", "name": "Kite"}])

    def test_link_is_refused_when_supported(self):
        saved = self.world()
        target = saved / "target"
        target.write_text("x", encoding="utf-8")
        link = saved / "linked"
        try:
            link.symlink_to(target)
        except (OSError, NotImplementedError):
            self.skipTest("links are unavailable")
        with self.assertRaisesRegex(worlds.WorldError, "safe copy could not be made"):
            worlds.safe_copy(self.settings, saved)

    def test_running_uses_local_connect_and_refuses_other_status(self):
        import http.server
        class Handler(http.server.BaseHTTPRequestHandler):
            status = 200
            def do_POST(self):
                self.send_response(self.status)
                self.end_headers()
            def log_message(self, *args):
                pass
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        except PermissionError:
            self.skipTest("loopback sockets are unavailable in this environment")
        import threading
        threading.Thread(target=server.serve_forever, daemon=True).start()
        saved = self.world()
        port = server.server_port
        (saved / "session.json").write_text(json.dumps({"studio": f"http://127.0.0.1:{port}/#key"}), encoding="utf-8")
        self.assertEqual(worlds.running(saved), port)
        Handler.status = 403
        self.assertIsNone(worlds.running(saved))
        server.shutdown()
        server.server_close()


class RoomSettingsTest(unittest.TestCase):
    def test_settings_are_shared_and_remembered_after_save(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            settings = root / "settings"
            settings.mkdir()
            room = None
            try:
                world = root / "world"
                room = server.Room(0, world, 22, 40)
                stream_key = room.stream_key
                room.limit(25, 48)
                room.close_all()
                room.server_close()
                room = server.Room(0, world, 22, 40)
                self.assertEqual(room.stream_key, stream_key)
                self.assertEqual(room.guard.vram, 25)
                self.assertEqual(room.guard.ram, 48)
            finally:
                if room is not None:
                    room.close_all()
                    room.server_close()

    def test_world_stream_and_limits_are_kept_with_empty_settings(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world, settings = root / "world", root / "settings"
            world.mkdir()
            settings.mkdir()
            key = "a" * 32
            (world / "stream.json").write_text(json.dumps({"view": key}), encoding="utf-8")
            (world / "limits.json").write_text(json.dumps({"vram": 25, "ram": 48}), encoding="utf-8")
            room = server.Room(0, world, 22, 40, settings=settings)
            try:
                self.assertEqual(room.stream_key, key)
                self.assertEqual(room.guard.vram, 25)
                self.assertEqual(room.guard.ram, 48)
                self.assertEqual(json.loads((settings / "stream.json").read_text()), {"view": key})
            finally:
                room.close_all()
                room.server_close()

    def test_port_collision_with_stale_session_does_not_open_window(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "session.json").write_text('{"studio":"http://127.0.0.1:18960/#old"}', encoding="utf-8")
            with patch.object(sys, "argv", ["server.py", "--data", str(root), "--no-window"]), \
                    patch.object(server, "Room", side_effect=OSError), \
                    patch.object(server, "running", return_value=None), \
                    patch.object(server, "open_window") as open_window:
                self.assertEqual(server.main(), 1)
            open_window.assert_not_called()

    def test_room_without_settings_uses_world_folder(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            room = server.Room(0, temp, 22, 40)
            try:
                self.assertEqual(room.settings, Path(temp).resolve())
            finally:
                room.close_all()
                room.server_close()


class LauncherTest(unittest.TestCase):
    @staticmethod
    def _fixture(root, server_source):
        source = Path(__file__).resolve().parents[2]
        (root / "egg" / "tests").mkdir(parents=True)
        shutil.copy2(source / "Start Leo and Nia.cmd", root / "Start Leo and Nia.cmd")
        for name in ("worlds.py", "archive.py", "imports.py"):
            shutil.copy2(source / "egg" / name, root / "egg" / name)
        (root / "egg" / "server.py").write_text(server_source, encoding="utf-8")
        saved = root / "egg" / "data" / "playtests" / "saved"
        saved.mkdir(parents=True)
        return saved

    @staticmethod
    def _save(saved, raw=b"Kite"):
        digest = hashlib.sha256(raw).hexdigest()
        state = {**STATE, "history": [{"id": "h1", "name": "Kite"}], "madeAssets": {digest: {"name": "Kite"}}}
        packed = archive.Vault(saved / "vault").pack_state(state)
        (saved / "egg.json").write_text(json.dumps(packed), encoding="utf-8")
        (saved / "made").mkdir(exist_ok=True)
        (saved / "made" / digest).write_bytes(raw)
        archive.Archive(saved / "archive").append("Nia", [{"text": "A kite", "at": 1}])

    def test_launcher_simultaneous_continue_is_serialized(self):
        import subprocess
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            saved = self._fixture(root,
                "import json,pathlib,sys,time\n"
                "a=sys.argv; d=pathlib.Path(a[a.index('--data')+1]); s=pathlib.Path(a[a.index('--settings')+1])\n"
                "(pathlib.Path(__file__).parent/(str(__import__('os').getpid())+'.json')).write_text(json.dumps({'data':str(d)})); time.sleep(1)\n")
            self._save(saved, b"A" * (20 * 1024 * 1024))
            settings = root / "egg" / "data" / "settings"
            settings.mkdir(parents=True)
            (settings / "last-world.json").write_text(json.dumps({"world": "playtests/saved"}), encoding="utf-8")
            launcher = root / "Start Leo and Nia.cmd"
            for _ in range(3):
                jobs = [subprocess.Popen([sys.executable, "-X", "utf8", "-x", str(launcher), "--no-window"], cwd=root,
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, stdin=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) for _ in range(2)]
                results = [job.communicate(timeout=20) for job in jobs]
                self.assertEqual([job.returncode for job in jobs], [0, 0], str(results))
                combined = "\n".join(out + err for out, err in results).lower()
                self.assertNotIn("could not be opened", combined)
                # Per-process stub records are named by pid and removed after each pair.
                records = [json.loads(p.read_text()) for p in (root / "egg").glob("[0-9]*.json")]
                self.assertEqual(len(records), 2)
                self.assertEqual({record["data"] for record in records}, {str(saved)})
                for path in (root / "egg").glob("[0-9]*.json"):
                    path.unlink()

    def test_launcher_model_abbreviation_and_demo_selection(self):
        import subprocess
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            self._fixture(root,
                "import json,os,pathlib,sys; p=pathlib.Path(__file__).parent; "
                "(p/'started').write_text('yes'); (p/(str(os.getpid())+'.json')).write_text(json.dumps(sys.argv))\n")
            launcher = root / "Start Leo and Nia.cmd"
            def run(*args):
                return subprocess.run([sys.executable, "-X", "utf8", "-x", str(launcher), *args], cwd=root,
                    capture_output=True, text=True, stdin=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            refused = run("--mod", "none")
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("Use the full --model option.", refused.stderr)
            self.assertFalse((root / "egg" / "started").exists())
            explicit = root / "explicit"
            explicit.mkdir()
            result = run("--model", "none", "--data", str(explicit), "--no-window")
            self.assertEqual(result.returncode, 0, result.stderr)
            records = list((root / "egg").glob("[0-9]*.json"))
            argv = json.loads(records[0].read_text())
            self.assertEqual(argv[argv.index("--data") + 1], str(explicit))
            self.assertEqual(len(records), 1)
            records[0].unlink()
            settings = root / "egg" / "data" / "settings"
            settings.mkdir(parents=True, exist_ok=True)
            before = {name: (settings / name).read_bytes() if (settings / name).exists() else None
                      for name in ("start.json", "last-world.json")}
            result = run("--model=none", "--no-window")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("The scripted demo gets a world of its own.", result.stdout)
            self.assertEqual(before, {name: (settings / name).read_bytes() if (settings / name).exists() else None
                                      for name in ("start.json", "last-world.json")})

    def test_launcher_round_trip(self):
        import subprocess
        source = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "egg" / "tests").mkdir(parents=True)
            for name in ("Start Leo and Nia.cmd",):
                shutil.copy2(source / name, root / name)
            for name in ("worlds.py", "archive.py", "imports.py"):
                shutil.copy2(source / "egg" / name, root / "egg" / name)
            (root / "egg" / "server.py").write_text(
                "import json, pathlib, sys\n"
                "a=sys.argv; d=pathlib.Path(a[a.index('--data')+1]); s=pathlib.Path(a[a.index('--settings')+1])\n"
                "c=s.parent/'copies'/d.name\n"
                "pathlib.Path(__file__).with_name('argv.json').write_text(json.dumps({'argv':a,'copy':any(c.glob('[0-9]*'))}), encoding='utf-8')\n"
                "pathlib.Path(__file__).with_name('starts.txt').open('a').write('started\\n')\n", encoding="utf-8")
            launcher = root / "Start Leo and Nia.cmd"
            def run(*args):
                result = subprocess.run([sys.executable, "-X", "utf8", "-x", str(launcher), *args],
                                        cwd=root, capture_output=True, text=True, stdin=subprocess.DEVNULL,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                return json.loads((root / "egg" / "argv.json").read_text(encoding="utf-8"))
            def data(args):
                return args["argv"][args["argv"].index("--data") + 1]
            def launch(*args):
                info = run(*args)
                argv = info["argv"]
                self.assertEqual(argv.count("--settings"), 1)
                self.assertEqual(argv[argv.index("--settings") + 1], str(root / "egg" / "data" / "settings"))
                self.assertNotIn("--world", argv)
                return info
            no_saved = launch("--world", "continue", "--port", "0", "--no-window")
            first = launch("--port", "0", "--no-window")
            self.assertNotEqual(data(no_saved), data(first))
            first_world = Path(data(first))
            digest = hashlib.sha256(b"Kite").hexdigest()
            state = {**STATE, "history": [{"id": "h1", "name": "Kite"}], "madeAssets": {digest: {"name": "Kite"}}}
            packed = archive.Vault(first_world / "vault").pack_state(state)
            (first_world / "egg.json").write_text(json.dumps(packed), encoding="utf-8")
            (first_world / "made").mkdir()
            (first_world / "made" / digest).write_bytes(b"Kite")
            archive.Archive(first_world / "archive").append("Nia", [{"text": "A kite", "at": 1}])
            for _ in range(20):
                info = launch("--world", "continue", "--port", "0", "--no-window")
                self.assertEqual(Path(data(info)), first_world)
                self.assertTrue(info["copy"])
            self.assertLessEqual(len(worlds.copies(root / "egg" / "data" / "settings", first_world)), 5)
            continuing = launch("--no-window")
            self.assertEqual(Path(data(continuing)), first_world)
            demo_info = launch("--model", "none", "--no-window")
            demo_a = Path(data(demo_info))
            self.assertIn("--model", demo_info["argv"])
            self.assertEqual(demo_info["argv"][demo_info["argv"].index("--model") + 1], "none")
            demo_b = Path(data(launch("--model=none", "--no-window")))
            self.assertNotEqual(demo_a, first_world)
            self.assertNotEqual(demo_b, first_world)
            explicit_fresh = Path(data(launch("--world", "fresh", "--no-window")))
            self.assertNotIn("egg.json", [p.name for p in explicit_fresh.iterdir()])
            self.assertEqual(json.loads((root / "egg" / "data" / "settings" / "start.json").read_text()), {"start": "continue"})
            explicit = root / "explicit"
            explicit.mkdir()
            self.assertEqual(data(launch("--data", str(explicit), "--no-window")), str(explicit))
            settings = root / "egg" / "data" / "settings"
            (settings / "start.json").write_text('{"start":"continue"}', encoding="utf-8-sig")
            continued = launch("--port", "0", "--no-window")
            self.assertEqual(Path(data(continued)), first_world)
            copied = launch("--world", "copy", "--port", "0", "--no-window")
            copied_world = Path(data(copied))
            self.assertNotEqual(copied_world, first_world)
            copied_state = archive.Vault(copied_world / "vault").restore_state(json.loads((copied_world / "egg.json").read_text(encoding="utf-8")))
            self.assertEqual(copied_state["history"], [{"id": "h1", "name": "Kite"}])
            self.assertTrue((copied_world / "made" / digest).is_file())
            (first_world / "egg.json").write_text("{", encoding="utf-8")
            starts = (root / "egg" / "starts.txt").read_text(encoding="utf-8")
            damaged = subprocess.run([sys.executable, "-X", "utf8", "-x", str(launcher), "--world", "continue", "--no-window"],
                                     cwd=root, capture_output=True, text=True, stdin=subprocess.DEVNULL,
                                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            self.assertEqual(damaged.returncode, 1)
            self.assertIn("This world could not be opened. Your copy from", damaged.stderr)
            self.assertNotIn("Traceback", damaged.stderr)
            self.assertEqual((root / "egg" / "starts.txt").read_text(encoding="utf-8"), starts)
            bad = subprocess.run([sys.executable, "-X", "utf8", "-x", str(launcher), "--data", str(explicit), "--world", "fresh"],
                                 cwd=root, capture_output=True, text=True, stdin=subprocess.DEVNULL,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            self.assertNotEqual(bad.returncode, 0)


class MainReopenTest(unittest.TestCase):
    def test_running_port_reopens_without_room_or_window_when_disabled(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            data = Path(temp)
            (data / "session.json").write_text('{"studio":"http://127.0.0.1:18960/#key"}', encoding="utf-8")
            with patch.object(server, "running", return_value=18960), patch.object(server, "Room") as room, \
                    patch.object(server, "open_window") as window, patch.object(sys, "argv", ["server.py", "--data", str(data), "--no-window"]):
                self.assertEqual(server.main(), 0)
            room.assert_not_called()
            window.assert_not_called()

    def test_main_window_and_demo_remembering_paths(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        import threading
        class FakeRoom:
            remember = server.Room.remember
            def __init__(self, port, data, vram, ram, **kwargs):
                self.data = Path(data).resolve()
                self.settings = Path(kwargs["settings"]).resolve()
                self.save_file = self.data / "egg.json"
                self.save_file.parent.mkdir(parents=True, exist_ok=True)
                if type(self).has_save:
                    self.save_file.write_text("saved", encoding="utf-8")
                self.done = threading.Event()
                self.done.set()
                self.runtime = type("Worker", (), {"start": lambda _self: None})()
                self.guard = type("Worker", (), {"start": lambda _self: None})()
                self.studio_url = "http://127.0.0.1/studio"
                self.computers = type("Computers", (), {"desks": type("Desks", (), {"label": lambda _self: "Linux computers: off."})()})()
                self.live_url = "http://127.0.0.1/live"
                self._remembered = False
                self.shutdown = lambda: None
                self.close_all = lambda: None
            def serve_forever(self):
                return None
        # has a save, is the demo, got the window lock, folder of the window
        cases = ((True, False, True, "settings"), (False, False, True, "settings"), (False, True, True, "settings"),
                 (True, True, True, "settings"), (True, False, False, "world"))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for index, (has_save, demo, takes_lock, expected_folder) in enumerate(cases):
                data, settings = root / f"world{index}", root / f"settings{index}"
                settings.mkdir()
                FakeRoom.has_save = has_save
                opened, named = [], []
                lock = object()

                def open_window(url, folder):
                    opened.append(Path(folder))
                    named.append(json.loads((data / "session.json").read_text(encoding="utf-8"))["window"])

                with patch.object(server, "Room", FakeRoom), \
                        patch.object(server, "running", return_value=None), \
                        patch.object(server, "main_window", return_value=lock if takes_lock else None), \
                        patch.object(server, "open_window", side_effect=open_window), \
                        patch.object(sys, "argv", ["server.py", "--data", str(data), "--settings", str(settings), "--model", "none" if demo else "manual"]):
                    self.assertEqual(server.main(), 0)
                pointer = settings / "last-world.json"
                self.assertEqual(pointer.exists(), has_save and takes_lock and not demo)
                if pointer.exists():
                    self.assertEqual(worlds.last_world(settings), data.resolve())
                self.assertEqual(opened, [settings if expected_folder == "settings" else data])
                self.assertEqual(named, [str(opened[0])])
                self.assertEqual((data / "demo.txt").exists(), demo and not has_save)

    def test_running_session_window_folder_is_reopened(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            data, settings, window_folder = root / "world", root / "settings", root / "chosen-window"
            data.mkdir()
            settings.mkdir()
            (data / "session.json").write_text(json.dumps({"studio": "http://127.0.0.1:18960/#key", "window": str(window_folder)}), encoding="utf-8")
            opened = []
            with patch.object(server, "running", return_value=18960), \
                    patch.object(server, "open_window", side_effect=lambda url, folder: opened.append(Path(folder))), \
                    patch.object(sys, "argv", ["server.py", "--data", str(data), "--settings", str(settings)]):
                self.assertEqual(server.main(), 0)
            self.assertEqual(opened, [window_folder])

    def test_real_room_remembers_on_first_save_only_when_not_already_remembered(self):
        try:
            import server
        except (ImportError, ModuleNotFoundError) as exc:
            self.skipTest("server packages are unavailable: " + str(exc))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            settings = root / "settings"
            settings.mkdir()
            for index, remembered in enumerate((False, True)):
                data = root / f"world{index}"
                room = server.Room(0, data, 22, 40, routed=False, settings=settings)
                try:
                    room._remembered = remembered
                    room.save({"state": STATE, "revision": room.revision})
                    pointer = settings / "last-world.json"
                    self.assertEqual(pointer.exists(), not remembered)
                    pointer.unlink(missing_ok=True)
                finally:
                    room.close_all()
                    room.server_close()


if __name__ == "__main__":
    unittest.main()
