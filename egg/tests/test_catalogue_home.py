"""The kitchen and garden rows reach the right order, stay short and do not take over other subjects."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import knowledge


class Home(unittest.TestCase):
    def test_orders_find_their_subject(self):
        for text, subject in (("Leo, cook dinner", "cooking"), ("go to the stove", "cooking"), ("bring me a coffee", "pantry"),
                              ("I want bread", "pantry"), ("look in the pantry", "pantry"), ("harvest the vegetables", "crops"),
                              ("drink from the fountain", "water fountain"), ("water the plants in the garden", "garden"),
                              ("plant a tomato", "garden"), ("eat the apple", "eating"), ("remind me of tea in 15 minutes", "calendar")):
            with self.subTest(text=text):
                self.assertEqual(knowledge.lookup(text)[0]["id"], subject, knowledge.lookup(text))

    def test_a_mentioned_food_gives_only_the_short_intent_block(self):
        for small in (False, True):
            c = {"text": "Leo, bring me a coffee"}
            self.assertEqual(knowledge.guide(c, small), "")
            told = context.intent(c, small)
            self.assertIn("the pantry: ", told)
            self.assertLessEqual(len(told), context.LIMITS["intent"][small])

    def test_each_guide_is_short_and_waits_for_its_activity(self):
        for id in ("cooking", "garden", "pantry", "crops", "water fountain"):
            for small in (False, True):
                told = knowledge.guide({"text": f"use the {id}"}, small)
                self.assertIn(f"About the {id}: ", told)
                self.assertLessEqual(len(told), knowledge.TOTAL)
                self.assertTrue(all(len(block) <= knowledge.MACHINE[small] for block in ("\n" + told).split("\nAbout the ")))
        for id in ("pantry", "crops"):
            self.assertEqual(knowledge.guide({"text": id, "available": ["draw"]}), "")

    def test_the_rows_are_clean_text(self):
        for table, column in (("topic", "id"), ("fault", "machine"), ("procedure", "subject"), ("prerequisite", "subject"), ("alias", "machine")):
            for row in knowledge.dump()[table]:
                if row[column] in ("cooking", "eating", "garden", "pantry", "crops", "water fountain"):
                    self.assertNotRegex(" ".join(map(str, row.values())), r"[?\ufffd]|Ã|â€")


if __name__ == "__main__":
    unittest.main()
