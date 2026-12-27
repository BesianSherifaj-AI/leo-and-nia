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

    def test_animals_out_of_view_are_known_and_can_be_named_by_kind(self):
        inside = {"people": ["You"], "small": [], "rides": [], "places": ["terrace"], "animals": [],
                  "animalNames": ["Milo", "Juniper", "dog", "cat"], "animalsElsewhere": "Milo (dog), Juniper (cat)"}
        self.assertEqual(ability_animals.facts(inside), ["Animals that live outside, not in view: Milo (dog), Juniper (cat)."])
        steps = [{"do": "go", "to": "terrace"}, {"do": "look", "at": "the dog"}, {"do": "go", "to": "Milo"},
                 {"do": "animal", "action": "pet", "animal": "Dog", "word": ""}]
        act._check_references(inside, steps)
        self.assertEqual([steps[1]["at"], steps[2]["to"]], ["dog", "Milo"])
        done = act.checked("act", inside, {"steps": steps, "then": "finished"}, str)
        self.assertEqual(done["steps"][3]["animal"], "dog")
        with self.assertRaises(act.UnresolvedReference):
            act._check_references(inside, [{"do": "go", "to": "horse"}])

    def test_measured_rows_come_from_the_eyes(self):
        near = {"animals": ["Milo"], "animalFacts": ["Milo (dog) 3.2 m away, sit, hunger 24/100"], "animalsElsewhere": ""}
        self.assertEqual(ability_animals.facts(near), ["Animals in view: Milo (dog) 3.2 m away, sit, hunger 24/100."])
        self.assertEqual(ability_animals.facts({}), [])


if __name__ == "__main__":
    unittest.main()
