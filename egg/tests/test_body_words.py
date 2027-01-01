"""What the prompt side knows about a body: old claims about it, and who may end an ordered arm pose."""
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import mind

PLACE = " inside the Egg. It is Monday, morning. Your hands are empty."
RESTS = ("standing", "sitting on the bench", "lying on the ground", "crouching", "carried by Leo", "falling", "in the air", "on the ground after a fall")


class BodyWords(unittest.TestCase):
    def test_an_old_posture_is_stale_and_the_present_one_is_not(self):
        for now in RESTS:
            for old in RESTS:
                with self.subTest(old=old, now=now):
                    told = mind._stale_memory_claim(f"09:00 You are {old} inside the Egg.", f"You are {now}{PLACE}")
                    self.assertEqual(told, old != now)
        for other in ("You are happy.", "Nia is lying on the ground.", "You drew a blue bridge."):
            self.assertFalse(mind._stale_memory_claim(other, "You are standing" + PLACE), other)

    def test_every_posture_of_the_engine_is_known(self):
        source = (Path(__file__).resolve().parents[1] / "web" / "bodynow.js").read_text(encoding="utf-8")
        texts = re.findall(r"text:'([^']+)'", source[source.index("export function restNow"):source.index("const same")])
        self.assertGreaterEqual(len(texts), 10)
        for text in texts:
            self.assertRegex(text, rf"^(?:{mind._RESTS})\b")

    def test_the_guides_say_who_may_change_ordered_arms(self):
        for text in (act.RULES, mind.MOVEMENT, mind.SMALL_MOVEMENT):
            self.assertRegex(text, r"unless told to keep them")


if __name__ == "__main__":
    unittest.main()
