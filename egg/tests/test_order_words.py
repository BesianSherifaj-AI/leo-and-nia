"""An Order that only looked and said nothing is not closed without its owner knowing. Offline, no model."""
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import act

fake = SimpleNamespace()
with patch.dict(sys.modules, inference=fake):
    import life

BASE = dict(agency=2, name="Nia", peer="Leo", cast=["Leo"], persona="curious", people=["Leo", "You"],
            places=["computer", "piano", "home"], small=["pen"], usable=[], source="host", must=True,
            attention=dict(targets=[], focus=None, detail=[], fringe=[], interrupts=[], working=["", "", "", ""]),
            task="Nia, what do you see right now?", explicitPause=True)
LOOKED = ["- look at home: Looked at the middle of the room", "- look at Leo: Looked at Leo"]


class OrderWords(unittest.TestCase):
    def setUp(self):
        self.calls, self.answers, self.schemas = [], [], []
        mock = patch.object(life, "inference", SimpleNamespace(room=lambda: 16384, decide=self.decide))
        mock.start()
        self.addCleanup(mock.stop)

    def decide(self, messages, schema, **options):
        self.calls.append(messages)
        self.schemas.append(schema)
        return self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]

    def text(self, i=-1):
        content = self.calls[i][-1]["content"]
        return content if isinstance(content, str) else "".join(p.get("text", "") for p in content)

    def act(self, *answers, **extra):
        self.calls, self.answers = [], list(answers)
        context = {**BASE, "done": list(LOOKED), "stepSucceeded": True, "noWords": True, "onlyLooked": True, **extra}
        result = life.think("act", context)
        json.dumps(result, allow_nan=False)
        return result

    def hear(self, *answers, **extra):
        self.calls, self.answers = [], list(answers)
        result = life.think("hear", {**BASE, "text": BASE["task"], "history": [], **extra})
        json.dumps(result, allow_nan=False)
        return result

    def test_the_question_says_that_no_words_reached_the_host(self):
        self.act(dict(steps=[dict(do="say", text="I see Leo.")], then="finished"))
        self.assertIn("Results, latest last:\n" + "\n".join(LOOKED) + "\nYour host has heard no words from you in this task.", self.text())
        self.act(dict(steps=[], then="finished"), noWords=False, done=[*LOOKED, "- said: “I see Leo.”"])
        self.assertNotIn("heard no words", self.text())
        self.assertIn("- said: “I see Leo.”", self.text())
        # Free time is nobody's Order.
        self.act(dict(steps=[], then="finished"), source="self", must=False)
        self.assertNotIn("heard no words", self.text())

    def test_after_a_bare_stop_the_message_is_told_as_still_open(self):
        self.hear(dict(kind="talk", reply="I see Leo.", finished=True), stopped=True)
        self.assertIn("You stopped your work for this message. The message itself is still open", self.text())
        self.hear(dict(kind="talk", reply="I see Leo.", finished=True))
        self.assertNotIn("stopped your work", self.text())

    def test_closing_after_looking_alone_is_asked_once_and_then_stands(self):
        silent = dict(steps=[], then="finished")
        result = self.act(silent, silent)
        self.assertEqual(len(self.calls), 2, "one chance to reconsider")
        self.assertIn("So far you only looked, and your host has heard no words from you in this task.", self.text())
        self.assertIn("If looking is all that was asked, confirm finished.", self.text())
        self.assertEqual((result["then"], result["steps"]), ("finished", []), "the confirmed choice is theirs")
        # More looking, or a face without words, is still no answer.
        for steps in ([dict(do="look", at="piano")], [dict(do="say", text="[smile] [nod]")]):
            self.act(dict(steps=steps, then="finished"), dict(steps=steps, then="finished"))
            self.assertEqual(len(self.calls), 2, steps)

    def test_reconsidering_can_give_the_answer(self):
        result = self.act(dict(steps=[], then="finished"), dict(steps=[dict(do="say", text="I see Leo by the piano.")], then="finished"))
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(result["steps"][0]["do"], "say")
        self.assertEqual(str(result["steps"][0]["text"]), "I see Leo by the piano.")
        self.assertEqual(result["then"], "finished")

    def test_words_or_work_close_at_once(self):
        cases = (
            (dict(steps=[dict(do="say", text="I see Leo.")], then="finished"), {}),
            (dict(steps=[], then="finished", say="I see Leo."), {}),
            (dict(steps=[], then="finished"), dict(noWords=False)),
            (dict(steps=[], then="finished"), dict(onlyLooked=False)),
            (dict(steps=[dict(do="go", to="piano")], then="finished"), {}),
            (dict(steps=[dict(do="look", at="piano")], then="keep going"), {}),
            (dict(steps=[], then="stop"), {}),
            (dict(steps=[], then="finished"), dict(source="self", must=False)),
        )
        for answer, extra in cases:
            result = self.act(answer, **extra)
            self.assertEqual(len(self.calls), 1, (answer, extra))
            self.assertEqual(result["then"], answer["then"])
        self.assertEqual(str(self.act(dict(steps=[], then="finished", say="I see Leo."))["say"]), "I see Leo.")

    def test_a_plan_that_looks_once_and_closes_keeps_its_single_question(self):
        # “Look at Nia” is done by looking. Asking twice for it would only cost time.
        plan = dict(kind="order", task="look around", steps=[dict(do="look", at="home")], finished=True)
        for answer in (plan, dict(quick={"look": "Leo"}), dict(plan, reply="[nod]"), dict(plan, finished=False)):
            result = self.hear(answer)
            self.assertEqual(len(self.calls), 1, answer)
            self.assertEqual(result["kind"], "order")
        self.assertNotIn("heard no words", self.text())

    def test_brackets_are_a_face_not_words(self):
        self.assertFalse(act._worded("[turn toward Leo] [smile] [point at Milo]"))
        self.assertTrue(act._worded("[smile] Leo and the dog."))
        self.assertFalse(act._worded(""))
        self.assertFalse(act._worded(None))

    def test_a_contradiction_is_named_and_the_choice_stays_open(self):
        fact = "One body cannot sit and stay standing at the same time."
        scene = dict(text="Sit down and stay standing.", orderConflict=fact, wordsRequired=True)
        for answer in (dict(kind="cannot", reply="I can do one of them. Which?"),
                       dict(kind="order", reply="Not both, so I sit.", steps=[dict(do="look", at="piano")], finished=True)):
            self.assertEqual(self.hear(answer, **scene)["kind"], answer["kind"])
            self.assertEqual(len(self.calls), 1)
            self.assertIn(fact + " Tell your host", self.text())
        self.act(dict(steps=[dict(do="say", text="Not both.")], then="finished"), orderConflict=fact, wordsRequired=True)
        self.assertIn(fact + " Tell your host", self.text())

    def test_a_thing_can_be_fetched_and_handed_over_in_one_plan(self):
        # With empty hands the plan had no give to choose, so the thing was fetched and stayed in the hand.
        scene = dict(text="Bring me the apple.", people=["You", "Leo"], small=["apple", "ball"], holding=False, heldNames=[])
        take, give = dict(do="take", what="apple"), dict(do="give", who="You")
        for steps in ([take, give], [dict(do="take", what="ball"), dict(do="throw", at="Leo", power=30)]):
            for answer in (dict(steps=steps, finished=True), dict(kind="order", steps=steps, finished=True)):
                result = self.hear(answer, **scene)
                self.assertEqual(len(self.calls), 1)
                self.assertEqual([q["do"] for q in result["steps"]], [q["do"] for q in steps])
        result = self.hear(dict(kind="order", steps=[give], finished=True), dict(kind="order", steps=[take, give], finished=True), **scene)
        self.assertEqual(len(self.calls), 2)
        self.assertIn("give needs something in your hand", self.text())
        self.assertEqual([q["do"] for q in result["steps"]], ["take", "give"])

    def test_missing_object_rejects_a_substitute_timed_action(self):
        result = self.hear(dict(timed=dict(after=1, words="I found it.")),
                           dict(kind="cannot", reply="There is no dragon here."),
                           text="Bring me a dragon.", orderObstacle="No object named dragon exists in the room.")
        self.assertEqual(len(self.calls), 2)
        self.assertIn("The requested object is absent.", self.text())
        self.assertEqual(self.schemas[0]["required"], ["kind", "reply"])
        self.assertEqual(self.schemas[0]["properties"]["kind"]["enum"], ["cannot"])
        self.assertEqual((result["kind"], result["reply"]), ("cannot", "There is no dragon here."))


if __name__ == "__main__":
    unittest.main()
