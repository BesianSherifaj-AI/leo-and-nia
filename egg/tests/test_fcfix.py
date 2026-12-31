"""Offline regression checks for the real resident decision forms."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express
import resident
from ability_draw import request as draw_request


class FinalCheck(unittest.TestCase):
    def test_fc04_shared_drawing_offers_yes_and_no(self):
        for busy in (False, True):
            with self.subTest(order_active=busy):
                def ask(system, prompt, schema, **options):
                    self.assertEqual(schema["properties"]["answer"]["enum"], ["yes", "no"])
                    return {"answer": "yes"}

                context = dict(name="Leo", agency=2, source="host", text="Draw together?",
                               sharedDrawingConsent=True, orderActive=busy)
                self.assertEqual(resident.turn("asked", context, "", ask, express.read)["answer"], "yes")

    def test_fc05_occupied_receiving_hand_offers_only_no(self):
        def ask(system, prompt, schema, **options):
            self.assertEqual(schema["properties"]["answer"]["enum"], ["no"])
            self.assertIn("Your right hand is full.", prompt)
            return {"answer": "no"}

        context = dict(name="Nia", agency=2, source="peer", text="Here, take the apple.",
                       offer=True, handFull=True, orderActive=False)
        self.assertEqual(resident.turn("asked", context, "", ask, express.read)["answer"], "no")

    def test_fc10_tablet_completion_does_not_claim_gallery_placement(self):
        _, prompt, _, _ = draw_request(dict(surface="tablet"))
        self.assertIn("album", prompt)
        self.assertNotIn("the album and the gallery", prompt)


if __name__ == "__main__":
    unittest.main()
