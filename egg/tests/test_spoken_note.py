"""The clarity note belongs to the host label, not to task text."""
from pathlib import Path
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
with patch.dict(sys.modules, inference=SimpleNamespace()):
    import resident


class SpokenNote(unittest.TestCase):
    def test_reply_note_is_in_label_and_order_text_stays_clean(self):
        _, noted, _, _ = resident._request("reply", {"text": "Nia, wave", "to": "Nia (spoken, not heard clearly)"})
        _, plain, _, _ = resident._request("reply", {"text": "Nia, wave"})
        self.assertEqual(noted, "Host message (spoken, not heard clearly): Nia, wave")
        self.assertEqual(plain, "Host message: Nia, wave")
        self.assertNotIn("not heard clearly", "Nia, wave")

    def test_order_note_is_in_host_heading(self):
        c = {"text": "Nia, wave", "to": "you (spoken, not heard clearly)"}
        self.assertEqual(resident._host_order(c["text"], c, True, "host"),
                         "\nHost Order (spoken, not heard clearly): Nia, wave")
        c.pop("to")
        self.assertEqual(resident._host_order(c["text"], c, True, "host"), "\nHost Order: Nia, wave")
        self.assertEqual(c["text"], "Nia, wave")

    def test_unclear_private_order_preserves_every_word_under_pressure(self):
        from test_turn_facts import prompt_for, prompt_text
        words = ('Inspect the wall. '*52 + 'QuietCanary. ' + 'Watch the bench. '*57)[:1777] + ' Do not eat the orange.'
        self.assertEqual(len(words), 1800)
        for room in (2048, 48000):
            with self.subTest(room=room):
                messages = prompt_for('hear', room, text=words, source='host', channel='Leo', must=True,
                                      private=True, to='you (spoken, not heard clearly)',
                                      done=['A recent observation. '*32]*8, persona='Likes quiet places. '*20,
                                      history=['A previous answer. '*16]*10)
                body = prompt_text(messages[-1:])
                self.assertTrue('Host Order (spoken, not heard clearly): ' + words in body)
                self.assertEqual(body.count('QuietCanary'), 1)
                self.assertIn('Private channel.', body)
                self.assertNotIn('QuietCanary', prompt_text(messages[:-1]))
                self.assertNotIn('QuietCanary', prompt_text(prompt_for('hear', room)))


if __name__ == "__main__":
    unittest.main()
