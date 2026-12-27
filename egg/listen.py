"""Speech to text for the host's microphone. It runs on the processor, so the graphics card
stays free for the model and the stream, and the recording never leaves this PC."""
import importlib.util
import io
import threading

SIZES = ("small", "base", "medium", "tiny")
SAMPLE_RATE = 16000
MAX_SECONDS = 60
LIVE_TAIL_SAMPLES = 4096
VAD_THRESHOLD = 0.65
VAD_LOCK_TIMEOUT = 0.25
ASR_LOCK_TIMEOUT = 1.0
_lock = threading.Lock()
_vad_lock = threading.Lock()
_warm_lock = threading.Lock()
_model = None
_state = ""
_vad_ready = False
_warming = False


class ListenBusy(RuntimeError):
    """A recognizer or voice activity check is already running."""


def available():
    return (importlib.util.find_spec("faster_whisper") is not None and
            importlib.util.find_spec("onnxruntime") is not None)


def _load():
    global _model, _state
    if _model:
        return _model
    if not available():
        raise ValueError("Speech needs faster-whisper and CPU ONNX Runtime. Follow the optional microphone setup in README.md.")
    from faster_whisper import WhisperModel
    # Only what is on this PC already. Nothing is downloaded behind the host's back.
    for size in SIZES:
        try:
            _model = WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
            _state = size
            return _model
        except Exception:  # noqa: BLE001 - any missing or broken copy means: try the next size
            continue
    raise ValueError("No local speech model is installed. Follow the optional microphone setup in README.md.")


def _pcm(raw):
    if not isinstance(raw, (bytes, bytearray, memoryview)):
        raise ValueError("Audio must be raw PCM16 bytes.")
    if len(raw) % 2:
        raise ValueError("Audio must contain complete 16-bit samples.")
    if len(raw) > SAMPLE_RATE * MAX_SECONDS * 2:
        raise ValueError("The recording is longer than 60 seconds.")
    import numpy as np
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0


def _vad_spans(audio):
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    options = VadOptions(threshold=VAD_THRESHOLD, min_speech_duration_ms=64,
                         min_silence_duration_ms=100, speech_pad_ms=0)
    if not _vad_lock.acquire(timeout=VAD_LOCK_TIMEOUT):
        raise ListenBusy("Voice activity detection is busy. Try again.")
    try:
        return get_speech_timestamps(audio, vad_options=options, sampling_rate=SAMPLE_RATE)
    except Exception as exc:  # noqa: BLE001 - keep detector failures local to this request
        raise ValueError(f"Voice activity detection failed ({type(exc).__name__}).") from exc
    finally:
        _vad_lock.release()


def _has_speech(audio, tail=0):
    if len(audio) < 512:
        return False
    start = max(0, len(audio) - tail) if tail else 0
    return any(span["end"] > start and span["start"] < len(audio) for span in _vad_spans(audio))


def live_activity(raw):
    """Report speech in the newest 256 ms of a PCM16 frame or frame pair."""
    audio = _pcm(raw)
    if len(audio) not in (LIVE_TAIL_SAMPLES, LIVE_TAIL_SAMPLES * 2):
        raise ValueError("Live audio must be one 256 ms frame or a 512 ms frame pair.")
    return {"speech": _has_speech(audio, LIVE_TAIL_SAMPLES)}


def _result(text="", language="", seconds=0, speech=False):
    return {"text": text[:1800], "language": language, "seconds": round(seconds, 1),
            "model": _state, "speech": speech}


def hear_live(raw, language="", partial=False):
    """Transcribe local PCM16 audio only after Silero detects speech."""
    audio = _pcm(raw)
    seconds = len(audio) / SAMPLE_RATE
    speech = _has_speech(audio)
    if not speech:
        return _result(seconds=seconds)
    if not _lock.acquire(timeout=ASR_LOCK_TIMEOUT):
        raise ListenBusy("Speech recognition is busy. Try again.")
    try:
        model = _load()
        try:
            rows, info = model.transcribe(audio, language=language or None,
                                          beam_size=1 if partial else 4, vad_filter=False,
                                          no_speech_threshold=0.5,
                                          condition_on_previous_text=False)
            text = " ".join(row.text.strip() for row in rows
                            if getattr(row, "no_speech_prob", 0) <= 0.5).strip()
        except ValueError:
            raise
        except Exception as exc:  # noqa: BLE001 - a broken recording must not stop the server
            raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    finally:
        _lock.release()
    return _result(text, info.language, seconds, speech)


def warm():
    """Called when the recording starts, so that the model is ready when it ends."""
    def run():
        global _vad_ready, _warming
        try:
            try:
                from faster_whisper.vad import get_vad_model
                with _vad_lock:
                    get_vad_model()
                _vad_ready = True
            except Exception:  # noqa: BLE001 - report unavailable and keep the page responsive
                pass
            with _lock:
                try:
                    _load()
                except ValueError:
                    pass
        finally:
            with _warm_lock:
                _warming = False
    global _warming
    with _warm_lock:
        if (not _model or not _vad_ready) and not _warming:
            _warming = True
            threading.Thread(target=run, daemon=True).start()
    return {"ready": bool(_model), "available": available(), "vad": _vad_ready}


def hear(raw, language="", names=()):
    if len(raw) < 400:
        raise ValueError("The recording is empty.")
    try:
        from faster_whisper.audio import decode_audio
        audio = decode_audio(io.BytesIO(raw), sampling_rate=SAMPLE_RATE)
    except Exception as exc:  # noqa: BLE001 - invalid containers never reach the model
        raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    if not _has_speech(audio):
        return _result(seconds=len(audio) / SAMPLE_RATE)
    if not _lock.acquire(timeout=ASR_LOCK_TIMEOUT):
        raise ListenBusy("Speech recognition is busy. Try again.")
    try:
        model = _load()
        try:
            rows, info = model.transcribe(audio, language=language or None, beam_size=4, vad_filter=False, condition_on_previous_text=False,
                                          initial_prompt=("A message to " + ", ".join(names) + " in the Egg.") if names else None)
            text = " ".join(row.text.strip() for row in rows).strip()
        except ValueError:
            raise
        except Exception as exc:  # noqa: BLE001 - a broken recording must not stop the server
            raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    finally:
        _lock.release()
    return _result(text, info.language, info.duration, True)
