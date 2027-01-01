"""The reading of a held instrument stands once in the holder's own turn."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import act

LINE = "Your compass needle points 13° clockwise from north."


class HeldReading(unittest.TestCase):
    def test_own_turn_has_the_sentence_once(self):
        c = {"where": "You are in the Egg.", "attention": {"targets": []}, "senses": {"body": "Warm. " + LINE}, "reading": LINE}
        self.assertEqual(act.scene(c).count(LINE), 1)

    def test_full_view_does_not_repeat_it(self):
        c = {"where": "You are in the Egg.", "senses": {"body": "Warm. " + LINE}, "reading": LINE}
        self.assertEqual(act.scene(c).count(LINE), 1)

    def test_without_a_reading_the_text_is_the_same(self):
        c = {"where": "You are in the Egg.", "attention": {"targets": []}, "senses": {"body": "Warm."}, "shows": "calm"}
        self.assertEqual(act.scene(c), "You are in the Egg.\nWhat others can see on you: calm")


if __name__ == "__main__":
    unittest.main()
