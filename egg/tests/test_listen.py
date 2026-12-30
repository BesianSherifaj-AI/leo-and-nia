"""Microphone listening gates and bounded local transcription behavior."""
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import listen


class FakeModel:
    def __init__(self):
        self.options = None

    def transcribe(self, audio, **options):
        self.options = options
        rows = [SimpleNamespace(text=" Po ", no_speech_prob=0.1),
                SimpleNamespace(text="noise", no_speech_prob=0.9)]
        return rows, SimpleNamespace(language="sq", duration=len(audio) / 16000)


class ListenTest(unittest.TestCase):
    def setUp(self):
        self.model, self.state = listen._model, listen._state
        self.vad_ready, self.warming = listen._vad_ready, listen._warming
        listen._model, listen._state = None, ""
        listen._vad_ready, listen._warming = False, False

    def tearDown(self):
        listen._model, listen._state = self.model, self.state
        listen._vad_ready, listen._warming = self.vad_ready, self.warming

    def test_live_activity_uses_only_the_newest_256ms_of_a_frame_pair(self):
        raw = bytes(8192 * 2)
        with patch.object(listen, "_vad_spans", return_value=[{"start": 0, "end": 4096}]) as vad:
            self.assertEqual(listen.live_activity(raw), {"speech": False})
            self.assertEqual(len(vad.call_args.args[0]), 8192)
        with patch.object(listen, "_vad_spans", return_value=[{"start": 4000, "end": 5000}]):
            self.assertEqual(listen.live_activity(raw), {"speech": True})

    def test_one_256ms_frame_is_enough_to_detect_short_speech(self):
        with patch.object(listen, "_vad_spans", return_value=[{"start": 0, "end": 1200}]):
            self.assertEqual(listen.live_activity(bytes(4096 * 2)), {"speech": True})

    def test_live_transcription_has_no_prompt_and_filters_silence_segments(self):
        model = FakeModel()
        listen._model, listen._state = model, "small"
        with patch.object(listen, "_vad_spans", return_value=[{"start": 0, "end": 8192}]):
            result = listen.hear_live(bytes(8192 * 2), "sq", partial=True)
        self.assertEqual(result, {"text": "Po", "language": "sq", "seconds": 0.5,
                                  "model": "small", "speech": True})
        self.assertEqual(model.options["beam_size"], 1)
        self.assertFalse(model.options["vad_filter"])
        self.assertNotIn("initial_prompt", model.options)

    def test_final_live_transcription_keeps_the_accuracy_beam(self):
        model = FakeModel()
        listen._model, listen._state = model, "small"
        with patch.object(listen, "_vad_spans", return_value=[{"start": 0, "end": 8192}]):
            listen.hear_live(bytes(8192 * 2), "en")
        self.assertEqual(model.options["beam_size"], 4)

    def test_silence_never_reaches_the_recognizer(self):
        with patch.object(listen, "_vad_spans", return_value=[]), \
             patch.object(listen, "_load", side_effect=AssertionError("recognizer loaded")):
            result = listen.hear_live(bytes(8192 * 2))
        self.assertEqual(result["text"], "")
        self.assertFalse(result["speech"])

    def test_invalid_pcm_and_oversized_audio_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "complete 16-bit"):
            listen.live_activity(b"x")
        with self.assertRaisesRegex(ValueError, "256 ms frame"):
            listen.live_activity(bytes(512 * 2))
        with self.assertRaisesRegex(ValueError, "longer than 60 seconds"):
            listen.hear_live(bytes((listen.SAMPLE_RATE * (listen.MAX_SECONDS + 1)) * 2))

    def test_warm_starts_only_one_worker_while_models_load(self):
        starts = []

        class StartCounter:
            def __init__(self, target, daemon):
                self.target, self.daemon = target, daemon

            def start(self):
                starts.append(self)

        with patch.object(listen.threading, "Thread", StartCounter):
            listen.warm()
            listen.warm()
        self.assertEqual(len(starts), 1)
        self.assertTrue(starts[0].daemon)
        listen._warming = False

    def test_busy_detector_uses_a_retryable_error(self):
        self.assertTrue(listen._vad_lock.acquire())
        try:
            with self.assertRaises(listen.ListenBusy):
                listen._vad_spans(None)
        finally:
            listen._vad_lock.release()

    def test_busy_recognizer_uses_a_retryable_error(self):
        self.assertTrue(listen._lock.acquire())
        try:
            with patch.object(listen, "_vad_spans", return_value=[{"start": 0, "end": 8192}]):
                with self.assertRaises(listen.ListenBusy):
                    listen.hear_live(bytes(8192 * 2))
        finally:
            listen._lock.release()


class FinalsLoadingTest(unittest.TestCase):
    """Only the model of his language is loaded, and none ever steps in for another."""
    def setUp(self):
        import listen_models
        self.models, self.loaded, self.there = listen_models, [], {"small", "rapsod-ct2"}
        for patcher in (patch.object(Path, "is_file", lambda path: path.parent.name in self.there),
                        patch.object(listen_models, "whisper", side_effect=lambda path: self.loaded.append(path.name) or path.name),
                        patch.object(listen_models, "encode", return_value="encoded"),
                        patch.object(listen_models, "decode", side_effect=lambda model, *a: model)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_a_chosen_language_loads_one_model(self):
        for language, folder in (("sq", "rapsod-ct2"), ("en", "small"), ("", "small")):
            self.loaded.clear()
            self.models.Finals(Path("models"), language)
            self.assertEqual(self.loaded, [folder])

    def test_the_albanian_model_loads_with_the_first_albanian_sentence(self):
        finals = self.models.Finals(Path("models"))
        with patch.object(self.models, "detect", return_value="en"):
            self.assertEqual(finals([], "", "", ()), ("small", "en", "small"))
        self.assertEqual(self.loaded, ["small"])
        with patch.object(self.models, "detect", return_value="sq"):
            self.assertEqual(finals([], "", "", ()), ("rapsod-ct2", "sq", "rapsod"))
        self.assertEqual(self.loaded, ["small", "rapsod-ct2"])

    def test_a_broken_albanian_model_is_named(self):
        finals = self.models.Finals(Path("models"))
        with patch.object(self.models, "whisper", side_effect=OSError("broken")), \
             patch.object(self.models, "detect", return_value="sq"), self.assertRaises(self.models.MissingModel):
            finals([], "", "", ())

    def test_without_the_albanian_model_small_writes_albanian_as_before(self):
        self.there.discard("rapsod-ct2")
        finals = self.models.Finals(Path("models"), "sq")
        self.assertEqual(finals([], "sq", "", ()), ("small", "sq", "small"))


if __name__ == "__main__":
    unittest.main()
