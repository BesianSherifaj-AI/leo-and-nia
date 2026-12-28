"""LM Studio may answer late on a busy PC. The host's own model then stays the mind, and nothing is loaded beside it."""
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import studio

HTTP = {"models": [
    {"type": "llm", "key": "maker/big", "display_name": "Big", "capabilities": {"vision": True},
     "loaded_instances": [{"id": "big", "config": {"context_length": 144128, "parallel": 4}}]},
    {"type": "llm", "key": "maker/other", "display_name": "Other", "loaded_instances": []},
    {"type": "embedding", "key": "maker/vectors", "loaded_instances": [{"id": "vectors", "config": {}}]}]}


def mind(ours=False):
    return inference._Studio("maker/big", "big", "Big", 4, 144128, True, ours)


class LmStudio(unittest.TestCase):
    def setUp(self):
        self.use(studio, "catalog", Mock(return_value=[]))
        self.use(inference, "_files", {})
        self.use(inference, "_detail", "")
        self.guard = Mock()
        self.guard.state = {"gpu": {"used": 18, "total": 24}, "freeRam": 9, "ram": 4}
        self.launch = self.use(inference, "_launch", Mock(side_effect=AssertionError("loaded a second model")))
        self.load = self.use(studio, "load", Mock(side_effect=AssertionError("loaded a second model")))
        self.use(inference, "_server", None)
        self.use(inference, "pinned", lambda: None)
        self.use(inference.time, "sleep", lambda s: None)

    def use(self, place, name, value):
        change = patch.object(place, name, value)
        change.start()
        self.addCleanup(change.stop)
        return value

    def busy(self):
        self.use(studio, "request", Mock(side_effect=TimeoutError()))
        self.use(studio, "run", Mock(side_effect=subprocess.TimeoutExpired("lms", 12)))

    def test_its_server_tells_what_is_loaded_without_another_program(self):
        self.use(studio, "request", lambda *a, **k: HTTP)
        self.use(studio, "run", Mock(side_effect=AssertionError("not needed")))
        self.assertEqual(studio.loaded(), [{"id": "big", "key": "maker/big", "name": "Big", "slots": 4, "context": 144128, "vision": True, "ours": False}])

    def test_the_command_line_answers_when_the_server_is_off(self):
        self.use(studio, "request", Mock(side_effect=ConnectionRefusedError()))
        self.use(studio, "run", lambda *a, **k: (0, '[{"type":"llm","identifier":"leo-and-nia","modelKey":"maker/big","parallel":2,"contextLength":4096}]', ""))
        row, = studio.loaded()
        self.assertEqual((row["id"], row["slots"], row["ours"]), ("leo-and-nia", 2, True))

    def test_nothing_loaded_and_no_answer_are_different(self):
        self.use(studio, "request", Mock(side_effect=ConnectionRefusedError()))
        self.use(studio, "run", Mock(side_effect=RuntimeError("LM Studio is not installed.")))
        self.assertEqual(studio.loaded(), [])
        self.busy()
        self.assertIsNone(studio.loaded())

    def test_a_late_answer_does_not_end_the_mind(self):
        self.busy()
        selected = mind()
        self.assertFalse(selected.alive())
        self.use(studio, "request", lambda *a, **k: HTTP)
        self.assertTrue(selected.alive())

    def test_no_second_model_beside_the_hosts_own(self):
        self.busy()
        inference._server = own = mind()
        with self.assertRaises(ValueError):
            inference.start("auto", self.guard)
        self.assertIs(inference._server, own)
        with self.assertRaises(ValueError):
            inference.start({"engine": "studio", "model": "maker/big"}, self.guard)
        inference._server = None
        with self.assertRaises(ValueError):
            inference.start("auto", self.guard)
        self.assertIsNone(inference._server)
        self.launch.assert_not_called()
        self.load.assert_not_called()

    def test_manual_selection_can_join_the_hosts_model(self):
        self.use(studio, "request", Mock(return_value=HTTP))
        self.use(studio, "wake", lambda: None)
        self.assertTrue(inference.start({"model": "maker/big"}, self.guard)["ready"])
        self.assertTrue(inference.borrowed())
        self.assertEqual(inference._server.slots, 4)


if __name__ == "__main__":
    unittest.main()
