"""Manual load policy. All model, browser and server operations are simulated."""
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import server
import studio


class ManualModel(unittest.TestCase):
    def setUp(self):
        self.guard = Mock(vram=8, ram=16)
        self.guard.state = {}
        self.enterContext(patch.multiple(inference, _server=None, _files={}, _detail="",
                                         pinned=Mock(return_value={"model": "saved"}), _launch=Mock()))
        self.enterContext(patch.multiple(studio, request=Mock(), run=Mock(), load=Mock(), unload=Mock(),
                                         catalog=Mock(return_value=[]), wake=Mock()))
        self.stream = self.enterContext(patch.object(inference.streaming, "post", return_value=None))
        self.model = inference._Studio("key", "id", "Model", 1, 8192, False, False, seen=time.monotonic())
        self.live = [{"id": "id", "key": "key"}]

    def test_startup_does_not_schedule_loading(self):
        room = Mock(studio_url="mock", live_url="mock")
        data = Path(__file__).resolve().parent / "empty-model-world"
        with patch.object(server, "Room", return_value=room), patch.object(server, "running", return_value=None) as running, \
                patch.object(server, "hold") as hold, patch.object(Path, "write_text") as write, \
                patch.object(Path, "unlink") as unlink, patch.object(Path, "exists", return_value=False), \
                patch.object(server.threading, "Thread") as thread, patch("builtins.print"):
            # Keep concrete paths so the reservation is checked on the same
            # world as the startup probe. No real world, lock or window is used.
            room.save_file.is_file.return_value = False
            for args in ([], ["--model", "auto"], ["--model", "9B:GPU"]):
                thread.reset_mock()
                hold.reset_mock()
                running.reset_mock()
                with patch.object(sys, "argv", ["server", "--no-window", "--data", str(data), *args]):
                    self.assertEqual(server.main(), 0)
                running.assert_called_once_with(data)
                hold.assert_called_once_with(data / ".writer.lock")
                hold.return_value.close.assert_called_once_with()
                thread.assert_called_once_with(target=room.serve_forever, daemon=True)
                self.assertFalse(room.demo)
                room.start_model.assert_not_called()

            # A server can own the lock before it publishes its session.
            hold.return_value = None
            hold.reset_mock()
            thread.reset_mock()
            server.Room.reset_mock()
            write.reset_mock()
            unlink.reset_mock()
            with patch.object(sys, "argv", ["server", "--no-window", "--data", str(data)]):
                self.assertEqual(server.main(), 1)
            hold.assert_called_once_with(data / ".writer.lock")
            server.Room.assert_not_called()
            thread.assert_not_called()
            write.assert_not_called()
            unlink.assert_not_called()

    def test_poll_pin_and_auto_never_load(self):
        room = object.__new__(server.Room)
        room.guard, room.runtime, room.demo = self.guard, Mock(), False
        for body in ({}, {"model": "auto"}, {"choice": {}}, {"choice": {"model": "auto"}}):
            self.assertFalse(room.mind()["demo"])
            with self.assertRaises(ValueError):
                server.HOST_API["model"](room, body)
        studio.load.assert_not_called()
        studio.request.assert_not_called()
        inference._launch.assert_not_called()

    def test_pressure_stops_without_replacement(self):
        room = object.__new__(server.Room)
        room.guard, room.runtime, room.demo = self.guard, Mock(), False
        inference._server = Mock(device="GPU", engine="private", slots=1, context=8192)
        with patch.object(inference, "start") as start, patch("builtins.print"):
            room.pressure({"gpu": {"used": 9, "total": 12}})
            self.assertIsNone(inference._server)
            start.assert_not_called()

    def test_explicit_load_failure_does_not_try_a_second_model(self):
        studio.catalog.return_value = [dict(key="key", name="Model", context=8192, vision=False)]
        studio.load.side_effect = RuntimeError("failed")
        with patch.object(studio, "loaded", return_value=[]):
            with self.assertRaises(ValueError):
                inference.start({"model": "key", "gpu": "off"}, self.guard)
            studio.load.assert_called_once()
            inference._launch.assert_not_called()
            studio.load.side_effect = None
            self.assertTrue(inference.start({"model": "key", "gpu": "off"}, self.guard)["ready"])

    def test_stale_cache_and_reused_identifier_cannot_send(self):
        for rows in (None, [], [{"id": "id", "key": "different"}]):
            self.model.detached = False
            with patch.object(studio, "loaded", return_value=rows), self.assertRaises(RuntimeError):
                self.model.request("/chat", {"stream": True}, draft=Mock())
        self.stream.assert_not_called()
        studio.request.assert_not_called()

    def test_timeout_cannot_authorize_inference_from_cli(self):
        studio.request.side_effect = TimeoutError()
        with self.assertRaises(RuntimeError):
            self.model.request("/chat", {})
        studio.request.assert_called_once_with("/api/v1/models", timeout=4)
        studio.run.assert_not_called()

    def test_disappears_between_stream_and_plain_request(self):
        with patch.object(studio, "loaded", side_effect=[self.live, []]), self.assertRaises(RuntimeError):
            self.model.request("/chat", {"stream": True}, draft=Mock())
        self.stream.assert_called_once()
        studio.request.assert_not_called()

    def test_disappears_before_reasoning_retry(self):
        studio.request.side_effect = RuntimeError("reasoning unsupported")
        with patch.object(studio, "loaded", side_effect=[self.live, []]), self.assertRaises(RuntimeError):
            self.model.request("/chat", {})
        studio.request.assert_called_once()

    def test_retired_selection_cannot_send_again(self):
        self.model.close()
        with patch.object(studio, "loaded", return_value=self.live), self.assertRaises(RuntimeError):
            self.model.request("/chat", {})
        studio.request.assert_not_called()
        studio.unload.assert_not_called()

    def test_failed_private_launch_is_attempted_once(self):
        option = dict(id="9B:GPU", label="test", ok=True)
        inference._launch.side_effect = RuntimeError("failed")
        with patch.object(inference, "choices", return_value=[option]), \
                patch.object(inference, "_shares", return_value=[16384, 6144]), self.assertRaises(ValueError):
            inference.start("9B:GPU", self.guard)
        inference._launch.assert_called_once()
        studio.load.assert_not_called()

    def test_guard_has_no_loading_callback_when_memory_frees_up(self):
        room = object.__new__(server.Room)
        room.server_port = 18960
        with patch.multiple(server, Path=MagicMock(), Recorder=Mock(), memory_archive=Mock(),
                            Guard=Mock(), Voice=Mock(), Audience=Mock(), StageChat=Mock(),
                            Runtime=Mock(), Computers=Mock()), \
                patch.object(server.ThreadingHTTPServer, "__init__", return_value=None), \
                patch.object(server.Room, "_stream_key", return_value="mock"), \
                patch.object(server.Room, "_limits", return_value={}), patch.object(inference, "remember"):
            room.__init__(18960, "mock", 8, 16)
            server.Guard.assert_called_once_with(8, 16, room.pressure)
            self.assertFalse(room.demo)
