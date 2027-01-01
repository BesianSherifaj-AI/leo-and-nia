"""The suggestion of the quiet check reaches its one line, and forgotten or later observer rows stay hidden."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import mindstore

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
NIA = "22222222-bbbb-4bbb-8bbb-222222222222"
CLASH = ("An order has been waiting for 12 minutes while you do something of your own: “" + "carry the long oak plank to the shed " * 3
         + "”. Decide which comes first.")
REFUSED = ("The step go shed was refused 2 times with the same answer: “" + "the way round the pond is closed " * 5
           + "” Doing it again will not change that. Do what the refusal asks first, or choose another way.")
SKILL = {"machine": "body", "intent": "go to the shed", "steps": [{"do": "walk", "to": "pond"}], "result": "At the pond."}


class Suggestion(unittest.TestCase):
    def line(self, small=False, **c):
        found = [t for t in context.blocks(c, "act", small) if t.startswith("A quiet check")]
        self.assertEqual(len(found), 1, "one line, never a second one")
        self.assertNotIn("\n", found[0])
        self.assertLessEqual(len(found[0]), context.LIMITS["advice"][1 if small else 0])
        return found[0]

    def test_putting_work_aside_names_the_command_in_both_sizes(self):
        for small in (False, True):
            for text, suggest in ((CLASH, "pause"), ("Your last three turns carried more than you can hold at once.", "restart")):
                line = self.line(small, advice={"cause": "x", "text": text, "suggest": suggest})
                self.assertIn('wait "pause"', line)
                self.assertTrue(line.startswith("A quiet check of your own last steps: " + text[:40]))

    def test_only_a_plain_work_turn_gets_that_command(self):
        c = {"advice": {"text": "An order has been waiting for 3 minutes.", "suggest": "pause"}}
        self.assertIn('wait "pause"', "".join(context.blocks(c, "act")))
        for kind in ("code", "hear", "asked", "choose"):
            self.assertNotIn("pause", "".join(context.blocks(c, kind)), kind)
        self.assertNotIn("pause", "".join(context.blocks({**c, "sharedProject": True}, "act")))

    def test_the_suggestion_never_takes_the_place_of_another_block(self):
        rows = {"resume": {"title": "t", "summary": ""}, "social": [{"kind": "lesson", "text": "wood floats " * 15, "mine": True}] * 3,
                "tasks": [{"title": "the long bench by the pond " * 2}] * 3, "skills": [SKILL]}
        text = "An order has been waiting for 3 minutes while you do something of your own. Decide which comes first."
        whole = 0
        for size in range(0, 700, 7):
            rows["resume"]["summary"] = ("plank " * 130)[:size + 2]
            for suggest in ("pause", "change"):
                c = {"advice": {"text": text, "suggest": suggest}, "recall": rows}
                more = context.blocks(c, "act", True)
                plain = context.blocks({**c, "advice": {"text": text}}, "act", True)
                self.assertEqual([t[:9] for t in more], [t[:9] for t in plain], size)
                self.assertEqual(more[1:], plain[1:])
                whole += "The way out" in more[0]
        self.assertGreater(whole, 0)

    def test_an_order_that_may_not_be_put_aside_gets_no_such_command(self):
        for more in ({"must": True}, {"streamOrder": True}, {"private": True}):
            self.assertNotIn('wait "pause"', self.line(advice={"text": "Too much at once.", "suggest": "restart"}, **more))

    def test_a_long_refusal_does_not_push_the_suggestion_out(self):
        for small in (False, True):
            self.assertIn("choose another way", self.line(small, advice={"text": REFUSED, "suggest": "change"}))

    def test_a_short_refusal_does_not_say_it_twice(self):
        text = "The step sit was refused 2 times. Do what the refusal asks first, or choose another way."
        self.assertEqual(self.line(advice={"text": text, "suggest": "change"}).count("choose another way"), 1)

    def test_steps_that_worked_before_are_named(self):
        for small in (False, True):
            for suggest in ("skill", "change"):
                line = self.line(small, advice={"text": "Four minutes without one confirmed step.", "suggest": suggest}, recall={"skills": [SKILL]})
                self.assertIn("“go to the shed”", line)

    def test_steps_at_another_machine_are_not_named_for_this_one(self):
        line = self.line(advice={"text": "Refused twice.", "suggest": "change", "machine": "loom"}, recall={"skills": [SKILL]})
        self.assertNotIn("go to the shed", line)

    def test_the_catalogue_comes_before_the_suggestion_also_for_a_small_model(self):
        for small in (False, True):
            line = self.line(small, advice={"text": "The step take was refused 2 times. " + "x" * 260, "machine": "printer",
                                            "result": "Cannot take it. Both hands are full.", "suggest": "change"},
                             recall={"skills": [SKILL]})
            self.assertIn("The way out: Put something down first", line)
            self.assertEqual(line.count("The way out:"), 1)

    def test_an_unknown_suggestion_is_not_shown(self):
        for bad in ("fly", 7, None, ["pause"], {"a": 1}):
            self.assertNotIn("The way out:", self.line(advice={"text": "Refused twice.", "suggest": bad}))

    def test_no_advice_no_line(self):
        self.assertEqual(context.advice({"recall": {"skills": [SKILL]}}), "")


class Rows(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.leo, self.nia = self.store.mind(LEO), self.store.mind(NIA)

    def row(self, at, advice="Try another way.", outcome="", cause="same refusal", **evidence):
        return {"type": "observer", "cause": cause, "evidence": evidence, "advice": advice, "outcome": outcome, "at": at}

    def test_outcomes_stay_with_their_cause_and_their_resident(self):
        self.leo.write([self.row(10), self.row(20, "", "ignored"), self.row(30, cause="no progress"), self.row(40, outcome="recovered", cause="no progress")])
        self.assertEqual([(e["cause"], e["outcome"]) for e in reversed(self.leo.events())],
                         [("same refusal", ""), ("same refusal", "ignored"), ("no progress", ""), ("no progress", "recovered")])
        self.assertEqual(self.nia.events(), [])

    def test_an_older_save_hides_later_rows_also_after_reopening(self):
        self.leo.write([self.row(10), self.row(20, "", "ignored"), self.row(90, "", "reflection asked")])
        self.store.rebase(20)
        self.assertEqual([e["at"] for e in self.leo.events()], [20, 10])
        self.assertEqual([e["at"] for e in mindstore.Store(self.folder.name).mind(LEO).events()], [20, 10])
        self.leo.write([self.row(25, "", "recovered")])
        self.assertEqual([e["at"] for e in self.leo.events()], [25, 20, 10])

    def test_a_forgotten_word_hides_its_observer_rows_in_advice_and_in_evidence(self):
        rows = [self.row(10, "Leave the lighthouse."), self.row(11, "Try again.", step="go", result="The lighthouse is locked."), self.row(12, "Leave the fence.")]
        self.leo.write(rows)
        self.nia.write(rows)
        self.leo.write([{"type": "forget", "word": "lighthouse", "at": 20}])
        self.assertEqual([e["at"] for e in self.leo.events()], [12])
        self.assertEqual(len(self.nia.events()), 3)


if __name__ == "__main__":
    unittest.main()
