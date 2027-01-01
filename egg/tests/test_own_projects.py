"""Own projects in the store, in the prompt and in the real answer form of the free-time turn."""
import re
import tempfile
import unittest
from pathlib import Path

import test_resident
import context
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
WEB = Path(__file__).resolve().parents[1] / "web" / "projects.js"
OPEN = re.search(r"export const OPEN='([^']+)'", WEB.read_text(encoding="utf8"))[1]


def project(ident="o1", text="Yard (plant 2 beds 0 of 2)", **more):
    return {"type": "social", "id": ident, "kind": "project", "text": text, "source": "own project", "at": 50, **more}


class Kept(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = mindstore.Store(folder.name)
        self.addCleanup(self.store.close)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)

    def test_only_the_maker_writes_progress_and_only_a_shared_one_is_seen(self):
        self.leo.write([project(present=[NIA]), project("o2", "Secret song (play 1 song 0 of 1)", private=True)])
        self.assertEqual([r["id"] for r in self.nia.social("yard song", 60)], ["o1"])
        self.leo.write([project(text="Yard (plant 2 beds 1 of 2)", present=[NIA])])
        self.assertIn("1 of 2", self.nia.social("yard", 60)[0]["text"])
        self.nia.write([project(text="Yard (plant 2 beds done)")])
        self.assertIn("1 of 2", self.leo.social("yard", 60)[0]["text"])

    def test_a_promise_keeps_its_words(self):
        row = {"type": "social", "id": "p1", "kind": "promise", "text": "a lamp", "to": NIA, "at": 50}
        self.leo.write([row])
        self.leo.write([{**row, "text": "two lamps"}])
        self.assertEqual(self.nia.social("lamp", 60)[0]["text"], "a lamp")

    def test_own_open_projects_take_no_place_from_a_promise(self):
        self.nia.write([{"type": "social", "id": "p1", "kind": "promise", "text": "a lamp", "to": LEO, "at": 10}])
        self.leo.write([project(f"o{i}", private=True) for i in range(3)])
        self.assertEqual([r["id"] for r in self.leo.recall(now=60)["social"]], ["p1"])


class Read(unittest.TestCase):
    def test_one_line_within_its_budget_and_none_without_a_project(self):
        self.assertEqual(context.blocks({}, "choose"), [])
        for small in (False, True):
            line, = context.blocks({"ownProjects": "“Yard”: " + "plant 2 beds 0 of 2; " * 60}, "choose", small)
            self.assertTrue(line.startswith("Your own projects: “Yard”"))
            self.assertLessEqual(len(line), context.LIMITS["projects"][small])

    def test_the_maker_and_the_other_read_who_it_belongs_to(self):
        row = {"kind": "project", "text": "Yard", "by": "Leo", "status": "open"}
        self.assertEqual(context._social({**row, "mine": True, "private": True}), "Your own project: Yard")
        self.assertEqual(context._social({**row, "mine": True}), "Your shared project: Yard")
        self.assertEqual(context._social({**row, "status": "kept"}), "Shared project with Leo: Yard (finished)")


class Answer(unittest.TestCase):
    def test_the_free_time_form_takes_a_project_with_steps(self):
        form = test_resident.ResidentTest("turn")
        form.setUp()
        self.addCleanup(form.doCleanups)
        going, drop = "go on with own project “Green corner”", "drop own project “A green corner behind the long garden wal”"
        options = ["draw", "nothing", OPEN, going, drop]
        raw = {"do": OPEN, "idea": "plant 2 beds; water 1 bed", "with": "Nia"}
        r = form.turn("choose", raw, options=options)
        self.assertEqual((r["do"], r["idea"], r["with"]), (OPEN, raw["idea"], "Nia"))
        for choice in (going, drop):
            self.assertEqual(form.turn("choose", {"do": choice}, options=options)["do"], choice)


if __name__ == "__main__":
    unittest.main()
