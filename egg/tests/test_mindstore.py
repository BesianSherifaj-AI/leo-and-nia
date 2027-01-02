"""The mind store keeps each resident's own rows apart, survives a restart and follows the loaded save."""
import inspect
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
PRINT = [{"do": "operate", "what": "printer", "op": "print", "name": "oak plank", "count": 4}, {"do": "operate", "what": "printer", "op": "take"}]


def task(status="open", at=10, **more):
    return {"type": "task", "id": "j7", "machine": "printer", "kind": "task", "title": "four oak planks", "status": status,
            "summary": "Queued #1, 4 oak plank. Next: take from the tray.", "checkpoint": {"queued": 1, "next": "take"},
            "results": ["Queued #1 4 oak plank for 16 units"], "at": at, **more}


class Stored(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(lambda: self.store.close())
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)

    def test_a_checkpoint_survives_a_restart_with_its_versions(self):
        self.leo.write([task(), task("suspended", 40)])
        self.store.close()
        again = mindstore.Store(self.folder.name)
        self.addCleanup(again.close)
        kept = again.mind(LEO).task("j7")
        self.assertEqual((kept["status"], kept["version"], kept["checkpoint"]["next"]), ("suspended", 2, "take"))
        self.assertEqual(again.mind(LEO).recall()["tasks"][0]["id"], "j7")

    def test_a_loaded_save_gives_its_row_numbers_out_again(self):
        project = {"type": "social", "id": "o1", "kind": "project", "text": "Quiet songs", "at": 6}
        status = lambda: [r["status"] for r in self.leo.social("quiet songs")]
        self.leo.write([{**project, "seq": 1}])
        # The world is saved here, at 6.1 s with number 1. These two come after it, and the second number is used in the same second.
        self.leo.write([{"type": "metric", "kind": "choose", "calls": 1, "chars": 9, "modelMs": 1, "at": 6, "seq": 2}])
        self.leo.write([{"type": "social", "id": "o1", "status": "dropped", "at": 69, "seq": 3}])
        self.assertEqual(status(), ["dropped"])
        self.nia.write([{**project, "id": "n1", "seq": 2}])
        self.store.handle({"op": "rebase", "time": 6.1, "taken": {LEO: 1, NIA: 2}})
        self.leo.write([{**project, "status": "open", "seq": 2}])
        self.assertEqual(status(), ["open"])
        # A row the save still holds as unconfirmed keeps its number, and counts once.
        def kept():
            with self.store.session() as db:
                return db.execute("select owner, seq from applied order by owner, seq").fetchall()
        self.assertEqual([tuple(r) for r in kept()], [(LEO, 1), (LEO, 2), (NIA, 2)])
        for odd in (None, [1], {LEO: "1"}, {LEO: True}, {LEO: 2 ** 70}, {LEO: -1}):
            self.store.handle({"op": "rebase", "time": 6.1, "taken": odd})
        self.assertEqual(len(kept()), 3)
        self.assertFalse(self.store.off)

    def test_nobody_reads_another_residents_rows(self):
        self.leo.write([task("suspended"), {"type": "skill", "machine": "printer", "intent": "print four oak planks", "steps": PRINT, "result": "Took 4 oak plank", "at": 30},
                        {"type": "social", "id": "s1", "kind": "lesson", "text": "The tray holds one print only", "private": True, "at": 31},
                        {"type": "observer", "cause": "same refusal", "evidence": {"step": "take", "times": 2}, "advice": "Put something down first.", "at": 32}])
        self.assertIsNone(self.nia.task("j7"))
        self.assertEqual(self.nia.tasks(), [])
        self.assertEqual(self.nia.skills("printer", "print oak planks"), [])
        self.assertEqual(self.nia.social("tray print"), [])
        self.assertEqual(self.nia.events(), [])
        self.assertEqual(self.nia.recall("printer", "print oak planks tray"), {"tasks": [], "skills": [], "social": []})
        self.assertEqual(self.store.handle({"op": "recall", "owner": NIA, "machine": "printer", "words": "tray print"}),
                         {"tasks": [], "skills": [], "social": []})
        self.assertEqual(len(self.leo.social("tray print")), 1)
        # A private row stays private even when the writer names somebody.
        self.leo.write([{"type": "social", "id": "s2", "kind": "promise", "text": "A surprise for Nia", "private": True, "to": NIA, "present": [NIA], "at": 33}])
        self.assertEqual(self.nia.social("surprise"), [])
        # Nia can neither close nor take over a row she is no part of.
        self.nia.write([{"type": "social", "id": "s1", "status": "dropped", "at": 40}])
        self.assertEqual(self.nia.refused, 1)
        self.assertEqual(self.leo.social("tray print")[0]["status"], "open")

    def test_every_read_of_the_api_carries_the_owner(self):
        for name, method in inspect.getmembers(mindstore.Mind, inspect.isfunction):
            source = inspect.getsource(method)
            if "select" in source and name not in ("_task", "_skill", "_social", "_observer", "_metric"):
                self.assertIn("owner = ?", source, name)
        with self.assertRaises(ValueError):
            self.store.handle({"op": "recall", "owner": "' or 1=1 --"})
        with self.assertRaises(ValueError):
            self.store.handle({"op": "recall"})

    def test_a_promise_is_shared_with_the_one_it_was_made_to(self):
        self.leo.write([{"type": "social", "id": "p1", "kind": "promise", "text": "Leo will print a lamp for Nia", "to": NIA, "source": "said at 12:04", "at": 50}])
        mine, hers = self.leo.social("lamp", 60)[0], self.nia.social("lamp", 60)[0]
        self.assertEqual((mine["mine"], hers["mine"], hers["by"], hers["status"]), (True, False, LEO, "open"))
        self.nia.write([{"type": "social", "id": "p1", "status": "kept", "at": 90}])
        self.assertEqual(self.leo.social("lamp", 95)[0]["status"], "kept")
        # An open promise is recalled without a matching word, a settled one is not.
        self.leo.write([{"type": "social", "id": "p2", "kind": "promise", "text": "Leo waters the garden tonight", "to": NIA, "at": 96}])
        self.assertEqual([r["id"] for r in self.nia.social("something else entirely", 100)], ["p2"])

    def test_a_sequence_that_worked_comes_back_for_the_same_intent(self):
        other = [{"do": "operate", "what": "printer", "op": "refill"}]
        self.leo.write([{"type": "skill", "machine": "printer", "intent": "refill the spools", "steps": other, "result": "Refilled 220 units", "at": 5},
                        {"type": "skill", "machine": "printer", "intent": "print four oak planks", "steps": PRINT, "result": "Took 4 oak plank", "at": 6},
                        {"type": "skill", "machine": "printer", "intent": "print oak planks again", "steps": PRINT, "result": "Took 4 oak plank", "at": 9}])
        found = self.leo.skills("printer", "Leo, print some oak planks", 10)
        self.assertEqual((found[0]["steps"], found[0]["uses"]), (PRINT, 2))
        self.assertEqual(self.leo.skills("workshop", "print oak planks"), [])

    def test_loading_an_older_save_hides_what_came_after_it(self):
        self.leo.write([task(at=10), task("suspended", 40),
                        {"type": "social", "id": "p1", "kind": "promise", "text": "Leo will print a lamp", "to": NIA, "at": 45},
                        {"type": "skill", "machine": "printer", "intent": "print", "steps": PRINT, "result": "Took 4", "at": 46}])
        self.assertEqual(self.store.handle({"op": "rebase", "time": 20})["hidden"], 2)
        back = self.leo.task("j7")
        self.assertEqual((back["status"], back["version"]), ("open", 1))
        self.assertEqual((self.leo.social("lamp"), self.nia.social("lamp"), self.leo.skills("printer", "print")), ([], [], []))
        self.leo.write([task("suspended", 30)])
        self.assertEqual(self.leo.task("j7")["version"], 2)

    def test_limits_and_wrong_rows(self):
        for bad in ({"type": "task", "id": "j1", "status": "lost"}, {"type": "skill", "machine": "printer", "steps": []},
                    {"type": "social", "id": "x", "kind": "gossip", "text": "", "at": 1}, {"type": "nothing"}, "row"):
            self.leo.write([bad])
            self.assertEqual(self.leo.refused, 1, bad)
        self.leo.write([{**task("suspended"), "checkpoint": {"a": "b" * 5000}}])
        self.leo.write([{**task("suspended"), "checkpoint": {"a": "b" * 7000}}])
        self.assertEqual(self.leo.refused, 1)
        self.leo.write([{**task("suspended", 50 + i), "id": "j" + str(i)} for i in range(20)])
        recall = self.leo.recall("printer", "anything", 80)
        self.assertEqual(len(recall["tasks"]), 3)
        self.assertLess(len(str(recall)), 2500)

    def test_a_damaged_file_switches_the_feature_off_and_nothing_else(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        (Path(folder.name) / "mind.sqlite").write_bytes(b"this is not a database at all" * 200)
        store = mindstore.Store(folder.name)
        self.assertTrue(store.off)
        self.assertEqual(store.handle({"op": "recall", "owner": LEO}), {"off": store.off})
        self.assertEqual(store.rebase(5), 0)

    def test_no_side_files_remain_beside_the_store(self):
        self.leo.write([task()])
        names = sorted(p.name for p in Path(self.folder.name).iterdir())
        self.assertEqual(names, ["mind.sqlite"])


class Batches(unittest.TestCase):
    """What the independent review found: one bad row, a batch sent twice, a private order, a number given out again."""

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.store = mindstore.Store(self.folder.name)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)

    def tearDown(self):
        self.folder.cleanup()

    def test_a_bad_row_holds_nothing_back_and_a_repeat_counts_once(self):
        rows = [{"type": "metric", "kind": "act", "calls": 2, "chars": 10, "at": 5, "seq": 1},
                {"type": "social", "id": "gone", "status": "kept", "at": 5, "seq": 2},           # a close for a row never stored
                {"type": "skill", "machine": "printer", "steps": [{"do": "operate", "name": "x" * 3000}], "at": 5, "seq": 3},  # too large
                {"type": "task", "id": "j9", "status": "suspended", "machine": "printer", "title": "Print", "summary": "Queued #1", "at": 5, "seq": 4}]
        for _ in range(5):
            self.assertEqual(self.store.handle({"op": "event", "owner": LEO, "rows": rows})["stored"], 4)
        self.assertEqual(sum(m["calls"] for m in self.leo.metrics()), 2)
        task = self.leo.task("j9")
        self.assertEqual((task["summary"], task["version"]), ("Queued #1", 1))

    def test_an_order_given_in_private_stays_out_of_turns_others_hear(self):
        self.leo.write([{"type": "task", "id": "j1", "status": "suspended", "machine": "printer", "title": "A surprise for Nia", "summary": "Queued #1", "secret": True, "at": 5},
                        {"type": "skill", "machine": "printer", "intent": "a surprise for Nia", "steps": [{"do": "operate", "what": "printer", "op": "take"}], "result": "Took 1", "secret": True, "at": 6}])
        heard = self.store.handle({"op": "recall", "owner": LEO, "machine": "printer", "words": "surprise", "time": 9, "task": "j1"})
        self.assertEqual((heard["tasks"], heard["skills"], heard["resume"]), ([], [], None))
        alone = self.store.handle({"op": "recall", "owner": LEO, "machine": "printer", "words": "surprise", "time": 9, "task": "j1", "private": True})
        self.assertEqual((len(alone["tasks"]), len(alone["skills"]), alone["resume"]["summary"]), (1, 1, "Queued #1"))

    def test_a_number_given_out_again_after_an_older_save_carries_the_new_words(self):
        self.leo.write([{"type": "social", "id": "p1", "kind": "promise", "text": "old promise", "to": NIA, "at": 50, "seq": 7}])
        self.store.rebase(20)
        self.assertEqual(self.nia.social("promise"), [])
        self.leo.write([{"type": "social", "id": "p1", "kind": "promise", "text": "new words for myself", "private": True, "at": 30, "seq": 7}])
        self.assertEqual([r["text"] for r in self.leo.social("words")], ["new words for myself"])
        self.assertEqual(self.nia.social("words promise"), [])


if __name__ == "__main__":
    unittest.main()
