"""Local Windows CPU draft benchmark. No microphone, network, or chat messages.

python -B tests/voice_bench.py --work <scratch> --models base small large-v3
Pass --moonshine <local-tiny-streaming-en-dir> with --models tiny-streaming
and expose the optional moonshine-voice wheel via PYTHONPATH.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import re
import statistics
import subprocess
import sys
import time
import wave
from importlib.metadata import version

for key in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ[key] = "2"
os.environ.update(CUDA_VISIBLE_DEVICES="-1", HF_HUB_OFFLINE="1")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
import speech

RATE = 16000
CASES = [
    ("David", "Hello there."),  # cold decode, excluded from scores
    ("David", "Leo, please walk forward and look at the whiteboard."),
    ("Zira", "Nia, turn left."),
    ("Hazel", "Leo, do not turn right."),
    ("David", "Nia, please step back."),
    ("Zira", "Look up, then look down."),
    ("Hazel", "Do not pick up the apple."),
    ("David", "Leo and Nia, what can you see?"),
    ("Zira", "Stop."),
    ("Hazel", "Turn right and face the red ball."),
    ("David", "Please do not move the pen."),
]
HOLDOUT = [
    ("Hazel", "Nia, look down at your hand."),
    ("Zira", "Leo, turn right and step forward."),
    ("David", "Please do not walk left."),
    ("Hazel", "Do not drop the ball, Leo."),
    ("Zira", "Nia, what is on the board?"),
    ("David", "Look at the eraser."),
    ("Hazel", "Step back."),
    ("Zira", "Stop moving."),
]
CONFUSABLE = [
    ("Zira", "Walk near the board."),
    ("Hazel", "Go near the red ball."),
    ("David", "Can you hear me?"),
    ("David", "Mia is a visitor."),
    ("Zira", "Please go near the apple and stop."),
    ("David", "Stay near the wall and look right."),
    ("Hazel", "Turn right and not left."),
    ("Zira", "Be near me."),
    ("David", "Nia and Leo, how are you?"),
]
KEYS = set("nia leo left right up down back forward not stop".split())
SYNTH = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo -ArgumentList 16000, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono)
try {
  foreach($line in (Get-Content -Raw -LiteralPath 'clips.json' | ConvertFrom-Json)) {
    $voice.SelectVoice('Microsoft '+$line.voice+' Desktop')
    $voice.SetOutputToWaveFile((Join-Path $PWD.Path $line.file), $fmt)
    $voice.Speak($line.text)
    $voice.SetOutputToNull()
  }
} finally { $voice.Dispose() }
"""


def clips(work, holdout, stress=False):
    work.mkdir(parents=True, exist_ok=True)
    entries = [dict(voice=v, text=t, file=f"clip-{i}.wav") for i, (v, t)
               in enumerate(CASES + (HOLDOUT if holdout or stress else []) + (CONFUSABLE if stress else []))]
    (work / "clips.json").write_text(json.dumps(entries, indent=2))
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", SYNTH],
                   cwd=work, check=True)
    joined, reference = bytearray(), []
    for i, row in enumerate(entries):
        with wave.open(str(work / row["file"]), "rb") as stream:
            assert stream.getparams()[:3] == (1, 2, RATE)
            raw = stream.readframes(stream.getnframes())
        if stress and 1 <= i <= 11:
            joined.extend(raw)
            reference.append(row["text"])
        yield row, raw
    if stress and len(joined) <= 30 * RATE * 2:
        yield dict(voice="joined", text=" ".join(reference)), joined
    for label, samples in [("silence", np.zeros(RATE)),
                           ("noise", np.random.default_rng(42).normal(0, 120, RATE))]:
        yield dict(voice=label, text=""), samples.astype("<i2").tobytes()


def words(text):
    return re.findall("[a-z]+", text.lower())


def distance(ref, hyp):
    row = list(range(len(hyp) + 1))
    for i, word in enumerate(ref, 1):
        new = [i]
        for j, got in enumerate(hyp, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (word != got)))
        row = new
    return row[-1]


def engine(name, args):
    if name == "tiny-streaming":
        from moonshine_voice import ModelArch, Transcriber
        if not args.moonshine or not args.moonshine.is_dir():
            raise ValueError("Pass --moonshine pointing at the local quantized model files")
        options = {"keyterm_boost": "2.5"} if args.joint else {}
        model = Transcriber(args.moonshine, ModelArch.TINY_STREAMING, options=options)
        if args.joint:
            model.set_keyterms(["Leo", "Nia", "Leo and Nia", "Nia and Leo"])
        elif args.names:
            model.set_keyterms(["Leo", "Nia"])

        def run(pcm):
            samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
            if samples.size < 2400 or np.max(np.abs(samples)) < .002:
                return ""
            if args.stream:
                with model.create_stream(update_interval=.16) as stream:
                    stream.start()
                    for i in range(0, samples.size, 2560):
                        stream.add_audio(samples[i:i + 2560].tolist(), RATE)
                    transcript = stream.stop()
            else:
                transcript = model.transcribe_without_streaming(samples.tolist(), RATE)
            return " ".join(x.text for x in transcript.lines).strip()
        return run
    if name == "configured":
        speech.warmup()
        return speech.transcribe
    from faster_whisper import WhisperModel
    model = WhisperModel(name, device="cpu", cpu_threads=2, compute_type="int8",
                         local_files_only=True)

    def run(pcm):
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        if samples.size < 2400 or np.max(np.abs(samples)) < .002:
            return ""
        segments, _ = model.transcribe(
            samples, language="en", beam_size=args.beam, temperature=0,
            initial_prompt="Two names in this conversation are Leo and Nia.",
            condition_on_previous_text=False, vad_filter=True,
            vad_parameters={"min_speech_duration_ms": 160, "min_silence_duration_ms": 500})
        return " ".join(" ".join(s.text for s in segments).split())
    return run


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--work", type=Path, required=True)
    p.add_argument("--models", nargs="+", default=["base", "small", "large-v3"])
    p.add_argument("--moonshine", type=Path)
    p.add_argument("--beam", type=int, default=5)
    p.add_argument("--holdout", action="store_true")
    p.add_argument("--stress", action="store_true", help="Include supplemental cases, similar words and a long clip")
    p.add_argument("--names", action="store_true", help="Prime the optional Tiny model with resident names")
    p.add_argument("--joint", action="store_true", help="Include paired names in the Tiny vocabulary hints")
    p.add_argument("--stream", action="store_true", help="Feed Tiny unpaced chunks of 160 ms")
    args = p.parse_args()
    if (args.stream or args.names or args.joint) and args.models != ["tiny-streaming"]:
        p.error("Streaming and name experiments require --models tiny-streaming alone")
    data = list(clips(args.work, args.holdout, args.stress))
    for name in args.models:
        start = time.perf_counter()
        run = engine(name, args)
        load = round(1000 * (time.perf_counter() - start), 1)
        rows = []
        for i, (case, raw) in enumerate(data):
            start = time.perf_counter()
            text = run(raw)
            ms = round(1000 * (time.perf_counter() - start), 1)
            ref, got = words(case["text"]), words(text)
            key_ok = [t for t in ref if t in KEYS] == [t for t in got if t in KEYS]
            if i == 0 or not ref:
                group = "cold" if i == 0 else "silent"
            elif case["voice"] == "joined":
                group = "joined"
            elif i < len(CASES):
                group = "sample"
            else:
                group = "heldout" if i < len(CASES) + len(HOLDOUT) else "confusable"
            rows.append(dict(**case, seconds=round(len(raw) / 32000, 3),
                             sha256=hashlib.sha256(raw).hexdigest(), draft=text,
                             ms=ms, errors=distance(ref, got), keys=key_ok, group=group))
            print(name, group, ms, text, flush=True)
        summary = {}
        for group in ("sample", "heldout", "confusable", "joined", "silent"):
            relevant = [r for r in rows if r["group"] == group]
            if not relevant:
                continue
            times = sorted(r["ms"] for r in relevant)
            summary[group] = dict(count=len(times), exact=sum(not r["errors"] for r in relevant),
                                  keys=sum(r["keys"] for r in relevant),
                                  edits=sum(r["errors"] for r in relevant),
                                  words=sum(len(words(r["text"])) for r in relevant),
                                  median_ms=round(statistics.median(times), 1),
                                  p95_ms=times[math.ceil(.95 * len(times)) - 1])
        print(name, summary, flush=True)
        tag = name + ("" if name in ("configured", "tiny-streaming") else f"-beam{args.beam}")
        if name == "tiny-streaming":
            tag += "-joint" if args.joint else "-names" if args.names else ""
            tag += "-stream" if args.stream else ""
        if name == "configured":
            tag += "-" + speech._active
        packages = ["numpy", "faster-whisper", "ctranslate2"]
        if name == "tiny-streaming":
            packages.append("moonshine-voice")
        result = dict(engine=tag, python=platform.python_version(), os=platform.platform(),
                      packages={p: version(p) for p in packages}, init_ms=load,
                      scores=summary, clips=rows)
        (args.work / (tag + ".json")).write_text(json.dumps(result, indent=2))
        del run


if __name__ == "__main__":
    main()
