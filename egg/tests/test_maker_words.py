"""Offline checks for the outside-build command boundary."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import ability_place


class MakerWords(unittest.TestCase):
    def test_metric_program_is_checked_in_the_editor_without_saving(self):
        source = "room 20 20 8 6 2.5 / wall 16 17 24 17 2.5 / door 20 23 1.4 2.2 / window 24 20 1.4 1.2 .9"
        row = act.checked("site", {}, dict(see="", program=source, then="keep going"), "")
        check = json.loads(row["program"])
        self.assertEqual(check["op"], "editor")
        self.assertEqual(check["cmd"]["op"], "check")
        self.assertEqual(check["cmd"]["source"], source.replace(" / ", ";"))

    def test_programs_and_plan_shapes(self):
        source = "shape('gable', 19.5,5,21.5,14,4,14,material='slate',color='#555566')"
        self.assertEqual(ability_place.route(dict(program=source)), source)
        self.assertEqual(ability_place.route(dict(editor=dict(op="hand", source=source))), source)
        for source in ("model = 4", "wall = 3", "room(20,20,8,6,2.5)", "box part 1 1 1", "room 1 2 3 4 5; print('test')"):
            self.assertIsNone(ability_place.plan_lines(source))
        self.assertEqual(ability_place.plan_lines("cube [1,2] 50cm 1m 5mm"), "box 1 2 0.5 1.0 0.005")
        self.assertEqual(ability_place.plan_lines("gable roof 0 0 3 4 2"), "gable 0 0 3 4 2")


if __name__ == "__main__":
    unittest.main()
