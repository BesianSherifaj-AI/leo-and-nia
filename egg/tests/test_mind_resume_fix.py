"""A forgotten word stays hidden when the task that carried it goes on."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"


class ResumeAfterForget(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = mindstore.Store(folder.name)
        self.event({"type": "task", "id": "j1", "title": "cook something nice", "status": "suspended", "summary": "Stirring carrot velvet.",
                    "results": ["velvet begun"], "checkpoint": {"left": ["cook velvet"]}, "at": 10})

    def event(self, *rows):
        answer = context.request(self.store, {"op": "event", "owner": LEO, "rows": list(rows)})
        self.assertEqual(answer["refused"], 0)

    def task(self):
        return context.request(self.store, {"op": "recall", "owner": LEO, "time": 90, "private": True, "task": "j1"})["resume"]

    def forget(self, word="velvet", at=20):
        self.event({"type": "forget", "word": word, "at": at})

    def test_a_status_row_does_not_bring_the_old_words_back(self):
        self.forget()
        for at, status in ((30, "open"), (40, "suspended"), (50, "open")):
            self.event({"type": "task", "id": "j1", "status": status, "at": at})
            self.assertNotIn("velvet", str(self.task()))
        self.assertEqual(self.task()["title"], "cook something nice")

    def test_a_status_row_from_before_the_word_is_hidden_as_well(self):
        self.event({"type": "task", "id": "j1", "status": "open", "at": 15})
        self.forget()
        self.assertIsNone(self.task())
        self.event({"type": "task", "id": "j1", "status": "suspended", "at": 30})
        self.assertNotIn("velvet", str(self.task()))

    def test_a_new_summary_counts_and_brings_no_old_part_along(self):
        self.forget()
        self.event({"type": "task", "id": "j1", "status": "suspended", "summary": "Two bowls are ready.", "at": 30})
        found = self.task()
        self.assertEqual(found["summary"], "Two bowls are ready.")
        self.assertNotIn("velvet", str(found))

    def test_a_forgotten_title_is_not_inherited(self):
        self.forget("nice")
        self.event({"type": "task", "id": "j1", "status": "open", "at": 30})
        self.assertNotIn("nice", str(self.task()))

    def test_another_word_leaves_it(self):
        self.forget("lighthouse")
        self.event({"type": "task", "id": "j1", "status": "open", "at": 30})
        self.assertIn("velvet", self.task()["summary"])

    def test_an_older_save_has_the_words_again(self):
        self.forget()
        self.event({"type": "task", "id": "j1", "status": "open", "at": 30})
        context.request(self.store, {"op": "rebase", "time": 25})
        self.assertIsNone(self.task())
        context.request(self.store, {"op": "rebase", "time": 15})
        self.assertEqual(self.task()["summary"], "Stirring carrot velvet.")


if __name__ == "__main__":
    unittest.main()
