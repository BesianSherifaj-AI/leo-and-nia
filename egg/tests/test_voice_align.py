"""Exercise CTC state transitions and real locally installed alignment."""
from pathlib import Path
import sys
import unittest

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT / "egg"))
from tts.align import Aligner, _character_words, _labels, available, viterbi
from tts.audio import RATE


class CTCPath(unittest.TestCase):
    def test_repeats_need_a_blank(self):
        logits = np.full((5, 3), -10, np.float32)
        logits[range(5), [0, 1, 0, 1, 2]] = 0
        np.testing.assert_array_equal(viterbi(logits, [1, 1, 2]), [0, 1, 2, 3, 5])
        self.assertIsNone(viterbi(logits[:3], [1, 1, 2]))
        self.assertIsNone(viterbi(logits, []))
        # Frames cannot jump directly from one A to the next, even if blanks score worse.
        logits = np.array([[0, 5], [0, 5], [1, 4], [0, 6]], np.float32)
        path = viterbi(logits, [1, 1])
        self.assertEqual(path[2], 2)
        self.assertEqual(path[-1], 3)

    def test_utf16_and_numbers(self):
        self.assertEqual(list(_character_words("😀 Leó 8:05!", "en")),
                         [(3, 3, "Leó"), (7, 4, "8:05")])
        self.assertEqual(list(_character_words("こん！にちha", "ja")),
                         [(0, 1, "こ"), (1, 1, "ん"), (3, 1, "に"), (4, 1, "ち"), (5, 2, "ha")])
        self.assertEqual(_labels("ノート", "ja", {" ": 4, "ノ": 5, "ト": 6}),
                         [(5, "ノ", (0, 2)), (6, "ト", (2, 1))])
        vocab = {c: idx for idx, c in enumerate(" abcdefghijklmnopqrstuvwxyz", start=4)}
        labels = _labels("8:05", "en", vocab)
        self.assertEqual("".join(c for _, c, _ in labels), "eight oh five")
        self.assertTrue(all(span == (0, 4) for _, _, span in labels))
        self.assertEqual(_labels("abcdefghijklmnopqrstuvwxyz" * 20, "en", vocab), [])

    def test_empty_silent_and_bounded_skip_inference(self):
        aligner = Aligner(PROJECT / "work")
        silence = np.zeros(RATE, np.float32)
        for audio, line in ((silence, "Leo"), (silence + .1, "😃!!!"), (silence, ""),
                            (silence + .1, "A" * 2000), (np.array([0.1]), "Leo")):
            self.assertEqual(aligner.align(audio, line, "en"), ([], [], False))
        self.assertIsNone(aligner.session)


MODELS = PROJECT / "work/models"


@unittest.skipUnless(available(MODELS), "Omnilingual CTC pack is absent from work/models")
class LocalCTC(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.aligner = Aligner(MODELS)

    def audio(self, filename):
        path = MODELS / "voice-trials" / filename
        if not path.is_file():
            self.skipTest(f"Recorded local speech fixture missing: {filename}")
        rate, samples = wavfile.read(path)
        self.assertIn(rate, (24000, 44100))
        audio = samples.astype(np.float32) / 32768
        if rate != RATE:
            audio = resample_poly(audio, 80, 147)
        return audio

    def test_english_anchors_and_hard_rejection(self):
        audio = self.audio("baseline/en-06-m.wav")
        text = "🎈 Please bring the blue notebook."
        events, anchors, aligned = self.aligner.align(audio, text, "en", offset=9)
        self.assertTrue(aligned)
        self.assertEqual([(i, n) for _, i, n in anchors], [(12, 6), (19, 5), (25, 3), (29, 4), (34, 8)])
        self.assertTrue(any(shape == 21 for _, shape, _, _ in events))
        self.assertEqual(events[-1][1], 0)
        self.assertTrue(all(a[0] < b[0] for a, b in zip(events, events[1:])))
        self.assertEqual(self.aligner.align(audio, "紫雲英が開花しています。", "ja"), ([], [], False))

    def test_other_scripts_and_languages(self):
        for lang, text, name, minimum in (
            ("sq", "Mirëmëngjes, Nia!", "baseline/sq-01-m.wav", 2),
            ("it", "Per favore, porta il quaderno blu alla stazione.", "supertonic/it-06-m1.wav", 6),
            ("ja", "こんにちは、レオ。", "supertonic/ja-01-f1.wav", 5),
        ):
            with self.subTest(language=lang):
                audio = self.audio(name)
                events, anchors, aligned = self.aligner.align(audio, text, lang)
                self.assertTrue(aligned)
                self.assertGreaterEqual(len(anchors), minimum)
                self.assertTrue(all(0 <= t <= len(audio) / RATE for t, *_ in anchors))
                self.assertTrue(all(0 <= i < len(audio) for i, *_ in events))

    def test_unrelated_latin_transcript(self):
        audio = self.audio("baseline/en-01-m.wav")
        self.assertEqual(self.aligner.align(audio, "Three fast apples.", "en"), ([], [], False))


if __name__ == "__main__":
    unittest.main(verbosity=2)
