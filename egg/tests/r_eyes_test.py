"""The real prompt includes the current eyes failure without adding advice."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mind


class EyesPrompt(unittest.TestCase):
    def test_unavailable_eyes_are_a_current_fact(self):
        c = {"name": "Leo", "cast": ["Nia"], "self": {"eyesUnavailable": True}}
        for room in (4096, 10000):
            messages = mind.compose(c, mind.identity(c), "A question.", room)
            self.assertEqual(str(messages).count("Your eyes do not work."), 1)
        c["self"].clear()
        self.assertNotIn("Your eyes do not work.", mind.identity(c))


if __name__ == "__main__":
    unittest.main()
