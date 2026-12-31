"""Skills and social rows ranked by relevance times recency; a failed last reuse is not offered."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import knowledge
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
PRINT = [{"do": "operate", "what": "printer", "op": "print", "name": "oak plank", "count": 4},
         {"do": "operate", "what": "printer", "op": "take"}]
REFILL = [{"do": "operate", "what": "printer", "op": "refill"}]


class Rank(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(self.store.close)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)
        self.assertEqual(knowledge.lookup("print oak planks")[0]["id"], "printer")

    def skill(self, steps, intent, at, result="ok"):
        return {"type": "skill", "machine": "printer", "intent": intent, "steps": steps, "result": result, "at": at}

    def test_a_sequence_that_worked_more_often_and_more_recently_wins(self):
        self.leo.write([self.skill(REFILL, "print oak planks", 10),
                        self.skill(PRINT, "print oak planks", 20),
                        self.skill(PRINT, "print oak planks", 30)])
        found = self.leo.skills("printer", "print oak planks", 40)
        self.assertEqual(found[0]["steps"], PRINT)
        self.assertEqual(found[0]["uses"], 2)
        older = self.leo.skills("printer", "print oak planks", 4000, limit=2)
        self.assertEqual(older[0]["steps"], PRINT)

    def test_the_more_recent_of_two_equal_sequences_wins(self):
        self.leo.write([self.skill(REFILL, "refill the printer", 10),
                        self.skill(PRINT, "refill the printer", 800)])
        found = self.leo.skills("printer", "refill the printer", 810, limit=2)
        self.assertEqual(found[0]["steps"], PRINT)

    def test_a_sequence_whose_last_reuse_failed_is_not_offered(self):
        self.leo.write([self.skill(PRINT, "print oak planks", 10),
                        self.skill(REFILL, "refill the printer", 11)])
        self.assertEqual(self.leo.skills("printer", "print oak planks", 12)[0]["steps"], PRINT)
        self.leo.write([{**self.skill(PRINT, "print oak planks", 13, "Cannot take it. Both hands are full."), "failed": True}])
        found = self.leo.skills("printer", "print oak planks", 14)
        self.assertEqual(found[0]["steps"], REFILL)
        self.leo.write([self.skill(PRINT, "print oak planks", 15, "Took 4 oak plank")])
        self.assertEqual(self.leo.skills("printer", "print oak planks", 16)[0]["steps"], PRINT)
        self.assertEqual(self.leo.skills("printer", "print oak planks", 16)[0]["uses"], 2)

    def test_ok_false_on_the_same_skill_row_also_marks_a_failed_reuse(self):
        self.leo.write([self.skill(PRINT, "print oak planks", 10)])
        self.leo.write([{**self.skill(PRINT, "print oak planks", 12), "ok": False}])
        self.assertEqual(self.leo.skills("printer", "print oak planks", 13), [])

    def test_social_rows_prefer_shared_words_then_recency(self):
        self.leo.write([
            {"type": "social", "id": "a", "kind": "lesson", "text": "oak planks from the printer tray", "at": 10},
            {"type": "social", "id": "b", "kind": "lesson", "text": "the garden beds need water", "at": 90},
            {"type": "social", "id": "c", "kind": "lesson", "text": "oak planks again", "at": 80},
        ])
        found = self.leo.social("oak planks printer", 100)
        self.assertEqual(found[0]["id"], "a")
        recent = self.leo.social("oak planks", 100)
        self.assertEqual(recent[0]["id"], "c")

    def test_recall_uses_the_same_rank_and_hides_a_failed_reuse(self):
        self.leo.write([self.skill(PRINT, "print oak planks", 10)])
        heard = self.store.handle({"op": "recall", "owner": LEO, "machine": "printer", "words": "print oak planks", "time": 12})
        self.assertEqual(heard["skills"][0]["steps"], PRINT)
        self.leo.write([{**self.skill(PRINT, "print oak planks", 13), "failed": True}])
        heard = self.store.handle({"op": "recall", "owner": LEO, "machine": "printer", "words": "print oak planks", "time": 14})
        self.assertEqual(heard["skills"], [])
        self.assertEqual(self.nia.skills("printer", "print oak planks", 14), [])


if __name__ == "__main__":
    unittest.main()
