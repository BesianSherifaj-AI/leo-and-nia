"""Relevance, recency and measured failures when choosing what to offer."""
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

    def test_replayed_failure_counts_once_and_ranks_below_a_clean_alternative(self):
        intent = "print oak planks"
        best = self.skill(PRINT, intent, 10, "Took four")
        self.leo.write([self.skill(REFILL, intent, 5), best, best])
        self.nia.write([best])
        failure = {**best, "failed": True, "result": "No stock", "seq": 7, "at": 15}
        for row in (failure, failure, {**failure, "seq": 8}):
            reply = self.store.handle({"op": "event", "owner": LEO, "rows": [row]})
            self.assertEqual(reply, {"stored": 1, "refused": 0})
        again = mindstore.Store(self.folder.name).mind(LEO)
        ranked = again.skills("printer", intent, 16, limit=2)
        self.assertEqual([r["steps"] for r in ranked], [REFILL, PRINT])
        self.assertEqual((ranked[1]["uses"], ranked[1]["result"]), (2, "Took four"))
        with self.store.session() as db:
            self.assertEqual(db.execute("select failed from skill_run where owner = ? and uses = 2", (LEO,)).fetchone()[0], 2)
        self.assertEqual(self.nia.skills("printer", intent, 16)[0]["steps"], PRINT)
        self.assertEqual(again.skills("printer", intent, 1300)[0]["steps"], PRINT)
        self.store.rebase(12)
        self.assertEqual(again.skills("printer", intent, 12)[0]["steps"], PRINT)

    def test_failure_cannot_create_a_skill_or_revive_a_stale_one(self):
        self.leo.write([self.skill(PRINT, "print", 20)])
        self.store.rebase(10)
        self.leo.write([{**self.skill(steps, "print", 11), "failed": True} for steps in (PRINT, REFILL)])
        with self.store.session() as db:
            self.assertEqual([tuple(r) for r in db.execute("select uses, stale, failed from skill_run")], [(1, 1, 0)])

    def test_opening_an_older_store_keeps_successes_and_migrates_failures(self):
        for version in ("original", "privacy", "failed"):
            with self.subTest(version=version), tempfile.TemporaryDirectory() as folder:
                old = mindstore.Store(folder)
                old.mind(LEO).write([self.skill(REFILL, "refill", 10),
                                     {"type": "task", "id": "j1", "status": "suspended", "at": 9}])
                with old.session() as db:
                    db.execute("alter table skill_run drop column failed_at")
                    if version == "failed":
                        db.execute("update skill_run set failed = 1")
                    else:
                        db.execute("alter table skill_run drop column failed")
                    if version == "original":
                        db.execute("alter table skill_run drop column secret")
                        db.execute("alter table task_context drop column secret")
                store = mindstore.Store(folder)
                self.assertFalse(store.off)
                leo = store.mind(LEO)
                self.assertEqual(bool(leo.skills("printer", "refill", 11)), version != "failed")
                if version == "original":
                    self.assertEqual(leo.recall("printer", "refill", 11, private=False), {"tasks": [], "skills": [], "social": []})
                    self.assertEqual(leo.tasks()[0]["id"], "j1")
                leo.write([{**self.skill(REFILL, "refill", 12), "failed": True}])
                self.assertEqual(leo.skills("printer", "refill", 13), [])
                leo.write([self.skill(REFILL, "refill", 14)])
                self.assertEqual(leo.skills("printer", "refill", 15)[0]["uses"], 2)

    def test_more_than_forty_sequences_do_not_evict_the_oldest(self):
        self.leo.write([self.skill([{**PRINT[0], "count": i}], "print", i) for i in range(1, 42)])
        self.assertEqual(len(self.leo.skills("printer", "print", 42, limit=50)), 41)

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
