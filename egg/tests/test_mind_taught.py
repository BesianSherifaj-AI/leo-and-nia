import re
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import context
import mindstore
from resident_help import help_for

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
NIA = "22222222-bbbb-4bbb-8bbb-222222222222"
ORDER = "eat the red apple"
STEPS = [{"do": "take", "what": "red apple"}, {"do": "eat"}]


class Taught(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.store = mindstore.Store(self.folder)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)
        self.success = dict(type="skill", machine="body", intent=ORDER, steps=STEPS, result="Ate it", at=1)
        self.lesson = dict(type="teach", to=NIA, intent=ORDER, said="take red apple, then eat", at=2)

    def offer(self, resident):
        return resident.recall(order=ORDER, now=10, private=False)["skills"]

    def test_the_help_page_names_the_sentence_that_teaches(self):
        text = help_for({}, "teach")
        self.assertEqual(text, help_for({}, "say"))
        self.assertTrue(text.startswith("say (text="), text)
        muted = help_for({"muted": True}, "say")
        self.assertTrue(muted.startswith("say unavailable. "), muted)
        for alias in ("teach", "Teach", "Say"):
            self.assertEqual(help_for({}, alias), text)
            self.assertEqual(help_for({"muted": True}, alias), muted)
        said = re.search('“(NAME, to SKILL: .+?)”', text)
        self.assertIsNotNone(said, text)
        line = said[1].replace("NAME", "Nia").replace("SKILL", ORDER)
        # The same form that egg/web/life.js listens for.
        intent, steps = re.fullmatch(r"Nia, to ([^:]{1,240}): (.+?)\.?", line).groups()
        self.leo.write([self.success])
        self.leo.write([{**self.lesson, "intent": intent, "said": steps}])
        self.assertEqual([r["told"] for r in self.offer(self.nia)], [True])
        for kind in ("act", "hear"):
            self.assertNotIn("NAME, to SKILL", " ".join(context.blocks({}, kind)))

    def test_learning_and_results_remain_personal(self):
        self.leo.write([self.success])
        self.assertEqual(self.offer(self.nia), [])
        self.leo.write([self.lesson, self.lesson])
        row, = self.offer(self.nia)
        self.assertEqual((row["told"], row["uses"], row["result"], row["steps"]), (True, 0, "", STEPS))
        self.assertIn("Untried by you", " ".join(context.blocks({"recall": {"skills": [row]}}, "act")))
        self.nia.write([{**self.lesson, "to": LEO}])
        self.assertEqual(self.nia.refused, 1)
        self.nia.write([{**self.success, "failed": True, "at": 3}])
        self.leo.write([{**self.lesson, "at": 4}])
        self.assertEqual(self.offer(self.nia), [])
        self.assertEqual(self.offer(self.leo)[0]["uses"], 1)
        self.nia.write([{**self.success, "result": "I ate mine", "at": 5}])
        self.leo.write([{**self.lesson, "at": 6}])
        mine, = self.offer(self.nia)
        self.assertEqual((mine["uses"], mine["result"]), (1, "I ate mine"))
        self.assertNotIn("told", mine)
        self.assertEqual(self.offer(self.leo)[0]["result"], "Ate it")

    def test_no_transfer_of_secret_forgotten_inexact_or_unconfirmed_claims(self):
        self.leo.write([self.lesson])
        self.assertEqual(self.leo.refused, 1)
        self.leo.write([{**self.success, "secret": True}, self.lesson])
        self.assertEqual(self.leo.refused, 1)
        self.leo.write([self.success, {**self.lesson, "said": "eat"}, {**self.lesson, "private": True},
                        {**self.lesson, "at": 0}, {**self.lesson, "to": LEO}])
        self.assertEqual(self.leo.refused, 4)
        self.leo.write([{"type": "forget", "word": "apple", "at": 3}, {**self.lesson, "at": 4}])
        self.assertEqual(self.leo.refused, 1)
        self.assertEqual(self.offer(self.nia), [])

    def test_machine_lesson_requires_every_setting_and_wait(self):
        steps = [{"do": "operate", "what": "printer", "op": "print", "name": "oak plank", "count": 4},
                 {"do": "wait", "seconds": 12}, {"do": "operate", "what": "printer", "op": "take"}]
        self.leo.write([{**self.success, "machine": "printer", "intent": "make planks", "steps": steps}])
        full = "print 4 oak plank at printer, then wait 12 seconds, then take from printer"
        for claimed in (full.replace("4 oak", "2 oak"), full.replace(", then wait 12 seconds", "")):
            self.leo.write([{**self.lesson, "intent": "make planks", "said": claimed}])
            self.assertEqual(self.leo.refused, 1)
        self.leo.write([{**self.lesson, "intent": "make planks", "said": full}])
        self.assertEqual(self.nia.skills("printer")[0]["steps"], steps)
        self.store.rebase(1)
        self.assertEqual(self.nia.skills("printer"), [])
        self.assertEqual(self.leo.skills("printer")[0]["uses"], 1)

    def test_being_told_again_counts_after_forgetting(self):
        self.leo.write([self.success, self.lesson])
        self.nia.write([{"type": "forget", "word": "apple", "at": 3}])
        self.assertEqual(self.offer(self.nia), [])
        self.leo.write([{**self.lesson, "at": 4}])
        row, = self.offer(self.nia)
        self.assertEqual((row["told"], row["uses"]), (True, 0))

    def test_a_file_from_before_lessons_opens_and_learns(self):
        self.leo.write([self.success])
        with closing(sqlite3.connect(self.store.path)) as db:
            db.execute("alter table skill_run drop column told")
            db.commit()
        self.store = mindstore.Store(self.folder)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)
        self.assertEqual(self.offer(self.leo)[0]["uses"], 1)
        self.leo.write([self.lesson])
        self.assertTrue(self.offer(self.nia)[0]["told"])

    def test_a_refusal_elsewhere_does_not_suggest_the_lesson(self):
        told = {"machine": "body", "intent": ORDER, "steps": STEPS, "result": "", "uses": 0, "told": True}
        for machine, suggested in (("printer", False), ("", True)):
            line = context._suggested({"recall": {"skills": [told]}}, {"suggest": "change", "machine": machine}, "act")
            self.assertEqual("told" in line, suggested, line)
