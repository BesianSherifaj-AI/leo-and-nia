"""Which remembered sequence is offered: failures that outnumber the successes go on counting."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
PRINT = [{"do": "operate", "what": "printer", "op": "print", "name": "oak plank", "count": 4}]
REFILL = [{"do": "operate", "what": "printer", "op": "refill"}]
LATER = 30 + mindstore.HALF_LIFE + 1  # The twenty minutes after the last failure below are over.


class SkillRank(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(self.store.close)
        self.leo = self.store.mind(LEO)

    def skill(self, steps, intent, at, machine="printer", **more):
        return {"type": "skill", "machine": machine, "intent": intent, "steps": steps, "result": "ok", "at": at, **more}

    def worked(self, steps, *times, **more):
        self.leo.write([self.skill(steps, "print oak planks", at, **more) for at in times])

    def failed(self, steps, *times):
        self.worked(steps, *times, failed=True)

    def ranked(self, now=LATER, **more):
        return [r["steps"] for r in self.leo.skills("printer", "print oak planks", now, limit=5, **more)]

    def test_more_failures_than_successes_still_count_after_the_twenty_minutes(self):
        self.worked(PRINT, 1, 2, 10)
        self.worked(REFILL, 3, 4, 11)
        self.assertEqual(self.ranked(12), [REFILL, PRINT])
        self.failed(REFILL, *range(26, 31))
        self.assertEqual(self.ranked(), [PRINT, REFILL])

    def test_as_many_failures_as_successes_cost_nothing_after_the_twenty_minutes(self):
        """The case of test_mind_rank.py, test_replayed_failure_counts_once_and_ranks_below_a_clean_alternative."""
        self.worked(REFILL, 5)
        self.worked(PRINT, 9, 10)
        for at in (15, 16):
            self.failed(PRINT, at)
            self.assertEqual(self.ranked(17), [REFILL, PRINT])
            self.assertEqual(self.ranked(), [PRINT, REFILL])
        self.failed(PRINT, 17)
        self.assertEqual(self.ranked(), [REFILL, PRINT])

    def test_a_later_success_takes_the_penalty_away(self):
        self.worked(PRINT, 1, 2, 10)
        self.worked(REFILL, 3, 4, 11)
        self.failed(REFILL, *range(26, 31))
        self.assertEqual(self.ranked(), [PRINT, REFILL])
        self.worked(REFILL, 31)
        self.assertEqual(self.ranked(), [REFILL, PRINT])

    def test_secret_and_forgotten_sequences_stay_hidden(self):
        self.worked(PRINT, 1, 2, secret=True)
        self.worked(REFILL, 3)
        self.failed(REFILL, 20, 21)
        self.assertEqual(self.ranked(), [PRINT, REFILL])
        self.assertEqual(self.ranked(private=False), [REFILL])
        self.leo.write([{"type": "forget", "word": "oak planks", "at": 25}])
        self.assertEqual(self.ranked(), [])
        self.worked(PRINT, 28)
        self.assertEqual(self.ranked(), [PRINT])

    def test_pruned_and_stale_rows_stay_away(self):
        self.worked(PRINT, 1, 2)
        self.failed(PRINT, 3, 4, 5)
        for at in range(6, 6 + mindstore.SKILLS + 20):
            self.leo.write([self.skill([{**PRINT[0], "count": at}], "print lamps", at)])
        now = 6 + mindstore.SKILLS + 20 + mindstore.HALF_LIFE
        found = self.leo.skills("printer", "oak", now, limit=1000)
        self.assertEqual(len(found), mindstore.SKILLS)
        self.assertEqual(sum(r["steps"] == PRINT for r in found), 1)
        self.store.rebase(0)
        self.assertEqual(self.leo.skills("printer", "oak", now, limit=1000), [])

    def test_another_body_order_is_never_offered(self):
        self.leo.write([self.skill([{"do": "sit"}], "water the garden", at, "body") for at in range(1, 6)])
        self.assertEqual(self.leo.skills("body", "boil tea", 10), [])
        self.assertEqual(self.leo.recall("", "boil tea", 10, order="boil tea")["skills"], [])

    def test_the_same_body_order_said_politely_is_offered(self):
        self.leo.write([self.skill([{"do": "climb"}], "go up", 1, "body")])
        self.assertEqual(len(self.leo.recall("", "please go up", 2, order="please go up")["skills"]), 1)

    def test_without_words_the_most_used_and_recent_is_offered(self):
        self.leo.write([self.skill(PRINT, "print oak planks", 1), self.skill(REFILL, "refill the spools", 1),
                        self.skill(REFILL, "refill the spools", 2)])
        self.assertEqual(self.leo.skills("printer", "", 10)[0]["steps"], REFILL)


if __name__ == "__main__":
    unittest.main()
