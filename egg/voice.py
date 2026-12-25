"""Local Windows voices. CPU only, no download and no online service."""
from collections import OrderedDict
import queue
import struct
import threading

PREFER = {"Leo": ("mark", "david", "guy", "ryan"), "Nia": ("zira", "jenny", "aria", "hazel", "susan")}
RATE = {"Leo": 0, "Nia": 1}


class Voice:
    def __init__(self, keep=36):
        self.jobs = queue.Queue(maxsize=24)
        self.clips = OrderedDict()
        self.ready = threading.Condition()
        self.keep = keep
        self.names = []
        self.error = ""
        self.started = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()

    def say(self, key, who, text):
        try:
            self.jobs.put_nowait((str(key), who, text))
        except queue.Full:
            pass

    def clip(self, key, wait=5):
        with self.ready:
            self.ready.wait_for(lambda: key in self.clips, wait)
            return self.clips.get(key)

    def _run(self):
        try:
            import pythoncom
            import win32com.client
            pythoncom.CoInitialize()
            engine = win32com.client.Dispatch("SAPI.SpVoice")
            voices = {v.GetDescription(): v for v in engine.GetVoices()}
            self.names = list(voices)
            pick = {}
            for who, wanted in PREFER.items():
                pick[who] = next((v for w in wanted for name, v in voices.items() if w in name.lower()), None)
        except Exception as exc:
            self.error = type(exc).__name__
            self.started.set()
            return
        self.started.set()
        while True:
            key, who, text = self.jobs.get()
            data = b""
            try:
                stream = win32com.client.Dispatch("SAPI.SpMemoryStream")
                stream.Format.Type = 22  # 22 kHz, 16 bit, mono
                engine.AudioOutputStream = stream
                if pick.get(who):
                    engine.Voice = pick[who]
                engine.Rate = RATE.get(who, 0)
                engine.Speak(text, 16)  # Plain text. Never interpret markup.
                pcm = bytes(stream.GetData())
                data = (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " +
                        struct.pack("<IHHIIHH", 16, 1, 1, 22050, 44100, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm)
            except Exception as exc:
                self.error = type(exc).__name__
            with self.ready:
                self.clips[key] = data
                while len(self.clips) > self.keep:
                    self.clips.popitem(last=False)
                self.ready.notify_all()
