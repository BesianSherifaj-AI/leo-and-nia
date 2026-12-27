"""Albanian text spans, timeline, and native controls on the real local graphs."""
from io import BytesIO
from pathlib import Path
import sys
import tempfile
import unittest
import wave

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))

import numpy as np

from egg.tts.audio import RATE, loudness, pitch_track
from egg.tts.plan import Act
from egg.tts.shqip import MAX_PHONES, Shqip, available, formants, text_parts


MODELS = ROOT/"work"/"models"


class TextTests(unittest.TestCase):
    def test_output_is_bounded_and_spans_are_utf16(self):
        vocab = dict.fromkeys(" abc")
        line = "🗨 aba "+"b"*320
        parts = list(text_parts(line, str, str, vocab, 6))
        self.assertGreater(len(parts),2)
        self.assertEqual(parts[0][0][1],(9,3))
        self.assertTrue(all(sum(len(seq) for seq,_,_ in part)+len(part)-1<=MAX_PHONES for part in parts))
        self.assertEqual({span for part in parts for _,span,_ in part},{(9,3),(13,320)})
        with self.assertRaisesRegex(ValueError,"2000 characters"):
            list(text_parts("a"*2001,str,str,vocab))

    def test_partial_pack_is_unavailable(self):
        with tempfile.TemporaryDirectory(dir=ROOT/"work") as tmp:
            self.assertFalse(available(tmp))
            with self.assertRaisesRegex(FileNotFoundError,"not installed"):
                list(Shqip(tmp).render("Përshëndetje!",Act()))

    def test_formant_shift_is_finite_and_keeps_the_waveform_length(self):
        x = np.sin(np.arange(2400,dtype=np.float32)*.067)
        transformed = formants(x,1.12)
        self.assertEqual(transformed.shape,x.shape)
        self.assertTrue(np.isfinite(transformed).all())


@unittest.skipUnless(available(MODELS),"Kokoro Shqip graphs absent in work/models")
class GraphTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        styles = {p.stem:p for p in (MODELS/"baseline-voices"/"kokoro"/"voices").glob("*.bin")}
        cls.engine = Shqip(MODELS,styles)

    def test_empty_is_silent_without_onnx(self):
        local = Shqip(MODELS)
        for value in ("","🗨! 😀","---","???"):
            self.assertEqual(list(local.render(value,Act())),[])
        self.assertIsNone(local.encoder)

    def test_real_audio_clock_and_number_spans(self):
        [(data,line)] = list(self.engine.render("🗨 Ora 10:30.",Act(),"Nia",offset=5))
        with wave.open(BytesIO(data)) as clip:
            pcm = np.frombuffer(clip.readframes(clip.getnframes()),dtype="<i2")/32768
            self.assertEqual(clip.getframerate(), RATE)
        self.assertAlmostEqual(line["seconds"],len(pcm)/RATE)
        self.assertEqual(line["alignment"],"model")
        self.assertEqual([word[1:] for word in line["words"]],[[8,3],[12,6]])
        self.assertEqual([unit[3] for unit in line["spoken"]],["Ora","dhjetë","e","tridhjetë"])
        t = [phone[0] for phone in line["phones"]]
        self.assertTrue(t and all(0<=a<b<line["seconds"] for a,b in zip(t,t[1:])))
        self.assertLessEqual(abs(loudness(pcm)+16),1)
        self.assertLess(np.max(abs(pcm)),.89)

    def test_model_speed_pitch_and_gain(self):
        text = "Më trego më shumë."
        [(x,_,_,_)] = list(self.engine.synthesize(text,Act()))
        [(y,_,_,_)] = list(self.engine.synthesize(text,Act(pitch=4,speed=1.35)))
        low, high = pitch_track(x),pitch_track(y)
        self.assertLess(len(y),len(x))
        self.assertGreater(np.median(high[high>0]),np.median(low[low>0])*1.1)
        [(normal,_)] = list(self.engine.render(text,Act()))
        [(quiet,_)] = list(self.engine.render(text,Act(gain=.5)))
        def db(data):
            with wave.open(BytesIO(data)) as clip:
                return loudness(np.frombuffer(clip.readframes(clip.getnframes()),dtype="<i2")/32768)
        self.assertGreater(db(normal)-db(quiet),4.5)


if __name__=="__main__":
    unittest.main(verbosity=2)
