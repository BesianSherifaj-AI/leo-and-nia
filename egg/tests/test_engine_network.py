"""Exercise the engine launch and routes without Chrome, sockets or a live room."""
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, Mock, call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime


HTTP = "http://127.0.0.1:19123"
WS = "ws://127.0.0.1:49231"


class EngineNetwork(unittest.TestCase):
    def setUp(self):
        context = Mock()
        runtime.restrict_engine(context, HTTP, WS)
        self.request = context.route.call_args.args[1]
        self.websocket = context.route_web_socket.call_args.args[1]
        context.route.assert_called_once_with("**/*", self.request)
        context.route_web_socket.assert_called_once_with("**/*", self.websocket)

    def test_only_room_requests(self):
        for path in ("/worker.html", "/worker.js", "/vendor/physics.wasm", "/made/item.glb",
                     "/api/status", "/api/model", "/api/load", "/api/save", "/voice/test.wav?part=1"):
            with self.subTest(path=path):
                route = Mock()
                route.request.url = HTTP + path
                self.request(route)
                self.assertEqual(route.method_calls, [call.continue_()])
        for url in ("https://example.invalid/", "http://192.0.2.1/", "http://localhost:19123/",
                    "http://127.0.0.1:19124/", "http://[::1]:19123/", "https://127.0.0.1:19123/",
                    HTTP + "@example.invalid/", HTTP + "0/api/load", WS + "/", "file:///worker.html"):
            with self.subTest(url=url):
                route = Mock()
                route.request.url = url
                self.request(route)
                self.assertEqual(route.method_calls, [call.abort()])

    def test_only_runtime_socket_root(self):
        for url in (WS, WS + "/"):
            route = Mock(url=url)
            self.websocket(route)
            self.assertEqual(route.method_calls, [call.connect_to_server()])
        for url in (WS + "/other", WS + "/?a=1", WS + "@example.invalid/", WS + "0/",
                    "ws://localhost:49231/", "ws://127.0.0.1:19123/", "ws://127.0.0.1:49232/",
                    "ws://example.invalid/", "wss://127.0.0.1:49231/", HTTP + "/"):
            with self.subTest(url=url):
                route = Mock(url=url)
                pending = route._impl_obj.close.return_value
                self.assertIs(self.websocket(route), pending)
                route._impl_obj.close.assert_called_once_with(
                    code=4003, reason="Only the room socket is allowed")
                route.close.assert_not_called()
                route.connect_to_server.assert_not_called()

    def test_fallback_keeps_policy_and_hardware(self):
        blocked = Mock()
        blocked.getsockname.return_value = ("127.0.0.1", 49232)
        flags = runtime.engine_flags(blocked, 19123, 49231)
        blocked.bind.assert_called_once_with(("127.0.0.1", 0))
        blocked.listen.assert_not_called()
        self.assertIn("--proxy-server=socks5://127.0.0.1:49232", flags)
        self.assertIn("--proxy-bypass-list=<-loopback>;127.0.0.1:19123;127.0.0.1:49231", flags)
        self.assertIn("--use-angle=d3d11", flags)
        self.assertIn("--disable-background-networking", flags)
        for flag in flags:
            self.assertNotRegex(flag, "host-resolver|no-proxy-server|disable-infobars|disable-web-security|"
                                      "disable-gpu|swiftshader|ignore-certificate|no-sandbox")
        engine = runtime.Runtime.__new__(runtime.Runtime)
        engine.room = Mock(data=Path("fixture"))
        pw = Mock()
        launch = pw.chromium.launch_persistent_context
        launch.side_effect = [OSError("profile busy"), Mock()]
        with patch("builtins.print"):
            engine.browser(pw, flags)
        self.assertEqual(launch.call_count, 2)
        for attempt in launch.call_args_list:
            self.assertEqual(attempt.kwargs["args"], flags)
            self.assertEqual(attempt.kwargs["service_workers"], "block")
            self.assertTrue(attempt.kwargs["headless"])

    def test_blank_profile_error_still_tries_the_fresh_profile(self):
        engine = runtime.Runtime.__new__(runtime.Runtime)
        engine.room = Mock(data=Path("fixture"))
        pw, fresh = Mock(), Mock()
        launch = pw.chromium.launch_persistent_context
        launch.side_effect = [OSError(), fresh]
        with patch("builtins.print") as report:
            self.assertIs(engine.browser(pw, runtime.FLAGS), fresh)
        self.assertEqual([call.args[0] for call in launch.call_args_list], [str(Path("fixture") / "engine"), ""])
        self.assertEqual(report.call_args.args[-1], "OSError")

    def run_engine(self, fail=False, watch_error=None):
        engine = self.engine = runtime.Runtime.__new__(runtime.Runtime)
        engine.room = Mock(data=Path("fixture"), origin=HTTP, server_port=19123)
        engine.ws = Mock()
        engine.ws.socket.getsockname.return_value = ("127.0.0.1", 49231)
        engine.url, engine.worker_key, engine.restarts = WS, "fixture", 0
        engine.watch, engine.closed = Mock(side_effect=watch_error), Mock()
        engine.closed.is_set.side_effect = [False, False, True] if fail or watch_error is not None else [False, True]
        api, sockets = MagicMock(), MagicMock()
        blocked = sockets.socket.return_value.__enter__.return_value
        blocked.getsockname.return_value = ("127.0.0.1", 49232)
        pw = api.sync_playwright.return_value.__enter__.return_value
        launch = pw.chromium.launch_persistent_context
        context = launch.return_value
        page = Mock()
        context.pages = [page]
        if fail:
            context.route_web_socket.side_effect = RuntimeError("cannot install WebSocket route")
        else:
            def check_routes(*args, **kwargs):
                context.route.assert_called_once()
                context.route_web_socket.assert_called_once()
                sockets.socket.return_value.__exit__.assert_not_called()
            page.goto.side_effect = check_routes
        with patch.dict(sys.modules, {"playwright.sync_api": api}), patch.object(runtime, "socket", sockets), \
                patch.object(runtime, "CHROME", Mock()), patch("builtins.print"):
            engine.run()
        self.assertEqual(launch.call_args.kwargs["args"][-2:], [
            "--proxy-server=socks5://127.0.0.1:49232",
            "--proxy-bypass-list=<-loopback>;127.0.0.1:19123;127.0.0.1:49231"])
        context.route.assert_called_once()
        context.route_web_socket.assert_called_once()
        context.close.assert_called_once()
        sockets.socket.return_value.__exit__.assert_called_once()
        return page

    def test_blank_watch_error_keeps_restart_backoff(self):
        self.run_engine(watch_error=OSError())
        self.assertIn("Reason: OSError", self.engine.trouble)
        self.engine.closed.wait.assert_called_once_with(2)

    def test_routes_installed_before_worker_boot(self):
        page = self.run_engine()
        page.goto.assert_called_once_with(HTTP + "/worker.html", timeout=20000)
        page.evaluate.assert_called_once_with("args=>window.boot(...args)", ["fixture", WS])

    def test_unavailable_socket_routing_stops_before_navigation(self):
        page = self.run_engine(fail=True)
        page.goto.assert_not_called()
        page.evaluate.assert_not_called()


if __name__ == "__main__":
    unittest.main()
