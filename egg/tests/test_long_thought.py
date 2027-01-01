"""Recoverable local turns must leave the shared selection available."""
import json
import sys
import time
import unittest
from contextlib import nullcontext
from dataclasses import asdict
from pathlib import Path
from types import SimpleNamespace as Bag
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import inference as inf
import life
import loaded_session
import providers as p
from native_choose import context as choose_context


def local_reply(text="A clear answer."):
    return {"model": "local-id", "choices": [{"finish_reason": "stop",
            "message": {"role": "assistant", "content": text}}]}


class Local(unittest.TestCase):
    use_mock_exchange = True

    def setUp(self):
        self.router = p.Router()
        self.room = Bag(runtime=Bag(provider_live=lambda: True), providers=self.router,
                        notify_model=Mock())
        profile = loaded_session.Instance("local-key", "local-id", "ref", False, 16384)
        model = p.Model("local", profile.key, profile.ident, profile.label, 2, profile.context, False, profile)
        self.server = p.Borrowed(self.router, self.room, model)
        self.patch_server = patch.object(inf, "_server", self.server)
        self.patch_server.start()
        self.addCleanup(self.patch_server.stop)
        if self.use_mock_exchange:
            self.exchange_patch = patch.object(loaded_session, "_exchange")
            self.exchange = self.exchange_patch.start()
            self.addCleanup(self.exchange_patch.stop)
            self.exchange.return_value = local_reply()
        self.select()

    def select(self):
        self.server = p.Borrowed(self.router, self.room, self.server.choice)
        inf._server = self.server
        self.router.detail = p.SELECTED
        self.router.failed = {}
        self.room.notify_model.reset_mock()
        self.router.generation += 1
        return self.server

    def context(self, name, kind):
        if kind == "deepthink":
            return dict(name=name, persona="curious", cast=["Nia"], question="What stands out?",
                        picture="none", timeout=2)
        value = choose_context(name)
        value.update(timeout=2)
        return value

    def run_turn(self, name, kind="deepthink", *, result=None, error=None, stopped=False,
                 actual=False, timeout=None, question=None):
        if not actual:
            if error is not None:
                self.exchange.side_effect = error
            else:
                self.exchange.side_effect = None
                self.exchange.return_value = result if result is not None else local_reply()
        sink = Mock()
        turn = p.Turn()
        context = self.context(name, kind)
        if question is not None:
            context["question"] = question
        if timeout is not None:
            context["timeout"] = timeout
        packet = [1, kind, context, self.router.generation]
        if stopped:
            turn.stopped.set()
        turn.run(self.router.think, sink, json.dumps(packet), life.think)
        sent = json.loads(sink.send.call_args.args[0]) if sink.send.called else None
        return sink, sent


class LongThought(Local):

    def test_fifty_failed_deepthought_turns_and_other_resident_success(self):
        outcomes = [("limit", {"instance": asdict(self.server.choice.profile), "turnError": "limit"}),
                    ("crash", None), ("timeout", None), ("empty", {"instance": asdict(self.server.choice.profile), "turnError": "empty"})]
        for i in range(50):
            name = ("Leo", "Nia")[i // 4 % 2]
            kind, data = outcomes[i % len(outcomes)]
            error = loaded_session.HelperFailed("opaque") if kind == "crash" else TimeoutError() if kind == "timeout" else None
            generation = self.router.generation
            _, sent = self.run_turn(name, result=data, error=error)
            self.assertEqual(sent[3], p.FAILURES[kind][1])
            self.assertIs(inf._server, self.server)
            self.assertTrue(self.server.alive())
            self.room.notify_model.assert_not_called()
            self.assertIn(name, self.router.detail)
            self.assertRegex(self.router.detail, r"Only th(is turn|ese turns) failed\. The model stays selected\.$")
            self.assertEqual(self.exchange.call_count, i * 2 + 1)
            _, good = self.run_turn("Nia" if name == "Leo" else "Leo")
            self.assertEqual(good[2]["answer"], "A clear answer.")
            self.assertIsNone(good[3])
            self.assertEqual(self.router.generation, generation)

    def test_changed_identity_disconnects(self):
        profile = asdict(self.server.choice.profile)
        wrong_reference = dict(profile, instanceReference="other-ref")
        wrong_vision = dict(profile, vision=True)
        wrong_context = dict(profile, context=profile["context"] + 1)
        changed = [
            ({"turnError": "changed"}, "The chosen model was unloaded or changed. Manual controls. Choose a model in Mind."),
            (local_reply() | {"model": "other-id"}, "The chosen model was unloaded or changed. Manual controls. Choose a model in Mind."),
            ({"instance": wrong_reference, "turnError": "limit"}, "Model unavailable or response rejected. Manual controls."),
            ({"instance": wrong_vision, "turnError": "limit"}, "Model unavailable or response rejected. Manual controls."),
            ({"instance": wrong_context, "turnError": "limit"}, "Model unavailable or response rejected. Manual controls."),
        ]
        for data, detail in changed:
            self.select()
            _, sent = self.run_turn("Leo", result=data)
            count = self.exchange.call_count
            self.assertIsNone(inf._server)
            self.assertEqual(self.router.status()["provider"], "manual")
            self.room.notify_model.assert_called_once()
            self.assertIsNone(sent)
            self.assertEqual(self.router.detail, detail)
            _, later = self.run_turn("Nia")
            self.assertIsNone(later)
            self.assertEqual(self.exchange.call_count, count)

    def test_unexpected_start_error_disconnects(self):
        self.run_turn("Leo", error=RuntimeError("Unexpected Node executable."))
        self.assertIsNone(inf._server)
        self.assertEqual(self.router.status()["provider"], "manual")
        self.room.notify_model.assert_called_once()

    def test_reasoning_tag_in_free_text_is_recoverable(self):
        _, rejected = self.run_turn("Leo", result=local_reply("<think>hidden</think>"))
        self.assertEqual(rejected[3], "The model's answer could not be used.")
        self.assertIs(inf._server, self.server)
        _, good = self.run_turn("Nia")
        self.assertEqual(good[2]["answer"], "A clear answer.")
        self.assertIsNone(good[3])

    def test_local_deep_step_spends_its_budget_on_a_visible_note(self):
        context = dict(self.context("Leo", "deepthink"), mode="deep")
        with patch.object(self, "context", return_value=context):
            _, sent = self.run_turn("Leo", result=local_reply("<think>Hidden.</think> One note."))
        self.assertEqual(sent[2:], [{"partial": "One note."}, None])
        body = self.exchange.call_args.args[0]["payload"]
        self.assertEqual((body["max_tokens"], body["reasoning_effort"]), (256, "none"))
        self.assertNotIn("response_format", body)

    def test_late_changed_reply_disconnects_but_late_same_model_times_out(self):
        for changed, expected in [(True, None), (False, "The model took too long.")]:
            self.select()
            info = {"model": "other-id"} if changed else local_reply()
            def delayed(*args):
                time.sleep(.3)
                return info
            self.exchange.side_effect = delayed
            _, sent = self.run_turn("Leo", timeout=.2, actual=True)
            if changed:
                self.assertIsNone(inf._server)
                self.assertIsNone(sent)
            else:
                self.assertIs(inf._server, self.server)
                self.assertEqual(sent[3], expected)

    def test_structured_turn_failures_stay_connected(self):
        cases = [("limit", {"instance": asdict(self.server.choice.profile), "turnError": "limit"},
                  "Incomplete model decision."),
                 ("empty", {"instance": asdict(self.server.choice.profile), "turnError": "empty"},
                  "Empty model decision."),
                 ("crash", None, "Model request stopped. The model program stopped during this turn."),
                 ("timeout", None, "The model took too long.")]
        for i in range(50):
            self.router.choose_pause.clear()
            name = ("Leo", "Nia")[i // 4 % 2]
            kind, data, reason = cases[i % len(cases)]
            error = (loaded_session.HelperFailed("hidden") if kind == "crash" else TimeoutError()) if data is None else None
            generation = self.router.generation
            _, sent = self.run_turn(name, "choose", result=data, error=error)
            self.assertEqual(sent[3], reason)
            self.assertTrue(self.server.alive())
            self.room.notify_model.assert_not_called()
            self.assertRegex(self.router.detail, r"Only th(is turn|ese turns) failed\. The model stays selected\.$")
            self.assertIn(name + "'s answer", self.router.detail)
            self.assertEqual(self.exchange.call_count, i * 2 + 1)
            self.router.choose_pause.clear()
            _, good = self.run_turn("Nia" if name == "Leo" else "Leo", "choose", result=local_reply('{"wait":"pass"}'))
            self.assertEqual(good[0], "thought")
            self.assertEqual(good[2]["mode"], "pass")
            self.assertIsNone(good[3])
            self.assertEqual(self.router.generation, generation)

    def test_stopped_runtime_error_does_not_disconnect_and_detail_is_resident_scoped(self):
        self.run_turn("Leo", error=RuntimeError("stopped"), stopped=True)
        self.assertIs(inf._server, self.server)
        self.run_turn("Leo", error=loaded_session.HelperFailed("fault"))
        detail = self.router.detail
        self.run_turn("Nia")
        self.assertEqual(self.router.detail, detail)
        self.run_turn("Leo")
        self.assertEqual(self.router.detail, p.SELECTED)
        self.router.disconnect(self.room)
        self.assertEqual(self.router.detail, p.MANUAL)
        self.assertEqual(self.router.failed, {})

    def test_vast_free_text_limit_is_recoverable_but_exchange_failure_disconnects(self):
        profile = Bag()
        model = p.Model("vast", "cloud-key", "cloud-id", "Cloud", 2, 16384, False, profile)
        server = p.Borrowed(self.router, self.room, model)
        self.router.vast = Bag(session=Bag(tracked=lambda turn: nullcontext()), check=lambda: None)
        self.router._vast_exchange = lambda *args: {"model": "cloud-id", "choices": [{
            "finish_reason": "length", "message": {"role": "assistant", "content": "partial"}}]}
        inf._server = server
        _, sent = self.run_turn("Leo", result=None)
        self.assertEqual(sent[3], "The answer reached its length limit and was cut off. Nothing of it was used.")
        self.assertIs(inf._server, server)
        self.assertEqual(self.router.status()["provider"], "vast")
        self.router.choose_pause.clear()
        self.router._vast_exchange = lambda *args: (_ for _ in ()).throw(RuntimeError("reservation failed"))
        _, sent = self.run_turn("Leo", result=None)
        self.assertIsNone(sent)
        self.assertIsNone(inf._server)
        self.assertEqual(self.router.status()["provider"], "manual")

    def test_only_long_thought_enables_vast_reasoning_and_returns_the_answer(self):
        model = p.Model("vast", "cloud-key", "cloud-id", "Cloud", 2, 16384, False, Bag())
        server = p.Borrowed(self.router, self.room, model)
        self.router.vast = Bag(session=Bag(tracked=lambda turn: nullcontext()), check=lambda: None)
        inf._server = server
        data = {"model": "cloud-id", "choices": [{"finish_reason": "stop",
                "message": {"role": "assistant", "content": "<think>Hidden.</think> The answer."}}]}
        self.router._vast_exchange = Mock(return_value=data)
        _, sent = self.run_turn("Leo")
        self.assertEqual(sent[2], {"answer": "The answer."})
        body = self.router._vast_exchange.call_args.args[2]
        self.assertEqual(body["reasoning_effort"], "high")
        with self.assertRaises(p.Rejected):
            p.checked_choice(data, remote_decision=True)
        data["choices"][0]["message"]["content"] = "<analysis>Private.</analysis> The answer."
        with self.assertRaises(p.Rejected):
            p.checked_choice(data, allow_thinking=True)

    def test_delivery_releases_the_model_control_lock(self):
        router = self.router
        observed = []
        conn = Mock(send=lambda packet: observed.append(inf._control._is_owned()))
        turn = p.Turn()
        packet = [1, "deepthink", self.context("Leo", "deepthink"), router.generation]
        turn.run(router.think, conn, json.dumps(packet), lambda *_: {"answer": "A clear answer."})
        self.assertEqual(observed, [False])

    def test_expired_eye_retires_the_waiting_client(self):
        turn = p.Turn()
        conn = Mock()
        packet = [1, "hear", {"name": "Leo"}, self.router.generation]
        turn.run(self.router.think, conn, json.dumps(packet), Mock(side_effect=p.Superseded))
        self.assertEqual(json.loads(conn.send.call_args.args[0]),
                         ["thought", 1, None, "Eye picture expired before inference."])

    def test_vast_keeps_the_prefix_when_the_turn_format_changes(self):
        model = p.Model("vast", "cloud-key", "cloud-id", "Cloud", 2, 16384, False, Bag())
        server = inf._server = p.Borrowed(self.router, self.room, model)
        schema = {"type": "object", "properties": {"steps": {}, "then": {}}, "required": ["steps", "then"]}
        memory = {"role": "user", "content": "Memory page"}
        picture = {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,fixture"}}
        base = [{"role": "system", "content": "Think with a language model on your host's PC."},
                memory, {"role": "user", "content": [picture]}]
        turn = p.Turn()
        def prepare():
            self.assertIs(turn.server, server)
            turn.kind = "hear"
            hear, _, _ = self.router.prepare(base, schema, 300)
            turn.kind = "act"
            act, _, _ = self.router.prepare(base, schema, 300)
            self.assertEqual(hear[:2], act[:2])
            self.assertIn("supervised language model on Vast", hear[0]["content"])
            self.assertEqual(hear[-1]["content"][0], picture)
            self.assertIn("For a body decision", act[-1]["content"][-1]["text"])
            self.assertEqual(base[-1]["content"], [picture])
        turn.run(prepare)


if __name__ == "__main__":
    unittest.main()
