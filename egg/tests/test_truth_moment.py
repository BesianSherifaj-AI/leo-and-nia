"""The prompt tells a resident what is in view, who holds what, and what is only named by the host."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import mind

ATTENTION = dict(targets=[], focus=None, detail=[], fringe=[], interrupts=[], working=["", "", "", ""])
OTHERS = ["Nia: in view, 2.3 m away, ahead, standing, holds orange in the right hand",
          "Your host (You): in the Egg, not in view"]


class TruthMoment(unittest.TestCase):
    def test_scene_prints_the_others_also_with_attention(self):
        text = act.scene(dict(where="Here.", attention=ATTENTION, others=OTHERS))
        for row in OTHERS:
            self.assertIn(row, text)

    def test_a_thing_only_named_by_the_host_stands_apart(self):
        c = dict(name="Leo", people=["Nia", "You"], small=["block", "apple"], namedUnseen=["apple"], available=[])
        lines = act._activities(c).splitlines()
        self.assertIn("Take: block.", lines)
        self.assertIn("Named by your host, not in view now: apple.", lines)
        self.assertNotIn("Named by your host", act._activities({**c, "namedUnseen": []}))
        # It can still be named in a step.
        self.assertIn("apple", str(act.steps_schema(c, listed=True)))

    def test_the_guide_tells_how_hands_and_looks_work(self):
        for words in ("the other must take it", "Check the result before saying it was given", "Look first, answer next turn",
                      "right hand first, drop empties both", "greet needs a free right hand"):
            self.assertIn(words, mind.MOVEMENT)
        for words in ("give only offers", "Look first, answer next turn"):
            self.assertIn(words, mind.SMALL_MOVEMENT)


if __name__ == "__main__":
    unittest.main()
