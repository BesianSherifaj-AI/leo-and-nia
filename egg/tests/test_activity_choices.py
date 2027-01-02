"""Offline checks of the choices seen by the decoder and the resulting decisions."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import express
import resident


class ActivityChoices(unittest.TestCase):
    def setUp(self):
        self.c = dict(name="Leo", agency=2, people=["Nia", "You"],
                      options=["computer", "walk outside", "talk"],
                      activityNames={"outside": "walk outside", "game": "tic-tac-toe"},
                      targetsByActivity={"outside": ["pond"], "lights": ["party"], "emote": ["cheer", "think"]})

    def test_targets_belong_to_the_selected_activity(self):
        start = act.steps_schema(self.c)
        self.assertTrue(resident._fits(dict(do="start", activity="computer"), start))
        self.assertTrue(resident._fits(dict(do="start", activity="walk", target="pond"), start))
        self.assertTrue(resident._fits(dict(do="start", activity="lights", target="party"), start))
        for target in ("party", "cheer", "think", "pond"):
            self.assertFalse(resident._fits(dict(do="start", activity="computer", target=target), start))
        _, text, fields, _ = act.request("choose", self.c)
        schema = act.choice_schema(self.c, fields)
        self.assertNotIn("party", text)
        self.assertNotIn("cheer", str(schema))
        self.assertTrue(resident._fits({}, schema))
        self.assertTrue(resident._fits(dict(do="walk outside", target="pond"), schema))
        self.assertFalse(resident._fits(dict(do="computer", target="pond"), schema))

    def test_free_time_states_facts_and_pushes_toward_nothing(self):
        c = {**self.c, "options": ["computer", "look around", "walk outside", "talk", "drawing or painting"],
             "activityNames": {"outside": "walk outside", "wander": "look around", "draw": "drawing or painting"},
             "sharedActivities": ["drawing or painting"]}
        first, later = act.free_time(c), act.free_time({**c, "recentActivities": ["look around", "computer"]})
        for text in (first, later):
            for nudge in ("favor", "exploration", "invite someone", "care about", "new interest"):
                self.assertNotIn(nudge, text)
            self.assertIn("the 'with' field works only for drawing or painting.", text)
        self.assertIn("Recent activities, latest last: look around → computer. "
                      "You can continue one of these, start something else or do nothing.", later)

    def test_a_quiet_while_brings_facts_and_leaves_the_choice_open(self):
        facts = ["You have not moved for 3 minutes.", "Near you: Nia 2 m away.", "Unfinished work of yours: a fox."]
        c = {**self.c, "options": ["stretch", "nothing"], "freshFacts": facts}
        text = act.free_time(c)
        for line in facts:
            self.assertIn(line, text)
        self.assertIn(facts[0], act.request("choose", c)[1] + text)
        self.assertNotIn("How things stand", act.free_time({**c, "freshFacts": None}))
        long = "You chose to do nothing. " + "x" * 600 + " Near you: Nia."
        self.assertIn("Near you: Nia.", resident.hands.request("look", {"spot": long, "resting": True})[1])

    def test_single_partner_does_not_override_a_choice(self):
        self.assertIn("invite Nia", act.request("choose", self.c)[1])
        choice = lambda **kw: act.checked("choose", self.c, kw, express.read)
        self.assertEqual(choice(do="talk")["with"], "Nia")
        self.assertIsNone(choice(do="talk", **{"with": "alone"})["with"])
        self.assertNotIn("with", choice(do="computer"))
        row = act.checked("act", self.c, dict(steps=[dict(do="start", activity="tic-tac-toe")]), express.read)
        self.assertEqual(row["steps"][0]["together"], "Nia")
        self.c["people"].append("Mia")
        with self.assertRaisesRegex(ValueError, "Nia, Mia"):
            choice(do="talk")
        self.assertEqual(choice(do="talk", **{"with": "Mia"})["with"], "Mia")

    def test_unclosed_bracket_stays_out_of_speech(self):
        for cue in ("hand lowers", "right hand forward palm", "x" * 260, ""):
            self.assertEqual(express.read("[nod] Hello. [" + cue), "Hello.")
        self.assertEqual(express.read("[smile").express, express.read("[smile]").express)
        self.assertEqual(express.read("Hello [nod] there [right hand forward palm"), "Hello there")

    def test_speech_facts_reach_the_turn_and_a_waiting_line_takes_the_words_away(self):
        facts = "Your last line had 254 letters and took 16 seconds to say."

        for hushed in (False, True):
            def ask(system, prompt, schema, **options):
                self.assertIn("Speech: " + facts, prompt)
                self.assertEqual(resident._fits(dict(do="talk", say="Hello."), schema), not hushed)
                return dict(do="talk", **{"with": "Nia"})

            resident.turn("choose", {**self.c, "speechFacts": facts, "muted": hushed}, "", ask, express.read)

    def test_queue_changes_are_a_standalone_model_choice(self):
        rows = [dict(id="j1", sourceKind="resident", sourceName="Nia", text="Water the rose", status="waiting")]
        c = {**self.c, "orderRows": rows, "orderFeedback": "Only the owner can change it."}
        result = dict(orderChange=dict(op="edit", id="j1", text="Water the tulip"))

        def ask(system, prompt, schema, **options):
            self.assertIn("Water the rose", prompt)
            self.assertIn("Only the owner can change it.", prompt)
            self.assertTrue(resident._fits(result, schema))
            self.assertFalse(resident._fits(dict(result, say="I did it"), schema))
            self.assertFalse(resident._fits(dict(orderChange=dict(op="edit", id="j1")), schema))
            self.assertFalse(resident._fits(dict(orderChange=dict(op="clear", id="j1")), schema))
            self.assertFalse(resident._fits(dict(orderChange=dict(op="drop", id="j1", actor="owner")), schema))
            return result

        for kind in ("choose", "act"):
            self.assertEqual(resident.turn(kind, c, "", ask, express.read), result)

    def test_private_owner_decision_excludes_viewer_queue_in_both_prompt_sections(self):
        rows = [dict(id="j2", sourceKind="stream", sourceName="Owner", text="VIEWER-SENTINEL", status="paused"),
                dict(id="j3", sourceKind="resident", sourceName="Nia", text="Water the rose", status="waiting")]
        c = dict(self.c, source="host", must=True, private=True, task="Private task",
                 queue=["Viewer Owner asked you: VIEWER-SENTINEL", "Nia asked you: Water the rose"], orderRows=rows)
        calls = []

        def ask(system, prompt, schema, **options):
            calls.append(prompt)
            return dict(orderChange=dict(op="down", id="j3"))

        resident.turn("act", c, "", ask, express.read)
        self.assertIn("Water the rose", calls[0])
        self.assertNotIn("VIEWER-SENTINEL", calls[0])
        self.assertNotIn("VIEWER-SENTINEL", act.scene(c))

    def test_required_work_turn_omits_queue_change_from_schema(self):
        c = dict(self.c, source="host", must=True, private=True, task="Private task", orderChangesAllowed=False,
                 orderRows=[dict(id="j3", sourceKind="resident", text="Water the rose", status="waiting")])

        def ask(system, prompt, schema, **options):
            self.assertNotIn("orderChange", schema["properties"])
            self.assertFalse(resident._fits(dict(orderChange=dict(op="up", id="j3")), schema))
            return dict(steps=[dict(do="turn", degrees=20)], then="finished")

        self.assertEqual(resident.turn("act", c, "", ask, express.read)["then"], "finished")

    def test_partnership_consent_can_be_deferred_while_owner_work_is_open(self):
        c = dict(self.c, source="peer", pair=True, text="Play together?", orderActive=True)

        def ask(system, prompt, schema, **options):
            for answer in ("yes, after this", "no"):
                self.assertTrue(resident._fits(dict(answer=answer), schema))
            self.assertFalse(resident._fits(dict(answer="yes, now"), schema))
            return dict(answer="yes, after this")

        self.assertEqual(resident.turn("asked", c, "", ask, express.read)["answer"], "yes, after this")

    def test_busy_resident_can_only_decline_a_gesture_gift_or_talk(self):
        for request in (dict(greeting="handshake"), dict(offer=True), dict(talk=True)):
            with self.subTest(request=request):
                c = dict(self.c, source="peer", text="Would you like to?", orderActive=True, **request)

                def ask(system, prompt, schema, **options):
                    # The engine cannot start any of these beside owner work, so only the true answer is offered.
                    self.assertTrue(resident._fits(dict(answer="no"), schema))
                    self.assertFalse(resident._fits(dict(answer="yes, now"), schema))
                    return dict(answer="no")

                self.assertEqual(resident.turn("asked", c, "", ask, express.read)["answer"], "no")

    def test_viewer_order_uses_viewer_authority_and_cannot_stop_work(self):
        c = dict(self.c, source="viewer", must=True, streamOrder=True, free=False, text="wave", doing="resting")
        calls = []

        def ask(system, prompt, schema, **options):
            calls.append(prompt)
            self.assertTrue(resident._fits(dict(kind="order", steps=[dict(do="turn", degrees=20)], finished=True), schema))
            self.assertFalse(resident._fits(dict(kind="stop"), schema))
            return dict(kind="order", steps=[dict(do="turn", degrees=20)], finished=True)

        self.assertEqual(resident.turn("hear", c, "", ask, express.read)["kind"], "order")
        self.assertIn("viewer’s wish from the stream", calls[0])
        self.assertIn("requires the act", calls[0])
        self.assertIn("no authority over private matters", calls[0])
        self.assertNotIn("Free choice.", calls[0])
        self.assertNotIn("acts if you choose", calls[0])
        self.assertNotIn(act.ORDER, calls[0])

    def test_viewer_order_keeps_its_scope_after_the_hearing(self):
        c = dict(self.c, source="viewer", must=True, streamOrder=True, task="Wave", doing="waving")

        def ask(system, prompt, schema, **options):
            self.assertIn("requires the act", prompt)
            self.assertIn("no authority over private matters", prompt)
            self.assertNotIn("Free choice.", prompt)
            self.assertNotIn(act.ORDER, prompt)
            self.assertNotIn('wait "pause"', prompt)
            self.assertFalse(resident._fits(dict(steps=[], then="stop"), schema))
            self.assertTrue(resident._fits(dict(steps=[], then="cannot"), schema))
            return dict(steps=[], then="finished")

        self.assertEqual(resident.turn("act", c, "", ask, express.read)["then"], "finished")


if __name__ == "__main__":
    unittest.main()
