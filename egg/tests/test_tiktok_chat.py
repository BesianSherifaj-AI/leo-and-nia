"""Queue rules of the TikTok comment bridge. No network, no model."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tiktok_chat as chat  # noqa: E402


class FakeRouter:
    last, model = "", None

    def route(self, text):
        return {"to": chat.hint(text) or "both", "kind": chat.plain_kind(chat.strip_target(text)), "text": chat.strip_target(text), "by": "rule"}


class DeskTest(unittest.TestCase):
    def setUp(self):
        self.now, self.sent = 0.0, []
        self.desk = chat.Desk(lambda user, text, viewer, mid: self.sent.append((user, text)) or True, FakeRouter(), clock=lambda: self.now)

    def test_only_marked_comments_are_taken(self):
        self.assertEqual(self.desk.comment("Ana", "hello everyone"), "plain")
        self.assertEqual(self.desk.comment("Ana", "!"), "empty")
        self.assertEqual(self.desk.comment("Ana", "!leo how are you?"), "queued")

    def test_named_resident_gets_the_question(self):
        self.desk.comment("Ana", "!nia draw a cat")
        self.desk.step()
        self.assertEqual(self.sent, [("Ana", "!draw Nia draw a cat")])

    def test_both_get_a_question_one_after_the_other(self):
        self.desk.comment("Ana", "!what are you doing?")
        self.desk.step()
        self.now += 30
        self.assertIsNone(self.desk.step())  # The same viewer waits a minute.
        self.now += 40
        self.desk.step()
        self.assertEqual(self.sent, [("Ana", "!ask Leo what are you doing?"), ("Ana", "!ask Nia what are you doing?")])
        self.assertEqual(self.desk.queue, [])

    def test_repeats_floods_and_bad_words_are_dropped(self):
        self.assertEqual(self.desk.comment("Ana", "!leo hi there", "a"), "queued")
        self.assertEqual(self.desk.comment("Ana", "!leo hi there!!", "a"), "repeat")
        self.assertEqual(self.desk.comment("Ana", "!nia sing a song", "a"), "queued")
        self.assertEqual(self.desk.comment("Ana", "!leo one more", "a"), "full")
        self.assertEqual(self.desk.comment("Bo", "!visit www.example.com now", "b"), "blocked")
        self.assertEqual(self.desk.comment("Bo", "!leo same id", "b", message_id=7), "queued")
        self.assertEqual(self.desk.comment("Bo", "!leo same id", "b", message_id=7), "seen")

    def test_viewers_take_turns(self):
        self.desk.comment("Ana", "!leo first", "a")
        self.desk.comment("Ana", "!leo second", "a")
        self.desk.comment("Bo", "!nia third", "b")
        for _ in range(3):
            self.desk.step()
            self.now += 10
        self.assertEqual([text for _, text in self.sent], ["!ask Leo first", "!ask Nia third"])

    def test_names_and_hints(self):
        self.assertEqual(chat.hint("leo and nia dance"), "both")
        self.assertEqual(chat.hint("hey Nia!"), "nia")
        self.assertIsNone(chat.hint("what is the weather"))
        self.assertEqual(chat.clean_name("<b>x</b> www.spam.com"), "a viewer")


if __name__ == "__main__":
    unittest.main()
