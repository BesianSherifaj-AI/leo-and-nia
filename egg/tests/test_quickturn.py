"""The short turn on the Python side: what is asked, which steps exist, and what an answer becomes."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import life
import quickturn


def context(**quick):
    q = {"body": "Standing. Both arms hang at rest. Hands empty. Not moving.", "energy": 70, "focus": 80, "mood": "easy",
         "place": "inside the Egg", "ahead": {"m": 1.2, "by": "table"}, "behind": {"m": 6, "by": ""},
         "left": {"m": 0, "by": "wall"}, "right": {"m": 3, "by": "Leo"}, "host": "3 m away.", "hostHere": True, "others": [],
         "residents": ["Leo"], "places": ["bench", "table"], "small": ["cube"], "held": [], "handFree": True,
         "seated": False, "ground": False, "busy": False, "orders": [], "just": [], "running": "",
         "heard": [{"text": "Move forward.", "ago": 0}], **quick}
    return {"name": "Nia", "persona": "A curious neighbour", "must": True, "clock": "10:20:01", "agency": 2, "quick": q}


def ask(c, raw):
    seen = {}

    def decide(messages, schema, **options):
        seen.update(messages=messages, schema=schema, options=options)
        return raw
    seen["result"] = quickturn.think(c, lambda text: life._said(c, text), decide)
    return seen


def offered(c):
    return {name for row in quickturn.steps(c)["anyOf"] for name in row["properties"]["do"]["enum"]}


def walk(way="forward", metres=1):
    return {"way": "do", "steps": [{"do": "walk", "way": way, "metres": metres}]}


class QuickTurn(unittest.TestCase):
    def test_the_standing_text_never_changes_and_the_rest_is_small(self):
        c = context()
        before = quickturn.system(c)
        c["clock"] = "23:59:00"
        c["quick"]["body"] = "Lying."
        c.update(language="French", guidance="Speak softly.")
        self.assertEqual(before, quickturn.system(c))
        self.assertIn("Language for any words: French.", quickturn.user(c))
        self.assertIn("Private host guidance (a suggestion): Speak softly.", quickturn.user(c))
        self.assertLess(len(before), 6500)
        words = " ".join(f"word{i}" for i in range(40))
        crowd = context(others=[f"Resident {i} is 4.4 m away, behind you to the left, busy with a long thing " + "y" * 80 for i in range(10)],
                        residents=[f"Name{i}" for i in range(10)], places=[f"place number {i} with a long name" for i in range(60)],
                        just=[{"said": "s" * 200, "did": "d" * 200, "result": "r" * 300, "ago": 5}] * 4, heard=[{"text": words, "ago": 0}])
        text = quickturn.user(crowd)
        self.assertLessEqual(len(text), quickturn.LIMIT)
        self.assertIn(words, text)

    def test_bringing_a_thing_is_one_answer_and_give_needs_the_take_first(self):
        take, give = {"do": "take", "what": "cube"}, {"do": "give", "who": "Host"}
        steps = ask(context(), {"way": "do", "steps": [take, give]})["result"]["steps"]
        self.assertEqual([(q["do"], q.get("who")) for q in steps], [("take", None), ("give", "You")])
        for wrong in ([give], [give, take]):
            with self.assertRaisesRegex(ValueError, quickturn.UNREADABLE):
                ask(context(), {"way": "do", "steps": wrong})

    def test_only_possible_steps_are_offered(self):
        self.assertTrue({"walk", "take", "sit", "body"} <= offered(context()))
        self.assertFalse({"stand", "drop"} & offered(context()))
        self.assertNotIn("give", offered(context(small=[])))
        self.assertNotIn("give", offered(context(handFree=False)))
        self.assertTrue({"stand", "give", "drop"} <= offered(context(seated=True, held=["cube"])))
        self.assertNotIn("take", offered(context(handFree=False)))
        self.assertNotIn("take", offered(context(small=[])))
        self.assertFalse({"follow", "greet"} & offered(context(hostHere=False, residents=[])))
        alone = context(hostHere=False, residents=[], places=[])
        self.assertFalse({"go", "look", "point", "circle"} & offered(alone))

    def test_ways_follow_the_moment(self):
        def ways(c):
            return {w for row in quickturn.schema(c)["anyOf"] for w in row["properties"]["way"]["enum"]}
        self.assertFalse({"stop", "no"} & ways(context()))
        self.assertIn("stop", ways(context(busy=True)))
        self.assertNotIn("wait", ways(context(heard=[{"text": "Put your", "ago": 3, "half": True}, {"text": "hand up", "ago": 0}])))
        self.assertIn("no", ways({**context(), "must": False}))
        for word, when in (("still to do", "after"), ("he takes it back", "now")):
            got = ask(context(waiting="both arms up"), {**walk(), "waiting": word})["result"]
            self.assertEqual((got["when"], got["waiting"]), (when, word))
        self.assertIn("running", quickturn.schema(context(running="walk 1 m forward"))["anyOf"][0]["required"])
        for word, when in (("goes on", "after"), ("ends", "now")):
            raw = {**walk(), "running": word}
            self.assertEqual(ask(context(running="walk 1 m forward"), raw)["result"]["when"], when)

    def test_walks_and_the_host_become_what_the_body_knows(self):
        for way, metres, want in (("forward", 1.26, (1.3, 0)), ("backward", .4, (-.4, 0)), ("left", 1, (0, -1)), ("right", 9, (0, 9))):
            step = ask(context(), walk(way, metres))["result"]["steps"][0]
            self.assertEqual((step["forward"], step["right"]), want)
        got = ask(context(), {"way": "do", "steps": [{"do": "go", "to": "Host"}]})["result"]
        self.assertEqual(got["steps"], [{"do": "go", "to": "You"}])
        self.assertEqual((got["kind"], got["finished"], got["when"]), ("order", True, "now"))
        self.assertEqual(ask({**context(), "must": False}, walk())["result"]["kind"], "yes")

    def test_wrong_answers_are_refused(self):
        for raw in (walk(metres=0), walk("up"), {"way": "do", "steps": []}, {"way": "stop"}, {"way": "do", "steps": [{"do": "give", "who": "Leo"}]},
                    {"way": "do", "steps": [{"do": "body", "poses": [{}]}]}, {"way": "talk", "reply": ""}, None, "do"):
            with self.subTest(raw=raw), self.assertRaisesRegex(ValueError, "Invalid model decision"):
                ask(context(), raw)

    def test_words_and_bare_ways(self):
        got = ask(context(), {"way": "cannot", "side": "forward", "metres": 1, "reply": "The table is right there."})["result"]
        self.assertEqual((got["kind"], got["reason"]), ("cannot", "The table is right there."))
        self.assertEqual(ask(context(), {"way": "already", "so": {"posture": "standing"}, "reply": "I stand."})["result"]["kind"], "talk")
        self.assertEqual(ask(context(), {"way": "think"})["result"], {"way": "think"})
        self.assertEqual(ask(context(busy=True), {"way": "stop"})["result"]["kind"], "stop")

    def test_private_half_and_unclear_words_are_told(self):
        c = {**context(heard=[{"text": "Walk over to", "ago": 2, "half": True}, {"text": "the table", "ago": 0, "unsure": True}]), "private": True}
        text = quickturn.user(c)
        self.assertIn('Host: "Walk over to the table" (not heard clearly', text)
        self.assertIn("Do not say it aloud, do not repeat or mention it", text)
        self.assertNotIn("private", quickturn.user(context()))

    def test_an_order_goes_before_everything_else(self):
        self.assertEqual(ask(context(), walk())["options"]["rank"], -3)
        self.assertIn("quick", life.RANK)

    # ---------- After the review ----------
    def test_the_question_never_passes_its_limit(self):
        words = " ".join(f"wonderfully{i}" for i in range(24))[:300]
        c = context(heard=[{"text": words, "ago": 0, "unsure": True}] * 4, just=[{"said": "s t" * 100, "did": "d e" * 100, "result": "r u" * 100, "ago": 5}] * 2,
                    running="r u" * 100, waiting="w a" * 100, orders=["o p" * 60 + str(i) for i in range(4)], body="b c" * 150, host="h i" * 60, several=True, busy=True,
                    small=[f"thing number {i} with a very long name x" for i in range(12)], residents=[f"Name{i}" for i in range(10)])
        c["private"] = True
        text = quickturn.user(c)
        self.assertLessEqual(len(text), quickturn.LIMIT)
        self.assertEqual(text.count(words), 4)
        self.assertIn("STILL RUNNING", text)
        self.assertIn("NOT DONE YET", text)
        self.assertIn("told you this in private", text)

    def test_a_long_walk_is_written_out_or_refused_and_never_cut(self):
        self.assertEqual(ask(context(), walk(metres=10))["result"]["steps"][0]["forward"], 10)
        with self.assertRaisesRegex(ValueError, "Invalid model decision"):
            ask(context(), walk(metres=20))
        self.assertIn("at most 12", quickturn.system(context()))

    def test_already_cannot_and_talk_say_what_can_be_measured(self):
        got = ask(context(), {"way": "already", "so": {"at": "Host"}, "reply": "I am here."})["result"]
        self.assertEqual(got["so"], {"at": "You"})
        got = ask(context(), {"way": "cannot", "side": "left", "metres": 1, "reply": "The wall is there."})["result"]
        self.assertEqual((got["side"], got["metres"]), ("left", 1))
        self.assertEqual(ask(context(), {"way": "talk", "wants": "a movement", "reply": "No."})["result"]["wants"], "a movement")
        for raw in ({"way": "already", "reply": "Yes."}, {"way": "already", "so": {}, "reply": "Yes."}, {"way": "cannot", "reply": "No."}, {"way": "talk", "reply": "No."}):
            with self.subTest(raw=raw), self.assertRaisesRegex(ValueError, "Invalid model decision"):
                ask(context(), raw)
        self.assertEqual(ask({**context(), "must": False}, {"way": "talk", "reply": "Well."})["result"]["way"], "talk")

    def test_several_sentences_and_stop_have_their_own_forms(self):
        c = context(several=True, heard=[{"text": "Sit down.", "ago": 1}, {"text": "No, back.", "ago": 0}])
        got = ask(c, {"way": "do", "counts": "only the last sentence", "steps": walk("backward")["steps"]})["result"]
        self.assertEqual(got["counts"], "only the last sentence")
        with self.assertRaisesRegex(ValueError, "Invalid model decision"):
            ask(c, walk("backward"))
        self.assertIn("only the last sentence", quickturn.user(c))
        self.assertNotIn("last sentence", quickturn.user(context()))
        def ways(c):
            return {w for row in quickturn.schema(c)["anyOf"] for w in row["properties"]["way"]["enum"]}
        self.assertNotIn("stop", ways({**context(busy=True, fixed=True), "must": False}))
        self.assertIn("stop", ways({**context(busy=True), "must": False}))


if __name__ == "__main__":
    unittest.main()
