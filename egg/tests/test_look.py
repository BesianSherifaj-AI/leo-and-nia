"""Offline checks for real constrained replies. No running model or loaded world."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_look
import resident
with patch.dict(sys.modules, inference=SimpleNamespace()):
    import life


class EyeAnswers(unittest.TestCase):
    def test_form_and_on_demand_help(self):
        self.assertLessEqual(len(ability_look.MENU), 160)
        calls = []
        def decide(messages, schema, **kwargs):
            self.assertTrue(resident._fits({"wait": "eyes closer Nia"}, schema))
            calls.append(str(messages))
            return {"wait": "eyes closer Nia"}
        c = dict(agency=2, name="Leo", peer="Nia", cast=["Nia"], source="host", people=["Nia"],
                 attention={"targets": [{"id": "person:Nia", "label": "Nia"}]}, text="What can you see?")
        with patch.object(life, "inference", SimpleNamespace(room=lambda: 16000, decide=decide)):
            for ctx in (c, dict(c, help="eyes")):
                out = life.think("hear", ctx)
                self.assertEqual(out["edits"], [{"eyes": "closer Nia"}])
                self.assertEqual((out["mode"], out["seconds"]), ("later", 1))
        self.assertIn("eyes closer ID", calls[0])
        self.assertNotIn("follow visible gaze", calls[0])
        self.assertIn("follow visible gaze", calls[1])

    def test_invalid_and_motor_delay(self):
        for cmd in ("teleport", "contact", "search", "look " + "x"*110):
            with self.assertRaises(ValueError):
                ability_look.request(cmd)
        self.assertEqual(ability_look.request("back")[2], 3)


if __name__ == "__main__":
    unittest.main()
