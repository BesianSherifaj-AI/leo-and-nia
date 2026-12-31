"""One serial CPU speech queue. Optional local neural voices, then Windows SAPI."""
from collections import OrderedDict
from pathlib import Path
import queue
import re
import struct
import threading
import time
from xml.sax.saxutils import escape
import zlib
from uuid import uuid4

PREFER = {"Leo": ("mark", "david", "guy", "ryan"), "Nia": ("zira", "jenny", "aria", "hazel", "susan")}
RATE = {"Leo": 0, "Nia": 1}
TIMEOUT = 5
VOICE_ROOT = Path(__file__).resolve().parent / "data" / "voice"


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


def _speech(text, rate, pitch, tone):
    """Build SAPI XML and map each text fragment back to the clean caption."""
    settings, pauses = {}, {}
    for item in tone[:6] if isinstance(tone, list) else ():
        if not isinstance(item, dict) or not all(type(v) is int for v in item.values()):
            continue
        if item.keys() == {"at", "ms"} and 1 <= item["ms"] <= 2000:
            pauses[item["at"]] = item["ms"]
        elif len(item) == 1:
            key, value = next(iter(item.items()))
            if (key in ("rate", "pitch") and -10 <= value <= 10) or (key == "volume" and 0 <= value <= 100):
                settings[key] = value

    tags = [("pitch", "absmiddle", pitch)]
    for key, attr, base in (("rate", "speed", rate), ("volume", "level", 0), ("pitch", "middle", pitch)):
        if key in settings:
            value = settings[key]
            if key != "volume":
                value = max(-10, min(10, base + value)) - base
            tags.append((key, attr, value))
    xml = "".join(f'<{key} {attr}="{value}">' for key, attr, value in tags)
    words = (m.start() for m in re.finditer(r"\S+", text) if any(c.isalnum() for c in m[0]))
    breaks = [(i, pauses[n]) for n, i in enumerate(words, 1) if n in pauses]
    spans = []
    start = plain = 0
    for end, ms in breaks + [(len(text), 0)]:
        part = text[start:end]
        # SAPI counts XML up to the fragment, then decoded UTF-16 within it (&amp; is one unit).
        size = len(part.encode("utf-16-le")) // 2
        spans.append((len(xml.encode("utf-16-le")) // 2, plain, size))
        xml += escape(part)
        if ms:
            xml += f'<silence msec="{ms}"/>'
        start, plain = end, plain + size
    return xml + "".join(f"</{key}>" for key, _, _ in reversed(tags)), spans


def _timeline(pcm, spans, events, stream):
    seconds = len(pcm) / 44100
    shapes, words = [], []
    for source, position, value, length in events:
        if source != stream:
            continue
        onset = float(position) / 44100
        if not 0 <= onset <= seconds:
            continue
        if length is None:
            if 0 <= value <= 21:
                shapes.append([onset, value])
        elif length > 0:
            for xml, plain, size in spans:
                if xml <= value and value + length <= xml + size:
                    words.append([onset, plain + value - xml, length])
                    break
    return {"seconds": seconds, "shapes": sorted(shapes, key=lambda e: e[0]),
            "words": sorted(words, key=lambda e: e[0])}


class Voice:
    def __init__(self, keep=36):
        self.jobs = queue.Queue(maxsize=24)
        self.pending = {}
        self.clips = OrderedDict()
        self.groups = OrderedDict()
        self.rendered = {}
        self.bytes = 0
        self.ready = threading.Condition()
        self.keep = keep
        self.names = []
        self.models = {"shqip": False, "zonos": False, "ctc": False}
        self.error = ""
        self.root = VOICE_ROOT
        self.installing = False
        self.setup_error = ""
        self.setup_progress = {"name": "", "done": 0, "size": 0}
        self._offline = False
        self.started = threading.Event()
        threading.Thread(target=self._run, daemon=True).start()

    def setup(self, token=None):
        """The studio shows the offline offer first. Only a matching host click can install."""
        from tts.fetch import offer, install
        with self.ready:
            info=offer(self.root)
            if token is not None and not self.installing and info["needed"]:
                if token!=info["token"]:
                    raise ValueError("Voice sources changed. Review the offer again.")
                self.installing=True
                self.setup_error=""
                self.setup_progress = {"name": "", "done": 0, "size": 0}
                def load():
                    try:
                        def report(name, done, size):
                            with self.ready:
                                self.setup_progress = {"name": name, "done": done, "size": size}
                        install(self.root,token=token,progress=report)
                        self.jobs.put(None)
                    except Exception as exc:
                        self.setup_error=str(exc)[:200]
                        self.installing=False
                threading.Thread(target=load,daemon=True).start()
            return dict(info,busy=self.installing,error=self.setup_error,progress=dict(self.setup_progress))

    def say(self, key, who, text, name="", rate=0, pitch=0, tone=None, age=30, size=1, mode="auto", language=""):
        key = str(key)
        job = (key, str(who), text, name, rate, pitch, tone, age, size, mode, language)
        with self.ready:
            if self._offline and not any(isinstance(t, dict) and "sound" in t for t in tone or []):
                return
            if job == self.pending.get(key) or job == self.rendered.get(key):
                return
            # A restored session can reuse a caption number with a different line.
            self._discard(key)
            self.pending[key] = job
            try:
                self.jobs.put_nowait(job)
            except queue.Full:
                self.error = "Full"
                self._publish(job, None, None)

    def clip(self, key, wait=5):
        return self._get(str(key), wait)[0]

    def timeline(self, key, wait=5):
        return self._get(str(key), wait)[1]

    def waiting(self, key):
        with self.ready:
            return str(key) in self.pending or any(
                (self.clips.get(keys[-1], (None, None))[1] or {}).get("next") == key
                for root, keys in self.groups.items() if keys and root in self.pending)

    def look(self, key, wait=5):
        """Clip, timeline and whether it is still to come, all from one moment."""
        key = str(key)
        with self.ready:
            return *self._get(key, wait), self.waiting(key)

    def _get(self, key, wait):
        with self.ready:
            self.ready.wait_for(lambda: key in self.clips or not self.waiting(key), wait)
            return self.clips.get(key, (None, None))

    def _discard(self, root):
        self.rendered.pop(root, None)
        for key in self.groups.pop(root, []):
            self.bytes -= len(self.clips.pop(key, (None,))[0] or b"")

    def _publish(self, job, data, timeline, key=None, more=False):
        root = job[0]
        key = key or root
        with self.ready:
            if self.pending.get(root) is not job:
                return False
            if not more:
                del self.pending[root]
            if key == root and data is not None and timeline is not None:
                self.rendered[root] = job
            self.groups.setdefault(root, []).append(key)
            self.bytes += len(data or b"")
            self.clips[key] = (data, timeline)
            while len(self.groups) > max(1, self.keep) or self.bytes > 24_000_000 and len(self.groups) > 1:
                # A line that is still being spoken keeps its parts, or its next part could not be found.
                old = next((r for r in self.groups if r != root and r not in self.pending), None)
                if old is None:
                    break
                self._discard(old)
            self.ready.notify_all()
            return True

    def _stream(self, job, parts):
        key = job[0]
        until=None
        try:
            for data, line, more in parts:
                if more:
                    line["next"] = ("note-" if job[0].startswith(("note-", "preview-")) else "") + uuid4().hex
                if not self._publish(job, data, line, key, more):
                    return
                key = line.get("next")
                if more:
                    until=(until or time.monotonic())+line["seconds"]
                    yield until
        except Exception as exc:
            if key == job[0]:
                raise
            self.error = "Voice stopped: " + type(exc).__name__
            self._publish(job, None, None, key)

    def _run(self):
        # Capture even callbacks delivered inside Speak, before it returns the stream number.
        events, ended = [], set()

        class Events:
            def OnEndStream(self, stream, position):
                ended.add(stream)

            def OnViseme(self, stream, position, duration, next_id, feature, current):
                if stream not in ended:
                    events.append((stream, position, current, None))

            def OnWord(self, stream, position, char, length):
                if stream not in ended:
                    events.append((stream, position, char, length))

        engine = neural = None
        voices = {}
        try:
            import pythoncom
            import win32com.client
            pythoncom.CoInitialize()
            engine = win32com.client.DispatchWithEvents("SAPI.SpVoice", Events)
            engine.EventInterests = 33790
            voices = {v.GetDescription(): v for v in engine.GetVoices()}
        except Exception as exc:
            self.error = type(exc).__name__
            engine = None
        root = self.root
        def load_voice():
            nonlocal neural
            try:
                from tts.engine import Engine
                from tts.align import available as has_alignment
                candidate = Engine(root)
                candidate.shared=lambda:len(self.pending)>1
                warnings = []
                for lang,path in candidate.models.items():
                    if path:
                        try:
                            candidate.prepare(lang)
                            if lang=="en" and "decoder" in candidate.sessions:
                                list(candidate.clips("Leo","Warm up.",engine="old"))
                        except Exception as exc:
                            candidate.models[lang] = None
                            candidate.sessions.pop(lang,None)
                            if lang=="en":
                                candidate.sessions.pop("decoder",None)
                            warnings.append("Old " + lang + " voice: " + type(exc).__name__)
                self.setup_error = ", ".join(warnings)
                if not candidate.sessions and not any(candidate.installed.values()):
                    return
                if neural and neural.zonos:
                    neural.zonos.close()
                neural = candidate
                self.models = dict(candidate.installed,ctc=has_alignment(root))
                self.error = ""
            except Exception as exc:
                self.error = "Voice setup: " + type(exc).__name__
                self.setup_error=self.error
        if root.is_dir():
            load_voice()
        with self.ready:
            self.names = (neural.names if neural else []) + list(voices)
            self._offline = not engine and not neural
            self.started.set()
            self.ready.notify_all()
        active={}
        restart_sapi=False
        def advance(stream):
            until=next(stream,None)
            if until is not None:
                active[stream]=until
        while True:
            # Feed the speaker with least buffered time. Only one CPU pool runs at once.
            if active and (len(active)>=2 or self.jobs.empty()):
                stream=min(active,key=active.get)
                del active[stream]
                advance(stream)
                continue
            job = self.jobs.get()
            if job is None:
                load_voice()
                self.names = (neural.names if neural else []) + list(voices)
                self._offline = not engine and not neural
                self.installing=False
                continue
            if restart_sapi:
                restart_sapi=False
                try:
                    engine=win32com.client.DispatchWithEvents("SAPI.SpVoice",Events)
                    engine.EventInterests=33790
                    voices={v.GetDescription():v for v in engine.GetVoices()}
                except Exception as exc:
                    engine=None
                    voices={}
                    self.error="SAPI restart: "+type(exc).__name__
            _, who, text, name, rate, pitch, tone, age, size, mode, language = job
            sound = any(isinstance(t, dict) and "sound" in t for t in tone or [])
            warning = ""
            if neural and (name not in voices or mode!="old" and any(neural.installed.values())) or sound and not text:
                try:
                    from tts.engine import Engine
                    renderer = neural or Engine(root)
                    self.error = ""
                    stream=self._stream(job, renderer.clips(who, text, name, rate, pitch, tone, age, size, mode, language))
                    advance(stream)
                    if renderer.last_failure:
                        self.error = "Using previous voice. " + renderer.last_failure
                    continue
                except Exception as exc:
                    warning = "Neural voice unavailable: " + type(exc).__name__
            if not engine or not text:
                self.error = warning or self.error or "No voice"
                self._publish(job, None, None)
                continue
            try:
                stream = win32com.client.Dispatch("SAPI.SpMemoryStream")
                stream.Format.Type = 22  # 22 kHz, 16 bit, mono
                engine.AudioOutputStream = stream
                name, rate, pitch = character(who, list(voices), name, rate, pitch)
                if name:
                    engine.Voice = voices[name]
                engine.Rate = rate
                xml, spans = _speech(text, rate, pitch, tone)
                events.clear()
                ended.clear()
                number = engine.Speak(xml, 8 | 1)
                deadline = time.monotonic() + TIMEOUT
                while number not in ended:
                    pythoncom.PumpWaitingMessages()
                    if number in ended:
                        break
                    if time.monotonic() >= deadline:
                        restart_sapi=True
                        engine.Speak("", 2 | 1)
                        raise TimeoutError
                    time.sleep(.002)
                pcm = bytes(stream.GetData())
                if not pcm or len(pcm) % 2:
                    raise ValueError("Invalid 16-bit speech data")
                timeline = _timeline(pcm, spans, events, number)
                data = (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " +
                        struct.pack("<IHHIIHH", 16, 1, 1, 22050, 44100, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm)
                if sound or any(isinstance(t, dict) and ("style" in t or "stress" in t) for t in tone or []):
                    try:
                        from tts.fallback import enhance
                        data, timeline = enhance(who, text, tone, pcm, timeline)
                    except Exception as exc:
                        warning = "Voice cue unavailable: " + type(exc).__name__
                self.error = warning
            except Exception as exc:
                self.error = type(exc).__name__
                if getattr(exc,"excepinfo",None) and isinstance(exc.excepinfo[-1],int):
                    self.error+=" (SAPI 0x%08X)"%(exc.excepinfo[-1]&0xffffffff)
                data = timeline = None
            self._publish(job, data, timeline)
