import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from types import SimpleNamespace
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


def room(data, settings):
    instance = object.__new__(server.Room)
    instance.data = Path(data)
    instance.settings = Path(settings)
    return instance


class MindLinkPreferences(unittest.TestCase):
    def test_legacy_off_migrates_to_settings_and_survives_a_new_world(self):
        with TemporaryDirectory() as root:
            root = Path(root)
            settings, old_world, new_world = (root / name for name in ("settings", "old", "new"))
            settings.mkdir()
            old_world.mkdir()
            new_world.mkdir()
            (old_world / "mind-link.json").write_text('{"again": false}', encoding="utf-8")

            previous = room(old_world, settings)
            self.assertFalse(previous._again())
            self.assertEqual(json.loads((settings / "mind-link.json").read_text(encoding="utf-8")), {"again": False})

            current = room(new_world, settings)
            self.assertFalse(current._again())
            self.assertFalse((new_world / "mind-link.json").exists())

    def test_separate_settings_directories_keep_independent_preferences(self):
        with TemporaryDirectory() as root:
            root = Path(root)
            settings_a, settings_b = root / "settings-a", root / "settings-b"
            world_a, world_b = root / "world-a", root / "world-b"
            for folder in (settings_a, settings_b, world_a, world_b):
                folder.mkdir()
            a, b = room(world_a, settings_a), room(world_b, settings_b)
            a.providers = SimpleNamespace(set_again=lambda *_: {"link": {"again": False}})
            a.status = lambda: {"link": {"again": False}}
            b.providers = SimpleNamespace(set_again=lambda *_: {"link": {"again": True}})

            server.relink(a, {"again": False})
            self.assertFalse(a._again())
            self.assertTrue(b._again())
            self.assertFalse((world_a / "mind-link.json").exists())
            self.assertFalse((world_b / "mind-link.json").exists())


if __name__ == "__main__":
    unittest.main()
