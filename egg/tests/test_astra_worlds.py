# MUTATION: egg/worlds.py, line 371, old: verify(target), new: pass
"""Damage during restore, after a backup has already passed inspection."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import worlds


class RestoreTests(unittest.TestCase):
    def test_truncated_destination_is_refused_and_only_the_partial_restore_is_removed(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            settings = base / "settings"
            settings.mkdir()
            saved = base / "playtests" / "original"
            saved.mkdir(parents=True)
            snapshot = json.dumps({"version": 1, "people": {}, "items": {}, "minds": {},
                                   "session": "fixture", "chat": []}).encode("utf-8")
            (saved / "egg.json").write_bytes(snapshot)
            backup = worlds.safe_copy(settings, saved)
            destinations = []
            copy_file = worlds.shutil.copy2

            def truncate_after_copy(source, dest, **kwargs):
                result = copy_file(source, dest, **kwargs)
                if Path(source) == backup / "egg.json":
                    target = Path(dest)
                    self.assertEqual(target.parent.parent, saved.parent)
                    self.assertNotEqual(target.parent, saved)
                    destinations.append(target.parent)
                    target.write_bytes(b"{")
                return result

            with patch.object(worlds.shutil, "copy2", side_effect=truncate_after_copy):
                with self.assertRaisesRegex(worlds.WorldError, "safe copy could not be opened"):
                    worlds.from_copy(settings, saved)
            self.assertEqual(len(destinations), 1)
            self.assertFalse(destinations[0].exists())
            self.assertEqual((saved / "egg.json").read_bytes(), snapshot)
            self.assertEqual((backup / "egg.json").read_bytes(), snapshot)
            self.assertEqual(worlds.good_copy(settings, saved), backup)


if __name__ == "__main__":
    unittest.main()
