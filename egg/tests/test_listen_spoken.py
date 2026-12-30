"""Spoken transcription model selection, padding and confidence."""
from pathlib import Path
from types import ModuleType, SimpleNamespace
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import listen
import listen_models


class ListenSpokenTest(unittest.TestCase):
    def setUp(self):
        self.model, self.state = listen._model, listen._state
        listen._model, listen._state = None, ""
        quiet = patch.object(listen, "_schedule_expiry", create=True)
        quiet.start()
        self.addCleanup(quiet.stop)

    def tearDown(self):
        listen._model, listen._state = self.model, self.state

    def test_load_asks_only_for_whisper_small_and_reports_missing(self):
        calls = []

        class WhisperModel:
            def __init__(self, name, **options):
                calls.append((name, options))
                raise RuntimeError("missing")

        fake = ModuleType("faster_whisper")
        fake.WhisperModel = WhisperModel
        with patch.object(listen, "available", return_value=True), patch.dict(sys.modules, {"faster_whisper": fake}):
            with self.assertRaisesRegex(listen.MissingModel, "Whisper Small"):
                listen._load()
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], "small")
        self.assertTrue(calls[0][1]["local_files_only"])

    def test_encode_pads_short_and_long_clips(self):
        import numpy as np

        seen = []

        class Model:
            def feature_extractor(self, audio):
                seen.append(len(audio))
                return audio

            def encode(self, features):
                return features

        model = Model()
        listen_models.encode(model, np.zeros(16000, dtype=np.float32))
        self.assertEqual(seen[-1], 240000)
        listen_models.encode(model, np.zeros(14 * 16000 + 8000, dtype=np.float32))
        self.assertGreaterEqual(seen[-1], 14 * 16000 + 8000 + 16000)

    def test_hear_confidence_uses_duration_weighted_row_scores(self):
        class Model:
            def transcribe(self, audio, **options):
                return [SimpleNamespace(text="move", start=0, end=1, avg_logprob=-.8)], SimpleNamespace(language="en", duration=1)

        audio = ModuleType("faster_whisper.audio")
        audio.decode_audio = lambda *_args, **_kwargs: [0.0] * 16000
        root = ModuleType("faster_whisper")
        root.__path__ = []
        with patch.object(listen, "_has_speech", return_value=True), patch.object(listen, "_load", return_value=Model()), patch.dict(sys.modules, {"faster_whisper": root, "faster_whisper.audio": audio}):
            unsure = listen.hear(b"x" * 400, names=["Nia"])
        self.assertTrue(unsure["unsure"])

        class SureModel:
            def transcribe(self, audio, **options):
                return [SimpleNamespace(text="move", start=0, end=1, avg_logprob=-.1)], SimpleNamespace(language="en", duration=1)

        with patch.object(listen, "_has_speech", return_value=True), patch.object(listen, "_load", return_value=SureModel()), patch.dict(sys.modules, {"faster_whisper": root, "faster_whisper.audio": audio}):
            sure = listen.hear(b"x" * 400)
        self.assertFalse(sure["unsure"])

    def test_hear_waits_for_first_model_load(self):
        """The first sentence after a start waits while the model loads. No thread: the locks tell how long they were asked to wait."""
        waits = []

        class Lock:
            def acquire(self, timeout=-1):
                waits.append(timeout)
                return True

            def release(self):
                pass

        class Model:
            def transcribe(self, audio, **options):
                return [SimpleNamespace(text="come here", start=0, end=1, avg_logprob=-.1)], SimpleNamespace(language="en", duration=1)

        audio = ModuleType("faster_whisper.audio")
        audio.decode_audio = lambda *_args, **_kwargs: [0.0] * 16000
        vad = ModuleType("faster_whisper.vad")
        vad.VadOptions = lambda **options: options
        vad.get_speech_timestamps = lambda *_args, **_kwargs: [{"start": 0, "end": 16000}]
        root = ModuleType("faster_whisper")
        root.__path__ = []
        with patch.object(listen, "_lock", Lock()), patch.object(listen, "_vad_lock", Lock()), patch.object(listen, "_load", return_value=Model()), \
                patch.dict(sys.modules, {"faster_whisper": root, "faster_whisper.audio": audio, "faster_whisper.vad": vad}):
            self.assertEqual(listen.hear(b"x" * 400)["text"], "come here")
        self.assertEqual(waits, [listen.HEAR_WAIT] * 2)
        self.assertGreaterEqual(listen.HEAR_WAIT, 20)


if __name__ == "__main__":
    unittest.main()
