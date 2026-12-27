"""Offline live microphone protocol, fallback, timing and privacy checks."""
import json
from io import BytesIO
from pathlib import Path
import sys
import threading
import time
import unittest
from unittest.mock import Mock, patch
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import listen
import listen_models as models
import listen_stage as stages


class LiveTests(unittest.TestCase):
    def test_host_http_routing_and_missing_model_message(self):
        import server

        def post(role, path, body):
            handler = SimpleNamespace(
                path="/api/" + path, server=SimpleNamespace(origin="http://fixture"),
                headers={"Content-Type": "application/octet-stream", "Content-Length": str(len(body)),
                         "Origin": "http://fixture"}, _local=lambda: True, _key=lambda _: role,
                rfile=BytesIO(body), respond=Mock())
            server.Handler.do_POST(handler)
            return handler.respond.call_args.args

        route = "listen-live?v=2&phase=activity&hop=128"
        with patch.object(listen, "live_request", return_value={"speech": True}) as live, \
             patch.object(listen, "warm", side_effect=models.MissingModel("speech")) as warm:
            for role in ("worker", "stream", None):
                self.assertEqual(post(role, route, bytes(4096))[1], 403)
                self.assertEqual(post(role, "listening", b'{"live":true}')[1], 403)
            warm.assert_not_called()
            live.assert_not_called()
            self.assertEqual(post("host", route, bytes(4096))[0], {"speech": True})
            self.assertEqual(live.call_args.args[2]["hop"], ["128"])
            message, status = post("host", "listening", b'{"live":true}')
            self.assertEqual(status, 424)
            self.assertIn(models.INSTALL, message["error"])
            self.assertEqual(message["code"], "model-unavailable")

    def test_timing_uses_newest_packet_and_clamps_bad_spans(self):
        for tail in (2048, 4096):
            for n in range(1, 8192 // tail + 1):
                before = (n - 1) * tail
                for offset in (0, 512, 1536, tail, tail + 1000):
                    with patch.object(listen, "_vad_spans", return_value=[dict(start=0, end=before+offset)]):
                        r = listen.live_activity(bytes(n*tail*2), True, tail=tail)
                        self.assertEqual(r["speechEndMs"], min(tail, offset) / 16)
                        self.assertEqual(r["speech"], offset > 0)
        for size in (0, 4094, 16386, 20480):
            with self.assertRaises(ValueError):
                listen.live_activity(bytes(size), True, tail=2048)

    def test_echo_suppression_leaves_overlap_and_end_intact(self):
        pcm = bytes(6 * 8192)
        for state in ("echo", "mixed", "unknown"):
            with patch.object(listen, "_vad_spans", return_value=[dict(start=0, end=7680)]) as vad, \
                 patch("listen_echo.echo_status", return_value=state) as gate:
                result = listen.live_request("activity", pcm, {"hop": ["128"]}, {"X-Listen-Echo": "ff"*128})
                self.assertEqual(len(vad.call_args.args[0]), 8192)
                self.assertEqual(len(gate.call_args.args[0]), 24576)
                self.assertEqual(result["speechEndMs"], 0 if state == "echo" else 96)
                self.assertEqual(result["overlap"], state == "mixed")
                self.assertEqual(result["speech"], state != "echo")

    def test_no_work_for_silence_or_invalid_clauses(self):
        with patch.object(listen, "_vad_spans", return_value=[]), \
             patch.object(stages.Stage, "read", side_effect=AssertionError):
            for phase in ("partial", "final"):
                self.assertFalse(listen.live_request(phase, bytes(4096), {}, {})["speech"])
                for pcm in (b"x", bytes(400002)):
                    with self.assertRaises(ValueError):
                        listen.live_request(phase, pcm, {}, {})

    def test_long_clause_releases_vad_between_overlapping_windows(self):
        windows = []

        def gate(audio):
            windows.append(len(audio))
            return len(windows) == 3

        with patch.object(listen, "_has_speech", side_effect=gate), \
             patch.object(stages.correction, "read", return_value={"text": "ok"}) as correction:
            raw = bytes(96 * 4096)
            result = listen.live_request("final", raw, {}, {})
            self.assertEqual(windows, [8192] * 3)
            self.assertEqual(result["text"], "ok")
            self.assertIs(correction.call_args.args[0], raw)

    def test_languages_names_and_whitelist(self):
        self.assertEqual(models.names("Lio, niya! Leon and California."), "Leo, Nia! Leon and California.")
        self.assertEqual(models.language_hint("a mund të flasim"), "sq")
        self.assertEqual(models.language_hint("can you see the bird"), "en")
        self.assertEqual(models.language_hint("Leo"), "")
        self.assertEqual(stages.options({"lang": ["de"], "hint": ["sq"]},
                         {"X-Room-Words": "apple%2Cball%2Ccustom%2Cball"}), ("de", "sq", ("apple", "ball")))
        self.assertEqual(stages.options({"lang": ["xx"], "hint": ["fr"]}, {}), ("", "", ()))
        model = Mock()
        model.model.detect_language.return_value = [[("<|en|>", .42), ("<|sq|>", .07)]]
        self.assertEqual(models.detect(model, None, "sq"), "sq")
        self.assertEqual(models.detect(model, None, "en"), "en")

    def test_ctc_blank_repeats_and_space(self):
        omni = models.Omni.__new__(models.Omni)
        omni.symbols = {4: " ", 5: "a", 6: "b"}
        omni.session = Mock()
        ids = [0, 5, 5, 0, 5, 4, 4, 6, 6, 0, 1, 2, 3]
        omni.session.run.return_value = [np.eye(7)[ids][None]]
        self.assertEqual(omni(np.zeros(4096, np.float32)), "aa b")

    def test_forced_language_wins_and_no_model_fails_clearly(self):
        with patch.object(stages.Stage, "installed", return_value=False):
            with self.assertRaisesRegex(models.MissingModel, "listen_fetch.py"):
                listen.warm(True)
        final = models.Finals.__new__(models.Finals)
        small, rapsod = Mock(), Mock()
        final.models = {"small": small, "rapsod": rapsod}
        x = np.zeros(4096)
        with patch.object(models, "encode", return_value="features"), \
             patch.object(models, "decode", return_value="spoken") as decode, \
             patch.object(models, "detect", side_effect=AssertionError):
            for lang in models.LANGUAGES:
                result = final(x, lang, "sq" if lang != "sq" else "en", ())
                self.assertEqual(result[1], lang)
                self.assertIs(decode.call_args.args[0], rapsod if lang == "sq" else small)
            final.models.pop("rapsod")
            self.assertEqual(final(x, "sq", "", ())[2], "small")

    def test_each_stage_survives_failure_of_the_other(self):
        pcm = bytes(8192)
        with patch.object(listen, "_has_speech", return_value=True), \
             patch.object(stages.preview, "installed", return_value=True), \
             patch.object(stages.preview, "read", side_effect=models.MissingModel("partial")) as ctc, \
             patch.object(stages.correction, "read", return_value={"text": "fixture"}) as final:
            with self.assertRaises(models.MissingModel):
                listen.live_request("partial", pcm, {}, {})
            self.assertEqual(listen.live_request("final", pcm, {}, {})["text"], "fixture")
            ctc.side_effect = None
            ctc.return_value = {"text": "live fixture"}
            final.side_effect = models.MissingModel("final")
            self.assertEqual(listen.live_request("final", pcm, {}, {})["text"], "live fixture")
            ctc.assert_called_with(pcm, "")
        self.assertNotIn("fixture", json.dumps(stages.counts()))
        self.assertTrue(all(type(v) in (int, float) for row in stages.counts().values() for v in row.values()))

    def test_idle_reaper_releases_process_and_pipes(self):
        self.assertEqual(stages.IDLE_SECONDS, 180)
        stage = stages.Stage("partial")
        proc = Mock()
        proc.poll.return_value = None
        stage.deadline = time.monotonic() + .03
        stage.process = proc
        t = threading.Thread(target=stage._watch, args=(proc,))
        t.start()
        t.join(2)
        self.assertFalse(t.is_alive())
        self.assertIsNone(stage.process)
        proc.kill.assert_called_once()
        proc.wait.assert_called_once()
        proc.stdin.close.assert_called_once()
        proc.stdout.close.assert_called_once()

    def test_one_idle_timer_releases_legacy_model_and_detector_separately(self):
        model = Mock()
        with patch.object(listen, "_expiry", {}), patch.object(listen, "_reaper", None), \
             patch.object(listen, "_model", model), patch.object(listen, "_state", "small"), \
             patch.object(listen, "_vad_ready", True), patch.object(listen, "monotonic") as clock, \
             patch.object(listen.threading, "Timer") as timer, \
             patch.dict(sys.modules, {"faster_whisper.vad": Mock()}) as modules:
            clear = modules["faster_whisper.vad"].get_vad_model.cache_clear
            clock.return_value = 0
            listen._retain("asr")
            clock.return_value = 90
            listen._retain("vad")
            timer.assert_called_once()
            clock.return_value = 180
            listen._expire()
            self.assertIsNone(listen._model)
            self.assertTrue(listen._vad_ready)
            clear.assert_not_called()
            clock.return_value = 270
            listen._expire()
            clear.assert_called_once()
            self.assertIsNone(listen._reaper)
            self.assertFalse(listen._vad_ready)


if __name__ == "__main__":
    unittest.main()
