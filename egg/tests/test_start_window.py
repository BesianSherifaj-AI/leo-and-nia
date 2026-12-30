"""Which window folder a start uses and which world it remembers. Nothing is written, no program is started."""
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server

BASE = Path(__file__).resolve().parent / "no-such-folder"
WORLD, SETTINGS = BASE / "world", BASE / "settings"


class StartWindowTest(unittest.TestCase):
    def start(self, *args, saved=True, lock=True):
        """Run main() with a stand-in room that ends at once. Returns the room, the window folder and the files."""
        room = Mock(studio_url="studio", live_url="live", _remembered=False)
        room.save_file.is_file.return_value = saved
        room.done.wait.return_value = True
        written = {}

        def write(path, text, **_):
            written[path.name] = text

        with patch.object(server, "Room", return_value=room), patch.object(server, "running", return_value=None), \
                patch.object(server, "hold") as hold, \
                patch.object(server, "main_window", return_value=object() if lock else None) as main_window, \
                patch.object(server.threading, "Thread"), patch.object(server, "open_window", return_value=None) as window, \
                patch.object(Path, "write_text", write), patch.object(Path, "unlink"), patch("builtins.print"), \
                patch.object(sys, "argv", ["server", "--data", str(WORLD), "--settings", str(SETTINGS), *args]):
            self.assertEqual(server.main(), 0)
        hold.assert_called_once_with(WORLD / ".writer.lock")
        hold.return_value.close.assert_called_once_with()
        main_window.assert_called_once_with(SETTINGS, WORLD)
        return room, window.call_args.args[1], written

    def test_a_normal_start_remembers_a_saved_world_at_once(self):
        room, folder, written = self.start()
        room.remember.assert_called_once_with()
        self.assertFalse(room._remembered)
        self.assertEqual(folder, SETTINGS)
        self.assertEqual(json.loads(written["session.json"])["window"], str(SETTINGS))
        self.assertNotIn("demo.txt", written)

    def test_a_new_world_is_remembered_only_after_its_first_save(self):
        room, _, _ = self.start(saved=False)
        room.remember.assert_not_called()
        self.assertFalse(room._remembered)

    def test_the_demo_is_never_remembered(self):
        for saved in (False, True):
            room, _, written = self.start("--model", "none", saved=saved)
            room.remember.assert_not_called()
            self.assertIs(room._remembered, True)
            self.assertEqual("demo.txt" in written, not saved)

    def test_a_second_game_has_its_own_window_and_is_not_remembered(self):
        room, folder, written = self.start(lock=False)
        room.remember.assert_not_called()
        self.assertIs(room._remembered, True)
        self.assertEqual(folder, WORLD)
        self.assertEqual(json.loads(written["session.json"])["window"], str(WORLD))

    def test_a_running_game_is_shown_again_in_its_own_window_folder(self):
        kept = json.dumps({"studio": "studio", "window": str(WORLD)})
        with patch.object(server, "running", return_value=18960), patch.object(Path, "read_text", return_value=kept), \
                patch.object(server, "hold") as hold, patch.object(server, "Room") as made, patch.object(server, "open_window") as window, patch("builtins.print"), \
                patch.object(sys, "argv", ["server", "--data", str(WORLD), "--settings", str(SETTINGS)]):
            self.assertEqual(server.main(), 0)
        hold.assert_not_called()
        made.assert_not_called()
        self.assertEqual(window.call_args.args[1], WORLD)

    def test_the_pointer_is_written_once_and_never_for_a_demo(self):
        with patch.object(server, "remember_world") as write:
            room = SimpleNamespace(settings=SETTINGS, data=WORLD, _remembered=False)
            server.Room.remember(room)
            server.Room.remember(room)
            server.Room.remember(SimpleNamespace(settings=SETTINGS, data=WORLD, _remembered=True))
            server.Room.remember(SimpleNamespace(settings=WORLD, data=WORLD, _remembered=False))
        write.assert_called_once_with(SETTINGS, WORLD)


if __name__ == "__main__":
    unittest.main()
