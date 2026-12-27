"""No model or network needed for the editor answer path."""
import json
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_place
import act
import resident


class PlaceTest(unittest.TestCase):
    def test_choice_and_feedback(self):
        self.assertLessEqual(len(ability_place.SUMMARY), 160)
        rules, _, fields, _ = act.request("site", {"w": 20, "d": 20})
        self.assertIn("circle", rules)
        self.assertIn("editor", fields)
        ways = resident._ways("site", fields)
        self.assertTrue(any("editor" in way["required"] for way in ways))
        example = dict(op="preview", name="test", source="wall -2 0 2 0 2.5")
        row = act.checked("site", {}, {"editor": example, "see": "clear", "then": "keep going"}, "")
        self.assertEqual(json.loads(row["program"]), {"op": "editor", "cmd": example})
        with self.assertRaises(ValueError):
            ability_place.checked(dict(op="guess"))

    def test_optional_work(self):
        row = act.checked("site", {}, {"see": "", "then": "give up"}, "")
        self.assertFalse(row["program"])


if __name__ == "__main__":
    unittest.main()
