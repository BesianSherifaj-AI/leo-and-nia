from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import ability_drive


class Driving(unittest.TestCase):
    def test_help_and_choices(self):
        self.assertLessEqual(len(ability_drive.SUMMARY), 160)
        self.assertEqual(ability_drive.menu({}), ability_drive.SUMMARY)
        self.assertIn("turn", ability_drive.menu({"atVehicle": True}))
        c = dict(people=["Nia"], rides=["Tide electric"], places=["pond"])
        choices = lambda: [row["properties"] for row in act.steps_schema(c, listed=True)["anyOf"]]
        self.assertTrue(any("passenger" in p["do"]["enum"] for p in choices()))
        c["riding"] = True
        self.assertTrue(any("honk" in p.get("command", {}).get("enum", []) for p in choices()))
        act._check_references(c, [{"do": "drive", "to": "pond", "kmh": 8, "style": "careful"}])


if __name__ == "__main__":
    unittest.main()
