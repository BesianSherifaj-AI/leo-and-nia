"""A forgotten prerequisite: the refusal names the one step that gets it."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import knowledge
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"


class Forgotten(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(self.store.close)
        self.store.mind(LEO).write([{"type": "observer", "cause": "same refusal", "evidence": {"step": "take"},
                                     "advice": "Put something down first.", "at": 3}])

    def told(self, **advice):
        return context.advice({"advice": advice})

    def test_a_printer_refusal_still_names_the_remedy(self):
        line = self.told(text="The step take was refused twice with the same answer.",
                         machine="printer", result="Cannot take it. Both hands are full.")
        self.assertIn("The way out:", line)
        self.assertIn("Put something down first", line)
        self.assertLessEqual(len(line), context.LIMITS["advice"][0])

    def test_a_prerequisite_refusal_names_the_step_that_gets_it(self):
        line = self.told(text="The workshop step was refused twice.",
                         machine="workshop",
                         result='- at the computer “workshop”: did not work out. The printer is occupied. Check its queue and tray.')
        self.assertIn("The way out:", line)
        self.assertIn(knowledge.prerequisites("workshop")[2]["get"], line)

    def test_knowledge_after_names_the_step_left_out(self):
        result = "Workshop error: Line 1 (build): Save this revision before building."
        self.assertEqual(knowledge.after("workshop", result), '{"sheet":"save"}')
        line = self.told(text="The build was refused twice.", machine="workshop", result=result)
        self.assertIn('{"sheet":"save"}', line)

    def test_a_phone_prerequisite_is_found_from_the_refusal_words(self):
        says = knowledge.rows("select says, get from prerequisite where subject = ? and says is not null", "phone")
        self.assertTrue(says)
        line = self.told(text="The phone step was refused twice.", machine="", result=says[0]["says"])
        self.assertIn("The way out:", line)
        self.assertIn(says[0]["get"], line)

    def test_advice_without_a_catalogue_match_adds_no_way_out(self):
        line = self.told(text="An order has been waiting while you do something of your own.", machine="", result="")
        self.assertNotIn("The way out:", line)

    def test_the_advice_block_stays_inside_its_limit_with_a_long_refusal(self):
        line = context.advice({"advice": {"text": "x" * 800, "machine": "printer",
                                          "result": "Cannot take it. Both hands are full. " + "y" * 400}}, small=True)
        self.assertLessEqual(len(line), context.LIMITS["advice"][1])


if __name__ == "__main__":
    unittest.main()
