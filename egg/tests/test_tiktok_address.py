"""Who a TikTok comment is for: a name that is called, not any name in it. No network, no model."""
import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tiktok_chat as chat  # noqa: E402


class Address(unittest.TestCase):
    def test_a_called_name_counts(self):
        for text, who in (
                ("leo how are you?", "leo"), ("Nia draw a cat", "nia"), ("@nia dance", "nia"), ("hey Nia!", "nia"), ("so leo, what now", "leo"),
                ("how are you leo?", "leo"), ("come here, Nia please", "nia"), ("what do you think, Leo, about the sea", "leo"),
                ("leo can you jump", "leo"), ("nia is it cold?", "nia"), ("leo did you eat", "leo"), ("Nia, is the lamp on?", "nia"),
                ("nia must dance", "nia"), ("Hi there. Nia, dance", "nia"), ("Nia is waiting. Leo, go to her", "leo"),
                ("Leo, is Nia nice?", "leo"), ("Leo, Nia is waiting", "leo"), ("leo, look at nia", "leo"),
                ("leo nia dance", "both"), ("Leo, Nia, dance", "both"), ("leo & nia dance", "both"), ("both dance", "both"),
                ("do Leo and Nia like tea?", "both")):
            with self.subTest(text):
                self.assertEqual(chat.hint(text), who)

    def test_a_name_only_talked_about_decides_nothing(self):
        for text in ("Look at Leo", "Nia is waiting", "what do you think about Nia?", "Leo's shirt is nice", "nia looks sad today", "who is leo?",
                     "is Leo the tall one", "leo has a hat"):
            with self.subTest(text):
                self.assertIsNone(chat.hint(text))
                self.assertEqual(chat.strip_target(text), text)
        self.assertEqual(chat.strip_target("Nia, draw a cat"), "draw a cat")
        self.assertEqual(chat.strip_target("@leo how are you?"), "how are you?")

    def test_without_a_model_the_words_stay_whole_and_with_one_the_model_decides(self):
        router = chat.Router()
        with patch.object(chat.Router, "_loaded", lambda self: None):
            self.assertEqual({router.route("Look at Leo")["to"] for _ in range(6)}, {"leo", "nia", "both"})
            self.assertEqual(router.route("Nia is waiting")["text"], "Nia is waiting")
        answer = {"choices": [{"message": {"content": json.dumps({"to": "nia", "kind": "ask", "text": "Look at Leo"})}}]}
        with patch.object(chat.Router, "_loaded", lambda self: "fake"), \
                patch.object(chat, "urlopen", lambda *a, **k: io.BytesIO(json.dumps(answer).encode())):
            self.assertEqual(router.route("Look at Leo")["to"], "nia")
            self.assertEqual(router.route("Leo, look at this")["to"], "leo")  # A called name still wins over the model.


if __name__ == "__main__":
    unittest.main()
