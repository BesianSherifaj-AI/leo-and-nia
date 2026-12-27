"""Regressions found against the supplied exports. No host voice assets or internet required."""
from pathlib import Path
import hashlib
import json
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import express
from tts import fetch
from tts.plan import plan
from tts.text import Lexicon, expand, words


class NaturalVoice(unittest.TestCase):
    def test_language_and_expansions(self):
        self.assertEqual({w.lang for w in words("I like jam on toast.")},{"en"})
        self.assertEqual([w.lang for w in words("Mirëdita Nia! Can you hear me?")],["sq","sq"]+["en"]*4)
        self.assertEqual(expand("12:35","sq"),"dymbëdhjetë e tridhjetë e pesë")
        self.assertEqual(expand("3,5kg","sq"),"tre presje pesë kilogramë")
        self.assertEqual(expand("21°C","sq"),"njëzet e një gradë celsius")
        self.assertEqual(expand("1","sq")+" "+expand("m","sq","1"),"një metër")
        self.assertEqual(expand("$2.05"),"two dollars and five cents")
        self.assertEqual(expand("p.sh.","sq"),"për shembull")
        self.assertEqual(expand("55km/h"),"fifty five kilometers per hour")
        self.assertEqual(expand("30km/h","sq"),"tridhjetë kilometra në orë")
        self.assertEqual(express.read("[overlap] [shout] Wait!").tone,[{"overlap":1},{"at":1,"style":"loud"}])
        self.assertFalse(express.read("I shout and laugh.").tone)
        row=express.read("Wait! [pause .3s] Now.")
        self.assertAlmostEqual(sum(p.gap for p in plan(str(row),lambda s:s,row.tone)),.3)

    def test_data_only_and_consent(self):
        tmp=Path(__file__).resolve().parents[2]/"work"
        tmp.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=tmp) as t,patch.object(fetch,"urlopen",side_effect=AssertionError):
            root=Path(t)/"voice"
            local=Path(t)/"voice-pack"
            (local/"misaki").mkdir(parents=True)
            with ZipFile(local/fetch.WHEEL,"w") as z:
                z.writestr("misaki/__init__.py","raise RuntimeError()")
                for k in ("silver","gold"):
                    z.writestr("misaki/data/us_"+k+".json",json.dumps({"sample":k}))
            self.assertEqual(Lexicon(local/"misaki")("sample"),"gold")
            with self.assertRaises(ValueError):
                fetch.install(root,token="stale")
            self.assertFalse(root.exists())
            name="kokoro/test.bin"
            expected=hashlib.sha256(b"abc").hexdigest()
            (local/"kokoro").mkdir()
            (local/name).write_bytes(b"bad")
            with patch.object(fetch,"FILES",{name:(3,expected)}),patch.object(fetch,"GRAPHS",()):
                info=fetch.offer(root)
                self.assertEqual(info["files"][0]["bytes"],3)
                with self.assertRaises(ValueError):
                    fetch.install(root,token=info["token"])
                self.assertFalse(root.exists())
                (local/name).write_bytes(b"abc")
                fetch.install(root,token=info["token"])
                self.assertEqual((root/name).read_bytes(),b"abc")
                self.assertFalse(fetch.offer(root)["needed"])

    def test_stream_geometry_and_word_ownership(self):
        try:
            import numpy as np
            from tts.engine import timing
            from tts.stream import splice
        except ImportError:
            self.skipTest("Optional CPU DSP dependencies")
        p=plan("8:05",lambda w:"ˈa")[0]
        units=[]
        _,events,word,_=timing(list(zip(p.phones,p.owners)),np.ones(len(p.phones))*3,spoken=units)
        self.assertEqual([a[-1] for a in units],["eight","oh","five"])
        self.assertEqual(len(word),1)
        self.assertEqual([a[0] for a in units],sorted(set(a[0] for a in units)))
        self.assertTrue(all(a[1:3]==[0,4] for a in units))
        x=np.sin(np.arange(5200)*.045)
        mixed=splice(x[:1500],x[23:].copy())
        self.assertEqual(mixed[0],x[0])
        self.assertEqual(mixed[-1],x[-1])
        self.assertLess(np.max(abs(np.diff(mixed))),.06)

    def test_intersample_headroom(self):
        try:
            import numpy as np
            from scipy.signal import resample_poly
            from tts.audio import finish
        except ImportError:
            self.skipTest("Optional CPU DSP dependencies")
        # Full adjacent samples hide a peak between them when played at a higher rate.
        x=np.zeros(12000,dtype="f")
        x[5000:5004]=[-.7,.91,.91,-.7]
        self.assertGreater(abs(resample_poly(x,4,1)).max(),1)
        self.assertLess(abs(resample_poly(finish(x,normalize=False),4,1)).max(),.89)


if __name__=="__main__":
    unittest.main()
