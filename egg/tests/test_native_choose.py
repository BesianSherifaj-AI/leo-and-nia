"""No sockets or local model discovery. Exercise the real native request and parser."""
from contextlib import contextmanager, nullcontext
import json
from pathlib import Path
import sys
import time
from types import SimpleNamespace as Bag
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference as inf
import life
import providers as p
import repair
from native_choose import context, run_pair


class Native(unittest.TestCase):
    def setUp(self):
        router = self.router = p.Router()
        room = self.room = Bag(runtime=Bag(provider_live=lambda: True), providers=router)
        model = p.Model("vast", "synthetic", p.NATIVE_ALIAS, p.LABEL, 4, 144000, True, None)
        server = self.server = p.Borrowed(router, room, model)
        self.enterContext(patch.object(inf, "_server", server))
        self.enterContext(patch.object(life, "inference", inf))
        self.lease = Mock(tracked=nullcontext)
        self.lease.approve_payload.return_value = True
        router.vast = Mock(session=self.lease)
        router.vast.verify.return_value = True
        router.inspect = lambda *args: nullcontext(([model], self))
        self.sock = Mock()
        self.posts = []
        self.finish = "stop"
        self.answer = '{"wait":"pass"}'

    def request(self, method, path, raw, headers):
        self.posts.append(json.loads(raw))

    def getresponse(self):
        data = dict(model=p.NATIVE_ALIAS, choices=[dict(finish_reason=self.finish,
                    message=dict(role="assistant", content=self.answer))])
        return Bag(status=200, length=0, read=lambda size: json.dumps(data).encode())

    def turn(self, answer, *, kind="choose", **extras):
        self.answer = json.dumps(answer) if isinstance(answer, dict) else answer
        packet = [1, kind, {**context("Leo"), **extras}, 0]
        sink = Mock()
        p.Turn().run(self.router.think, sink, json.dumps(packet), life.think)
        return json.loads(sink.send.call_args.args[0])[2:]

    def hint(self, body):
        # The hints of one turn stand after the question, so the start stays the same for the prompt cache.
        content = body["messages"][-1]["content"]
        text = content if isinstance(content, str) else content[-1]["text"]
        self.assertNotIn("192 tokens", body["messages"][0]["content"])
        return text

    def test_asked_wire_and_autonomy(self):
        peer = {"from":"Nia", "text":"Join me?", "talk":True}
        for answer in ("yes, now", "no"):
            result, error = self.turn({"answer":answer}, kind="asked", **peer)
            self.assertIsNone(error)
            self.assertEqual(result["answer"], answer)
        body = self.posts[-1]
        self.assertEqual(body["max_tokens"], 192)
        guide = self.hint(body)
        self.assertIn('["yes, now", "no"]', guide)
        self.assertIn("192 tokens", guide)
        wire = body["response_format"]["json_schema"]["schema"]
        self.assertFalse(repair._fits({"say":"Sure"}, wire))
        self.assertTrue(repair._fits({"answer":"no"}, wire))
        self.assertIn(context("Leo")["image"], str(body))
        self.assertEqual(self.turn({"wait":"pass"}, kind="asked", **peer)[0]["mode"], "pass")
        self.assertEqual(self.turn({"answer":"yes"}, kind="asked", **peer),
                         [None, "Invalid model decision."])
        self.assertEqual(self.turn({"answer":"no"}, kind="asked", orderActive=True, **peer)[0]["answer"], "no")
        self.assertIn('["no"]', self.hint(self.posts[-1]))
        self.finish = "length"
        self.assertEqual(self.turn({"answer":"no"}, kind="asked", **peer),
                         [None, "Incomplete model decision."])

    def test_semantic_error_never_reposts_or_invents_a_pass(self):
        for kind in ("asked", "look", "hear", "act"):
            with self.subTest(kind=kind):
                before = len(self.posts)
                self.assertEqual(self.turn({"wait":"xyz"}, kind=kind),
                                 [None, "Invalid model decision."])
                self.assertEqual(len(self.posts), before + 1)
                self.assertEqual(self.lease.reserve.call_count, len(self.posts))
        self.assertEqual(self.turn({}, kind="look")[0]["mode"], "pass")
        self.assertEqual(self.turn({"kind":"talk","reply":"Hello"}, kind="hear")[0]["reply"], "Hello")

    def test_hear_budget_and_work_forms(self):
        for must, work, other in ((False, "yes", "order"), (True, "order", "yes")):
            with self.subTest(must=must):
                result, error = self.turn({"answer":"Blue."}, kind="hear", source="host",
                                          must=must, free=not must, text="Which color?")
                self.assertIsNone(error)
                self.assertEqual(result["reply"], "Blue.")
                body = self.posts[-1]
                self.assertEqual(body["max_tokens"], 192)
                guide = self.hint(body)
                self.assertIn("192 tokens", guide)
                self.assertIn("brief words in answer", guide)
                self.assertIn(f"kind {work} with steps and finished", guide)
                self.assertNotIn(f"kind {other} with steps and finished", guide)

    def test_act_budget_and_stop(self):
        result, error = self.turn({"steps":[], "then":"stop"}, kind="act",
                                  task="Look at Leo and decide what to do.", turn=0, controls=[])
        self.assertIsNone(error)
        self.assertEqual(result["then"], "stop")
        self.assertEqual(self.posts[0]["max_tokens"], 192)
        guide = self.hint(self.posts[0])
        self.assertIn("192 tokens", guide)
        self.assertIn("steps and then", guide)
        self.assertIn("one concrete next step", guide)
        self.assertIn("Avoid repeating recent speech", guide)
        self.assertIn("actual results", guide)

    def test_refresh_replaces_ticket_and_expiry_during_validation(self):
        query = {"provider":"vast"}
        def refresh():
            row = self.router.list_models(self.room, query)["models"][0]
            self.assertEqual((row["label"], row["context"]), (p.LABEL, 36000))
            return dict(query, id=row["id"])
        old, new = refresh(), refresh()
        with self.assertRaisesRegex(ValueError, "expired"):
            self.router.select(self.room, old)
        deadline = self.router.offers["vast"][0]
        with patch.object(p.time, "monotonic", side_effect=[deadline-1, deadline]):
            with self.assertRaisesRegex(ValueError, "expired"):
                self.router.select(self.room, new)
        self.assertTrue(self.server.alive())

    def test_pair(self):
        self.assertEqual([x[:2] for x in run_pair(self.room)], [("Leo","pass"), ("Nia","pass")])
        self.assertEqual(len(self.posts), 2)
        for name, row in zip(("Leo", "Nia"), self.posts):
            self.assertEqual(row["max_tokens"], 192)
            self.assertEqual(row["reasoning_effort"], "none")
            guide = row["messages"][0]["content"]
            self.assertIn("supervised language model", guide)
            self.assertIn("192 tokens", self.hint(row))
            images = [v["image_url"]["url"] for v in row["messages"][-1]["content"] if "image_url" in v]
            self.assertEqual(images, [context(name)["image"]])
            self.assertNotIn("_eyeCapturedAt", str(row))
            wire = row["response_format"]["json_schema"]["schema"]
            self.assertLessEqual(len(json.dumps(wire)),4096)
            for option in context(name)["options"]:
                raw = {"do": option}
                if option == "nothing":
                    raw["minutes"] = 0
                self.assertTrue(repair._fits(raw,wire), option)
            self.assertTrue(repair._fits({"wait":"help eyes"},wire))

    def test_freedom(self):
        for answer in ({"do":"drawing or painting","target":"board:a","say":"[nod]"},
                       {"wait":"help eyes"}, {"wait":"eyes around"}, {"wait":"decline"},
                       {"do":"nothing","minutes":0}, {"do":"own steps","idea":"Turn left"},
                       {"wait":"pass","say":"Hi"}, {"note":"Remember the board"},
                       {"timed":{"in":3,"words":"Hi"}}, {"wish":1,"accept":False},
                       {"together":{"with":"Nia","what":"wave","in":3,"beats":[0],"mine":[{}]}}):
            with self.subTest(answer=answer):
                result, error = self.turn(answer, wishIds=[1], wishKinds=["draw"])
                self.assertIsNone(error)
                self.assertTrue(result)
                if answer.get("wait")=="help eyes":
                    self.assertEqual(result["mode"],"help")
                if answer.get("say") == "[nod]":
                    self.assertTrue(result["express"])
                    self.assertFalse(result["say"])
                if "do" in answer:
                    self.assertEqual(result["do"],answer["do"])

    def test_rejected_turn_does_not_detach_or_retry(self):
        for answer in ("", None, '{"do":', '{"wait":"pass","wait":"help eyes"}',
                       {}, {"wait":""}, {"do":"nothing"}, {"do":"talk","target":"board:a"},
                       {"do":"unknown"}, {"wait":"help"}):
            self.router.choose_pause.clear()
            before = len(self.posts)
            result, reason = self.turn(answer)
            self.assertIsNone(result)
            self.assertIn(reason, ("Empty model decision.", "Invalid model decision."))
            self.assertEqual(len(self.posts),before+1)
        self.router.choose_pause.clear()
        self.finish = "length"
        self.assertEqual(self.turn({"do":"talk"}),[None,"Incomplete model decision."])
        self.router.choose_pause.clear()
        self.finish = "stop"
        self.assertEqual(self.turn({"wait":"pass"})[0]["mode"],"pass")

    def test_remote_content_pause(self):
        for answer in ("<think>hidden</think>", [], "", '{"do":', {"wait":"help"}):
            self.router.choose_pause.clear()
            self.assertIsNone(self.turn(answer)[0])
            self.assertTrue(self.server.alive())
            paid = self.lease.reserve.call_count
            for _ in range(4):
                self.assertEqual(self.turn({"wait":"pass"}), [None,"Autonomous decision paused."])
            self.assertEqual(self.lease.reserve.call_count, paid)
            self.assertEqual(self.turn({"wait":"pass"}, name="Nia")[0]["mode"], "pass")
            self.router.choose_pause["Leo"] -= 6
            self.assertEqual(self.turn({"wait":"pass"})[0]["mode"], "pass")

    def test_wide_activity_union(self):
        computer = "computer (programs, games and machine workshop)"
        targets = {"computer":["leo computer","nia computer"], "snack":["apple","orange"],
                   "lights":["day","cozy","party","ocean","sunset","stars"],
                   "outside":["tarn","stage","door","terrace","pitch","pond","hilltop"]}
        names = dict(context("Leo")["activityNames"], snack="eat fruit", lights="change the lights",
                     outside="walk outside")
        extra = dict(options=list(names.values()), activityNames=names, targetsByActivity=targets,
                     wishIds=[1], wishKinds=["snack"])
        valid = {"do":computer,"target":"nia computer","screen":"egg"}
        self.assertEqual(self.turn({"activity":valid}, **extra)[0]["target"], "nia computer")
        wire = self.posts[-1]["response_format"]["json_schema"]["schema"]
        self.assertLessEqual(len(json.dumps(wire)),4096)
        for key, label in names.items():
            for target in sum(targets.values(), []):
                action = {"do":label,"target":target}
                if key == "rest":
                    action["minutes"] = 0
                self.assertEqual(repair._fits({"activity":action}, wire), target in targets.get(key, []))
        for bad in ({"do":"talk","with":"Nia","target":"nia computer"},
                    {"activity":{"do":"talk","screen":"egg"}}, {"activity":valid,"target":"apple"},
                    {"activity":valid,"wish":1,"accept":True}, {"wish":1,"accept":False,"target":"apple"},
                    {"activity":{"do":"nothing"}}, {"activity":valid,"wait":"pass"}):
            self.router.choose_pause.clear()
            self.assertFalse(repair._fits(bad,wire))
            self.assertEqual(self.turn(bad, **extra), [None,"Invalid model decision."])

    def test_expired_during_inspection(self):
        def verify(sock):
            inf._turn.get().eye_deadline = 0
            return True
        self.router.vast.verify.side_effect = verify
        self.assertEqual(self.turn({"wait":"pass"}), [None,"Eye picture expired before inference."])
        self.lease.reserve.assert_not_called()
        self.assertFalse(self.posts)

    def test_clean_cancel_before_reservation(self):
        for at in ("approval", "verification"):
            with self.subTest(at=at):
                exits = []
                @contextmanager
                def tracked(turn):
                    yield
                    exits.append("normal")
                self.lease.tracked = tracked
                turn, sink = p.Turn(), Mock()
                def approve(body):
                    if at == "approval":
                        turn.cancel()
                    return True
                self.lease.approve_payload.side_effect = approve
                def verify(sock):
                    turn.cancel()
                    return True
                self.router.vast.verify.side_effect = verify
                packet = json.dumps([1, "asked", context("Leo"), 0])
                turn.run(self.router.think, sink, packet, life.think)
                self.lease.reserve.assert_not_called()
                sink.send.assert_not_called()
                self.assertFalse(self.posts)
                self.assertEqual(exits, ["normal"])
                self.assertTrue(self.server.alive())

    def test_supervision_loss_then_fresh_explicit_reconnect(self):
        self.room.notify_model = Mock()
        self.room.status = self.router.status
        query = {"provider":"vast"}
        def ticket():
            return dict(query, id=self.router.list_models(self.room, query)["models"][0]["id"])
        old = ticket()
        self.router.vast.check.side_effect = ValueError("fixture")
        self.router.monitor(self.server)
        self.assertEqual(self.router.status()["provider"], "manual")
        with self.assertRaisesRegex(ValueError, "expired"):
            self.router.select(self.room, old)
        self.router.vast.check.side_effect = None
        fresh = ticket()
        self.assertEqual(self.router.status()["provider"], "manual")
        with patch.object(p.threading, "Thread"):
            status = self.router.select(self.room, fresh)
        self.assertEqual((status["provider"], status["generation"]), ("vast", 2))
        self.assertFalse(self.server.alive())
        self.assertFalse(self.posts)
        self.lease.reserve.assert_not_called()
        self.router.detached(self.room)
        self.assertEqual(self.router.status()["provider"], "manual")

    def test_cancel_cannot_hide_denied_payload(self):
        self.room.notify_model = Mock()
        failed = []
        @contextmanager
        def tracked(turn):
            try:
                yield
            except ValueError:
                failed.append(True)
                raise
        self.lease.tracked = tracked
        turn, sink = p.Turn(), Mock()
        def deny(body):
            turn.cancel()
            return False
        self.lease.approve_payload.side_effect = deny
        packet = json.dumps([1, "asked", context("Leo"), 0])
        turn.run(self.router.think, sink, packet, life.think)
        self.assertEqual(failed, [True])
        self.lease.reserve.assert_not_called()
        sink.send.assert_not_called()
        self.assertFalse(self.posts)

    def test_reservation_failure_goes_manual_and_invalidates_tickets(self):
        self.room.notify_model = Mock()
        self.router.list_models(self.room, {"provider":"vast"})
        self.lease.reserve.side_effect = RuntimeError("fixture")
        sink = Mock()
        packet = json.dumps([1, "asked", context("Leo"), 0])
        p.Turn().run(self.router.think, sink, packet, life.think)
        sink.send.assert_not_called()
        self.assertFalse(self.posts)
        self.assertFalse(self.router.offers)
        self.assertFalse(self.server.alive())
        self.assertEqual(self.router.status()["provider"], "manual")
        self.assertEqual(self.router.generation, 1)
        self.room.notify_model.assert_called_once()

    def test_cancellation_after_post_suppresses_delivery(self):
        packet = json.dumps([1, "choose", context("Nia"), 0])
        turn, sink = p.Turn(), Mock()
        response = self.getresponse()
        def cancel():
            turn.cancel()
            return response
        self.getresponse = cancel
        turn.run(self.router.think, sink, packet, life.think)
        sink.send.assert_not_called()
        self.assertEqual(len(self.posts), 1)
        self.assertFalse(self.router.turns)

    def test_local_contract_and_large_world(self):
        captured = []
        def inspect(messages, schema, **kwargs):
            captured.append((messages, schema))
            return {"wait":"pass"}
        with patch.object(inf, "decide", inspect):
            life.think("choose", {**context("Leo"), "targetsByActivity":{"draw":[f"board:{i}" for i in range(500)]}})
        messages, schema = captured[0]
        turn = p.Turn()
        turn.kind = "choose"
        turn.server = Bag(choice=Bag(provider="local"))
        local, original, cap = turn.run(self.router.prepare, messages, schema, 240)
        self.assertIs(original, schema)
        self.assertIs(local, messages)
        self.assertEqual(cap, 512)
        short = p.short_choice(schema)
        self.assertLessEqual(len(json.dumps(short)),4096)
        indexed = {"activity":{"do":"drawing or painting","targetIndex":500}}
        self.assertTrue(repair._fits(indexed,short))
        result = p.checked_decision({"content":json.dumps(indexed)}, schema, choice_decoder=short)
        self.assertEqual(result, {"do":"drawing or painting","target":"board:499"})
        for index in (0, True, 501):
            indexed["activity"]["targetIndex"] = index
            with self.assertRaises(p.Rejected):
                p.checked_decision({"content":json.dumps(indexed)}, schema, choice_decoder=short)
        self.assertIn("host's PC",local[0]["content"])

    def test_help_can_repeat_and_reaches_next_prompt(self):
        result, error = self.turn({"wait":"help eyes"}, help="eyes")
        self.assertIsNone(error)
        self.assertEqual(result["mode"], "help")
        self.assertIn("Requested help:", str(self.posts[-1]["messages"]))

    def test_expiry(self):
        self.assertEqual(self.turn({},_eyeCapturedAt=int(time.time()*1000)-2001),
                         [None,"Eye picture expired before inference."])
        self.lease.reserve.assert_not_called()
        self.assertFalse(self.posts)


if __name__ == "__main__":
    unittest.main()
