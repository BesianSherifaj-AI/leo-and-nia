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


if __name__ == "__main__":
    unittest.main()
