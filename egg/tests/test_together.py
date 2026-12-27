import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_together
import resident


class TogetherTest(unittest.TestCase):
    def setUp(self):
        self.context = dict(name="Leo", peer="Nia", cast=["Nia"], people=["Nia"],
                            agency=2, clock="14:03:21", source="self", channel="Room")
        self.calls = []
        self.image = "data:image/jpeg;base64,/9j/2Q=="

    def decision(self, kind, value, **more):
        def ask(system, prompt, schema, **settings):
            self.calls.append((system, prompt, schema, settings))
            return value
        return resident.turn(kind, dict(self.context, **more), "Your voice", ask, str)

    def test_first_mind_seals_mine(self):
        request = {"with": "Nia", "what": "hand game", "in": 4, "beats": [0, 1], "secret": True,
                   "mine": [{"words": "plan only"}, {"right": [1, 0, 0, 1, 1]}]}
        result = self.decision("choose", {"together": request})
        self.assertEqual(result, {"together": request})
        self.assertNotIn("plan only", str(self.calls))
        self.assertIn("14:03:21", self.calls[0][1])

    def test_partner_chooses_exact_beats_and_may_decline(self):
        invite = {"from": "Leo", "with": ["Leo", "Nia"], "what": "hand game", "beats": [0, 1],
                  "clock": "14:03:25", "secret": True}
        accepted = {"mine": [{"step": {"do": "walk", "forward": 1, "right": 0}}, {"left": [1, 0, 0, 1, 1]}]}
        result = self.decision("togetherReply", accepted, invitation=invite)
        self.assertEqual(result, accepted)
        self.assertIn("14:03:25", self.calls[0][1])
        self.assertEqual(self.decision("togetherReply", {"refuse": True}, invitation=invite), {"mine": None})
        with self.assertRaises(ValueError):
            self.decision("togetherReply", {"mine": [{"words": "wrong count"}]}, invitation=invite)
        with self.assertRaises(ValueError):
            self.decision("togetherReply", {"mine": [{"say": "unexpected"}, {}]}, invitation=invite)

    def test_only_own_four_views_and_six_rows(self):
        moment = {"what": "practice", "frames": [{"time": "14:03:24.6", "offset": x, "image": self.image}
                                                   for x in (-.4, 0, .3, .9, 4)], "rows": list(map(str, range(9)))}
        self.decision("togetherReview", {}, moment=moment)
        parts = self.calls[-1][1]
        self.assertEqual(sum(p["type"] == "image_url" for p in parts), 4)
        self.assertEqual(sum(p.get("text", "").isdigit() for p in parts), 6)
        self.decision("togetherReview", {}, moment=moment, vision=False)
        self.assertNotIn("image_url", str(self.calls[-1][1]))

    def test_timed_sentence_and_action_target(self):
        result = self.decision("reply", {"timed": {"in": 4, "words": "Ready"}})
        self.assertEqual(result["timed"]["words"], "Ready")
        result = self.decision("act", {"steps": [{"do": "look", "target": "Nia", "at": "14:03:25"}], "then": "finished"})
        self.assertEqual(result["steps"], [{"do": "look", "at": "Nia", "timing": {"at": "14:03:25"}}])
        with self.assertRaises(ValueError):
            ability_together.clock({"in": 4, "when": "Nia claps"})
        with self.assertRaises(ValueError):
            ability_together.clock({"at": "14:63:25"})

    def test_a_timing_with_nothing_to_wait_for_keeps_the_steps(self):
        steps = [{"do": "stand", "timing": {"when": "starts to walk"}},
                 {"do": "look", "at": "Nia", "timing": {"at": "when I'm"}},
                 {"do": "say", "text": "Pond!", "timing": {"when": "finished"}},
                 {"do": "clap", "timing": {"when": "Nia claps"}}]
        result = self.decision("act", {"steps": steps, "then": "keep going"})
        self.assertEqual(len(self.calls), 1)
        self.assertEqual([row.get("untimed") for row in result["steps"]], ["starts to walk", "when I'm", "finished", None])
        self.assertTrue(all("timing" not in row for row in result["steps"][:3]))
        self.assertEqual(result["steps"][1]["at"], "Nia")
        self.assertEqual(result["steps"][3]["timing"], {"when": "Nia claps"})

    def test_a_named_person_with_an_unmeasured_event_is_still_explained(self):
        with self.assertRaisesRegex(ValueError, "Measured events"):
            ability_together.clock({"do": "clap", "timing": {"when": "Nia jumps"}}, ["Nia"])
        with self.assertRaisesRegex(ValueError, "HH:MM:SS"):
            ability_together.clock({"do": "clap", "timing": {"at": "14:63"}}, ["Nia"])

    def test_clear_no_wait_words_are_accepted_without_an_error(self):
        for value in ("now", "right now", "immediate", "immediately", "at once", "straight away"):
            row = {"do": "look", "target": "Nia", "timing": {"when": value}}
            ability_together.clock(row, ["Nia"])
            self.assertEqual(row.get("untimed"), value)
            self.assertNotIn("timing", row)
        row = {"do": "look", "target": "Nia", "timing": "immediate"}
        ability_together.clock(row, ["Nia"])
        self.assertEqual(row["untimed"], "immediate")


if __name__ == "__main__":
    unittest.main()
