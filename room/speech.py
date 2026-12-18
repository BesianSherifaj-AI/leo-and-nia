"""Offline recognition of short 16 kHz signed mono PCM drafts, on CPU only."""
import os
from pathlib import Path
import sys
from threading import Lock

MAX_AUDIO = 16000 * 2 * 31
VOICE_HOME = Path(os.environ.get("SIM_VOICE_HOME", Path(__file__).resolve().parents[1] / "data" / "voice"))
MODEL = os.environ.get("SIM_SPEECH_MODEL", "tiny-streaming").strip().lower()
_WHISPER = ("small", "base", "large-v3", "medium")
_lock = Lock()
_decode = None
_active = None


def _tiny():
    # Optional local bundle. Never invoke the SDK's model download helper here.
    weights = VOICE_HOME / "tiny-streaming-en"
    tools = VOICE_HOME / "tools"
    if not (weights / "streaming_config.json").is_file() or not (tools / "moonshine_voice").is_dir():
        raise FileNotFoundError("Missing local Moonshine bundle")
    sys.path.insert(0, str(tools))
    try:
        from moonshine_voice import ModelArch, Transcriber
    finally:
        sys.path.remove(str(tools))
    model = Transcriber(weights, ModelArch.TINY_STREAMING, options={"keyterm_boost": "2.5"})
    # Soft vocabulary hints for individuals and shared greetings. Leave drafts editable.
    model.set_keyterms(["Leo", "Nia", "Leo and Nia", "Nia and Leo"])

    def decode(samples):
        result = model.transcribe_without_streaming(samples.tolist(), 16000)
        return " ".join(line.text for line in result.lines)

    return decode


def _whisper(name):
    from faster_whisper import WhisperModel
    model = WhisperModel(name, device="cpu", cpu_threads=2, compute_type="int8",
                         local_files_only=True)

    def decode(samples):
        segments, _ = model.transcribe(
            samples, language="en", beam_size=5, temperature=0,
            initial_prompt="Two names in this conversation are Leo and Nia.",
            condition_on_previous_text=False, vad_filter=True,
            vad_parameters={"min_speech_duration_ms": 160, "min_silence_duration_ms": 500})
        return " ".join(s.text for s in segments)

    return decode


def _load(skip_tiny=False):
    global _active, _decode
    if _decode is not None:
        return _decode
    first = MODEL if MODEL in _WHISPER else "tiny-streaming"
    for name in dict.fromkeys((first, *_WHISPER)):
        if skip_tiny and name == "tiny-streaming":
            continue
        try:
            _decode = _tiny() if name == "tiny-streaming" else _whisper(name)
        except Exception as error:
            print("Local speech unavailable:", name, type(error).__name__, flush=True)
            continue
        _active = name
        print("Local speech:", name, "cpu", flush=True)
        return _decode
    raise RuntimeError("No local speech model is available")


def warmup():
    # Voice is optional and must never prevent the room from starting.
    try:
        with _lock:
            _load()
    except RuntimeError:
        pass


def transcribe(pcm):
    global _decode
    import numpy as np
    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    if samples.size < 2400 or np.max(np.abs(samples)) < .002:
        return ""
    if not _lock.acquire(timeout=25):
        raise TimeoutError
    try:
        decode = _load()
        try:
            text = decode(samples)
        except Exception as error:
            if _active != "tiny-streaming":
                raise RuntimeError("Local speech decoding failed") from error
            print("Local speech fallback:", type(error).__name__, flush=True)
            _decode = None
            text = _load(skip_tiny=True)(samples)
        return " ".join(text.split())
    finally:
        _lock.release()
