"""Local CPU speech contract. No network, GPU, installed voices or sound devices."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path[:0]=[str(Path(__file__).resolve().parents[1]),str(Path(__file__).resolve().parent)]
import express
from tts.text import Lexicon, words, expand, albanian
from tts.plan import checked, plan, profile, Act, SOUNDS

try:
    import onnxruntime
    import numpy as np
    from tts.engine import Engine, timing
    from tts.audio import RATE, loudness, finish, mouth_sound, inflect, pitch_track
    from voice_models import model
except ImportError:
    onnxruntime=None


class Language(unittest.TestCase):
    def test_normalization(self):
        for text,expected in (("08:05","eight oh five"),("3.5kg","three point five kilograms"),
                              ("CPU","see pee you"),("Dr.","doctor"),("1st","first"),("fooBar_4","foo bar underscore four"),
                              ("x==2","ex equals equals two"),("19°C","nineteen degrees Celsius")):
            self.assertEqual(expand(text),expected)
        w=list(words("🎈 Leo, si je? It's 9:05."))
        self.assertEqual(w[0].start,3)
        self.assertEqual([a.lang for a in w],["en","sq","sq","en","en"])
        self.assertIn("ʃ",albanian("shqip"))
        self.assertEqual([w.lang for w in words("Përshëndetje, faleminderit! Hello.")],["sq","sq","en"])

    def test_cues_and_ownership(self):
        self.assertFalse(express.read("[sadness] I laugh.").tone)
        self.assertFalse(express.read("[no sigh] Fine.").tone)
        self.assertEqual(checked([{"style":"sad","pitch":1},{"at":-1,"sound":"hm"},{"rate":True}]),[])
        row=express.read("[whisper] Look [stress] here. [sigh]")
        p=plan(str(row),lambda w:w,row.tone)
        self.assertTrue(p[0].act.whisper and not p[0].act.stress and p[1].act.stress)
        self.assertEqual(p[-1].sound,"sigh")
        self.assertEqual(plan("",lambda w:w),[])
        self.assertEqual(plan("one\n\ntwo",lambda w:w)[0].gap,.46)
        self.assertTrue(all(len(p.phones)<=181 for p in plan("9"*310,lambda w:w)))
        profiles={profile("Resident"+str(i),["af_heart","af_bella","am_michael","am_fenrir"]) for i in range(20)}
        self.assertEqual(len(profiles),20)


@unittest.skipUnless(onnxruntime,"optional CPU dependencies")
class LocalModels(unittest.TestCase):
    def setUp(self):
        work=Path(__file__).resolve().parents[2]/"work"
        work.mkdir(exist_ok=True)
        tmp=tempfile.TemporaryDirectory(dir=work)
        self.addCleanup(tmp.cleanup)
        self.root=root=Path(tmp.name)
        for folder in ("kokoro","misaki","albanian"):
            (root/folder).mkdir()
        k=root/"kokoro"
        vocab={c:i+1 for i,c in enumerate("ˈˌabcdefghijklmnopqrstuvwxyzɡɾəIʃɛɑɪO.!? ,^$_")}
        (k/"tokenizer.json").write_text(json.dumps({"model":{"vocab":vocab}}))
        (root/"misaki"/"us_gold.json").write_text(json.dumps({"hello":{"DEFAULT":"həlˈO"},"two":"tˈu"}))
        for n in ("am_michael","af_heart","am_fenrir"):
            np.ones((510,256),np.float32).tofile(k/(n+".bin"))
        model(k/"model_quantized.onnx")
        self.sq=root/"albanian"/"sq_AL-edon-medium.onnx"
        model(self.sq,True)
        self.sq.with_suffix(".onnx.json").write_text(json.dumps({"audio":{"sample_rate":22050},
                                                  "phoneme_id_map":{k:[v] for k,v in vocab.items()}}))
        self.engine=Engine(root)

    def test_inference(self):
        e=self.engine
        self.assertEqual(e.lexicon("hello"),"həlˈO")
        self.assertEqual(e.lexicon("twos"),"tˈuz")
        line="Hello Leo! Si je?"
        clips=list(e.clips("Leo",line))
        self.assertEqual([c[1]["source"] for c in clips],["en","sq"])
        self.assertEqual([c[2] for c in clips],[True,False])
        for data,t,_ in clips:
            self.assertEqual(data[:4],b"RIFF")
            self.assertEqual((len(data)-44)/48000,t["seconds"])
            self.assertTrue(t["phones"] and t["words"] and t["alignment"]=="model")
            self.assertEqual(e.sessions[t["source"]].get_providers(),["CPUExecutionProvider"])
        with patch.object(e,"run",side_effect=AssertionError):
            self.assertEqual(clips,list(e.clips("Leo",line)))

    def test_piper_without_durations_and_bad_alignment(self):
        model(self.sq,True,False)
        self.assertEqual(next(self.engine.clips("Nia","Si je?"))[1]["alignment"],"estimated")
        with self.assertRaises(ValueError):
            timing([("l",None)]*5,[1],np.ones(10))

    def test_signal(self):
        x=.16*np.sin(2*np.pi*180*np.arange(RATE)/RATE)
        shifted=inflect(x,Act(pitch=3))
        self.assertAlmostEqual(np.median(pitch_track(shifted)),214,delta=4)
        for name in SOUNDS:
            y=finish(mouth_sound(name,140)[0])
            self.assertAlmostEqual(loudness(y),-16,delta=.6)
            self.assertEqual((y[0],y[-1]),(0,0))
        self.assertEqual(len(inflect(x,Act(whisper=True))),len(x))

    def test_projection_and_length_controls(self):
        try:
            from google.protobuf import message_factory
        except ImportError:
            self.skipTest("optional graph preparation dependencies")
        from voice_models import projections
        from tts.graph import prepare
        from tts.engine import session
        a,b=self.root/"raw.onnx",self.root/"controlled.onnx"
        projections(a)
        with self.assertRaisesRegex(ValueError,"size limit"):
            prepare(a,b,max_bytes=1)
        self.assertFalse(b.exists())
        prepare(a,b)
        f=lambda x:np.asarray(x,dtype=np.float32)
        waveform,durations=session(b).run(None,dict(input_ids=np.array([[1,2,3]],np.int64),style=f([[1]*256]),
            speed=f([1]),pitch_ratio=f([1.2]),pitch_span=f([.5]),energy_scale=f([2]),duration_scale=f([1,2,.5])))
        np.testing.assert_allclose(waveform,[[152,214]],rtol=1e-5)
        np.testing.assert_allclose(durations,[[1,4,1.5]])
        projections(a,True)
        c=self.root/"piper.onnx"
        prepare(a,c)
        lengths=session(c).run(["durations"],dict(input=np.array([[1,2,3]],np.int64),
                                input_lengths=np.array([3],np.int64),scales=f([1,1,1])))[0]
        np.testing.assert_allclose(lengths,[[[1,2,3]]])

    def test_voice_queue(self):
        import voice
        with patch.dict(sys.modules,{"pythoncom":None}),patch.object(voice,"VOICE_ROOT",self.root):
            worker=voice.Voice(keep=2)
            self.assertTrue(worker.started.wait(2))
        self.assertIn("Kokoro af_heart",worker.names)
        worker.say("root","Nia","Hello! Si je?")
        next_id=worker.timeline("root",2)["next"]
        self.assertEqual(worker.clip(next_id,2)[:4],b"RIFF")
        self.assertNotIn("next",worker.timeline(next_id,0))
        worker.say("root","Nia","",tone=[{"sound":"hm"}])
        self.assertEqual(worker.timeline("root",2)["source"],"hm")
        self.assertIsNone(worker.clip(next_id,0))
        self.assertEqual(worker.bytes,len(worker.clip("root",0)))


if __name__=="__main__":
    unittest.main()
