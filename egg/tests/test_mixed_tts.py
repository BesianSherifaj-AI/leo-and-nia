import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tts.plan import plan
from tts.text import Lexicon


def routes(text):
    lexicon = Lexicon(Path(__file__).resolve().parents[1] / "tts" / "misaki")
    result = []
    for part in plan(text, lexicon):
        if part.lang and (not result or result[-1] != part.lang):
            result.append(part.lang)
    return result


class MixedVoiceRoutingTests(unittest.TestCase):
    def test_albanian_english_order_and_comma_names(self):
        self.assertEqual(routes("Good morning, Nia! Mirëmëngjes, Leo!"), ["en", "sq"])
        self.assertEqual(routes("Si je sot? Are you ready to go?"), ["sq", "en"])
        self.assertEqual(routes("Faleminderit, thank you, and mirupafshim."), ["sq", "en", "sq"])


if __name__ == "__main__":
    unittest.main()
