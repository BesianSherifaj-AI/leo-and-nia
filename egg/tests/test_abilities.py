"""New abilities are announced, readable in full, and never crowd a small model's memories out."""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import abilities, resident_help


class AbilityList(unittest.TestCase):
    def test_every_ability_is_named_and_has_full_help(self):
        self.assertTrue(abilities.ABILITIES)
        for name, module in abilities.ABILITIES.items():
            self.assertIn(name, abilities.summary(True))
            self.assertIn(name, abilities.summary())
            text = resident_help.help_for({}, name)
            self.assertGreater(len(text), len(module.SUMMARY.strip()) + 80, name)

    def test_the_short_list_stays_short(self):
        self.assertLess(len(abilities.summary(True)), 260)
        for line in abilities.summary().splitlines():
            self.assertLess(len(line), 190)

    def test_it_only_informs(self):
        self.assertEqual(abilities.help_for("no such thing"), "")
        self.assertNotIn("must", abilities.summary().lower())


if __name__ == "__main__":
    unittest.main()
