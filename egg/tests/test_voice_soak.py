"""Queue and timeout soak with synthetic SAPI objects and no voice assets."""
from pathlib import Path
import struct
import sys
import time
import tracemalloc
import types
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import voice


class SyntheticVoice:
    def GetDescription(self):
        return "Synthetic SAPI Voice"


class SyntheticEngine:
    def __init__(self,events,stuck=False):
        self.events=events()
        self.stuck=stuck
        self.spoken=0

    def GetVoices(self):
        return [SyntheticVoice()]

    def Speak(self,text,flags):
        self.spoken+=1
        stream=self.spoken
        if text and not self.stuck:
            self.events.OnViseme(stream,0,1,0,0,1)
            self.events.OnEndStream(stream,0)
        return stream


class SyntheticMemoryStream:
    def __init__(self):
        self.Format=types.SimpleNamespace(Type=0)

    def GetData(self):
        return struct.pack("<h",1200)*64


class SyntheticCom:
    def __init__(self,stuck_first=False):
        self.stuck_first=stuck_first
        self.engines=[]

    def dispatch_with_events(self,name,events):
        engine=SyntheticEngine(events,self.stuck_first and not self.engines)
        self.engines.append(engine)
        return engine

    def dispatch(self,name):
        return SyntheticMemoryStream()

    def modules(self):
        pythoncom=types.ModuleType("pythoncom")
        pythoncom.CoInitialize=lambda:None
        pythoncom.PumpWaitingMessages=lambda:None
        client=types.ModuleType("win32com.client")
        client.DispatchWithEvents=self.dispatch_with_events
        client.Dispatch=self.dispatch
        win32com=types.ModuleType("win32com")
        win32com.client=client
        return {"pythoncom":pythoncom,"win32com":win32com,"win32com.client":client}


class VoiceSoak(unittest.TestCase):
    def environment(self,factory):
        root=Path(__file__).resolve().parents[2]/"work"/"voice-soak-absent"
        return patch.object(voice,"VOICE_ROOT",root),patch.dict(sys.modules,factory.modules())

    def test_two_thousand_synthetic_sapi_jobs_bound_queue_and_cache(self):
        factory=SyntheticCom()
        root_patch,modules_patch=self.environment(factory)
        root_patch.start()
        modules_patch.start()
        self.addCleanup(modules_patch.stop)
        self.addCleanup(root_patch.stop)
        tracemalloc.start()
        started=time.perf_counter()
        worker=voice.Voice()
        self.assertTrue(worker.started.wait(2))
        peak_bytes=0
        max_clips=0

        def finish(key):
            nonlocal peak_bytes,max_clips
            data=worker.clip(key,2)
            line=worker.timeline(key,0)
            self.assertIsNotNone(data,key)
            self.assertIsNotNone(line,key)
            self.assertEqual(data[:4],b"RIFF")
            peak_bytes=max(peak_bytes,worker.bytes)
            max_clips=max(max_clips,len(worker.clips))

        for i in range(24):
            key=f"burst-{i}"
            worker.say(key,"Leo",f"Synthetic sentence {i}.",name="Synthetic SAPI Voice")
        for i in range(24):
            finish(f"burst-{i}")
        for i in range(24,2000):
            key=f"soak-{i}"
            worker.say(key,"Leo",f"Synthetic sentence {i}.",name="Synthetic SAPI Voice")
            finish(key)
        elapsed=time.perf_counter()-started
        _,python_peak=tracemalloc.get_traced_memory()
        tracemalloc.stop()
        self.assertFalse(worker.pending)
        self.assertTrue(worker.jobs.empty())
        self.assertLessEqual(len(worker.groups),worker.keep)
        self.assertLessEqual(worker.bytes,24_000_000)
        self.assertEqual(worker.error,"")
        self.assertEqual(len(factory.engines),1)
        print("synthetic_sapi_soak jobs=2000 seconds=%.3f jobs_per_second=%.1f cache_clips=%d cache_bytes=%d python_peak_bytes=%d" %
              (elapsed,2000/elapsed,max_clips,peak_bytes,python_peak))

    def test_timeout_recreates_sapi_before_next_sentence(self):
        factory=SyntheticCom(stuck_first=True)
        root_patch,modules_patch=self.environment(factory)
        root_patch.start()
        modules_patch.start()
        self.addCleanup(modules_patch.stop)
        self.addCleanup(root_patch.stop)
        timeout_patch=patch.object(voice,"TIMEOUT",.004)
        timeout_patch.start()
        self.addCleanup(timeout_patch.stop)
        worker=voice.Voice()
        self.assertTrue(worker.started.wait(2))
        worker.say("stuck","Leo","This synthetic call stalls.",name="Synthetic SAPI Voice")
        self.assertIsNone(worker.clip("stuck",1))
        self.assertIsNone(worker.timeline("stuck",0))
        worker.say("next","Leo","This call completes.",name="Synthetic SAPI Voice")
        data=worker.clip("next",1)
        line=worker.timeline("next",0)
        self.assertIsNotNone(data)
        self.assertIsNotNone(line)
        self.assertEqual(len(factory.engines),2)
        self.assertEqual(worker.error,"")

    def test_repeated_request_reuses_pending_and_rendered_audio(self):
        factory = SyntheticCom()
        root_patch, modules_patch = self.environment(factory)
        with root_patch, modules_patch:
            worker = voice.Voice()
            self.assertTrue(worker.started.wait(2))
            with worker.ready:
                worker.say("key", "Leo", "First")
                pending = worker.pending["key"]
                worker.say("key", "Leo", "First")
                self.assertIs(worker.pending["key"], pending)
            clip = worker.clip("key", 1)
            self.assertIsNotNone(clip)
            worker.say("key", "Leo", "First")
            self.assertIs(worker.clip("key", 0), clip)
            worker.say("key", "Nia", "Replacement")
            self.assertIsNotNone(worker.clip("key", 1))
            self.assertEqual(factory.engines[0].spoken, 2)


if __name__=="__main__":
    unittest.main()
