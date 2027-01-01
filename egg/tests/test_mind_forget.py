"""A word a resident was told to forget hides that resident's stored rows, and nobody else's."""
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
STEPS = [{"do": "operate", "what": "printer", "op": "print", "name": "lighthouse lamp", "count": 1}]


def rows(at=10):
    return [{"type": "task", "id": "j1", "machine": "printer", "title": "print the lighthouse lamp", "status": "suspended", "summary": "Queued one.", "at": at},
            {"type": "task", "id": "j2", "machine": "printer", "title": "print planks", "status": "suspended", "summary": "Queued two.", "at": at},
            {"type": "skill", "machine": "printer", "intent": "print the lamp", "steps": STEPS, "result": "Took 1", "at": at},
            {"type": "social", "id": "s1", "kind": "promise", "text": "I will paint the lighthouse", "to": NIA, "at": at}]


class Forget(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.store = mindstore.Store(self.folder)

    def event(self, owner, *batch):
        return context.request(self.store, {"op": "event", "owner": owner, "rows": list(batch)})

    def recall(self, owner=LEO, **more):
        return context.request(self.store, {"op": "recall", "owner": owner, "stations": ["printer"], "near": "printer", "words": "lighthouse lamp", "time": 30, "private": True, **more})

    def forget(self, word="lighthouse", at=20, owner=LEO):
        return self.event(owner, {"type": "forget", "word": word, "at": at, "seq": 99})

    def test_every_kind_of_row_is_hidden_from_that_resident_only(self):
        self.event(LEO, *rows())
        self.assertEqual(len(self.recall()["tasks"]), 2)
        self.assertEqual(self.forget(), {"stored": 1, "refused": 0})
        found = self.recall(task="j1")
        self.assertEqual(([t["id"] for t in found["tasks"]], found["skills"], found["social"], found["resume"]), (["j2"], [], [], None))
        self.assertEqual(self.recall(NIA)["social"][0]["id"], "s1")

    def test_a_forgotten_promise_can_still_be_closed_for_the_other(self):
        self.event(LEO, *rows())
        self.forget()
        self.assertEqual(self.event(LEO, {"type": "social", "id": "s1", "status": "kept", "at": 25})["refused"], 0)
        self.assertEqual(self.recall(NIA)["social"][0]["status"], "kept")
        self.assertEqual(self.recall()["social"], [])

    def test_all_words_must_be_there_and_a_short_word_matches_nothing(self):
        self.event(LEO, *rows())
        self.forget("lighthouse fence")
        self.forget("TV")
        self.assertEqual(len(self.recall()["tasks"]), 2)

    def test_what_happens_afterwards_can_be_recalled_again(self):
        self.event(LEO, *rows())
        self.forget()
        self.event(LEO, rows(25)[2])
        self.assertEqual(len(self.recall()["skills"]), 1)

    def test_it_lasts_over_a_restart_and_an_older_save_undoes_only_later_forgetting(self):
        self.event(LEO, *rows())
        self.forget()
        self.store = mindstore.Store(self.folder)
        context.request(self.store, {"op": "rebase", "time": 22})
        self.assertEqual([t["id"] for t in self.recall()["tasks"]], ["j2"])  # Saved after the word was forgotten.
        context.request(self.store, {"op": "rebase", "time": 15})
        self.assertEqual(len(self.recall()["tasks"]), 2)  # In that save it was not forgotten yet.

    def test_forgetting_twice_keeps_the_earlier_time_for_an_older_save(self):
        self.event(LEO, *rows())
        self.forget()
        self.event(LEO, {"type": "forget", "word": "lighthouse", "at": 40, "seq": 100})
        context.request(self.store, {"op": "rebase", "time": 30})
        self.assertEqual([t["id"] for t in self.recall()["tasks"]], ["j2"])

    def test_a_store_from_before_learns_to_forget(self):
        self.event(LEO, *rows())
        db = sqlite3.connect(Path(self.folder) / "mind.sqlite")
        db.execute("drop table if exists forgotten")
        db.close()
        self.store = mindstore.Store(self.folder)
        self.forget()
        self.assertEqual(self.recall()["social"], [])

    def test_a_damaged_or_missing_file_answers_off(self):
        (Path(self.folder) / "mind.sqlite").write_bytes(b"not a database" * 200)
        self.assertIn("off", self.event(LEO, {"type": "forget", "word": "lighthouse", "at": 1}))
        (Path(self.folder) / "mind.sqlite").unlink()
        self.store.off = ""
        self.assertIn("off", self.forget())


if __name__ == "__main__":
    unittest.main()
