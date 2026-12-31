"""Offline resident, queue and provider checks with a synthetic vision model."""
import json
from pathlib import Path
import sys
import time
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import life
import loaded_session
import providers

IMAGE = "data:image/jpeg;base64,AA=="
BAD = dict(kind="order", steps=[dict(do="take", what="apple")], finished=True)
GOOD = dict(kind="order", steps=[dict(do="take", what="cube")], finished=True)
EXPIRED = [None, "Eye picture expired before inference."]


class EyeCorrection(unittest.TestCase):
    def setUp(self):
        self.router = providers.Router()
        room = SimpleNamespace(runtime=SimpleNamespace(provider_live=lambda: True), notify_model=Mock())
        profile = loaded_session.Instance("key", "model", "ref", True, 16384)
        model = providers.Model("local", profile.key, profile.ident, profile.label, 2, profile.context, True, profile)
        self.server = providers.Borrowed(self.router, room, model)
        self.enterContext(patch.object(inference, "_server", self.server))
        self.enterContext(patch.object(life, "inference", inference))
        self.enterContext(patch.object(loaded_session, "_exchange", self.exchange))
        self.posts = []
        self.replies = []
        self.turn = providers.Turn()

    def exchange(self, request, timeout, cancelled):
        self.posts.append(request["payload"])
        # Inference started in time. Simulate the answer taking longer than the eye lifetime.
        self.turn.eye_deadline = 0
        return dict(model="model", choices=[dict(finish_reason="stop", message=dict(
            role="assistant", content=json.dumps(self.replies.pop(0))))])

    def run_turn(self, *answers, kind="hear", decide=life.think, **extras):
        self.replies = list(answers)
        c = dict(name="Leo", agency=2, source="host", must=True, people=["Nia", "You"], private=True,
                 small=["cube"], text="Take the cube.", image=IMAGE, vision=True, fastThinking=False,
                 _eyeCapturedAt=int(time.time()*1000))
        sink = Mock()
        self.turn.run(self.router.think, sink, json.dumps([1, kind, {**c, **extras}, 0]), decide)
        return json.loads(sink.send.call_args.args[0])[2:]

    def test_slow_answer_gets_only_text_validation_including_last_reference_retry(self):
        result, reason = self.run_turn(BAD, BAD, GOOD)
        self.assertIsNone(reason)
        self.assertEqual(result["steps"], GOOD["steps"])
        self.assertEqual(len(self.posts), 3)
        self.assertIn(IMAGE, str(self.posts[0]))
        for post in self.posts[1:]:
            self.assertNotIn(IMAGE, str(post))
            self.assertTrue(all(isinstance(m["content"], str) for m in post["messages"]))
            text = post["messages"][-1]["content"]
            self.assertIn("apple", text)
            self.assertIn("could not be used", text)
            self.assertIn("No new picture", text)
            self.assertNotIn("Eye frame:", text)
        self.assertIn("Second answer also rejected", text)
        self.assertTrue(self.turn.eye_expired())

    def test_no_visual_receipt_can_be_invented_during_text_correction(self):
        result, reason = self.run_turn(dict(steps=[], then="finished"), dict(steps=[], then="finished", verified="view"),
                                       kind="act", task="Check the cube.", explicitPause=True)
        self.assertEqual((result, reason), (None, "Invalid model decision."))
        self.assertEqual(len(self.posts), 2)
        self.assertIn('"view"', json.dumps(self.posts[0]["response_format"]))
        self.assertNotIn('"view"', json.dumps(self.posts[1]["response_format"]))

    def test_expired_focus_and_unlabelled_continuations_cannot_verify_a_correction(self):
        detail = ["Focus 90% — Nia", "In sight now — Nia is 2.3 m away", "looking at you", "Eyes point this way."]
        fringe = ["Also in view — red balloon", "Other sounds — music"]
        other = "Nia: in view, 2.3 m away, ahead, standing, hands empty"
        result, reason = self.run_turn(dict(steps=[], then="finished"), dict(steps=[], then="finished", verified="focus 2"),
                                       kind="act", task="Is Nia still near?", explicitPause=True,
                                       others=[other], attention=dict(focus="person:Nia", detail=detail, fringe=fringe))
        self.assertEqual((result, reason), (None, "Invalid model decision."))
        first, retry = self.posts
        for line in [*detail, fringe[0], other]:
            self.assertIn(line, str(first["messages"]))
            self.assertNotIn(line, str(retry["messages"]))
        self.assertIn(fringe[1], str(retry["messages"]))
        for index in range(1, 5):
            self.assertNotIn(f"focus {index}", str(retry))

    def test_rejected_speech_and_memory_are_not_replayed_as_facts(self):
        bad = dict(BAD, reply="I see a violet balloon.", note="Remember a violet balloon.")
        result, reason = self.run_turn(bad, BAD, GOOD)
        self.assertIsNone(reason)
        self.assertEqual(result["steps"], GOOD["steps"])
        for post in self.posts[1:]:
            self.assertNotIn("violet balloon", str(post))
            self.assertIn("apple", str(post["messages"]))

    def test_timed_eye_in_a_drawing_turn_cannot_be_replayed_as_a_sheet(self):
        bad = dict(then="finished", strokes=[dict(d="text invalid")])
        result, reason = self.run_turn(bad, dict(then="finished"), kind="stroke", studio="open",
                                       source="self", must=False, explicitPause=True, reference="data:image/jpeg;base64,AQ==")
        self.assertIsNone(reason)
        self.assertEqual(len(self.posts), 2)
        self.assertIn(IMAGE, str(self.posts[0]))
        self.assertNotIn(IMAGE, str(self.posts[1]))
        self.assertNotIn("data:image", str(self.posts[1]))
        self.assertNotIn("your actual view", str(self.posts[1]))

    def test_slow_live_study_correction_has_neither_pixels_nor_a_claim_of_current_sight(self):
        view = "data:image/jpeg;base64,AQ=="
        bad = dict(then="finished", strokes=[dict(d="text invalid")])
        result, reason = self.run_turn(bad, dict(then="finished"), kind="stroke", studio="open",
                                       source="self", must=False, liveReference=True, reference=view)
        self.assertIsNone(reason)
        first, retry = self.posts
        self.assertIn(IMAGE, str(first))
        self.assertIn(view, str(first))
        self.assertIn("your actual view", str(first))
        self.assertIn("No new picture", str(retry))
        self.assertNotIn("data:image", str(retry))
        self.assertNotIn("your actual view", str(retry))
        self.assertNotIn("first image", str(retry))

    def test_live_drawing_reference_is_retired_but_saved_study_can_be_reused(self):
        bad = dict(then="invalid")
        for live in (False, True):
            with self.subTest(live=live):
                calls = []
                def ask(system, content, schema, **options):
                    calls.append(content)
                    return bad if len(calls) == 1 else dict(then="finished")
                c = dict(name="Nia", agency=2, source="self", vision=True, image="sheet", reference="picture",
                         studio="open", liveReference=live, studyPage=None if live else "Study")
                life.resident.turn("stroke", c, "", ask, lambda text: None)
                self.assertEqual(len(calls), 2)
                self.assertIn("picture", str(calls[0]))
                if live:
                    self.assertIn("your actual view", str(calls[0]))
                    self.assertIsInstance(calls[1], str)
                    self.assertNotIn("your actual view", calls[1])
                    self.assertNotIn("first image", calls[1])
                else:
                    self.assertIn("your sketchbook page", str(calls[1]))
                    for content in calls:
                        self.assertEqual([part["image_url"]["url"] for part in content if part["type"]=="image_url"],
                                         ["sheet", "picture"])

    def test_text_correction_can_still_cite_a_measured_location(self):
        result, reason = self.run_turn(dict(steps=[], then="finished"), dict(steps=[], then="finished", verified="here"),
                                       kind="act", task="Check position.", explicitPause=True, where="At the bench")
        self.assertIsNone(reason)
        self.assertEqual(result["verified"], "At the bench")
        self.assertEqual(len(self.posts), 2)
        self.assertNotIn('"view"', json.dumps(self.posts[1]["response_format"]))

    def test_slow_but_valid_picture_receipt_stands_on_the_first_answer(self):
        result, reason = self.run_turn(dict(steps=[], then="finished", verified="view"),
                                       kind="act", task="Check the cube.", explicitPause=True)
        self.assertIsNone(reason)
        self.assertEqual(result["verified"], "the current view")
        self.assertEqual(len(self.posts), 1)

    def test_correction_flag_alone_never_exempts_a_picture_or_an_unanswered_turn(self):
        self.turn.take_eye_stamp(dict(_eyeCapturedAt=int(time.time()*1000)))
        self.turn.eye_deadline = 0
        for answered, content in [(False, "text"), (True, [dict(type="image_url", image_url=dict(url=IMAGE))])]:
            self.turn.eye_answered = answered
            with self.turn.text_correction([dict(role="user", content=content)]):
                with self.assertRaises(providers.Superseded):
                    self.turn.queue_timeout(10)
                with self.assertRaises(providers.Superseded):
                    self.turn.check_eye()
        with self.assertRaisesRegex(RuntimeError, "cancelled"):
            with self.turn.text_correction([dict(role="user", content="correction")]):
                self.assertEqual(self.turn.queue_timeout(10), 10)
                raise RuntimeError("cancelled")
        self.assertTrue(self.turn.eye_expired())

    def test_frame_expiring_while_queued_never_dispatches(self):
        enter = inference._gate.enter

        def delayed(*args):
            self.turn.eye_deadline = 0
            return enter(*args)

        with patch.object(inference._gate, "enter", delayed):
            self.assertEqual(self.run_turn(GOOD), EXPIRED)
        self.assertFalse(self.posts)

    def test_cancel_before_correction_releases_queue_and_drops_the_turn(self):
        enter = inference._gate.enter

        def cancel(*args):
            if self.posts:
                self.turn.cancel()
            return enter(*args)

        with patch.object(inference._gate, "enter", cancel):
            self.replies = [BAD, GOOD]
            sink = Mock()
            c = dict(name="Leo", agency=2, source="host", must=True, text="Take the cube.", small=["cube"],
                     image=IMAGE, vision=True, fastThinking=False, _eyeCapturedAt=int(time.time()*1000))
            self.turn.run(self.router.think, sink, json.dumps([1, "hear", c, 0]), life.think)
        self.assertTrue(self.turn.cancelled)
        self.assertFalse(self.turn.correcting)
        self.assertEqual(len(self.posts), 1)
        self.assertEqual(inference._gate.busy, 0)
        sink.send.assert_not_called()

    def test_old_initial_picture_never_dispatches(self):
        self.assertEqual(self.run_turn(GOOD, _eyeCapturedAt=int(time.time()*1000)-2000), EXPIRED)
        self.assertFalse(self.posts)

    def test_new_visual_question_after_correction_still_needs_a_fresh_frame(self):
        def decide(kind, c):
            self.assertEqual(life.think(kind, c)["steps"], GOOD["steps"])
            return life.think(kind, c)
        self.assertEqual(self.run_turn(BAD, GOOD, GOOD, decide=decide), EXPIRED)
        self.assertEqual(len(self.posts), 2)
        self.assertNotIn(IMAGE, str(self.posts[1]))


if __name__ == "__main__":
    unittest.main()
