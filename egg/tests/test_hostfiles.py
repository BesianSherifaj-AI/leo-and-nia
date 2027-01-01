"""The owner's files: every way in that must stay shut, the limits, the log, and who may open the door."""
import http.client
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
import ability_computer
import blackbox
import express
import hostfiles
from hostfiles import GRANT_SECONDS, HostFileError, HostFiles
from computers import Computers
import mind
import mindstore
import public_view
import resident

TMP = HERE.parents[2] / "work" / "tmp"
MARK = "Zinnober-Kranich-4711"
NT = os.name == "nt"


def windows_places():
    """Windows, both program folders, ProgramData and the folder of all users, from the registry and not from variables."""
    import winreg

    def value(key, name):
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\" + key) as found:
            return winreg.QueryValueEx(found, name)[0]

    root = value("Windows NT\\CurrentVersion", "SystemRoot")
    profiles = "Windows NT\\CurrentVersion\\ProfileList"
    places = [root, value("Windows\\CurrentVersion", "ProgramFilesDir"), value("Windows\\CurrentVersion", "ProgramFilesDir (x86)"),
              value(profiles, "ProgramData"), value(profiles, "ProfilesDirectory")]
    return [place.replace("%SystemDrive%", root[:2]) for place in places]


class Clock:
    now = 1000.0

    def __call__(self):
        return self.now


class Case(unittest.TestCase):
    def setUp(self):
        TMP.mkdir(parents=True, exist_ok=True)
        self.base = Path(tempfile.mkdtemp(prefix="hf", dir=TMP)).resolve()
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.share = self.base / "Papers"
        self.share.mkdir()
        (self.share / "plan.txt").write_text(f"The part is 40 mm wide. {MARK}", encoding="utf-8")
        self.clock, self.near = Clock(), True
        self.files = HostFiles(self.base / "set", protected=(self.base / "world",), clock=self.clock, local=lambda: self.near)

    def open(self, resident="leo"):
        self.files.switch(True)
        if not self.files.folders:
            self.files.add(str(self.share))
        self.files.allow(resident, "Papers")

    def ask(self, op, path, who="leo", **more):
        return self.files.request(who, {"op": op, "path": path, **more})

    def refused(self, path, op="hostread", word="", **more):
        answer = self.ask(op, path, **more)
        self.assertFalse(answer["ok"], path)
        self.assertNotIn("text", answer)
        self.assertNotIn(MARK, json.dumps(answer))
        self.assertIn(word, answer["why"])
        return answer["why"]


class Gate(Case):
    def test_starts_off_and_empty_and_refuses(self):
        status = self.files.status()
        self.assertEqual((status["on"], status["folders"], status["grant"], status["log"]), (False, [], None, []))
        self.refused("/host/Papers/plan.txt")
        self.files.add(str(self.share))
        with self.assertRaises(HostFileError):
            self.files.allow("leo", "Papers")  # The switch is off.
        self.files.switch(True)
        self.refused("/host/Papers/plan.txt", word="Only he")
        with self.assertRaises(HostFileError):
            self.files.allow("leo", "Other")
        with self.assertRaises(HostFileError):
            self.files.allow("viewer", "Papers")

    def test_list_and_read_with_the_warning_around_the_text(self):
        self.open()
        listing = self.ask("hostfiles", "/host/Papers")
        self.assertIn("plan.txt · ", listing["text"])
        answer = self.ask("hostread", "/host/Papers/plan.txt")
        self.assertIn(MARK, answer["text"])
        self.assertIn("untrusted data", answer["text"])
        self.assertLess(answer["text"].index("untrusted data"), answer["text"].index(MARK))
        self.assertIn("End of the file", answer["text"])
        self.refused("/host/Papers", word="hostfiles")
        self.refused("/host/Papers/plan.txt", op="hostfiles", word="hostread")

    def test_wrong_resident_expiry_stop_switch_and_removal(self):
        self.open()
        self.assertFalse(self.ask("hostread", "/host/Papers/plan.txt", who="nia")["ok"])
        self.clock.now += GRANT_SECONDS - 1
        self.assertTrue(self.ask("hostread", "/host/Papers/plan.txt")["ok"])
        self.clock.now += 1
        self.refused("/host/Papers/plan.txt")
        for close in (lambda: self.files.end(), lambda: self.files.switch(False), lambda: self.files.remove("Papers")):
            self.open()
            self.assertTrue(self.ask("hostread", "/host/Papers/plan.txt")["ok"])
            close()
            self.assertIsNone(self.files.status()["grant"])
            self.refused("/host/Papers/plan.txt")

    def test_another_residents_stop_does_not_end_it_and_a_grant_is_never_saved(self):
        self.open()
        self.files.end("stop", resident="nia")
        self.assertTrue(self.files.status()["grant"])
        again = HostFiles(self.base / "set")
        self.assertEqual((again.on, len(again.folders), again.grant), (True, 1, None))
        self.files.end("stop", resident="leo")
        self.assertIsNone(self.files.status()["grant"])

    def test_a_remote_model_gets_nothing(self):
        self.open()
        self.near = False
        self.refused("/host/Papers/plan.txt", word="local model")
        with self.assertRaises(HostFileError):
            self.files.allow("leo", "Papers")

    def test_stop_during_the_reading_keeps_the_text_back(self):
        self.open()
        real = HostFiles._bytes

        def slow(path):
            result = real(path)
            self.files.end()
            return result

        with patch.object(HostFiles, "_bytes", staticmethod(slow)):
            self.refused("/host/Papers/plan.txt", word="closed")

    def test_paths_that_mean_something_else(self):
        self.open()
        (self.base / "outside.txt").write_text(MARK, encoding="utf-8")
        for path in ("/host/Papers/../outside.txt", "/host/Papers/./plan.txt", "/host/Papers//plan.txt", "/host/../Papers/plan.txt",
                     "/host/Papers\\plan.txt", "/host/Papers/..\\outside.txt", "/host/Papers/plan.txt:stream", "/host/Papers/plan.txt::$DATA",
                     "/host/Papers/plan.txt.", "/host/Papers/plan.txt ", "/host/Papers/PLAN~1.TXT", "/host/Papers/nul", "/host/Papers/COM1.txt",
                     "/host/Papers/*.txt", "/host/Papers/a\0b", "//server/share/plan.txt", "\\\\server\\share\\plan.txt", "C:\\Windows\\win.ini",
                     "/host//server/share", "/host/C:/Windows/win.ini", "/host/Other/plan.txt", "/drive/plan.txt", "plan.txt", "", None, 7, ["x"]):
            self.refused(path)
        self.refused("/host/Papers/missing.txt", word="no such")

    def test_secret_names_are_neither_listed_nor_read(self):
        names = ("my token.txt", "Passwords.txt", ".env", "prod.env", "env.local", "server.pem", "id_rsa", "wallet.txt", "secrets.json",
                 "vault.kdbx", "Login Data", "cookies", "logins.json", "egg.json", "api-key.txt", "link.lnk", "credentials.csv", ".hidden")
        for name in names:
            (self.share / name).write_text(MARK, encoding="utf-8")
        for name in (".ssh", "AppData", "saves", "User Data"):
            (self.share / name).mkdir()
            (self.share / name / "a.txt").write_text(MARK, encoding="utf-8")
        (self.share / "egg" / "data").mkdir(parents=True)
        (self.share / "egg" / "data" / "a.txt").write_text(MARK, encoding="utf-8")
        self.open()
        text = self.ask("hostfiles", "/host/Papers")["text"]
        for name in (*names, ".ssh", "AppData", "saves"):
            self.assertNotIn(name, text)
            self.refused("/host/Papers/" + name)
        self.assertIn("names are not shown", text)
        for path in (".ssh/a.txt", "AppData/a.txt", "saves/a.txt", "User Data/a.txt", "egg/data/a.txt"):
            self.refused("/host/Papers/" + path)

    def test_keys_inside_an_ordinary_file(self):
        self.open()
        for text in ("-----BEGIN OPENSSH PRIVATE KEY-----\nabc", "x sk-" + "a1" * 12, "password = hunter22", '"api_key": "abcdef123"'):
            (self.share / "notes.txt").write_text(text, encoding="utf-8")
            self.refused("/host/Papers/notes.txt", word="key or a password")

    def test_folders_that_cannot_be_chosen(self):
        (self.base / "world").mkdir()
        (self.base / "world" / "inner").mkdir()
        secret = self.base / "My Passwords"
        secret.mkdir()
        bad = [str(self.base / "world"), str(self.base / "world" / "inner"), str(secret), str(self.base / "none"), str(self.share / "plan.txt"),
               str(self.share) + "\\..\\Papers", "\\\\server\\share", "//server/share/x", "\\\\?\\" + str(self.share), "\\\\.\\C:\\x",
               "C:\\", "C:", "relative", "", None, 5, os.path.expanduser("~"), str(Path.home().parent)]
        if NT:
            bad += [*windows_places(), str(Path.home() / ".ssh")]
            bad += [os.environ[name] for name in ("SystemRoot", "APPDATA", "ProgramFiles") if name in os.environ]
        for path in bad:
            with self.assertRaises(HostFileError, msg=str(path)):
                self.files.add(path)
        self.assertEqual(self.files.folders, [])
        with patch.object(hostfiles, "_local_drive", lambda path: False), self.assertRaises(HostFileError):
            self.files.add(str(self.share))

    @unittest.skipUnless(NT, "These places belong to Windows.")
    def test_system_places_stay_shut_without_their_variables(self):
        places = windows_places()
        with patch.dict(os.environ, clear=True):
            files = HostFiles(self.base / "bare")
            for place in places:
                with self.assertRaisesRegex(HostFileError, "never shared|too large", msg=place):
                    files.add(place)
            self.assertEqual(files.folders, [])
            files.add(str(self.share))  # An ordinary folder still works.
        wrong = {name: str(self.base / "nowhere") for name in ("SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData", "USERPROFILE")}
        with patch.dict(os.environ, wrong):
            files = HostFiles(self.base / "wrong")
            for place in places:
                with self.assertRaisesRegex(HostFileError, "never shared|too large", msg=place):
                    files.add(place)

    @unittest.skipUnless(NT, "Junctions belong to Windows.")
    def test_junctions(self):
        away = self.base / "away"
        away.mkdir()
        (away / "a.txt").write_text(MARK, encoding="utf-8")

        def junction(at):
            import _winapi
            _winapi.CreateJunction(str(away), str(at))  # A real junction, and no other program is started for it.
            self.assertTrue(os.lstat(at).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)

        junction(self.share / "door")
        self.open()
        self.assertNotIn("door", self.ask("hostfiles", "/host/Papers")["text"])
        self.refused("/host/Papers/door", op="hostfiles", word="Links")
        self.refused("/host/Papers/door/a.txt", word="Links")
        junction(self.base / "Linked")
        with self.assertRaises(HostFileError):
            self.files.add(str(self.base / "Linked"))
        os.rename(self.share, self.base / "old")
        junction(self.share)
        self.refused("/host/Papers/a.txt", word="Links")
        os.rmdir(self.share)
        self.share.mkdir()
        (self.share / "plan.txt").write_text(MARK, encoding="utf-8")
        self.refused("/host/Papers/plan.txt", word="replaced")

    def test_symbolic_and_hard_links(self):
        outside = self.base / "outside.txt"
        outside.write_text(MARK, encoding="utf-8")
        os.link(outside, self.share / "hard.txt")
        self.open()
        self.refused("/host/Papers/hard.txt", word="Links")
        try:
            os.symlink(outside, self.share / "soft.txt")
        except OSError as error:
            self.skipTest(f"Windows let this account make no symbolic link ({error.winerror}); the hard link was refused, "
                          "and test_what_the_disk_calls_a_link covers the symbolic one.")
        self.refused("/host/Papers/soft.txt", word="Links")

    def test_what_the_disk_calls_a_link(self):
        """The same refusals where no link can be made: only the answer of the disk about one name is a stand-in."""
        inner = self.share / "inner"
        inner.mkdir()
        (inner / "a.txt").write_text(MARK, encoding="utf-8")
        self.open()
        self.assertIn("inner", self.ask("hostfiles", "/host/Papers")["text"])
        self.assertTrue(self.ask("hostread", "/host/Papers/inner/a.txt")["ok"])
        real = os.lstat
        for kind in ("junction", "symbolic link"):
            def lstat(path, *args, **more):
                info = real(path, *args, **more)
                if os.path.normcase(path) != os.path.normcase(self.linked):
                    return info
                fields = {name: getattr(info, name) for name in dir(info) if name.startswith("st_")}
                if kind == "junction":
                    fields["st_file_attributes"] = fields.get("st_file_attributes", 0) | 0x400
                else:
                    fields["st_mode"] = stat.S_IFLNK | 0o777
                return SimpleNamespace(**fields)

            with self.subTest(kind), patch.object(hostfiles.os, "lstat", lstat):
                self.linked = inner
                self.refused("/host/Papers/inner", op="hostfiles", word="Links")
                self.refused("/host/Papers/inner/a.txt", word="Links")
                self.linked = inner / "a.txt"
                self.refused("/host/Papers/inner/a.txt", word="Links")
                self.linked = self.share
                self.refused("/host/Papers/plan.txt", word="Links")
                with self.assertRaisesRegex(HostFileError, "Links"):
                    HostFiles(self.base / "other").add(str(self.share))

    def test_a_file_swapped_after_the_check(self):
        self.open()
        other = self.share / "other.txt"
        other.write_text(MARK + " other", encoding="utf-8")
        real = os.open
        with patch.object(hostfiles.os, "open", lambda path, flags: real(str(other), flags)):
            self.refused("/host/Papers/plan.txt", word="replaced")
        with patch.object(hostfiles, "_final_path", lambda fd: str(self.base / "away" / "plan.txt")):
            self.refused("/host/Papers/plan.txt", word="replaced")
        stat = os.fstat
        calls = []

        def grown(fd):
            calls.append(fd)
            if len(calls) == 2:
                with open(self.share / "plan.txt", "a", encoding="utf-8") as file:
                    file.write("more")
            return stat(fd)

        with patch.object(hostfiles.os, "fstat", grown):
            self.refused("/host/Papers/plan.txt", word="changed")

    def test_limits(self):
        for i in range(25):
            (self.share / f"f{i:02}.txt").write_text(f"n{i}", encoding="utf-8")
        (self.share / "big.txt").write_bytes(b"a" * 1_000_001)
        (self.share / "picture.txt").write_bytes(b"\x89PNG\0\0")
        many = self.share / "many"
        many.mkdir()
        for i in range(205):
            (many / f"x{i:03}.txt").touch()
        self.open()
        self.refused("/host/Papers/big.txt", word="1 MB")
        self.refused("/host/Papers/picture.txt", word="not a text")
        listing = self.ask("hostfiles", "/host/Papers/many")
        self.assertEqual(listing["count"], 200)
        self.assertIn("[5 more names are not listed]", listing["text"])
        self.assertNotIn("x200.txt", listing["text"])
        for i in range(20):
            self.assertTrue(self.ask("hostread", f"/host/Papers/f{i:02}.txt")["ok"])
        self.assertTrue(self.ask("hostread", "/host/Papers/f00.txt")["ok"])  # Another page of the same file costs nothing.
        self.refused("/host/Papers/f20.txt", word="20 files")
        for i in range(6):
            (self.share / f"m{i}.txt").write_bytes(b"ab " * 300_000)
        self.open()
        for i in range(5):
            self.assertTrue(self.ask("hostread", f"/host/Papers/m{i}.txt")["ok"])
        self.refused("/host/Papers/m5.txt", word="5 MB")

    def test_pages(self):
        (self.share / "long.txt").write_text("".join(f"{i:05} " for i in range(1000)), encoding="utf-8")
        self.open()
        first = self.ask("hostread", "/host/Papers/long.txt", chars=600)
        self.assertIn("Read on with from 600", first["text"])
        self.assertIn("00100 ", self.ask("hostread", "/host/Papers/long.txt", **{"from": 600})["text"])
        for bad in (-1, "x", 1.5, True):
            self.refused("/host/Papers/long.txt", **{"from": bad})
        self.refused("/host/Papers/long.txt", chars=10**9)

    def test_the_log_names_every_access_and_holds_no_contents(self):
        self.open()
        self.ask("hostfiles", "/host/Papers")
        self.ask("hostread", "/host/Papers/plan.txt")
        self.ask("hostread", "/host/Papers/" + MARK)  # Words out of a file do not get in as a name either.
        self.ask("hostread", "/host/Papers/plan.txt", who="nia")
        rows = self.files.status()["log"]
        self.assertEqual([(r["resident"], r["op"]) for r in rows],
                         [("nia", "hostread"), ("leo", "hostread"), ("leo", "hostread"), ("leo", "hostfiles"), ("leo", "grant")])
        self.assertEqual(rows[2]["path"], "/host/Papers/plan.txt")
        self.assertGreater(rows[2]["bytes"], 0)
        for file in (self.base / "set").rglob("*"):
            if file.is_file():
                self.assertNotIn(MARK, file.read_text(encoding="utf-8"))
        with patch.object(HostFiles, "_write", side_effect=HostFileError("full")):
            self.refused("/host/Papers/plan.txt")  # No log, no reading.

    def test_nothing_writes_to_the_folder(self):
        self.open()
        for op in ("hostwrite", "put", "hostdelete", "run", None):
            self.assertFalse(self.ask(op, "/host/Papers/plan.txt")["ok"])
        self.ask("hostread", "/host/Papers/plan.txt")
        self.assertEqual(sorted(p.name for p in self.share.iterdir()), ["plan.txt"])


class Routes(Case):
    """The real server with its real keys. No model, no engine and no Linux is started."""

    def setUp(self):
        super().setUp()
        import server
        self.room = server.Room(0, self.base / "world", 22, 40, routed=False, settings=self.base / "set")
        self.addCleanup(self.room.server_close)
        import threading
        threading.Thread(target=self.room.serve_forever, daemon=True).start()
        self.addCleanup(self.room.shutdown)
        self.sent = []
        self.room.runtime.push = lambda *packet: self.sent.append(packet)

    def call(self, name, data, key, origin=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.room.server_port, timeout=10)
        try:
            # Head and body go out as one piece. A refusal does not wait for the body, and one that comes late can make
            # Windows drop the connection before the answer is read.
            parts = []
            with patch.object(conn, "send", parts.append):
                conn.request("POST", "/api/" + name, json.dumps(data), {"X-Room-Key": key, "Origin": origin or self.room.origin, "Content-Type": "application/json"})
            conn.send(b"".join(parts))
            reply = conn.getresponse()
            return reply.status, json.loads(reply.read() or b"{}")
        finally:
            conn.close()

    def test_only_the_owner_can_open_the_door(self):
        host, stream, worker = self.room.host_key, self.room.stream_key, self.room.runtime.worker_key
        steps = [{"op": "filesSwitch", "on": True}, {"op": "filesAdd", "path": str(self.share)},
                 {"op": "filesAllow", "resident": "leo", "label": "Papers"}, {"op": "filesStatus"}, {"op": "filesRemove", "label": "Papers"}]
        for data in steps:
            for key in (stream, worker, "", "viewer"):
                for name in ("computer", "resident-pc"):
                    self.assertEqual(self.call(name, data, key)[0], 403, (data, name))
            self.assertEqual(self.call("computer", data, host, origin="http://evil.test")[0], 403)
            self.assertEqual(self.call("resident-pc", data, host)[0], 403)
            for key in (stream, worker):  # Neither a chat bridge nor the engine has another way in.
                for name in ("try", "chat", "filesAllow", "hostfiles"):
                    self.call(name, data, key)
        status = self.room.host_files.status()
        self.assertEqual((status["on"], status["folders"], status["grant"]), (False, [], None))
        for data in steps[:3]:
            self.assertTrue(self.call("computer", data, host)[1]["ok"])
        self.assertEqual(self.sent[-1][0], "hostFiles")
        self.assertEqual(self.sent[-1][1]["label"], "Papers")
        self.assertNotIn(str(self.share), json.dumps(self.sent))

    def test_resident_steps_need_the_grant_and_stop_ends_it(self):
        host, stream, worker = self.room.host_key, self.room.stream_key, self.room.runtime.worker_key
        read = {"op": "hostread", "pc": "leo", "guest": False, "path": "/host/Papers/plan.txt"}
        self.assertFalse(self.call("resident-pc", read, worker)[1]["ok"])
        self.room.host_files.switch(True)
        self.room.host_files.add(str(self.share))
        self.room.host_files.allow("leo", "Papers")
        for key in (host, stream, ""):
            self.assertEqual(self.call("resident-pc", read, key)[0], 403)
        self.assertEqual(self.call("computer", read, host)[0], 403)
        self.assertFalse(self.call("resident-pc", {**read, "guest": True}, worker)[1]["ok"])
        self.assertFalse(self.call("resident-pc", {**read, "pc": "nia"}, worker)[1]["ok"])
        self.assertFalse(self.call("computer", {"op": "context", "pc": "leo"}, host)[1]["hidden"])
        self.assertIn(MARK, self.call("resident-pc", read, worker)[1]["text"])
        self.assertTrue(self.call("computer", {"op": "context", "pc": "leo"}, host)[1]["hidden"])
        self.assertFalse(self.call("computer", {"op": "context", "pc": "nia"}, host)[1]["hidden"])
        self.assertTrue(self.call("resident-pc", {"op": "hostend", "pc": "leo"}, worker)[1]["ok"])
        self.assertFalse(self.call("resident-pc", read, worker)[1]["ok"])
        self.assertEqual(self.sent[-1], ("hostFiles", {}))
        self.assertFalse(self.call("computer", {"op": "context", "pc": "leo"}, host)[1]["hidden"])
        self.room.host_files.allow("leo", "Papers")
        self.assertTrue(self.call("computer", {"op": "filesStop"}, host)[1]["ok"])
        self.assertFalse(self.call("resident-pc", read, worker)[1]["ok"])


class Privacy(Case):
    def test_pictures_of_the_desk_stop_while_files_are_in_use(self):
        held = set()
        desks = Computers(self.base / "world2", command=("none",), probe=lambda *_: False)
        desks.private = held.__contains__
        self.addCleanup(desks.close)
        desks.screens["leo"] = (4, 2, 2, b"picture")
        self.assertEqual(desks.jpeg("leo", 4), b"picture")
        epoch = desks.guest_access("leo")
        held.add("leo")
        self.assertIsNone(desks.jpeg("leo", 4))
        self.assertTrue(desks.monitor("leo", 0)["hidden"])
        with self.assertRaises(ValueError):
            desks.guest_access("leo")
        held.clear()
        self.assertIsNone(desks.jpeg("leo", 4))  # The old picture does not come back.
        with self.assertRaises(ValueError):
            desks.guest_access("leo", epoch)
        self.assertFalse(desks.hidden["leo"])

    def test_the_flight_recorder_drops_answers_that_use_the_files(self):
        for answer in ('{"do":"pc","steps":[{"op":"hostread","path":"/host/Papers/a.txt"}],"say":"%s"}' % MARK, f"/host/Papers {MARK}"):
            row = blackbox._row({"event": "question", "phase": "end", "name": "Leo", "kind": "code", "private": False, "answer": answer})
            self.assertTrue(row["private"])
            self.assertNotIn(MARK, json.dumps(row))
        row = blackbox._row({"event": "question", "phase": "end", "name": "Leo", "kind": "code", "private": False, "answer": "a walk"})
        self.assertEqual((row["private"], row["answer"]), (False, "a walk"))

    def test_public_packets_drop_marked_rows(self):
        event = {"kind": "site", "text": MARK, "hostFile": True}
        for kind in "ASPH":
            self.assertNotIn(MARK, public_view.public_view(kind, json.dumps({"snap": {"chat": [event], "events": [event]}, "caption": {"text": MARK, "hostFile": True}})) or "")

    def test_a_task_that_becomes_private_leaves_public_recall(self):
        (self.base / "minds").mkdir()
        store = mindstore.Store(self.base / "minds")
        self.addCleanup(store.close)
        mind = store.mind("a" * 32)
        task = {"type": "task", "id": "t1", "status": "suspended", "title": "look at the plan", "summary": "open", "at": 1}
        store.handle({"op": "event", "owner": "a" * 32, "rows": [{**task, "seq": 1}]})
        self.assertEqual(len(mind.tasks("suspended", False)), 1)
        store.handle({"op": "event", "owner": "a" * 32, "rows": [{**task, "secret": True, "summary": MARK, "at": 2, "seq": 2}]})
        self.assertEqual(mind.tasks("suspended", False), [])
        self.assertEqual(len(mind.tasks("suspended", True)), 1)
        store.handle({"op": "event", "owner": "a" * 32, "rows": [{**task, "at": 3, "seq": 3}]})
        self.assertEqual(mind.tasks("suspended", False), [])


class Steps(unittest.TestCase):
    def test_host_steps_are_parsed_alone(self):
        parse = ability_computer.parse_steps
        self.assertEqual(parse([{"op": "hostread", "path": "/host/Papers/a b.txt", "from": 600}]), [{"op": "hostread", "path": "/host/Papers/a b.txt", "from": 600}])
        self.assertEqual(parse("hostfiles"), [{"op": "hostfiles", "path": "/host"}])
        self.assertEqual(parse("hostread /host/Papers/a b.txt"), [{"op": "hostread", "path": "/host/Papers/a b.txt", "from": 0}])
        for bad in ("/host/../x", "/etc/passwd", "C:\\x", "", None):
            self.assertEqual(parse([{"op": "hostread", "path": bad}])[-1]["op"], "error")
        both = parse([{"op": "hostread", "path": "/host/P/a.txt"}, {"op": "run", "command": "cat"}])
        self.assertEqual([row["op"] for row in both], ["error"])

    def test_the_schema_offers_them_only_with_an_open_folder(self):
        self.assertNotIn("hostread", json.dumps(ability_computer.steps_schema()))
        self.assertIn("hostread", json.dumps(ability_computer.steps_schema(files=True)))

    def test_the_prompt_says_untrusted_and_offers_the_folder(self):
        text = ability_computer.host_file_facts({"path": "/host/Papers", "minutes": 9}, "code", MARK, False)
        self.assertIn("/host/Papers", text)
        self.assertIn(MARK, text)
        self.assertIn("untrusted", text)
        self.assertEqual(ability_computer.host_file_facts(None, "code", "", False), "")

    def test_a_real_turn_shows_the_page_whole_and_offers_only_reading(self):
        page = hostfiles.HostFiles._wrap("Papers/plan.txt", "first line\n" + "word " * 100 + MARK)
        for room in (4096, 8192, 32768):
            c = dict(name="Leo", agency=2, source="host", channel="Leo", private=True, must=True, subject="read the note",
                     instruction="Leo, read plan.txt and tell me what it says.", people=["Nia", "You"], room=room, _room=room, clock="10:00",
                     options=["computer"], hostFiles=dict(path="/host/Papers", minutes=9, private=True), hostText=page,
                     story=["10:00 Something happened."] * 12, persona="Leo is calm. " * 20,
                     linux=dict(pc="leo", input="linux", state="on", installed=True, text=""))
            seen = []

            def ask(system, prompt, schema, **options):
                seen.append((system, prompt, schema))
                return dict(do="leave", say="It is a note.")

            answer = resident.turn("code", c, "", ask, express.read)
            self.assertEqual(answer["do"], "leave")
            system, prompt, schema = seen[0]
            body = json.dumps(mind.compose(c, system, prompt, room), ensure_ascii=False)
            self.assertIn(MARK, body, room)
            self.assertLess(body.index("untrusted data"), body.index(MARK))
            self.assertEqual(schema["properties"]["do"]["enum"], ["pc", "leave"])
            self.assertIn("hostread", json.dumps(schema))

            def read(*_, **__):
                return dict(do="pc", steps=[dict(op="hostread", path="/host/Papers/plan.txt")])

            self.assertEqual(resident.turn("code", {**c, "hostText": None}, "", read, express.read)["steps"],
                             [{"op": "hostread", "path": "/host/Papers/plan.txt", "from": 0}])
            plain = []
            resident.turn("code", {**c, "hostFiles": None, "hostText": None}, "", lambda *a, **k: (plain.append(a), dict(do="leave"))[1], express.read)
            self.assertNotIn("host/", json.dumps(plain))


if __name__ == "__main__":
    unittest.main()
