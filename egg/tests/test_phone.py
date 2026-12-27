import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_phone
import act


class PhoneTest(unittest.TestCase):
    def test_prompt(self):
        self.assertLessEqual(len(ability_phone.MENU), 160)
        rules, text, form, _ = act.request("act", {})
        self.assertIn(ability_phone.MENU, rules)
        self.assertNotIn(ability_phone.HELP, rules)
        self.assertIn(ability_phone.form(), form["steps"]["items"]["anyOf"])
        rules, text, _, _ = act.request("act", {"phone": "Battery 73%"})
        self.assertIn(ability_phone.HELP, rules)
        self.assertIn("Battery 73%", text)
        self.assertNotIn("Battery 73%", rules)


if __name__ == "__main__":
    unittest.main()
