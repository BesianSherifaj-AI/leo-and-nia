from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import abilities
import ability_drive


class Driving(unittest.TestCase):
    def test_help_and_choices(self):
        self.assertLessEqual(len(ability_drive.SUMMARY), 160)
        # The line that says they can drive is always there, the full text only at a vehicle.
        self.assertIn(ability_drive.SUMMARY, abilities.summary())
        self.assertIn("driving", abilities.summary(True))
        self.assertEqual(ability_drive.menu({}), "")
        self.assertIn("turn", ability_drive.menu({"atVehicle": True}))
        c = dict(people=["Nia"], rides=["Tide electric"], places=["pond"])
        choices = lambda: [row["properties"] for row in act.steps_schema(c, listed=True)["anyOf"]]
        self.assertTrue(any("passenger" in p["do"]["enum"] for p in choices()))
        point = next(p["points"]["items"]["items"] for p in choices() if "road" in p["do"]["enum"])
        self.assertEqual((point["minimum"], point["maximum"]), (-130, 130))
        self.assertTrue(all(p["x"] == p["z"] == point for p in choices() if "garage" in p["do"]["enum"]))
        c["riding"] = True
        self.assertTrue(any("honk" in p.get("command", {}).get("enum", []) for p in choices()))
        self.assertTrue(any("outer" in p.get("command", {}).get("enum", []) for p in choices()))
        self.assertTrue(any(p.get("x") == p.get("z") == point for p in choices() if "drive" in p["do"]["enum"]))
        act._check_references(c, [{"do": "drive", "to": "pond", "kmh": 8, "style": "careful"}])


if __name__ == "__main__":
    unittest.main()
