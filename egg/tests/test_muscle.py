"""The ordinary prompt gets only a short menu, and both runtimes agree on names."""
from pathlib import Path
import re
import sys
import unittest

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import ability_muscle
import hands


class MuscleTest(unittest.TestCase):
    def test_help_only_in_editor_and_names_match_shader(self):
        self.assertIn(ability_muscle.SUMMARY, hands.summaries())
        self.assertLessEqual(len(ability_muscle.SUMMARY), 160)
        self.assertNotIn("deltoid_front", hands.summaries())
        rules, _, fields, _ = hands.request("moves", {})
        self.assertIn(ability_muscle.HELP, rules)
        choices = fields["moves"]["items"]["anyOf"]
        self.assertTrue(all(form in choices for form in ability_muscle.forms()))
        source = (EGG / "web/muscles.js").read_text(encoding="utf8")
        palette = source.split("Object.freeze([", 1)[1].split("])", 1)[0]
        self.assertEqual(re.findall(r"'([a-z_]+)'", palette), ability_muscle.NAMES)

    def test_explicit_effort_and_release(self):
        move = dict(cmd="tense", muscle="biceps", side="left", level=.8, seconds=2)
        for invalid in (dict(side="peer"), dict(muscle="unknown"), dict(level=True), dict(level=2),
                        dict(seconds=-1), dict(seconds=float("nan")), dict(cmd="relax")):
            with self.assertRaises(ValueError):
                hands.checked("moves", dict(moves=[move | invalid]))
        self.assertEqual(hands.checked("moves", dict(moves=[move]))["moves"], [move])
        move.pop("level")
        move["cmd"] = "relax"
        self.assertEqual(hands.checked("moves", dict(moves=[move]))["moves"], [move])
        self.assertEqual(hands.checked("moves", dict(moves=[]))["moves"], [])


if __name__ == "__main__":
    unittest.main()
