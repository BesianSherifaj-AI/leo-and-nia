"""Resident outfit choices use the ordinary validated step grammar."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express
import resident


class OutfitTest(unittest.TestCase):
    def test_outfit_step_and_quick_form(self):
        c = dict(agency=2, name="Nia", source="host", must=True, outfit="casual")
        for kind, decision in (("hear", dict(quick=dict(wear="sporty"))),
                               ("act", dict(steps=[dict(do="wear", outfit="sporty")], then="finished"))):
            def ask(system, prompt, schema, **options):
                self.assertIn("wearing the casual outfit", prompt)
                self.assertIn("casual, sporty, evening", prompt)
                self.assertTrue(resident._fits(decision, schema))
                self.assertFalse(resident._fits(dict(quick=dict(wear="other")), schema))
                return decision

            result = resident.turn(kind, c, "", ask, express.read)
            self.assertEqual(result["steps"], [dict(do="wear", outfit="sporty")])
            if kind == "hear":
                self.assertTrue(result["finished"])
