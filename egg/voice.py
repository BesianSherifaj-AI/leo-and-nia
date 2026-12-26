"""Local Windows voices. CPU only, no download and no online service."""
from collections import OrderedDict
import queue
import struct
import threading
from xml.sax.saxutils import escape
import zlib

PREFER = {"Leo": ("mark", "david", "guy", "ryan"), "Nia": ("zira", "jenny", "aria", "hazel", "susan")}
RATE = {"Leo": 0, "Nia": 1}


def character(who, names, name="", rate=0, pitch=0):
    """Voice, speed and pitch of one resident. Without a choice, the name decides, so it stays the same."""
    chosen = next((n for n in names if name and n == name), None)
    if chosen is None and who in PREFER:
        chosen = next((n for w in PREFER[who] for n in names if w in n.lower()), None)
        rate = rate or RATE[who]
    elif chosen is None and names:
        seed = zlib.crc32(who.encode())
        chosen = names[seed % len(names)]
        rate, pitch = rate or seed // 7 % 4 - 1, pitch or seed // 31 % 13 - 6
    return chosen, max(-10, min(10, int(rate))), max(-10, min(10, int(pitch)))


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

    def say(self, key, who, text, name="", rate=0, pitch=0, tone=None):
        try:
            self.jobs.put_nowait((str(key), str(who), text, name, rate, pitch))
        except queue.Full:
            pass

    def clip(self, key, wait=5):
        with self.ready:
            self.ready.wait_for(lambda: key in self.clips, wait)
            return self.clips.get(key)

    def timeline(self, key, wait=5):
        return None

    def _run(self):
        try:
            import pythoncom
            import win32com.client
            pythoncom.CoInitialize()
            engine = win32com.client.Dispatch("SAPI.SpVoice")
            voices = {v.GetDescription(): v for v in engine.GetVoices()}
            self.names = list(voices)
        except Exception as exc:
            self.error = type(exc).__name__
            self.started.set()
            return
        self.started.set()
        while True:
            key, who, text, name, rate, pitch = self.jobs.get()
            data = b""
            try:
                stream = win32com.client.Dispatch("SAPI.SpMemoryStream")
                stream.Format.Type = 22  # 22 kHz, 16 bit, mono
                engine.AudioOutputStream = stream
                name, rate, pitch = character(who, self.names, name, rate, pitch)
                if name:
                    engine.Voice = voices[name]
                engine.Rate = rate
                # The only markup is the pitch. Everything that was said is escaped.
                engine.Speak(f'<pitch absmiddle="{pitch}">{escape(text)}</pitch>', 8)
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
