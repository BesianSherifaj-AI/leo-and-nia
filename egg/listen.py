"""Speech to text for the host's microphone. It runs on the processor, so the graphics card
stays free for the model and the stream, and the recording never leaves this PC."""
import importlib.util
import io
import os
import threading

SIZES = ("small", "base", "medium", "tiny")
_lock = threading.Lock()
_model = None
_state = ""


def available():
    return importlib.util.find_spec("faster_whisper") is not None


def _load():
    global _model, _state
    if _model:
        return _model
    if not available():
        raise ValueError("Speech needs one more package. Run: py -3.11 -m pip install faster-whisper")
    from faster_whisper import WhisperModel
    # Only what is on this PC already. Nothing is downloaded behind the host's back.
    for size in SIZES:
        try:
            _model = WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=min(8, os.cpu_count() or 4), local_files_only=True)
            _state = size
            return _model
        except Exception:  # noqa: BLE001 - any missing or broken copy means: try the next size
            continue
    raise ValueError('No speech model on this PC yet. Get one with: py -3.11 -c "from faster_whisper import WhisperModel; WhisperModel(\'small\', device=\'cpu\')"')


def warm():
    """Called when the recording starts, so that the model is ready when it ends."""
    def run():
        with _lock:
            try:
                _load()
            except ValueError:
                pass
    if not _model:
        threading.Thread(target=run, daemon=True).start()
    return {"ready": bool(_model), "available": available()}


def hear(raw, language="", names=()):
    if len(raw) < 400:
        raise ValueError("The recording is empty.")
    with _lock:
        model = _load()
        try:
            rows, info = model.transcribe(io.BytesIO(raw), language=language or None, beam_size=4, vad_filter=True, condition_on_previous_text=False,
                                          initial_prompt=("A message to " + ", ".join(names) + " in the Egg.") if names else None)
            text = " ".join(row.text.strip() for row in rows).strip()
        except ValueError:
            raise
        except Exception as exc:  # noqa: BLE001 - a broken recording must not stop the server
            raise ValueError(f"The recording could not be read ({type(exc).__name__}).") from exc
    return {"text": text[:1800], "language": info.language, "seconds": round(info.duration, 1), "model": _state}
