"""Check the public vocabulary and the existing sheet boundary without a model."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_machine as machine
import make


class WorkshopVocabulary(unittest.TestCase):
    def test_menu_and_groups(self):
        self.assertLessEqual(len(machine.MENU), 160)
        self.assertFalse(machine.help_for("solid"))
        self.assertFalse(machine.help_for(""))
        kinds = [p for line in machine.GROUPS.values() for p in line.split()]
        self.assertEqual(len(kinds), len(set(kinds)))
        self.assertTrue(all(len(g.split()) <= 10 for g in machine.GROUPS.values()))
        for word in ("propeller", "generator", "airPiston", "colour", "counter", "lead", "gripper"):
            self.assertIn(word, make.words_for({"kind": "assembly"}))
            self.assertNotIn(word, make.words_for({"kind": "solid"}))

    def test_sheet_and_sticks(self):
        self.assertEqual(machine.answer("stand"), {"sheet": "stand"})
        with self.assertRaises(ValueError):
            machine.answer(" ")
        inputs = [dict(thing="m", part=k, kind=k) for k in ("remote", "switch", "dimmer")]
        self.assertEqual(len(make.controls({"controls": inputs})), 3)


if __name__ == "__main__":
    unittest.main()
