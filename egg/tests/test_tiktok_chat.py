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

    def extras(self, ok=True, **options):
        self.posted = []
        self.desk = chat.Desk(lambda *a: True, FakeRouter(), clock=lambda: self.now, options=options,
                              post=lambda payload: self.posted.append(payload) or ok)
        return self.desk

    def test_votes_go_straight_through_and_the_last_one_counts(self):
        desk = self.extras()
        self.assertEqual(desk.comment("Ana", "1", "tiktok:ana"), "vote")
        self.assertEqual(desk.comment("Ana", "!vote 3", "tiktok:ana"), "vote")
        self.assertEqual(desk.comment("Ana", "2 cats", "tiktok:ana"), "plain")
        desk.extras()
        self.assertEqual(self.posted, [{"messages": [{"user": "ana", "text": "3", "userId": "tiktok:ana"}]}])
        self.assertEqual((desk.votes, desk.queue, desk.counts["votes"]), ({}, [], 1))

    def test_gifts_come_before_follows_and_a_follow_is_thanked_once(self):
        desk = self.extras()
        self.assertEqual(desk.thank("Bo", "follow", viewer="b"), "queued")
        self.assertEqual(desk.thank("Bo", "follow", viewer="b"), "repeat")
        self.assertEqual(desk.thank("Ana", "gift", "Rose", 5, "a", 9), "queued")
        self.assertEqual(desk.thank("Ana", "gift", "Rose", 5, "a", 9), "seen")
        self.assertEqual(desk.thank("Ana", "gift", "Rose", 2, "a", 10), "queued")
        self.assertEqual(desk.extras(), ["thanks"])
        self.assertEqual(desk.extras(), [])  # One at a time.
        self.now += 5
        desk.extras()
        self.assertEqual(self.posted, [{"thanks": [{"user": "Ana", "what": "sent Rose x7"}]}, {"thanks": [{"user": "Bo", "what": "followed"}]}])

    def test_many_follows_leave_room_for_a_gift(self):
        desk = self.extras()
        results = [desk.thank(f"fan{i}", "follow") for i in range(30)]
        self.assertEqual((results.count("queued"), results.count("full")), (10, 20))
        self.assertEqual(desk.thank("Ana", "gift", "Rose"), "queued")

    def test_plain_chat_is_an_option_and_comes_in_small_pages(self):
        desk = self.extras()
        desk.comment("Ana", "nice sky")
        self.assertEqual((desk.extras(), len(desk.plain)), ([], 0))  # Off at first.
        with self.assertRaises(ValueError):
            desk.set_option("anything", True)
        desk.set_option("chat", True)
        for user, text in (("Ana", "old"), ("Ana", "nice sky"), ("Bo", "see www.spam.com"), ("Cy", "hi both"), ("Di", "lol"), ("Ed", "what a house"), ("Ed", "!!!")):
            desk.comment(user, text)
        self.assertEqual(desk.extras(), ["overheard"])
        self.assertEqual([r["text"] for r in self.posted[0]["overheard"]], ["hi both", "lol", "what a house"])
        desk.comment("Ana", "and now?")
        self.now += 20
        self.assertEqual(desk.extras(), [])
        self.now += 30
        self.assertEqual(desk.extras(), ["overheard"])
        desk.comment("Ana", "too old by then")
        self.now += 70
        self.assertEqual(desk.extras(), [])

    def test_a_vote_waits_half_a_minute_for_a_silent_game(self):
        answers = []
        desk = self.extras()
        desk.post = lambda payload: self.posted.append(payload) or answers.pop(0)
        desk.comment("Ana", "1", "a")
        desk.comment("Bo", "2", "b")
        answers += [False, True]
        desk.extras()
        self.assertEqual((sorted(desk.votes), desk.counts["votes"], desk.counts["failed"]), (["a", "b"], 0, 0))
        desk.comment("Ana", "3", "a")  # A newer vote replaces the one that waits.
        desk.extras()
        self.assertEqual(sorted(r["text"] for r in self.posted[-1]["messages"]), ["2", "3"])
        self.assertEqual((desk.votes, desk.counts["votes"]), ({}, 2))
        desk.comment("Cy", "1", "c")
        self.now += 31
        self.assertEqual(desk.extras(), [])  # Too old: it would land in another vote.
        self.assertEqual((desk.votes, desk.counts["failed"], len(self.posted)), ({}, 1, 2))

    def test_options_switch_off_and_a_silent_game_counts_as_failed(self):
        desk = self.extras(ok=False, thanks=False)
        self.assertEqual(desk.thank("Ana", "gift", "Rose"), "off")
        desk.set_option("thanks", True)
        desk.thank("Ana", "gift", "Rose")
        desk.extras()
        self.assertEqual((desk.counts["failed"], desk.counts["thanks"]), (1, 0))

    def test_the_page_offers_both_options(self):
        for name in chat.OPTIONS:
            self.assertIn("id=o_" + name, chat.PAGE)

    def test_names_and_hints(self):
        self.assertEqual(chat.hint("leo and nia dance"), "both")
        self.assertEqual(chat.hint("hey Nia!"), "nia")
        self.assertIsNone(chat.hint("what is the weather"))
        self.assertEqual(chat.clean_name("<b>x</b> www.spam.com"), "a viewer")


if __name__ == "__main__":
    unittest.main()
