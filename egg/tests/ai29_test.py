"""Synthetic checks for explicit local vision and text-only model support."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import loaded_session
import providers


class AI29(unittest.TestCase):
    def test_text_only_keeps_supplied_text_and_drops_every_image(self):
        image = {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,/9j/"}}
        messages = [{"role": "user", "content": [
            {"type": "text", "text": "Visible facts: the door is shut."}, image,
            {"type": "text", "text": "The last action failed."}]}]
        clean = inference._text_only(messages)
        self.assertEqual(clean, [{"role": "user", "content":
                                  "Visible facts: the door is shut.\nThe last action failed."}])
        self.assertEqual(messages[0]["content"][1], image)

    def test_loaded_text_only_instance_is_listed_with_explicit_capability(self):
        rows = [loaded_session.Instance("model/key", "model-id", "private-ref", False, 8192),
                loaded_session.Instance("model/vision", "vision-id", "vision-ref", True, 8192)]
        with patch.object(loaded_session, "list_loaded", return_value=rows):
            choices = providers.local_models()
        self.assertEqual([choice.vision for choice in choices], [False, True])
        self.assertEqual([choice.public("ticket")["vision"] for choice in choices], [False, True])

    def test_text_only_generate_rejects_images_and_accepts_text_payload(self):
        row = loaded_session.Instance("model/key", "model-id", "private-ref", False, 8192)
        payload = {"model": "model-id", "messages": [{"role": "user", "content": [
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,/9j/"}}]}]}
        with self.assertRaisesRegex(ValueError, "eye frame"):
            loaded_session.generate(row, payload, 1, None)

        payload["messages"] = [{"role": "user", "content": "Only visible facts."}]
        with patch.object(loaded_session, "_exchange", return_value={"ok": True}) as exchange:
            self.assertEqual(loaded_session.generate(row, payload, 1, None), {"ok": True})
        self.assertIs(exchange.call_args.args[0]["instance"]["vision"], False)

    def test_unknown_capability_fails_closed(self):
        row = loaded_session.Instance("model/key", "model-id", "private-ref", None, 8192)
        with patch.object(loaded_session, "list_loaded", return_value=[row]):
            self.assertEqual(providers.local_models(), [])
        with self.assertRaisesRegex(ValueError, "Invalid local selection"):
            loaded_session.generate(row, {"model": "model-id"}, 1, None)


if __name__ == "__main__":
    unittest.main()
