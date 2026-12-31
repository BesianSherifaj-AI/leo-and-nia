"""Exercise the resident queue and native workers using only the isolated trial packs."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import sys
import threading
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"egg"))
from tts import align, shqip, zonos
from tts.engine import Engine
from tts.plan import Act, plan
from tts.routes import clauses, detect, routed
import voice

PACKS = ROOT/"work/models"
if "--trial-build" in sys.argv:
    sys.argv.remove("--trial-build")
    PACKS = PACKS/"v"
INSTALLED = shqip.available(PACKS) and zonos.available(PACKS)


class Routing(unittest.TestCase):
    def test_cues_follow_caption_words_across_languages(self):
        text = "🎈 Mirë se vini, Leo. Hello there! Buongiorno, grazie! おはよう。"
        parts = list(clauses(text,"",[{"at":4,"style":"sad"},{"at":6,"stress":1}]))
        self.assertEqual([lang for _,lang,_,_ in parts],["sq","sq","en","en","it","ja"])
        self.assertEqual(parts[1][0],"Leo.")
        self.assertIn({"style":"sad"},parts[-1][3])
        self.assertIn({"stress":1},parts[3][3])
        for piece,lang,offset,_ in parts:
            self.assertTrue(text.encode("utf-16-le")[offset*2:].decode("utf-16-le").startswith(piece))
        self.assertEqual(detect("Si je sot?"),"sq")
        self.assertEqual(detect("The sun is up."),"en")
        self.assertEqual(detect("مرحبا بالعالم"),"ar")
        self.assertEqual(detect("γειά σου"),"el")
        self.assertEqual(detect("无声。"),"zh")
        self.assertEqual(detect("🎈🤔"),"en")

    def test_automatic_choice_takes_the_clearest_voice_for_each_language(self):
        def fake(label):
            return lambda *a, **k: [(b"", {"by": label, "joinOut": False})]
        engine = SimpleNamespace(installed=dict(shqip=True, zonos=True), models=dict(en="kokoro", sq=None), styles={}, packs=None,
                                 shqip=SimpleNamespace(clips=lambda *a, **k: [(b"", {"by": "shqip"}, False)]),
                                 zonos=SimpleNamespace(clips=fake("zonos")), stream_voice=True, last_failure="",
                                 legacy=lambda *a, **k: [(b"", {"by": "kokoro"}, False)])
        text = "Hello there! Mirë se vini. Buongiorno, grazie!"
        by = lambda choice: [line["by"] for _, line, _ in routed(engine, "Nia", text, "", 0, 0, None, 30, 1, "", choice)]
        self.assertEqual(by("auto"), ["kokoro", "shqip", "zonos"])
        self.assertEqual(by("new"), ["zonos", "shqip", "zonos"])
        engine.models["en"] = None  # without the older pack the new voice still speaks
        self.assertEqual(by("auto"), ["zonos", "shqip", "zonos"])

    def test_limits_numbers_and_fixed_language(self):
        for text in ("", "🌞?", "......"):
            self.assertEqual(list(clauses(text,"",None)),[])
        self.assertEqual([r[0] for r in clauses("Ora 10:30. Më 15.03.2024.","sq",None)],
                         ["Ora 10:30.","Më 15.03.2024."])
        text = "T"*2000
        parts = list(clauses(text,"tr",None))
        self.assertEqual("".join(p[0] for p in parts),text)
        self.assertTrue(all(p[1]=="tr" and len(p[0])<=140 for p in parts))
        self.assertEqual(plan("Leo.",lambda x:x,fixed="sq")[0].lang,"sq")
        self.assertEqual(list(clauses("","",[{"sound":"sigh"}]))[0][3],[{"at":1,"sound":"sigh"}])

    def test_control_doses_only_for_explicit_cues(self):
        self.assertEqual(zonos.controls(Act(),None),{})
        controls = zonos.controls(Act(3,1.2,.5,.75,True,False,True),"whisper")
        self.assertLess(controls["delivery.tempo"],0)
        self.assertLess(controls["delivery.loud"],0)
        self.assertGreater(controls["pitch.pitch"],0)
        self.assertIn("emphasis_nv_nodur.emphasis",controls)
        self.assertEqual(controls["delivery.whisper"],1)


@unittest.skipUnless(INSTALLED,"Install real ZONOS3 and Shqip under work/models for native voice tests")
class Live(unittest.TestCase):
    def setUp(self):
        self.engine = Engine(PACKS)

    def tearDown(self):
        if self.engine.zonos:
            self.engine.zonos.close()

    def test_four_languages_audio_alignment_and_streaming(self):
        rows = list(self.engine.clips("Leo","Please bring the blue notebook. Ora është 10:30. Grazie per il tuo aiuto! 窓を開けてください。"))
        self.assertEqual({line["source"] for _,line,_ in rows},{"en","sq","it","ja"})
        self.assertEqual({line.get("model") for _,line,_ in rows},{"zonos","shqip"})
        self.assertTrue(any(line.get("joinOut") for _,line,_ in rows))
        for i,(data,line,more) in enumerate(rows):
            self.assertEqual(more,i<len(rows)-1)
            self.assertEqual(len(data)-44,round(48000*line["seconds"]))
            self.assertEqual(data[:4],b"RIFF")
            self.assertTrue(all(0<=r[0]<=line["seconds"] for r in line["shapes"]+line["words"]))
        self.assertFalse(rows[-1][2])

    def test_killed_child_falls_back_and_restarts(self):
        worker = self.engine.zonos = zonos.Zonos(PACKS)
        with ThreadPoolExecutor(1) as pool:
            job = pool.submit(list,self.engine.clips("Leo","Please bring the blue notebook."))
            limit = time.monotonic()+15
            while worker.child is None and time.monotonic()<limit:
                time.sleep(.01)
            first = worker.child
            self.assertIsNotNone(first)
            time.sleep(.1)
            first.kill()
            old = job.result(timeout=75)
        self.assertTrue(old)
        self.assertTrue(all(line.get("model") is None and line["source"]=="en" for _,line,_ in old))
        self.assertTrue(self.engine.last_failure)
        recovered = list(self.engine.clips("Nia","Please bring the blue notebook.",tone=[{"style":"sad"}]))
        self.assertTrue(all(line.get("model")=="zonos" for _,line,_ in recovered))
        self.assertNotEqual(worker.child.pid,first.pid)
        self.assertIsNotNone(first.poll())

    def test_crash_after_publishing_audio_does_not_repeat_the_caption(self):
        worker = self.engine.zonos = zonos.Zonos(PACKS)
        original = worker._read
        failed = []
        def interrupted(who,text,settings,stream,output,english):
            def publish(packet):
                output(packet)
                if packet[1] and not failed:
                    failed.append(worker.child)
                    worker.child.kill()
            return original(who,text,settings,stream,publish,english)
        with patch.object(worker,"_read",interrupted):
            pieces = self.engine.clips("Leo","Please bring the blue notebook to the table by the open window.")
            data,line,more = next(pieces)
            self.assertEqual(line["model"],"zonos")
            self.assertTrue(more and line["joinOut"] and data.startswith(b"RIFF"))
            with self.assertRaises((ValueError,OSError,EOFError)):
                list(pieces)
        self.assertIsNotNone(failed[0].poll())
        self.assertIsNone(worker.child)
        fresh = list(self.engine.clips("Nia","The window is open."))
        self.assertTrue(fresh)
        self.assertFalse(fresh[-1][2])
        self.assertTrue(all(line.get("model")=="zonos" for _,line,_ in fresh))

    def test_studio_to_viewer_with_real_engines(self):
        import server
        with patch.object(voice,"VOICE_ROOT",PACKS),patch.dict(sys.modules,{"pythoncom":None}):
            worker = voice.Voice(keep=4)
            self.assertTrue(worker.started.wait(75),worker.error)
        with ThreadingHTTPServer(("127.0.0.1",0),server.Handler) as room:
            room.origin = f"http://127.0.0.1:{room.server_port}"
            room.voice = worker
            room.runtime = SimpleNamespace(worker_key="test-worker",url="")
            room.host_key,room.stream_key = "test-host","test-viewer"
            loop = threading.Thread(target=room.serve_forever,args=(.02,),daemon=True)
            loop.start()
            conn = HTTPConnection("127.0.0.1",room.server_port,timeout=15)
            def post(data):
                conn.request("POST","/api/voice-preview",json.dumps(data),
                             {"Origin":room.origin,"X-Room-Key":"test-host"})
                reply = conn.getresponse()
                body = json.loads(reply.read())
                self.assertEqual(reply.status,200,body)
                return body
            try:
                for route,role,expected in [("speak","host",403),("voice-preview","viewer",403),
                                             ("voice-preview","worker",403),("voice-preview","host",400)]:
                    conn.request("POST","/api/"+route,"{}",{"Origin":room.origin,"X-Room-Key":"test-"+role})
                    blocked = conn.getresponse()
                    blocked.read()
                    self.assertEqual(blocked.status,expected)
                for key,who,mode,lang,text,model in [
                    ("english","Nia","new","en","The window is open.","zonos"),
                    ("shqip","Leo","new","sq","Dritarja është e hapur.","shqip"),
                    ("legacy","Nia","old","en","The window is open.",None)]:
                    tone = [{"style":"whisper"},{"rate":1},{"pitch":2},{"volume":65}] if key=="english" else []
                    key = "preview-"+str(uuid4())
                    result = post(dict(id=key,who=who,text=text,engine=mode,language=lang,tone=tone))
                    for _ in range(40):
                        if result.get("pending"):
                            self.assertEqual(result["retry"],key)
                            result = post(dict(continuation=key))
                            continue
                        self.assertTrue(result["ok"],worker.error)
                        line = result["timeline"]
                        self.assertEqual(line.get("model"),model,worker.error)
                        for ext in ("json","wav"):
                            conn.request("GET",f"/voice/{key}.{ext}?k=test-viewer")
                            response = conn.getresponse()
                            self.assertEqual(response.status,200)
                            body = response.read()
                            if ext=="json":
                                self.assertEqual(json.loads(body),line)
                            else:
                                self.assertEqual(body[:4],b"RIFF")
                                self.assertEqual(len(body)-44,round(48000*line["seconds"]))
                        key = line.get("next")
                        if not key:
                            break
                        result = post(dict(continuation=key))
                    else:
                        self.fail("The studio preview did not finish")
            finally:
                conn.close()
                room.shutdown()
                loop.join(5)
                self.assertFalse(loop.is_alive())

    def test_200_serial_and_two_simultaneous_speakers(self):
        import psutil
        with patch.object(voice,"VOICE_ROOT",PACKS),patch.dict(sys.modules,{"pythoncom":None}):
            worker = voice.Voice(keep=12)
            self.assertTrue(worker.started.wait(75),worker.error)
            self.assertEqual(worker.models,dict(zonos=True,shqip=True,ctc=align.available(PACKS)))
        def finish(key,model):
            count = 0
            while key:
                line = worker.timeline(key,100)
                self.assertIsNotNone(line,worker.error)
                self.assertEqual(line.get("model"),model,worker.error)
                self.assertEqual(worker.clip(key,0)[:4],b"RIFF")
                key = line.get("next")
                count += 1
                self.assertLess(count,100)
        worker.say("a","Leo","Please bring the blue notebook.")
        worker.say("b","Nia","Dritarja është hapur.")
        finish("a","zonos")
        finish("b","shqip")
        memory = []
        for i in range(200):
            who = ("Leo","Nia")[i%2]
            english = i%20==0
            worker.say(str(i),who,"The window is open." if english else f"Numri {i+1}.",
                       language="en" if english else "sq")
            finish(str(i),"zonos" if english else "shqip")
            self.assertFalse(worker.pending)
            self.assertLessEqual(len(worker.groups),12)
            self.assertLessEqual(worker.bytes,24_000_000)
            if (i+1)%10==0:
                proc = psutil.Process()
                rss = proc.memory_info().rss+sum(p.memory_info().rss for p in proc.children())
                memory.append(rss/1e6)
                print("lines",i+1,"RSS MB",round(memory[-1],2),"cache",worker.bytes,flush=True)
        self.assertLess(np.median(memory[-5:])-np.median(memory[5:10]),96)


if __name__=="__main__":
    unittest.main(verbosity=2)
