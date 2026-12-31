"""Synthetic resident references and a private CPU-only ZONOS3 pipe."""
from pathlib import Path
import os
import subprocess
import json
import struct
import threading
import weakref
from queue import Queue

import numpy as np
from scipy.signal import resample_poly
from .audio import RATE, loudness, wav

FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
PACK = "ZONOS3-Mini"
REFERENCE = (
    "Good morning. I left the blue notebook on the table by the window.",
    "Can you hear those little birds outside? They came back just before sunrise.",
    "The kettle is warm, and there is enough tea for both of us.",
    "Later today I want to walk down to the river and watch the boats.",
    "We can take the long way home through the garden.",
    "Please bring a pencil and a clean sheet of paper."
)


def make_prompts(root):
    from .engine import Engine
    root = Path(root).resolve()
    pack = root / PACK
    old = Engine(root / "baseline-voices" if (root / "baseline-voices").is_dir() else root)
    for who in ("Leo", "Nia"):
        sample = pack / (who + ".wav")
        prompt = pack / (who + ".npy")
        if prompt.exists() and sample.exists():
            try:
                prior = np.load(prompt, allow_pickle=False)
                if prior.shape == (192,) and np.isfinite(prior).all() and np.linalg.norm(prior) > 0:
                    continue
            except (OSError, ValueError, EOFError):
                pass
        # Never enroll an arbitrary file from disk. Build both artifacts from local Kokoro.
        pcm = bytearray()
        for sentence in REFERENCE:
            for data, line, more in old.clips(who, sentence, engine="old"):
                if line["source"] != "en":
                    raise ValueError("Expected a local Kokoro reference")
                pcm.extend(data[44:])
            pcm.extend(bytes(round(RATE * .26) * 2))
            if len(pcm) >= 17 * RATE * 2:
                break
        if not 15 <= len(pcm) / (RATE * 2) <= 25:
            raise ValueError("Reference duration outside 15–25 seconds")
        ref = np.frombuffer(pcm, "<i2").astype("f") / 32768
        staged = sample.with_suffix(".wav.new")
        staged.write_bytes(wav(ref))
        staged.replace(sample)
        tmp = pack / (who + ".pcm.npy")
        out = pack / (who + ".tmp.npy")
        try:
            np.save(tmp, resample_poly(ref, 147, 80))
            subprocess.run([root / "zbuild/spk-encoder-cli.exe", "gguf/spk-encoder.gguf",
                            "--audio", tmp.name, out.name, "--cpu"], cwd=pack, timeout=120,
                           check=True, creationflags=FLAGS, env=dict(os.environ, SPK_THREADS="6"))
            embedding = np.load(out, allow_pickle=False)
            if embedding.shape != (192,) or not np.isfinite(embedding).all():
                raise ValueError("Invalid resident embedding")
            out.replace(prompt)
        finally:
            tmp.unlink(missing_ok=True)
            out.unlink(missing_ok=True)


def available(root):
    root = Path(root)
    return (root / "zbuild/voice-pipe.exe").is_file() and all((root / PACK / name).is_file() for name in
        ("gguf/backbone-ptq.gguf", "gguf/zac-keep2.gguf", "gguf/steer.gguf", "Leo.npy", "Nia.npy"))


def controls(act, style):
    # Doses are steering directions, not calibrated changes in Hz or words per minute.
    values = {"delivery.tempo": (act.speed - 1) * 2, "pitch.pitch": act.pitch / 8,
              "pitch.pitch_range": act.span - 1, "delivery.loud": act.gain - 1}
    if act.whisper:
        values["delivery.whisper"] = 1
    if style == "sad":
        values["emotions.sad"] = 1
    if style in ("excited", "joking"):
        values["expressive.expressive"] = 1
    if act.stress:
        values["emphasis_nv_nodur.emphasis"] = 1
    return {k: max(-1, min(1, v)) for k, v in values.items() if v}


def _stop(child):
    if child.poll() is None:
        child.kill()
    child.wait(timeout=5)
    child.stdin.close()
    child.stdout.close()


class Zonos:
    def __init__(self, root):
        from .align import Aligner
        self.root = Path(root).resolve()
        self.aligner = Aligner(root)
        self.child = None
        self.lock = threading.Lock()
        self.cleanup = None

    def close(self):
        cleanup,self.cleanup = self.cleanup,None
        self.child = None
        if cleanup:
            cleanup()

    def _read(self, who, text, settings, stream, output, english=False):
        job = json.dumps(dict(who=who, text=text, controls=settings, stream=stream, english=english),
                         ensure_ascii=False).encode()
        if len(job) > 8192:
            raise ValueError("Voice clause too long")
        with self.lock:
            if not self.child or self.child.poll() is not None:
                self.close()
                self.child = subprocess.Popen([self.root / "zbuild/voice-pipe.exe"], cwd=self.root / PACK,
                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                    creationflags=FLAGS, env=dict(os.environ, ZAC_THREADS="6"))
                self.cleanup = weakref.finalize(self,_stop,self.child)
            child = self.child
            watchdog = threading.Timer(45, child.kill)
            watchdog.daemon = True
            watchdog.start()
            try:
                child.stdin.write(job + b"\n")
                child.stdin.flush()
                total = 0
                for _ in range(26):
                    header = child.stdout.read(4)
                    if len(header) != 4:
                        raise EOFError("ZONOS child stopped before the next packet")
                    head, = struct.unpack("<I", header)
                    size, more = head & 0x7fffffff, bool(head >> 31)
                    total += size
                    if not size or total > 44100 * 24:
                        raise ValueError("ZONOS did not finish the clause")
                    x = np.frombuffer(child.stdout.read(size * 4), "<f4")
                    if len(x) != size or not np.isfinite(x).all():
                        raise ValueError("Incomplete ZONOS audio")
                    output((x,more))
                    if not more:
                        return
                raise ValueError("Too many voice packets")
            except BaseException:
                self.close()
                raise
            finally:
                watchdog.cancel()

    def pcm(self, who, text, settings, english=False):
        result = []
        self._read(who,text,settings,False,result.append,english)
        return resample_poly(result[0][0],80,147)

    def packets(self, who, text, settings, english=False):
        # Drain the pipe even when the server switches to a second speaker mid-clause.
        queue = Queue(27)
        def run():
            try:
                self._read(who,text,settings,True,queue.put_nowait,english)
            except Exception as exc:
                queue.put_nowait(exc)
        threading.Thread(target=run,daemon=True).start()
        # Open the acoustic model while the native child loads its weights on first use.
        if self.aligner.session is None:
            try:
                self.aligner._load()
            except Exception:
                pass
        tail = wave = np.empty(0, dtype=np.float32)
        stable = overlap = 0
        while True:
            item = queue.get(timeout=95)
            if isinstance(item,Exception):
                raise item
            data,more = item
            raw = np.concatenate((tail,data))
            wave = np.concatenate((wave[:stable],resample_poly(raw,80,147)[overlap:]))
            yield wave,more
            if not more:
                return
            # A 147-sample input block maps to 80 output samples. Keep a full
            # block on both sides of the splice for the FIR's past and future.
            blocks = max(0,len(raw)//147-1)
            stable += blocks*80-overlap
            keep = max(0,blocks-1)
            tail = raw[keep*147:].copy()
            overlap = (blocks-keep)*80

    def clips(self, who, text, lang, act, style, offset, stream=True):
        from .engine import render
        from .text import expand
        spoken = text
        if lang == "en":
            import re
            spoken = re.sub(r"\S*\d\S*", lambda m: expand(m[0]) + m[0][len(m[0].rstrip('.,!?;:')):], text)
        settings = controls(act, style)
        # Full-window ASR favoured the lower English temperature only for Leo.
        english_sampler = lang == "en" and who == "Leo"
        if stream:
            source = self.packets(who, spoken, settings, english_sampler)
        else:
            source = [(self.pcm(who, spoken, settings, english_sampler),False)]
        start = trim = previous_gain = None
        seen = set()
        for raw,more in source:
            active = np.flatnonzero(abs(raw) > max(.0006, np.max(abs(raw)) * .005))
            if not len(active):
                if more:
                    continue
                raise ValueError("Empty ZONOS audio")
            if trim is None:
                trim = max(0, int(active[0])-360)
            # Retain FIR look-ahead and enough release for a final fade.
            end = len(raw)-960 if more else min(len(raw),max(int(active[-1])+865,(start or 0)+480))
            first = start is None
            if end <= trim:
                continue
            start = trim if first else start
            clip = raw[start:end].copy()
            try:
                events, anchors, measured = self.aligner.align(raw[trim:end],text,lang,offset,partial=more)
            except Exception:
                events, anchors, measured = [], [], False
            shift = start-trim
            if measured:
                events = [[max(0,t-shift),*row] for i,(t,*row) in enumerate(events)
                          if i+1 == len(events) or events[i+1][0] > shift]
                anchors = [[round(max(0,t-shift/RATE),5),a,n] for t,a,n in anchors if a not in seen and t*RATE>=shift]
                seen.update(a for _,a,_ in anchors)
            else:
                events, anchors = [], []
                for i in range(0,len(clip),RATE//40):
                    rms = np.mean(clip[i:i+RATE//40] ** 2) ** .5
                    events.append([i,1 if rms > .006 else 0,"",0])
            gain = min(12.,10**((-16-loudness(raw[trim:end]))/20))
            width = min(2400,len(clip))
            clip[:width] *= np.linspace(previous_gain or gain,gain,width)
            clip[width:] *= gain
            previous_gain = gain
            data,line = render(clip,events,anchors,act,source=lang,block=(first,not more))
            line["alignment"] = "ctc" if measured else "acoustic"
            yield data,line
            start = end

    def render(self, who, text, lang, act, style, offset):
        return next(self.clips(who,text,lang,act,style,offset,False))
