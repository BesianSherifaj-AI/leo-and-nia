import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from archive import Archive, Vault, VaultError
import server


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.archive = Archive(Path(self.tmp.name) / "archive")

    def test_owner_isolation_limit_and_word_recall(self):
        self.archive.append("Leo", [
            {"text": "At dawn I promised Nia we would visit the pond.", "at": 12},
            {"text": "I sketched a bridge near the pond.", "at": 13},
            {"text": "I learned how the wheel turns.", "at": 14},
        ])
        self.archive.append("Nia", [{"text": "I drew a yellow flower by the pond.", "at": 15}])
        rows = self.archive.search("Leo", "pond", 20)
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(row["id"] and "pond" in row["text"] for row in rows))
        self.assertEqual(self.archive.search("Nia", "bridge"), [])
        self.assertLessEqual(len(self.archive.search("Leo", "I", 5)), 5)

    def test_private_rows_are_hidden_from_public_recall(self):
        self.archive.append("Leo", [
            {"text": "My public note mentions amber and the garden."},
            {"text": "Private quartz conversation about amber.", "private": True},
            {"text": "09:00 Your host told only you, private: legacy amber note."},
        ])
        self.assertEqual([row["text"] for row in self.archive.search("Leo", "amber")], ["My public note mentions amber and the garden."])
        private = self.archive.search("Leo", "amber", 5, include_private=True)
        self.assertEqual(len(private), 3)

    def test_archive_retries_are_idempotent_without_losing_acknowledgements(self):
        rows = [{"text": "A durable row about a blue bridge."}]
        first = self.archive.append("Leo", rows)
        size = self.archive.path.stat().st_size
        second = self.archive.append("Leo", rows)
        self.assertEqual(first["stored"], 1)
        self.assertEqual(second["stored"], 1)
        self.assertEqual(self.archive.path.stat().st_size, size)

    def test_forget_is_owner_local_and_future_rows_remain_recallable(self):
        self.archive.append("Leo", [{"text": "I remember the old pond promise.", "at": 1}])
        self.archive.forget("Leo", word="pond")
        self.assertEqual(self.archive.search("Leo", "pond"), [])
        self.archive.append("Leo", [{"text": "A new pond is visible today.", "at": 2}])
        self.assertEqual(self.archive.search("Leo", "pond")[0]["text"], "A new pond is visible today.")
        self.assertEqual(self.archive.search("Nia", "pond"), [])

    def test_hard_ceiling_keeps_previous_rows(self):
        self.archive.append("Leo", [{"text": "A saved row about a red kite.", "at": 4}])
        self.archive.LIMIT = self.archive.path.stat().st_size + 1
        with self.assertRaisesRegex(ValueError, "200 MB"):
            self.archive.append("Leo", [{"text": "This row cannot fit."}])
        self.assertEqual(self.archive.search("Leo", "kite")[0]["text"], "A saved row about a red kite.")

    def test_truncated_line_is_ignored_and_rows_are_bounded(self):
        self.archive.append("Leo", [{"text": "x" * 4000, "at": float("nan")}, {"text": "valid notebook row"}])
        with self.archive.path.open("ab") as file:
            file.write(b'{"owner":"Leo","text":')
        self.archive.append("Leo", [{"text": "later notebook row", "at": 7}])
        row = self.archive.search("Leo", "valid")[0]
        self.assertLessEqual(len(row["text"]), Archive.ROW_LIMIT)
        self.assertIsNone(row["at"])
        self.assertEqual(self.archive.search("Leo", "later")[0]["at"], 7)

    def test_sixty_days_and_forty_thousand_rows_keep_old_events_retrievable(self):
        self.archive.BATCH_LIMIT = 4000
        rows = [{"text": f"Important dayanchor{i} promise from day one.", "at": 0} for i in range(10)]
        rows.extend({"text": f"Measured day {i * 60 // 40000} event station {i}.", "at": i * 60 // 40000} for i in range(10, 40000))
        for start in range(0, len(rows), self.archive.BATCH_LIMIT):
            self.archive.append("Leo", rows[start:start + self.archive.BATCH_LIMIT])
        reopened = Archive(self.archive.folder)
        self.assertLess(reopened.path.stat().st_size, Archive.LIMIT)
        for i in range(10):
            result = reopened.search("Leo", f"dayanchor{i}")
            self.assertEqual(len(result), 1)
            self.assertIn(f"dayanchor{i}", result[0]["text"])

    def test_concurrent_batches_remain_valid(self):
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [pool.submit(self.archive.append, "Leo", [{"text": f"row {i} pond", "at": i} for i in range(start, start + 6)])
                       for start in range(0, 60, 6)]
            self.assertEqual(sum(f.result()["stored"] for f in futures), 60)
        self.assertEqual(len(self.archive.search("Leo", "pond", 5)), 5)
        for line in self.archive.path.read_text(encoding="utf-8").splitlines():
            self.assertIsInstance(json.loads(line), dict)

    def test_vault_externalizes_and_rehydrates_each_creation_list(self):
        vault = Vault(Path(self.tmp.name) / "vault")
        state = {"version": 1, "world": [{"id": "w1", "name": "Bridge"}],
                 "modelLibrary": [{"id": "m1", "name": "Wheel"}],
                 "history": [{"id": "h1", "what": "placed block"}],
                 "album": [{"id": "a1", "title": "Morning"}],
                 "grid": {"makes": [{"id": 7, "name": "Tower"}], "cells": {"1": 2}},
                 "files": {"recipe.py": {"text": "print('hello')"}},
                 "work": {"shelf": {"gadget1": {"id": "gadget1", "name": "Clock"}}, "drafts": {}},
                 "people": {}, "items": {}, "minds": {}, "session": "s", "chat": []}
        packed = vault.pack_state(state)
        self.assertEqual((packed["world"], packed["album"], packed["grid"]["makes"]), ([], [], []))
        self.assertEqual(packed["grid"]["cells"], {"1": 2})
        self.assertEqual(packed["files"], {})
        restored = vault.restore_state(packed)
        for key in ("world", "modelLibrary", "history", "album"):
            self.assertEqual(restored[key], state[key])
        self.assertEqual(restored["grid"]["makes"], state["grid"]["makes"])
        self.assertEqual(restored["files"], state["files"])
        self.assertEqual(restored["work"]["shelf"], state["work"]["shelf"])
        found = vault.search("bridge", 5)
        self.assertEqual(len(found), 1)
        self.assertIn("Bridge", found[0]["text"])

    def test_vault_keeps_exact_versions_across_orphaned_saves(self):
        vault = Vault(Path(self.tmp.name) / "vault")
        state = {"world": [{"id": "w1", "name": "Old bridge"}], "modelLibrary": [], "history": [], "album": [], "grid": {"makes": []}}
        first = vault.pack_state(state)
        changed = {**state, "world": [{"id": "w1", "name": "Revised bridge"}]}
        second = vault.pack_state(changed)
        self.assertEqual(vault.restore_state(first)["world"][0]["name"], "Old bridge")
        self.assertEqual(vault.restore_state(second)["world"][0]["name"], "Revised bridge")
        missing = {**first, "_vault": {"version": 1, "rows": {"world": [["missing", "hash"]]}}}
        with self.assertRaises(VaultError):
            vault.restore_state(missing)

    def test_vault_ceiling_fails_without_mutating_the_live_snapshot(self):
        vault = Vault(Path(self.tmp.name) / "vault")
        state = {"world": [{"id": "w1", "name": "Bridge"}], "modelLibrary": [], "history": [], "album": [], "grid": {"makes": []}}
        vault.LIMIT = 1
        with self.assertRaisesRegex(VaultError, "current save was kept intact"):
            vault.pack_state(state)
        self.assertEqual(state["world"], [{"id": "w1", "name": "Bridge"}])

    def test_vault_search_obeys_resident_forget_without_erasing_creations(self):
        vault = Vault(Path(self.tmp.name) / "vault")
        base = {"world": [{"id": "w1", "name": "Bridge"}], "modelLibrary": [], "history": [], "album": [], "grid": {"makes": []}}
        vault.pack_state(base)
        self.assertEqual(len(vault.search("bridge", owner="Leo")), 1)
        vault.forget("Leo", "bridge")
        self.assertEqual(vault.search("bridge", owner="Leo"), [])
        self.assertEqual(len(vault.search("bridge", owner="Nia")), 1)
        newer = {**base, "world": [*base["world"], {"id": "w2", "name": "Bridge"}]}
        vault.pack_state(newer)
        with patch.object(vault, "path", wraps=vault.path) as path:
            found = vault.search("bridge", owner="Leo")
            self.assertEqual(len(found), 1)
            self.assertTrue(found[0]["id"].startswith("world:w2:"))
            path.open.assert_called_once_with("rb")

    def test_forty_thousand_rows_keep_the_save_small_and_reopen_exactly(self):
        vault = Vault(Path(self.tmp.name) / "vault")
        rows = [{"id": i, "text": f"Measured event {i} at station {i % 97}.", "at": i} for i in range(40000)]
        state = {"world": [], "modelLibrary": [], "history": rows, "album": [], "grid": {"makes": []}}
        packed = vault.pack_state(state)
        encoded = json.dumps(packed, ensure_ascii=False, separators=(",", ":"))
        self.assertLess(len(encoded), 3_000_000)
        reopened = vault.restore_state(json.loads(encoded))
        self.assertEqual(len(reopened["history"]), 40000)
        self.assertEqual(reopened["history"][17], rows[17])
        self.assertEqual(reopened["history"][-1], rows[-1])

    def test_server_archive_route_retrieves_and_forgets_memory_and_creations(self):
        room = SimpleNamespace(archive=Archive(Path(self.tmp.name) / "memory"), vault=Vault(Path(self.tmp.name) / "vault"))
        room.archive.append("Leo", [{"text": "I promised Nia a red bridge.", "at": 1}])
        room.vault.pack_state({"world": [{"id": "w1", "name": "Red bridge"}], "modelLibrary": [], "history": [],
                              "album": [], "paint": [], "files": {}, "work": {"shelf": {}}, "grid": {"makes": []}})
        result = server.archive_request(room, {"op": "search", "owner": "Leo", "word": "bridge"})
        self.assertEqual(len(result["rows"]), 2)
        server.archive_request(room, {"op": "forget", "owner": "Leo", "word": "bridge"})
        self.assertEqual(server.archive_request(room, {"op": "search", "owner": "Leo", "word": "bridge"})["rows"], [])
        self.assertEqual(len(server.archive_request(room, {"op": "search", "owner": "Nia", "word": "bridge"})["rows"]), 1)

    def test_server_save_keeps_creation_file_backing_and_reopens_exactly(self):
        folder = Path(self.tmp.name) / "room"
        folder.mkdir()
        room = object.__new__(server.Room)
        room.data = folder
        room.save_file = folder / "egg.json"
        room.vault = Vault(folder / "vault")
        room.lock = threading.RLock()
        room.revision = 0
        room.backup_at = time.monotonic()
        state = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "s", "chat": [],
                 "world": [{"id": "w1", "name": "Bridge"}], "modelLibrary": [], "history": [], "album": [],
                 "paint": [], "files": {"a.py": {"text": "print(1)"}}, "work": {"shelf": {}}, "grid": {"makes": []}}
        room.save({"revision": 0, "state": state})
        disk = json.loads(room.save_file.read_text(encoding="utf-8"))
        self.assertEqual(disk["world"], [])
        reopened = room.load()["state"]
        self.assertEqual(reopened["world"], state["world"])
        self.assertEqual(reopened["files"], state["files"])


if __name__ == "__main__":
    unittest.main()
