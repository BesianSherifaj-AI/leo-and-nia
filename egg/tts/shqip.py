"""The local Llafazani text and waveform ONNX graphs."""
import builtins
from dataclasses import replace
from difflib import SequenceMatcher
from hashlib import sha256
from pathlib import Path
import re
from types import ModuleType
import unicodedata

import numpy as np

from .audio import RATE
from .engine import SHAPE, read, render, session

FRAME = 600  # The ONNX decoder's samples per duration frame at 24 kHz.
MAX_PHONES = 118
MAX_TEXT = 2000
RULES = {
    "albanian_g2p": "a0ff4cdb06a55677f0f2f01b02539f0607c9b529fd3a80387c676ddd25f31492",
    "albanian_text": "dcb0f6ac0532f5b5c1a880d220ec8e68b721d767e3dec80e322ac9ddbf9c5e07",
}
FILES = (*[n+".py" for n in RULES], "onnx/vocab.json", "onnx/agon.npy", "onnx/dardan.npy",
         "onnx/llafazani_text.onnx", "onnx/llafazani_decoder.onnx")
SHAPES = {**SHAPE, "ʦ": 15, "ʣ": 15, "ɰ": 14}
EDGE_LEAD = 2 * FRAME
LEO = "agon"
NIA = "af_heart:0:style"
NIA_FALLBACK = "agon:1.13:formant:1.55"


def pack(root):
    root = Path(root)
    return root if root.name == "kokoro-shqip" else root / "kokoro-shqip"


def available(root):
    return all((pack(root)/name).is_file() for name in FILES)


def language_rules(root):
    # Pin the two executable text assets without mutating sys.path or sys.modules.
    modules = {}

    def local_import(name, *args, **kwargs):
        return modules[name] if name in modules else builtins.__import__(name, *args, **kwargs)

    for name, digest in RULES.items():
        path = root/(name+".py")
        source = path.read_bytes()
        if sha256(source).hexdigest() != digest:
            raise ValueError(f"Unverified Albanian text asset: {path.name}")
        module = ModuleType(name)
        module.__dict__["__builtins__"] = {**vars(builtins), "__import__": local_import}
        exec(compile(source, str(path), "exec"), module.__dict__)
        modules[name] = module
    return modules["albanian_text"]


def utf16(text):
    return len(text.encode("utf-16-le", errors="surrogatepass"))//2


def text_parts(text, normalize, phonemes, vocab, offset=0):
    """Carry source UTF-16 spans through upstream word/number normalization."""
    if len(text) > MAX_TEXT:
        raise ValueError(f"Shqip clause exceeds {MAX_TEXT} characters")
    original = [m for m in re.finditer(r"\S+", text) if any(c.isalnum() for c in m[0])]
    if not original:
        return
    cleaned = normalize(unicodedata.normalize("NFC", text))
    words = re.findall(r"\S+", cleaned)
    sound = ["".join(p for p in phonemes(w) if p in vocab) for w in words]
    spoken = [i for i, seq in enumerate(sound) if any(p in SHAPES for p in seq)]
    owner = {}

    def key(word):
        return "".join(c for c in unicodedata.normalize("NFC", word).casefold() if c.isalnum())

    groups = SequenceMatcher(None, [key(m[0]) for m in original],
                             [key(words[i]) for i in spoken], autojunk=False)
    for tag, a, b, i, j in groups.get_opcodes():
        if tag == "equal":
            spans = [(m.start(), m.end()) for m in original[a:b]]
        elif j > i:
            lo = min(a, len(original)-1)
            hi = max(lo, b-1)
            spans = [(original[lo].start(), original[hi].end())]*(j-i)
        else:
            continue
        for k, (start, end) in zip(spoken[i:j], spans):
            owner[k] = (offset + utf16(text[:start]), utf16(text[start:end]))

    part = []
    count = 0
    for index, seq in enumerate(sound):
        if not seq:
            continue
        label = words[index].strip(".,;:!?…«»\"“”()[]")
        while seq:
            cap = MAX_PHONES-count-(1 if part else 0)
            if cap < min(MAX_PHONES, len(seq)) and part:
                yield part
                part, count = [], 0
                cap = MAX_PHONES
            chunk, seq = seq[:cap], seq[cap:]
            part.append((chunk, owner.get(index), label))
            count += len(chunk)+(len(part)>1)
    if part:
        yield part


def formants(x, ratio):
    """Move the spectral envelope up while preserving the model's excitation and clock."""
    n, hop = 1024, 256
    window = np.hanning(n).astype(np.float32)
    padded = np.pad(x, (n//2, n))
    frames = np.lib.stride_tricks.sliding_window_view(padded, n)[::hop]
    spectrum = np.fft.rfft(frames*window)
    cepstrum = np.fft.irfft(np.log(np.maximum(abs(spectrum), 1e-6)), n)
    cepstrum[:, 37:-36] = 0
    envelope = np.fft.rfft(cepstrum, n).real
    f = np.arange(envelope.shape[1])
    target = np.array([np.interp(f/ratio, f, row) for row in envelope])
    synth = np.fft.irfft(spectrum*np.exp(np.clip(target-envelope, -1.4, 1.4)), n)*window
    output, weight = np.zeros_like(padded), np.zeros_like(padded)
    blend = window**2
    for i, row in enumerate(synth):
        start = i*hop
        output[start:start+n] += row
        weight[start:start+n] += blend
    region = slice(n//2,n//2+len(x))
    return output[region]/np.maximum(weight[region], 1e-6)


class Shqip:
    def __init__(self, root, styles=None):
        self.root = pack(root)
        self.styles = dict(styles or {})
        packaged = self.root/"onnx"/"af_heart.bin"
        if packaged.is_file():
            self.styles.setdefault(packaged.stem,packaged)
        self.voices = {}
        self.encoder = None
        self.rules = None

    def prepare_text(self):
        if self.rules is not None:
            return
        if not available(self.root):
            raise FileNotFoundError("Kokoro Shqip is not installed")
        self.vocab = read(self.root/"onnx"/"vocab.json")
        self.rules = language_rules(self.root)

    def prepare(self):
        if self.encoder is not None:
            return
        self.prepare_text()
        path = self.root/"onnx"
        self.decoder = session(path/"llafazani_decoder.onnx")
        self.encoder = session(path/"llafazani_text.onnx")

    def vector(self, name, length):
        if name not in self.voices:
            if name in ("agon","dardan"):
                table = np.load(self.root/"onnx"/(name+".npy"), mmap_mode="r", allow_pickle=False)
            else:
                table = np.memmap(self.styles[name], dtype="<f4", mode="r")
            self.voices[name] = table.reshape(-1,256)
        table = self.voices[name]
        return np.array(table[min(len(table)-1,length-1)],dtype=np.float32)

    def style(self, voice, n):
        name, *recipe = voice.split(":")
        vector = self.vector(name,n)
        hz = tract = 1.0
        if recipe:
            amount, kind, *options = recipe
            amount = float(amount)
            if kind == "formant":
                tract, hz = amount, float(options[0])
            else:
                agon = self.vector("agon",n)
                start, stop = {"style": (0,256), "timbre": (0,128), "rhythm": (128,256)}[kind]
                vector[start:stop] = vector[start:stop]*(1-amount)+agon[start:stop]*amount
        return vector.reshape(1,256), hz, tract

    def decode(self, part, act, voice):
        phones, units = [], {}
        for seq, span, label in part:
            if phones:
                phones.append(" ")
            start = len(phones)
            phones.extend(seq)
            first = next((i for i,p in enumerate(seq) if p in SHAPES),None)
            if first is not None and span:
                units[start+first] = (*span,label)
        if not units:
            raise ValueError("No Albanian speech requested")
        self.prepare()
        # The upstream ghost word gives the model context before the real attack.
        ghost = self.rules.phonemes("Sot.")+" "
        prefix = ["", *[p for p in ghost if p in self.vocab]]
        tokens = [*prefix,*phones,""]
        unit_at = {i+len(prefix): word for i,word in units.items()}
        vector, pitch, tract = self.style(voice,len(tokens)-2)
        pace = .911 if voice=="dardan" else .900
        speed = [1 if i<len(prefix) or p in ",.;:!?…" else act.speed*pace for i,p in enumerate(tokens)]
        ids = [[self.vocab.get(p,0) for p in tokens]]
        mins = [[round(.20*RATE/FRAME) if p and p in ";:…" and i>len(prefix) else 0
                 for i,p in enumerate(tokens)]]
        # Give the decoder release context. The actual waveform tail is trimmed below.
        mins[0][-1] = round(.20*RATE/FRAME)
        asr, f0, noise, durations = self.encoder.run(None, {
            "input_ids": np.array(ids,dtype=np.int64),
            "style": vector,
            "speed": np.array([speed],dtype=np.float32),
            "min_frames": np.array(mins,dtype=np.int64),
            "pitch": np.array([pitch*2**(act.pitch/12)],dtype=np.float32),
        })
        frames = asr.shape[-1]
        if len(durations)!=len(tokens) or durations.sum()!=frames or np.any(durations<=0):
            raise ValueError("Shqip model returned incompatible phoneme durations")
        if act.span!=1:
            voiced = f0>45
            if np.any(voiced):
                center = np.median(f0[voiced])
                f0[voiced] = center * (f0[voiced]/center)**act.span
        raw, = self.decoder.run(None, {"asr": asr, "F0": f0, "N": noise, "style": vector,
                                      "valid": np.array([frames],dtype=np.float32)})
        raw = raw.ravel()
        if len(raw)!=frames*FRAME or not np.isfinite(raw).all():
            raise ValueError("Shqip model returned an invalid sample clock")
        edges = np.r_[0,np.cumsum(durations)]*FRAME
        body_start = int(edges[len(prefix)]-EDGE_LEAD)
        x = raw[max(0,body_start):].copy()
        peak = np.max(abs(x))
        active = np.flatnonzero(abs(x)>max(.001,peak*.005))
        if not len(active):
            raise ValueError("Shqip model returned silence")
        # Keep the real onset and release, then rebase every cue to the clipped waveform.
        left = min(EDGE_LEAD,max(0,int(active[0])-360))
        x = x[left:int(active[-1])+865]
        if tract!=1:
            x = formants(x,tract)
        anchors, spoken, events, seen = [], [], [], set()
        for i in range(len(prefix),len(tokens)):
            p = tokens[i]
            start = max(0,int(edges[i]-EDGE_LEAD)-body_start-left)
            if start>=len(x):
                break
            shape = SHAPES.get(p,0)
            if shape or (p!=" " or durations[i]>=3):
                events.append([start,shape,p,0])
            if i in unit_at:
                off, size, label = unit_at[i]
                at = round(start/RATE,5)
                spoken.append([at,off,size,label])
                if off not in seen:
                    seen.add(off)
                    anchors.append([at,off,size])
        return x,events,anchors,spoken

    def synthesize(self, text, act, voice="agon", *, offset=0):
        self.prepare_text()
        for part in text_parts(text,self.rules.normalize_text,self.rules.phonemes,self.vocab,offset):
            if any(span for _,span,_ in part):
                yield self.decode(part,act,voice)

    def render(self, text, act, who="Leo", *, gap=0, offset=0):
        for data,line,_ in self.clips(text,act,who,gap=gap,offset=offset):
            yield data,line

    def clips(self, text, act, who="Leo", *, gap=0, offset=0):
        voice = LEO
        if who=="Nia":
            voice = NIA if NIA.split(":")[0] in self.styles else NIA_FALLBACK
        self.prepare_text()
        parts = [p for p in text_parts(text,self.rules.normalize_text,self.rules.phonemes,self.vocab,offset)
                 if any(span for _,span,_ in p)]
        for i, part in enumerate(parts):
            x, events, anchors, spoken = self.decode(part,act,voice)
            more = i+1 < len(parts)
            data,line = render(x,events,anchors,replace(act,pitch=0,span=1),0 if more else gap,"sq",spoken=spoken)
            yield data,line,more
