"""Keep animal help short and expose only the measured local animal names."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_animals
import abilities
import act


class AnimalAbility(unittest.TestCase):
    def test_summary_and_help_are_discoverable(self):
        self.assertIn("animals", abilities.ABILITIES)
        self.assertLess(len(ability_animals.SUMMARY), 160)
        help_text = abilities.help_for("animals")
        for word in ("pet", "feed", "12 m", "trust", "3 seconds", "word"):
            self.assertIn(word, help_text)

    def test_checked_schema_uses_current_animals(self):
        rows = act.steps_schema({"people": ["You"], "small": ["apple"], "rides": [],
                                 "places": [], "animals": ["Milo", "Henny 1"]}, listed=True)["anyOf"]
        row = next(x for x in rows if x["properties"]["do"]["enum"] == ["animal"])
        self.assertEqual(row["properties"]["animal"]["enum"], ["Milo", "Henny 1"])
        self.assertEqual(row["properties"]["action"]["enum"], ["pet", "feed", "call", "tell", "lead", "play", "praise"])
        self.assertEqual(row["properties"]["word"]["maxLength"], 32)
        self.assertFalse(any("YOU SHOULD" in str(value).upper() for value in row.values()))

    def test_no_animals_means_no_invented_target(self):
        rows = act.steps_schema({"people": [], "small": [], "rides": [], "places": [], "animals": []}, listed=True)["anyOf"]
        self.assertFalse(any(row["properties"]["do"]["enum"] == ["animal"] for row in rows))


if __name__ == "__main__":
    unittest.main()
