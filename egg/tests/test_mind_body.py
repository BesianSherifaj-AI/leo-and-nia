"""Body sequences: the order itself is the key."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
STEPS = [{"do": "take", "what": "apple"}, {"do": "give", "who": "You"}]


class Body(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)

    def row(self, intent, at=10, steps=STEPS, **more):
        return {"type": "skill", "machine": "body", "intent": intent, "steps": steps, "result": "Gave it", "at": at, **more}

    def offer(self, order, owner=LEO, now=20, **more):
        return context.request(self.store, {"op": "recall", "owner": owner, "order": order, "words": order, "time": now, **more})["skills"]

    def test_only_the_same_order_finds_it(self):
        self.store.mind(LEO).write([self.row("bring me the red apple.")])
        self.assertEqual(self.offer("Please bring me the red apple again")[0]["steps"], STEPS)
        self.assertEqual(self.offer("bring me the red apple")[0]["machine"], "body")
        for other in ("bring me the green apple", "bring me the apple", "do not bring me the red apple", "bring me 2 red apple", ""):
            self.assertEqual(self.offer(other), [], other)
        self.assertEqual(self.offer("bring me the red apple", NIA), [])

    def test_pointing_words_teach_nothing_and_hold_nothing_back(self):
        mind = self.store.mind(LEO)
        mind.write([self.row("bring it there"), self.row("bring me the cup")])
        self.assertEqual(mind.refused, 0)
        self.assertEqual(self.offer("bring it there"), [])
        self.assertEqual(len(self.offer("bring me the cup")), 1)

    def test_two_orders_with_the_same_steps_keep_their_own_place(self):
        self.store.mind(LEO).write([self.row("bring me the apple"), self.row("hand me the apple", 11, secret=True)])
        self.store.mind(LEO).write([self.row("hand me the apple", 12, failed=True)])
        self.assertEqual(len(self.offer("bring me the apple")), 1)
        self.assertEqual(self.offer("hand me the apple", private=True), [])
        self.assertEqual(self.offer("hand me the apple", now=12 + mindstore.HALF_LIFE + 1), [], "private stays private")
        self.assertEqual(len(self.offer("hand me the apple", now=12 + mindstore.HALF_LIFE + 1, private=True)), 1)

    def test_an_older_save_hides_it(self):
        self.store.mind(LEO).write([self.row("bring me the apple", 100)])
        self.store.rebase(50)
        self.assertEqual(self.offer("bring me the apple", now=50), [])


if __name__ == "__main__":
    unittest.main()
