"""The memory file of a world stays small however long the residents live: every table has its limit."""
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mindstore

LEO, NIA = "11111111-aaaa-4aaa-8aaa-111111111111", "22222222-bbbb-4bbb-8bbb-222222222222"
MANY = 3000


def task(i, status="done", **more):
    return {"type": "task", "id": f"j{i}", "machine": "printer", "title": f"print part {i}", "status": status,
            "summary": f"Queued part {i}.", "checkpoint": {"part": i}, "at": i, **more}


def skill(i, **more):
    return {"type": "skill", "machine": "printer", "intent": f"print part {i}", "steps": [{"do": "operate", "name": f"part {i}"}],
            "result": "Took 1", "at": i, **more}


def metric(i, **more):
    return {"type": "metric", "kind": ("act", "hear", "choose")[i % 3], "calls": 1, "chars": 10, "modelMs": 2, "at": i, **more}


def forget(i, word=None, **more):
    return {"type": "forget", "word": word or f"nothing{i}", "at": i, **more}


def talk(i, who="l", **more):
    return {"type": "social", "id": f"{who}{i}", "kind": "conversation", "status": "noted", "text": f"talk {i}", "at": i, **more}


def event(i):
    return {"type": "observer", "cause": "loop", "evidence": {"n": i}, "advice": "Try another way.", "at": i}


class Limits(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.store = mindstore.Store(self.folder)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)

    def put(self, mind, rows):
        rows = list(rows)
        for start in range(0, len(rows), 64):
            mind.write(rows[start:start + 64])
            self.assertEqual(mind.refused, 0)

    def rows(self, sql, *values):
        with closing(sqlite3.connect(self.folder / "mind.sqlite")) as db:
            return db.execute(sql, values).fetchall()

    def count(self, table, owner=LEO, where="1"):
        return self.rows(f"select count(*) from {table} where owner = ? and {where}", owner)[0][0]

    def ids(self, table, field, owner=LEO, where="1"):
        return {r[0] for r in self.rows(f"select {field} from {table} where owner = ? and {where}", owner)}

    # ---------- growth ----------
    def test_thousands_of_finished_tasks(self):
        for mind in (self.leo, self.nia):
            self.put(mind, (row for i in range(MANY) for row in (task(i, "open"), task(i))))
        for owner in (LEO, NIA):
            self.assertEqual(self.count("task_context", owner), mindstore.TASKS_DONE)
            self.assertEqual(self.count("task_history", owner), mindstore.TASKS_DONE)  # An earlier version goes with its task.
            self.assertEqual(self.ids("task_context", "task", owner), {f"j{i}" for i in range(MANY - mindstore.TASKS_DONE, MANY)})

    def test_thousands_of_sequences(self):
        for mind in (self.leo, self.nia):
            self.put(mind, map(skill, range(MANY)))
        for owner in (LEO, NIA):
            self.assertEqual(self.count("skill_run", owner), mindstore.SKILLS)

    def test_thousands_of_counts_keep_their_totals(self):
        for mind in (self.leo, self.nia):
            self.put(mind, map(metric, range(MANY)))
        for mind in (self.leo, self.nia):
            self.assertLessEqual(self.count("metric", mind.owner), mindstore.METRICS + 3)
            self.assertEqual({m["kind"]: (m["calls"], m["chars"], m["modelMs"]) for m in mind.metrics()},
                             {k: (MANY / 3, MANY / 3 * 10, MANY / 3 * 2) for k in ("act", "hear", "choose")})

    def test_thousands_of_forgotten_words(self):
        for mind in (self.leo, self.nia):
            self.put(mind, map(forget, range(MANY)))
        for owner in (LEO, NIA):
            self.assertEqual(self.ids("forgotten", "at", owner), set(range(MANY - mindstore.FORGOTTEN, MANY)))

    def test_thousands_of_talks_and_events(self):
        for mind, who in ((self.leo, "l"), (self.nia, "n")):
            self.put(mind, (talk(i, who) for i in range(MANY)))  # None is refused when the limit is reached.
            self.put(mind, map(event, range(MANY)))
        for owner in (LEO, NIA):
            self.assertEqual(self.count("social_seen", owner), mindstore.SOCIAL_OPEN)
            self.assertEqual(self.count("observer_event", owner), mindstore.EVENTS)
        self.assertEqual(self.rows("select count(*) from social")[0][0], 2 * mindstore.SOCIAL_OPEN)

    def test_a_store_from_before_comes_down_at_the_next_write(self):
        with closing(sqlite3.connect(self.folder / "mind.sqlite")) as db:
            db.executemany("insert into skill_run (owner, machine, intent, steps, result, at) values (?,'printer','x',?,'',?)",
                           [(LEO, f"[{i}]", i) for i in range(MANY)])
            db.commit()
        self.put(self.leo, [skill(MANY)])
        self.assertEqual(self.count("skill_run"), mindstore.SKILLS)

    # ---------- what is never pruned ----------
    def test_open_and_suspended_tasks_stay(self):
        keep = mindstore.TASKS_DONE + 20
        self.put(self.leo, (task(i, "open" if i % 2 else "suspended") for i in range(keep)))
        self.put(self.leo, (task(i) for i in range(keep, keep * 3)))
        self.assertEqual(self.count("task_context", where="status != 'done'"), keep)
        self.assertEqual(self.count("task_context", where="status = 'done'"), mindstore.TASKS_DONE)

    def test_sequences_go_least_used_then_oldest_and_only_over_the_limit(self):
        self.put(self.leo, map(skill, range(mindstore.SKILLS)))
        self.assertEqual(self.count("skill_run"), mindstore.SKILLS)  # At the limit everything is there.
        self.put(self.leo, [skill(0), skill(1)])                     # The two oldest worked a second time, long ago.
        self.put(self.leo, map(skill, range(mindstore.SKILLS, mindstore.SKILLS + 5)))
        left = self.ids("skill_run", "intent")
        self.assertTrue({"print part 0", "print part 1", f"print part {mindstore.SKILLS + 4}"} <= left)
        self.assertFalse({f"print part {i}" for i in range(2, 7)} & left)
        self.assertIn("print part 7", left)

    def test_a_new_sequence_is_learned_when_all_others_were_used_more(self):
        for _ in range(2):
            self.put(self.leo, map(skill, range(mindstore.SKILLS)))
        self.put(self.leo, (skill(i) for i in range(mindstore.SKILLS, mindstore.SKILLS + mindstore.SKILLS_NEW)))
        left = self.ids("skill_run", "intent")
        self.assertTrue({f"print part {i}" for i in range(mindstore.SKILLS, mindstore.SKILLS + mindstore.SKILLS_NEW)} <= left)

    def test_a_forgotten_word_stays_while_a_row_it_hides_exists(self):
        self.put(self.leo, [task(1, "suspended", title="print the lighthouse"), forget(2, "lighthouse")])
        self.put(self.leo, [skill(3, intent="make a windmill"), forget(4, "windmill")])
        self.put(self.leo, [talk(5, text="about the harbour", present=[NIA]), forget(6, "harbour")])
        self.put(self.leo, [{**event(7), "advice": "Leave the tractor."}, forget(8, "tractor")])
        self.put(self.leo, map(forget, range(10, MANY)))
        words = self.ids("forgotten", "word")
        self.assertTrue({"lighthouse", "windmill", "harbour", "tractor"} <= words)
        self.assertEqual(len(words), mindstore.FORGOTTEN)
        self.assertEqual((self.leo.tasks(), self.leo.skills("printer"), self.leo.social("harbour"), self.leo.events()), ([], [], [], []))
        self.assertEqual(len(self.nia.social("harbour")), 1)

    def test_a_forgotten_word_stays_while_an_earlier_version_could_come_back(self):
        self.put(self.leo, [task(1, "suspended", summary="The lighthouse is half done."), forget(2, "lighthouse"),
                            task(1, "suspended", summary="Now a fence.", at=5)])
        self.put(self.leo, map(forget, range(1000, 1000 + 2 * mindstore.FORGOTTEN)))
        self.store.rebase(3)
        self.assertEqual(self.leo.tasks(), [])

    def test_a_forgotten_word_goes_once_its_row_is_gone(self):
        self.put(self.leo, [task(1, title="print the lighthouse"), forget(2, "lighthouse")])
        self.put(self.leo, (task(i) for i in range(3, 3 + mindstore.TASKS_DONE)))
        self.put(self.leo, map(forget, range(1000, 1000 + mindstore.FORGOTTEN)))
        self.assertNotIn("lighthouse", self.ids("forgotten", "word"))

    # ---------- two residents ----------
    def test_one_residents_rows_neither_count_nor_go_for_the_other(self):
        few = lambda who: [task(0), skill(0), metric(0), forget(0), talk(0, who), event(0)]
        self.put(self.nia, few("n"))
        before = {t: self.rows(f"select * from {t} where owner = ?", NIA) for t in
                  ("task_context", "skill_run", "metric", "forgotten", "social_seen", "observer_event")}
        for make in (task, skill, metric, forget, talk, event):
            self.put(self.leo, map(make, range(1, 700)))
        for table, rows in before.items():
            self.assertEqual(self.rows(f"select * from {table} where owner = ?", NIA), rows, table)

    def test_a_shared_talk_stays_for_the_one_who_still_has_room(self):
        self.put(self.leo, [talk(0, text="about the harbour", present=[NIA])])
        self.put(self.leo, (talk(i) for i in range(1, 2 * mindstore.SOCIAL_OPEN)))
        self.assertEqual(self.leo.social("harbour"), [])
        self.assertEqual(self.nia.social("harbour")[0]["text"], "about the harbour")

    # ---------- an older save ----------
    def test_rows_of_a_later_save_take_no_places(self):
        for make, limit in ((task, mindstore.TASKS_DONE), (skill, mindstore.SKILLS), (talk, mindstore.SOCIAL_OPEN)):
            self.put(self.leo, map(make, range(100)))
            self.put(self.leo, map(make, range(1000, 1000 + limit - 100)))  # Full, and nothing pruned yet.
        self.store.rebase(100)
        live = lambda: (self.ids("task_context", "task", where="stale = 0"), self.ids("skill_run", "intent", where="stale = 0"),
                        self.ids("social s join social_seen n on n.id = s.id", "s.id", where="s.stale = 0"))
        before = live()
        self.assertEqual([len(ids) for ids in before], [100, 100, 100])
        self.put(self.leo, (make(i) for i in range(100, 180) for make in (task, skill, talk)))
        self.assertEqual(live(), ({f"j{i}" for i in range(180)}, {f"print part {i}" for i in range(180)}, {f"l{i}" for i in range(180)}))
        for table in ("task_context", "skill_run"):
            self.assertEqual(self.count(table, where="stale = 1"), mindstore.HIDDEN)
        self.assertEqual(self.count("social s join social_seen n on n.id = s.id", where="s.stale = 1"), mindstore.HIDDEN)

    def test_a_finished_task_within_the_limit_opens_again_in_an_older_save(self):
        self.put(self.leo, [task(1, "suspended"), task(1, at=50)])
        self.put(self.leo, (task(i) for i in range(51, 50 + mindstore.TASKS_DONE)))
        self.store.rebase(10)
        self.assertEqual([t["id"] for t in self.leo.tasks("suspended")], ["j1"])


if __name__ == "__main__":
    unittest.main()
