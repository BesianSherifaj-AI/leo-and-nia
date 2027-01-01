import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_phone
import abilities
import act


class PhoneTest(unittest.TestCase):
    def test_prompt(self):
        self.assertLessEqual(len(ability_phone.MENU), 160)
        rules, text, form, _ = act.request("act", {})
        # They always read that they have a phone, the commands come with the phone in hand.
        self.assertIn(ability_phone.MENU, abilities.summary())
        self.assertIn("phone", abilities.summary(True))
        self.assertNotIn(ability_phone.HELP, rules)
        self.assertIn(ability_phone.form(), form["steps"]["items"]["anyOf"])
        rules, text, _, _ = act.request("act", {"phone": "Battery 73%"})
        self.assertIn(ability_phone.HELP, rules)
        self.assertIn("Battery 73%", text)
        self.assertNotIn("Battery 73%", rules)

    def test_world_help_offers_edits_only(self):
        guide = ability_phone.guide({"phone": "World"})
        self.assertIn("select id", guide)
        self.assertIn("move x y z", guide)
        self.assertNotRegex(guide, r"\b(block|model|plan)\b")


if __name__ == "__main__":
    unittest.main()
