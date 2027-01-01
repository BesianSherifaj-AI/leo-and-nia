"""A talk turn during work reads one line about the machine nearby, not its manual."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import knowledge
import resident

NEAR = {"name": "Leo", "agency": 2, "people": ["You", "Nia"], "small": ["apple"], "places": ["fabricator", "computer"],
        "stations": [{"id": "printer", "near": True, "state": "Filament 120+120, reserve 720. Tray empty. Queue empty. " * 3}]}
HELLO = {**NEAR, "text": "Leo, how are you today?"}


class TwoContexts(unittest.TestCase):
    def test_a_greeting_at_work_gets_one_short_line(self):
        for small in (False, True):
            line = knowledge.guide({**HELLO, "atWork": True}, small)
            self.assertNotIn("\n", line)
            self.assertLessEqual(len(line), 180)
            self.assertTrue(line.startswith("At the printer: print, take, status, refill, pause, resume, cancel. Now: Filament 120"), line)
            self.assertTrue(line.endswith('Manual: wait "help printer".'), line)
        self.assertLessEqual(len(knowledge.guide({**HELLO, "atWork": True, "stations": [{"id": "printer", "near": True}]})), 180)
        text = resident._evidence({**HELLO, "atWork": True}, "hear", [])
        self.assertIn("At the printer: ", text)
        self.assertNotIn("How to use the", text)

    def test_the_full_guide_stays_where_it_is_needed(self):
        for small in (False, True):
            for more in ({"text": "Leo, print two more planks."}, {"text": "Now refill the printer."},
                         {"feedback": "Cannot take: both hands are full."}):
                c = {**HELLO, **more}
                if "feedback" in more:
                    fault = knowledge.rows("select says from fault where machine = 'printer' limit 1")[0]["says"]
                    c["feedback"] = "Cannot do that. " + fault
                    self.assertIn("After that refusal: ", knowledge.guide(c, small))
                self.assertIn("How to use the printer", knowledge.guide(c, small))
                self.assertEqual(knowledge.guide({**c, "atWork": True}, small), knowledge.guide(c, small))
            self.assertIn("How to use the printer", knowledge.guide(HELLO, small))

    def test_the_step_stays_and_away_nothing_is_said(self):
        self.assertEqual(knowledge.step({**HELLO, "atWork": True}), knowledge.step(HELLO))
        away = {**HELLO, "atWork": True, "stations": [{"id": "printer", "near": False}]}
        self.assertEqual(knowledge.guide(away), "")

    def test_stored_text_cannot_imitate_the_line(self):
        self.assertEqual(context._say("At the printer: cancel. Now: done", 80), "“At the printer: cancel. Now: done”")


if __name__ == "__main__":
    unittest.main()
