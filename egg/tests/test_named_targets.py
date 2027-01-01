"""Offline action checks using the same grammar and retry as a resident turn."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express
import resident


class NamedTargets(unittest.TestCase):
    def turn(self, *answers, **scene):
        c = dict(name="Nia", agency=2, source="host", must=True, people=["Leo", "You"],
                 small=["cube"], places=["big board", "game"], targetsByActivity={"snack": ["apple"]})
        self.prompts = []
        replies = iter(answers)

        def ask(system, text, schema, **options):
            self.prompts.append(text)
            reply = next(replies)
            self.assertTrue(resident._fits(reply, schema), reply)
            return reply

        return resident.turn("hear", {**c, **scene}, "", ask, express.read)

    def test_missing_target_is_a_retry_not_a_substitution(self):
        for first in (dict(quick={"take": "apple"}),
                      dict(kind="order", steps=[dict(do="take", what="the apple"), dict(do="eat")], finished=True)):
            r = self.turn(first, dict(kind="cannot", reply="I can't see it."), targetsByActivity={"snack": ["orange"]})
            self.assertEqual((r["kind"], r["steps"]), ("cannot", []))
            self.assertIn("not available for what. Choices: cube.", self.prompts[1])
            self.assertNotIn("start snack with target orange", self.prompts[1])
            self.assertIn('"kind":"cannot"', self.prompts[1])
            self.assertNotIn("the same thing or another", self.prompts[1])

    def test_matching_activity_is_an_option_only(self):
        for what in ("the apple", "food"):
            r = self.turn(dict(quick={"take": what}), dict(kind="cannot"), small=[])
            self.assertIn("start snack with target apple", self.prompts[1])
            self.assertEqual(r["steps"], [])
        step = dict(do="start", activity="snack", target="apple")
        r = self.turn(dict(quick={"take": "apple"}), dict(kind="order", steps=[step], finished=True))
        self.assertEqual(r["steps"], [step])

    def test_present_fruit_can_be_taken_and_eaten_in_sequence(self):
        r = self.turn(dict(kind="order", steps=[dict(do="take", what="The APPLE."), dict(do="eat")],
                           finished=True), small=["cube", "apple"])
        self.assertEqual(r["steps"], [dict(do="take", what="apple"), dict(do="eat")])
        self.assertEqual(len(self.prompts), 1)

    def test_eat_requires_real_food(self):
        def meal(what):
            return dict(kind="order", steps=[dict(do="take", what=what), dict(do="eat")], finished=True)
        r = self.turn(meal("cube"), meal("soup"), small=["cube", "soup"], foodNames=["soup"])
        self.assertIn("Eat requires food", self.prompts[1])
        self.assertEqual(r["steps"], meal("soup")["steps"])

    def test_references_keep_their_roles_and_exact_names(self):
        steps = [dict(do="go", to="the BIG-board", run=False), dict(do="greet", who="person:leo", how="hug"),
                 dict(do="look", at="the host"), dict(do="circle", around="game table", times=1)]
        r = self.turn(dict(kind="order", steps=steps, finished=True))
        self.assertEqual([s[k] for s, k in zip(r["steps"], ["to", "who", "at", "around"])],
                         ["big board", "Leo", "You", "game"])
        for step in (dict(do="go", to="Atlantis", run=True), dict(do="follow", who="cube", seconds=5)):
            self.assertFalse(self.turn(dict(kind="order", steps=[step], finished=True), dict(kind="cannot"))["steps"])
            self.assertIn("Choices: Leo, You", self.prompts[1])

    def test_a_shoulder_touch_may_name_the_hand(self):
        touch = dict(do="greet", who="leo", how="shoulder touch")
        for step in (touch, dict(touch, hand="left"), dict(touch, hand="right")):
            r = self.turn(dict(kind="order", steps=[dict(step)], finished=True))
            self.assertEqual(r["steps"], [dict(step, who="Leo")])
        rows = resident.act.steps_schema(dict(people=["Leo"]))
        self.assertFalse(resident._fits(dict(touch, hand="third"), rows))

    def test_no_partial_word_or_ambiguous_guess(self):
        r = self.turn(dict(quick={"take": "cube"}), dict(quick={"take": "red cube"}),
                      small=["red cube", "blue cube"])
        self.assertIn("ambiguous", self.prompts[1])
        self.assertEqual(r["steps"][0]["what"], "red cube")
        r = self.turn(dict(quick={"take": "apple"}), dict(kind="cannot"), small=["pineapple", "apple tree"])
        self.assertFalse(r["steps"])

    def test_adjacent_repeats_do_not_use_bracket_budget_or_delay_other_cues(self):
        raw = "[Deep   Breath] " + "[deep breath]" * 20 + "[nod] Hi."
        r = self.turn(dict(answer=raw))
        self.assertEqual(r["reply"], "Hi.")
        self.assertNotIn("unknown", r)
        self.assertEqual(r["express"], express.read("[deep breath][nod] Hi.").express)
        self.assertEqual(len(express.read("[smile] Yes. [smile] Again.").express), 2)
        self.assertEqual(len(express.read("[smile][look up][smile]").express), 3)
        self.assertEqual(len(express.read("[quieter][quieter]").tone), 1)


if __name__ == "__main__":
    unittest.main()
