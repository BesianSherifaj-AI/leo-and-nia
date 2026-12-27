"""Exercise the real voice worker using recorded SAPI calls. Never open a sound device."""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import voice

RECORDINGS = Path(__file__).resolve().parents[3] / "share" / "voice"
DAVID = "Microsoft David Desktop - English (United States)"
ZIRA = "Microsoft Zira Desktop - English (United States)"

NO_VOICE = lambda: patch.object(voice, "VOICE_ROOT", Path(__file__).with_name("no-voice-here"))


class Replay:
    """Speak delivers the first event immediately. Remaining events need a message pump."""
    def __init__(self, keep=36):
        self.jobs = deque()
        self.calls = []
        self.purged = False
        self.gate = threading.Event()
        self.gate.set()
        client = SimpleNamespace(DispatchWithEvents=self.connect, Dispatch=self.memory)
        modules = {"win32com": SimpleNamespace(client=client), "win32com.client": client,
                   "pythoncom": SimpleNamespace(CoInitialize=lambda: None, PumpWaitingMessages=self.pump)}
        # A voice folder on this PC would load the natural voices inside the patch, and numpy only loads once.
        with patch.dict(sys.modules, modules), NO_VOICE():
            self.worker = voice.Voice(keep)
            assert self.worker.started.wait(2) and not self.worker.error, self.worker.error

    def connect(self, kind, events):
        assert kind == "SAPI.SpVoice"
        self.sink = events()
        return self

    def GetVoices(self):
        return [SimpleNamespace(GetDescription=lambda: DAVID), SimpleNamespace(GetDescription=lambda: ZIRA)]

    def memory(self, kind):
        assert kind == "SAPI.SpMemoryStream"
        return SimpleNamespace(Format=SimpleNamespace(), GetData=lambda: self.pcm)

    def Speak(self, xml, flags):
        if flags == 3 and not xml:
            self.purged = True
            return
        self.calls.append((self.EventInterests, self.AudioOutputStream.Format.Type, flags,
                           self.Voice.GetDescription(), self.Rate, xml))
        self.number = len(self.calls)
        self.pcm, events = self.jobs.popleft()
        self.pending = deque(e for e in events if e[0] != "start")
        self.sink.OnWord(self.number - 1, "0", 21, 1)
        self.sink.OnViseme(self.number - 1, "0", 50, 0, 0, 8)
        self.sink.OnEndStream(self.number - 1, "0")
        if self.pending:
            self.deliver()
        return self.number

    def deliver(self):
        kind, _, *args = self.pending.popleft()
        callback = {"viseme": self.sink.OnViseme, "word": self.sink.OnWord, "end": self.sink.OnEndStream}
        callback[kind](self.number, *args)

    def pump(self):
        if self.gate.is_set():
            while self.pending:
                self.deliver()


class VoiceTest(unittest.TestCase):
    @unittest.skipUnless(RECORDINGS.is_dir(), "shared SAPI recordings unavailable")
    def test_recorded_streams(self):
        replay = Replay()
        worker = replay.worker
        tones = {"leo-tone": [{"rate": 3}, {"pitch": 4}, {"volume": 55}],
                 "nia-pause": [{"at": 2, "ms": 300}], "nia-plain": []}
        for key in ("leo-tone", "leo-plain", "leo-repeat", "nia-pause", "nia-plain", "nia-unicode"):
            with self.subTest(key=key):
                raw = json.loads((RECORDINGS / (key + ".json")).read_text(encoding="utf-8-sig"))
                wav = (RECORDINGS / (key + ".wav")).read_bytes()
                replay.jobs.append((wav[44:], raw["events"]))
                who = key.split("-")[0].title()
                # An explicit casting preserves the recorded zero rate on two Zira takes.
                name = ZIRA if who == "Nia" and not raw["rate"] else ""
                worker.say(key, who, raw["text"], name, tone=tones.get(key))
                line = worker.timeline(key, 1)
                self.assertIsNotNone(line, worker.error)
                self.assertEqual(replay.calls[-1], (33790, 22, 9, raw["voice"], raw["rate"], raw["xml"]))
                self.assertEqual(worker.clip(key, 0), wav)
                self.assertEqual(set(line), {"seconds", "words", "shapes"})
                self.assertAlmostEqual(line["seconds"], raw["bytes"] / 44100, delta=1 / 22050)
                self.assertEqual(line["shapes"], [[float(e[2]) / 44100, e[-1]]
                                                  for e in raw["events"] if e[0] == "viseme"])
                self.assertIn(21, [v for _, v in line["shapes"]])
                self.assertEqual([t for t, _, _ in line["words"]],
                                 [float(e[2]) / 44100 for e in raw["events"] if e[0] == "word"])
                plain = raw["text"].encode("utf-16-le")
                slices = [plain[2*i:2*(i+n)].decode("utf-16-le") for _, i, n in line["words"]]
                self.assertEqual(slices, re.findall(r"\w+|&|🎈", raw["text"]))
                for group in ("shapes", "words"):
                    self.assertEqual(line[group], sorted(line[group]))
                    self.assertTrue(all(0 <= e[0] <= line["seconds"] for e in line[group]))

    def test_escape_and_pause(self):
        text = '🎈 <tag> & "now" 23!'
        xml, _ = voice._speech(text, 2, -4, [{"rate": 10}, {"pitch": -9}, {"volume": 0},
                                             {"at": 2, "ms": 1}, {"at": 2, "ms": 300}, {"at": 99, "ms": 50}])
        self.assertEqual(xml, '<pitch absmiddle="-4"><rate speed="8"><volume level="0"><pitch middle="-6">'
                         '🎈 &lt;tag&gt; &amp; <silence msec="300"/>"now" 23!</pitch></volume></rate></pitch>')
        bad = [{"at": 1, "ms": '1"/><audio/>'}, {"volume": True}, {"rate": 11}, {"pitch": 1.5},
               {"volume": 101}, {"at": 1, "ms": 2001}]
        self.assertEqual(voice._speech(text, 0, 0, bad), voice._speech(text, 0, 0, None))

    def test_waiters_and_eviction(self):
        replay = Replay(keep=2)
        worker = replay.worker
        replay.gate.clear()
        for n in (1, 2, 3):
            replay.jobs.append((bytes([n, 0]) * 2205, [
                ["viseme", 1, "882", 10, 7, 0, n], ["viseme", 1, "0", 10, 1, 0, 0],
                ["viseme", 1, "0", 10, 1, 0, 22], ["word", 1, "-1", 21, 1],
                ["word", 1, "4411", 21, 1], ["word", 1, "0", 21, 1],
                ["end", 1, "4410"], ["word", 1, "0", 22, 1], ["viseme", 1, "0", 10, 1, 0, 9]]))
        worker.say(1, "Leo", "hi")
        worker.say(2, "Nia", "hi")
        with ThreadPoolExecutor(4) as pool:
            reads = [(pool.submit(worker.clip, n, 1), pool.submit(worker.timeline, str(n), 1)) for n in (1, 2)]
            self.assertIsNone(worker.clip(1, 0))
            self.assertIsNone(worker.timeline(1, 0))
            replay.gate.set()
            for n, (wav, line) in enumerate(reads, 1):
                self.assertEqual(wav.result()[44:], bytes([n, 0]) * 2205)
                self.assertEqual(line.result(), {"seconds": .1, "shapes": [[0, 0], [.02, n]], "words": [[0, 0, 1]]})
        worker.say(3, "Leo", "hi")
        self.assertIsNotNone(worker.timeline(3, 1))
        self.assertIsNone(worker.clip(1, 0))
        self.assertIsNone(worker.timeline(1, 0))
        self.assertIsNotNone(worker.clip(2, 0))

    def test_missing_end_and_recovery(self):
        replay = Replay()
        worker = replay.worker
        replay.jobs.append((b"12", []))
        with patch.object(voice, "TIMEOUT", .01):
            worker.say("lost", "Nia", "hi")
            self.assertIsNone(worker.timeline("lost", 1))
        self.assertTrue(replay.purged)
        self.assertEqual(worker.error, "TimeoutError")
        self.assertIsNone(worker.clip("lost", 0))
        replay.jobs.append((b"34", [["end", 1, "2"]]))
        worker.say("next", "Leo", "hi")
        self.assertEqual(worker.clip("next", 1)[44:], b"34")
        self.assertEqual(worker.timeline("next", 0)["shapes"], [])
        self.assertFalse(worker.error)

    def test_offline(self):
        with patch.dict(sys.modules, {"pythoncom": None}), NO_VOICE():
            worker = voice.Voice()
            self.assertTrue(worker.started.wait(1))
        self.assertEqual(worker.error, "ModuleNotFoundError")
        worker.say(8, "Leo", "hi")
        with ThreadPoolExecutor(2) as pool:
            for get in (worker.timeline, worker.clip):
                self.assertIsNone(pool.submit(get, 8, 1).result(.5))
        self.assertTrue(worker.jobs.empty())


if __name__ == "__main__":
    unittest.main()
