"""Exercise the same restricted answer form and help route a resident sees."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express
import resident


class MirrorTest(unittest.TestCase):
    def test_explicit_wear_step_and_requested_help(self):
        c = dict(agency=2, name="Nia", source="host", outfit="casual")
        step = dict(do="wear", style="ponytail", hair="copper", roots="")
        decision = dict(steps=[step], then="finished")
        detail = 'At the wardrobe mirror choose style (ponytail), hair or roots.'
        for requested in (False, True):
            def ask(system, prompt, schema, **options):
                self.assertIn('help wear', prompt)
                self.assertEqual(detail in prompt, requested)
                if requested:
                    self.assertIn("wear (outfit=", prompt)
                    self.assertIn("wear (style=", prompt)
                self.assertTrue(resident._fits(decision, schema))
                for extra in (dict(who="Leo"), dict(body="man"), dict(elapsed=12), dict(atMirror=True),
                              dict(outfit="sporty"), dict(style="x"*17), dict(roots="x"*25), dict(hair=123)):
                    self.assertFalse(resident._fits({**decision, "steps": [{**step, **extra}]}, schema))
                return decision

            context = {**c, "helpByTarget": {"wear": detail}}
            if requested:
                context["help"] = "wear"
            answer = resident.turn("act", context, "", ask, express.read)
            self.assertEqual(answer["steps"], [step])


if __name__ == "__main__":
    unittest.main()
