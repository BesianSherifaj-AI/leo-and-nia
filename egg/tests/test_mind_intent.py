"""Retrieval by intent: the catalogue block for what this turn is trying to do."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import knowledge
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
ORDER = "Leo, print four oak planks"


class Intent(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(self.store.close)

    def test_a_printer_order_without_a_guide_gets_purpose_prerequisite_and_first_step(self):
        self.assertEqual(knowledge.guide({"text": ORDER}), "")
        lines = context.blocks({"text": ORDER}, "act")
        text = "\n".join(lines)
        self.assertIn("For this order, the printer:", text)
        self.assertIn(knowledge.lookup(ORDER)[0]["purpose"][:40], text)
        need = knowledge.prerequisites("printer")[0]
        self.assertIn(need["needs"], text)
        self.assertIn(need["get"], text)
        self.assertIn(knowledge.procedure("printer")[0]["step"], text)
        self.assertLessEqual(len(text), context.LIMITS["intent"][0])
        self.assertLessEqual(sum(len(line) + 1 for line in lines), context.WHOLE[0])

    def test_the_same_order_adds_nothing_when_the_machine_guide_is_already_shown(self):
        near = {"text": ORDER, "stations": [{"id": "printer", "near": True, "state": "Tray empty."}]}
        self.assertIn("How to use the printer:", knowledge.guide(near))
        self.assertEqual(context.intent(near), "")
        far = {"text": ORDER, "stations": [{"id": "printer", "near": False}]}
        self.assertIn("How to use the printer:", knowledge.guide(far))
        self.assertEqual(context.intent(far), "")

    def test_a_weak_match_adds_nothing(self):
        for words in ("", "the", "something random xyz", "hello there"):
            found = knowledge.lookup(words)
            if found:
                self.assertLess(found[0]["score"], context.STRONG, words)
            self.assertEqual(context.intent({"text": words}), "", words)
            self.assertEqual(context.blocks({"text": words}, "act"), [])

    def test_a_named_topic_that_the_guide_already_tells_is_not_repeated(self):
        c = {"text": "Go to the workshop"}
        self.assertIn("About the workshop:", knowledge.guide(c))
        self.assertEqual(context.intent(c), "")

    def test_work_words_without_a_guide_still_retrieve_the_topic(self):
        c = {"text": "Fix that machine"}
        self.assertEqual(knowledge.guide(c), "")
        text = context.intent(c)
        self.assertIn("workshop", text)
        self.assertIn(knowledge.prerequisites("workshop")[0]["needs"], text)

    def test_the_first_unmet_prerequisite_follows_what_the_turn_already_shows(self):
        free = context.intent({"text": ORDER})
        self.assertIn("Enough free units on the spools.", free)
        held = context.intent({"text": "send a message", "heldNames": ["phone"]})
        self.assertNotIn("The phone is in your hand.", held)
        empty = context.intent({"text": "send a message"})
        self.assertIn("The phone is in your hand.", empty)

    def test_the_block_counts_against_the_turn_limit_and_stays_short_for_a_small_model(self):
        long = ORDER + " " + ("please " * 80)
        roomy = context.intent({"text": long})
        small = context.intent({"text": long}, small=True)
        self.assertLessEqual(len(roomy), context.LIMITS["intent"][0])
        self.assertLessEqual(len(small), context.LIMITS["intent"][1])
        stuffed = {"text": ORDER, "recall": {"resume": {"title": "x" * 200, "summary": "y" * 2000},
                                            "skills": [{"machine": "printer", "intent": "z" * 200, "steps": [{"do": "wait"}], "result": "ok"}],
                                            "social": [{"kind": "promise", "text": "w" * 300, "mine": True, "status": "open", "by": LEO}],
                                            "tasks": [{"title": "t" * 80}] * 3}}
        lines = context.blocks(stuffed, "act")
        self.assertLessEqual(sum(len(line) + 1 for line in lines), context.WHOLE[0])
        self.assertLessEqual(sum(len(line) + 1 for line in context.blocks(stuffed, "act", True)), context.WHOLE[1])

    def test_the_store_is_open_beside_the_catalogue(self):
        self.store.mind(LEO).write([{"type": "task", "id": "j1", "status": "suspended", "title": "four oak planks",
                                     "summary": "Queued #1", "machine": "printer", "at": 4}])
        found = self.store.handle({"op": "recall", "owner": LEO, "machine": "printer", "words": ORDER, "time": 5})
        lines = context.blocks({"text": ORDER, "recall": found}, "act")
        self.assertTrue(any(line.startswith("For this order, the printer:") for line in lines))
        self.assertTrue(any("Put aside for later:" in line for line in lines))


if __name__ == "__main__":
    unittest.main()
