"""An adapted body memory is an untried suggestion for a visible edible item."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import context
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
NIA = "22222222-bbbb-4bbb-8bbb-222222222222"


class Similar(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = mindstore.Store(folder.name)

    def learn(self, colour="red", steps=None, **more):
        self.store.mind(LEO).write([dict(type="skill", machine="body", intent=f"eat the {colour} apple",
            steps=steps or [{"do": "take", "what": f"{colour} apple"}, {"do": "eat"}],
            result="ate the original", at=10, **more)])

    def offer(self, order="eat the green apple", owner=LEO, **more):
        return context.request(self.store, dict(op="recall", owner=owner, order=order, time=20,
                               **({"foods": ["Green Apple"]} | more)))["skills"]

    def test_rebind_and_describe(self):
        self.learn()
        rows = self.offer()
        self.assertEqual(rows[0]["steps"], [{"do": "take", "what": "Green Apple"}, {"do": "eat"}])
        self.assertEqual(rows[0]["uses"], 0)
        prompt = " ".join(context.blocks({"recall": {"skills": rows}}, "hear"))
        self.assertIn("Untried for this object", prompt)
        self.assertNotIn("ate the original", prompt)
        self.assertEqual(self.offer(order="eat the red apple")[0]["uses"], 1)

    def test_presence_and_intent(self):
        self.learn()
        for foods in (None, [], ["green pear"], ["Green Apple", "green apple"], "green apple"):
            self.assertEqual(self.offer(foods=foods), [])
        for order in ("take the green apple", "do not eat the green apple", "eat the green pear", "eat it"):
            self.assertEqual(self.offer(order), [])

    def test_exact_wins(self):
        self.learn()
        self.learn()
        self.learn("green")
        self.assertEqual(self.offer()[0]["intent"], "eat the green apple")
        self.assertEqual(self.offer()[0]["uses"], 1)

    def test_privacy(self):
        self.learn(secret=True)
        self.assertEqual(self.offer(), [])
        self.assertTrue(self.offer(private=True))
        self.assertEqual(self.offer(owner=NIA, private=True), [])

    def test_forget_and_failed(self):
        self.learn()
        self.learn(failed=True)
        self.assertEqual(self.offer(), [])
        self.learn()
        self.store.mind(LEO).write([dict(type="forget", word="apple", at=15)])
        self.assertEqual(self.offer(), [])

    def test_unrelated_step_never_rebound(self):
        self.learn(steps=[{"do":"go","to":"table"},{"do":"take","what":"red apple"},{"do":"eat"}])
        self.assertEqual(self.offer(), [])
