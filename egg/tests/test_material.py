"""The menu remains small and material choices survive normal act validation."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_material as ability
import act


class MaterialAbility(unittest.TestCase):
    def test_menu_and_help(self):
        self.assertLessEqual(len(ability.SUMMARY), 160)
        self.assertIn("drawing", ability.request({})[0])
        step = dict(do="material", recipe="help")
        act._check_references({}, [step])
        self.assertEqual(step["recipe"], "help")
        self.assertIn("alloy", ability.HELP)

    def test_no_implicit_action(self):
        self.assertEqual(ability.checked({"recipe": ""}), {"recipe": ""})
        with self.assertRaises(ValueError):
            ability.checked({"recipe": "[]"})

    def test_choice(self):
        recipe = '{"action":"save","base":"clay","name":"Blue tea","treat":"glaze","color":"#445599"}'
        step = dict(do="material", recipe=recipe)
        act._check_references({}, [step])
        self.assertEqual(step["recipe"], recipe)
        self.assertTrue(any(row["properties"]["do"]["enum"][0] == "material"
                            for row in act.steps_schema({}, listed=True)["anyOf"]))


if __name__ == "__main__":
    unittest.main()
