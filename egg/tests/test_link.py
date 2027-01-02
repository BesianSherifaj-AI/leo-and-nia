"""The minds stay connected: the same link comes back by itself, and nothing else is ever asked for.

No LM Studio, no model, no threads, no sockets: background jobs are run by hand and waiting costs only virtual
seconds. Every request that would leave the game is recorded and checked after each test.
"""
import json
import sys
import threading
import time
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from types import SimpleNamespace as Bag
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference as inf
import loaded_session
import providers as p
import runtime
import server
from websockets.exceptions import ConnectionClosed

THREE = "Three answers in a row failed."
SCHEMA = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}


class Clock:
    """Virtual time and background jobs that start only when the test says so."""

    def __init__(self):
        self.now, self.jobs, self.events = 1000.0, [], []
        clock = self

        class Event:
            def __init__(self): self.on = False
            def set(self): self.on = True
            def is_set(self): return self.on

            def wait(self, seconds=0):
                end = clock.now + (0 if self.on else seconds)
                while clock.events and clock.events[0][0] <= end and not self.on:
                    clock.now, act = clock.events.pop(0)
                    act()
                if not self.on:
                    clock.now = end
                return self.on

        class Thread:
            def __init__(self, target, args=(), daemon=None): self.job = lambda: target(*args)
            def start(self): clock.jobs.append(self.job)
            def join(self, timeout=None): pass
        self.threading = Bag(Event=Event, Thread=Thread, Lock=threading.Lock, RLock=threading.RLock)
        self.time = Bag(monotonic=lambda: self.now, time=time.time, strftime=time.strftime, sleep=self.pass_time)

    def pass_time(self, seconds): self.now += seconds
    def at(self, seconds, act): self.events.append((self.now + seconds, act))

    def run(self):
        while self.jobs:
            self.jobs.pop(0)()


class Link(unittest.TestCase):
    def setUp(self):
        self.live = lambda: True
        self.router = p.Router()
        self.router.again = True
        self.room = Bag(runtime=Bag(provider_live=lambda: self.live()), providers=self.router, notify_model=Mock())
        self.room.status = self.router.status
        self.profile = loaded_session.Instance("local-key", "local-id", "ref", False, 16384)
        self.loaded = [self.profile]
        self.requests, self.limits = [], []
        self.fail_list, self.on_generate = 0, None
        self.clock = Clock()
        for patched in (patch.object(p, "threading", self.clock.threading), patch.object(p, "time", self.clock.time),
                        patch.object(inf, "_server", None), patch.object(loaded_session, "_exchange", self.exchange)):
            patched.start()
            self.addCleanup(patched.stop)
        self.choice = p.local_models()[0]
        self.requests.clear()
        self.first = inf._server = p.Borrowed(self.router, self.room, self.choice)
        self.router.detail = getattr(p, "SELECTED", "")

    def tearDown(self):
        self.router.close()
        # The rule of the game: only the list, and only the instance that the host chose.
        for request in self.requests:
            if request["op"] == "list":
                self.assertEqual(set(request), {"op"})
            else:
                self.assertEqual(request["op"], "generate")
                self.assertEqual(request["instance"], asdict(self.profile))
                self.assertEqual(request["payload"]["model"], self.profile.ident)

    def exchange(self, request, timeout, cancelled=None):
        self.requests.append(request)
        self.limits.append(timeout)
        if request["op"] == "list":
            if self.fail_list:
                self.fail_list -= 1
                raise loaded_session.HelperFailed("closed")
            return [asdict(row) for row in self.loaded]
        if self.on_generate:
            value = self.on_generate(cancelled)
            if value is not None:
                return value
        return {"model": "local-id", "choices": [{"finish_reason": "stop",
                "message": {"role": "assistant", "content": '{"ok":true}'}}]}

    def lists(self):
        return sum(request["op"] == "list" for request in self.requests)

    def turn(self, name="Leo", tokens=200):
        sink = Mock()
        packet = json.dumps([1, "act", {"name": name}, self.router.generation])
        p.Turn().run(self.router.think, sink, packet,
                     lambda kind, c: inf.decide([{"role": "user", "content": "go"}], SCHEMA, tokens=tokens))
        return json.loads(sink.send.call_args.args[0]) if sink.send.called else None

    def trouble(self, name, error):
        def broken(_):
            raise error
        self.on_generate = broken
        try:
            return self.turn(name)
        finally:
            self.on_generate = None

    def assert_back(self):
        self.clock.run()
        self.assertIsNotNone(inf._server, self.router.status()["detail"])
        self.assertIsNot(inf._server, self.first)
        self.assertEqual(inf._server.choice, self.choice)
        self.assertIn("came back by itself", self.router.detail)
        self.assertEqual(self.turn("Nia")[2], {"ok": True})

    def assert_manual(self, words):
        self.clock.run()
        self.assertIsNone(self.router.retry)
        status = self.router.status()
        self.assertEqual((status["provider"], status["ready"], status["link"]["trying"]), ("manual", False, False))
        self.assertIn(words, status["detail"])
        self.assertIsNone(self.turn("Nia"))

    # (1) one resident's trouble
    def test_one_timeout_leaves_the_other_running_turn_alone(self):
        inner = []

        def leo_thinks(_):
            inner.append(self.trouble("Nia", TimeoutError()))
        self.on_generate = leo_thinks
        self.assertEqual(self.turn("Leo")[2], {"ok": True})
        self.assertEqual(inner[0][3], "The model took too long.")
        self.assertIs(inf._server, self.first)
        self.assertIn("Nia's answer took too long. Only this turn failed.", self.router.detail)
        self.assertEqual(self.lists(), 0)

    def test_three_timeouts_in_a_row_keep_a_model_that_is_still_loaded(self):
        for name in ("Nia", "Leo", "Nia"):
            self.assertEqual(self.trouble(name, TimeoutError())[3], "The model took too long.")
        self.clock.run()
        self.assertTrue(self.router.detail.startswith(THREE))
        self.assertEqual(self.lists(), 1)
        self.assertIs(inf._server, self.first)
        self.assertEqual(self.turn("Leo")[2], {"ok": True})
        self.assertEqual(self.router.detail, p.SELECTED)

    def test_good_answers_between_failures_never_count_as_three(self):
        for _ in range(4):
            self.trouble("Nia", TimeoutError())
            self.trouble("Nia", TimeoutError())
            self.turn("Leo")
        self.assertEqual(self.clock.jobs, [])
        self.assertEqual(self.lists(), 0)

    # (2) the limit fits the task
    def test_a_long_local_answer_gets_the_time_it_needs(self):
        self.turn("Nia", tokens=1650)
        self.assertEqual(self.limits[-1], p.answer_time(1650))
        self.assertTrue(200 < p.answer_time(1650) <= 300)
        self.assertEqual(p.answer_time(4096), 300)
        self.turn("Nia", tokens=40)
        self.assertEqual(self.limits[-1], 75)

    def test_vast_keeps_its_old_limit(self):
        inf._server.choice = replace(self.choice, provider="vast")
        seen = []
        with patch.object(self.router, "send", lambda s, t, b, r, timeout: seen.append(timeout) or 1 / 0), \
                patch.object(self.router, "prepare", lambda m, schema, tokens: (m, schema, tokens)):
            self.turn("Nia", tokens=1650)
        self.assertEqual(len(seen), 1)
        self.assertTrue(seen[0] <= 75)
        self.assertIsNone(self.router.retry, "money is involved: a failed cloud request never comes back by itself")

    def test_an_answer_that_stops_sending_fails_only_that_turn(self):
        self.on_generate = lambda _: {"instance": asdict(self.profile), "turnError": "silent"}
        self.assertEqual(self.turn("Nia")[3], "The model took too long. It stopped sending.")
        self.on_generate = None
        self.assertIs(inf._server, self.first)
        self.assertIn("sent nothing more. Only this turn failed.", self.router.detail)

    # (4) the same link again
    def test_model_program_away_and_back(self):
        generation, self.fail_list = self.router.generation, 3
        for _ in range(3):
            self.trouble("Leo", loaded_session.HelperFailed("closed"))
        self.assert_back()
        self.assertGreater(self.router.generation, generation)
        log = [row["text"] for row in self.router.status()["link"]["log"]]
        self.assertIn("the model program does not answer", log[-2])
        self.assertIn("taken up again (try 3)", log[-1])

    def test_model_program_never_answers(self):
        self.fail_list = 99
        self.router.lose(self.first, "test")
        self.assert_manual("did not answer 8 times")
        self.assertEqual(self.lists(), 8)
        self.assertTrue(120 < self.clock.now - 1000 < 180)

    def test_local_selection_survives_studio_close_and_reconnects(self):
        rt = self.room.runtime = object.__new__(runtime.Runtime)
        rt.lock, rt.closed, rt.worker = threading.RLock(), threading.Event(), object()
        stream = Mock(host=False)
        rt.windows = {stream}
        self.router.detached(self.room, "Studio closed", studio=True)
        self.assertIs(inf._server, self.first)
        self.assertFalse(rt.provider_live())
        self.assertEqual(self.turn()[2], {"ok": True})
        rt.windows.clear()
        self.router.lose(self.first, "temporary failure")
        self.assert_back()

    def test_window_goes_and_comes_back(self):
        here, seen = [False], []
        self.live = lambda: here[0]

        def look():
            seen.append(self.router.status())
            seen.append(self.router.status())
            self.router.detached(self.room, "a second line")
            self.assertEqual(self.lists(), 0)
        self.clock.at(20, look)
        self.clock.at(30, lambda: here.__setitem__(0, True))
        self.router.detached(self.room, "the Studio window closed its line after 9 s (the line broke off)")
        self.assertIsNone(inf._server)
        self.assertIsNone(self.turn("Nia"))
        self.assert_back()
        status = seen[0]
        self.assertEqual((status["provider"], status["ready"]), ("manual", False))
        self.assertTrue(status["link"]["trying"] and status["link"]["waiting"])
        self.assertIn("the line broke off", status["detail"])
        self.assertEqual(status["detail"], seen[1]["detail"])
        self.assertTrue(30 <= self.clock.now - 1000 < 31)
        self.assertEqual(self.lists(), 1)

    def test_window_leaves_between_the_check_and_the_link(self):
        answers = [True, False, False]
        self.live = lambda: answers.pop(0) if answers else True
        self.router.lose(self.first, "test")
        self.assert_back()

    def test_window_never_comes_back(self):
        self.live = lambda: False
        self.router.detached(self.room, "test")
        self.assert_manual("within 3 minutes")
        self.assertEqual(self.requests, [])

    def test_model_gone_or_loaded_anew_stays_manual(self):
        for rows in ([], [replace(self.profile, instanceReference="new")], [replace(self.profile, ident="other")]):
            with self.subTest(rows=rows):
                self.requests.clear()
                self.loaded = rows
                self.router.lose(inf._server, "test")
                self.assert_manual("no longer loaded")
                self.assertEqual(self.lists(), 1)
                self.router._bind(self.room, self.choice)

    def test_changed_during_a_turn_is_not_tried_again(self):
        self.on_generate = lambda _: {"turnError": "changed"}
        self.turn("Leo")
        self.on_generate = None
        self.assert_manual("unloaded or changed")
        self.assertEqual(self.clock.jobs, [])
        self.assertEqual(self.lists(), 0)

    def test_link_loss_never_opts_into_builtin_chat_orders(self):
        self.router.lose(inf._server, "test", again=False)
        self.assertFalse(self.router.status()["manualOrders"])
        self.assertTrue(self.router.select(self.room, {"provider": "manual"})["manualOrders"])
        self.assertEqual(self.requests, [])

    def test_switch_off_means_manual_without_a_request(self):
        self.router.set_again(self.room, False)
        self.router.detached(self.room, "test")
        self.assert_manual("Manual controls")
        self.router.set_again(self.room, True)
        self.clock.run()
        self.assertIsNone(inf._server)
        self.assertEqual(self.requests, [])

    def test_the_host_wins_over_a_running_retry(self):
        for stop in (lambda: self.router.disconnect(self.room), lambda: self.router.select(self.room, {"provider": "manual"}),
                     lambda: self.router.set_again(self.room, False)):
            self.router.set_again(self.room, True)
            self.router.lose(inf._server, "test")
            self.assertTrue(self.router.status()["link"]["trying"])
            self.clock.at(.2, stop)
            self.assert_manual("Manual controls")
            self.assertEqual(self.lists(), 0)
            self.router._bind(self.room, self.choice)

    def test_a_choice_of_the_host_during_a_retry_stands(self):
        self.router.lose(inf._server, "test")
        chosen = []

        def choose():
            ticket = self.router.list_models(self.room, {"provider": "local"})["models"][0]["id"]
            self.assertTrue(self.router.status()["link"]["trying"])
            self.router.select(self.room, {"provider": "local", "id": ticket})
            chosen.append(inf._server)
        self.clock.at(.2, choose)
        self.clock.run()
        self.assertEqual(chosen, [inf._server])
        self.assertIsNone(self.router.retry)
        self.assertNotIn("by itself", self.router.detail)

    def test_a_link_that_keeps_breaking_ends_on_manual(self):
        for _ in range(5):
            self.router.lose(inf._server, "test")
            self.clock.run()
            self.assertIsNotNone(inf._server)
        self.router.lose(inf._server, "test")
        self.assert_manual("5 times in 10 minutes")

    def test_setting_is_kept(self):
        disk = {}

        def read(path, **_):
            if path.name not in disk:
                raise FileNotFoundError(path)
            return disk[path.name]
        with patch.object(Path, "read_text", read), \
                patch.object(server, "write_json", lambda path, value: disk.__setitem__(path.name, json.dumps(value))):
            folder = Path("mock-data")
            self.assertTrue(server.read_again(folder))
            room = Bag(data=folder, providers=self.router, status=self.router.status)
            self.assertFalse(server.relink(room, {"again": False})["link"]["again"])
            self.assertFalse(server.read_again(folder))
            for wrong in ({}, {"again": 1}, {"again": True, "id": "x"}, []):
                with self.assertRaises(ValueError):
                    server.relink(room, wrong)
            self.assertEqual(list(disk), ["mind-link.json"])
            disk["mind-link.json"] = "broken"
            self.assertTrue(server.read_again(folder))

    # After the review
    def test_two_failures_in_one_second_are_both_named(self):
        inner, said = [], Mock()

        def leo(_):
            inner.append(self.trouble("Nia", loaded_session.HelperFailed("private words")))
            raise TimeoutError
        self.on_generate = leo
        with patch("builtins.print", said):
            self.turn("Leo")
        self.on_generate = None
        self.assertEqual(self.router.detail, "Nia's answer was lost, because the model program stopped. Leo's answer took too long. "
                                             "Only these turns failed. The model stays selected.")
        lines = [call.args[0] for call in said.call_args_list]
        self.assertEqual(len(lines), 2, lines)
        self.assertTrue(lines[0].startswith("[link] Nia's answer was lost") and lines[1].startswith("[link] Leo's answer took too long"), lines)
        self.assertNotIn("private words", " ".join(lines))
        self.turn("Nia")
        self.assertEqual(self.router.detail, "Leo's answer took too long. Only this turn failed. The model stays selected.")
        self.turn("Leo")
        self.assertEqual(self.router.detail, p.SELECTED)

    def test_a_turn_without_a_decision_is_in_the_server_log(self):
        said = Mock()
        with patch("builtins.print", said), patch.object(inf._gate, "enter", side_effect=RuntimeError("private words")):
            self.assertEqual(self.turn("Nia")[3], "No decision was applied.")
        lines = " ".join(str(call.args[0]) for call in said.call_args_list)
        self.assertIn("[link] Nia's turn brought no decision (RuntimeError; act, question 1).", lines)
        self.assertNotIn("private words", lines)
        with patch("builtins.print", said):
            said.reset_mock()
            self.assertEqual(self.turn("Nia")[2], {"ok": True})
        said.assert_not_called()

    def test_loading_the_page_again_is_never_too_often(self):
        for n in range(8):
            self.router.detached(self.room, "the page was closed or loaded again")
            self.clock.run()
            self.assertIsNotNone(inf._server, f"reload {n + 1}: {self.router.detail}")
        for _ in range(5):
            self.router.lose(inf._server, "test")
            self.clock.run()
            self.assertIsNotNone(inf._server, "reloads must not use up the tries of a real loss")
        self.router.detached(self.room, "the page was closed or loaded again")
        self.clock.run()
        self.assertIsNotNone(inf._server, "a reload after five real losses: " + self.router.detail)

    def test_a_longer_thought_that_never_got_a_place_is_no_sign_of_a_dead_model(self):
        with patch.object(inf._gate, "enter", side_effect=TimeoutError()):
            for _ in range(4):
                self.assertEqual(self.turn("Nia")[3], "The model took too long.")
        self.assertEqual((self.clock.jobs, self.router.detail), ([], p.SELECTED))

    def test_a_choice_of_the_host_starts_the_count_anew(self):
        for _ in range(5):
            self.router.lose(inf._server, "test")
            self.clock.run()
        ticket = self.router.list_models(self.room, {"provider": "local"})["models"][0]["id"]
        self.router.select(self.room, {"provider": "local", "id": ticket})
        self.router.lose(inf._server, "test")
        self.clock.run()
        self.assertIsNotNone(inf._server, self.router.detail)

    def test_switch_off_stops_the_try_when_the_file_cannot_be_written(self):
        self.router.lose(self.first, "test")
        room = Bag(data=Path("mock"), providers=self.router, status=self.router.status)
        with patch.object(server, "write_json", Mock(side_effect=OSError("disk"))), self.assertRaises(OSError):
            server.relink(room, {"again": False})
        self.assert_manual("switched off")
        self.assertEqual(self.requests, [])

    def test_an_order_waits_for_a_place_as_long_as_an_answer_may_hold_it(self):
        waits, schema = [], SCHEMA
        gate = Bag(enter=lambda rank, slots, timeout: waits.append(timeout), leave=lambda rank: None)

        def wait(rank, tokens):
            packet = json.dumps([1, "act", {"name": "Nia"}, self.router.generation])
            p.Turn().run(self.router.think, Mock(), packet,
                         lambda kind, c: inf.decide([{"role": "user", "content": "go"}], schema, tokens=tokens, rank=rank))
            return waits[-1], self.limits[-1]
        with patch.object(inf, "_gate", gate):
            place, answer = wait(-1, 448)
            self.assertEqual(place, 300)
            self.assertLess(place + answer, 480)
            place, answer = wait(0, 1650)
            self.assertGreater(place, 150)
            self.assertLess(place + answer, 480)
            self.assertEqual(wait(5, 448)[0], 75)

    def test_waiting_long_for_a_place_does_not_shorten_an_order(self):
        now = [100.0]
        gate = Bag(enter=lambda *_: now.__setitem__(0, now[0] + 200), leave=lambda rank: None)
        sink = Mock()
        with patch.object(inf, "_gate", gate), patch.object(inf, "time", Bag(monotonic=lambda: now[0], time=time.time, strftime=time.strftime)):
            p.Turn().run(self.router.think, sink, json.dumps([1, "act", {"name": "Nia"}, self.router.generation]),
                         lambda kind, c: inf.decide([{"role": "user", "content": "go"}], SCHEMA, rank=-1))
        self.assertEqual(json.loads(sink.send.call_args.args[0])[2], {"ok": True})
        self.assertEqual(self.limits[-1], p.answer_time(448))

    def test_the_paid_cloud_link_never_comes_back_by_itself(self):
        paid = p.Model("vast", "k", p.NATIVE_ALIAS, p.LABEL, 4, 144000, True, None)
        self.router.vast, asked = Mock(), []
        self.router.inspect = lambda *a: asked.append(a)
        for lose in (lambda: self.router.detached(self.room, "the last window closed", studio=True),
                     lambda: self.router.lose(inf._server, "the engine closed its line")):
            inf._server = p.Borrowed(self.router, self.room, paid)
            lose()
            self.assertIsNone(self.router.retry)
            self.assert_manual("only you can take it up again")
        self.assertEqual((self.clock.jobs, asked), ([], []))

    def test_the_switch_starts_on_in_every_router(self):
        self.assertTrue(p.Router().again)


class Line:
    """One socket: gives its packets, then ends the way the test says."""

    def __init__(self, key, *steps, code=1006, reason=""):
        self.key, self.steps, self.sent = key, steps, []
        self.close_code, self.close_reason = code, reason

    def recv(self, timeout=None): return self.key
    def send(self, packet): self.sent.append(packet)

    def __iter__(self):
        for step in self.steps:
            if callable(step):
                step()
            else:
                yield step


class Lines(unittest.TestCase):
    """(3) What the two lines do when one of them stalls or ends."""

    def setUp(self):
        self.clock, self.gone = Clock(), []
        self.room = Bag(origin="http://127.0.0.1:1", host_key="host-key", stream_key="stream-key",
                        providers=Bag(turn_class=p.Turn, detached=lambda room, why=None, studio=False: self.gone.append(why)))
        self.serve = Mock()
        self.serve.return_value.socket.getsockname.return_value = ("127.0.0.1", 1)
        for patched in (patch.object(runtime, "serve", self.serve), patch.object(runtime, "threading", self.clock.threading),
                        patch.object(runtime, "time", self.clock.time)):
            patched.start()
            self.addCleanup(patched.stop)
        self.runtime = runtime.Runtime(self.room)

    def test_a_stall_of_30_seconds_is_shorter_than_the_patience_of_both_lines(self):
        # One server serves the engine and the windows. Its default is 20 s, too short for a stall of 25 s.
        self.assertGreaterEqual(self.serve.call_args.kwargs.get("ping_timeout", 20), 60)

    def test_missing_chrome_prevents_room_creation(self):
        with patch.object(server, "CHROME") as chrome, patch.object(server, "Room", side_effect=AssertionError):
            chrome.is_file.return_value = False
            self.assertEqual(server._serve(Bag(legacy_mind=False, model="manual", port=1, vram=1, ram=1),
                                           None, None, None, None), 1)

    def test_startup_distinguishes_manual_demo_and_connected(self):
        self.assertIn("Mind", server.model_message({"ready": False}))
        self.assertIn("demo", server.model_message({"demo": True}))
        self.assertIn("connected", server.model_message({"ready": True}))
        self.assertIn("local", server.studio_message())
        self.assertIn("cloud", server.studio_message())

    def test_readiness_waits_for_first_completed_tick(self):
        page = Mock()
        def beat(*args, **kwargs):
            if kwargs["arg"] == 1:
                self.runtime.closed.set()
                return Mock(json_value=lambda: 2)
            return Mock(json_value=lambda: 1)
        page.wait_for_function.side_effect = beat
        with patch("builtins.print") as report:
            self.runtime.watch(page)
            report.assert_called_once()
            self.assertIn("worker ready", report.call_args.args[0])

    def test_quit_receipt_alone_does_not_stop_room(self):
        self.room.runtime, self.room.done = self.runtime, threading.Event()
        def prepare():
            for _ in range(2):
                self.assertTrue(server.quit_room(self.room, {"prepare": True})["ok"])
                self.assertFalse(self.room.done.is_set())
        self.runtime.handle(Line(self.runtime.worker_key, prepare, 'A{"closed":true}'))
        self.assertTrue(self.room.done.is_set())

    def test_the_engine_line_that_ends_is_named(self):
        engine = Line(self.runtime.worker_key, lambda: self.clock.pass_time(9), reason="keepalive ping timeout", code=1011)
        self.runtime.handle(engine)
        self.assertEqual(self.gone, ["the engine closed its line after 9 s (no sign of life for 90 s)"])

    def test_the_window_line_that_ends_is_named(self):
        for code, words in ((4000, "heard nothing from the world"), (4008, "too slow"), (1006, "broke off"), (1001, "closed or loaded again")):
            self.gone.clear()
            self.runtime.handle(Line("host-key", lambda: self.clock.pass_time(7), code=code))
            self.assertEqual(len(self.gone), 1)
            self.assertIn("the Studio window closed its line after 7 s", self.gone[0])
            self.assertIn(words, self.gone[0])

    def test_a_click_into_a_dead_engine_line_keeps_the_window(self):
        dead = Mock()
        dead.send.side_effect = ConnectionClosed(None, None)
        reached = []
        self.runtime.worker = dead
        self.runtime.handle(Line("host-key", '["pause",true]', '["pause",true]', lambda: reached.append(self.runtime.counts()["host"])))
        self.assertEqual(reached, [1])
        self.assertEqual(dead.send.call_args_list[1].args, ('["pause",true]',))

    def test_console_commands_reach_the_engine_from_a_host_window_only(self):
        worker = Mock()
        self.runtime.worker = worker
        commands = [json.dumps(["thing", "console choices"]), json.dumps(["thing", "install console", {"name": "den"}])]
        heard = lambda: [call.args[0] for call in worker.send.call_args_list if call.args[0] in commands]
        self.runtime.handle(Line("stream-key", *commands))
        self.assertEqual(heard(), [])
        self.runtime.handle(Line("D:host-key", *commands))
        self.assertEqual(heard(), commands)

    def test_earlier_chat_only_returns_to_the_private_window_that_asked(self):
        worker = Mock()
        self.runtime.worker = worker
        command = json.dumps(["chatHistory", "same-request"])
        for key in ("host-key", "P:host-key", "stream-key"):
            self.runtime.handle(Line(key, command))
        self.assertFalse(any(json.loads(call.args[0])[0] == "chatHistory" for call in worker.send.call_args_list))
        self.clock.run()

        others = [Mock(host=host, feed=feed, chat_history=("another-ticket", "same-request")) for host, feed in
                  ((True, "D"), (True, "S"), (True, "P"), (False, "S"))]
        self.runtime.windows.update(others)
        owner = Line("D:host-key", command)
        rows = [{"id": "one", "text": "earlier private message"}]

        def forward(packet):
            kind, *args = json.loads(packet)
            if kind != "chatHistory":
                return
            ticket, = args
            self.assertNotEqual(ticket, "same-request")
            for window in others[1:]:
                window.chat_history = (ticket, "same-request")
            self.runtime.worker = None
            reply = "R" + json.dumps({"ticket": ticket, "session": "egg", "rows": rows})
            self.runtime.engine(Line(self.runtime.worker_key,
                                     'R{"ticket":"unknown","rows":["unexpected"]}', reply, reply))

        worker.send.side_effect = forward
        self.runtime.handle(owner)
        self.clock.run()
        for window in others:
            window.put.assert_not_called()
        self.assertEqual([json.loads(p) for p in owner.sent],
                         [{"chatHistory": {"request": "same-request", "session": "egg", "rows": rows}}])

    def test_a_page_that_is_far_behind_gets_a_fresh_picture_instead_of_a_closed_line(self):
        conn, attach = Mock(), Mock()
        window = runtime.Window(conn, True)
        window.attach = attach
        pump = self.clock.jobs.pop()  # The page takes nothing for now.
        old, full = '{"full":false,"snap":{}}', '{"full":true,"snap":{}}'
        for i in range(900):
            window.put('{"host":%d}' % i if i % 300 == 150 else old)
        self.clock.run()
        attach.assert_called_once()
        window.put(old)
        window.put(full)
        window.put(old)
        window.box.put(None)
        pump()
        self.assertEqual([call.args[0] for call in conn.send.call_args_list],
                         ['{"host":150}', '{"host":450}', '{"host":750}', full, old])
        conn.close.assert_not_called()


if __name__ == "__main__":
    unittest.main()
