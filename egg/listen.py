"""Speech to text for the host's microphone. It runs on the processor, so the graphics card
stays free for the model and the stream, and the recording never leaves this PC."""
import importlib.util
import io
import string
import threading
from time import monotonic

import listen_stage as stages
from listen_models import ROOT, MissingModel
from listen_stage import ListenBusy

MODEL = "small"
SAMPLE_RATE = 16000
MAX_SECONDS = 60
LIVE_TAIL_SAMPLES = 4096
VAD_THRESHOLD = 0.65
# Set with computer voices; set this limit again with real speech.
UNSURE_BELOW = -0.45
VAD_LOCK_TIMEOUT = 0.25
HEAR_WAIT = 30.0
ASR_LOCK_TIMEOUT = 1.0
_lock = threading.Lock()
_vad_lock = threading.Lock()
_warm_lock = threading.Lock()
_model = None
_state = ""
_vad_ready = False
_warming = False
_expiry_lock = threading.Lock()
_expiry = {}
_reaper = None
_listen_id_lock = threading.Lock()
_listen_id = None
_listen_id_seen = 0.0


def _schedule_expiry():
    global _reaper
    if _expiry and _reaper is None:
        _reaper = threading.Timer(max(.01, min(_expiry.values()) - monotonic()), _expire)
        _reaper.daemon = True
        _reaper.start()


def _retain(kind):
    with _expiry_lock:
        _expiry[kind] = monotonic() + stages.IDLE_SECONDS
        _schedule_expiry()


def _expire(force=False):
    # One timer for the legacy recognizer and the bundled detector. Their clocks
    # are separate so silent capture cannot keep a push-to-talk model resident.
    global _reaper, _model, _state, _vad_ready
    with _lock, _vad_lock, _expiry_lock:
        if force and _reaper:
            _reaper.cancel()
        _reaper = None
        now = monotonic()
        if force or _expiry.get("asr", float("inf")) <= now:
            _model, _state = None, ""
            _expiry.pop("asr", None)
        if force or _expiry.get("vad", float("inf")) <= now:
            if _vad_ready:
                from faster_whisper.vad import get_vad_model
                get_vad_model.cache_clear()
            _vad_ready = False
            _expiry.pop("vad", None)
        _schedule_expiry()


def available():
    return (importlib.util.find_spec("faster_whisper") is not None and
            importlib.util.find_spec("onnxruntime") is not None)


def _load():
    global _model, _state
    _retain("asr")
    if _model:
        return _model
    if not available():
        raise ValueError("Speech needs faster-whisper and CPU ONNX Runtime. Follow the optional microphone setup in README.md.")
    from faster_whisper import WhisperModel
    # Only what is on this PC already. Nothing is downloaded behind the host's back.
    try:
        local = ROOT / MODEL
        _model = WhisperModel(str(local) if (local / "model.bin").is_file() else MODEL,
                              device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
        _state = MODEL
        return _model
    except Exception as exc:  # noqa: BLE001 - never switch to a different recognizer silently
        raise MissingModel("Whisper Small") from exc


def _pcm(raw):
    if not isinstance(raw, (bytes, bytearray, memoryview)):
        raise ValueError("Audio must be raw PCM16 bytes.")
    if len(raw) % 2:
        raise ValueError("Audio must contain complete 16-bit samples.")
    if len(raw) > SAMPLE_RATE * MAX_SECONDS * 2:
        raise ValueError("The recording is longer than 60 seconds.")
    import numpy as np
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0


def _vad_spans(audio, wait=VAD_LOCK_TIMEOUT):
    global _vad_ready
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    options = VadOptions(threshold=VAD_THRESHOLD, min_speech_duration_ms=64,
                         min_silence_duration_ms=100, speech_pad_ms=0)
    if not _vad_lock.acquire(timeout=wait):
        raise ListenBusy("Voice activity detection is busy. Try again.")
    try:
        spans = get_speech_timestamps(audio, vad_options=options, sampling_rate=SAMPLE_RATE)
        _vad_ready = True
        _retain("vad")
        return spans
    except Exception as exc:  # noqa: BLE001 - keep detector failures local to this request
        raise ValueError(f"Voice activity detection failed ({type(exc).__name__}).") from exc
    finally:
        _vad_lock.release()


def _has_speech(audio, tail=0, wait=VAD_LOCK_TIMEOUT):
    if len(audio) < 512:
        return False
    start = max(0, len(audio) - tail) if tail else 0
    return any(span["end"] > start and span["start"] < len(audio) for span in _vad_spans(audio, wait=wait))


def live_activity(raw, timing=False, echo="", tail=LIVE_TAIL_SAMPLES):
    """Report the last speech offset in the newest 128 or 256 ms packet."""
    audio = _pcm(raw)
    if tail not in (2048, LIVE_TAIL_SAMPLES):
        raise ValueError("Use a 128 or 256 ms microphone packet.")
    packet = LIVE_TAIL_SAMPLES if echo else tail
    frames, spare = divmod(len(audio), packet)
    if spare or not 1 <= frames <= (6 if echo else 8192 // tail):
        if tail == 2048:
            raise ValueError("Use up to four 128 ms packets or six 256 ms echo frames.")
        raise ValueError("Live audio must be one 256 ms frame or a 512 ms frame pair.")
    window = audio[-2 * LIVE_TAIL_SAMPLES:]
    end = max((s["end"] for s in _vad_spans(window) if s["start"] < len(window)), default=0)
    length = max(0, min(len(window), end) - len(window) + tail)
    if not timing and not echo:
        return {"speech": bool(length)}
    status = "unknown"
    if length and echo:
        from listen_echo import echo_status
        status = echo_status(audio, echo, tail_samples=tail)
        if status == "echo":
            length = 0
    return {"speech": bool(length), "speechEndMs": length / 16,
            "echo": status == "echo", "overlap": status == "mixed"}


def live_request(phase, raw, query, headers):
    global _listen_id, _listen_id_seen
    started = monotonic()
    raw_id = headers.get("X-Listen-Id", "")
    if raw_id:
        try:
            clean_id = raw_id.strip()
            if not clean_id.isascii() or not clean_id.isdigit():
                raise ValueError
            listen_id = int(clean_id)
        except (TypeError, ValueError):
            listen_id = None
        if listen_id is not None:
            with _listen_id_lock:
                now = monotonic()
                if now - _listen_id_seen >= 30:
                    _listen_id = None
                if _listen_id is not None and listen_id < _listen_id:
                    raise ValueError("Another window is listening now.")
                _listen_id = listen_id
                _listen_id_seen = now
    result = None
    try:
        if phase == "activity":
            hop = 2048 if query.get("hop") == ["128"] else LIVE_TAIL_SAMPLES
            result = live_activity(raw, timing=True, echo=headers.get("X-Listen-Echo", ""), tail=hop)
        else:
            audio = _pcm(raw)
            if len(raw) > 400000:
                raise ValueError("A live clause exceeds 12.5 seconds.")
            # Don't hold the detector lock for a whole long clause while new
            # packets wait. The overlapping windows preserve boundary syllables.
            if not any(_has_speech(audio[start:start+8192]) for start in range(0, len(audio), 4096)):
                result = _result(seconds=len(audio) / SAMPLE_RATE)
            else:
                lang, hint, words = stages.options(query, headers)
                if phase == "partial":
                    result = stages.preview.read(raw, lang)
                else:
                    result = stages.correction.read(raw, lang, hint, words)
                result.update(seconds=round(len(audio) / SAMPLE_RATE, 3), speech=True)
        return result
    finally:
        stages.record(phase, len(raw) // 2, started, len((result or {}).get("text", "")), result is None)


def close():
    stages.preview.stop()
    stages.correction.stop()
    _expire(force=True)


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


def warm(live=False, language=""):
    """Called when the recording starts, so that the model is ready when it ends."""
    def prepare_vad():
        global _vad_ready
        from faster_whisper.vad import get_vad_model
        with _vad_lock:
            get_vad_model()
            _vad_ready = True
            _retain("vad")

    def run():
        global _warming
        try:
            try:
                prepare_vad()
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
    if live:
        if not available():
            raise ValueError("Live speech needs faster-whisper and ONNX Runtime. See README.md.")
        if not stages.correction.installed():
            raise MissingModel("speech")
        stages.correction.start(language if language in stages.LANGUAGES else "")
        prepare_vad()
        return {"available": True, "vad": True, "counts": stages.counts()}
    with _warm_lock:
        if (not _vad_ready or not _model) and not _warming:
            _warming = True
            threading.Thread(target=run, daemon=True).start()
    return {"ready": bool(_model), "available": available(),
            "vad": _vad_ready, "counts": stages.counts()}


def _score(rows):
    duration = sum(max(0, getattr(row, "end", 0) - getattr(row, "start", 0)) for row in rows)
    if not duration:
        return 0
    weighted = sum(getattr(row, "avg_logprob", 0) * max(0, getattr(row, "end", 0) - getattr(row, "start", 0)) for row in rows)
    return weighted / duration


def _same_words(a, b):
    normalize = lambda value: "".join(c for c in value.casefold() if c not in string.punctuation).split()
    return normalize(a) == normalize(b)


def hear(raw, language="", names=()):
    if len(raw) < 400:
        raise ValueError("The recording is empty.")
    try:
        from faster_whisper.audio import decode_audio
        audio = decode_audio(io.BytesIO(raw), sampling_rate=SAMPLE_RATE)
    except Exception as exc:  # noqa: BLE001 - invalid containers never reach the model
        raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    if not _has_speech(audio, wait=HEAR_WAIT):
        result = _result(seconds=len(audio) / SAMPLE_RATE)
        result["unsure"] = False
        return result
    if not _lock.acquire(timeout=HEAR_WAIT):
        raise ListenBusy("Speech recognition is busy. Try again.")
    try:
        model = _load()
        try:
            hint = ("A message to " + ", ".join(names) + " in the Egg.") if names else None
            rows, info = model.transcribe(audio, language=language or None, beam_size=4, vad_filter=False, condition_on_previous_text=False,
                                          initial_prompt=hint)
            rows = list(rows)
            text = " ".join(row.text.strip() for row in rows).strip()
            score = _score(rows)
            if hint and _same_words(text, hint):
                text = ""
        except ValueError:
            raise
        except Exception as exc:  # noqa: BLE001 - a broken recording must not stop the server
            raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    finally:
        _lock.release()
    result = _result(text, info.language, info.duration, True)
    result["unsure"] = bool(text and score < UNSURE_BELOW)
    return result
