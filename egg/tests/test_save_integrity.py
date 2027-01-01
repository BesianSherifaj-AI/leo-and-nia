"""Saves, vault, relay and voice cache when something goes wrong. No socket, no browser, no model."""
from collections import OrderedDict
import io
import json
from pathlib import Path
import queue
import sys
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from archive import Archive, Vault, VaultError
import runtime
import server
import streaming
import tiktok_chat
import voice
import worlds

BASE = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "s", "chat": [], "grid": {"makes": []}}


def world(*names, **more):
    return {**BASE, "world": [{"id": f"w{i}", "name": name} for i, name in enumerate(names)], **more}


class Folder(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name)
        self.vault = Vault(self.data / "vault")
        quiet = patch("builtins.print")
        quiet.start()
        self.addCleanup(quiet.stop)

    def records(self):
        return [json.loads(line) for line in self.vault.path.read_text(encoding="utf-8").splitlines()]

    def write(self, records):
        self.vault.path.write_text("".join(Vault._data(r) + "\n" for r in records), encoding="utf-8", newline="\n")


class VaultChecks(Folder):
    def restore(self, vault, packed):
        """The restored state and the warning lines it printed."""
        with patch("builtins.print") as said:
            state = vault.restore_state(packed)
        return state, [call.args[0] for call in said.call_args_list]

    def test_changed_content_opens_as_stored_and_the_next_save_repairs_it(self):
        packed = self.vault.pack_state(world("Bridge", "Tower"))
        rows = self.records()
        rows[0]["row"]["name"] = "Fridge"
        self.write(rows)
        again = Vault(self.data / "vault")
        state, said = self.restore(again, packed)
        self.assertEqual([r["name"] for r in state["world"]], ["Fridge", "Tower"])
        self.assertEqual(len(said), 1)
        self.assertIn("world (1 of 2 changed)", said[0])
        packed = again.pack_state(state)
        self.assertEqual(len(self.records()), 3)  # Only the changed row is written again.
        state, said = self.restore(Vault(self.data / "vault"), packed)
        self.assertEqual(([r["name"] for r in state["world"]], said), (["Fridge", "Tower"], []))
        self.assertEqual(len(again.search("fridge")), 1)

    def test_a_record_without_a_usable_name_or_digest_still_opens(self):
        packed = self.vault.pack_state(world("Bridge"))
        good = self.records()[0]
        for wrong in ({"hash": None}, {"hash": "0" * 32}, {"id": 5}, {"id": None}):
            self.write([{**good, **wrong}])
            vault = Vault(self.data / "vault")
            with self.subTest(wrong):
                state, said = self.restore(vault, packed)
                self.assertEqual((state["world"], len(said)), ([good["row"]], 1))
                self.assertEqual(self.restore(vault, vault.pack_state(state)), (state | {"_vault": vault.pack_state(state)["_vault"]}, []))

    def test_wrong_or_missing_list_sums_open_with_one_warning(self):
        packed = self.vault.pack_state(world("Bridge", "Tower"))
        vault = packed["_vault"]
        turned = {**vault, "rows": {**vault["rows"], "world": vault["rows"]["world"][::-1]}}
        partial = {**vault, "sums": {k: v for k, v in vault["sums"].items() if k != "world"}}
        for broken, names in ((turned, ["Tower", "Bridge"]), (partial, ["Bridge", "Tower"]), ({**vault, "sums": []}, ["Bridge", "Tower"])):
            with self.subTest(broken):
                state, said = self.restore(self.vault, {**packed, "_vault": broken})
                self.assertEqual([r["name"] for r in state["world"]], names)
                self.assertEqual(len(said), 1)
                self.assertIn("world (list of 2 has another check sum)", said[0])
                self.assertEqual(self.restore(self.vault, self.vault.pack_state(state))[1], [])

    def test_a_closed_console_does_not_keep_a_world_shut(self):
        packed = self.vault.pack_state(world("Bridge"))
        packed["_vault"]["sums"] = {}
        with patch("builtins.print", side_effect=OSError("closed")):
            self.assertEqual(self.vault.restore_state(packed)["world"][0]["name"], "Bridge")

    def test_a_missing_group_opens_and_both_older_formats_load_quietly(self):
        state = world("Bridge", paint=[{"id": "p", "ink": 1}], files={"a": {"text": "x"}}, work={"shelf": {"g": {"id": "g"}}})
        packed = self.vault.pack_state(state)
        old = {**packed, "_vault": {"version": 1, "rows": packed["_vault"]["rows"]}}
        loaded, said = self.restore(self.vault, old)
        self.assertEqual((loaded["files"], said), (state["files"], []))
        for kind in Vault.KINDS:
            rows = {k: v for k, v in packed["_vault"]["rows"].items() if k != kind}
            with self.subTest(kind):
                loaded, said = self.restore(self.vault, {**packed, "_vault": {**packed["_vault"], "rows": rows}})
                self.assertEqual(len(said), 1)
                self.assertIn(kind + " (no list, 0 found", said[0])
                self.assertEqual(loaded["world"], [] if kind == "world" else state["world"])
                with self.assertRaises(VaultError):  # Never accepted by any version.
                    self.vault.restore_state({**packed, "_vault": {**packed["_vault"], "rows": {**rows, kind: None}}})
        first = {k: v for k, v in packed["_vault"]["rows"].items() if k not in ("paint", "files", "workShelf")}
        loaded, said = self.restore(self.vault, {**packed, **{k: state[k] for k in ("paint", "files", "work")}, "_vault": {"version": 1, "rows": first}})
        self.assertEqual(said, [])
        for kind in ("world", "paint", "files", "work"):
            self.assertEqual(loaded[kind], state[kind])
        del first["world"]
        loaded, said = self.restore(self.vault, {**packed, "world": state["world"], "_vault": {"version": 1, "rows": first}})
        self.assertEqual((loaded["world"], len(said)), (state["world"], 1))

    def test_malformed_records_and_huge_numbers_become_plain_errors(self):
        packed = self.vault.pack_state(world("Bridge"))
        for ref in (10 ** 30, 10 ** 6, -1, True):
            broken = {**packed, "_vault": {"version": 1, "rows": {**packed["_vault"]["rows"], "world": [ref]}}}
            with self.subTest(ref), self.assertRaises(VaultError):
                self.vault.restore_state(broken)
        for line in (b"null", b"[1]", b"{", b'{"op":"row","kind":"album","id":"w0","hash":"b","row":{}}', b'{"op":"row","kind":"world","row":null}'):
            other = Vault(self.data / "other")
            other.folder.mkdir(exist_ok=True)
            other.path.write_bytes(line + b"\n")
            with self.subTest(line), self.assertRaises(VaultError):
                other.restore_state({**packed, "_vault": {"version": 1, "rows": {**packed["_vault"]["rows"], "world": [0]}}})
        with self.vault.path.open("ab") as file:
            file.write(b'null\n[1]\n{"op":"row","kind":[],"id":"a","hash":"b","row":{}}\n')
        self.assertEqual(len(Vault(self.data / "vault").search("bridge")), 1)
        memories = Archive(self.data / "archive")
        memories.append("Leo", [{"text": "A red kite", "at": 10 ** 400}, {"text": "A blue kite", "at": 5}])
        self.assertEqual([r["at"] for r in memories.search("Leo", "kite")], [5, None])

    def test_a_failed_index_read_is_tried_again(self):
        self.vault.pack_state(world("Bridge"))
        fresh = Vault(self.data / "vault")
        with patch.object(Path, "open", side_effect=OSError("busy")), self.assertRaises(OSError):
            fresh.search("bridge")
        self.assertEqual(len(fresh.search("bridge")), 1)

    def test_rows_without_an_id_keep_one_entry_and_stay_forgotten_when_they_move(self):
        a, b = {"what": "placed amber"}, {"what": "placed stone"}
        self.vault.pack_state({**BASE, "history": [a, b, a]})
        self.assertEqual(len(self.records()), 2)
        self.vault.forget("Leo", "amber")
        packed = self.vault.pack_state({**BASE, "history": [b, a]})
        self.assertEqual(len(self.records()), 3)
        self.assertEqual(self.vault.search("amber", owner="Leo"), [])
        self.assertEqual(self.vault.restore_state(packed)["history"], [b, a])

    def test_rows_without_an_id_from_an_older_file_are_reused(self):
        row = {"what": "placed amber"}
        digest = self.vault._key(row)[1]
        self.vault.folder.mkdir()
        self.write([{"op": "row", "kind": "history", "id": digest + ":4", "hash": digest, "row": row}])
        packed = self.vault.pack_state({**BASE, "history": [row]})
        self.assertEqual((packed["_vault"]["rows"]["history"], len(self.records())), ([0], 1))
        self.assertEqual(len(self.vault.search("amber")), 1)


class Room(Folder):
    def setUp(self):
        super().setUp()
        self.room = self.open()

    def open(self):
        room = object.__new__(server.Room)
        room.data, room.settings, room.save_file = self.data, self.data, self.data / "egg.json"
        room.vault, room.archive, room.lock = Vault(self.data / "vault"), Archive(self.data / "archive"), threading.Lock()
        room.revision, room.backup_at = 0, time.monotonic()
        return room

    def save(self, state):
        return self.room.save({"revision": self.room.revision, "state": state})

    def names(self):
        return [r["text"] for r in self.room.vault.search("bridge")]

    def test_half_an_emoji_does_not_stop_saving(self):
        half = json.loads('"cut \\ud83d"')  # What a text cut in the middle of an emoji looks like.
        state = world("Bridge " + half, chat=[{"text": half}], files={"a.txt": half})
        self.save(state)
        self.room.archive.append("Leo", [{"text": "saw " + half, "at": 1}])
        again = self.open().load()["state"]
        self.assertEqual(again["world"][0]["name"], "Bridge cut ?")
        self.assertEqual(again["chat"][0]["text"], "cut ?")
        self.assertEqual(self.save(state)["revision"], 2)
        self.assertEqual(len(self.records()), 2)  # The same creation is not written twice.
        worlds.check({**BASE, "session": 12.5})

    def test_search_shows_only_what_the_save_on_the_disk_holds(self):
        old, new = "Saved world: Old bridge", "Saved world: New bridge"
        self.save(world("Old bridge"))
        with patch.object(server.os, "replace", side_effect=OSError("disk full")), self.assertRaises(OSError):
            self.save(world("New bridge"))
        self.assertEqual(self.names(), [old])
        self.save(world("New bridge"))
        self.assertEqual(self.names(), [new])
        self.save(world("Old bridge"))
        self.assertEqual(self.names(), [old])
        self.room = self.open()
        self.room.load()
        self.assertEqual(self.names(), [old])

    def test_a_save_with_a_wrong_section_never_replaces_the_good_one(self):
        self.save(world("Bridge"))
        before = self.room.save_file.read_bytes()
        for part in ("people", "items", "minds", "session", "chat"):
            for wrong in (None, {} if part == "chat" else []):
                with self.subTest(part=part, wrong=wrong), self.assertRaises(ValueError):
                    self.save({**world("Bridge"), part: wrong})
        self.assertEqual(self.room.save_file.read_bytes(), before)
        worlds.verify(self.data)
        # A world that is already on the disk opens as before; only a missing part is refused.
        self.room.save_file.write_text(json.dumps({**BASE, "session": None}), encoding="utf-8")
        worlds.verify(self.data)
        self.assertIsNone(self.open().load()["state"]["session"])
        self.room.save_file.write_text(json.dumps({k: v for k, v in BASE.items() if k != "minds"}), encoding="utf-8")
        with self.assertRaises(worlds.WorldError):
            worlds.verify(self.data)

    def test_numbers_that_are_no_numbers_do_not_lock_the_world(self):
        self.save({**world("Bridge"), "people": {"Leo": {"x": 1.25, "z": 2}}})
        text = self.room.save_file.read_text(encoding="utf-8")
        for wrong in ("NaN", "Infinity", "-Infinity", "1e999"):
            with self.subTest(wrong):
                self.room.save_file.write_text(text.replace("1.25", wrong), encoding="utf-8")
                worlds.verify(self.data)
                self.room = self.open()
                with patch("builtins.print") as said:
                    record = self.room.load()
                self.assertEqual(json.loads(json.dumps(record, allow_nan=False))["state"]["people"]["Leo"], {"x": None, "z": 2})
                self.assertEqual(record["state"]["world"][0]["name"], "Bridge")
                self.assertIn("damaged", said.call_args.args[0])
                self.save(record["state"])
        self.assertEqual(list(self.data.glob("unreadable-*")), [])

    def test_a_world_with_changed_creations_passes_the_door_and_saves_again(self):
        self.save(world("Bridge"))
        rows = self.records()
        rows[0]["row"]["name"] = "Fridge"
        self.write(rows)
        worlds.verify(self.data)
        self.room = self.open()
        state = self.room.load()["state"]
        self.assertEqual(state["world"][0]["name"], "Fridge")
        self.save(state)
        with patch("builtins.print") as said:
            self.assertEqual(self.open().load()["state"]["world"][0]["name"], "Fridge")
        said.assert_not_called()

    def forget(self, word):
        return server.archive_request(self.room, {"op": "forget", "owner": "Leo", "word": word})

    def test_forgetting_a_short_word_says_that_nothing_matched(self):
        self.room.archive.append("Leo", [{"text": "The TV stands near the pond"}])
        size = self.room.archive.path.stat().st_size
        self.assertEqual(self.forget("TV"), {"forgotten": 0})
        self.assertEqual(self.room.archive.path.stat().st_size, size)

    def test_a_refused_forget_changes_neither_archive(self):
        self.room.archive.append("Leo", [{"text": "The bridge over the pond"}])
        self.save(world("Bridge"))
        for full in (self.room.vault, self.room.archive):
            with patch.object(full, "LIMIT", 1), self.assertRaisesRegex((ValueError, VaultError), "nothing was forgotten"):
                self.forget("bridge")
            self.assertEqual(len(self.room.archive.search("Leo", "bridge")), 1)
            self.assertEqual(len(self.room.vault.search("bridge", owner="Leo")), 1)
        self.assertEqual(self.forget("bridge"), {"forgotten": "word"})
        self.assertEqual(self.room.archive.search("Leo", "bridge") + self.room.vault.search("bridge", owner="Leo"), [])

    def test_a_blocked_engine_line_does_not_hold_the_model_lock(self):
        sent, gate, first = [], threading.Event(), threading.Event()
        def push(kind, state):
            first.set()
            gate.wait(5)
            sent.append(state)
        self.room.runtime = SimpleNamespace(push=push)
        state = {"n": 0}
        self.room.mind = lambda: dict(state)
        start = time.monotonic()
        self.room.notify_model()
        self.assertTrue(first.wait(5))
        for n in range(1, 4):
            state["n"] = n
            self.room.notify_model()
        self.assertLess(time.monotonic() - start, 4)
        gate.set()
        until = time.monotonic() + 5
        while self.room._news_busy and time.monotonic() < until:
            time.sleep(.01)
        self.assertEqual([s["n"] for s in sent], [0, 3])


class Push(unittest.TestCase):
    def test_refused_requests_are_not_called_delivered(self):
        results = ["draw", "cooldown", "blocked", None, "vote"]
        room = SimpleNamespace(origin="http://127.0.0.1", audience=SimpleNamespace(handle=lambda *_: results.pop(0)))
        answers = []
        door = SimpleNamespace(server=room, headers={}, _key=lambda _: "stream", respond=answers.append)
        server.Handler.push(door, server.urlsplit("/push"), json.dumps({"messages": [{}] * 5}).encode())
        self.assertEqual(answers, [{"received": 5, "refused": 3}])

    def test_the_bridge_reads_the_refusal(self):
        game = tiktok_chat.Game(1, "k")
        for answer, sent, connected in (({"received": 1}, True, True), ({"received": 1, "refused": 0}, True, True),
                                        ({"received": 1, "refused": 1}, False, True), ({"received": 0}, False, False)):
            with self.subTest(answer), patch.object(tiktok_chat, "urlopen", side_effect=lambda *a, **k: io.BytesIO(json.dumps(answer).encode())):
                self.assertIs(game.send("Ana", "!draw a cat", "a", "1"), sent)
                self.assertIs(game.check(), connected)


class Stream(unittest.TestCase):
    def read(self, *middle):
        lines = [b'data: {"choices":[{"delta":{"content":"a"}}]}\n', *middle,
                 b'data: {"choices":[{"delta":{"content":"b"},"finish_reason":"stop"}]}\n']
        return streaming.read(iter(lines), None, time.monotonic() + 5)["choices"][0]["message"]["content"]

    def test_a_damaged_piece_fails_the_answer(self):
        self.assertEqual(self.read(b": wait\n", b"data: null\n", b'data: {"choices":null,"usage":{}}\n'), "ab")
        for bad in (b'data: {"choices":[{"delta":{"con\n', b'data: {"choices":[null]}\n', b'data: {"choices":[{"delta":"x"}]}\n'):
            with self.subTest(bad), self.assertRaisesRegex(RuntimeError, "damaged"):
                self.read(bad)


class Relay(unittest.TestCase):
    def test_a_full_window_box_still_ends_its_thread(self):
        gate, conn = threading.Event(), Mock()
        conn.send.side_effect = lambda _: gate.wait(5) and None
        before = set(threading.enumerate())
        window = runtime.Window(conn, True)
        pump = next(t for t in threading.enumerate() if t not in before)
        for _ in range(100000):
            try: window.box.put_nowait("x")
            except queue.Full: break
        window.end()
        window.put("late")
        self.assertIsNone(window.box.queue[-1])
        gate.set()
        pump.join(5)
        self.assertFalse(pump.is_alive())

    def test_old_receipts_are_dropped(self):
        window = runtime.Window(Mock(), True)
        self.addCleanup(window.end)
        with patch.object(runtime.time, "monotonic", side_effect=[0, 10, 65]):
            for name in "abc":
                window.expect(name)
        self.assertEqual(window.receipts, {"b", "c"})

    def test_receipts_end_with_the_engine_that_could_confirm_them(self):
        relay = object.__new__(runtime.Runtime)
        relay.room, relay.lock, relay.closed = SimpleNamespace(), threading.RLock(), threading.Event()
        relay.worker, relay.pending, relay.trouble = None, [], ""
        window = Mock(receipts={"a"}, host=True, feed="D")
        relay.windows = {window}
        conn = Mock(close_code=1000, close_reason="")
        conn.__iter__ = Mock(return_value=iter(()))
        with patch("builtins.print"):
            relay.engine(conn)
        self.assertEqual(window.receipts, set())


class VoiceCache(unittest.TestCase):
    def setUp(self):
        self.voice = object.__new__(voice.Voice)
        self.voice.ready, self.voice.keep, self.voice.bytes = threading.Condition(), 1, 0
        self.voice.pending, self.voice.rendered = {}, {}
        self.voice.clips, self.voice.groups = OrderedDict(), OrderedDict()

    def job(self, key):
        self.voice.pending[key] = job = (key,)
        return job

    def test_a_line_still_being_spoken_is_not_thrown_out(self):
        a, b = self.job("a"), self.job("b")
        self.voice._publish(a, b"1", {"next": "a2"}, more=True)
        self.voice._publish(b, b"2", {"next": "b2"}, more=True)
        self.assertTrue(self.voice.waiting("a2") and self.voice.waiting("b2"))
        self.voice._publish(a, b"3", {}, "a2")
        self.voice._publish(b, b"4", {}, "b2")
        self.assertEqual((list(self.voice.groups), self.voice.bytes), (["b"], 2))

    def test_clip_and_pending_come_from_one_moment(self):
        a = self.job("a")
        self.assertEqual(self.voice.look("a", 0), (None, None, True))
        timer = threading.Timer(.05, self.voice._publish, (a, b"1", {"seconds": 1}))
        timer.start()
        self.assertEqual(self.voice.look("a", 5), (b"1", {"seconds": 1}, False))
        self.assertEqual(self.voice.look("gone", 0), (None, None, False))


if __name__ == "__main__":
    unittest.main()
