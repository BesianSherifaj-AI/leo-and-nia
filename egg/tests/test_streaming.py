"""No network. Feed a fake local response through the real inference gate."""
import io
import json
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import life
import runtime
import streaming


def event(**choice):
    return b"data: " + json.dumps(dict(choices=[choice])).encode() + b"\n"


class StreamTest(unittest.TestCase):
    def test_prefix_is_a_top_level_complete_sentence_only(self):
        for raw in ['{"mind":"Private. Never.', '{"say":"[wink! now', '{"say":"Meet Dr. Oak', '{"say":"3.14',
                    '{"say":"unfinished', '{"say":"Private', '{"steps":[{"say":"No. Wait', '<think>{"say":"No. Wait']:
            self.assertIsNone(streaming.sentence(raw, "say"), raw)
        self.assertEqual(streaming.sentence('{"say":"A blue kite! More', "say"), "A blue kite!")
        self.assertEqual(streaming.sentence('{"answer":"A blue kite!"', "answer"), "A blue kite!")
        self.assertIsNone(streaming.sentence('{"say":"test. \\u00', "say"))
        self.assertEqual(streaming.sentence('{"say":"[wink] Oh! Wait', "say"), "[wink] Oh!")
        self.assertEqual(streaming.sentence('{"say":"Oh! [wink]"', "say"), "Oh! [wink]")
        for private in ['{"mind":"{\\"say\\":\\"Private. Never.\\"}', '{"mind":{"say":"Hidden. More',
                        '{"mind":"x","mind":"y","say":"Hi! There', '{"focus":false,"say":"Hi! There']:
            self.assertIsNone(streaming.sentence(private,"say"))

    def test_streamed_cues_escapes_and_word_offsets_for_every_chunk_size(self):
        raw = dict(focus="", mind='remember 1 Private. {"say":"Never. Speak."}',
                   say='[wink] [higher] Çfarë [brows up] është "kjo?" [smile] Në [pause 0.3s] shi. [blink]')
        for size in range(1,8):
            for ascii_only in (True, False):
                draft_text = json.dumps(raw, ensure_ascii=ascii_only)
                heard = []
                def chunks(*args, draft, **kwargs):
                    for i in range(size,len(draft_text)+size,size):
                        if draft(draft_text[:i]):
                            self.assertLess(i, len(draft_text)-8)
                            break
                    return raw
                with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", side_effect=chunks):
                    result = life.think("reply", dict(name="Leo",agency=2,channel="Room"), heard.append)
                self.assertEqual(len(heard),1)
                opening, tail = heard[0], result["continuation"]
                self.assertNotIn("Private", str(opening))
                self.assertEqual(opening["text"], 'Çfarë është "kjo?"')
                self.assertEqual(result["say"], opening["text"]+' Në shi.')
                self.assertEqual([q["at"] for q in opening["express"]], ["start",2])
                self.assertEqual(opening["tone"], [dict(pitch=4)])
                self.assertEqual([q["at"] for q in tail["express"]], [1,2])
                self.assertEqual(tail["tone"], [dict(at=2,ms=300)])
                self.assertEqual(tail["express"][-1]["after"], .4)
                self.assertEqual(len(result["express"]),4)

    def test_corrupt_tail_does_not_release_its_private_content_or_repeat_cues(self):
        heard = []
        def invalid(*args, draft, **kwargs):
            draft('{"focus":"","say":"[wink] Good morning. Are')
            return dict(say="Wrong. Tail.", mind="remember 1 Private.")
        with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", side_effect=invalid):
            with self.assertRaisesRegex(ValueError, "opening sentence"):
                life.think("reply", dict(name="Leo", agency=2, channel="Room"), heard.append)
        self.assertEqual(len(heard),1)
        self.assertEqual(heard[0]["text"], "Good morning.")
        self.assertEqual(len(heard[0]["express"]),1)

    def test_sse_events_and_usage(self):
        observed = []
        def rows():
            yield b": keepalive\n"
            yield b"data: not JSON\n"
            yield b"data: null\n"
            yield event(delta=dict(reasoning_content='{"say":"Do not speak. Yet'))
            yield event(delta=dict(content='{"say":"The roof held. W'))
            self.assertEqual(observed, ["The roof held."])
            yield event(delta=dict(content='hat now?"}'), finish_reason="stop")
            yield b'data: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":10}}\n'
            yield b'data: [DONE]\n'
        server = inference._Studio("fake", "test", "test", 1, 16000, False, False, seen=time.monotonic())
        self.enterContext(patch.object(inference.studio, "loaded", return_value=[{"id": "test", "key": server.model}]))
        def fake(host, port, path, payload, timeout, draft):
            self.assertEqual((payload["stream"], payload["model"]), (True, "test"))
            return streaming.read(rows(), draft, time.monotonic()+1)
        with patch.object(inference, "_server", server), patch.object(streaming, "post", side_effect=fake):
            answer = life.think("reply", dict(name="Leo", agency=2, channel="Room"), observed.append)
        self.assertEqual(answer["say"], "The roof held. What now?")
        self.assertEqual(observed, ["The roof held."])
        self.assertEqual(inference._stats["recent"][-1][1:3], (10, 8))
        with self.assertRaises(RuntimeError):
            streaming.read(io.BytesIO(event(delta={"content":"{"})), None, time.monotonic()+1)

    def test_no_draft_for_private_orders_and_work(self):
        samples = [("reply", {"private":True}), ("reply", {"muted":True}), ("act", {}), ("hear", {"must":True}),
                   ("choose", {}), ("reply", {"channel":"Leo"})]
        for kind, extra in samples:
            with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", return_value={}) as call:
                life.think(kind, {**dict(name="Leo", agency=2, channel="Room"), **extra}, self.fail)
                self.assertNotIn("draft", call.call_args.kwargs)

    def test_sentence_draft_with_punctuation_in_separate_events(self):
        heard = []
        def rows():
            for chunk in ['{"say":"It worked', '.', ' ', 'N']:
                yield event(delta={"content": chunk})
            self.assertEqual(heard, ["It worked."])
            yield event(delta={"content": 'ow we can go."}'}, finish_reason="stop")
        def draft(value):
            text = streaming.sentence(value, "say")
            if text:
                heard.append(text)
            return text
        streaming.read(rows(), draft, time.monotonic()+1)

    def test_worker_receives_a_numbered_sentence_then_the_whole_turn(self):
        conn, sock = Mock(), Mock()
        response = io.BytesIO(event(delta={"content":'{"say":"A small café. What'}) +
                              event(delta={"content":' colour?"}'}, finish_reason="stop"))
        response.status = 200
        response.getheader = lambda *args: "text/event-stream; charset=utf-8"
        conn.getresponse.return_value = response
        server = inference._Studio("fiction", "test", "test", 1, 16000, False, False, seen=time.monotonic())
        self.enterContext(patch.object(inference.studio, "loaded", return_value=[{"id": "test", "key": server.model}]))
        with patch.object(inference, "_server", server), patch.object(streaming.http.client, "HTTPConnection", return_value=conn):
            runtime.Runtime.think(None, sock, json.dumps([17, "reply", dict(name="Leo", agency=2, channel="Room")]))
        early, final = [json.loads(call.args[0]) for call in sock.send.call_args_list]
        self.assertEqual(early, ["sentence", 17, "A small café."])
        self.assertEqual(final[:2], ["thought", 17])
        self.assertEqual(final[2]["say"], "A small café. What colour?")
        self.assertIsNone(final[3])
        conn.close.assert_called_once()

    def test_explicit_stream_rejection_can_use_ordinary_json(self):
        server = inference._Studio("fiction", "test", "test", 1, 16000, False, False, seen=time.monotonic())
        self.enterContext(patch.object(inference.studio, "loaded", return_value=[{"id": "test", "key": server.model}]))
        conn = Mock()
        conn.getresponse.return_value.status = 400
        conn.getresponse.return_value.read.return_value = b"unsupported stream_options"
        with patch.object(streaming.http.client, "HTTPConnection", return_value=conn), patch.object(
                inference.studio, "request", return_value={"ok":True}) as normal:
            answer = server.request("/v1/chat/completions", {"stream":True, "stream_options":{}}, draft=self.fail)
        self.assertEqual(answer, {"ok":True})
        self.assertFalse(normal.call_args.args[1]["stream"])
        self.assertNotIn("stream_options", normal.call_args.args[1])

    def test_rejected_tail_cannot_repeat_the_opening(self):
        heard = []
        def invalid(*args, draft, **kwargs):
            draft('{"say":"Good morning. Are')
            return dict(say="Good morning.", unknownField=True)
        with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", side_effect=invalid) as call:
            with self.assertRaisesRegex(ValueError, "opening sentence"):
                life.think("reply", dict(name="Leo", agency=2, channel="Room"), heard.append)
        self.assertEqual(call.call_count, 1)
        self.assertEqual(heard, ["Good morning."])

if __name__ == "__main__":
    unittest.main()
