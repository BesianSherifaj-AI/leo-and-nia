"""Safe copy and recovery failures, using only disposable worlds and no sockets."""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import archive
import worlds


class ContinueCopiesTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name) / "data"
        self.settings = base / "settings"
        self.settings.mkdir(parents=True)
        self.world = base / "playtests" / "Nia's Garten & Leo [50%] ü"
        self.world.mkdir(parents=True)
        self.save = self.world / "egg.json"
        state = {"version": 1, "people": {}, "items": {}, "minds": {}, "session": "garden", "chat": []}
        self.save.write_text(json.dumps(state), encoding="utf-8")
        self.memory = Path("archive") / "memories.jsonl"
        archive.Archive(self.world / "archive").append("Nia", [{"text": "I planted a pear tree.", "at": 1}])
        with patch.object(worlds, "running", return_value=None):
            lock = worlds.claim(self.settings, self.world, 18960, wait=0)
        self.addCleanup(lock.close)

    def copy(self):
        return worlds.safe_copy(self.settings, self.world)

    def test_interrupted_write_keeps_the_old_copy_and_the_original(self):
        previous = self.copy()
        record = (self.world / self.memory).read_bytes()
        copy_file = shutil.copy2

        def partial(source, destination):
            if source == self.world / self.memory:
                destination.write_bytes(record[:12])
                raise OSError("disk full")
            return copy_file(source, destination)

        with patch.object(shutil, "copy2", partial), patch.object(worlds, "_stamp", return_value="20261231-120000-000000"):
            with self.assertRaises(worlds.WorldError):
                self.copy()
        self.assertEqual(worlds.copies(self.settings, self.world), [previous])
        self.assertFalse(list(previous.parent.glob(".part-*")))
        for folder in (previous, self.world):
            self.assertEqual((folder / self.memory).read_bytes(), record)

    def test_failed_rotation_cannot_silently_accumulate_copies(self):
        stamps = [f"20261230-13000{i}-000000" for i in range(7)]
        with patch.object(worlds, "_stamp", side_effect=stamps):
            for _ in range(5):
                self.copy()
            # A disk permits new folders but denies deletion of existing files.
            with patch.object(os, "unlink", side_effect=PermissionError("read only")), patch("builtins.print") as notice:
                try:
                    self.copy()
                    self.copy()
                except worlds.WorldError:
                    return
        count = len(worlds.copies(self.settings, self.world))
        self.assertTrue(count <= 5 or notice.called,
                        f"Start silently retained {count} copies despite the five-copy limit and keeps using disk space")

    def test_directory_read_error_cannot_publish_an_incomplete_first_copy(self):
        scan = os.scandir
        blocked = self.world / "archive"

        def unreadable(path):
            if not isinstance(path, int) and Path(path) == blocked:
                raise PermissionError("Archive temporarily unavailable")
            return scan(path)

        with patch.object(os, "scandir", unreadable):
            try:
                copied = self.copy()
            except worlds.WorldError:
                self.assertEqual(worlds.copies(self.settings, self.world), [])
                return
        self.assertTrue((copied / self.memory).is_file(),
                        "Start reported a safe copy even though the entire memory archive was skipped")
        self.assertEqual((copied / self.memory).read_bytes(), (self.world / self.memory).read_bytes())

    def test_clock_rollback_keeps_the_copy_just_announced(self):
        # Five starts in the first 02:00 hour, then a sixth after summer time ends.
        stamps = [f"20261025-025{i}00-000000" for i in range(5)] + ["20261025-020300-000000"]
        with patch.object(worlds, "_stamp", side_effect=stamps):
            for _ in range(5):
                self.copy()
            archive.Archive(self.world / "archive").append("Leo", [{"text": "The pear tree grew.", "at": 2}])
            latest = self.copy()
        self.assertTrue((latest / self.memory).is_file(),
                        "When the clock went back, Start deleted the new safe copy before showing its path")
        recovered = worlds.from_copy(self.settings, self.world)
        self.assertEqual((recovered / self.memory).read_bytes(), (self.world / self.memory).read_bytes(),
                         "Recovery after a clock change opened a session without Leo's newest memory")

    def test_copy_and_recovery_refuse_missing_complete_memory_rows(self):
        archive.Archive(self.world / "archive").append("Leo", [{"text": "A second memory."}])
        original = (self.world / self.memory).read_bytes()
        copy = shutil.copy2

        def short_copy(source, dest):
            result = copy(source, dest)
            if source.name == "memories.jsonl":
                dest.write_bytes(original.splitlines(keepends=True)[0])
            return result

        with self.subTest("first copy"), patch.object(shutil, "copy2", short_copy):
            with self.assertRaises(worlds.WorldError):
                self.copy()
            self.assertFalse(worlds.copies(self.settings, self.world))
        good = self.copy()
        with self.subTest("recovery"), patch.object(shutil, "copy2", short_copy):
            with self.assertRaises(worlds.WorldError):
                worlds.from_copy(self.settings, self.world)
        for folder in (good, self.world):
            self.assertEqual((folder / self.memory).read_bytes(), original)

    def test_partial_creation_does_not_fill_the_live_vault(self):
        vault = archive.Vault(self.world / "vault")
        first = vault.pack_state({"world": [{"id": "one"}]})
        complete = vault.path.read_bytes()
        torn = complete + b'{"unfinished":"' + b'x' * 512
        vault.path.write_bytes(torn)
        backup = self.copy()
        self.assertEqual(vault.path.read_bytes(), torn)
        vault.LIMIT = len(torn)
        second = vault.pack_state({"world": [{"id": "two"}]})
        reopened = archive.Vault(vault.folder)
        for state, name in ((first, "one"), (second, "two")):
            self.assertEqual(reopened.restore_state(state)["world"][0]["id"], name)
        self.assertEqual((backup / "vault" / "creations.jsonl").read_bytes(), complete)

    def test_unterminated_complete_record_is_kept_at_the_same_offset(self):
        vault = archive.Vault(self.world / "vault")
        first = vault.pack_state({"world": [{"id": "one"}]})
        vault.path.write_bytes(vault.path.read_bytes().rstrip(b"\n"))
        second = vault.pack_state({"world": [{"id": "two"}]})
        reopened = archive.Vault(vault.folder)
        self.assertEqual(reopened.restore_state(first)["world"][0]["id"], "one")
        self.assertEqual(reopened.restore_state(second)["world"][0]["id"], "two")


if __name__ == "__main__":
    unittest.main()
