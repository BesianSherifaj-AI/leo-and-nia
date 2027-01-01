"""Offline checks for private, bounded second-pass thoughts."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deepthink
import resident


class DeepThinkTests(unittest.TestCase):
    def context(self, picture="none", image=None):
        return {
            "name": "Nia", "persona": "Curious and direct.", "cast": ["Leo"], "language": "English",
            "where": "Beside the blue door.", "powerFacts": "Energy 58 (+0.25/s) · Focus 80",
            "mood": {"energy": 58, "focus": 80}, "question": "What changed since the last look?",
            "picture": picture, "image": image,
            "guidance": "PRIVATE GUIDANCE SENTINEL", "story": ["PRIVATE STORY SENTINEL"],
            "privateText": "PRIVATE CHAT SENTINEL",
        }

    def text(self, messages):
        rows = []
        for message in messages:
            content = message["content"]
            if isinstance(content, str):
                rows.append(content)
            else:
                rows.extend(part["text"] for part in content if part["type"] == "text")
        return "\n".join(rows)

    def test_prompt_is_private_bounded_and_uses_measured_facts(self):
        prompt = deepthink.messages(self.context())
        text = self.text(prompt)
        self.assertIn("Nia", text)
        self.assertIn("Beside the blue door", text)
        self.assertIn("Focus 80", text)
        for secret in ("PRIVATE GUIDANCE", "PRIVATE STORY", "PRIVATE CHAT"):
            self.assertNotIn(secret, text)
        self.assertLess(len(text), 10500)
        self.assertLess(len(text), 7000)
        huge = self.context()
        huge["persona"] = "P" * 5000
        huge["where"] = "W" * 5000
        huge["powerFacts"] = "F" * 5000
        huge["question"] = "Q" * 240
        self.assertLess(len(self.text(deepthink.messages(huge))), 7000)

    def test_picture_is_inline_and_rejected_before_inference_when_blind(self):
        image = "data:image/jpeg;base64,AAAA"
        with patch.object(deepthink.inference, "status", return_value={"sees": True}):
            prompt = deepthink.messages(self.context("photo:Window", image))
        self.assertEqual(prompt[1]["content"][1]["image_url"]["url"], image)
        with patch.object(deepthink.inference, "status", return_value={"sees": False}):
            with self.assertRaisesRegex(ValueError, "cannot see pictures"):
                deepthink.messages(self.context("eyes", image))
        with self.assertRaisesRegex(ValueError, "unavailable"):
            with patch.object(deepthink.inference, "status", return_value={"sees": True}):
                deepthink.messages(self.context("board", None))

    def test_picture_is_required(self):
        with self.assertRaisesRegex(ValueError, "question and a picture"):
            deepthink.request({"question": "Why?"})

    def test_second_pass_uses_same_model_free_text_and_2500_token_cap(self):
        with patch.object(deepthink.inference, "status", return_value={"sees": True}), \
                patch.object(deepthink.inference, "complete", return_value="<think>hidden</think> A clear answer.") as complete:
            result = deepthink.think(self.context())
        self.assertEqual(result, {"answer": "A clear answer."})
        self.assertEqual(deepthink.finish("<think>unfinished private reasoning"), "")
        self.assertEqual(complete.call_args.kwargs, {
            "temperature": .65, "tokens": 2500, "timeout": 150, "rank": 9, "thinking": True,
        })
        self.assertLessEqual(len(deepthink.finish("A" * 2000)), 1100)
        self.assertEqual(deepthink.finish("First sentence. " + "Second " * 300), "First sentence.")

    def test_second_pass_obeys_the_remaining_background_deadline(self):
        context = self.context()
        context["timeout"] = 18.5
        with patch.object(deepthink.inference, "complete", return_value="A clear answer.") as complete:
            deepthink.think(context)
        self.assertEqual(complete.call_args.kwargs["timeout"], 18.5)

    def test_inference_completion_is_free_text_bounded_and_uses_the_loaded_model(self):
        seen = {}

        class Server:
            engine = "server"
            slots = 3
            sees = True

            def alive(self):
                return True

            def request(self, path, payload, timeout):
                seen.update(path=path, payload=payload, timeout=timeout, self=self)
                return {"choices": [{"message": {"content": "A free-text answer."}, "finish_reason": "stop"}]}

        server = Server()
        with patch.object(deepthink.inference, "_server", server), patch.object(deepthink.inference, "_gate") as gate:
            result = deepthink.inference.complete([{"role": "user", "content": "Question"}], tokens=9000, timeout=18.5)
        self.assertEqual(result, "A free-text answer.")
        self.assertIs(seen["self"], server)
        self.assertEqual(seen["path"], "/v1/chat/completions")
        self.assertEqual(seen["payload"]["max_tokens"], 2500)
        self.assertEqual(seen["payload"]["chat_template_kwargs"], {"enable_thinking": True})
        self.assertNotIn("response_format", seen["payload"])
        gate.enter.assert_called_once_with(9, 3, 18.5, long=True)
        gate.leave.assert_called_once_with(9, long=True)

    def test_lm_studio_thinking_flag_reaches_the_existing_loaded_model(self):
        server = deepthink.inference._Studio("maker/model", "loaded-id", "Loaded", 2, 24000, True, False)
        self.enterContext(patch.object(deepthink.inference.studio, "loaded", return_value=[{"id": server.ident, "key": server.model}]))
        with patch.object(deepthink.inference.studio, "request", return_value={"choices": []}) as send:
            server.request("/v1/chat/completions", {
                "_allow_thinking": True, "chat_template_kwargs": {"enable_thinking": True},
            }, timeout=18.5)
        payload = send.call_args.args[1]
        self.assertEqual(payload["model"], "loaded-id")
        self.assertEqual(payload["reasoning_effort"], "high")
        self.assertNotIn("_allow_thinking", payload)
        self.assertNotIn("chat_template_kwargs", payload)

    def test_resident_turn_accepts_optional_think_object(self):
        seen = {}

        def ask(system, user, schema, **options):
            seen["schema"] = schema
            return {"say": "I will think about it.", "think": {"question": "Why?", "picture": "none"}}

        context = {"agency": 2, "name": "Nia", "cast": ["Leo"], "crew": 2, "attention": {},
                   "source": "host", "channel": "Room", "text": "What do you think?"}
        result = resident.turn("reply", context, "A resident.", ask, lambda text: text, "Nia")
        self.assertEqual(result["deepThink"], {"question": "Why?", "picture": "none"})
        self.assertIn("think", seen["schema"]["properties"])

    def test_recall_thought_is_a_resident_turn_control(self):
        context = {"agency": 2, "name": "Nia", "cast": ["Leo"], "crew": 2, "attention": {},
                   "source": "host", "channel": "Room", "text": "Recall thought"}
        result = resident.turn("reply", context, "A resident.",
                               lambda *args, **kwargs: {"wait": "recall thought"},
                               lambda text: text, "Nia")
        self.assertEqual(result["mode"], "recall")


if __name__ == "__main__":
    unittest.main()
