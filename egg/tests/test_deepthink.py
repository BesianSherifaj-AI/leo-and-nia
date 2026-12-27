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

    def test_second_pass_uses_same_model_free_text_and_2500_token_cap(self):
        with patch.object(deepthink.inference, "status", return_value={"sees": True}), \
                patch.object(deepthink.inference, "complete", return_value="<think>hidden</think> A clear answer.") as complete:
            result = deepthink.think(self.context())
        self.assertEqual(result, {"answer": "A clear answer."})
        self.assertEqual(complete.call_args.kwargs, {
            "temperature": .65, "tokens": 2500, "timeout": 150, "rank": 9, "thinking": True,
        })
        self.assertLessEqual(len(deepthink.finish("A" * 2000)), 1100)
        self.assertEqual(deepthink.finish("First sentence. " + "Second " * 300), "First sentence.")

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


if __name__ == "__main__":
    unittest.main()
