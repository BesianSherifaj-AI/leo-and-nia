import unittest
from pathlib import Path
import sys
from threading import Condition

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tts.plan import plan
from tts.routes import detect
from tts.text import Lexicon
from voice import Voice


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

    def test_new_routes_and_english_tie(self):
        for text, code in [("Dzień dobry!", "pl"), ("Bună dimineața!", "ro"),
                           ("Terima kasih!", "id"), ("Xin chào!", "vi"), ("the die", "en")]:
            self.assertEqual(detect(text), code)

    def test_absent_clip_returns_immediately_and_advertised_part_can_arrive(self):
        voice = object.__new__(Voice)
        voice.clips = {"first": (b"first", {"next": "second"})}
        voice.groups = {"first": ["first"]}
        voice.pending = {"first": object()}
        waits = []
        class Ready(Condition):
            def wait_for(self, predicate, timeout):
                if not predicate():
                    waits.append(timeout)
                    voice.clips["second"] = (b"second", {})
                return predicate()
        voice.ready = Ready()
        self.assertEqual(voice._get("gone", 5), (None, None))
        self.assertEqual(waits, [])
        self.assertEqual(voice._get("second", 5), (b"second", {}))
        self.assertEqual(waits, [5])


if __name__ == "__main__":
    unittest.main()
