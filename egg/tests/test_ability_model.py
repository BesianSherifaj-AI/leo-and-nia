import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_model
import act


class ModelTests(unittest.TestCase):
    def test_scope(self):
        self.assertLessEqual(len(ability_model.SUMMARY), 160)
        self.assertLessEqual(len(ability_model.HELP.split()), 900)
        rules, task, fields, _ = act.request("code", {"app": "model", "modelDraft": {"summary": "1 bore"}})
        self.assertIn("1 bore", task)
        self.assertIn("model print", fields["do"]["enum"])
        self.assertNotIn("import", fields["do"]["enum"])
        self.assertIn("sweep", rules)
        normal = act.request("code", {"app": "code"})[0]
        self.assertIn(ability_model.SUMMARY, normal)
        self.assertNotIn(ability_model.HELP, normal)


if __name__ == "__main__":
    unittest.main()
