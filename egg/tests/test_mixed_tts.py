import unittest
from pathlib import Path
import sys
from threading import Condition
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from scipy.signal import resample_poly

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tts.plan import plan
from tts.routes import detect, routed
from tts.shqip import Shqip
from tts.text import Lexicon
from tts.zonos import Zonos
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

    def test_shqip_publishes_first_chunk_before_decoding_the_second(self):
        shqip = Shqip.__new__(Shqip)
        shqip.rules = SimpleNamespace(normalize_text=str, phonemes=str)
        shqip.vocab = {}
        shqip.decode = Mock(return_value=(np.zeros(2400, np.float32), [], [], []))
        engine = SimpleNamespace(shqip=shqip, installed={"shqip": True}, models={}, legacy=Mock())
        parts = [[("a", (0, 1), "a")], [("b", (2, 1), "b")]]
        with patch("tts.shqip.text_parts", return_value=parts):
            clips = routed(engine, "Leo", "a b", "", 0, 0, None, 30, 1, "sq")
            data, line, more = next(clips)
            self.assertTrue(data.startswith(b"RIFF"))
            self.assertEqual((line["model"], more), ("shqip", True))
            self.assertEqual(shqip.decode.call_count, 1)
            self.assertFalse(next(clips)[2])
            self.assertEqual(list(clips), [])
            self.assertEqual(shqip.decode.call_count, 2)
            engine.legacy.assert_not_called()

    def test_zonos_resamples_only_the_unfinished_tail_on_the_same_clock(self):
        parts = [np.random.default_rng(length).standard_normal(length).astype(np.float32)
                 for length in (22, 640, 1703, 1, 510, 19, 444)]
        zonos = Zonos.__new__(Zonos)
        zonos.aligner = SimpleNamespace(session=object())

        def read(who, text, settings, stream, emit, english):
            for i, part in enumerate(parts):
                emit((part, i+1 < len(parts)))

        zonos._read = read
        with patch("tts.zonos.resample_poly", wraps=resample_poly) as resample:
            packets = list(zonos.packets("Leo", "fixture", {}))
        self.assertEqual([more for _,more in packets], [True]*6+[False])
        for i, (pcm, _) in enumerate(packets):
            np.testing.assert_array_equal(pcm, resample_poly(np.concatenate(parts[:i+1]), 80, 147))
            self.assertLessEqual(len(resample.call_args_list[i].args[0]), len(parts[i])+3*147)


if __name__ == "__main__":
    unittest.main()
